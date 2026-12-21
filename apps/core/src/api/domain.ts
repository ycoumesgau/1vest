import { after } from 'next/server'
import { keepTextsFresh } from '../cms/texts/load'
import type { Rights } from '../domain/access/authorize'
import type { VideoRooms } from '../domain/assistant/video'
import { withDemoStandIns } from '../domain/documents/demo-store'
import { withSeedDocuments } from '../domain/documents/seed-documents'
import { seedRenderers } from '../domain/documents/seed-renderers'
import { type Storage, supabaseStorage } from '../domain/documents/storage'
import type { AddressEngine } from '../domain/files/address-reading'
import type { RibEngine } from '../domain/files/bank-reading'
import type { IdentityEngine } from '../domain/files/identity-reading'
import type { PieceEngine } from '../domain/files/piece-reading'
import type { RegistryEngine } from '../domain/files/registry-reading'
import type { ResidenceEngine } from '../domain/files/residence-reading'
import type { KidEngine } from '../domain/funds/kid-reading'
import type { AccountsEngine } from '../domain/institutional/entity-accounts'
import type { OwnershipEngine } from '../domain/institutional/entity-ownership-reading'
import type { TeamRequestEngine } from '../domain/institutional/team-request'
import type { Outcome } from '../domain/outcome'
import type { AgreementEngine } from '../domain/remuneration/agreement-version'
import type { InstructionEngine } from '../domain/remuneration/attributions'
import type { InvoiceEngine } from '../domain/remuneration/billing'
import type { EvidenceEngine } from '../domain/subscriptions/evidence-reading'
import type { PaperEngine } from '../domain/subscriptions/paper-reading'
import type { ReceivedEngine } from '../domain/subscriptions/received-reading'
import { type Writer, writer } from '../domain/write'
import { deliverAfterResponse } from '../email'
import { mistralPaperEngine } from '../reading/mistral'
import { videoRoomsFrom } from '../video/livekit'
import { clientIp, database } from './context'
import { body, json, type RouteContext, withSession } from './handler'

/**
 * The domain API's plumbing (domain API ADR): a route reads its parameters and body, calls one
 * service, and turns the outcome into an answer. A route never writes a table.
 */

/** A refusal as the ADR's answers; a value as JSON with the given status. */
export function answer<T>(outcome: Outcome<T>, status = 200): Response {
  if (outcome.ok) return json(status, outcome.value)
  switch (outcome.status) {
    case 404:
      return json(404, { error: 'not_found' })
    case 403:
      return json(403, { error: 'forbidden' })
    case 400:
      return json(400, { error: 'invalid', fields: outcome.fields })
    case 409:
      if (outcome.error === 'holder_case')
        return json(409, { error: 'holder_case', case: outcome.case })
      if (outcome.error === 'taken') return json(409, { error: 'taken', fields: outcome.fields })
      return outcome.error === 'gate'
        ? json(409, { error: 'gate', gate: outcome.gate })
        : json(409, {
            error: 'wrong_status',
            status: outcome.current,
            ...(outcome.request ? { request: outcome.request } : {}),
          })
    case 422:
      return json(422, {
        error: 'other_company',
        registrationNumber: outcome.registrationNumber,
        company: outcome.company,
      })
    case 429:
      return outcome.error === 'daily_cap'
        ? json(429, { error: 'daily_cap', feature: outcome.feature })
        : json(429, { error: 'too_many_requests' })
    case 503:
      return json(503, { error: 'provider_unavailable', reason: outcome.reason })
  }
}

/**
 * The value of a write as the session reads it (domain API ADR, "Answers"): a service returns
 * the row it changed, and the route passes it through the same redaction as the read of that
 * object, so a write never answers with a field its read hides.
 */
export const shown = <T, U>(outcome: Outcome<T>, as: (value: T) => U): Outcome<U> =>
  outcome.ok ? { ...outcome, value: as(outcome.value) } : outcome

const invalidBody = () => json(400, { error: 'invalid', fields: { body: 'json_object' } })
const badParam = (name: string) => json(400, { error: 'invalid', fields: { [name]: 'invalid' } })

const OUTSIDE = ['email', 'post', 'phone'] as const

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export type Input = Record<string, unknown>

/** A body that may be absent: none is an empty object, anything else must parse. */
export async function optionalBody(request: Request): Promise<unknown> {
  const raw = await request.text()
  if (!raw.trim()) return {}
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}
export type Call = {
  rights: Rights
  params: Record<string, string>
  body: Input
  query: URLSearchParams
  /** A writer for this request; `forHolder` names the holder when the actor is not its user. */
  writer: (forHolder?: string | null) => Writer
  /** The user agent the portal forwarded: the visitor's (the mobile shell's carries its marker). */
  userAgent: string | null
  /** The visitor's network address, as the portal forwarded it (`clientIp`). */
  ip: string
  /** The request's path: a route shared by two addresses tells them apart by it (#1176). */
  path: string
}

/**
 * A domain route: the session of the path's audience (401 otherwise), the path's ids checked as
 * UUIDs (400), the body a JSON object for a write (400), then the handler.
 */
export function route(
  handler: (call: Call) => Promise<Response>,
  options: {
    /** A JSON object for a write; `optional`, none taken as empty (an action with or without). */
    body?: boolean | 'optional'
    ids?: string[]
    /** The sources a partner session may give on this route (a piece received, #183). */
    partnerSources?: readonly string[]
  } = {},
) {
  return withSession(async (request: Request, rights: Rights, context: RouteContext) => {
    // The builders' texts (foundations 2), read again each minute from here on.
    keepTextsFresh()
    const params = await context.params
    for (const name of options.ids ?? ['id']) {
      if (name in params && !UUID.test(params[name] ?? '')) return badParam(name)
    }
    let input: Input = {}
    if (options.body) {
      const parsed = options.body === 'optional' ? await optionalBody(request) : await body(request)
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
        return invalidBody()
      input = parsed as Input
    }
    // Where the change came from (foundations 4.3): the back office records what reached it by
    // e-mail, post or phone; every other session writes from the app.
    // On a route that names them, the adviser records a piece they received outside the app.
    const source = str(input, 'source') ?? 'in_app'
    const partners = options.partnerSources ?? []
    if (
      !(OUTSIDE as readonly string[]).includes(source) &&
      !partners.includes(source) &&
      source !== 'in_app'
    ) {
      return json(400, { error: 'invalid', fields: { source: 'unknown' } })
    }
    const outside =
      rights.audience === 'backoffice'
        ? (OUTSIDE as readonly string[]).includes(source)
        : rights.audience === 'partner' && partners.includes(source)
    if (source !== 'in_app' && !outside) {
      return json(403, { error: 'forbidden' })
    }
    const url = new URL(request.url)
    const query = url.searchParams
    // The messages a write put in the outbox leave after its response (foundations 12).
    if (request.method !== 'GET') deliverAfterResponse()
    return handler({
      rights,
      params,
      body: input,
      query,
      path: url.pathname,
      userAgent: request.headers.get('user-agent'),
      ip: clientIp(request),
      writer: (forHolder) =>
        writer(rights, {
          source: source as Writer['source'],
          onBehalfOfHolderId: rights.audience === 'investor' ? null : (forHolder ?? null),
        }),
    })
  })
}

/** Reads of a body's fields, typed; anything else is left out and the service refuses it. */
export const str = (input: Input, key: string): string | undefined =>
  typeof input[key] === 'string' ? (input[key] as string) : undefined
export const num = (input: Input, key: string): number | undefined =>
  typeof input[key] === 'number' && Number.isFinite(input[key]) ? (input[key] as number) : undefined
export const nullableNum = (input: Input, key: string): number | null | undefined =>
  input[key] === null ? null : num(input, key)
export const obj = (input: Input, key: string): Record<string, unknown> | undefined => {
  const v = input[key]
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined
}
export const strings = (input: Input, key: string): string[] | undefined => {
  const v = input[key]
  return Array.isArray(v) && v.every((x) => typeof x === 'string') ? (v as string[]) : undefined
}

export const page = (query: URLSearchParams) => ({
  cursor: query.get('cursor'),
  limit: query.has('limit') ? Number(query.get('limit')) : null,
})

let storage: Storage | undefined
/** The bucket, configured from the environment; null when it is not (the route answers 503). */
export function documentStorage(): Storage | null {
  if (storage) return storage
  try {
    // The seed's signed forms and statements, rendered at their first read (`seed-documents.ts`).
    storage = withSeedDocuments(
      withDemoStandIns(supabaseStorage(process.env)),
      seedRenderers(database),
    )
    return storage
  } catch {
    return null
  }
}
/** For tests: the store routes use. */
export function useStorage(store: Storage | undefined) {
  storage = store
}
export const storageUnavailable = () => json(503, { error: 'storage_unavailable' })

export type ReadingEngine = PaperEngine &
  AgreementEngine &
  EvidenceEngine &
  ReceivedEngine &
  RibEngine &
  InvoiceEngine &
  InstructionEngine &
  TeamRequestEngine &
  AddressEngine &
  IdentityEngine &
  ResidenceEngine &
  RegistryEngine &
  PieceEngine &
  KidEngine &
  AccountsEngine &
  OwnershipEngine
let engine: ReadingEngine | null | undefined
/**
 * The engine of the automatic reading (a paper form, #243; an evidence, #239; a RIB): Mistral, with the
 * dictation's key.
 * Without a key a reading and a filing answer 503: no form is filed unread.
 */
export function paperEngine(
  env: Record<string, string | undefined> = process.env,
): ReadingEngine | null {
  if (engine !== undefined) return engine
  const apiKey = env.MISTRAL_API_KEY?.trim()
  return apiKey ? mistralPaperEngine({ apiKey }) : null
}
/** For tests: the engine routes use; `null` for none, `undefined` for the environment's. */
export function usePaperEngine(next: ReadingEngine | null | undefined) {
  engine = next
}
export const readingUnavailable = () => json(503, { error: 'reading_unavailable' })

let rooms: VideoRooms | null | undefined
/** LiveKit, configured from the environment; null when it is not (the route answers 503). */
export const videoRooms = (): VideoRooms | null => (rooms === undefined ? videoRoomsFrom() : rooms)
/** For tests: the rooms the video route opens; `undefined` returns to the environment's. */
export function useVideoRooms(fake: VideoRooms | null | undefined) {
  rooms = fake
}
export const videoUnavailable = () => json(503, { error: 'video_unavailable' })

let laterTasks: ((task: () => Promise<void>) => void) | undefined
/**
 * Work that follows a write's answer (a piece read once filed, BO-41): run after the response,
 * within the request's life. Outside a request (a script) there is nothing to run it after.
 */
export function later(task: () => Promise<void>): void {
  if (laterTasks) {
    laterTasks(task)
    return
  }
  try {
    after(task)
  } catch {
    // Not inside a request.
  }
}
/** For tests: where the work after a response goes; `undefined` for `after`. */
export function useLater(next: ((task: () => Promise<void>) => void) | undefined) {
  laterTasks = next
}

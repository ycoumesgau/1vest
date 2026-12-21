import type { MessageKey } from '@1vest/i18n'
import { callCore, caller } from '@1vest/portal/server'
import type { BadgeTone } from '@1vest/ui'
import { at, write } from '@/lib/core'
import { managers } from '@/lib/invitation'
import type { Texts } from '@/lib/text'
import type { EntityKind, VehicleEntity } from '@/lib/tunnel'

/**
 * An entity's card on INV-60 by its file's state (D1 v271 `VehiculeEtats`, v236 `Vehicule`): its
 * badge, the line beside it, and whether it may be chosen. A file in review, with information
 * requested or a review due is chosen, what it lacks is handled at step 2; a restricted one is
 * not (its card disabled, the reason written), nor one compliance refused (D1 v276: the day of
 * the refusal, never its reason). A state withheld from the reader reads as nothing.
 */
export function cardOf(
  file: VehicleEntity['file'],
  withheld: boolean,
  x: Pick<Texts, 'say' | 'day'>,
): { badge: { tone: BadgeTone; label: string } | null; meta: string | null; disabled: boolean } {
  // A file the reader may not see the state of (a reader of one order, an outside adviser): no state is invented.
  if (withheld) return { badge: null, meta: null, disabled: false }
  const status = file?.status
  const badge = (tone: BadgeTone, key: MessageKey) => ({ tone, label: x.say(key) })
  if (status === 'approved' && file?.approvedAt)
    return {
      badge: badge('success', 'inv.group.entity.up_to_date'),
      meta: file.nextReviewAt
        ? x.say('inv.vehicle.file.review', {
            date: x.day(file.approvedAt),
            next: x.day(file.nextReviewAt),
          })
        : x.say('inv.vehicle.file.approved', { date: x.day(file.approvedAt) }),
      disabled: false,
    }
  if (status === 'submitted' || status === 'in_review')
    return {
      badge: badge('info', 'inv.vehicle.file.in_review'),
      meta: file?.sentAt ? x.say('inv.vehicle.file.sent', { date: x.day(file.sentAt) }) : null,
      disabled: false,
    }
  if (status === 'info_requested')
    return {
      badge: badge('warning', 'inv.vehicle.file.info_requested'),
      meta: x.say('inv.vehicle.file.info_requested.meta'),
      disabled: false,
    }
  if (status === 'update_due')
    return {
      badge: badge('warning', 'inv.vehicle.file.update_due'),
      meta: file?.nextReviewAt
        ? x.say('inv.vehicle.file.update_due.meta', { date: x.day(file.nextReviewAt) })
        : null,
      disabled: false,
    }
  if (status === 'restricted')
    return {
      badge: badge('error', 'inv.vehicle.file.restricted'),
      meta: x.say('inv.vehicle.file.restricted.meta'),
      disabled: true,
    }
  if (status === 'rejected')
    return {
      badge: badge('error', 'inv.vehicle.file.rejected'),
      // The frame draws the sentence with its day only: none is written without it.
      meta: file?.rejectedAt
        ? x.say('inv.vehicle.file.rejected.meta', { date: x.day(file.rejectedAt) })
        : null,
      disabled: true,
    }
  return {
    badge: badge('info', 'inv.vehicle.file.to_complete'),
    meta: !file || status === 'draft' ? x.say('inv.vehicle.file.to_constitute') : null,
    disabled: false,
  }
}

/**
 * The banner's sentence when the reader lost the right to choose (D1 v271 `VehiculeEtats`, v275
 * « qui gère l'équipe »): who to write to, one to three by name, then two of their number; the
 * team's administrator, unnamed, to a reader outside the group or when only the reader manages
 * it.
 */
export function lostBody(
  admins: Parameters<typeof managers>[0],
  say: (key: MessageKey, values?: Record<string, string>) => string,
) {
  const names = managers(admins)
  const n = Number(names.count)
  const key: MessageKey =
    n === 0
      ? 'inv.vehicle.lost.body.unnamed'
      : n === 1
        ? 'inv.vehicle.lost.body.one'
        : n === 2
          ? 'inv.vehicle.lost.body.two'
          : n === 3
            ? 'inv.vehicle.lost.body.three'
            : 'inv.vehicle.lost.body.many'
  return say(key, names)
}

/**
 * A company INV-60 « Une autre société » finds (#721 point 27; D1 v270 `VehiculeRecherche`, D1
 * (suite) v16 `VehiculeReelles`): the demo's, fictitious, which may be chosen (or is already the
 * group's, `in_group`, which the step selects instead), or the public register's, real, shown and
 * never chosen.
 */
export type VehicleCompany = {
  origin: 'demo' | 'register'
  registration: string | null
  name: string
  legalForm: string | null
  legalFormCode: string | null
  city: string | null
  seat: { line1: string; postalCode: string; city: string } | null
  registeredOn: string | null
  proposed: VehicleEntity['proposed']
  selectable: boolean
  reason: 'real_company' | 'in_group' | 'other_client' | null
  holderId: string | null
}

export type VehicleCompanies = { companies: VehicleCompany[]; registerUnavailable: boolean }

/**
 * The search's answer: the companies, or why there are none to show. `capped`: the day's searches
 * of the register are spent (429 `daily_cap`); `lost`: the step is no longer the reader's (403,
 * 404); `failed`: anything else.
 */
export type Searched =
  | { ok: true; q: string; found: VehicleCompanies }
  | { ok: false; why: 'capped' | 'lost' | 'failed' }

/** `GET subscriptions/{id}/vehicle/companies?q=`, with the session; an empty query lists the demo's. */
export async function searchCompanies(id: string, q: string): Promise<Searched> {
  const path = at`subscriptions/${id}/vehicle/companies`
  if (path.includes('!')) return { ok: false, why: 'lost' }
  const response = await callCore(`investor/${path}`, { ...(await caller()), query: { q } })
  if (response.status === 200) {
    return { ok: true, q, found: (await response.json()) as VehicleCompanies }
  }
  if (response.status === 429) return { ok: false, why: 'capped' }
  if (response.status === 403 || response.status === 404) return { ok: false, why: 'lost' }
  return { ok: false, why: 'failed' }
}

/** What « Une autre société » adds: a demo company by its number, or a foreign entity typed. */
export type AddedEntity =
  | { company: { registration: string } }
  | { foreign: { country: string; registration: string; name: string; legalForm: string } }

/** `POST subscriptions/{id}/vehicle` with the entity to add and its kind (#721 point 27). */
export const addVehicle = (
  id: string,
  entity: AddedEntity,
  entityKind: EntityKind,
  fundType: string | null = null,
) =>
  write<{ holderId?: string; error?: string; fields?: Record<string, string> }>(
    at`subscriptions/${id}/vehicle`,
    { ...entity, entityKind, ...(fundType ? { fundType } : {}) },
  )

/** One company of the search, as the step prints it (a card of `VehiculeRecherche`). */
export type CompanyRow = {
  /** The radio's value: its number, or its name for a demo entity stored with none. */
  key: string
  registration: string | null
  name: string
  /** « SAS · SIREN (fictif) 900 000 058 · Annecy · immatriculée le 08/06/2016 ». */
  line: string
  /** The group holds it already: the step selects that entity instead. */
  inGroup: string | null
  /** What the register holds, shown once picked (« Forme et immatriculation »). */
  facts: { key: string; label: string; value: string }[]
  /** The kind the step starts on: the register's proposal. */
  kind: EntityKind
  /** « Proposé à partir du registre : activité de holding »; null without a reason. */
  proposed: string | null
}

/** The search as the step shows it (D1 v270 `VehiculeRecherche`, D1 (suite) v16 `VehiculeReelles`). */
export type SearchView = {
  /** The line under the field (`role="status"`); null when the empty box says it all. */
  status: string | null
  /** No company of the demo to choose: a box first, with its title and whether to list them all. */
  empty: { title: string; body: string; all: boolean } | null
  demo: CompanyRow[]
  real: CompanyRow[]
  /** The sentence above the real group, which each real card points to. */
  realNote: string | null
  /** The register did not answer: said under the demo's companies. */
  unavailable: string | null
}

/** « 384 566 352 »: a SIREN by threes. */
const spaced = (number: string) => number.replace(/\s/g, '').replace(/(\d{3})(?=\d)/g, '$1 ')

/** The words of the search's answer, for the step. */
export function searchView(q: string, found: VehicleCompanies, x: Pick<Texts, 'say' | 'day'>) {
  const say = x.say as (key: MessageKey, values?: Record<string, string | number>) => string
  const formOf = (c: VehicleCompany) => {
    if (c.legalForm) return c.legalForm
    if (!c.legalFormCode) return null
    // « SAS » as the frame prints it; another form by its INSEE name, else its code.
    if (c.legalFormCode === '5710') return say('inv.vehicle.form.sas')
    const key = `registry.form.${c.legalFormCode}` as MessageKey
    const named: string | undefined = say(key)
    return typeof named === 'string' ? named : c.legalFormCode
  }
  const rowOf = (c: VehicleCompany): CompanyRow => {
    const form = formOf(c)
    return {
      key: c.registration ?? c.name,
      registration: c.registration,
      name: c.name,
      line: [
        form,
        c.registration
          ? c.origin === 'demo'
            ? say('inv.group.entity.siren', { number: spaced(c.registration) })
            : say('inv.vehicle.search.siren', { number: spaced(c.registration) })
          : null,
        c.city,
        c.registeredOn
          ? say('inv.vehicle.search.registered', { date: x.day(c.registeredOn) })
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
      inGroup: c.reason === 'in_group' ? c.holderId : null,
      // What the demo's register knows, as « Vehicule » shows a chosen entity (D1 v270).
      facts: [
        c.registeredOn && form
          ? {
              key: 'registration',
              label: say('inv.vehicle.registration'),
              value: say('inv.vehicle.registered', { form, date: x.day(c.registeredOn) }),
            }
          : null,
        c.seat
          ? {
              key: 'seat',
              label: say('inv.vehicle.seat'),
              value: [c.seat.line1, `${c.seat.postalCode} ${c.seat.city}`.trim()]
                .filter(Boolean)
                .join(', '),
            }
          : null,
      ].filter((f) => f !== null),
      kind: c.proposed.kind,
      proposed: c.proposed.from ? say(`inv.vehicle.proposed.${c.proposed.from}`) : null,
    }
  }
  // The demo's: those that may be chosen, and the group's own, which the step selects instead.
  const demo = found.companies
    .filter((c) => c.origin === 'demo' && (c.selectable || c.reason === 'in_group'))
    .map(rowOf)
  const real = found.companies.filter((c) => c.origin === 'register').map(rowOf)
  const n = demo.length + real.length
  const realSiren = /^\d{9}$/.test(q.replace(/[\s.]/g, '')) && real.length > 0
  const ceased = say('inv.vehicle.search.ceased')
  const status =
    n === 0
      ? null
      : found.registerUnavailable
        ? // The register down: the line counts what is listed (D1 (suite) v28, state 2).
          say(
            demo.length === 1
              ? 'inv.vehicle.search.found.demo_only.one'
              : 'inv.vehicle.search.found.demo_only.many',
            { n: demo.length },
          )
        : realSiren
          ? say('inv.vehicle.search.found.real_siren')
          : demo.length === 0
            ? say(
                real.length === 1
                  ? 'inv.vehicle.search.found.all_real.one'
                  : 'inv.vehicle.search.found.all_real.many',
                { n: real.length },
              )
            : real.length === 0
              ? `${say(n === 1 ? 'inv.vehicle.search.found.one' : 'inv.vehicle.search.found.many', { n })} ${ceased}`
              : `${say('inv.vehicle.search.found.mixed', {
                  n,
                  demo: demo.length,
                  real: say(
                    real.length === 1
                      ? 'inv.vehicle.search.found.real.one'
                      : 'inv.vehicle.search.found.real.many',
                    { n: real.length },
                  ),
                })} ${ceased}`
  // The register down never reads as « not found » (2026-12-06-company-register.md): with no
  // answer, the box speaks of the demonstration's companies alone.
  const empty: SearchView['empty'] =
    n === 0 && !found.registerUnavailable
      ? {
          title: say('inv.vehicle.search.none.title'),
          body: say('inv.vehicle.search.none.body', { q }),
          all: false,
        }
      : demo.length === 0
        ? {
            title: realSiren
              ? say('inv.vehicle.search.no_demo.siren')
              : say('inv.vehicle.search.no_demo.title', { q }),
            body: say('inv.vehicle.search.no_demo.body'),
            all: true,
          }
        : null
  return {
    status,
    empty,
    demo,
    real,
    realNote:
      real.length === 0
        ? null
        : say(
            real.length === 1
              ? 'inv.vehicle.search.real.note.one'
              : 'inv.vehicle.search.real.note.many',
          ),
    unavailable: found.registerUnavailable ? say('inv.vehicle.search.unavailable') : null,
  } satisfies SearchView
}

/**
 * A fund's type on the kind's line (D1 v278 `VehiculeEtats`, #790 point 5): « Fonds
 * d'investissement alternatif (FIA) » for « Fonds d'investissement », and, for an AIF, « Déclarée
 * par vous, à vérifier… » until compliance confirms it (BO-42 block 5), never on the file's
 * approval alone: an AIF set aside stays declared. Null for any other kind or unanswered.
 */
export function fundLineOf(
  e: { kind: string | null; fundType?: string | null; fundConfirmed?: boolean },
  x: Pick<Texts, 'say'>,
): { label: string; mark: string | null } | null {
  if (e.kind !== 'investment_fund' || !e.fundType) return null
  const say = x.say as (key: MessageKey) => string
  return {
    label: say(`inv.vehicle.fund.${e.fundType}` as MessageKey),
    mark: e.fundType === 'aif' && !e.fundConfirmed ? say('inv.vehicle.fund.declared') : null,
  }
}

/** An AIF compliance has not confirmed is never « Confirmée » (D1 v278): it stays declared. */
export const aifUnconfirmed = (e: {
  kind: string | null
  fundType?: string | null
  fundConfirmed?: boolean
}) => e.kind === 'investment_fund' && e.fundType === 'aif' && !e.fundConfirmed

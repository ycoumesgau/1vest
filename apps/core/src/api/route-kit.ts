import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { and, desc, eq } from 'drizzle-orm'
import { vi } from 'vitest'
import { unseal } from '../domain/auth/secrets'
import { connect } from '../domain/db/client'
import * as t from '../domain/db/schema'
import { createEmptyDatabase, runMigrations } from '../domain/db/testing'
import { seed } from '../domain/seed'
import { aliasAddress, mailbox } from '../domain/seed/personas'
import { closeDatabase } from './context'

/**
 * What the route tests share: a seeded database of their own behind the routes, a call to a
 * route module by its path under `src/app/v1`, and a session opened through the two sign-in
 * routes, the code read as the sender would. A test that stores documents sets the storage
 * itself. Imported by tests only.
 */
export type RouteKit = Awaited<ReturnType<typeof openRoutes>>
export type Json = Record<string, unknown>
type Audience = 'investor' | 'partner' | 'backoffice'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
const secret = 's'.repeat(40)
const portals = {
  INVESTOR_URL: 'https://investor.example.test',
  PARTNER_URL: 'https://partner.example.test',
  BACKOFFICE_URL: 'https://backoffice.example.test',
}

export async function openRoutes() {
  const database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  const conn = connect(database.url)
  await seed(conn.db, env)
  vi.stubEnv('DATABASE_URL', database.url)
  vi.stubEnv('AUTH_SECRET', secret)
  for (const [k, v] of Object.entries(portals)) vi.stubEnv(k, v)

  // The portal forwards the visitor's user agent on every call: a session signed in with one
  // keeps sending it.
  const agents = new Map<string, string>()

  async function call(
    method: string,
    route: string,
    params: Record<string, string>,
    options: {
      token?: string
      body?: unknown
      query?: Record<string, string>
      headers?: Record<string, string>
    } = {},
  ): Promise<{ status: number; body: Json }> {
    const module = (await import(
      /* @vite-ignore */ path.join(import.meta.dirname, '../app/v1', route, 'route.ts')
    )) as Record<string, (r: Request, c: unknown) => Promise<Response>>
    const handler = module[method]
    if (!handler) throw new Error(`no ${method} on ${route}`)
    const headers: Record<string, string> = {
      'x-forwarded-for': `198.51.100.${randomUUID()}`,
      ...options.headers,
    }
    if (options.token) {
      headers.authorization = `Bearer ${options.token}`
      const agent = agents.get(options.token)
      if (agent && !('user-agent' in headers)) headers['user-agent'] = agent
    }
    if (options.body !== undefined) headers['content-type'] = 'application/json'
    const search = options.query ? `?${new URLSearchParams(options.query)}` : ''
    const request = new Request(`http://core.test/v1/${route}${search}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    })
    const response = await handler(request, { params: Promise.resolve(params) })
    const text = await response.text()
    // A file (a PDF) is answered by its type, not parsed.
    const type = response.headers.get('content-type')
    if (type && !type.includes('json')) return { status: response.status, body: { type } }
    return { status: response.status, body: text ? (JSON.parse(text) as Json) : {} }
  }

  /** `userAgent` as the portal forwards it: the mobile shell's carries `APP_MARKER`. */
  async function signIn(alias: string, audience: Audience, userAgent?: string): Promise<string> {
    const email = aliasAddress(alias, mailbox(env))
    const asked = await call('POST', 'auth/[audience]/code', { audience }, { body: { email } })
    if (asked.status !== 202) throw new Error(`code refused: ${asked.status}`)
    const [row] = await conn.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientAddress, email),
          eq(t.outboxMessage.template, `sign-in.${audience}`),
        ),
      )
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const { code } = unseal(secret, row?.params.sealed as string) as { code: string }
    const opened = await call(
      'POST',
      'auth/[audience]/session',
      { audience },
      { body: { email, code }, headers: userAgent ? { 'user-agent': userAgent } : undefined },
    )
    if (opened.status !== 201) throw new Error(`session refused: ${opened.status}`)
    const token = opened.body.token as string
    if (userAgent) agents.set(token, userAgent)
    return token
  }

  /** A code to sign (INV-54) asked through its route, read from the outbox as the sender would. */
  async function signatureCode(token: string, id: string, purpose: 'sign' | 'mandate') {
    const asked = await call(
      'POST',
      '[audience]/subscriptions/[id]/signature-code',
      { audience: 'investor', id },
      { token, body: { purpose } },
    )
    if (asked.status !== 201) throw new Error(`signature code refused: ${asked.status}`)
    const [row] = await conn.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, 'signature-code'))
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    return (unseal(secret, row?.params.sealed as string) as { code: string }).code
  }

  /** The holder confirms a file (INV-48): a code asked through its route, then `confirm`. */
  async function confirmFile(token: string, id: string) {
    const asked = await call(
      'POST',
      '[audience]/files/[id]/confirmation-code',
      { audience: 'investor', id },
      { token, body: {} },
    )
    if (asked.status !== 201) return asked
    // The answer names where the code went, never the code (INV-48).
    if (Object.keys(asked.body).sort().join() !== 'expiresAt,to') throw new Error('code answered')
    const [row] = await conn.db
      .select()
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.template, 'signature-code'))
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    const { code } = unseal(secret, row?.params.sealed as string) as { code: string }
    return call(
      'POST',
      '[audience]/files/[id]/actions/[action]',
      { audience: 'investor', id, action: 'confirm' },
      { token, body: { code } },
    )
  }

  return {
    db: conn.db,
    /** The owner of the schemas: a test that adds a trigger or a function connects as it. */
    migratorUrl: database.migratorUrl,
    call,
    signIn,
    signatureCode,
    confirmFile,
    close: async () => {
      vi.unstubAllEnvs()
      await closeDatabase()
      await conn.pool.end()
      await database.drop()
    },
  }
}

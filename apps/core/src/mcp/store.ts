import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import type { MCP_EVENT_TYPES } from '../cms/collections/McpJournal'
import type { Builder } from '../cms/payload-types'
import type { AuthorizeRequest } from './oauth/authorize-request'
import type { StoredAuthorization, StoredAuthorizationCode } from './oauth/grants'

/**
 * Persistence of the CMS connector's authorization server (`2026-12-06-cms-connector.md`):
 * codes, connections and the journal.
 *
 * Why `overrideAccess: true` here and nowhere else in the connector: `/oauth/token` is called
 * by Claude's servers with no session. Nobody is signed in while a code is exchanged or a token
 * rotated; that exchange is what establishes the identity. And these collections are closed to
 * every API caller, the builders included: this module is their only writer.
 */

export type McpBuilder = Builder & { collection: 'builders' }

/**
 * The builder behind a `sub`, read again on every call; `null` once the account is gone, or while
 * it is locked after failed sign-ins (the connector does not open what the admin keeps shut).
 */
export const findBuilder = async (
  payload: Payload,
  builderId: string,
  now: Date = new Date(),
): Promise<McpBuilder | null> => {
  if (!/^[1-9][0-9]{0,15}$/.test(builderId)) return null
  try {
    const found = (await payload.findByID({
      collection: 'builders',
      id: Number(builderId),
      depth: 0,
      overrideAccess: true,
      // `lockUntil` is hidden; the secrets read with it go no further than this function.
      showHiddenFields: true,
    })) as Builder & Record<string, unknown>
    const {
      hash,
      salt,
      resetPasswordToken,
      resetPasswordExpiration,
      resetPasswordRequestedAt,
      loginAttempts,
      sessions,
      ...builder
    } = found
    const lockedUntil = builder.lockUntil ? Date.parse(builder.lockUntil) : Number.NaN
    if (lockedUntil > now.getTime()) return null
    return { ...builder, collection: 'builders' }
  } catch {
    return null
  }
}

/** The id a relation holds; empty once the builder was deleted, which no lookup accepts. */
const relationId = (value: unknown): string => {
  if (value === null || value === undefined) return ''
  return typeof value === 'object' ? String((value as { id: unknown }).id) : String(value)
}

// ── Codes ───────────────────────────────────────────────────────────────────

export const createAuthorizationCode = async (
  payload: Payload,
  entry: {
    readonly codeHash: string
    readonly userId: string
    readonly request: AuthorizeRequest
    readonly expiresAt: Date
  },
): Promise<void> => {
  await payload.create({
    collection: 'mcp-codes',
    overrideAccess: true,
    data: {
      codeHash: entry.codeHash,
      builder: Number(entry.userId),
      clientId: entry.request.client.clientId,
      redirectUri: entry.request.redirectUri,
      codeChallenge: entry.request.codeChallenge,
      resource: entry.request.resource,
      expiresAt: entry.expiresAt.toISOString(),
    },
  })
}

export const findAuthorizationCode = async (
  payload: Payload,
  codeHash: string,
): Promise<StoredAuthorizationCode | null> => {
  const { docs } = await payload.find({
    collection: 'mcp-codes',
    where: { codeHash: { equals: codeHash } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = docs[0]
  if (!doc) return null
  return {
    clientId: doc.clientId,
    redirectUri: doc.redirectUri,
    codeChallenge: doc.codeChallenge,
    resource: doc.resource ?? null,
    userId: relationId(doc.builder),
    expiresAt: doc.expiresAt,
  }
}

// ── Grants ──────────────────────────────────────────────────────────────────

export type LoadedAuthorization = StoredAuthorization & {
  readonly id: string
  readonly userId: string
}

export const findAuthorization = async (
  payload: Payload,
  id: string,
): Promise<LoadedAuthorization | null> => {
  if (!/^[1-9][0-9]{0,15}$/.test(id)) return null
  const { docs } = await payload.find({
    collection: 'mcp-connections',
    where: { id: { equals: Number(id) } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = docs[0]
  if (!doc) return null
  const rotated = Array.isArray(doc.rotatedRefreshHashes) ? doc.rotatedRefreshHashes : []
  return {
    id: String(doc.id),
    userId: relationId(doc.builder),
    clientId: doc.clientId,
    refreshTokenHash: doc.refreshTokenHash ?? null,
    rotatedRefreshHashes: rotated.filter((hash): hash is string => typeof hash === 'string'),
    lastUsedAt: doc.lastUsedAt,
    revokedAt: doc.revokedAt ?? null,
  }
}

/**
 * Creates the grant born from a code. The UNIQUE constraint on `codeHash` is
 * the single-use lock: a second exchange of the same code fails in the
 * database, and the caller revokes the grant that code already opened
 * (RFC 6749 §4.1.2).
 */
export const createAuthorizationFromCode = async (
  payload: Payload,
  entry: {
    readonly userId: string
    readonly clientId: string
    readonly codeHash: string
    readonly refreshTokenHash: string
    readonly now: Date
  },
): Promise<
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly existingId: string | null }
> => {
  try {
    const doc = await payload.create({
      collection: 'mcp-connections',
      overrideAccess: true,
      data: {
        builder: Number(entry.userId),
        clientId: entry.clientId,
        codeHash: entry.codeHash,
        refreshTokenHash: entry.refreshTokenHash,
        rotatedRefreshHashes: [],
        lastUsedAt: entry.now.toISOString(),
      },
    })
    return { ok: true, id: String(doc.id) }
  } catch (error) {
    const { docs } = await payload.find({
      collection: 'mcp-connections',
      where: { codeHash: { equals: entry.codeHash } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const found = docs[0]
    // Another failure than uniqueness is not dressed up as a reuse.
    if (!found) throw error
    return { ok: false, existingId: String(found.id) }
  }
}

type Drizzle = { execute: (query: unknown) => Promise<unknown> }

/**
 * Rotates the refresh token only if the one presented is still the current one: a compare and
 * set in one statement. Two exchanges of the same token at once (a stolen copy and the real
 * client) cannot both succeed: the second updates nothing and is treated as a reuse.
 */
export const rotateRefreshToken = async (
  payload: Payload,
  entry: {
    readonly id: string
    readonly presentedHash: string
    readonly refreshTokenHash: string
    readonly rotated: readonly string[]
    readonly now: Date
  },
): Promise<boolean> => {
  const drizzle = (payload.db as unknown as { drizzle: Drizzle }).drizzle
  const result = (await drizzle.execute(sql`
    UPDATE cms.mcp_connections SET refresh_token_hash = ${entry.refreshTokenHash},
        rotated_refresh_hashes = ${JSON.stringify(entry.rotated)}::jsonb,
        last_used_at = ${entry.now.toISOString()},
        updated_at = now()
    WHERE id = ${Number(entry.id)}
      AND refresh_token_hash = ${entry.presentedHash}
      AND revoked_at IS NULL
    RETURNING id
  `)) as { rows?: unknown[] }
  return (result.rows ?? []).length === 1
}

/** Closes the lineage: no current token any more; the row stays as a trace. */
export const revokeAuthorization = async (
  payload: Payload,
  entry: {
    readonly id: string
    readonly reason: 'refresh_reuse' | 'code_reuse'
    readonly now: Date
  },
): Promise<void> => {
  await payload.update({
    collection: 'mcp-connections',
    id: Number(entry.id),
    overrideAccess: true,
    data: {
      refreshTokenHash: null,
      revokedAt: entry.now.toISOString(),
      revokedReason: entry.reason,
    },
  })
}

// ── Journal ─────────────────────────────────────────────────────────────────

export type McpEventType = (typeof MCP_EVENT_TYPES)[number]

/** One line per event. Never a token, a code or a hash. */
export const recordMcpEvent = async (
  payload: Payload,
  entry: {
    readonly type: McpEventType
    readonly userId?: string | null
    readonly authorizationId?: string | null
    readonly clientId?: string | null
    readonly tool?: string
    readonly target?: string | null
    readonly isError?: boolean
    readonly details?: Record<string, unknown>
  },
  /** The request or transaction of the change it records, so both commit or neither does. */
  req?: Partial<PayloadRequest> | { readonly transactionID?: number | string },
): Promise<void> => {
  await payload.create({
    collection: 'mcp-journal',
    overrideAccess: true,
    ...(req ? { req: req as Partial<PayloadRequest> } : {}),
    data: {
      type: entry.type,
      builder: entry.userId ? Number(entry.userId) : null,
      connection: entry.authorizationId ?? null,
      clientId: entry.clientId ?? null,
      tool: entry.tool ?? null,
      target: entry.target ?? null,
      isError: entry.isError ?? false,
      details: entry.details ?? null,
    },
  })
}

/**
 * The pure half of the CMS connector's authorization server (`2026-12-06-cms-connector.md`):
 * configuration, authorization request, tokens and grants, without a database.
 */
import { SignJWT } from 'jose'
import { beforeAll, describe, expect, it } from 'vitest'

import { clientRedirect, validateAuthorizeRequest } from './authorize-request'
import { CLAUDE_APPS_CLIENT, CLAUDE_CODE_CLIENT } from './client'
import { loadMcpOAuthConfig, type McpOAuthConfig } from './config'
import {
  decideCodeExchange,
  decideRefresh,
  nextRotatedHashes,
  parseRefreshToken,
  REFRESH_IDLE_TTL_SECONDS,
} from './grants'
import { s256 } from './pkce'
import { newOpaqueSecret } from './secrets'
import { testMcpConfig, testMcpEnv } from './test-config'
import {
  signAccessToken,
  signConsentTicket,
  verifyAccessToken,
  verifyConsentTicket,
} from './tokens'

let config: McpOAuthConfig
const now = new Date('2026-10-20T12:00:00Z')
const verifier = 'v'.repeat(64)
const challenge = s256(verifier)

const params = (overrides: Record<string, string | null> = {}) => {
  const base: Record<string, string | null> = {
    client_id: CLAUDE_APPS_CLIENT.clientId,
    redirect_uri: 'https://claude.ai/api/mcp/auth_callback',
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'xyz',
    ...overrides,
  }
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(base)) if (value !== null) search.set(name, value)
  return search
}

beforeAll(async () => {
  config = await testMcpConfig()
})

describe('configuration', () => {
  it('stays closed unless enabled, with a public URL and a private EC key', async () => {
    const env = await testMcpEnv()
    expect((await loadMcpOAuthConfig({ ...env, ENABLE_MCP: 'false' })).ok).toBe(false)
    expect((await loadMcpOAuthConfig({ ...env, CORE_URL: 'http://example.com' })).ok).toBe(false)
    expect((await loadMcpOAuthConfig({ ...env, CORE_URL: 'https://example.com/path' })).ok).toBe(
      false,
    )
    const { d: _private, ...publicJwk } = JSON.parse(env.MCP_OAUTH_SIGNING_KEY ?? '') as Record<
      string,
      string
    >
    expect(
      (await loadMcpOAuthConfig({ ...env, MCP_OAUTH_SIGNING_KEY: JSON.stringify(publicJwk) })).ok,
    ).toBe(false)
    expect((await loadMcpOAuthConfig(env)).ok).toBe(true)
  })

  it('opens with a key as WebCrypto exports it, which then signs and verifies', async () => {
    // The command of the owed setup: the export carries `key_ops: ["sign"]` and `ext`.
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
    ])
    const exported = await crypto.subtle.exportKey('jwk', pair.privateKey)
    expect(exported.key_ops).toEqual(['sign'])
    const env = {
      ...(await testMcpEnv()),
      MCP_OAUTH_SIGNING_KEY: JSON.stringify({ ...exported, kid: 'mcp-1' }),
    }
    const loaded = await loadMcpOAuthConfig(env)
    if (!loaded.ok) throw new Error(loaded.reason)
    const claims = { sub: '1', clientId: CLAUDE_APPS_CLIENT.clientId, authorizationId: 'a' }
    const token = await signAccessToken(claims, loaded.config, now)
    expect(await verifyAccessToken(token, loaded.config, now)).toEqual(claims)
    const otherAlg = JSON.stringify({ ...exported, kid: 'mcp-1', alg: 'ES384' })
    const refused = await loadMcpOAuthConfig({ ...env, MCP_OAUTH_SIGNING_KEY: otherAlg })
    expect(refused).toEqual({ ok: false, reason: 'bad-key' })
    for (const key_ops of [['verify'], null, 'sign']) {
      const raw = JSON.stringify({ ...exported, kid: 'mcp-1', key_ops })
      expect(await loadMcpOAuthConfig({ ...env, MCP_OAUTH_SIGNING_KEY: raw })).toEqual({
        ok: false,
        reason: 'bad-key',
      })
    }
  })

  it('refuses a P-384 key (jose refuses it too) or a value that is not a key object', async () => {
    const env = await testMcpEnv()
    const p384 = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-384' }, true, [
      'sign',
    ])
    const exported = await crypto.subtle.exportKey('jwk', p384.privateKey)
    for (const raw of [JSON.stringify({ ...exported, kid: 'mcp-1' }), 'null', '[]', '"key"', '1']) {
      expect(await loadMcpOAuthConfig({ ...env, MCP_OAUTH_SIGNING_KEY: raw })).toEqual({
        ok: false,
        reason: 'bad-key',
      })
    }
  })
})

describe('authorization request', () => {
  it('accepts a request from Claude', () => {
    const result = validateAuthorizeRequest(params(), { resource: config.resource })
    expect(result.ok).toBe(true)
  })

  it('accepts Claude Code on any loopback port, and nothing else', () => {
    const code = (uri: string) =>
      validateAuthorizeRequest(
        params({ client_id: CLAUDE_CODE_CLIENT.clientId, redirect_uri: uri }),
        {
          resource: config.resource,
        },
      ).ok
    expect(code('http://localhost:53682/callback')).toBe(true)
    expect(code('http://127.0.0.1:1234/callback')).toBe(true)
    expect(code('http://localhost.evil.com/callback')).toBe(false)
    expect(code('https://localhost:53682/callback')).toBe(false)
    expect(code('http://localhost:53682/callback/../steal')).toBe(false)
    // A port outside 1-65535 would make the redirect throw after consent.
    expect(code('http://localhost:65535/callback')).toBe(true)
    expect(code('http://localhost:65536/callback')).toBe(false)
    expect(code('http://localhost:0/callback')).toBe(false)
  })

  it.each([
    ['an unknown client', { client_id: 'other' }, 'client'],
    ['another redirect', { redirect_uri: 'https://evil.example/cb' }, 'redirect'],
    ['no redirect', { redirect_uri: null }, 'redirect'],
    ['a plain PKCE method', { code_challenge_method: 'plain' }, 'pkce'],
    ['no PKCE', { code_challenge: null }, 'pkce'],
    ['another response type', { response_type: 'token' }, 'malformed'],
    ['another resource', { resource: 'https://evil.example/mcp' }, 'resource'],
  ])('refuses %s', (_label, overrides, reason) => {
    const result = validateAuthorizeRequest(params(overrides), { resource: config.resource })
    expect(result).toEqual({ ok: false, reason })
  })

  it('returns state and issuer to the client', () => {
    const url = new URL(
      clientRedirect(
        { redirectUri: 'https://claude.ai/api/mcp/auth_callback', state: 's' },
        { code: 'c' },
        config.issuer,
      ),
    )
    expect(url.searchParams.get('state')).toBe('s')
    expect(url.searchParams.get('iss')).toBe(config.issuer)
  })
})

describe('tokens', () => {
  const claims = { sub: '1', clientId: CLAUDE_APPS_CLIENT.clientId, authorizationId: '7' }

  it('verifies its own access token', async () => {
    const token = await signAccessToken(claims, config, now)
    expect(await verifyAccessToken(token, config, now)).toEqual(claims)
  })

  it('refuses an expired token, a token of another key, and a consent ticket', async () => {
    const token = await signAccessToken(claims, config, now)
    expect(await verifyAccessToken(token, config, new Date(now.getTime() + 3601_000))).toBeNull()
    expect(await verifyAccessToken(token, await testMcpConfig('other'), now)).toBeNull()
    const validated = validateAuthorizeRequest(params(), { resource: config.resource })
    if (!validated.ok) throw new Error('invalid')
    const ticket = await signConsentTicket({ userId: '1', request: validated.request }, config, now)
    expect(await verifyAccessToken(ticket, config, now)).toBeNull()
  })

  it('refuses a token issued for another resource or by another issuer', async () => {
    const elsewhere = await signAccessToken(
      claims,
      { ...config, resource: 'https://other.example/mcp' },
      now,
    )
    expect(await verifyAccessToken(elsewhere, config, now)).toBeNull()
    const foreign = await signAccessToken(
      claims,
      { ...config, issuer: 'https://other.example' },
      now,
    )
    expect(await verifyAccessToken(foreign, config, now)).toBeNull()
  })

  it('refuses a token signed with HS256 under any secret', async () => {
    const forged = await new SignJWT({ client_id: claims.clientId, aid: '7' })
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setIssuer(config.issuer)
      .setAudience(config.resource)
      .setSubject('1')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode('secret'))
    expect(await verifyAccessToken(forged, config, new Date())).toBeNull()
  })

  it('refuses a token of this key and audience that is not typed as an access token', async () => {
    const shaped = (typ: string) =>
      new SignJWT({ client_id: claims.clientId, aid: '7' })
        .setProtectedHeader({ alg: 'ES256', typ, kid: config.kid })
        .setIssuer(config.issuer)
        .setAudience(config.resource)
        .setSubject('1')
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(config.signingKey)
    expect(await verifyAccessToken(await shaped('at+jwt'), config, new Date())).toEqual(claims)
    expect(
      await verifyAccessToken(await shaped('1vest-mcp-consent+jwt'), config, new Date()),
    ).toBeNull()
  })

  it('round-trips a consent ticket and expires it', async () => {
    const validated = validateAuthorizeRequest(params(), { resource: config.resource })
    if (!validated.ok) throw new Error('invalid')
    const ticket = await signConsentTicket({ userId: '1', request: validated.request }, config, now)
    const ok = await verifyConsentTicket(ticket, config, now)
    expect(ok.ok && ok.ticket.userId).toBe('1')
    expect(await verifyConsentTicket(ticket, config, new Date(now.getTime() + 601_000))).toEqual({
      ok: false,
      reason: 'expired',
    })
  })
})

describe('grants', () => {
  const code = {
    clientId: CLAUDE_APPS_CLIENT.clientId,
    redirectUri: 'https://claude.ai/api/mcp/auth_callback',
    codeChallenge: challenge,
    resource: null,
    userId: '1',
    expiresAt: new Date(now.getTime() + 60_000).toISOString(),
  }
  const input = {
    clientId: code.clientId,
    redirectUri: code.redirectUri,
    codeVerifier: verifier,
    resource: null,
  }

  it('exchanges a valid code', () => {
    expect(decideCodeExchange(code, input, now)).toEqual({
      ok: true,
      userId: '1',
      clientId: code.clientId,
    })
  })

  it.each([
    ['an expired code', { ...code, expiresAt: now.toISOString() }, input, 'expired'],
    [
      'another client',
      code,
      { ...input, clientId: CLAUDE_CODE_CLIENT.clientId },
      'client_mismatch',
    ],
    ['another redirect', code, { ...input, redirectUri: null }, 'redirect_mismatch'],
    ['a wrong verifier', code, { ...input, codeVerifier: 'w'.repeat(64) }, 'pkce_failed'],
    [
      'another resource',
      { ...code, resource: 'http://localhost:3000/mcp' },
      { ...input, resource: 'https://other.example/mcp' },
      'resource_mismatch',
    ],
  ])('refuses %s', (_label, stored, presented, reason) => {
    expect(decideCodeExchange(stored, presented, now)).toEqual({ ok: false, reason })
  })

  const grant = {
    clientId: code.clientId,
    refreshTokenHash: 'current',
    rotatedRefreshHashes: ['old'],
    lastUsedAt: now.toISOString(),
    revokedAt: null,
  }

  it('rotates the current refresh token, revokes on a rotated one', () => {
    expect(
      decideRefresh(grant, { presentedHash: 'current', clientId: grant.clientId }, now),
    ).toEqual({ kind: 'rotate' })
    expect(decideRefresh(grant, { presentedHash: 'old', clientId: grant.clientId }, now)).toEqual({
      kind: 'revoke_lineage',
    })
    expect(nextRotatedHashes(grant)).toEqual(['old', 'current'])
  })

  it('refuses a revoked or idle grant', () => {
    const later = new Date(now.getTime() + REFRESH_IDLE_TTL_SECONDS * 1000)
    expect(
      decideRefresh(grant, { presentedHash: 'current', clientId: grant.clientId }, later),
    ).toEqual({
      kind: 'refuse',
      reason: 'expired',
    })
    expect(
      decideRefresh(
        { ...grant, revokedAt: now.toISOString() },
        { presentedHash: 'current', clientId: grant.clientId },
        now,
      ),
    ).toEqual({ kind: 'refuse', reason: 'revoked' })
  })

  it('refuses a current token presented by another client', () => {
    expect(
      decideRefresh(
        grant,
        { presentedHash: 'current', clientId: CLAUDE_CODE_CLIENT.clientId },
        now,
      ),
    ).toEqual({ kind: 'refuse', reason: 'client_mismatch' })
  })

  it('tells a token it never issued nothing about the connection', () => {
    for (const stored of [
      grant,
      { ...grant, revokedAt: now.toISOString() },
      { ...grant, clientId: CLAUDE_CODE_CLIENT.clientId },
    ]) {
      expect(
        decideRefresh(stored, { presentedHash: 'guess', clientId: grant.clientId }, now),
      ).toEqual({ kind: 'refuse', reason: 'unknown' })
    }
  })

  it('parses only well-formed refresh tokens', () => {
    const secret = newOpaqueSecret()
    expect(parseRefreshToken(`12.${secret}`)).toEqual({ authorizationId: '12', secret })
    expect(parseRefreshToken(`012.${secret}`)).toBeNull()
    expect(parseRefreshToken(`12.short`)).toBeNull()
    expect(parseRefreshToken(`1 OR 1=1.${secret}`)).toBeNull()
  })
})

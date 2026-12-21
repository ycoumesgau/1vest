import { afterEach, describe, expect, it, vi } from 'vitest'
import { assertBootEnv, missingBootEnv, REQUIRED_AT_BOOT } from './boot'
import { register } from './instrumentation'

const long = 'x'.repeat(32)
const complete = {
  DATABASE_URL: 'postgres://x',
  PAYLOAD_SECRET: 's',
  CORE_URL: 'https://c',
  AUTH_SECRET: long,
  PORTAL_KEY: long,
  INVESTOR_URL: 'https://i',
  PARTNER_URL: 'https://p',
  BACKOFFICE_URL: 'https://b',
}

describe('boot', () => {
  it('refuses to start without any of its settings', () => {
    expect(() => assertBootEnv({})).toThrow(new RegExp(REQUIRED_AT_BOOT.join(', ')))
    for (const name of REQUIRED_AT_BOOT) {
      expect(() => assertBootEnv({ ...complete, [name]: undefined }), name).toThrow(name)
      expect(() => assertBootEnv({ ...complete, [name]: ' ' }), name).toThrow(name)
    }
  })

  it('names the sign-in secrets and the portals among them', () => {
    for (const name of ['AUTH_SECRET', 'PORTAL_KEY', 'INVESTOR_URL', 'PARTNER_URL']) {
      expect((REQUIRED_AT_BOOT as readonly string[]).includes(name), name).toBe(true)
    }
  })

  it('refuses a sign-in secret or a portal key shorter than 32 characters', () => {
    expect(() => assertBootEnv({ ...complete, AUTH_SECRET: 'short' })).toThrow(/AUTH_SECRET/)
    expect(() => assertBootEnv({ ...complete, PORTAL_KEY: 'x'.repeat(31) })).toThrow(/PORTAL_KEY/)
  })

  it("refuses a portal's address that is not an absolute https address", () => {
    for (const value of ['investor.example.test', 'http://investor.example.test', 'ftp://i']) {
      expect(() => assertBootEnv({ ...complete, INVESTOR_URL: value }), value).toThrow(
        /^core refuses to start: INVESTOR_URL not an absolute https address$/,
      )
    }
    expect(() => assertBootEnv({ ...complete, PARTNER_URL: 'http://localhost:3002' })).not.toThrow()
  })

  it('starts when all are set, and never prints a value', () => {
    expect(missingBootEnv(complete)).toEqual([])
    expect(() => assertBootEnv(complete)).not.toThrow()
    expect(() => assertBootEnv({ ...complete, AUTH_SECRET: 'secret-value' })).toThrow(
      /^core refuses to start: AUTH_SECRET shorter than 32$/,
    )
  })
})

describe('instrumentation', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('runs the boot check when the Node server starts', () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    vi.stubEnv('DATABASE_URL', '')
    expect(() => register()).toThrow(/core refuses to start/)
  })

  it('says which route to Postgres the server takes, never its address', () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    for (const [name, value] of Object.entries(complete)) vi.stubEnv(name, value)
    const password = 'p4ssw0rd-never-logged'
    vi.stubEnv(
      'DATABASE_URL',
      ['postgresql://core_app.ref:', password, '@aws-0-eu-west-3.pooler.supabase.com:5432'].join(
        '',
      ),
    )
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      register()
      const lines = log.mock.calls.map((call) => call.join(' '))
      expect(lines).toEqual([
        "core: the server reaches Postgres through Supabase's transaction pooler (port 6543)",
      ])
    } finally {
      log.mockRestore()
    }
  })

  it("takes the migration role's address out of the server's environment at start", () => {
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    for (const [name, value] of Object.entries(complete)) vi.stubEnv(name, value)
    vi.stubEnv('MIGRATION_DATABASE_URL', 'postgresql://core_migrator.ref:x@host:5432/postgres')
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    try {
      register()
      expect('MIGRATION_DATABASE_URL' in process.env).toBe(false)
    } finally {
      log.mockRestore()
    }
  })
})

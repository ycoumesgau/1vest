import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Rights } from '../access/authorize'
import { describeApi, forReaders, handlersOf } from './describe'
import { readApiDescription } from './read'

const ROOT = path.join(__dirname, '..', '..', 'app', 'v1')

function tree(files: Record<string, string>): string {
  const root = mkdtempSync(path.join(tmpdir(), 'api-'))
  for (const [file, source] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
    writeFileSync(path.join(root, file), source)
  }
  return root
}

const rights = (audience: Rights['audience'], staffRoles: Rights['staffRoles']): Rights => ({
  sessionId: 's',
  userId: 'u',
  audience,
  grants: [],
  firms: [],
  staffRoles,
})

describe('BO-93 « Documentation de l’API »', () => {
  it('reads each exported handler with the comment right above it, or the previous one’s', () => {
    expect(handlersOf('// plain\nexport function GET() {}')).toEqual([
      { method: 'GET', what: null },
    ])
    const source = [
      "import x from 'y'",
      '/**',
      ' * Lists `them`.',
      ' *   On two lines.',
      ' */',
      'export const GET = route(async () => x)',
      '// a plain comment is not a description',
      'export async function POST() {}',
      'export { GET as HEAD }',
      '/** Not a handler. */',
      'export const anonymous = []',
    ].join('\n')
    expect(handlersOf(source)).toEqual([
      { method: 'GET', what: 'Lists them. On two lines.' },
      { method: 'POST', what: 'Lists them. On two lines.' },
    ])
  })

  it('drops the project’s own references from what an integrator reads', () => {
    expect(forReaders('« Remplir » (#239, D2 PAR-33-remplir): { documentId }, read.')).toBe(
      '« Remplir »: { documentId }, read.',
    )
    expect(
      forReaders('D2 PAR-33 « Déposer » (D2 v184 `x` 18 f), (investor PRD 5) kept (here).'),
    ).toBe('PAR-33 « Déposer », kept (here).')
    expect(
      forReaders('Sortir (states 8 and 9) or (owner, 25 November) or (BO-80’s list, #1126).'),
    ).toBe('Sortir or or.')
    expect(forReaders('?scope=mine|firm (the default), a page (foundations 6.3).')).toBe(
      '?scope=mine|firm (the default), a page.',
    )
  })

  it('turns folders into a path, drops groups, and sorts by family', () => {
    const root = tree({
      '[audience]/subscriptions/[id]/route.ts': '/** One. */\nexport const GET = 1',
      '[audience]/(staff)/outbox/route.ts': '/** Out. */\nexport const POST = 1',
      'health/route.ts': 'export const GET = 1',
      '[audience]/novel/[...rest]/route.ts': '/** New. */\nexport const DELETE = 1',
      '[audience]/subscriptions/route.ts':
        '/** All. */\nexport const POST = 1\n/** List. */\nexport const GET = 1',
    })
    const api = describeApi(root)
    expect(api.total).toBe(6)
    expect(api.families.map((f) => f.key)).toEqual(['subscriptions', 'outbox', 'access', 'other'])
    expect(api.families[0]?.routes).toEqual([
      { method: 'GET', path: '/v1/{audience}/subscriptions', what: 'List.' },
      { method: 'POST', path: '/v1/{audience}/subscriptions', what: 'All.' },
      { method: 'GET', path: '/v1/{audience}/subscriptions/{id}', what: 'One.' },
    ])
    expect(api.families[1]?.routes[0]?.path).toBe('/v1/{audience}/outbox')
    expect(api.families[3]?.routes[0]?.path).toBe('/v1/{audience}/novel/{rest}')
  })

  it('describes the real API, every handler with what it does', () => {
    const api = describeApi(ROOT)
    expect(api.total).toBeGreaterThan(100)
    const silent = api.families.flatMap((f) => f.routes.filter((r) => !r.what))
    expect(silent.map((r) => `${r.method} ${r.path}`)).toEqual([])
    const all = api.families.flatMap((f) => f.routes)
    expect(all.some((r) => r.path === '/v1/{audience}/api-description')).toBe(true)
    // Counted apart: every handler a route file exports, its own or re-exported, is listed.
    const HANDLER = /^(GET|POST|PUT|PATCH|DELETE)$/
    let exported = 0
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name === 'route.ts') {
          const source = readFileSync(full, 'utf8')
          const own = /^export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b/gm
          exported += [...source.matchAll(own)].length
          for (const m of source.matchAll(/^export \{([^}]*)\} from/gm))
            exported += (m[1] ?? '').split(',').filter((n) => HANDLER.test(n.trim())).length
        }
      }
    }
    walk(ROOT)
    expect(api.total).toBe(exported)
    // A wrapped handler says what its function does, not what the wrapper does.
    const find = (method: string, p: string) =>
      all.find((r) => r.method === method && r.path === p)?.what
    expect(find('POST', '/v1/auth/{audience}/code')).toBeTruthy()
    expect(find('POST', '/v1/auth/{audience}/code')).not.toMatch(/visitor context/)
    // A re-exported handler says what the handler it re-exports does.
    expect(find('PUT', '/v1/{audience}/holders/{id}/entity-file/identity')).toBe(
      find('PUT', '/v1/{audience}/subscriptions/{id}/entity-file/identity'),
    )
  })

  it('traces the route files into the deployed function, under an escaped key', () => {
    const config = readFileSync(path.join(ROOT, '..', '..', '..', 'next.config.ts'), 'utf8')
    // Unescaped, `[audience]` is a glob class: the function would hold no route file.
    expect(config).toContain(
      String.raw`'/v1/\\[audience\\]/api-description': ['./src/app/v1/**/route.ts']`,
    )
  })

  it('is the administrator’s alone', () => {
    const root = tree({ 'health/route.ts': '/** Up. */\nexport const GET = 1' })
    const now = '2026-12-15T20:00:00.000Z'
    expect(readApiDescription(rights('backoffice', ['sales', 'compliance']), root, now)).toEqual({
      ok: false,
      status: 403,
      error: 'forbidden',
    })
    expect(readApiDescription(rights('partner', ['admin']), root, now).ok).toBe(false)
    const read = readApiDescription(rights('backoffice', ['admin']), root, now)
    expect(read.ok && read.value.total).toBe(1)
    expect(read.ok && read.value.generatedAt).toBe(now)
  })
})

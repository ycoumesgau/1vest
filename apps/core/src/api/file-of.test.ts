import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fileOf } from './file-of'

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'

describe('whose entity file a route reaches (#1176)', () => {
  it('an order’s under `subscriptions`, the entity’s own under `holders`', () => {
    expect(
      fileOf({ params: { id: ID }, path: `/v1/investor/subscriptions/${ID}/entity-file` }),
    ).toBe(ID)
    expect(
      fileOf({ params: { id: ID }, path: `/v1/investor/holders/${ID}/entity-file/tax/form` }),
    ).toEqual({ holder: ID })
  })

  it('reads the segment after the audience, not a word further on', () => {
    // A section or a person named « holders » never turns an order's file into an entity's.
    expect(
      fileOf({ params: { id: ID }, path: `/v1/investor/subscriptions/${ID}/entity-file/holders` }),
    ).toBe(ID)
  })
})

/** Every `route.ts` under a folder, by its path relative to it. */
const routesUnder = (root: string, at = ''): string[] =>
  readdirSync(join(root, at), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? routesUnder(root, join(at, e.name))
      : e.name === 'route.ts'
        ? [join(at, e.name)]
        : [],
  )
const V1 = resolve(dirname(fileURLToPath(import.meta.url)), '../app/v1/[audience]')
const ORDER = join(V1, 'subscriptions/[id]/entity-file')
const HOLDER = join(V1, 'holders/[id]/entity-file')
const methods = (source: string) =>
  [...source.matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)]
    .map((m) => m[1])
    .sort()

describe('the entity’s own routes (#1176)', () => {
  it('serve every sub-path of an order’s, by that sub-path’s own handlers', () => {
    const order = routesUnder(ORDER).sort()
    // INV-71's update (#1225) is the entity's alone: no order has one; so are the adviser's open
    // and send of a firm's company file and its register (#1245), which no order has.
    const own = (path: string) =>
      path.startsWith('update/') ||
      path === 'open/route.ts' ||
      path === 'send/route.ts' ||
      path === 'register/route.ts'
    expect(order.filter(own)).toEqual([])
    expect(
      routesUnder(HOLDER)
        .filter((path) => !own(path))
        .sort(),
    ).toEqual(order)
    for (const path of order) {
      const source = readFileSync(join(HOLDER, path), 'utf8')
      const [, names, from] = /export \{ ([^}]+) \} from '([^']+)'/.exec(source) ?? []
      expect([path, relative(ORDER, resolve(dirname(join(HOLDER, path)), `${from}.ts`))]).toEqual([
        path,
        path,
      ])
      const exported = (names ?? '')
        .split(',')
        .map((n) => n.trim())
        .sort()
      expect([path, exported]).toEqual([path, methods(readFileSync(join(ORDER, path), 'utf8'))])
    }
  })
})

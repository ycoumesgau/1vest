import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { ROUTES, withId } from '../../scripts/accessibility.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { BACKOFFICE_IDS, backofficeRead } from '../../scripts/accessibility-backoffice.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { answer, PROFILES, TOKEN } from '../../scripts/accessibility-core.mjs'
import { root } from './helpers'

/** The back office's screens in the accessibility audit (issue #138): drawn, and with invented people. */
describe('the back office in the accessibility audit', () => {
  const routes = ROUTES.backoffice as string[]
  const signed = { 'x-portal-key': 'k', authorization: `Bearer ${TOKEN}` }

  it('reaches every route with an id through an object of the stand-in', () => {
    const dynamic = routes.filter((r) => r.includes('[id]'))
    expect(dynamic.length > 0).toBe(true)
    const unresolved = dynamic.filter((r) => (withId('backoffice', r) as string).includes('['))
    expect(unresolved).toEqual([])
  })

  it('answers the read of each object the audit reaches, to a signed-in portal only', () => {
    const paths = {
      '/souscriptions/[id]': 'subscriptions',
      '/conformite/dossiers/[id]': 'files',
      '/investisseurs/[id]': 'holders',
      '/mises-en-relation/[id]': 'adviser-requests',
      '/demandes-de-contact/[id]': 'tasks',
    } as Record<string, string>
    for (const [route, read] of Object.entries(paths)) {
      const id = (BACKOFFICE_IDS as Record<string, string>)[route]
      const path = `/v1/backoffice/${read}/${id}`
      expect([route, answer('GET', path, signed, 'k')?.status]).toEqual([route, 200])
      expect([route, answer('GET', path, { 'x-portal-key': 'k' }, 'k')?.status]).toEqual([
        route,
        401,
      ])
    }
    // BO-31 is audited on a holder whose file has blocks: the table and the gate are drawn.
    const holder = backofficeRead(
      `/v1/backoffice/holders/${(BACKOFFICE_IDS as Record<string, string>)['/investisseurs/[id]']}`,
    ).body as { file: { id: string } | null }
    const file = holder.file && backofficeRead(`/v1/backoffice/files/${holder.file.id}`)
    expect(Boolean(file && (file.body as { blocks: unknown[] }).blocks.length > 0)).toBe(true)
    // A read `core` does not serve yet stays a 404, as `core` answers it.
    expect(backofficeRead('/v1/backoffice/subscriptions/x/checks').status).toBe(404)
  })

  it('holds no person or firm of the seed, apart from the stand-in’s own staff', () => {
    const text = readFileSync(join(root, 'scripts/accessibility-backoffice.mjs'), 'utf8')
    const staff = Object.values(PROFILES as Record<string, { name: string }[]>)
      .flat()
      .map((p) => p.name)
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name)
        return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : []
      })
    // The seed's people, and those a checkpoint of the demonstration writes (`domain/demo`).
    const seed = ['seed', 'demo']
      .flatMap((dir) => files(join(root, 'apps/core/src/domain', dir)))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n')
    // A person of the seed is held as `firstNames` and `lastName`, a firm as `legalName`: each
    // surname and each firm's name is looked for anywhere in the fixture, under any key.
    const held = [...seed.matchAll(/(?:lastName|legalName):\s*'([^']+)'/g)].map(
      (m) => m[1] as string,
    )
    const own = held.filter((name) => staff.some((s) => s.endsWith(` ${name}`)))
    expect(held.length > 10 && own.length > 0).toBe(true)
    const leaked = held.filter((name) => !own.includes(name) && text.includes(name))
    expect(leaked).toEqual([])
    // The audit's ids are its own: the seed derives each of its ids as a version 5 UUID
    // (`apps/core/src/domain/seed/ids.ts`), the audit's are version 4.
    const ids = [...text.matchAll(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g)]
    expect(ids.length > 0).toBe(true)
    expect(ids.map((m) => m[0]).filter((id) => id[14] !== '4')).toEqual([])
  })
})

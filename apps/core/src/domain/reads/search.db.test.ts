import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { searchOffice } from './search'

/** BO-11 « Recherche » (D3 v160 `BO-11-recherche`, `-etats`): what a staff role finds. */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const search = async (who: string, q: string, audience: 'backoffice' | 'partner' = 'backoffice') =>
  searchOffice(kit.db, await kit.rights(who, audience), q)

describe('searchOffice', () => {
  const kinds = (r: { groups: { kind: string }[] }) => r.groups.map((g) => g.kind)

  it('finds a firm, a fund by ISIN, an entity and its group, three lines at most', async () => {
    const firm = value(await search(PEOPLE.middle, 'hél'))
    expect(firm.groups).toMatchObject([
      { kind: 'firm', total: 1, items: [{ name: 'Hélianthe Patrimoine', city: 'Lyon' }] },
    ])
    const isin = value(await search(PEOPLE.middle, 'FR1V63091634'))
    expect(isin.groups).toMatchObject([
      {
        kind: 'fund',
        items: [{ name: '1vest Capital Europe 3', isin: { code: 'A', isin: 'FR1V63091634' } }],
      },
    ])
    const mont = value(await search(PEOPLE.middle, 'mont'))
    expect(kinds(mont)).toEqual(['entity', 'group'])
    expect(mont.groups[1]?.items).toMatchObject([{ name: 'Groupe Montclar' }])
    const many = value(await search(PEOPLE.middle, 'sous'))
    const subs = many.groups.find((g) => g.kind === 'subscription')
    expect(subs?.total).toBeGreaterThan(3)
    expect(subs?.items.length).toBe(3)
    // A reference is found by its start, any case: never by a piece of its middle.
    const ref = value(await search(PEOPLE.middle, 'sous-471f'))
    expect(ref.groups).toMatchObject([
      { kind: 'subscription', total: 1, items: [{ reference: 'SOUS-471FF5FB' }] },
    ])
    const middle = value(await search(PEOPLE.middle, '471FF5FB'))
    expect(middle.groups.some((g) => g.kind === 'subscription')).toBe(false)
    // `_` and `%` are the text's own characters, never patterns.
    for (const q of ['so_s', 'so%s', '%%'])
      expect(
        value(await search(PEOPLE.middle, q)).groups.some((g) => g.kind === 'subscription'),
      ).toBe(false)
  })

  it('puts a name that starts with the text first, then the alphabetical order', async () => {
    const ca = value(await search(PEOPLE.middle, 'ca'))
    const names = (ca.groups.find((g) => g.kind === 'person')?.items ?? []) as { name: string }[]
    expect(names.map((n) => n.name)).toEqual([
      'Camille Vasseur',
      'Capucine Lestrade',
      'Antoine Mercadier',
    ])
  })

  it('searches no firm for compliance, and says which kinds it searched', async () => {
    const c = value(await search(PEOPLE.compliance, 'hél'))
    expect(c.groups).toEqual([])
    expect(c.searched.includes('firm')).toBe(false)
    expect(c.searched.includes('person')).toBe(true)
    expect(value(await search(PEOPLE.middle, 'hél')).searched.includes('firm')).toBe(true)
  })

  it('says whether a fund opens, refuses one character, and serves no other audience', async () => {
    expect(value(await search(PEOPLE.middle, 'vce')).opens.fund).toBe(true)
    expect(value(await search(PEOPLE.sales, 'vce')).opens.fund).toBe(false)
    // A fund's line reads as BO-60's: its form, and whether it is an LP example (D3 v208).
    const funds = (r: { groups: { kind: string; items: unknown[] }[] }) =>
      (r.groups.find((g) => g.kind === 'fund')?.items ?? []) as Record<string, unknown>[]
    expect(funds(value(await search(PEOPLE.middle, 'capital europe 3')))[0]).toMatchObject({
      institutional: false,
      isEltif: false,
      legalForm: 'FCPR fiscal',
      subscribing: true,
    })
    expect(funds(value(await search(PEOPLE.middle, 'founders club 3')))[0]).toMatchObject({
      isEltif: true,
      legalForm: 'FCPR fiscal',
    })
    expect(funds(value(await search(PEOPLE.middle, 'direct lending viii')))[0]?.institutional).toBe(
      true,
    )
    expect((await search(PEOPLE.middle, 'm')).ok).toBe(false)
    const partner = await search(PEOPLE.adviser, 'hél', 'partner')
    expect(partner.ok === false && partner.status).toBe(404)
  })
})

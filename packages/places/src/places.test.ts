import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMMUNES, communeOf } from './communes'
import {
  COUNTRIES,
  communeNamed,
  countryOf,
  loadProfessions,
  NATIONALITIES,
  nationalityOf,
} from './index'

describe('the communes of the official geographic code', () => {
  it('holds every commune of today, the districts and the former communes, one per code', () => {
    const current = COMMUNES.filter((c) => !c.former)
    expect(current.length).toBeGreaterThan(34_000)
    expect(COMMUNES.length - current.length).toBeGreaterThan(4_000)
    expect(new Set(COMMUNES.map((c) => c.code)).size).toBe(COMMUNES.length)
  })

  it('names the department of each, as it was for a department since gone', () => {
    expect(communeOf('74010')).toEqual({
      code: '74010',
      name: 'Annecy',
      department: { code: '74', name: 'Haute-Savoie' },
    })
    expect(communeOf('74011')?.former).toBe(true)
    expect(communeOf('75115')?.name).toBe('Paris 15e Arrondissement')
    expect(communeOf('98818')?.department).toEqual({ code: '988', name: 'Nouvelle-Calédonie' })
    // Alfortville was a commune of the Seine until 1968; Ajaccio of Corse until 1976.
    expect(communeOf('75001')).toMatchObject({ name: 'Alfortville', former: true })
    expect(communeOf('75001')?.department.name).toBe('Seine')
    expect(communeOf('20004')?.department.name).toBe('Corse')
    expect(communeOf('2A004')?.former === true).toBe(false)
    expect(communeOf('99999')).toBeUndefined()
  })

  it('agrees with the gallery: every sample commune is in the file, under its code', () => {
    const gallery = readFileSync(new URL('../../ui/gallery/places.ts', import.meta.url), 'utf8')
    const samples = [...gallery.matchAll(/at\('(\w+)', '([^']+)', \['(\w+)'/g)]
    expect(samples.length).toBeGreaterThan(10)
    for (const [, code, name, dep] of samples) {
      const commune = communeOf(code as string)
      expect(commune?.name, code).toBe(name)
      expect(commune?.department.code, code).toBe(dep)
    }
  })
})

describe('the countries', () => {
  it('lists today’s countries by their ISO code, France included, with Insee’s code', () => {
    expect(countryOf('FR')).toEqual({ iso2: 'FR', insee: '99100', name: 'France' })
    expect(countryOf('CH')?.insee).toBe('99140')
    expect(COUNTRIES.length).toBeGreaterThan(190)
    expect(new Set(COUNTRIES.map((c) => c.iso2)).size).toBe(COUNTRIES.length)
  })

  it('lists the territories with an ISO code of their own, and Kosovo under « XK »', () => {
    expect(countryOf('HK')?.name).toBe('Hong Kong')
    expect(countryOf('TW')?.insee).toBe('99236')
    expect(countryOf('GL')?.insee).toBe('99430')
    expect(countryOf('XK')).toEqual({ iso2: 'XK', insee: '99157', name: 'Kosovo' })
    // Spain keeps its own row, not the one of its territories in North Africa.
    expect(countryOf('ES')?.insee).toBe('99134')
  })
})

describe('the nationalities', () => {
  it('names each in French in the feminine, as « nationalité française », and in English', () => {
    expect(nationalityOf('FR')).toEqual({
      iso2: 'FR',
      fr: 'Française',
      frMasculine: 'Français',
      en: 'French',
    })
    expect(nationalityOf('GR')).toMatchObject({ fr: 'Grecque', frMasculine: 'Grec', en: 'Greek' })
    expect(nationalityOf('GB')?.en).toBe('British')
    expect(nationalityOf('US')).toMatchObject({ fr: 'Américaine', en: 'American' })
    expect(nationalityOf('CH')).toMatchObject({ fr: 'Suisse', frMasculine: 'Suisse' })
    // PRD 1.14: typing « français » finds France.
    const typed = (q: string) =>
      NATIONALITIES.filter((n) =>
        [n.fr, n.frMasculine].some((f) => f.toLowerCase().startsWith(q)),
      ).map((n) => n.iso2)
    expect([typed('français'), typed('fran').includes('FR')]).toEqual([['FR'], true])
  })

  it('holds every country the core takes, by its name where the source gives no adjective', () => {
    expect(NATIONALITIES.map((n) => n.iso2)).toEqual(COUNTRIES.map((c) => c.iso2))
    expect(nationalityOf('KR')).toMatchObject({ fr: 'Corée du Sud', en: 'Republic of Korea' })
    expect(nationalityOf('TW')).toMatchObject({ fr: 'Taïwanaise', en: 'Taiwanese' })
    expect(nationalityOf('XK')?.fr).toBe('Kosovo')
    expect(nationalityOf('BF')).toMatchObject({ fr: 'Burkinabè', en: 'Burkinabe' })
    for (const n of NATIONALITIES) {
      expect(/^\p{Lu}/u.test(n.fr) && /^\p{Lu}/u.test(n.en), n.iso2).toBe(true)
      // A label, without the source's notes, alternatives or locutions; a country's name is
      // Insee's as it stands.
      const adjective = n.fr !== countryOf(n.iso2)?.name
      expect(/[(),/;]|^(de|du|des|of) /.test(adjective ? `${n.fr} ${n.en}` : n.en), n.iso2).toBe(
        false,
      )
    }
  })
})

describe('the professions', () => {
  it('offers Insee’s labels in the masculine and the feminine, and ISCO-08’s in English', async () => {
    const french = await loadProfessions('fr')
    expect(french.length).toBeGreaterThan(5_000)
    expect(
      french.some(
        (p) =>
          p.masculine === 'Conseiller en gestion de patrimoine' &&
          p.feminine === 'Conseillère en gestion de patrimoine',
      ),
    ).toBe(true)
    expect(
      french.some((p) => p.masculine === 'Abat-jouriste' && p.feminine === 'Abat-jouriste'),
    ).toBe(true)
    // The list's year, the first line of Insee's files, is not a profession.
    expect(french.some((p) => /^\d{4}$/.test(p.masculine))).toBe(false)
    const english = await loadProfessions('en')
    expect(english.length).toBeGreaterThan(1_500)
    expect(english.includes('Accountant')).toBe(true)
    expect(english.some((p) => /^examples?\b|[,:;]$/i.test(p))).toBe(false)
  })
})

describe('a commune named on a document', () => {
  const list = [
    { code: '69123', name: 'Lyon', department: { code: '69', name: 'Rhône' } },
    { code: '01001', name: 'Saint-Étienne', department: { code: '01', name: 'Ain' } },
    { code: '42218', name: 'Saint-Étienne', department: { code: '42', name: 'Loire' } },
    { code: '49999', name: 'Ancienne', department: { code: '49', name: 'Maine' }, former: true },
    { code: '50000', name: 'Ancienne', department: { code: '50', name: 'Manche' } },
  ]
  it('is the one commune of that name, accents, case and dashes aside', () => {
    expect(communeNamed('LYON', list)?.code).toBe('69123')
    expect(communeNamed('saint etienne', list)).toBeUndefined()
    expect(communeNamed('Ancienne', list)?.code).toBe('50000')
    expect(communeNamed('', list)).toBeUndefined()
  })
})

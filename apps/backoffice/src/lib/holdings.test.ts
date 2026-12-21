// BO-63 (#437, step 2): what the panel's fields become before `core` checks them.
import { describe, expect, it } from 'vitest'
import { basisPoints, holdingBody, isoDay, pages, pagesOf, percentOf } from './holdings'

describe('percentOf', () => {
  it('writes one decimal at least, two when published so', () => {
    expect(percentOf(1850)).toBe('18,5')
    expect(percentOf(1100)).toBe('11,0')
    expect(percentOf(1105)).toBe('11,05')
    expect(percentOf(1850, 'en')).toBe('18.5')
  })
})

describe('basisPoints', () => {
  it('reads a comma, a point, a percent sign and spaces', () => {
    expect(basisPoints('11,0')).toBe(1100)
    expect(basisPoints('11.05')).toBe(1105)
    expect(basisPoints(' 9 % ')).toBe(900)
    expect(basisPoints('100')).toBe(10000)
  })
  it('gives null for nothing and NaN for what is not a weight', () => {
    expect(basisPoints('')).toBe(null)
    expect(Number.isNaN(basisPoints('onze'))).toBe(true)
    expect(Number.isNaN(basisPoints('11,055'))).toBe(true)
    expect(Number.isNaN(basisPoints('-3'))).toBe(true)
  })
})

describe('isoDay', () => {
  it('reads a French day or an ISO one', () => {
    expect(isoDay('30/06/2026')).toBe('2026-06-30')
    expect(isoDay(' 2026-06-30 ')).toBe('2026-06-30')
  })
  it('gives null for anything else', () => {
    expect(isoDay('30 juin 2026')).toBe(null)
    expect(isoDay('6/30/2026')).toBe(null)
  })
})

describe('pages', () => {
  it('reads one page or two (D3 v152: « 3 et 4 »)', () => {
    expect(pages('3')).toEqual({ first: 3, last: null })
    expect(pages(' 3 et 4 ')).toEqual({ first: 3, last: 4 })
    expect(pages('3-4')).toEqual({ first: 3, last: 4 })
    expect(pages('3 à 5')).toEqual({ first: 3, last: 5 })
    expect(pages('4-4')).toEqual({ first: 4, last: null })
    expect(pages('')).toEqual({ first: null, last: null })
  })
  it('leaves what is no page for core to refuse, and a page back to front too', () => {
    expect(pages('p. 3')).toEqual({ first: 'p. 3', last: null })
    expect(pages('4-3')).toEqual({ first: 4, last: 3 })
    expect(pages('3 et 5')).toEqual({ first: '3 et 5', last: null })
  })
  it('writes them back as typed in the panel', () => {
    expect(pagesOf(3, null)).toBe('3')
    expect(pagesOf(3, 4)).toBe('3-4')
    expect(pagesOf(null, null)).toBe('')
  })
})

describe('holdingBody', () => {
  const form = (values: Record<string, string>) => (name: string) => values[name] ?? ''
  it('sends every field as core takes it', () => {
    expect(
      holdingBody(
        form({
          name: 'Tanizor',
          weight: '9,7',
          sector: 'Smart City',
          country: 'France',
          activityFr: 'Recharge',
          activityEn: 'Charging',
          asOf: '30/06/2026',
          document: 'doc-1',
          page: '5',
        }),
      ),
    ).toEqual({
      name: 'Tanizor',
      weightBp: 970,
      sector: 'Smart City',
      country: 'France',
      activity: { fr: 'Recharge', en: 'Charging' },
      asOf: '2026-06-30',
      sourceDocumentId: 'doc-1',
      sourcePage: 5,
      sourcePageLast: null,
    })
  })
  it('sends the basis only when « Ajouter » asks it (D3 v152)', () => {
    expect(holdingBody(form({ basis: 'nav' })).basis).toBe('nav')
    expect(Object.hasOwn(holdingBody(form({})), 'basis')).toBe(false)
  })
  it('sends empty fields as null, and leaves what it cannot read for core to refuse', () => {
    expect(holdingBody(form({ name: 'X', weight: 'onze', asOf: 'hier', page: 'p. 3' }))).toEqual({
      name: 'X',
      weightBp: 'onze',
      sector: null,
      country: null,
      activity: null,
      asOf: 'hier',
      sourceDocumentId: null,
      sourcePage: 'p. 3',
      sourcePageLast: null,
    })
  })
  it('keeps an activity written in one language only, for core to refuse', () => {
    expect(holdingBody(form({ activityFr: 'Recharge' })).activity).toEqual({
      fr: 'Recharge',
      en: '',
    })
  })
})

describe('holdingBody, the activity as the panel gave it', () => {
  const was = { activityWas: '1', activityFrWas: 'Recharge', activityEnWas: '' }
  const body = (fields: Record<string, string>) => holdingBody((n) => fields[n] ?? '')
  it('leaves it out when neither language changed, so core is not asked to translate again', () => {
    expect(
      Object.hasOwn(body({ ...was, activityFr: 'Recharge', name: 'Tanizor' }), 'activity'),
    ).toBe(false)
  })
  it('sends it once the French or the English differs, or without the panel’s mark', () => {
    expect(body({ ...was, activityFr: 'Recharge rapide' }).activity).toEqual({
      fr: 'Recharge rapide',
      en: '',
    })
    expect(body({ ...was, activityFr: 'Recharge', activityEn: 'Charging' }).activity).toEqual({
      fr: 'Recharge',
      en: 'Charging',
    })
    expect(body({ activityFr: 'Recharge' }).activity).toEqual({ fr: 'Recharge', en: '' })
  })
})

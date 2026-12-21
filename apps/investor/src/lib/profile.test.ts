// INV-100 « Profil » from the holder and the file (D1 v219 `Profil`): the header, the two
// read-only cards without who entered each line, and the space's list.

import { describe, expect, it, vi } from 'vitest'
import type { Block, Holder, InvestorFile } from './core'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { dossierOf } = await import('./dossier')
const { profileOf } = await import('./profile')
const { texts } = await import('./text')

const x = texts('fr')
const SET = '2026-03-12T10:00:00Z'
const flat = (s: string | null | undefined) => s?.replace(/ /g, ' ')

const block = (kind: string, data: Record<string, unknown>, more: Partial<Block> = {}): Block => ({
  id: `b-${kind}`,
  kind,
  version: 1,
  data,
  validUntil: null,
  status: 'validated',
  source: 'holder',
  enteredBy: null,
  confirmedByHolderAt: SET,
  validatedAt: SET,
  createdAt: SET,
  ...more,
})

const FILE: InvestorFile = {
  id: 'file-1',
  status: 'approved',
  approvedAt: SET,
  nextReviewAt: '2029-03-12',
  blocks: [
    block(
      'identity',
      {
        civility: 'Mme',
        firstNames: 'Camille',
        lastName: 'Vasseur',
        birthDate: '1984-04-03',
        birthCountry: 'FR',
        birthPlace: 'Lyon',
        birthDepartment: '69',
        nationalities: ['FR'],
        idDocument: { type: 'identity_card', number: 'DEMO00017', expiresOn: '2027-02-14' },
      },
      { source: 'ocr' },
    ),
    block('contact', {
      address: { line1: '14 rue des Tanneurs', postalCode: '69005', city: 'Lyon', country: 'FR' },
      phone: '+33 6 00 00 00 17',
      email: 'camille.vasseur@exemple.fr',
    }),
  ],
  requirements: [],
  requests: [],
}

const HOLDER: Holder = {
  id: 'h-1',
  type: 'person',
  adviserFirmId: 'f-1',
  referentAdviserId: 'a-1',
  person: {
    civility: 'Mme',
    firstNames: 'Camille Marie',
    lastName: 'Vasseur',
    email: 'camille.vasseur@exemple.fr',
  },
  file: { id: 'file-1', status: 'approved' },
  referent: { id: 'a-1', name: 'Julien Abadie' },
  adviserFirm: { id: 'f-1', name: 'Hélianthe Patrimoine' },
}

const PERSON = HOLDER.person as NonNullable<Holder['person']>

const view = (holder: Holder, file = FILE, today = '2026-11-30') =>
  profileOf(holder, 'Camille Vasseur', file, dossierOf(file, [], x, today), x)

describe('profileOf', () => {
  it('names her, her firm and her adviser, as the header does', () => {
    const p = view(HOLDER)
    expect(p.name).toBe('Camille Vasseur')
    // « d’Hélianthe », kept with the firm's name (D1 v227); « de » before another h, as the kit
    // writes a name it does not know (`ofName`); « d’ » before a vowel.
    expect(flat(p.subtitle)).toBe('Cliente d’Hélianthe Patrimoine, avec Julien Abadie')
    expect(
      flat(view({ ...HOLDER, adviserFirm: { id: 'f-3', name: 'Hauteville Gestion' } }).subtitle),
    ).toBe('Cliente de Hauteville Gestion, avec Julien Abadie')
    expect(
      flat(view({ ...HOLDER, adviserFirm: { id: 'f-2', name: 'Atelier Lormel' } }).subtitle),
    ).toBe('Cliente d’Atelier Lormel, avec Julien Abadie')
    expect(flat(view({ ...HOLDER, person: { ...PERSON, civility: 'M.' } }).subtitle)).toBe(
      'Client d’Hélianthe Patrimoine, avec Julien Abadie',
    )
    // A direct client: she invests on her own, under her name and in the list (v227 `ProfilDirect`).
    const direct = view({ ...HOLDER, referent: null, adviserFirm: null })
    expect(direct.subtitle).toBe('Cliente en direct, sans conseiller')
    expect(
      view({ ...HOLDER, referent: null, adviserFirm: null, person: { ...PERSON, civility: 'M.' } })
        .subtitle,
    ).toBe('Client en direct, sans conseiller')
    expect(profileOf(null, 'Lina Roche', null, null, x).subtitle).toBe(null)
    expect(direct.space.adviser).toBe('Vous investissez sans conseiller')
    expect(flat(view(HOLDER).space.adviser)).toBe('Julien Abadie, Hélianthe Patrimoine')
  })

  it('keeps three lines of identity and two of contact, without who entered them', () => {
    const p = view(HOLDER)
    expect(p.identity?.items.map((i) => [i.label, flat(i.value)])).toEqual([
      ['Nom et prénoms', 'Madame Camille VASSEUR'],
      ['Naissance', '03/04/1984, à Lyon (69)'],
      ['Nationalité', 'Française'],
    ])
    expect(p.identity?.items.some((i) => 'from' in i)).toBe(false)
    expect(p.identity?.status).toEqual({ tone: 'success', label: 'À jour' })
    expect(flat(p.identity?.foot)).toBe(
      'Lue sur votre carte d’identité. Elle se change avec une nouvelle pièce.',
    )
    expect(p.contact?.items.map((i) => i.label)).toEqual([
      'Adresse de résidence',
      'Téléphone mobile',
    ])
  })

  it('names the piece read: a passport says so', () => {
    const passport = {
      ...FILE,
      blocks: FILE.blocks.map((b) =>
        b.kind === 'identity'
          ? { ...b, data: { ...b.data, idDocument: { type: 'passport', expiresOn: '2031-01-01' } } }
          : b,
      ),
    }
    expect(flat(view(HOLDER, passport).identity?.foot)).toBe(
      'Lue sur votre passeport. Elle se change avec une nouvelle pièce.',
    )
  })

  it('sums the file up in one line, its piece only when it ends within three months', () => {
    expect(flat(view(HOLDER).space.dossier)).toBe(
      'À jour. Votre carte d’identité expire le 14/02/2027.',
    )
    expect(flat(view(HOLDER, FILE, '2026-11-01').space.dossier)).toBe('À jour.')
  })

  it('gives a direct client the date her test expires (D1 v227 `ProfilDirect`)', () => {
    const test = (validUntil: string) => ({
      ...FILE,
      suitability: {
        type: 'appropriateness' as const,
        doneAt: '2025-11-25T10:00:00Z',
        validUntil,
        by: null,
        subscription: null,
      },
    })
    expect(flat(view(HOLDER, test('2028-11-25'), '2026-11-01').space.dossier)).toBe(
      'À jour. Votre test expire le 25/11/2028.',
    )
    // Past its date it is not said to expire; the piece ending soon comes first.
    expect(flat(view(HOLDER, test('2026-10-01'), '2026-11-01').space.dossier)).toBe('À jour.')
    expect(flat(view(HOLDER, test('2028-11-25')).space.dossier)).toBe(
      'À jour. Votre carte d’identité expire le 14/02/2027.',
    )
  })
})

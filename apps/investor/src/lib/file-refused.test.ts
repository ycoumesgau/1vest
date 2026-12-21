// What INV-10 and an unsigned order's page say once 1vest has refused the file (D1 suite v18
// `DossierRefuseAppels`, #981): the decision, who explains the rest, what no longer happens.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@1vest/portal/server', () => ({ locale: async () => 'fr' }))
const { refusedOf, refusedSaid, writeHref } = await import('./file-refused')
const { texts } = await import('./text')

const x = texts('fr')
const AT = '2026-12-03T10:00:00Z'
const nb = /[  ]/g

describe('refusedSaid', () => {
  it('says the decision, her adviser, and the order that will not be signed (D1 `Accueil`)', () => {
    const s = refusedSaid(AT, { name: 'Julien Abadie' }, 1, x)
    expect(s.title).toBe('1vest n’a pas validé votre dossier')
    expect(s.direct).toBe(false)
    expect(s.home.replace(nb, ' ')).toBe(
      'Décision du 03/12/2026. Votre conseiller, Julien Abadie, vous explique la suite. Le dossier ne se modifie plus, et votre souscription en attente ne peut pas être signée.',
    )
    expect(s.order.replace(nb, ' ')).toBe(
      'Cette souscription ne peut pas être signée. Décision du 03/12/2026 : votre conseiller, Julien Abadie, vous explique la suite.',
    )
  })

  it('names no order when none waits, and several when several do', () => {
    expect(
      refusedSaid(AT, { name: 'Julien Abadie' }, 0, x).home.endsWith(
        'Le dossier ne se modifie plus.',
      ),
    ).toBe(true)
    expect(
      refusedSaid(AT, { name: 'Julien Abadie' }, 2, x).home.endsWith(
        'vos souscriptions en attente ne peuvent pas être signées.',
      ),
    ).toBe(true)
  })

  it('sends a direct client to 1vest, and an adviser unnamed is still hers', () => {
    const direct = refusedSaid(AT, null, 1, x)
    expect(direct.direct).toBe(true)
    expect(
      direct.home
        .replace(nb, ' ')
        .startsWith('Décision du 03/12/2026. Pour en savoir plus, écrivez à 1vest.'),
    ).toBe(true)
    expect(direct.order.replace(nb, ' ')).toBe(
      'Cette souscription ne peut pas être signée. Décision du 03/12/2026. Pour en savoir plus, écrivez à 1vest.',
    )
    const unnamed = refusedSaid(AT, { name: null }, 1, x)
    expect(unnamed.direct).toBe(false)
    expect(
      unnamed.order
        .replace(nb, ' ')
        .endsWith('Décision du 03/12/2026 : votre conseiller vous explique la suite.'),
    ).toBe(true)
  })

  it('writes no date it does not have', () => {
    const s = refusedSaid(null, { name: 'Julien Abadie' }, 1, x)
    expect(s.home.includes('Décision')).toBe(false)
    expect(s.order).toBe(
      'Cette souscription ne peut pas être signée. Votre conseiller, Julien Abadie, vous explique la suite.',
    )
  })

  it('says the fund page and the catalogue banners, and where each sends her (#1009)', () => {
    const advised = refusedSaid(AT, { name: 'Julien Abadie' }, 0, x)
    expect(advised.fund.replace(nb, ' ')).toBe(
      'Vous ne pouvez pas souscrire à ce fonds. Décision du 03/12/2026 : votre conseiller, Julien Abadie, vous explique la suite.',
    )
    expect(advised.catalogue.replace(nb, ' ')).toBe(
      'Vous ne pouvez pas souscrire. Les fiches des fonds restent consultables. Décision du 03/12/2026 : votre conseiller, Julien Abadie, vous explique la suite.',
    )
    expect(advised.act).toEqual({ href: '/profil/dossier', label: 'Voir mon dossier' })
    const direct = refusedSaid(AT, null, 0, x)
    expect(direct.fund.replace(nb, ' ')).toBe(
      'Vous ne pouvez pas souscrire à ce fonds. Décision du 03/12/2026. Pour en savoir plus, écrivez à 1vest.',
    )
    expect(direct.act).toEqual({
      href: '/profil/aide?sujet=investor_file',
      label: 'Écrire à 1vest',
    })
  })
})

describe('refusedOf, what INV-31 and INV-30 read before « Souscrire » (#1009)', () => {
  const advised = { referent: { name: 'Julien Abadie' }, adviserFirm: { name: 'Hélianthe' } }
  it('says nothing on a file that is not refused', () => {
    for (const status of ['approved', 'restricted', 'update_due', 'in_review'])
      expect(refusedOf({ status, rejectedAt: AT }, advised, x)).toBe(null)
    expect(refusedOf(null, advised, x)).toBe(null)
  })
  it('names her adviser, or sends a direct client to 1vest', () => {
    const r = refusedOf({ status: 'rejected', rejectedAt: AT }, advised, x)
    expect(r?.direct).toBe(false)
    expect(
      (r?.fund ?? '')
        .replace(nb, ' ')
        .endsWith('votre conseiller, Julien Abadie, vous explique la suite.'),
    ).toBe(true)
    // A firm without a referent: still advised, unnamed.
    expect(
      refusedOf({ status: 'rejected' }, { adviserFirm: { name: 'Hélianthe' } }, x)?.direct,
    ).toBe(false)
    expect(refusedOf({ status: 'rejected', rejectedAt: AT }, {}, x)?.act.href).toBe(
      '/profil/aide?sujet=investor_file',
    )
  })
})

describe('the pages that offer « Souscrire » read a refused file before the click (#1009)', () => {
  const page = (...p: string[]) =>
    readFileSync(join(__dirname, '..', 'app', '(espace)', 'souscrire', ...p), 'utf8')
  it('INV-31 swaps the button and the draft for the banner', () => {
    const fund = page('fonds', '[id]', 'page.tsx')
    expect(fund.includes('const refused = refusedOf(file, owner, x)')).toBe(true)
    // The banner is the first branch, before the draft's « Reprendre » and the button.
    const banner = fund.indexOf('{refused ? (')
    expect(banner > 0 && banner < fund.indexOf("x.say('inv.fund.draft.resume')")).toBe(true)
  })
  it('INV-30 tells it above the filters, and its cards only open the fund', () => {
    const catalogue = page('page.tsx')
    expect(catalogue.includes('const refused = refusedOf(file, owner, x)')).toBe(true)
    expect(catalogue.includes('{refused.catalogue}')).toBe(true)
    expect(catalogue.includes('restricted || Boolean(refused)')).toBe(true)
  })
})

describe('« Écrire à mon conseiller » beside the refusal (D1 suite v66 3, #1258)', () => {
  const person = {
    type: 'person',
    referent: { name: 'Julien Abadie' },
    adviserFirm: { name: 'Hélianthe Patrimoine' },
  }
  it('opens the form with its subject, and its subscription when one is named', () => {
    expect(writeHref(person, 'investor_file')).toBe('/profil/conseiller/ecrire?sujet=investor_file')
    expect(writeHref(person, 'subscription', 's-1')).toBe(
      '/profil/conseiller/ecrire?sujet=subscription&souscription=s-1',
    )
    const said = refusedOf({ status: 'rejected', rejectedAt: AT }, person, x)
    expect(said?.write).toEqual({
      href: '/profil/conseiller/ecrire?sujet=investor_file',
      label: 'Écrire à mon conseiller',
    })
  })

  it('is never offered without a referent, nor for an entity whose message cannot land', () => {
    expect(writeHref({ ...person, referent: null }, 'investor_file')).toBe(null)
    expect(writeHref({ ...person, type: 'legal_entity' }, 'investor_file')).toBe(null)
    expect(writeHref({ ...person, id: 'h-1', type: 'legal_entity', writesToAdviser: false })).toBe(
      null,
    )
    expect(writeHref(null, 'investor_file')).toBe(null)
    expect(refusedOf({ status: 'rejected', rejectedAt: AT }, null, x)?.write).toBe(null)
    expect(refusedSaid(AT, { name: 'Julien Abadie' }, 0, x).write).toBe(null)
  })
})

describe('writeHref for an entity (D1 v66 3 c, #1258)', () => {
  it('writes « Au nom de » the entity, with its subject and subscription', () => {
    const entity = {
      id: 'h-1',
      type: 'legal_entity',
      referent: { name: 'Julien Abadie' },
      adviserFirm: { name: 'Hélianthe Patrimoine' },
      writesToAdviser: true,
    }
    expect(writeHref(entity)).toBe('/profil/conseiller/ecrire?entite=h-1')
    expect(writeHref(entity, 'subscription', 's-1')).toBe(
      '/profil/conseiller/ecrire?entite=h-1&sujet=subscription&souscription=s-1',
    )
  })
})

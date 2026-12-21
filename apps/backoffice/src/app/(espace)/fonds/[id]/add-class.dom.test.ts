// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// « Ajouter une part » (D3 v145 `BO-61-part`, `-lue`; #584): the KID dropped is sent, filed and
// read, and the reading fills the fields, each with its page. The actions are stood in for.
const actions = vi.hoisted(() => ({
  addClassAction: vi.fn(),
  prepareFundDocument: vi.fn(),
  fileFundDocument: vi.fn(),
  readKidAction: vi.fn(),
}))
vi.mock('./actions', () => actions)
vi.mock('@1vest/portal/upload', () => ({
  sendToCore: async (file: File) => ({ key: 'k1', mimeType: file.type, title: file.name }),
}))

const { AddClassForm } = await import('./add-class')
const { WhoMaySubscribe } = await import('./who')
type Words = Parameters<typeof AddClassForm>[0]['words']

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const DOC = '0b7f3c2e-9a41-4d6e-8f15-3c2a7e9d4b10'

const words: Words = {
  kid: 'DIC',
  drop: 'Déposez',
  over: 'Lâchez',
  hint: 'PDF',
  meta: { one: '1 page', many: 'PDF, {{n}} pages, déposé par vous', none: 'PDF' },
  replace: 'Remplacer',
  view: 'Voir',
  filing: 'Dépôt…',
  failed: 'Échec',
  cap: 'Plafond',
  content: 'Illisible',
  read: {
    title: { one: '1 champ', many: 'Lecture automatique : {{n}} champs remplis' },
    text: {
      one: '{{read}} vient. {{missing}} manquent.',
      many: '{{read}} viennent. {{missing}} manquent.',
    },
    src: 'Chaque champ dit sa page.',
  },
  readCode: 'Part {{code}}',
  names: {
    code: 'nom',
    isin: 'code ISIN',
    currency: 'devise',
    kinds: 'souscripteurs',
    professional: 'clients professionnels',
    minimum: 'minimum',
    feeCap: 'droits',
    nominal: 'valeur d’origine',
    basis: 'base',
    routes: 'modes de détention',
    retrocession: 'rétrocession',
    source: 'source',
    decimals: 'divisibilité',
    channels: 'canaux',
  },
  readOn: 'Lu page {{page}} du DIC.',
  readKindsOn: 'Lu page {{page}} du DIC, « Investisseurs de détail visés ».',
  readAbsent: 'Absente du DIC.',
  readSource: 'Le DIC renvoie au règlement.',
  readOnNoPage: 'Lu sur le DIC.',
  isinKey: 'Clé juste.',
  notRead: 'Pas lu.',
  nominalMissing: 'Absente du DIC. À saisir.',
  decimalsMissing: 'Absente du DIC. À choisir.',
  empty: { title: 'Rien lu', text: 'Gardé.' },
  unavailable: { title: 'Indisponible', text: 'Gardé.' },
  readCap: 'Les lectures du jour sont faites.',
  readCapTitle: 'Plus de lecture aujourd’hui.',
  identity: 'Identité',
  name: 'Nom de la part',
  namePlaceholder: 'Part F',
  nameHelp: 'Tel qu’au règlement.',
  isin: 'Code ISIN',
  isinPlaceholder: '12',
  isinHelp: 'Vérifié.',
  currency: 'Devise',
  currencies: [{ value: 'EUR', label: 'Euro' }],
  nominal: 'Valeur d’origine',
  whoTitle: '3. Qui peut souscrire',
  who: {
    access: 'Règle d’accès du fonds',
    accessValue: 'Ouvert aux investisseurs de détail',
    accessNote: 'Fixée par la forme du fonds, FCPR.',
    kinds: 'Souscripteurs',
    kindLabels: {
      natural_person: 'Personnes physiques',
      legal_person: 'Personnes morales',
      insurer: 'Entreprises d’assurance',
      financial_institution: 'Établissements financiers',
      management_team: 'Équipe de gestion',
    },
    never: { title: 'Jamais proposée', text: 'Ses souscripteurs ne souscrivent pas ici.' },
    routesNever: {
      title: 'Jamais proposée sans le nominatif pur',
      text: 'Sans lui, la part sort.',
    },
    professional: 'Clients professionnels uniquement',
    professionalSmall: 'Article D. 533-11',
    professionalHelp: 'Proposée aux seuls clients professionnels.',
    minimumIn: 'Minimum exprimé',
    inAmount: 'En montant',
    inUnits: 'En parts',
    minimum: 'Minimum de souscription',
    minimumPlaceholder: 'Tel que publié',
    unitsSuffix: 'parts',
    minimumHelp: 'Tel que publié, hors droits d’entrée.',
    minimumUnitsHelp: 'Tel que publié. Un ordre est vérifié en nombre de parts.',
    minimumNone: 'Non publié.',
    basis: 'Le minimum s’applique à',
    basisChoose: 'À choisir',
    basisLabels: { initial: 'Première souscription', cumulated: 'Total souscrit' },
    basisHelp: { initial: 'Les suivantes n’ont pas de minimum.', cumulated: 'Chaque ordre.' },
    maximum: 'Maximum de souscription',
    maximumNone: 'Aucun maximum publié pour cette part.',
    maximumHelp: 'Tel que publié.',
    waiver: 'Sans minimum pour',
    waiverAif: 'Fonds d’investissement alternatif (FIA)',
    waiverAifSmall: 'Au sens de l’article L. 214-24.',
    waiverHelp: 'Seulement si le statut est confirmé.',
    noFee: 'Sans frais de commercialisation',
    noFeeHelp: 'Ligne 8 du contrôle.',
    retrocession: 'Rétrocession',
    retrocessionLabels: { standard: 'Standard', reduced: 'Réduite', none: 'Aucune' },
    routes: 'Modes de détention',
    routesLifeInsurance: 'Hors de la démonstration.',
    routeLabels: {
      pure_registered: 'Nominatif pur',
      securities_account: 'Compte-titres',
      unit_linked: 'Assurance-vie',
      lux_unit_linked: 'Assurance-vie luxembourgeoise',
      pea_pme: 'PEA-PME',
    },
    document: 'Source : document',
    documentChoose: 'À choisir',
    article: 'Source : article',
    articlePlaceholder: '6.3',
    add: {
      kinds: 'Au moins un.',
      retrocession: 'Aucune : comme la part D.',
      article: 'L’article.',
    },
  },
  documents: [{ value: DOC, label: 'Règlement du 1 janvier 2026' }],
  journeys: 'Parcours',
  feeCap: 'Plafond',
  decimals: 'Divisibilité',
  decimalsChoose: 'À choisir',
  decimalsHelp: 'Selon le règlement.',
  decimalsOptions: [
    { value: '0', label: 'Parts entières' },
    { value: '3', label: 'Au millième' },
  ],
  channels: 'Canaux',
  advised: 'Conseillé',
  direct: 'Direct',
  note: 'Brouillon.',
}

let root: Root
let host: HTMLElement
beforeEach(() => {
  for (const f of Object.values(actions)) f.mockReset()
  actions.prepareFundDocument.mockResolvedValue({ key: 'k1', url: 'https://u' })
  actions.fileFundDocument.mockResolvedValue({ id: DOC, title: 'dic-f', pageCount: 3 })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const render = async () => {
  await act(async () => {
    root.render(h(AddClassForm, { fundId: FUND, words, locale: 'fr' }))
  })
}
async function drop() {
  const input = host.querySelector('input[type="file"]') as HTMLInputElement
  const file = new File(['%PDF'], 'dic-f.pdf', { type: 'application/pdf' })
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {})
}
const field = (name: string) =>
  host.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLSelectElement
const checked = (name: string) =>
  [...host.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)]
    .filter((c) => c.checked)
    .map((c) => c.value)
/** The help under a group of boxes, as its fieldset shows it. */
const groupHelp = (name: string) =>
  field(name).closest('fieldset')?.querySelector(':scope > .iv-field__help')?.textContent ?? ''
/** The help under a field, as its field frame shows it. */
const helpOf = (name: string) =>
  field(name).closest('.iv-field')?.querySelector('.iv-field__help')?.textContent ?? ''

describe('« Ajouter une part », the KID first', () => {
  it('fills the fields read, each with its page, and keeps the KID for the class', async () => {
    actions.readKidAction.mockResolvedValue({
      values: {
        code: 'F',
        isin: 'FR1V63091634',
        minimum: '100 000,00',
        kinds: 'legal_person,insurer',
        professional: 'true',
      },
      pages: { code: 1, isin: 1, minimum: 1, kinds: 2, professional: null },
    })
    await render()
    expect((field('kidDocumentId') as HTMLInputElement).value).toBe('')
    await drop()
    expect(actions.fileFundDocument).toHaveBeenCalledWith(
      FUND,
      { key: 'k1', mimeType: 'application/pdf', title: 'dic-f.pdf' },
      'kid',
    )
    expect(actions.readKidAction).toHaveBeenCalledWith(FUND, DOC)
    expect((field('kidDocumentId') as HTMLInputElement).value).toBe(DOC)
    expect((field('code') as HTMLInputElement).value).toBe('Part F')
    expect((field('isin') as HTMLInputElement).value).toBe('FR1V63091634')
    expect((field('minimum') as HTMLInputElement).value).toBe('100 000,00')
    expect(checked('kind')).toEqual(['legal_person', 'insurer'])
    expect((field('professional') as HTMLInputElement).checked).toBe(true)
    // The panel says where a box was read, not the fiche's rule (D3 v163 `BO-61-part-lue`).
    expect(helpOf('professional').includes('Proposée aux seuls clients professionnels.')).toBe(
      false,
    )
    expect(helpOf('code')).toContain('Lu page 1 du DIC.')
    expect(helpOf('isin')).toContain('Lu page 1 du DIC. Clé juste.')
    expect(groupHelp('kind')).toContain('Lu page 2 du DIC, « Investisseurs de détail visés ».')
    expect(helpOf('feeCap')).toBe('Pas lu.')
    expect(helpOf('nominal')).toBe('Absente du DIC. À saisir.')
    // What a KID never holds: the rules' fields say so once one is read (D3 v163 `BO-61-part-lue`).
    expect(helpOf('minimumBasis')).toBe('Absente du DIC.')
    expect(groupHelp('route')).toBe('Absente du DIC.')
    expect(helpOf('sourceArticle')).toBe('Le DIC renvoie au règlement.')
    expect(field('decimals').value).toBe('')
    expect(helpOf('decimals')).toBe('Absente du DIC. À choisir.')
    const proposal = host.querySelector('.iv-proposal')?.textContent ?? ''
    expect(proposal).toContain('Lecture automatique : 5 champs remplis')
    expect(proposal).toContain(
      'Nom, code ISIN, souscripteurs, clients professionnels et minimum viennent. Devise, droits, valeur d’origine, base, modes de détention, rétrocession, source, divisibilité et canaux manquent.',
    )
    expect(host.querySelector('.iv-file__meta')?.textContent).toBe('PDF, 3 pages, déposé par vous')
  })

  it('starts « Qui peut souscrire » empty, with its guiding lines, before a KID is read', async () => {
    await render()
    expect(checked('kind')).toEqual([])
    expect(groupHelp('kind')).toBe('Au moins un.')
    expect(helpOf('minimum')).toBe('Tel que publié, hors droits d’entrée.')
    expect(helpOf('sourceArticle')).toBe('L’article.')
    expect(helpOf('decimals')).toBe('Selon le règlement.')
    expect(host.textContent?.includes('Jamais proposée')).toBe(false)
  })

  it('keeps the KID and fills nothing when the reading did not run', async () => {
    actions.readKidAction.mockResolvedValue({ error: 'unavailable' })
    await render()
    await drop()
    expect((field('kidDocumentId') as HTMLInputElement).value).toBe(DOC)
    expect((field('code') as HTMLInputElement).value).toBe('')
    expect(host.querySelector('.iv-banner')?.textContent).toContain('Indisponible')
    expect(host.querySelector('.iv-proposal')).toBe(null)
  })

  it('says the day’s readings are spent, and keeps the KID', async () => {
    actions.readKidAction.mockResolvedValue({ error: 'daily_cap' })
    await render()
    await drop()
    expect((field('kidDocumentId') as HTMLInputElement).value).toBe(DOC)
    const banner = host.querySelector('.iv-banner')?.textContent ?? ''
    expect(banner.includes('Plus de lecture aujourd’hui.')).toBe(true)
    expect(banner.includes('Les lectures du jour sont faites.')).toBe(true)
    expect(banner.includes('Indisponible')).toBe(false)
  })

  it('tells its form the KID was filed, and dropped', async () => {
    actions.readKidAction.mockResolvedValue({ values: { code: 'F' }, pages: { code: 1 } })
    await render()
    const heard: string[] = []
    host.querySelector('form')?.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement
      if (target.name === 'kidDocumentId') heard.push(target.value)
    })
    await drop()
    const replace = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Remplacer',
    ) as HTMLButtonElement
    await act(async () => replace.click())
    expect(heard).toEqual([DOC, ''])
  })

  it('offers « Conseillé » and « Direct » only: an LP team takes any class its entity may (#615)', async () => {
    actions.readKidAction.mockResolvedValue({
      values: { code: 'F', kinds: 'natural_person' },
      pages: { code: 1, kinds: 1 },
    })
    await render()
    await drop()
    expect(checked('kind')).toEqual(['natural_person'])
    expect(field('institutional')).toBe(null)
    const channels = [...host.querySelectorAll<HTMLInputElement>('input[name="channel"]')]
    expect(channels.map((c) => c.value)).toEqual(['advised', 'direct'])
  })

  it('files no class with a KID that was refused', async () => {
    actions.fileFundDocument.mockResolvedValue({ error: 'content' })
    await render()
    await drop()
    expect((field('kidDocumentId') as HTMLInputElement).value).toBe('')
    expect(host.querySelector('.iv-file--error')?.textContent).toContain('Illisible')
    expect(actions.readKidAction).not.toHaveBeenCalled()
  })

  it('« Remplacer » drops the KID read, and its fields', async () => {
    actions.readKidAction.mockResolvedValue({ values: { code: 'F' }, pages: { code: 1 } })
    await render()
    await drop()
    const replace = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Remplacer',
    ) as HTMLButtonElement
    await act(async () => replace.click())
    expect((field('kidDocumentId') as HTMLInputElement).value).toBe('')
    expect((field('code') as HTMLInputElement).value).toBe('')
    expect(Boolean(host.querySelector('.iv-drop'))).toBe(true)
  })
})

describe('« Qui peut souscrire » of a class (D3 v163 `BO-61-fonds`)', () => {
  it('says the rules’ words of the minimum only in the unit they were read in', async () => {
    await act(async () => {
      root.render(
        h(WhoMaySubscribe, {
          words: words.who,
          value: {
            kinds: ['natural_person'],
            professionalOnly: false,
            minimum: '20 000,00',
            inUnits: false,
            basis: 'initial',
            retrocession: 'standard',
            routes: [],
            documentId: null,
            article: null,
          },
          notes: { minimum: '« Au moins vingt mille euros », article 6.3.' },
          documents: [],
          locale: 'fr',
        }),
      )
    })
    expect(helpOf('minimum')).toBe('« Au moins vingt mille euros », article 6.3.')
    const units = [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find(
      (b) => b.textContent === words.who.inUnits,
    )
    await act(async () => units?.click())
    expect(helpOf('minimum')).toBe(words.who.minimumUnitsHelp)
  })

  it('says no words of an amount under a minimum saved in units', async () => {
    await act(async () => {
      root.render(
        h(WhoMaySubscribe, {
          words: words.who,
          value: {
            kinds: ['natural_person'],
            professionalOnly: false,
            minimum: '658',
            inUnits: true,
            basis: null,
            retrocession: null,
            routes: [],
            documentId: null,
            article: null,
          },
          notes: { minimum: '« Au moins vingt mille euros », article 6.3.' },
          documents: [],
          locale: 'fr',
        }),
      )
    })
    expect(helpOf('minimum')).toBe(words.who.minimumUnitsHelp)
  })

  it('says the class is never offered as soon as a route is checked without the pure registered form (#656)', async () => {
    await act(async () => {
      root.render(
        h(WhoMaySubscribe, {
          words: {
            ...words.who,
            routesNever: { ...words.who.routesNever, link: 'Voir les 2 ordres ouverts' },
          },
          value: {
            kinds: ['natural_person'],
            professionalOnly: false,
            minimum: '20 000,00',
            inUnits: false,
            basis: 'initial',
            retrocession: 'standard',
            routes: ['pure_registered', 'securities_account'],
            documentId: null,
            article: null,
          },
          notes: {},
          documents: [],
          openOrders: '/souscriptions?part=A',
          locale: 'fr',
        }),
      )
    })
    const banner = () =>
      [...host.querySelectorAll('.iv-banner')].find((b) =>
        b.textContent?.includes(words.who.routesNever.title),
      )
    const route = (value: string) =>
      host.querySelector<HTMLInputElement>(`input[name="route"][value="${value}"]`)
    expect(banner()).toBe(undefined)
    await act(async () => route('pure_registered')?.click())
    expect(banner()?.classList.contains('iv-banner--warning')).toBe(true)
    expect(banner()?.querySelector('a')?.getAttribute('href')).toBe('/souscriptions?part=A')
    // No route checked: not set, nothing removed.
    await act(async () => route('securities_account')?.click())
    expect(banner()).toBe(undefined)
    await act(async () => route('pea_pme')?.click())
    expect(banner() === undefined).toBe(false)
    await act(async () => route('pure_registered')?.click())
    expect(banner()).toBe(undefined)
  })
})

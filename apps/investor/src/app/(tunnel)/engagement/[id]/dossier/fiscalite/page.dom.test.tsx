// INV-65 « Auto-certification fiscale » as a page, read and used (D1 v269 `Fiscalite`, v247,
// (suite) v29 points 16 to 20, v31 points 19 to 21, v46 `FiscaliteEtatsRestants`): the residences
// and a country added or removed; a number or why there is none; « Entité américaine ? », which
// stops the section; the three questions, the status and its confirmation; the persons who control
// a passive entity; the form, sent to the legal representative and signed; the bar.

import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileSection } from '@/lib/entity-file'
import type { EntityTax, TaxRepresentative } from '@/lib/entity-tax'
import type { Tunnel } from '@/lib/tunnel'

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  file: null as unknown,
  tax: null as unknown,
}))
const refresh = vi.fn()
const push = vi.fn()
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
  notFound: () => {
    throw new Error('not found')
  },
  useRouter: () => ({ push, refresh }),
}))
const actions = vi.hoisted(() => ({
  saveTax: vi.fn(async (_id: string, _answers: unknown) => ({ ok: true }) as const),
  confirmStatus: vi.fn(async (_id: string, _confirm: boolean) => ({ ok: true }) as const),
  sendForm: vi.fn(
    async (
      _id: string,
      _send: boolean,
      _email?: string,
    ): Promise<{ ok: true } | { ok: false; status: number; fields?: Record<string, string> }> => ({
      ok: true,
    }),
  ),
  resendInvitation: vi.fn(async (_id: string) => ({ ok: true }) as const),
  askCallback: vi.fn(async (_id: string) => ({ ok: true }) as const),
  sendTax: vi.fn(async (_id: string) => ({ ok: true }) as const),
  requestTaxCode: vi.fn(),
  signTax: vi.fn(),
  signTaxWithFaceId: vi.fn(),
  readForm: vi.fn(),
}))
vi.mock('./actions', () => actions)
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readEntityFile: async () => read.file,
  }
})
vi.mock('@/lib/entity-tax-read', () => ({
  readEntityTax: async () => read.tax,
  readTaxForm: async () => null,
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const nb = /[\u00a0\u202f]/g
const PAUL = {
  userId: 'u-paul',
  name: 'Paul Estève',
  role: 'preparer' as const,
  officer: null,
  civility: 'M.',
  until: null,
  fills: true,
  you: true,
}
const HUGUES = {
  ...PAUL,
  userId: 'u-hugues',
  name: 'Hugues Montclar',
  role: 'member' as never,
  you: false,
}
const TOTALS = {
  total: 1,
  provided: 0,
  toProvide: 1,
  toProvideMine: 1,
  refused: 0,
  inReview: 0,
  waiverRequested: 0,
}
const section = (over: Partial<EntityFileSection> = {}): EntityFileSection => ({
  key: 'tax',
  totals: TOTALS,
  items: [],
  canSend: false,
  sendRefusal: 'answers_missing',
  state: 'open',
  sentAt: null,
  acceptedAt: null,
  ...over,
})
const file = (over: Partial<EntityFile> = {}): EntityFile => ({
  subscriptionId: ID,
  holderId: 'h-corbelie',
  fileId: 'f-1',
  status: 'draft',
  kind: 'holding',
  savedAt: null,
  totals: TOTALS,
  sections: [section()],
  team: [PAUL, HUGUES],
  canFill: true,
  ...over,
})
const rep = (over: Partial<TaxRepresentative> = {}): TaxRepresentative => ({
  personId: 'p-hugues',
  name: 'Hugues Montclar',
  office: 'president',
  you: false,
  reachable: true,
  powers: 'in_review',
  email: null,
  ...over,
})
const CAN = {
  fill: true,
  edit: true,
  confirm: true,
  send: false,
  cancel: false,
  resend: false,
  sign: false,
  callback: false,
}
/** D1 v269: France and its SIREN, the status proposed, Bastien Montclar's number missing. */
const tax = (over: Partial<EntityTax> = {}): EntityTax => ({
  subscriptionId: ID,
  fileId: '0b7c3f8e-1d2a-4e5b-9c6d-7e8f9a0b1c2d',
  status: 'draft',
  savedAt: '2026-12-13T14:44:00.000Z',
  answeredBy: { name: 'Paul Estève', you: true },
  answers: {
    us: 'no',
    controlling: [{ personId: 'p-hugues', tin: '1 23 45 678 901 23' }],
  },
  register: { country: 'FR', tin: '900 000 017' },
  residences: [{ country: 'FR', tin: '900 000 017', tinFrom: 'register' }],
  questions: { financialInstitution: 'no', investmentIncome: 'yes', investmentAssets: 'yes' },
  proposal: {
    answers: { financialInstitution: 'no', investmentIncome: 'yes', investmentAssets: 'yes' },
    activityCode: '70.10Z',
    year: 2025,
  },
  taxStatus: 'passive_nfe',
  confirmed: null,
  controlling: {
    state: 'list',
    persons: [
      {
        personId: 'p-hugues',
        name: 'Hugues Montclar',
        shareBp: 6800,
        basis: 'capital',
        country: 'FR',
      },
      {
        personId: 'p-bastien',
        name: 'Bastien Montclar',
        shareBp: 3200,
        basis: 'capital',
        country: 'FR',
      },
    ],
  },
  missing: [
    { key: 'confirm' },
    { key: 'person_number', personId: 'p-bastien', name: 'Bastien Montclar' },
  ],
  callback: null,
  form: {
    state: 'to_sign',
    representatives: [rep()],
    signer: rep(),
    sent: null,
    signed: null,
    resign: false,
    previous: null,
    invitation: null,
    demoAddress: null,
  },
  section: section(),
  can: CAN,
  ...over,
})
const tunnel = (): Tunnel => ({
  subscriptionId: ID,
  reference: 'S-1',
  status: 'kyb_in_progress',
  fund: { id: 'f-1', name: '1vest Scale-up Fund IV' },
  entity: { holderId: 'h-corbelie', name: 'Corbélie Participations SAS' },
  phases: [
    { key: 'vehicle', state: 'done', lockedBy: null },
    { key: 'entity_file', state: 'current', lockedBy: null },
    { key: 'commitment', state: 'open', lockedBy: null },
    { key: 'signatures', state: 'locked', lockedBy: 'file_approval' },
    { key: 'acceptance', state: 'locked', lockedBy: 'signatures' },
  ],
  current: 'entity_file',
  expected: {
    party: 'you',
    phase: 'entity_file',
    items: { choosing: false, entities: [], toReplace: 0, toProvide: 1 } as never,
  },
  contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: '01 00 00 00 17' },
})

let root: Root | undefined
beforeEach(() => {
  read.tunnel = tunnel()
  read.file = file()
  read.tax = tax()
  for (const f of Object.values(actions)) f.mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  refresh.mockReset()
  push.mockReset()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const element = async () => (await Page({ params: Promise.resolve({ id: ID }) })) as ReactElement
const page = async () => {
  document.body.innerHTML = renderToStaticMarkup(await element())
  return document.body
}
const mount = async () => {
  const el = await element()
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(el))
  return host
}
const text = (node: Element | null | undefined) => node?.textContent?.replace(nb, ' ') ?? ''
const all = (sel: string, from: ParentNode = document) => [...from.querySelectorAll(sel)]
const button = (label: string, from: ParentNode = document) =>
  all('button', from).find((b) => text(b) === label) as HTMLButtonElement | undefined
const link = (label: string, from: ParentNode = document) =>
  all('a', from).find((b) => text(b) === label) as HTMLAnchorElement | undefined
/** A title that opens its document in the viewer (D2 v213 PAR-visionneuse). */
const opener = (label: string, from: ParentNode = document) =>
  all('button[data-doc-open]', from).find((b) => text(b) === label)
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy()
  await act(async () => (el as HTMLElement).click())
}
const fieldset = (legend: string) =>
  all('fieldset').find((f) => text(f.querySelector('legend')) === legend)
const radio = (legend: string, label: string, n = 0) =>
  all('label', all('fieldset').filter((f) => text(f.querySelector('legend')) === legend)[n])
    .find((l) => text(l).startsWith(label))
    ?.querySelector('input')
const fields = (label: string) =>
  all('label')
    .filter((x) => text(x).startsWith(label))
    .map((l) => document.getElementById(l.getAttribute('for') ?? '') as HTMLInputElement | null)
const field = (label: string, n = 0) => fields(label)[n] ?? null
const type = async (input: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
  expect(input).toBeTruthy()
  const proto = Object.getPrototypeOf(input) as object
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const kv = (box: Element | null | undefined) =>
  all('dt', box ?? document).map((dt) => `${text(dt)}: ${text(dt.nextElementSibling)}`)
const bar = () => text(document.querySelector('.iv-actionbar__count'))
const next = () => document.querySelector('.iv-journey__next') as HTMLElement | null
const box = (id: string) => document.querySelector(`[aria-labelledby="${id}"]`)
const formLine = () => document.querySelector('[aria-labelledby="et-h-form"] .iv-req')
const saved = () => actions.saveTax.mock.calls.at(-1)?.[1] as Record<string, unknown> | undefined

describe('INV-65 as D1 v269 draws it', () => {
  it('opens from the file: France and its SIREN, the status proposed, the persons, the form', async () => {
    const body = await page()
    expect(text(body.querySelector('h1'))).toBe('Auto-certification fiscale')
    const back = body.querySelector('.iv-journey__head > a.iv-link--back')
    expect(back?.getAttribute('href')).toBe(`/engagement/${ID}/dossier`)
    expect(text(body.querySelector('.iv-t-subhead'))).toBe(
      'Où l’entité paie ses impôts, et son statut au regard des échanges d’informations fiscales entre pays.',
    )
    expect(field('Pays')?.value).toBe('France')
    expect(field('Pays')?.readOnly).toBe(true)
    expect(field('Numéro fiscal')?.value).toBe('900 000 017')
    expect(text(box('et-h-residence')?.querySelector('.iv-mark'))).toBe(
      'Le SIREN, repris du registre public',
    )
    // One row: no « Retirer ce pays »; the footnote link.
    expect(box('et-h-residence')?.querySelector('.iv-iconbutton')).toBeNull()
    expect(text(button('Pas de numéro pour un pays ? Indiquez pourquoi', body))).toBeTruthy()
    expect(radio('Entité américaine ?', 'Non')?.checked).toBe(true)
    expect(radio('1. L’entité est-elle une institution financière ?', 'Non')?.checked).toBe(true)
    expect(
      radio(
        '2. Plus de la moitié de ses revenus de l’an dernier viennent-ils de placements ?',
        'Oui',
      )?.checked,
    ).toBe(true)
    expect(kv(box('et-h-status-box'))).toEqual([
      'Statut: Entité non financière passive Déduit de vos trois réponses, proposé d’après l’activité 70.10Z et les comptes annuels 2025',
    ])
    expect(text(box('et-h-status-box')?.querySelector('.iv-box__title'))).toBe('Statut proposé')
    expect(text(button('Confirmer ce statut', body))).toBe('Confirmer ce statut')
    // The persons: one word for all (v31), each with what is left.
    expect(all('.iv-foldcard__meta', body).map(text)).toEqual([
      'Bénéficiaire effectif, 68 %',
      'Bénéficiaire effectif, 32 %',
    ])
    expect(text(body.querySelector('#et-person-p-bastien'))).toContain('1 réponse à donner')
    expect(text(body.querySelector('#et-person-p-hugues'))).toContain('Complète')
    // The form: locked, said why.
    expect(text(formLine()?.querySelector('.iv-req__title'))).toBe(
      'Auto-certification fiscale de l’entité, CRS et FATCA',
    )
    expect(text(formLine())).toContain('À signer')
    expect(text(formLine())).toContain('Hugues Montclar, représentant légal')
    const send = button('Envoyer à Hugues Montclar pour signature', body)
    expect(send?.getAttribute('aria-disabled')).toBe('true')
    expect(text(body.querySelector('#et-form-why'))).toBe(
      'Possible une fois toutes les réponses données. Il signe sur son appareil, par code ou Face ID.',
    )
    expect(text(body.querySelector('[aria-labelledby="et-h-why"]'))).toContain('CRS est')
  })

  it('locks « Envoyer pour revue » with what is left, and leads to it', async () => {
    await mount()
    expect(bar()).toBe('Encore 2 réponses. Suivante : confirmer le statut de l’entité')
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
  })

  it('says what the form waits for ((suite) v50 2), and the persons waiting', async () => {
    read.tax = tax({ missing: [] })
    await mount()
    expect(bar()).toBe('Le formulaire est à envoyer pour signature')
    const to = document.querySelector('.iv-actionbar__next')
    expect(text(to)).toBe('Suivant : le formulaire à signer')
    expect(to?.getAttribute('href')).toBe('#et-h-form')
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    read.tax = tax({ missing: [{ key: 'persons_waiting' }] })
    act(() => root?.unmount())
    await mount()
    expect(bar()).toContain(
      'Personnes qui contrôlent l’entité : en attente de Détention et contrôle',
    )
  })
})

describe('the residences ((suite) v29 points 16 and 17)', () => {
  it('adds a country, its number typed, and removes it with « Annuler »', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    await click(button('Ajouter un pays'))
    await act(async () => vi.advanceTimersByTime(0))
    expect(saved()?.residences).toEqual([{ country: 'FR' }, {}])
    expect(document.activeElement?.id).toBe('et-res-country-1')
    expect(document.activeElement?.getAttribute('role')).toBe('combobox')
    expect(field('Numéro fiscal', 1)?.placeholder).toBe('Numéro fiscal dans ce pays')
    // Two rows: one link under each field.
    expect(
      all('button').filter((b) => text(b) === 'Pas de numéro ? Indiquez pourquoi'),
    ).toHaveLength(2)
    await type(field('Numéro fiscal', 1), 'BE 0123')
    await act(async () => vi.advanceTimersByTime(800))
    expect(saved()?.residences).toEqual([{ country: 'FR' }, { tin: 'BE 0123' }])
    await click(document.querySelector('[aria-label="Retirer ce pays"]') ?? undefined)
    await act(async () => vi.advanceTimersByTime(0))
    expect(saved()?.residences).toEqual([{ country: 'FR' }])
    expect(document.activeElement?.id).toBe('et-add')
    expect(text(document.querySelector('.iv-toast'))).toContain('Pays retiré')
    await click(button('Annuler'))
    await act(async () => vi.advanceTimersByTime(0))
    expect(saved()?.residences).toEqual([{ country: 'FR' }, { tin: 'BE 0123' }])
  })

  it('says why there is no number, the second reason explained, and goes back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    await click(button('Pas de numéro pour un pays ? Indiquez pourquoi'))
    expect(fieldset('Pourquoi pas de numéro fiscal ?')).toBeTruthy()
    expect(box('et-h-residence')?.querySelector('input[maxlength="40"]')).toBeNull()
    await click(radio('Pourquoi pas de numéro fiscal ?', 'L’entité ne peut pas en obtenir un'))
    expect(field('Pourquoi ?')).toBeTruthy()
    await type(field('Pourquoi ?'), 'Pas encore attribué.')
    await act(async () => vi.advanceTimersByTime(800))
    expect(saved()?.residences).toEqual([
      { country: 'FR', noTin: { reason: 'cannot_obtain', text: 'Pas encore attribué.' } },
    ])
    await click(button('J’ai un numéro finalement'))
    await act(async () => vi.advanceTimersByTime(0))
    expect(saved()?.residences).toEqual([{ country: 'FR' }])
    expect(field('Numéro fiscal')?.value).toBe('900 000 017')
  })
})

describe('« Entité américaine ? » ((suite) v29 point 18)', () => {
  it('stops the section: the banner, the rest hidden, the call back asked', async () => {
    await mount()
    await click(radio('Entité américaine ?', 'Oui'))
    expect(saved()?.us).toBe('yes')
    expect(text(document.querySelector('.iv-banner'))).toContain(
      'Une entité américaine ne souscrit pas en ligne',
    )
    expect(text(document.querySelector('.iv-banner'))).toContain('Grégoire Aubertin-Lesueur')
    expect(box('et-h-status')).toBeNull()
    expect(box('et-h-form')).toBeNull()
    expect(text(document.body)).toContain('Démonstration : ce cas est montré, pas traité.')
  })

  it('asks the call back once, then says it was sent', async () => {
    read.tax = tax({
      answers: { us: 'yes' },
      missing: [{ key: 'us_entity' }],
      can: { ...CAN, callback: true },
    })
    await mount()
    expect(bar()).toContain('Une entité américaine ne souscrit pas en ligne')
    await click(button('Demander un rappel'))
    expect(actions.askCallback).toHaveBeenCalledWith(ID)
    read.tax = tax({
      answers: { us: 'yes' },
      missing: [{ key: 'us_entity' }],
      callback: { at: '2026-12-13T15:00:00.000Z' },
    })
    act(() => root?.unmount())
    await mount()
    expect(button('Demander un rappel')).toBeUndefined()
    expect(text(document.querySelector('.iv-confirm__done'))).toBe(
      'Demande de rappel envoyée le 13/12/2026. Votre contact 1vest vous appelle.',
    )
  })
})

describe('the status (v31 point 19, v46 point 2)', () => {
  it('asks the GIIN of a financial institution, checked once the field is left', async () => {
    await mount()
    await click(radio('1. L’entité est-elle une institution financière ?', 'Oui'))
    expect(
      fieldset('2. Plus de la moitié de ses revenus de l’an dernier viennent-ils de placements ?'),
    ).toBeUndefined()
    expect(kv(box('et-h-status-box'))).toEqual([
      'Statut: Institution financière Déduit de votre réponse',
    ])
    expect(box('et-h-persons')).toBeNull()
    const giin = field('GIIN')
    await type(giin, 'ABC')
    expect(document.querySelector('[role="alert"]')).toBeNull()
    await act(async () => {
      giin?.focus()
      giin?.blur()
    })
    expect(text(document.querySelector('[role="alert"]'))).toContain('Un GIIN compte 19 caractères')
    expect(button('Confirmer ce statut')?.getAttribute('aria-disabled')).toBe('true')
    await type(giin, 'A1B2C3.12345.AB.123')
    expect(document.querySelector('[role="alert"]')).toBeNull()
    expect(button('Confirmer ce statut')?.getAttribute('aria-disabled')).toBeNull()
  })

  it('an active entity declares nobody', async () => {
    await mount()
    await click(
      radio(
        '2. Plus de la moitié de ses revenus de l’an dernier viennent-ils de placements ?',
        'Non',
      ),
    )
    await click(radio('3. Plus de la moitié de ses actifs produisent-ils de tels revenus ?', 'Non'))
    expect(kv(box('et-h-status-box'))).toEqual([
      'Statut: Entité non financière active Déduit de vos trois réponses',
    ])
    expect(box('et-h-persons')).toBeNull()
  })

  it('confirms the status, then folds the answers until « Modifier les réponses »', async () => {
    await mount()
    await click(button('Confirmer ce statut'))
    expect(actions.confirmStatus).toHaveBeenCalledWith(ID, true)
    read.tax = tax({
      confirmed: { at: '2026-12-13T15:00:00.000Z', by: { name: 'Paul Estève', you: true } },
    })
    act(() => root?.unmount())
    await mount()
    expect(text(box('et-h-status'))).toContain(
      'Pas une institution financière ; plus de la moitié des revenus et des actifs viennent de placements.',
    )
    expect(fieldset('1. L’entité est-elle une institution financière ?')).toBeUndefined()
    expect(text(box('et-h-status-box')?.querySelector('.iv-badge'))).toBe('Confirmé')
    expect(kv(box('et-h-status-box'))).toEqual([
      'Statut: Entité non financière passive Confirmé par vous le 13/12/2026',
    ])
    await click(button('Modifier les réponses'))
    expect(actions.confirmStatus).toHaveBeenCalledWith(ID, false)
    expect(fieldset('1. L’entité est-elle une institution financière ?')).toBeTruthy()
  })

  it('without a proposal, asks the three answers and says why', async () => {
    read.tax = tax({
      proposal: { reason: 'accounts_missing' },
      questions: { financialInstitution: null, investmentIncome: null, investmentAssets: null },
      taxStatus: null,
      missing: [{ key: 'questions', count: 3 }],
    })
    await mount()
    expect(text(box('et-h-status'))).toContain(
      'Trois questions mènent au statut. Répondez-y d’après les statuts et les comptes de l’entité.',
    )
    expect(text(box('et-h-status'))).toContain(
      'Nous n’avons pas pu proposer les réponses : les derniers comptes annuels ne sont pas encore déposés dans Identité de l’entité.',
    )
    expect(all('input[type="radio"]:checked').map((r) => (r as HTMLInputElement).name)).toEqual([
      'et-us',
    ])
    expect(kv(box('et-h-status-box'))).toEqual(['Statut: Il se déduit de vos trois réponses.'])
    expect(bar()).toBe('Encore 3 réponses : statut de l’entité')
  })
})

describe('the persons who control the entity ((suite) v29 point 20, v46 point 1)', () => {
  it('types a person’s number, or says why there is none', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    const card = document.querySelector('#et-person-p-bastien')
    await type(
      card?.querySelector('input:not([readonly])') as HTMLInputElement,
      '9 99 99 999 999 99',
    )
    await act(async () => vi.advanceTimersByTime(800))
    expect(saved()?.controlling).toEqual([
      { personId: 'p-hugues', tin: '1 23 45 678 901 23' },
      { personId: 'p-bastien', tin: '9 99 99 999 999 99' },
    ])
    await click(button('Pas de numéro ?', card ?? undefined))
    expect(text(card)).toContain('La personne ne peut pas en obtenir un')
  })

  it('a person whose residence is not known: her card, no field', async () => {
    read.tax = tax({
      controlling: {
        state: 'list',
        persons: [
          {
            personId: 'p-bastien',
            name: 'Bastien Montclar',
            shareBp: null,
            basis: 'legal_representative',
            country: null,
          },
        ],
      },
    })
    await mount()
    const card = document.querySelector('#et-person-p-bastien')
    expect(card?.querySelector('input')).toBeNull()
    expect(text(card)).toContain('Sa résidence n’est pas encore connue.')
    expect(text(card)).toContain('2 réponses à donner')
    expect(link('Compléter sa fiche')?.getAttribute('href')).toBe(
      `/engagement/${ID}/dossier/personnes#personne-p-bastien`,
    )
    expect(text(box('et-h-persons'))).toContain(
      'Personne ne détient plus de 25 % de l’entité : son représentant légal y est retenu.',
    )
    expect(text(card)).toContain('Représentant légal, retenu à défaut de détention au-delà de 25 %')
  })

  it('the graph not validated: a note, no list, and no link to an unbuilt page', async () => {
    read.tax = tax({ controlling: { state: 'graph_pending' } })
    await mount()
    expect(text(box('et-h-persons'))).toContain('Le graphe de détention n’est pas encore validé')
    expect(box('et-h-persons')?.querySelector('a')).toBeNull()
    expect(document.querySelector('.iv-foldcard')).toBeNull()
  })
})

describe('the form (v31 point 21, v46 point 3)', () => {
  it('sends it once every answer is given, and reads it before', async () => {
    read.tax = tax({ missing: [], can: { ...CAN, send: true } })
    await mount()
    expect(opener('Voir le formulaire')?.getAttribute('data-doc-open')).toBe(
      `/engagement/${ID}/dossier/fiscalite/formulaire`,
    )
    expect(text(document.querySelector('#et-form-why'))).toBe(
      'Toutes les réponses sont données. Hugues Montclar reçoit une invitation et signe sur son appareil, par code ou Face ID.',
    )
    await click(button('Envoyer à Hugues Montclar pour signature'))
    expect(actions.sendForm).toHaveBeenCalledWith(ID, true, undefined)
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Formulaire envoyé à Hugues Montclar.',
    )
  })

  it('sent: the date, « Annuler l’envoi », and the note', async () => {
    read.tax = tax({
      missing: [],
      form: {
        ...tax().form,
        state: 'sent',
        sent: { at: '2026-12-13T15:05:00.000Z', by: { name: 'Paul Estève', you: true } },
      },
      can: { ...CAN, cancel: true },
    })
    await mount()
    expect(text(formLine())).toContain('Envoyé, en attente de signature')
    expect(text(formLine())).toContain(
      'Envoyé à Hugues Montclar le 13/12/2026 à 16:05. Le formulaire reprend vos réponses de ce jour.',
    )
    expect(bar()).toBe('Le formulaire attend la signature de Hugues Montclar')
    expect(document.querySelector('.iv-actionbar__next')).toBeNull()
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    await click(button('Annuler l’envoi'))
    expect(actions.sendForm).toHaveBeenCalledWith(ID, false)
  })

  it('signed: « Signé », who and how, « Ouvrir »; the section may go', async () => {
    read.tax = tax({
      missing: [],
      form: {
        ...tax().form,
        state: 'signed',
        signed: {
          at: '2026-12-14T08:12:00.000Z',
          name: 'Hugues Montclar',
          method: 'email_code',
          documentId: null,
        },
      },
      section: section({ canSend: true, sendRefusal: null }),
    })
    await mount()
    expect(text(formLine())).toContain('Signé')
    expect(text(formLine())).toContain('Signé par Hugues Montclar le 14/12/2026 à 09:12, par code.')
    expect(opener('Ouvrir')?.getAttribute('data-doc-open')).toBe(
      `/engagement/${ID}/dossier/fiscalite/formulaire`,
    )
    expect(bar()).toBe('Toutes les réponses sont données et le formulaire est signé')
    // (suite) v50 2: « Revenir au dossier », as the other bars of the form.
    expect(button('Revenir au dossier')).toBeTruthy()
    expect(button('Reprendre plus tard')).toBeFalsy()
    await click(next() ?? undefined)
    expect(actions.sendTax).toHaveBeenCalledWith(ID)
  })

  it('several legal representatives: who signs, chosen first', async () => {
    const aurelie = rep({
      personId: 'p-aurelie',
      name: 'Aurélie Montclar',
      office: 'chief_executive',
    })
    read.tax = tax({
      missing: [],
      form: { ...tax().form, representatives: [rep(), aurelie], signer: null },
    })
    await mount()
    expect(text(formLine()?.querySelector('.iv-req__title'))).toBe('Représentant légal à choisir')
    expect(text(fieldset('Qui signe le formulaire ?'))).toContain('Direction générale')
    expect(button('Envoyer pour signature')?.getAttribute('aria-disabled')).toBe('true')
    expect(text(document.querySelector('#et-form-why'))).toBe(
      'Choisissez d’abord qui signe. Possible une fois toutes les réponses données.',
    )
    await click(radio('Qui signe le formulaire ?', 'Aurélie Montclar'))
    expect(saved()?.signerId).toBe('p-aurelie')
  })

  it('nobody to sign: the role to give in « Personnes »', async () => {
    read.tax = tax({ form: { ...tax().form, representatives: [], signer: null } })
    await mount()
    expect(text(formLine()?.querySelector('.iv-req__title'))).toBe('Représentant légal à désigner')
    expect(button('Envoyer pour signature')?.getAttribute('aria-disabled')).toBe('true')
    expect(link('Ouvrir Personnes')?.getAttribute('href')).toBe(
      `/engagement/${ID}/dossier/personnes`,
    )
  })

  it('the legal representative reads the section, then « Lire et signer »', async () => {
    read.file = file({ canFill: false })
    read.tax = tax({
      missing: [],
      form: {
        ...tax().form,
        state: 'sent',
        signer: rep({ you: true }),
        sent: { at: '2026-12-13T15:05:00.000Z', by: { name: 'Paul Estève', you: false } },
      },
      can: { ...CAN, fill: false, sign: true },
    })
    await mount()
    expect(text(document.querySelector('.iv-note'))).toBe(
      'Vous pouvez lire cette section. Paul Estève, qui prépare le dossier, y répond. Le formulaire fiscal vous attend : vous le signez comme représentant légal.',
    )
    expect(text(formLine())).toContain('À signer par vous')
    expect(text(formLine())).toContain('Vous, représentant légal')
    expect(link('Lire et signer')?.getAttribute('href')).toBe(
      `/engagement/${ID}/dossier/fiscalite/signer`,
    )
    expect(document.querySelector('input:not([type="hidden"])')).toBeNull()
    expect(bar()).toBe('')
  })

  it('the signatory invited with the form, who may also fill, reads and signs it (#1152)', async () => {
    read.tax = tax({
      missing: [],
      form: {
        ...tax().form,
        state: 'sent',
        signer: rep({ you: true }),
        sent: { at: '2026-12-13T15:05:00.000Z', by: { name: 'Hugues Montclar', you: false } },
      },
      can: { ...CAN, sign: true, cancel: true },
    })
    await mount()
    expect(link('Lire et signer')?.getAttribute('href')).toBe(
      `/engagement/${ID}/dossier/fiscalite/signer`,
    )
    expect(button('Annuler l’envoi')).toBeFalsy()
  })

  it('the legal representative before the send: the form waits, no button', async () => {
    read.file = file({
      canFill: false,
      team: [
        { ...PAUL, you: false },
        { ...HUGUES, you: true },
      ],
    })
    read.tax = tax({
      form: { ...tax().form, signer: rep({ you: true }) },
      can: { ...CAN, fill: false },
    })
    await mount()
    expect(text(formLine())).toContain(
      'Il se prépare à partir des réponses de Paul Estève ; il vous sera envoyé une fois toutes les réponses données.',
    )
    expect(formLine()?.querySelector('button, a')).toBeNull()
  })
})

describe('the legal representative with no access, invited with the form (#1152, (suite) v51)', () => {
  const aurelie = (over: Partial<TaxRepresentative> = {}) =>
    rep({
      personId: 'p-aurelie',
      name: 'Aurélie Montclar',
      office: 'chief_executive',
      reachable: false,
      ...over,
    })
  const chosen = (powers: TaxRepresentative['powers'], over: Partial<EntityTax> = {}) =>
    tax({
      missing: [],
      answers: { ...tax().answers, signerId: 'p-aurelie' },
      form: {
        ...tax().form,
        representatives: [rep(), aurelie({ powers })],
        signer: aurelie({ powers }),
      },
      can: { ...CAN, send: powers === 'validated' },
      ...over,
    })
  const why = () => text(document.querySelector('#et-form-why'))
  const invite = () => button('Inviter Aurélie Montclar et envoyer pour signature')

  it('1 a. powers in review: the card says so, the button locked, why, and the bar', async () => {
    read.tax = chosen('in_review')
    await mount()
    expect(text(fieldset('Qui signe le formulaire ?'))).toContain(
      'Direction générale · pouvoirs en vérification par 1vest',
    )
    expect(text(fieldset('Qui signe le formulaire ?'))).not.toContain('Présidence ·')
    expect(invite()?.getAttribute('aria-disabled')).toBe('true')
    expect(invite()?.getAttribute('aria-describedby')).toBe('et-form-why')
    expect(why()).toBe(
      'Aurélie Montclar n’a pas encore d’accès à l’espace. Avant de l’inviter à signer, 1vest vérifie ses pouvoirs de représentant légal, dans Détention et contrôle. Une fois validés, ce bouton s’ouvre ici ; Hugues Montclar, qui a déjà un accès, peut signer sans attendre.',
    )
    // « Détention et contrôle » is no link until INV-63 is built (#897).
    expect(document.querySelector('#et-form-why a')).toBeNull()
    expect(document.getElementById('et-invite-email')).toBeNull()
    expect(bar()).toBe('Le formulaire attend la validation des pouvoirs d’Aurélie Montclar')
    await click(invite())
    expect(actions.sendForm).not.toHaveBeenCalled()
  })

  it('1 a. without another legal representative with access, the last clause goes', async () => {
    read.tax = chosen('in_review', {
      form: {
        ...tax().form,
        representatives: [aurelie()],
        signer: aurelie(),
      },
    })
    await mount()
    expect(why()).toMatch(/Une fois validés, ce bouton s’ouvre ici\.$/)
  })

  it('1 b. powers to correct: the card, the sentence, the bar', async () => {
    read.tax = chosen('to_correct')
    await mount()
    expect(text(fieldset('Qui signe le formulaire ?'))).toContain('pouvoirs à corriger')
    expect(invite()?.getAttribute('aria-disabled')).toBe('true')
    expect(why()).toBe(
      '1vest n’a pas validé les pouvoirs d’Aurélie Montclar : le lien de représentant légal est à corriger dans Détention et contrôle. Vous pouvez aussi choisir Hugues Montclar.',
    )
    expect(bar()).toBe('Le formulaire attend des pouvoirs validés d’Aurélie Montclar')
  })

  it('1 b. the other one proposed can sign: never one blocked as well', async () => {
    const blocked = rep({ reachable: false, powers: 'in_review' })
    read.tax = chosen('to_correct', {
      form: {
        ...tax().form,
        representatives: [blocked, aurelie({ powers: 'to_correct' })],
        signer: aurelie({ powers: 'to_correct' }),
      },
    })
    await mount()
    expect(why()).toBe(
      '1vest n’a pas validé les pouvoirs d’Aurélie Montclar : le lien de représentant légal est à corriger dans Détention et contrôle.',
    )
  })

  it('v54 2. her address on file: a line in read only, no field, the invitation goes there', async () => {
    const known = 'demo.mailbox+lp-montclar-aurelie@example.test'
    read.tax = chosen('validated', {
      form: {
        ...tax().form,
        representatives: [rep(), aurelie({ powers: 'validated', email: known })],
        signer: aurelie({ powers: 'validated', email: known }),
        demoAddress: null,
      },
    })
    await mount()
    expect(document.getElementById('et-invite-email')).toBeNull()
    const line = document.querySelector('.inv-et-known')
    expect(text(line)).toBe(
      `L’invitation part à l’adresse d’Aurélie Montclar déjà connue : ${known}.`,
    )
    expect(text(line?.querySelector('b'))).toBe(known)
    expect(line?.querySelector('.iv-i')).toBeTruthy()
    // The caption and the button are unchanged (v54 2).
    expect(why()).toMatch(
      /Cet accès lui donne le rôle de signataire sur cette entité : préparer son dossier et signer\.$/,
    )
    await click(invite())
    expect(actions.sendForm).toHaveBeenLastCalledWith(ID, true, known)
    refresh.mockClear()
    // Her address changed meanwhile: no error under a field that is not there, the page again.
    actions.sendForm.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { email: 'not_this_person' },
    })
    await click(invite())
    expect(refresh).toHaveBeenCalledTimes(1)
    // Any refusal of her address on file: the page read again, never an error with no field.
    actions.sendForm.mockResolvedValueOnce({
      ok: false,
      status: 409,
      fields: { email: 'address_in_use' },
    })
    await click(invite())
    expect(refresh).toHaveBeenCalledTimes(2)
    expect(document.querySelector('.iv-field__error')).toBeNull()
  })

  it('2. powers validated: her address, checked on the click, then the invitation with the form', async () => {
    read.tax = chosen('validated')
    await mount()
    expect(text(fieldset('Qui signe le formulaire ?'))).toContain(
      'pouvoirs validés, pas encore d’accès à l’espace',
    )
    const email = document.getElementById('et-invite-email') as HTMLInputElement
    expect(text(document.querySelector('label[for="et-invite-email"]'))).toBe(
      'Adresse e-mail d’Aurélie Montclar',
    )
    expect(text(document.getElementById('et-invite-email-help'))).toBe(
      'Pour l’invitation. Démonstration : l’invitation part seulement vers la boîte de démo, avec un nom après « + ».',
    )
    expect(why()).toBe(
      'Toutes les réponses sont données et 1vest a validé les pouvoirs d’Aurélie Montclar. L’invitation part avec le formulaire : son lien vaut 14 jours et mène droit au formulaire. Cet accès lui donne le rôle de signataire sur cette entité : préparer son dossier et signer.',
    )
    expect(opener('Voir le formulaire')).toBeTruthy()
    expect(bar()).toBe('Le formulaire est à envoyer pour signature')
    // Empty, then incomplete: refused on the click, never while typing; nothing leaves.
    await click(invite())
    expect(text(document.getElementById('et-invite-email-error'))).toBe(
      'Saisissez l’adresse e-mail d’Aurélie Montclar.',
    )
    expect(document.activeElement).toBe(email)
    await type(email, 'demo.mailbox+aurelie')
    expect(text(document.getElementById('et-invite-email-error'))).toBe(
      'Saisissez l’adresse e-mail d’Aurélie Montclar.',
    )
    await click(invite())
    expect(text(document.getElementById('et-invite-email-error'))).toBe(
      'Saisissez une adresse e-mail complète, par exemple nom@domaine.fr.',
    )
    expect(actions.sendForm).not.toHaveBeenCalled()
    // Outside the demo mailbox, `core` refuses it: said under the field.
    actions.sendForm.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { email: 'outside_demo_mailbox' },
    })
    await type(email, 'aurelie@montclar.example')
    await click(invite())
    expect(text(document.getElementById('et-invite-email-error'))).toBe(
      'Cette adresse est hors de la boîte de démo : l’invitation et le formulaire ne sont pas partis.',
    )
    // v54 1 b: the help stays beside the error, after it; the field names both.
    const under = [
      ...(email.closest('.inv-et-invite')?.querySelectorAll('.iv-field__error, .iv-field__help') ??
        []),
    ]
    expect(under.map((p) => p.className)).toEqual(['iv-field__error', 'iv-field__help'])
    expect(email.getAttribute('aria-describedby')).toBe(
      'et-invite-email-error et-invite-email-help',
    )
    expect(email.getAttribute('aria-invalid')).toBe('true')
    // No alias without a mailbox: no « Utiliser … ».
    expect(document.querySelector('.inv-et-invite .iv-button')).toBeNull()
    // Already another person's or an account's: said as such, never « incomplète ».
    actions.sendForm.mockResolvedValueOnce({
      ok: false,
      status: 409,
      fields: { email: 'address_in_use' },
    })
    await type(email, 'demo.mailbox+hugues@example.test')
    await click(invite())
    expect(text(document.getElementById('et-invite-email-error'))).toBe(
      'Cette adresse est déjà utilisée. Saisissez l’adresse d’Aurélie Montclar.',
    )
    await type(email, ' demo.mailbox+aurelie@example.test ')
    await click(invite())
    expect(actions.sendForm).toHaveBeenLastCalledWith(ID, true, 'demo.mailbox+aurelie@example.test')
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Invitation et formulaire envoyés à Aurélie Montclar.',
    )
  })

  it('v54 1 b. outside the demo mailbox: « Utiliser … » writes her alias in the field, sends nothing', async () => {
    const alias = 'demo.mailbox+a.montclar@example.test'
    read.tax = chosen('validated', { form: { ...chosen('validated').form, demoAddress: alias } })
    await mount()
    const email = document.getElementById('et-invite-email') as HTMLInputElement
    // Not before `core` refused an address outside the mailbox.
    expect(document.querySelector('.inv-et-invite .iv-button')).toBeNull()
    actions.sendForm.mockResolvedValueOnce({
      ok: false,
      status: 400,
      fields: { email: 'outside_demo_mailbox' },
    })
    await type(email, 'a.montclar@exemple.fr')
    await click(invite())
    expect(actions.sendForm).toHaveBeenCalledTimes(1)
    const use = button('Utiliser demo.mailbox+a.montclar@…')
    expect(use?.className).toContain('iv-button--tertiary')
    // Field, error, help, then the button.
    const order = [...(email.closest('.inv-et-invite')?.children ?? [])].map((c) => c.className)
    expect(order.slice(1)).toEqual([
      'iv-field__error',
      'iv-field__help',
      expect.stringContaining('iv-button'),
    ])
    await click(use)
    expect(email.value).toBe(alias)
    expect(actions.sendForm).toHaveBeenCalledTimes(1)
    expect(document.getElementById('et-invite-email-error')).toBeNull()
    expect(button('Utiliser demo.mailbox+a.montclar@…')).toBeFalsy()
    // Another refusal than outside the mailbox offers no alias.
    actions.sendForm.mockResolvedValueOnce({
      ok: false,
      status: 409,
      fields: { email: 'address_in_use' },
    })
    await click(invite())
    expect(actions.sendForm).toHaveBeenLastCalledWith(ID, true, alias)
    expect(button('Utiliser demo.mailbox+a.montclar@…')).toBeFalsy()
  })

  const sentWith = (invitation: NonNullable<EntityTax['form']['invitation']>, can = {}) =>
    chosen('validated', {
      form: {
        ...chosen('validated').form,
        state: 'sent',
        sent: { at: '2026-12-14T15:05:00.000Z', by: { name: 'Paul Estève', you: true } },
        invitation,
      },
      can: { ...CAN, ...can },
    })
  const INVITED = {
    email: 'demo.mailbox+aurelie@example.test',
    at: '2026-12-14T15:05:00.000Z',
    expiresAt: '2026-12-28T15:05:00.000Z',
    openedAt: null,
    expired: false,
  }

  it('3 a. sent with the invitation: the badge, the address and the end of its link, the note', async () => {
    read.tax = sentWith(INVITED, { cancel: true })
    await mount()
    expect(text(formLine()?.querySelector('.iv-badge--info'))).toBe(
      'Invitation envoyée, en attente de signature',
    )
    expect(text(formLine())).toContain(
      'Invitation et formulaire envoyés le 14/12/2026 à 16:05 à demo.mailbox+aurelie@example.test. Le lien vaut jusqu’au 28/12/2026.',
    )
    expect(text(document.querySelector('[aria-labelledby="et-h-form"] .iv-note'))).toBe(
      '« Annuler l’envoi » retire aussi l’invitation : son lien ne fonctionne plus. Changer une réponse de la section annule l’envoi et l’invitation ; le formulaire repart avec une nouvelle invitation une fois les réponses données.',
    )
    expect(bar()).toBe('Le formulaire attend la signature d’Aurélie Montclar')
    await click(button('Annuler l’envoi'))
    expect(actions.sendForm).toHaveBeenCalledWith(ID, false)
  })

  it('(suite) v50 1 d. her access opened: when, on the line of 21 b', async () => {
    read.tax = sentWith({ ...INVITED, openedAt: '2026-12-14T17:40:00.000Z' }, { cancel: true })
    await mount()
    expect(text(formLine()?.querySelector('.iv-badge'))).toBe('Envoyé, en attente de signature')
    expect(text(formLine())).toContain(
      'Envoyé à Aurélie Montclar le 14/12/2026 à 16:05. Accès ouvert le 14/12/2026 à 18:40.',
    )
  })

  it('3 b. expired: the badge, both dates, « Renvoyer l’invitation », the bar', async () => {
    read.tax = sentWith({ ...INVITED, expired: true }, { resend: true })
    await mount()
    expect(text(formLine()?.querySelector('.iv-badge--warning'))).toBe('Invitation expirée')
    expect(text(formLine())).toContain(
      'Le lien envoyé le 14/12/2026 a expiré le 28/12/2026, sans signature. Le formulaire n’a pas changé.',
    )
    expect(button('Annuler l’envoi')).toBeUndefined()
    expect(document.getElementById('et-invite-email')).toBeNull()
    expect(bar()).toBe('L’invitation d’Aurélie Montclar a expiré')
    await click(button('Renvoyer l’invitation'))
    expect(actions.resendInvitation).toHaveBeenCalledWith(ID)
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Invitation et formulaire envoyés à Aurélie Montclar.',
    )
  })
})

describe('« Modifier » a section in review ((suite) v50 3)', () => {
  const SIGNED = {
    at: '2026-12-14T08:12:00.000Z',
    name: 'Hugues Montclar',
    method: 'email_code' as const,
    documentId: null,
  }

  it('3 a. the banner atop, the signed form kept, « Renvoyer pour revue » locked', async () => {
    read.tax = tax({
      missing: [],
      form: { ...tax().form, state: 'signed', signed: SIGNED },
      section: section({
        state: 'in_review',
        sendRefusal: 'already_in_review',
        sentAt: '2026-12-14T09:00:00.000Z',
      }),
    })
    await mount()
    expect(box('et-h-sent')).toBeTruthy()
    await click(button('Modifier'))
    const banner = document
      .querySelector('[aria-labelledby="et-h-residence"]')
      ?.closest('main, .iv-pagecols__main')
      ?.querySelector('.iv-banner')
    expect(text(banner)).toContain('Section en cours de modification')
    expect(text(banner)).toContain(
      'Envoyée pour revue le 14/12/2026, elle repart en revue quand vous la renvoyez. Tant qu’aucune réponse ne change, rien ne part : quitter la page la laisse en revue, avec le formulaire signé.',
    )
    expect(text(formLine())).toContain('Signé par Hugues Montclar')
    expect(document.querySelector('[aria-labelledby="et-h-form"] .iv-note')).toBe(null)
    expect(text(document.querySelector('.inv-et-form > .iv-t-caption'))).toBe(
      'Une réponse changée rouvre le formulaire : il est à signer de nouveau.',
    )
    expect(bar()).toBe('Aucune réponse changée : la section reste en revue')
    expect(text(next())).toBe('Renvoyer pour revue')
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
  })

  it('3 b. an answer changed: the banner says so, « À signer de nouveau », when', async () => {
    read.tax = tax({
      missing: [],
      savedAt: '2026-12-18T10:00:00.000Z',
      form: {
        ...tax().form,
        resign: true,
        previous: { at: '2026-12-14T08:12:00.000Z', changedAt: '2026-12-17T10:00:00.000Z' },
      },
      can: { ...CAN, send: true },
      section: section({ state: 'open', sentAt: '2026-12-14T09:00:00.000Z' }),
    })
    await mount()
    expect(
      text(
        document
          .querySelector('[aria-labelledby="et-h-residence"]')
          ?.closest('main, .iv-pagecols__main')
          ?.querySelector('.iv-banner'),
      ),
    ).toContain(
      'Envoyée pour revue le 14/12/2026. Une réponse a changé : le formulaire signé n’est plus valable. Envoyez-le de nouveau pour signature, puis renvoyez la section.',
    )
    expect(text(formLine()?.querySelector('.iv-badge--warning'))).toBe('À signer de nouveau')
    expect(text(formLine())).toContain(
      'Une réponse a changé le 17/12/2026. Le formulaire signé le 14/12/2026 reste dans l’historique de la section, sans valeur.',
    )
    expect(button('Envoyer à Hugues Montclar pour signature')).toBeTruthy()
    expect(bar()).toBe('Le formulaire est à envoyer pour signature')
    expect(text(next())).toBe('Renvoyer pour revue')
  })
})

describe('the section read or sent ((suite) v29 points 2, 3, 7)', () => {
  it('a reader reads the answers as a list, nothing to change', async () => {
    read.file = file({ canFill: false })
    read.tax = tax({ can: { ...CAN, fill: false } })
    await mount()
    expect(kv(box('et-h-sent'))).toEqual([
      'Résidence fiscale: France, 900 000 017',
      'Entité américaine: Non',
      'Statut: Entité non financière passive',
      'Hugues Montclar: France, 1 23 45 678 901 23',
      'Bastien Montclar: Pas encore répondu',
      'Formulaire: À signer',
    ])
    expect(button('Modifier')).toBeUndefined()
    expect(document.querySelector('.iv-actionbar')).toBeNull()
  })

  it('a section in 1vest’s review is read, with no « Modifier » (its answers are locked)', async () => {
    read.tax = tax({ status: 'in_review', can: { ...CAN, edit: false, confirm: false } })
    await mount()
    expect(box('et-h-sent')).toBeTruthy()
    expect(button('Modifier')).toBeUndefined()
    expect(document.getElementById('et-add')).toBeNull()
  })

  it('a file gone whole to 1vest says so atop', async () => {
    read.file = file({
      status: 'in_review',
      canFill: false,
      submittedAt: '2026-11-26T10:00:00Z',
    } as never)
    read.tax = tax({ status: 'in_review', can: { ...CAN, fill: false } })
    await mount()
    expect(text(box('et-h-sent'))).toContain('Dossier envoyé à 1vest le 26/11/2026')
  })
})

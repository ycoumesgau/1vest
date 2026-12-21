// INV-66 « Origine des fonds et compte » as a page, read and used (D1 v269 `OrigineFonds`,
// `OrigineFondsEtats`, (suite) v29 points 22 to 25, v46 `OrigineFondsEtatsRestants`): the origin,
// its details and evidence; the entity's account, its RIB first, read and accepted, or typed; an
// account outside the EEA; another holder; the entity of the group that pays; the bar; the send.

import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileSection } from '@/lib/entity-file'
import type { Account, EntityFunds } from '@/lib/entity-funds'
import type { Tunnel } from '@/lib/tunnel'

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  file: null as unknown,
  funds: null as unknown,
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
type Done = { ok: true } | { ok: false; status: number }
const actions = vi.hoisted(() => ({
  saveFunds: vi.fn(async (_id: string, _answers: unknown): Promise<Done> => ({ ok: true })),
  readRib: vi.fn(async (_id: string, _doc: string): Promise<Done> => ({ ok: true })),
  acceptAccount: vi.fn(
    async (_id: string, _field: string, _accept: boolean): Promise<Done> => ({ ok: true }),
  ),
  typeAccount: vi.fn(async (_id: string, _account: unknown): Promise<Done> => ({ ok: true })),
  withdrawPiece: vi.fn(async (_id: string, _piece: string): Promise<Done> => ({ ok: true })),
  askCallback: vi.fn(async (_id: string): Promise<Done> => ({ ok: true })),
  sendFunds: vi.fn(async (_id: string): Promise<Done> => ({ ok: true })),
}))
vi.mock('./actions', () => actions)
vi.mock('../piece-actions', () => ({
  prepareItemPiece: vi.fn(),
  fileItemPiece: vi.fn(),
  readItemAccounts: vi.fn(),
}))
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readEntityFile: async () => read.file,
  }
})
vi.mock('@/lib/entity-funds-read', () => ({ readEntityFunds: async () => read.funds }))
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
const ENTITY = 'Corbélie Participations SAS'
const SC = { id: 'o-sc', name: 'SC Montclar Patrimoine', validated: true }
const AUBRELLE = { id: 'o-aub', name: 'Montclar Aubrelle SAS', validated: true }
/** A French IBAN that passes its check, shown as the demonstration's own. */
const IBAN = 'FR7630006000011234567890189'
const SWISS = 'CH9300762011623852957'
const nb = /[  ]/g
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
const HUGUES = { ...PAUL, userId: 'u-hugues', name: 'Hugues Montclar', you: false }
const TOTALS = {
  total: 2,
  provided: 0,
  toProvide: 2,
  toProvideMine: 2,
  refused: 0,
  inReview: 0,
  waiverRequested: 0,
}
const section = (over: Partial<EntityFileSection> = {}): EntityFileSection => ({
  key: 'funds_and_account',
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
const NO_ACCOUNT: Account = {
  documentId: null,
  mode: 'none',
  proposed: null,
  iban: null,
  accountHolder: null,
  bic: null,
  accepted: { iban: false, accountHolder: false },
  outside: null,
  fictitious: false,
  otherHolder: null,
  complete: false,
}
const doc = (name: string) => ({ id: `d-${name}`, name, receivedAt: '2026-12-01T09:00:00.000Z' })
/** 1 a (v46): nothing answered, nothing filed. */
const funds = (over: Partial<EntityFunds> = {}): EntityFunds => ({
  subscriptionId: ID,
  fileId: 'f-1',
  status: 'draft',
  savedAt: null,
  answeredBy: null,
  answers: { origin: null, explanation: null, otherPayer: null },
  evidence: { itemId: 'i-evidence', status: 'requested', document: null },
  rib: { itemId: 'i-rib', status: 'requested', document: null },
  account: NO_ACCOUNT,
  payers: [],
  payersState: 'none',
  payerProblem: null,
  missing: ['origin', 'explanation', 'evidence', 'rib'],
  callback: null,
  legalName: ENTITY,
  section: section(),
  can: { fill: true, edit: true, callback: false },
  ...over,
})
const RIB_READ: Partial<EntityFunds> = {
  rib: { itemId: 'i-rib', status: 'received', document: doc('rib-corbelie-participations.pdf') },
  account: {
    ...NO_ACCOUNT,
    documentId: 'd-rib-corbelie-participations.pdf',
    mode: 'read',
    proposed: { iban: IBAN, bic: 'BDEMFRPP', accountHolder: ENTITY },
    bic: 'BDEMFRPP',
    fictitious: true,
  },
}
/** D1 v269 `OrigineFonds`: everything answered, the account accepted, ready to send. */
const filled = (): Partial<EntityFunds> => ({
  savedAt: '2026-12-14T15:02:00.000Z',
  answeredBy: { name: 'Paul Estève', you: true },
  answers: {
    origin: 'subsidiary_dividends',
    explanation:
      'Dividendes versés en 2026 par les sociétés du groupe, au titre de l’exercice 2025.',
    otherPayer: null,
  },
  evidence: {
    itemId: 'i-evidence',
    status: 'received',
    document: doc('pv-assemblee-dividendes-2026.pdf'),
  },
  rib: RIB_READ.rib as EntityFunds['rib'],
  account: {
    ...(RIB_READ.account as Account),
    iban: IBAN,
    accountHolder: ENTITY,
    accepted: { iban: true, accountHolder: true },
    complete: true,
  },
  missing: [],
  section: section({ canSend: true, sendRefusal: null }),
})
const tunnel = (): Tunnel => ({
  subscriptionId: ID,
  reference: 'S-1',
  status: 'kyb_in_progress',
  fund: { id: 'f-1', name: '1vest Scale-up Fund IV' },
  entity: { holderId: 'h-corbelie', name: ENTITY },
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
    items: { choosing: false, entities: [], toReplace: 0, toProvide: 2 } as never,
  },
  contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: '01 00 00 00 17' },
})

let root: Root | undefined
beforeEach(() => {
  read.tunnel = tunnel()
  read.file = file()
  read.funds = funds()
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
  all('button', from).find((b) => text(b) === label || b.getAttribute('aria-label') === label) as
    | HTMLButtonElement
    | undefined
const click = async (el: Element | null | undefined) => {
  expect(el).toBeTruthy()
  await act(async () => (el as HTMLElement).click())
}
const radio = (legend: string, label: string) =>
  all(
    'label',
    all('fieldset').find((f) => text(f.querySelector('legend')) === legend),
  )
    .find((l) => text(l).startsWith(label))
    ?.querySelector('input')
const field = (label: string) => {
  const l = all('label').find((x) => text(x) === label)
  return document.getElementById(l?.getAttribute('for') ?? '') as HTMLInputElement | null
}
const type = async (input: HTMLInputElement | HTMLTextAreaElement | null, value: string) => {
  expect(input).toBeTruthy()
  const proto = Object.getPrototypeOf(input) as object
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  await act(async () => {
    setter?.call(input, value)
    input?.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const blur = async (input: HTMLElement | null) => {
  await act(async () => {
    input?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    input?.dispatchEvent(new FocusEvent('blur'))
  })
}
const bar = () => text(document.querySelector('.iv-actionbar__count'))
/** The bar's lines, when it says what is to review then what is still missing (v58 2). */
const lines = () => {
  const br = document.querySelector('.iv-actionbar__count br')
  if (!br?.parentElement) return [bar()]
  const out = ['']
  for (const n of br.parentElement.childNodes)
    if (n.nodeName === 'BR') out.push('')
    else out[out.length - 1] += n.textContent ?? ''
  return out.map((l) => l.replace(/\s+/g, ' ').trim())
}
const next = () => document.querySelector('.iv-journey__next') as HTMLElement | null
const saved = () => actions.saveFunds.mock.calls.at(-1)?.[1] as Record<string, unknown> | undefined

describe('INV-66, the origin of the funds (v46 1)', () => {
  it('opens with nothing answered: six origins, the general help, both zones, the bar (1 a)', async () => {
    const body = await page()
    expect(text(body.querySelector('h1'))).toBe('Origine des fonds et compte')
    expect(text(body.querySelector('.iv-t-subhead'))).toBe(
      'Pour cet engagement : d’où vient l’argent, et le compte de l’entité qui paiera et recevra les versements.',
    )
    const origins = all('label', body.querySelector('#eo-origin') ?? body).map(text)
    expect(origins).toEqual([
      'Trésorerie d’exploitation',
      'Cession d’actif',
      'Apport des associés',
      'Dividendes de filiales',
      'Emprunt',
      'Autre',
    ])
    expect(all('#eo-origin input:checked', body)).toHaveLength(0)
    expect(text(body.querySelector('#eo-evidence .iv-drop__title'))).toBe(
      'Glissez ici le justificatif',
    )
    expect(text(body.querySelector('#eo-evidence .iv-drop__hint'))).toBe(
      'Un document qui montre d’où vient l’argent : l’exemple s’adapte à l’origine choisie. PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
    )
    expect(text(body.querySelector('#eo-rib .iv-drop__title'))).toBe('Glissez ici le RIB')
    // Piece first: no field before the RIB (v29 22).
    expect(field('IBAN')).toBeNull()
    expect(text(body)).toContain(
      'L’IBAN, le BIC et le titulaire sont lus sur le RIB : vous les vérifiez ensuite.',
    )
    expect(text(body.querySelector('#eo-payer'))).toContain(
      'Déclarez-le ici : le paiement venant d’elle ne sera pas bloqué.',
    )
    expect(bar()).toBe(
      'Encore 2 réponses et 2 pièces : origine des fonds, précisions, justificatif, RIB de l’entité',
    )
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    expect(text(body.querySelector('[aria-labelledby="eo-h-know"]'))).toContain(
      'Les appels de fonds se paient depuis ce compte',
    )
  })

  it('saves an origin at once, and the evidence’s help follows it (1 b)', async () => {
    await mount()
    await click(radio('D’où viennent les fonds de cet engagement ?', 'Emprunt'))
    await vi.waitFor(() => expect(actions.saveFunds).toHaveBeenCalled())
    expect(saved()).toEqual({ origin: 'loan', explanation: null, otherPayer: null })
    expect(text(document.querySelector('#eo-evidence .iv-drop__hint'))).toBe(
      'Par exemple le contrat de prêt ou l’offre de prêt signée. PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
    )
  })
})

describe('INV-66, the account of the entity, RIB first (v269, v29 23)', () => {
  it('reads the RIB, each value accepted one by one', async () => {
    read.funds = funds(RIB_READ)
    await mount()
    expect(text(document.querySelector('#eo-rib .iv-file'))).toContain(
      '3 informations lues, à accepter une par une',
    )
    expect(field('IBAN')?.value).toBe('FR76 3000 6000 0112 3456 7890 189')
    expect(field('IBAN')?.readOnly).toBe(true)
    expect(text(document.body)).toContain('Banque de démonstration, France. IBAN fictif.')
    // The fictitious IBAN's help carries the bank's icon (v269).
    expect(
      all('#eo-rib ~ div .iv-field__help .iv-i, .inv-eo-account .iv-field__help .iv-i').length,
    ).toBeGreaterThan(0)
    expect(field('BIC')?.value).toBe('BDEMFRPP')
    const accept = all('button').filter((b) => text(b) === 'Accepter')
    expect(accept).toHaveLength(2)
    await click(accept[0])
    await vi.waitFor(() => expect(actions.acceptAccount).toHaveBeenCalledWith(ID, 'iban', true))
  })

  it('says what is accepted, and « Annuler » takes it back (v269)', async () => {
    read.funds = funds(filled())
    await mount()
    expect(text(document.querySelector('#eo-rib .iv-file'))).toContain(
      '3 informations lues, acceptées',
    )
    const tags = all('.iv-proposed__tag').map(text)
    expect(tags).toEqual([
      'Accepté, lu sur votre documentAnnuler',
      'Accepté, lu sur votre documentAnnuler',
    ])
    await click(all('.iv-proposed__tag button')[1])
    await vi.waitFor(() =>
      expect(actions.acceptAccount).toHaveBeenCalledWith(ID, 'accountHolder', false),
    )
  })

  it('leaves the fields to type when the RIB is not read (23 a), a wrong IBAN said once left', async () => {
    read.funds = funds({
      rib: { itemId: 'i-rib', status: 'received', document: doc('rib.pdf') },
      account: { ...NO_ACCOUNT, documentId: 'd-rib.pdf', mode: 'unread' },
      missing: ['origin', 'explanation', 'evidence', 'rib'],
    })
    await mount()
    expect(text(document.body)).toContain(
      'Le RIB est bien reçu, mais nous n’avons pas pu le lire. Saisissez l’IBAN et le titulaire comme ils y figurent',
    )
    expect(text(document.querySelector('#eo-rib .iv-file'))).toContain('Bien reçu')
    const iban = field('IBAN')
    expect(iban?.readOnly).toBe(false)
    expect(iban?.placeholder).toBe('FR76 …')
    // The BIC is deduced once the IBAN is typed, not drawn before (23 a).
    expect(field('BIC')).toBeNull()
    await type(iban, 'FR76 3000 6000 0112')
    await blur(iban)
    expect(text(document.querySelector('#eo-iban')?.closest('.iv-field'))).toContain('IBAN')
    expect(document.querySelector('.iv-field--error')).toBeTruthy()
    expect(actions.typeAccount).not.toHaveBeenCalled()
    await type(iban, IBAN)
    await blur(iban)
    await type(field('Titulaire du compte'), ENTITY)
    await blur(field('Titulaire du compte'))
    await vi.waitFor(() =>
      expect(actions.typeAccount).toHaveBeenLastCalledWith(ID, {
        iban: IBAN,
        accountHolder: ENTITY,
      }),
    )
  })

  it('keeps an account outside the EEA and offers a callback, asked once (23 b)', async () => {
    read.funds = funds({
      ...RIB_READ,
      account: {
        ...(RIB_READ.account as Account),
        proposed: { iban: SWISS, bic: null, accountHolder: ENTITY },
        bic: null,
        fictitious: false,
        outside: 'CH',
      },
      can: { fill: true, edit: true, callback: true },
    })
    await mount()
    const outcome = document.querySelector('.iv-outcome')
    expect(text(outcome)).toContain('Cette situation est prévue')
    // Right under the IBAN, before the BIC (23 b); « Demander un rappel » with its icon.
    const order = all('#eo-iban, .iv-outcome, #eo-bic')
    expect(order.map((e) => e.id || 'outcome')).toEqual(['eo-iban', 'outcome', 'eo-bic'])
    expect(button('Demander un rappel')?.querySelector('.iv-i')).toBeTruthy()
    expect(text(outcome)).toContain(
      'Ce compte est tenu en Suisse, hors de l’Union européenne et de l’Espace économique européen.',
    )
    await click(button('Demander un rappel'))
    await vi.waitFor(() => expect(actions.askCallback).toHaveBeenCalledWith(ID))
    read.funds = funds({
      ...(read.funds as EntityFunds),
      callback: { at: '2026-12-13T10:00:00.000Z' },
      can: { fill: true, edit: true, callback: false },
    })
    act(() => root?.unmount())
    await mount()
    expect(button('Demander un rappel')).toBeUndefined()
    expect(text(document.querySelector('.iv-outcome'))).toContain(
      'Demande de rappel envoyée le 13/12/2026.',
    )
  })

  it('offers no callback outside the EEA to whom may not ask one (23 b)', async () => {
    read.funds = funds({
      ...RIB_READ,
      account: {
        ...(RIB_READ.account as Account),
        proposed: { iban: SWISS, bic: null, accountHolder: ENTITY },
        bic: null,
        fictitious: false,
        outside: 'CH',
      },
      can: { fill: true, edit: true, callback: false },
    })
    await mount()
    expect(text(document.querySelector('.iv-outcome'))).toContain('Cette situation est prévue')
    expect(button('Demander un rappel')).toBeUndefined()
    expect(text(document.querySelector('.iv-outcome'))).not.toContain('Demande de rappel envoyée')
  })

  it('shows another holder in error, never accepted, and asks to replace the RIB (23 c)', async () => {
    read.funds = funds({
      ...filled(),
      account: {
        ...(RIB_READ.account as Account),
        proposed: { iban: IBAN, bic: 'BDEMFRPP', accountHolder: SC.name },
        iban: IBAN,
        accepted: { iban: true, accountHolder: false },
        otherHolder: SC.name,
      },
      missing: ['rib_replace'],
      section: section(),
    })
    await mount()
    const holder = field('Titulaire du compte')
    expect(holder?.value).toBe(SC.name)
    expect(text(holder?.closest('.iv-field'))).toContain(
      `Ce compte est au nom de ${SC.name}, pas de ${ENTITY}. Les distributions sont versées sur un compte de l’entité : déposez son RIB.`,
    )
    expect(all('button').filter((b) => text(b) === 'Accepter')).toHaveLength(0)
    // Read, its tag kept; the count says read, not « à accepter » (23 c).
    expect(text(document.querySelector('#eo-holder-d'))).toBe('Lu sur votre document')
    expect(text(document.querySelector('#eo-rib .iv-file'))).toContain('3 informations lues')
    expect(text(document.querySelector('#eo-rib .iv-file'))).not.toContain('à accepter')
    expect(text(document.querySelector('.inv-eo-account .iv-t-footnote'))).toContain(
      'Une autre entité du groupe paiera les appels de fonds ?',
    )
    expect(bar()).toBe('1 pièce à remplacer : RIB de l’entité')
  })

  it('withdraws the RIB after its dialog, and keeps it on « Garder ce RIB » (v29 25 b)', async () => {
    read.funds = funds(RIB_READ)
    await mount()
    await click(button('Retirer rib-corbelie-participations.pdf'))
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(text(dialog)).toContain('Retirer ce RIB ?')
    expect(text(dialog)).toContain(
      'L’IBAN, le BIC et le titulaire lus sur ce document sont effacés avec lui.',
    )
    await click(button('Garder ce RIB'))
    expect(actions.withdrawPiece).not.toHaveBeenCalled()
    await click(button('Retirer rib-corbelie-participations.pdf'))
    await click(button('Retirer', document.querySelector('[role="alertdialog"]') ?? document))
    await vi.waitFor(() => expect(actions.withdrawPiece).toHaveBeenCalledWith(ID, 'rib'))
    expect(text(document.querySelector('.iv-toast'))).toContain('RIB retiré.')
    // The drop zone back, the focus on « Choisir un fichier » (25 c).
    read.funds = funds({
      ...RIB_READ,
      rib: { itemId: 'i-rib', status: 'requested', document: null },
      account: NO_ACCOUNT,
    })
    // The server's refresh: the same root rendered again with the page's new read.
    const next = await element()
    await act(async () => root?.render(next))
    await vi.waitFor(() =>
      expect(document.activeElement?.closest('#eo-rib .iv-drop__actions')).toBeTruthy(),
    )
  })

  it('offers no « Remplacer » nor « Retirer » on a piece 1vest accepted (25 a)', async () => {
    read.funds = funds({
      ...filled(),
      evidence: {
        itemId: 'i-evidence',
        status: 'accepted',
        document: doc('pv-assemblee-dividendes-2026.pdf'),
      },
    })
    await mount()
    expect(button('Retirer pv-assemblee-dividendes-2026.pdf')).toBeUndefined()
    expect(button('Remplacer pv-assemblee-dividendes-2026.pdf')).toBeUndefined()
    expect(button('Retirer rib-corbelie-participations.pdf')).toBeTruthy()
  })
})

describe('INV-66, the entity that pays (v269, v29 24, v46 2)', () => {
  const answered = { origin: 'loan' as const, explanation: 'Prêt du 3 mars 2026.' }

  it('lists the entities whose links are validated, and saves the one chosen', async () => {
    read.funds = funds({
      answers: { ...answered, otherPayer: { entityId: null, reason: null } },
      payers: [SC, { ...AUBRELLE, validated: false }],
      payersState: 'listed',
      missing: ['evidence', 'rib', 'payer', 'payer_reason'],
    })
    await mount()
    const cards = all(
      'label',
      all('fieldset').find((f) => text(f.querySelector('legend')) === 'Quelle entité paiera ?'),
    )
    expect(cards.map(text)).toEqual([SC.name])
    expect(text(document.querySelector('#eo-payer .iv-mark'))).toBe(
      'Les entités du graphe de détention aux liens validés',
    )
    // The entity and its reason, in page order (v58 1 b).
    expect(bar()).toBe(
      'Encore 2 réponses et 2 pièces : entité qui paiera, motif du paiement, justificatif, RIB de l’entité',
    )
    await click(radio('Quelle entité paiera ?', SC.name))
    await vi.waitFor(() => expect(actions.saveFunds).toHaveBeenCalled())
    expect(saved()).toEqual({ ...answered, otherPayer: { entityId: SC.id, reason: null } })
  })

  it('says when no entity of the group can pay yet (24 a, 24 b), and unchecking ends it', async () => {
    read.funds = funds({
      answers: { ...answered, otherPayer: { entityId: null, reason: null } },
      payersState: 'not_validated',
      payers: [{ ...SC, validated: false }],
      missing: ['payer', 'payer_reason'],
    })
    await mount()
    expect(
      all('fieldset').some((f) => text(f.querySelector('legend')) === 'Quelle entité paiera ?'),
    ).toBe(false)
    expect(text(document.querySelector('#eo-payer'))).toContain(
      'Le graphe de détention n’est pas encore validé : les entités du groupe apparaissent ici une fois leurs liens validés. Ouvrir Détention et contrôle',
    )
    // « Ouvrir Détention et contrôle » leads to INV-63's page (v46 2).
    expect(all('#eo-payer a').map((a) => a.getAttribute('href'))).toEqual([
      `/engagement/${ID}/dossier/detention`,
    ])
    expect(bar()).toBe('Encore 2 réponses : entité qui paiera, motif du paiement')
    // A locked bar goes back to the file: no « plus tard », no mobile (v29 22 to 24, v46).
    expect(text(document.querySelector('.iv-journey__foot'))).toContain('Revenir au dossier')
    expect(text(document.querySelector('.iv-journey__foot'))).not.toContain('Continuer sur mobile')
    await click(document.querySelector('#eo-payer .iv-check input'))
    await vi.waitFor(() => expect(actions.saveFunds).toHaveBeenCalled())
    expect(saved()).toEqual({ ...answered, otherPayer: null })
  })

  it('says « à revoir » first when the entity left the graph, nothing chosen (2 a)', async () => {
    read.funds = funds({
      answers: { ...answered, otherPayer: { entityId: SC.id, reason: 'Actionnaire à 80 %.' } },
      payers: [AUBRELLE],
      payersState: 'listed',
      payerProblem: {
        kind: 'left',
        entityId: SC.id,
        name: SC.name,
        at: '2026-12-14T08:00:00.000Z',
      },
      missing: ['evidence', 'rib'],
    })
    const body = await page()
    const banner = body.querySelector('#eo-payer .iv-banner')
    expect(text(banner)).toContain(`${SC.name} n’est plus dans le graphe de détention`)
    expect(text(banner)).toContain(
      `Elle n’en fait plus partie depuis le 14/12/2026 : elle ne peut plus payer cet engagement. Choisissez une autre entité du groupe, ou décochez la case si ${ENTITY} paie elle-même.`,
    )
    expect(all('#eo-payer input[type="radio"]:checked', body)).toHaveLength(0)
    expect((field('Pourquoi ?') as unknown as HTMLTextAreaElement | null)?.value).toBe(
      'Actionnaire à 80 %.',
    )
    // What is to review, then on its own line what is still missing (v58 2 a).
    expect(lines()).toEqual([
      '1 réponse à revoir : entité qui paiera.',
      'Encore 2 pièces : justificatif, RIB de l’entité.',
    ])
  })

  it('keeps the waiting link’s card, disabled, when it is the only one (v46 2 b)', async () => {
    read.funds = funds({
      answers: { ...answered, otherPayer: { entityId: SC.id, reason: 'Actionnaire à 80 %.' } },
      payers: [{ ...SC, validated: false }],
      payersState: 'not_validated',
      payerProblem: {
        kind: 'unvalidated',
        entityId: SC.id,
        name: SC.name,
        at: '2026-12-14T08:00:00.000Z',
      },
      missing: [],
    })
    await page()
    expect(radio('Quelle entité paiera ?', SC.name)?.disabled).toBe(true)
  })

  it('names the reason when the entity is chosen and « Pourquoi ? » left empty (v58 1 a)', async () => {
    read.funds = funds({
      answers: { ...answered, otherPayer: { entityId: SC.id, reason: null } },
      payers: [SC],
      payersState: 'listed',
      missing: ['payer_reason'],
    })
    const body = await page()
    expect(text(field('Pourquoi ?')?.closest('.iv-field'))).toContain(
      'Le lien entre les deux entités et ce que l’autre entité paiera.',
    )
    expect(all('#eo-payer .iv-field--error', body)).toHaveLength(0)
    expect(bar()).toBe('Encore 1 réponse : motif du paiement')
  })

  it('says the reason still missing under the entity to review (v58 2 b)', async () => {
    read.funds = funds({
      answers: { ...answered, otherPayer: { entityId: SC.id, reason: null } },
      payers: [{ ...SC, validated: false }],
      payersState: 'listed',
      payerProblem: {
        kind: 'unvalidated',
        entityId: SC.id,
        name: SC.name,
        at: '2026-12-14T08:00:00.000Z',
      },
      missing: ['payer_reason'],
    })
    await page()
    expect(lines()).toEqual([
      '1 réponse à revoir : entité qui paiera.',
      'Encore 1 réponse : motif du paiement.',
    ])
  })

  it('keeps the entity whose link waits, its card disabled (2 b)', async () => {
    read.funds = funds({
      answers: { ...answered, otherPayer: { entityId: SC.id, reason: 'Actionnaire à 80 %.' } },
      payers: [{ ...SC, validated: false }, AUBRELLE],
      payersState: 'listed',
      payerProblem: {
        kind: 'unvalidated',
        entityId: SC.id,
        name: SC.name,
        at: '2026-12-14T08:00:00.000Z',
      },
      missing: [],
    })
    const body = await page()
    expect(text(body.querySelector('#eo-payer .iv-banner'))).toContain(
      `Le lien de ${SC.name} n’est plus validé`,
    )
    expect(text(body.querySelector('#eo-payer .iv-banner'))).toContain(
      'Validez ce lien, ou choisissez une autre entité du groupe. Ouvrir Détention et contrôle',
    )
    const sc = radio('Quelle entité paiera ?', SC.name)
    expect(sc?.disabled).toBe(true)
    expect(sc?.checked).toBe(false)
    expect(text(sc?.closest('label'))).toContain('Lien à valider de nouveau')
    expect(radio('Quelle entité paiera ?', AUBRELLE.name)?.disabled).toBe(false)
    expect(bar()).toBe('1 réponse à revoir : entité qui paiera')
  })
})

describe('INV-66 sent, and read (v29 points 2, 7)', () => {
  it('sends the section, then shows its box with « Modifier »', async () => {
    read.funds = funds(filled())
    await mount()
    expect(bar()).toBe('Section complète')
    await click(next())
    await vi.waitFor(() => expect(actions.sendFunds).toHaveBeenCalledWith(ID))
    expect(text(document.querySelector('.iv-toast'))).toContain('Section envoyée pour revue.')
    const box = document.querySelector('[aria-labelledby="eo-h-sent"]')
    expect(text(box)).toContain('Dividendes de filiales')
    expect(text(box)).toContain('FR76 3000 6000 0112 3456 7890 189 · Corbélie Participations SAS')
    expect(text(box)).toContain(`${ENTITY}, elle-même`)
    expect(button('Modifier', box ?? document)).toBeTruthy()
  })

  it('lets a reader read the answers, with no bar', async () => {
    read.file = file({ canFill: false })
    read.funds = funds({ ...filled(), can: { fill: false, edit: false, callback: false } })
    const body = await page()
    expect(body.querySelector('.iv-actionbar__count')).toBeNull()
    expect(body.querySelector('#eo-origin')).toBeNull()
    expect(text(body.querySelector('[aria-labelledby="eo-h-sent"]'))).toContain(
      'pv-assemblee-dividendes-2026.pdf',
    )
  })
})

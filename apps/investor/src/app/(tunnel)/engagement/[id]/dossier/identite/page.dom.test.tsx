// INV-62 « Identité de l'entité » as a page, read and used (D1 v269 `IdentiteEntite`, v248
// `IdentiteEntiteEtats`): the register's lines, read only; the answers saved as they are typed;
// the thresholds the accounts propose; the category proposed and the request to be treated as
// professional; the bar locked with what is still owed, then « Envoyer pour revue »; sent, the
// answers as a list and « Modifier »; « Signaler une erreur ». Each piece deposited on its line, the
// section read by a reader, the file gone whole to 1vest (D1 (suite) v29 points 1 to 3).

import { act, type ReactElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EntityFile, EntityFileItem, EntityFileSection } from '@/lib/entity-file'
import type { EntityIdentity } from '@/lib/entity-identity'
import type { Tunnel } from '@/lib/tunnel'

const read = vi.hoisted(() => ({
  tunnel: null as unknown,
  file: null as unknown,
  identity: null as unknown,
}))
const refresh = vi.fn()
const push = vi.fn()
vi.mock('@1vest/portal/server', () => ({
  locale: async () => 'fr',
  callCore: vi.fn(),
  caller: vi.fn(),
}))
// The space's head, as the portal's shell draws it around an entity's own file (D1 (suite) v61).
vi.mock('@1vest/portal/client', async (load) => ({
  ...(await load<object>()),
  PageHead: ({
    title,
    back,
    meta,
  }: {
    title: string
    back?: { href: string; label: string }
    meta?: ReactNode
  }) => (
    <header className="test-spacehead">
      {back && (
        <a className="iv-link iv-link--back" href={back.href}>
          {back.label}
        </a>
      )}
      <h1>{title}</h1>
      {meta}
    </header>
  ),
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
  saveAnswers: vi.fn(async (_id: string, _answers: unknown) => ({ ok: true }) as const),
  sendIdentity: vi.fn(async (_id: string) => ({ ok: true }) as const),
  reportError: vi.fn(async (_id: string, _report: unknown) => ({ ok: true }) as const),
  preparePiece: vi.fn(),
  filePiece: vi.fn(),
  changeFundType: vi.fn(
    async (
      _id: string,
      _type: string,
    ): Promise<{ ok: boolean; notes: string[]; stale?: boolean }> => ({
      ok: true,
      notes: [],
    }),
  ),
}))
vi.mock('./actions', () => actions)
// INV-71's update: « Enregistrer » saves the card's change (D1 (suite) v61 4 a).
const update = vi.hoisted(() => ({
  editEntityCard: vi.fn(
    async (_h: string, _card: string, _step: string) =>
      ({ ok: true }) as { ok: true } | { ok: false; gate: string },
  ),
}))
vi.mock('@/app/(espace)/entites/actions', () => update)
vi.mock('@/lib/tunnel', async (load) => {
  const real = await load<typeof import('@/lib/tunnel')>()
  return {
    ...real,
    readTunnel: async () => read.tunnel,
    readEntityFile: async () => read.file,
  }
})
vi.mock('@/lib/entity-identity-read', () => ({
  readEntityIdentity: async () => read.identity,
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
const { default: Page } = await import('./page')
const { IdentityView } = await import('./view')
const { updateOf } = await import('@/lib/dossier-frame')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = '6f1c0d2e-3a4b-4c5d-8e6f-7a8b9c0d1e2f'
const nb = /[  ]/g
const CAN = { provide: false, replace: false, assign: false, waive: false, write: false }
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
const item = (
  over: Partial<EntityFileItem> & Pick<EntityFileItem, 'id' | 'kind' | 'status'>,
): EntityFileItem => ({
  on: 'file',
  section: 'identity',
  addressee: PAUL,
  dueOn: null,
  dueWhen: null,
  providedAt: '2026-11-24T10:00:00Z',
  acceptedAt: null,
  source: 'upload',
  rejection: null,
  messages: 0,
  waiverAsked: null,
  waiverRefused: null,
  linksProposed: 0,
  partial: null,
  can: CAN,
  ...over,
})
const ITEMS = [
  item({ id: 'r-articles', kind: 'articles_of_association', status: 'in_review' }),
  item({ id: 'r-accounts', kind: 'annual_accounts', status: 'in_review' }),
  item({
    id: 'r-kbis',
    kind: 'registration_extract',
    status: 'accepted',
    source: 'register',
    addressee: null,
    providedAt: '2026-11-23T10:00:00Z',
  }),
]
const TOTALS = {
  total: 3,
  provided: 3,
  toProvide: 0,
  toProvideMine: 0,
  refused: 0,
  inReview: 2,
  waiverRequested: 0,
}
const section = (over: Partial<EntityFileSection> = {}): EntityFileSection => ({
  key: 'identity',
  totals: TOTALS,
  items: ITEMS,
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
  team: [PAUL],
  canFill: true,
  ...over,
})
/** D1 v269: the register's lines, every answer but the countries, one threshold reached. */
const identity = (over: Partial<EntityIdentity> = {}): EntityIdentity => ({
  subscriptionId: ID,
  fileId: 'f-1',
  status: 'draft',
  savedAt: '2026-12-13T14:30:00.000Z',
  registry: {
    legalName: 'Corbélie Participations SAS',
    legalForm: 'Société par actions simplifiée',
    registrationNumber: '900000017',
    registeredOn: '2014-05-14',
    address: { line1: '8 quai des Célestins', postalCode: '69002', city: 'Lyon', country: 'FR' },
    activityCode: '70.10Z',
    shareCapital: 120_000_000,
    officers: [
      { name: 'Hugues Montclar', role: 'president', civility: 'M.' },
      { name: 'Aurélie Montclar', role: 'chief_executive', civility: 'Mme' },
    ],
    consultedOn: '2026-11-23T10:00:00.000Z',
    reported: {},
  },
  answers: {
    purpose: 'Détenir et gérer les participations du groupe familial Montclar.',
    regulated: 'no',
    listed: 'no',
  },
  answeredBy: { name: 'Paul Estève', you: true },
  sizes: { balanceSheet: 'above', turnover: 'below', equity: 'below' },
  accounts: { year: 2025, balanceSheet: 'above', turnover: 'below', equity: 'below' },
  missing: ['businessCountries'],
  proposal: { category: 'retail', basis: 'none', reached: ['balanceSheet'] },
  requestPieces: [],
  section: section(),
  can: { fill: true, report: true },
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
    items: { choosing: false, entities: [], toReplace: 1, toProvide: 1 } as never,
  },
  contact: { name: 'Grégoire Aubertin-Lesueur', email: 'g@exemple.fr', phone: '01 00 00 00 17' },
})

let root: Root | undefined
beforeEach(() => {
  read.tunnel = tunnel()
  read.file = file()
  read.identity = identity()
  for (const f of Object.values(actions)) f.mockClear()
  update.editEntityCard.mockClear()
  push.mockClear()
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
const click = async (el: Element | undefined) => {
  expect(el).toBeTruthy()
  await act(async () => (el as HTMLElement).click())
}
const fieldset = (legend: string) =>
  all('fieldset').find((f) => text(f.querySelector('legend')) === legend)
const radio = (legend: string, label: string) =>
  all('label', fieldset(legend))
    .find((l) => text(l) === label)
    ?.querySelector('input')
const field = (label: string) => {
  const l = all('label').find((x) => text(x).startsWith(label))
  return document.getElementById(l?.getAttribute('for') ?? '') as HTMLInputElement | null
}
/** Types into a field as a person does (React's value setter, then `input`). */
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

describe('INV-62 as D1 v269 draws it', () => {
  it('opens from the file, the register’s lines read only, the answers as saved', async () => {
    const body = await page()
    expect(text(body.querySelector('h1'))).toBe('Identité de l’entité')
    const back = body.querySelector('.iv-journey__head > a.iv-link--back')
    expect(back?.getAttribute('href')).toBe(`/engagement/${ID}/dossier`)
    expect(text(back)).toBe('Dossier de l’entité')
    const registry = body.querySelector('[aria-labelledby="ei-h-registry"]')
    expect(kv(registry)).toEqual([
      'Dénomination: Corbélie Participations SAS',
      'Forme juridique: Société par actions simplifiée',
      'SIREN: 900 000 017 (fictif)',
      'Date d’immatriculation: 14/05/2014',
      'Siège: 8 quai des Célestins, 69002 Lyon',
      'Activité: 70.10Z, activités des sièges sociaux',
      'Capital: 1 200 000,00 €',
      'Dirigeants: Hugues Montclar, président. Aurélie Montclar, directrice générale',
    ])
    expect(text(registry?.querySelector('.iv-t-caption'))).toBe(
      'Registre national des entreprises, consulté le 23/11/2026. Ces informations ne se modifient pas ici : si l’une est inexacte, signalez-la.',
    )
    expect(registry?.querySelector('input, textarea')).toBeNull()
    expect(text(button('Signaler une erreur', body))).toBe('Signaler une erreur')
    expect(text(body.querySelector('.iv-save'))).toContain('15:30')
  })

  it('proposes the thresholds from the accounts and the category from the answers', async () => {
    await mount()
    expect(radio('Total de bilan', '20 M€ ou plus')?.checked).toBe(true)
    expect(radio('Chiffre d’affaires net', 'Moins de 40 M€')?.checked).toBe(true)
    expect(all('.iv-field__help .iv-mark').map(text)).toEqual([
      'Saisi par vous',
      'Proposé d’après les comptes annuels 2025',
      'Proposé d’après les comptes annuels 2025',
      'Proposé d’après les comptes annuels 2025',
    ])
    const cat = document.querySelector('[aria-labelledby="ei-h-cat"]')
    expect(kv(cat)).toEqual([
      'Catégorie proposée: Non professionnel Calculé à partir de vos réponses',
    ])
    expect(text(cat?.querySelector('.iv-t-footnote'))).toBe(
      'Un seul des trois seuils est atteint, le total de bilan, et l’entité n’est pas régulée. 1vest décide de la catégorie à la revue du dossier.',
    )
    expect(button('Demander à être traité en professionnel')).toBeTruthy()
    expect(all('.iv-req__title').map(text)).toEqual([
      'Statuts à jour',
      'Derniers comptes annuels',
      'Extrait d’immatriculation de moins de trois mois',
    ])
  })

  it('locks « Envoyer pour revue » with the answer still owed, and leads to it', async () => {
    await mount()
    expect(bar()).toBe('Encore 1 réponse : pays d’activité')
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    expect(next()?.classList.contains('is-locked')).toBe(true)
    expect(document.getElementById('ei-businessCountries')?.querySelector('input')).toBeTruthy()
  })

  it('saves an answer as it is typed, whole, and reads core again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    await type(field('Pays d’activité'), 'France')
    expect(actions.saveAnswers).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTime(800))
    expect(actions.saveAnswers).toHaveBeenCalledWith(ID, {
      purpose: 'Détenir et gérer les participations du groupe familial Montclar.',
      regulated: 'no',
      listed: 'no',
      businessCountries: 'France',
    })
    expect(refresh).toHaveBeenCalled()
  })

  it('asks the authority and the number under « Oui », saved at once with the choice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    expect(field('Autorité de contrôle')).toBeNull()
    await click(radio('Entité régulée ?', 'Oui') ?? undefined)
    await act(async () => vi.advanceTimersByTime(0))
    expect(actions.saveAnswers.mock.calls.at(-1)?.[1]).toMatchObject({ regulated: 'yes' })
    expect(field('Autorité de contrôle')).toBeTruthy()
    expect(field('Numéro d’agrément')).toBeTruthy()
  })

  it('says a LEI that is not one, and saves the rest without it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    const lei = field('LEI (facultatif)')
    await type(lei, '969500UP76J52A3OXM00')
    await act(async () => lei?.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(text(document.querySelector('.iv-field__error'))).toBe(
      'Ce LEI n’est pas valide : un caractère est sans doute mal recopié. Vérifiez-le sur un document de l’entité.',
    )
    expect(document.querySelector('.iv-field__error [role="alert"]')).toBeTruthy()
    await act(async () => vi.advanceTimersByTime(800))
    expect(actions.saveAnswers.mock.calls.at(-1)?.[1]).not.toHaveProperty('lei')
    // Too short, said by its length (v29 point 5).
    await type(lei, '969500UP76J52A3O')
    await act(async () => lei?.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(text(document.querySelector('.iv-field__error'))).toBe(
      'Un LEI compte 20 lettres et chiffres : celui-ci en compte 16.',
    )
    // A valid one (check digits 97-10) is saved, its spaces ignored.
    await type(lei, '9695 00UP 76J5 2A3O XM52')
    expect(document.querySelector('.iv-field__error')).toBeNull()
    await act(async () => vi.advanceTimersByTime(800))
    expect(actions.saveAnswers.mock.calls.at(-1)?.[1]).toMatchObject({
      lei: '969500UP76J52A3OXM52',
    })
  })

  it('opens the request to be treated as professional, and takes it back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await mount()
    await click(button('Demander à être traité en professionnel'))
    await act(async () => vi.advanceTimersByTime(0))
    expect(actions.saveAnswers.mock.calls.at(-1)?.[1]).toMatchObject({
      categoryRequest: { text: '', documentIds: [] },
    })
    expect(field('Votre demande')).toBeTruthy()
    expect(text(document.querySelector('.iv-note'))).toContain(
      'En professionnel, l’entité ne bénéficie plus',
    )
    await click(button('Retirer la demande'))
    await act(async () => vi.advanceTimersByTime(0))
    expect(actions.saveAnswers.mock.calls.at(-1)?.[1]).not.toHaveProperty('categoryRequest')
  })

  it('offers no request where the category proposed is already professional', async () => {
    read.identity = identity({
      proposal: { category: 'per_se_professional', basis: 'regulated', reached: [] },
    })
    await mount()
    expect(button('Demander à être traité en professionnel')).toBeUndefined()
    expect(text(document.querySelector('[aria-labelledby="ei-h-cat"] .iv-t-footnote'))).toBe(
      'L’entité est régulée : elle est professionnelle par nature. 1vest décide de la catégorie à la revue du dossier.',
    )
    // Two thresholds reached, named; three, said whole (v29 point 6).
    const cat = () => text(document.querySelector('[aria-labelledby="ei-h-cat"] .iv-t-footnote'))
    root?.unmount()
    document.body.innerHTML = ''
    read.identity = identity({
      proposal: {
        category: 'per_se_professional',
        basis: 'size',
        reached: ['balanceSheet', 'equity'],
      },
    })
    await mount()
    expect(cat()).toBe(
      'Deux des trois seuils sont atteints, le total de bilan et les capitaux propres : l’entité est professionnelle par nature. 1vest décide de la catégorie à la revue du dossier.',
    )
    root?.unmount()
    document.body.innerHTML = ''
    read.identity = identity({
      proposal: {
        category: 'per_se_professional',
        basis: 'size',
        reached: ['balanceSheet', 'turnover', 'equity'],
      },
    })
    await mount()
    expect(cat()).toMatch(/^Les trois seuils sont atteints : /)
  })
})

describe('INV-62’s send and its states (D1 v248)', () => {
  it('sends the section once complete, then reads core again', async () => {
    read.identity = identity({
      missing: [],
      section: section({ canSend: true, sendRefusal: null }),
    })
    await mount()
    expect(bar()).toBe('Section complète')
    expect(next()?.getAttribute('aria-disabled')).toBeNull()
    expect(text(next())).toBe('Envoyer pour revue')
    await click(next() ?? undefined)
    expect(actions.sendIdentity).toHaveBeenCalledWith(ID)
    expect(refresh).toHaveBeenCalled()
    // Confirmed in place (v29 point 7): a toast, the bar's date, and the way back to the file.
    expect(text(document.querySelector('.iv-toast'))).toContain('Section envoyée pour revue.')
    expect(bar()).toMatch(/^Envoyée pour revue le \d{2}\/\d{2}\/\d{4}$/)
    expect(text(next())).toBe('Revenir au dossier')
    await click(next() ?? undefined)
    expect(push).toHaveBeenCalledWith(`/engagement/${ID}/dossier`)
  })

  it('keeps the form when core refuses the send, and reads the reason again (v29 point 8)', async () => {
    read.identity = identity({
      missing: [],
      section: section({ canSend: true, sendRefusal: null }),
    })
    actions.sendIdentity.mockResolvedValueOnce({ ok: false, status: 409 } as never)
    await mount()
    await click(next() ?? undefined)
    expect(refresh).toHaveBeenCalled()
    expect(field('Pays d’activité')).toBeTruthy()
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('holds the send while the LEI typed is not one: « 1 réponse à corriger : LEI »', async () => {
    read.identity = identity({
      missing: [],
      section: section({ canSend: true, sendRefusal: null }),
    })
    await mount()
    const lei = field('LEI (facultatif)')
    await type(lei, '969500UP76J52A3OXM00')
    // Never while typing: once the field is left.
    expect(bar()).toBe('Section complète')
    await act(async () => lei?.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(bar()).toBe('1 réponse à corriger : LEI')
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    // Emptied, it no longer holds.
    await type(lei, '')
    expect(bar()).toBe('Section complète')
  })

  it('says why a section complete cannot go yet: a piece still to provide', async () => {
    read.identity = identity({
      missing: [],
      section: section({
        sendRefusal: 'items_missing',
        totals: { ...TOTALS, toProvide: 1, provided: 2 },
      }),
    })
    await mount()
    expect(bar()).toBe('Il reste 1 pièce à fournir')
    expect(next()?.getAttribute('aria-disabled')).toBe('true')
    // Locked for a reason, the foot leads back to the file alone ((suite) v20 state 5).
    const foot = document.querySelector('.iv-journey__foot')
    expect(all('button', foot ?? undefined).map(text)).toEqual([
      'Revenir au dossier',
      'Envoyer pour revue',
    ])
    await click(button('Revenir au dossier'))
    expect(push).toHaveBeenCalledWith(`/engagement/${ID}/dossier`)
  })

  it('says a waiver awaited in the bar', async () => {
    read.identity = identity({ missing: [], section: section({ sendRefusal: 'waiver_pending' }) })
    await mount()
    expect(bar()).toBe('Dispense demandée, en attente de 1vest')
  })

  it('prints the answers sent for review, and « Modifier » brings the form back', async () => {
    read.identity = identity({
      missing: [],
      answers: { ...identity().answers, businessCountries: 'France' },
      section: section({
        state: 'in_review',
        sentAt: '2026-11-24T10:00:00Z',
        sendRefusal: 'already_in_review',
      }),
    })
    await mount()
    const box = document.querySelector('[aria-labelledby="ei-h-sent"]')
    expect(text(box?.querySelector('.iv-badge'))).toBe('En cours de revue')
    expect(text(box?.querySelector('.iv-banner'))).toContain(
      'Section envoyée pour revue le 24/11/2026',
    )
    expect(kv(box)).toEqual([
      'Objet de l’entité: Détenir et gérer les participations du groupe familial Montclar.',
      'Pays d’activité: France',
      'Entité régulée: Non',
      'Cotée: Non',
      'LEI: Non renseigné',
      'Taille de l’entité: Total de bilan de 20 M€ ou plus, chiffre d’affaires de moins de 40 M€, capitaux propres de moins de 2 M€',
      'Catégorie d’investisseur: Non professionnel, proposée. 1vest décide.',
    ])
    expect(bar()).toBe('Rien de nouveau depuis l’envoi du 24/11/2026')
    expect(field('Pays d’activité')).toBeNull()
    await click(button('Modifier', box ?? undefined))
    expect(field('Pays d’activité')?.value).toBe('France')
  })

  it('sends the section again once a piece in review is replaced (v29 point 1)', async () => {
    const replaced = section({
      // As core reads it: the piece received again, its section open, sent before.
      items: [
        item({
          id: 'r-accounts',
          kind: 'annual_accounts',
          status: 'received',
          can: { ...CAN, replace: true },
        }),
      ],
      state: 'open',
      sentAt: '2026-11-24T10:00:00Z',
      canSend: true,
      sendRefusal: null,
    })
    read.file = file({ sections: [replaced] })
    read.identity = identity({
      missing: [],
      answers: { ...identity().answers, businessCountries: 'France' },
      section: replaced,
    })
    const host = await mount()
    expect(button('Envoyer pour revue')?.getAttribute('aria-disabled')).toBeNull()
    // The piece received again keeps « Remplacer » until 1vest accepts it.
    expect(text(host.querySelector('#piece-r-accounts .iv-badge'))).toBe('Reçu')
    expect(text(host.querySelector('#piece-r-accounts .iv-req__side button'))).toBe('Remplacer')
  })

  it('sends the team back to the file once past 1vest’s review, which D1 does not draw here', async () => {
    read.file = file({ status: 'approved' })
    await expect(element()).rejects.toThrow(`redirect /engagement/${ID}/dossier`)
    read.file = file({ status: 'approved', canFill: false })
    await expect(element()).rejects.toThrow(`redirect /engagement/${ID}/dossier`)
    // In preparation, the page’s answers out of the team’s reach: back to the file too.
    read.file = file()
    read.identity = identity({ can: { fill: false, report: false } })
    await expect(element()).rejects.toThrow(`redirect /engagement/${ID}/dossier`)
  })

  it('sends an order before phase 2 to its phase', async () => {
    read.tunnel = {
      ...tunnel(),
      current: 'vehicle',
      phases: tunnel().phases.map((p) =>
        p.key === 'entity_file' ? { ...p, state: 'locked' as const } : p,
      ),
    }
    await expect(element()).rejects.toThrow(`redirect /engagement/${ID}/entite`)
  })
})

describe('« Signaler une erreur » (D1 v248)', () => {
  it('asks which line and what is exact, then sends the report', async () => {
    await mount()
    await click(button('Signaler une erreur'))
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog?.querySelector('.iv-dialog__head, h2'))).toContain(
      'Signaler une erreur du registre',
    )
    expect(all('legend', dialog ?? undefined).map(text)).toContain('Quelle information ?')
    // The register's nine lines, as D1 and #1078 list them.
    expect(all('label', fieldset('Quelle information ?')).map(text)).toEqual([
      'Dénomination',
      'Forme juridique',
      'SIREN',
      'Date d’immatriculation',
      'Siège',
      'Activité',
      'Capital',
      'Dirigeants',
      'Autre',
    ])
    await click(button('Envoyer le signalement', dialog ?? undefined))
    expect(actions.reportError).not.toHaveBeenCalled()
    expect(all('.iv-field__error', dialog ?? undefined).map(text)).toEqual([
      'Choisissez l’information.',
      'Dites ce qui est exact.',
    ])
    await click(radio('Quelle information ?', 'Dirigeants') ?? undefined)
    await type(
      field('Ce qui est exact') as unknown as HTMLTextAreaElement,
      'Aurélie Montclar est directrice générale depuis le 02/09/2026.',
    )
    await click(button('Envoyer le signalement', dialog ?? undefined))
    expect(actions.reportError).toHaveBeenCalledWith(ID, {
      line: 'officers',
      text: 'Aurélie Montclar est directrice générale depuis le 02/09/2026.',
    })
    expect(refresh).toHaveBeenCalled()
  })

  it('marks a reported line with its day, its value kept', async () => {
    read.identity = identity({
      registry: {
        ...identity().registry,
        reported: {
          officers: '2026-11-23T10:00:00.000Z',
          siren: '2026-11-23T10:00:00.000Z',
        },
      },
    })
    const body = await page()
    expect(
      kv(body.querySelector('[aria-labelledby="ei-h-registry"]')).find((l) =>
        l.startsWith('Dirigeants'),
      ),
    ).toBe(
      'Dirigeants: Hugues Montclar, président. Aurélie Montclar, directrice générale Erreur signalée le 23/11/2026',
    )
    // A line the report gained with the frame's nine (#1078): marked the same way.
    const siren = kv(body.querySelector('[aria-labelledby="ei-h-registry"]')).find((l) =>
      l.startsWith('SIREN'),
    )
    expect(siren?.endsWith('Erreur signalée le 23/11/2026')).toBe(true)
  })

  it('says what 1vest did with a line reported, in place of « Erreur signalée » (#1078)', async () => {
    const at = '2026-11-23T10:00:00.000Z'
    read.identity = identity({
      registry: {
        ...identity().registry,
        reported: { share_capital: at, officers: at, registered_office: at, other: at },
        outcomes: {
          share_capital: { state: 'corrected', at: '2026-11-25T09:00:00.000Z', value: 250_000_000 },
          officers: { state: 'requested', at: '2026-11-24T09:00:00.000Z', requestId: 'q1' },
          registered_office: {
            state: 'retained',
            at: '2026-11-26T09:00:00.000Z',
            answer: 'Le Kbis du 02/11/2026 fait foi.',
          },
        },
      },
    })
    const body = await page()
    const lines = kv(body.querySelector('[aria-labelledby="ei-h-registry"]'))
    const line = (label: string) =>
      lines.find((l) => l.startsWith(label))?.replace(/[\u00a0\u202f]/g, ' ')
    expect(line('Capital')).toContain(
      'Corrigé par 1vest le 25/11/2026Valeur retenue : 2 500 000,00 €',
    )
    expect(line('Dirigeants')).toContain('Pièce demandée le 24/11/2026Voir la demande')
    expect(body.querySelector('a[href="/demandes/q1"]')?.textContent).toBe('Voir la demande')
    expect(line('Siège')).toContain(
      'Registre retenu par 1vest le 26/11/2026« Le Kbis du 02/11/2026 fait foi. »',
    )
    expect(body.textContent).toContain('Erreur signalée le 23/11/2026')
  })
})

describe('A reader of the section, and the file gone whole (D1 (suite) v29 points 2 and 3)', () => {
  const reader = () => {
    const paul = { ...PAUL, you: false }
    const theirs = section({
      items: ITEMS.map((i, n) => ({
        ...i,
        ...(i.addressee ? { addressee: paul } : {}),
        ...(n === 0 ? { messages: 1 } : {}),
      })),
    })
    read.file = file({ canFill: false, team: [paul], sections: [theirs] })
    read.identity = identity({ can: { fill: false, report: false }, section: theirs })
  }

  it('lets a reader read the section, named who prepares it, with nothing to change', async () => {
    reader()
    const host = await mount()
    const note = host.querySelector('.iv-note')
    expect(text(note)).toBe(
      'Vous pouvez lire cette section. Paul Estève, qui prépare le dossier, y répond et dépose les pièces.',
    )
    expect(note?.querySelector('[data-icon="visibility"], .iv-i')).toBeTruthy()
    // No « Signaler une erreur », no form, no « Modifier », no bar: « Envoyer pour revue » absent.
    expect(button('Signaler une erreur')).toBeUndefined()
    expect(field('Objet de l’entité')).toBeNull()
    expect(button('Modifier')).toBeUndefined()
    expect(text(host).includes('Envoyer pour revue')).toBe(false)
    expect(text(host).includes('Enregistré')).toBe(false)
    const box = host.querySelector('section[aria-labelledby="ei-h-sent"]')
    expect(text(box?.querySelector('.iv-box__title'))).toBe('Réponses de l’entité')
    expect(text(box?.querySelector('.iv-badge'))).toBe('En préparation')
    expect(kv(box).includes('Pays d’activité: Pas encore répondu')).toBe(true)
    const missing = all('dt', box ?? host).find((dt) => text(dt) === 'Pays d’activité')
    expect(missing?.nextElementSibling?.querySelector('.iv-muted')).toBeTruthy()
    // The pieces keep their badge and who provides them, without a button.
    const pieces = host.querySelector('#ei-h-pieces')?.closest('section')
    expect(all('button', pieces ?? host).length).toBe(0)
    expect(text(pieces).includes('Paul Estève')).toBe(true)
    // « · 1 message » on its line, as INV-61 counts it.
    expect(text(pieces?.querySelector('.iv-req__meta')).endsWith(' · 1 message')).toBe(true)
    // Nothing is his to act on: no « À vous » band; the register's caption ends after its date.
    expect(host.querySelector('.iv-whoacts')).toBeNull()
    expect(text(host).includes('signalez-la')).toBe(false)
    expect(text(host).includes('Registre national des entreprises, consulté le')).toBe(true)
  })

  it('says only « Vous pouvez lire cette section. » with no one preparing it yet', async () => {
    reader()
    read.file = file({ canFill: false, team: [] })
    const host = await mount()
    expect(text(host.querySelector('.iv-note'))).toBe('Vous pouvez lire cette section.')
  })

  it('says the file went whole to 1vest, the answers fixed, a reopened piece replaced', async () => {
    const refused = item({
      id: 'r-accounts',
      kind: 'annual_accounts',
      status: 'refused',
      rejection: { code: 'incomplete', message: 'Document incomplet. Les annexes manquent.' },
      can: { ...CAN, replace: true },
    })
    const sent = section({
      items: [ITEMS[0] as EntityFileItem, refused],
      state: 'in_review',
      sendRefusal: 'items_missing',
    })
    read.file = file({ status: 'submitted', submittedAt: '2026-11-26T10:00:00Z', sections: [sent] })
    read.identity = identity({
      status: 'submitted',
      missing: [],
      answers: { ...identity().answers, businessCountries: 'France' },
      can: { fill: false, report: false },
      section: sent,
    })
    const host = await mount()
    const box = host.querySelector('section[aria-labelledby="ei-h-sent"]')
    expect(text(box?.querySelector('.iv-box__title'))).toBe('Identité de l’entité')
    expect(text(box?.querySelector('.iv-badge'))).toBe('Envoyé à 1vest')
    expect(text(box?.querySelector('.iv-banner'))).toBe(
      'Dossier envoyé à 1vest le 26/11/20261vest revoit l’ensemble du dossier. Les réponses ne se modifient plus : si l’une est à revoir, 1vest vous écrit ici.',
    )
    expect(button('Modifier')).toBeUndefined()
    expect(button('Signaler une erreur')).toBeUndefined()
    expect(host.querySelector('.iv-note')).toBeNull()
    // The only gesture: « Remplacer » on the piece 1vest reopened.
    const line = host.querySelector('#piece-r-accounts')
    expect(text(button('Remplacer', line ?? undefined))).toBe('Remplacer')
    expect(all('button', host.querySelector('#piece-r-articles') ?? host).length).toBe(0)
    // The banner runs the box's width; no bar, nothing to send again.
    expect(box?.querySelector('.iv-banner.iv-wide')).toBeTruthy()
    expect(text(host).includes('Envoyer pour revue')).toBe(false)
    expect(text(host).includes('Rien de nouveau')).toBe(false)
  })

  it('sends the section again once the reopened piece is replaced, to the team only', async () => {
    const replaced = item({ id: 'r-accounts', kind: 'annual_accounts', status: 'received' })
    const sent = section({
      items: [ITEMS[0] as EntityFileItem, replaced],
      state: 'in_review',
      canSend: true,
      sendRefusal: null,
    })
    const whole = (canFill: boolean) => {
      read.file = file({ status: 'in_review', canFill, sections: [sent] })
      read.identity = identity({
        status: 'in_review',
        missing: [],
        answers: { ...identity().answers, businessCountries: 'France' },
        can: { fill: false, report: false },
        section: sent,
      })
    }
    whole(true)
    let host = await mount()
    expect(button('Envoyer pour revue')?.getAttribute('aria-disabled')).toBeNull()
    act(() => root?.unmount())
    // A reader: no bar, no band, though the section could go (`core` refuses his send).
    whole(false)
    read.tunnel = { ...tunnel() }
    host = await mount()
    expect(text(host).includes('Envoyer pour revue')).toBe(false)
    expect(host.querySelector('.iv-whoacts')).toBeNull()
  })
})

describe('A piece deposited on its line (D1 (suite) v29 point 1)', () => {
  const owed = () => {
    const pieces = section({
      items: [
        item({
          id: 'r-articles',
          kind: 'articles_of_association',
          status: 'requested',
          providedAt: null,
          dueOn: '2026-12-18',
          can: { ...CAN, provide: true },
        }),
        item({
          id: 'r-accounts',
          kind: 'annual_accounts',
          status: 'refused',
          rejection: {
            code: 'incomplete',
            message: 'Document incomplet. Les annexes manquent.',
          },
          can: { ...CAN, replace: true },
        }),
        ITEMS[2] as EntityFileItem,
      ],
    })
    read.file = file({ sections: [pieces] })
    read.identity = identity({ section: pieces })
  }

  it('opens the drop zone under the line with « Fournir », and closes it with a second click', async () => {
    owed()
    const host = await mount()
    const line = host.querySelector('#piece-r-articles') as HTMLElement
    expect(line.tagName).toBe('LI')
    const provide = button('Fournir', line)
    expect(provide?.className.includes('iv-button--primary')).toBe(true)
    expect(provide?.getAttribute('aria-expanded')).toBe('false')
    await click(provide)
    expect(provide?.getAttribute('aria-expanded')).toBe('true')
    const zone = document.getElementById(provide?.getAttribute('aria-controls') ?? '')
    expect(zone?.closest('.iv-req__below')).toBeTruthy()
    expect(text(zone?.querySelector('.iv-drop__title'))).toBe('Glissez ici les statuts à jour')
    expect(text(zone?.querySelector('.iv-drop__hint'))).toBe(
      'Signés et datés. PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
    )
    expect(button('Choisir un fichier', zone ?? undefined)).toBeTruthy()
    expect(button('Prendre la photo avec mon téléphone', zone ?? undefined)).toBeTruthy()
    await click(provide)
    expect(provide?.getAttribute('aria-expanded')).toBe('false')
    expect(line.querySelector('.iv-drop')).toBeNull()
  })

  it('offers « Remplacer » on a refused piece, under its reason; the accounts with no phone', async () => {
    owed()
    const host = await mount()
    const line = host.querySelector('#piece-r-accounts') as HTMLElement
    const replace = button('Remplacer', line)
    expect(replace?.className.includes('iv-button--secondary')).toBe(true)
    await click(replace)
    const zone = document.getElementById(replace?.getAttribute('aria-controls') ?? '')
    expect(text(zone?.querySelector('.iv-drop__title'))).toBe(
      'Glissez ici les comptes annuels complets',
    )
    expect(text(zone?.querySelector('.iv-drop__hint'))).toBe(
      'PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
    )
    expect(button('Prendre la photo avec mon téléphone', zone ?? undefined)).toBeUndefined()
    // The reason stays readable above the zone.
    const reason = line.querySelector('.iv-req__reason')
    expect(
      Boolean(
        reason && reason.compareDocumentPosition(zone as Node) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    // An accepted piece has no button.
    expect(all('button', host.querySelector('#piece-r-kbis') ?? host).length).toBe(0)
  })

  it('opens the piece a link leads to, its zone open and the focus on « Choisir un fichier »', async () => {
    owed()
    window.location.hash = '#piece-r-accounts'
    // The browser's own `hashchange` of that setting passes before the page opens.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
    try {
      const host = await mount()
      const line = host.querySelector('#piece-r-accounts') as HTMLElement
      expect(button('Remplacer', line)?.getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(button('Choisir un fichier', line))
      // « Voir la première » on this page: its piece opens the same way.
      const first = all('.iv-whoacts a', host).find((a) => text(a) === 'Voir la première')
      expect(first?.getAttribute('href')).toBe('#piece-r-accounts')
      await act(async () => {
        window.location.hash = '#piece-r-articles'
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
      const articles = host.querySelector('#piece-r-articles') as HTMLElement
      expect(button('Fournir', articles)?.getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(button('Choisir un fichier', articles))
    } finally {
      window.location.hash = ''
    }
  })
})

describe('1vest’s answer to the request to be treated as professional (D1 (suite) v47, #1133)', () => {
  const decided = (
    over: Partial<NonNullable<EntityIdentity['categoryDecision']>> = {},
    canFill = true,
  ) => {
    read.file = file({ status: 'info_requested', canFill })
    read.identity = identity({
      status: 'info_requested',
      answers: {
        ...identity().answers,
        categoryRequest: {
          text: 'Nous investissons depuis 2018.',
          documentIds: ['d1', 'd2'],
        },
      },
      requestPieces: [
        { id: 'd1', name: 'Relevé des engagements' },
        { id: 'd2', name: 'CV' },
      ],
      categoryDecision: {
        value: 'retail',
        request: 'refused',
        reason: 'Les justificatifs ne montrent pas dix opérations par trimestre.',
        at: '2026-12-14T10:00:00.000Z',
        sentBy: 'Paul Estève',
        sentAt: '2026-12-02T10:00:00.000Z',
        ...over,
      },
      can: { fill: canFill, report: canFill },
    })
  }
  const box = () => document.querySelector('[aria-labelledby="ei-h-cat"]')

  it('2a: refused with a reason, three rows, never a name, no button', async () => {
    decided()
    await mount()
    expect(kv(box())).toEqual([
      'Catégorie retenue: Non professionnel Décidé par 1vest le 14/12/2026',
      'Votre demande: Être traité en professionnel RefuséeEnvoyée par Paul Estève le 02/12/2026, avec 2 justificatifs : « Nous investissons depuis 2018. »',
      'Motif de 1vest: « Les justificatifs ne montrent pas dix opérations par trimestre. »',
    ])
    expect(text(box()?.querySelector('.iv-badge'))).toBe('Refusée')
    expect(text(box()?.querySelector('.iv-t-footnote'))).toBe(
      'L’entité reste non professionnelle : elle garde les protections des investisseurs non professionnels. Pour en reparler, écrivez à 1vest depuis Aide et contact.',
    )
    expect(box()?.querySelector('.iv-t-footnote a')?.getAttribute('href')).toBe(
      '/profil/aide?sujet=investor_file',
    )
    // The request does not come back: no field, no button in the box.
    expect(box()?.querySelector('button, textarea, input')).toBeNull()
    expect(text(document.body).includes('Demander à être traité en professionnel')).toBe(false)
  })

  it('2b: refused without a reason, no empty row, the footnote says so', async () => {
    decided({ reason: null })
    await mount()
    expect(kv(box()).some((r) => r.startsWith('Motif de 1vest'))).toBe(false)
    expect(text(box()?.querySelector('.iv-t-footnote'))).toBe(
      'L’entité reste non professionnelle : elle garde les protections des investisseurs non professionnels. 1vest n’a pas joint de motif : pour le connaître, écrivez à 1vest depuis Aide et contact.',
    )
  })

  it('2c: accepted, read the same by a reader of the file', async () => {
    decided({ value: 'elective_professional', request: 'accepted', reason: null }, false)
    await mount()
    expect(kv(box())[0]).toBe(
      'Catégorie retenue: Professionnel sur option Décidé par 1vest le 14/12/2026',
    )
    expect(text(box()?.querySelector('.iv-badge'))).toBe('Acceptée')
    expect(text(box()?.querySelector('.iv-t-footnote'))).toBe(
      'L’entité est traitée en professionnel pour ses souscriptions chez 1vest : elle ne bénéficie plus de certaines protections des investisseurs non professionnels. Pour revenir en non professionnel, écrivez à 1vest depuis Aide et contact.',
    )
    // A reader reads the answers as a list, then the box.
    expect(document.querySelector('[aria-labelledby="ei-h-sent"]')).toBeTruthy()
  })

  it('names the pieces in the singular, and none at all', async () => {
    decided()
    read.identity = {
      ...(read.identity as EntityIdentity),
      requestPieces: [{ id: 'd1', name: 'CV' }],
    }
    await mount()
    expect(kv(box())[1]).toContain('le 02/12/2026, avec 1 justificatif : « ')
    act(() => root?.unmount())
    read.identity = { ...(read.identity as EntityIdentity), requestPieces: [] }
    await mount()
    expect(kv(box())[1]).toContain('le 02/12/2026 : « Nous investissons depuis 2018. »')
  })
})

describe('INV-62 outside any order, from INV-71 « Entités » (#1176)', () => {
  type Change = { kind: 'field'; block: string; field: string; readOnNew: boolean }
  const frame = (to: 'dossier' | 'update', changes?: Change[]) => ({
    key: 'entity_h-aubrelle',
    dossier: '/entites/h-aubrelle/dossier',
    back:
      to === 'update'
        ? { href: updateOf('h-aubrelle'), to }
        : { href: '/entites/h-aubrelle/dossier', to },
    phases: null,
    at: 0,
    who: null,
    contact: null,
    name: 'Montclar Aubrelle SAS',
    approvedAt: null,
    line: 'SAS · SIREN (fictif) 900 000 033 · Lyon',
    nextReviewAt: null,
    // The update's cards, the identity's change open when `changes` are given (v61 4 a).
    update:
      to === 'update'
        ? {
            cards: [
              {
                key: 'identity',
                edit: changes ? { startedAt: '2026-12-15T14:00:00Z', byYou: true, changes } : null,
              },
            ],
          }
        : null,
    order: null,
  })
  const render = async (to: 'dossier' | 'update', changes?: Change[]) => {
    const el = (await IdentityView({ frame: frame(to, changes) as never })) as ReactElement
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => root?.render(el))
    return host
  }

  it('heads the space with the section, back to the file; a send lands on INV-61 (v61 3 a, 3 c)', async () => {
    read.identity = identity({
      missing: [],
      section: section({ canSend: true, sendRefusal: null }),
    })
    const host = await render('dossier')
    expect(host.querySelector('.iv-phases')).toBeNull()
    expect(host.querySelector('.iv-journey__head')).toBeNull()
    expect(host.querySelector('.inv-tunnel-risk')).toBeNull()
    const head = host.querySelector('.test-spacehead')
    expect(text(head?.querySelector('h1'))).toBe('Identité de l’entité')
    const back = head?.querySelector('a.iv-link--back')
    expect([back?.getAttribute('href'), text(back)]).toEqual([
      '/entites/h-aubrelle/dossier',
      'Dossier de Montclar Aubrelle SAS',
    ])
    expect(text(head)).toContain('Montclar Aubrelle SAS')
    const foot = host.querySelector('.iv-journey__foot')
    expect(all('button', foot ?? undefined).map(text)).toEqual([
      'Revenir au dossier',
      'Envoyer pour revue',
    ])
    await click(next() ?? undefined)
    expect(actions.sendIdentity).toHaveBeenCalledWith('entity_h-aubrelle')
    expect(push).toHaveBeenCalledWith('/entites/h-aubrelle/dossier?envoye=identity')
  })

  it('from the update, leads back to it alone and sends nothing (v61 4)', async () => {
    read.identity = identity({
      missing: [],
      section: section({ canSend: true, sendRefusal: null }),
    })
    const host = await render('update')
    const head = host.querySelector('.test-spacehead')
    const back = head?.querySelector('a.iv-link--back')
    expect([back?.getAttribute('href'), text(back)]).toEqual([
      updateOf('h-aubrelle'),
      'Mise à jour du dossier',
    ])
    expect(text(head)).toContain('Montclar Aubrelle SAS · mise à jour du dossier')
    const foot = host.querySelector('.iv-journey__foot')
    expect(all('button', foot ?? undefined).map(text)).toEqual(['Revenir à la mise à jour'])
    // Read only until « Modifier » opened the card's change: no form, no report, no piece
    // given, though the member may fill the file.
    expect(field('Objet de l’entité')).toBeNull()
    expect(button('Signaler une erreur', host)).toBeUndefined()
    expect(button('Modifier', host)).toBeUndefined()
    const pieces = host.querySelector('#ei-h-pieces')?.closest('section')
    expect(all('button', pieces ?? host).length).toBe(0)
    await click(button('Revenir à la mise à jour', host))
    expect(push).toHaveBeenCalledWith(updateOf('h-aubrelle'))
    expect(actions.sendIdentity).not.toHaveBeenCalled()
  })

  it('once « Modifier » opened the change, fills and saves it back to the update (v61 4 a)', async () => {
    read.identity = identity({ missing: [] })
    const host = await render('update', [
      { kind: 'field', block: 'identity', field: 'answers.purpose', readOnNew: false },
    ])
    expect(field('Objet de l’entité')).not.toBeNull()
    const foot = host.querySelector('.iv-journey__foot')
    expect(all('button', foot ?? undefined).map(text)).toEqual([
      'Revenir à la mise à jour',
      'Enregistrer',
    ])
    expect(bar()).toBe('1 changement : activité')
    expect(next()?.className).not.toContain('is-locked')
    await click(next() ?? undefined)
    expect(update.editEntityCard).toHaveBeenCalledWith('h-aubrelle', 'identity', 'save')
    expect(push).toHaveBeenCalledWith(`${updateOf('h-aubrelle')}?enregistre=identity`)
    expect(actions.sendIdentity).not.toHaveBeenCalled()
  })

  it('locks « Enregistrer » while nothing changed, then while an answer is missing (v61 4 b, 4 c)', async () => {
    read.identity = identity({ missing: [] })
    await render('update', [])
    expect(bar()).toBe('Aucun changement pour le moment')
    expect(next()?.className).toContain('is-locked')
    act(() => root?.unmount())
    read.identity = identity()
    await render('update', [
      { kind: 'field', block: 'identity', field: 'answers.purpose', readOnNew: false },
    ])
    // The change first, then what is still owed (D1 (suite) v67 6 b).
    expect(bar()).toBe('1 changement, encore 1 réponse : pays d’activité')
    expect(next()?.className).toContain('is-locked')
    await click(next() ?? undefined)
    expect(update.editEntityCard).not.toHaveBeenCalled()
  })

  it('stays on the section and says so when the save is refused', async () => {
    update.editEntityCard.mockResolvedValueOnce({ ok: false, gate: 'answers_missing' })
    read.identity = identity({ missing: [] })
    await render('update', [
      { kind: 'field', block: 'identity', field: 'answers.purpose', readOnNew: false },
    ])
    expect(document.querySelector('.iv-save')).not.toBeNull()
    await click(next() ?? undefined)
    // Said alone: no « Enregistré à … » beside the failure (v67 5 b).
    expect(document.querySelector('.iv-save')).toBeNull()
    expect(push).not.toHaveBeenCalled()
    // The kit's error toast, « Réessayer » saving again, « Enregistrer » still free (v67 5 b).
    const alert = document.querySelector('.iv-toast[role="alert"]')
    expect(text(alert?.querySelector('.iv-toast__msg') ?? null)).toBe(
      'L’enregistrement n’a pas abouti. Vos changements sont gardés : réessayez dans un instant.',
    )
    expect(next()?.className).not.toContain('is-locked')
    update.editEntityCard.mockResolvedValueOnce({ ok: true })
    await click(alert?.querySelector<HTMLElement>('.iv-toast__action') ?? undefined)
    expect(update.editEntityCard).toHaveBeenCalledTimes(2)
    expect(push).toHaveBeenCalledWith(`${updateOf('h-aubrelle')}?enregistre=identity`)
  })
})

describe('« Nature de l’entité » and its fund type (D1 (suite) v68 `IdentiteTypeFonds`, #1298)', () => {
  const fund = (
    over: Partial<NonNullable<NonNullable<EntityIdentity['nature']>['fund']>> = {},
    more: Partial<EntityIdentity> = {},
  ) => {
    read.identity = identity({
      ...more,
      nature: {
        kind: 'investment_fund',
        chosen: { at: '2026-11-24T10:00:00.000Z', by: { name: 'Paul Estève', you: true } },
        fund: { type: 'aif', decision: null, open: true, ...over },
      },
    })
  }
  const block = () => document.querySelector('[aria-labelledby="ei-h-nature"]')

  it('reads the nature, and changes the type in place with INV-60’s cards (1 a)', async () => {
    fund()
    const host = await mount()
    const box = host.querySelector('[aria-labelledby="ei-h-nature"]')
    expect(kv(box)).toEqual([
      'Nature de l’entité: Fonds d’investissementChoisie par vous au début du dossier, le 24/11/2026',
    ])
    expect(text(box)).toContain(
      'La nature décide des sections du dossier : elle ne se change pas ici. Si elle est inexacte, écrivez à votre contact 1vest.',
    )
    expect(
      all('input[type="radio"]', box ?? undefined).map((i) => (i as HTMLInputElement).value),
    ).toEqual(['aif', 'ucits', 'other'])
    expect(text(box?.querySelector('legend'))).toContain('Quel type de fonds')
    expect(text(box)).toContain('Déclaré par vous, à vérifier par 1vest à la revue du dossier')
    // The order before the answers: register, nature, then « Ce que le registre ne dit pas ».
    const heads = all('h2', host).map(text)
    expect(heads.indexOf('Nature de l’entité')).toBe(heads.indexOf('Repris du registre public') + 1)
  })

  it('says at once the order in progress no longer without minimum (1 b)', async () => {
    fund()
    actions.changeFundType.mockResolvedValueOnce({
      ok: true,
      notes: ['L’engagement en cours dans 1vest Founders Club 3, part E, n’est plus sans minimum.'],
    })
    await mount()
    const ucits = all('input', block() ?? undefined).find(
      (i) => (i as HTMLInputElement).value === 'ucits',
    )
    await click(ucits)
    expect(actions.changeFundType).toHaveBeenCalledWith(ID, 'ucits')
    expect(text(block())).toContain('1vest Founders Club 3, part E, n’est plus sans minimum')
  })

  it('reads the type once 1vest confirmed it, with no card (3 a)', async () => {
    fund({
      open: false,
      decision: { value: 'confirmed', at: '2026-12-12T10:00:00.000Z', reason: null },
    })
    await page()
    expect(kv(block())).toContain(
      'Type de fonds: Fonds d’investissement alternatif (FIA)Vérifié par 1vest le 12/12/2026',
    )
    expect(block()?.querySelector('input')).toBeNull()
    expect(text(block())).toContain('1vest l’a vérifié : il ne se change plus ici.')
  })

  it('keeps the declaration set aside, and says the minimum applies (3 c)', async () => {
    fund({
      open: false,
      decision: { value: 'not_retained', at: '2026-12-12T10:00:00.000Z', reason: null },
    })
    await page()
    expect(kv(block())).toContain(
      'Type de fonds: Fonds d’investissement alternatif (FIA)Déclaré par vous. Non retenu par 1vest le 12/12/2026',
    )
    const banner = block()?.querySelector('.iv-banner')
    expect(text(banner?.querySelector('b'))).toBe('Le type de fonds retenu : Autre fonds')
    expect(text(banner)).toContain(
      'Pour connaître la raison, écrivez à votre contact 1vest. Le minimum des parts s’applique désormais à cette entité.',
    )
  })

  it('gives 1vest’s reason when it set the type aside with one (3 b)', async () => {
    const reason =
      'Le règlement déposé ne désigne pas de gestionnaire agréé au titre de la directive AIFM.'
    fund({
      open: false,
      decision: { value: 'not_retained', at: '2026-12-12T10:00:00.000Z', reason },
    })
    await page()
    const banner = block()?.querySelector('.iv-banner')
    expect(text(banner?.querySelector('b'))).toBe('Le type de fonds retenu : Autre fonds')
    expect(text(banner)).toContain(
      `Raison donnée par 1vest : « ${reason} » Le minimum des parts s’applique désormais à cette entité.`,
    )
    expect(text(banner).includes('Pour connaître la raison')).toBe(false)
  })

  it('shows 1vest’s request above the cards it reopened (1 c)', async () => {
    fund({
      request:
        'Le règlement du fonds déposé décrit un OPCVM, pas un FIA. Vérifiez le type de fonds, ou déposez le bon règlement dans « Les pièces de cette section ».',
    })
    await page()
    const banner = block()?.querySelector('.iv-banner--warning')
    expect(text(banner?.querySelector('b'))).toBe('1vest demande une correction')
    expect(text(banner)).toContain('Le règlement du fonds déposé décrit un OPCVM, pas un FIA.')
    expect(block()?.querySelectorAll('input[type="radio"]').length).toBe(3)
  })

  it('says « Enregistré à … » once the type is saved, as for any answer', async () => {
    fund({}, { savedAt: null })
    const host = await mount()
    expect(host.querySelector('.iv-save')).toBeNull()
    const other = all('input', block() ?? undefined).find(
      (i) => (i as HTMLInputElement).value === 'other',
    )
    await click(other)
    expect(text(host.querySelector('.iv-save'))).toContain('Enregistré')
    expect(refresh).toHaveBeenCalled()
  })

  it('reads the page again when 1vest decided meanwhile, never a retry (409)', async () => {
    fund()
    actions.changeFundType.mockResolvedValueOnce({ ok: false, notes: [], stale: true })
    await mount()
    const ucits = all('input', block() ?? undefined).find(
      (i) => (i as HTMLInputElement).value === 'ucits',
    )
    await click(ucits)
    expect(refresh).toHaveBeenCalled()
    expect(block()?.querySelector('[role="alert"]')).toBeNull()
  })

  it('hides a type not decided yet from a reader, who reads the nature alone', async () => {
    fund({ open: false }, { can: { fill: false, report: false } })
    read.file = file({ canFill: false, team: [{ ...PAUL, you: false }] })
    await page()
    expect(kv(block())).toEqual([
      'Nature de l’entité: Fonds d’investissementChoisie par vous au début du dossier, le 24/11/2026',
    ])
    expect(block()?.querySelector('input')).toBeNull()
    expect(text(block()).includes('Type de fonds')).toBe(false)
  })

  it('names no chooser where `core` names none (a choice by 1vest’s staff)', async () => {
    read.identity = identity({
      nature: {
        kind: 'investment_fund',
        chosen: { at: '2026-11-24T10:00:00.000Z', by: null },
        fund: null,
      },
    })
    await page()
    expect(kv(block())).toEqual(['Nature de l’entité: Fonds d’investissement'])
  })

  it('shows the nature alone for an entity that is not a fund (2)', async () => {
    read.identity = identity({
      nature: { kind: 'holding', chosen: null, fund: null },
    })
    await page()
    expect(kv(block())).toEqual(['Nature de l’entité: Holding patrimoniale ou familiale'])
    expect(block()?.querySelector('input')).toBeNull()
  })
})

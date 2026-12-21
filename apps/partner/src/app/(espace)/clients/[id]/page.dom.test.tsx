// @vitest-environment happy-dom
// PAR-21 « Synthèse » (D2 v133): « dont … souscrits en direct » only when she shows some, and
// her consent in « Derniers événements » in her gender.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const positions = vi.hoisted(() => vi.fn())
// Her messages to the firm (D2 v214 state 6), by a test.
const clientMessages = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
// The firm's redemption requests of her (`core`'s list, then each one's read), by a test.
const redemptions = vi.hoisted(() => ({ lines: [] as { id: string; status: string }[] }))
const detail = vi.hoisted(() => vi.fn())
const companyReview = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
const companyReports = vi.hoisted(() => vi.fn(async (): Promise<unknown[]> => []))
const companyIdentity = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
vi.mock('@1vest/portal/redemptions/server', () => ({
  redemptionCalls: () => ({ list: async () => redemptions.lines, detail }),
}))
// « Retirer le brouillon » (D2 v166 8), the server action, by a test.
const withdraw = vi.hoisted(() => vi.fn(async (_id: string) => ({ ok: true })))
vi.mock('../../../(parcours)/clients/[id]/rachat/actions', () => ({
  withdrawRedemptionDraft: withdraw,
}))
// « Contact » (D2 v177 state 14): `core`'s read, and the dialog's save, by a test.
const holderContact = vi.hoisted(() => vi.fn())
const saveContact = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
const resendInvitation = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
vi.mock('./contact-actions', () => ({ resendInvitation }))
vi.mock('../../../../components/company-report/actions', () => ({
  answerReport: vi.fn(async () => null),
  transmitReport: vi.fn(async () => null),
  resendReport: vi.fn(async () => null),
}))
// A company's file read for the panel's rows (D2 v212 2): its origin of funds, by a test.
vi.mock('../../../../lib/company-core', async (real) => ({
  ...(await real<typeof import('../../../../lib/company-core')>()),
  companies: {
    identity: (id: string) => companyIdentity(id),
    funds: async () => null,
    people: async () => null,
  },
}))
vi.mock('../../../../components/entity-messages/actions', () => ({
  readEntityMessage: vi.fn(async () => true),
  keepEntityUnread: vi.fn(),
}))
vi.mock('../mises-a-jour/actions', () => ({
  saveContact,
  remindClient: vi.fn(),
  inviteClient: vi.fn(),
}))
// Her file's line of PAR-26 (`updates-due?holder=`), and « Relancer », by a test.
const updatesDue = vi.hoisted(() =>
  vi.fn(async (_query?: { holder?: string }): Promise<unknown> => null),
)
// Her household, read for the companies she signs for (D2 v193 `PAR-21-attendu` state 2).
const household = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
const her = vi.hoisted(() => ({ householdId: null as string | null }))
const remindFile = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
vi.mock('../foyers/actions', () => ({ remindFile }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/clients/h-albane',
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error('not found')
  },
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../../lib/client', async (real) => ({
  ...(await real<typeof import('../../../../lib/client')>()),
  clientRecord: async () => ({
    holder: {
      id: 'h-albane',
      type: 'person',
      personId: 'p-albane',
      householdId: her.householdId,
      person: { civility: 'Mme', firstNames: 'Albane', lastName: 'Ravier' },
      organisation: null,
      referent: { id: 'u-julien', name: 'Julien Abadie' },
    },
    file: null,
    subscriptions: [],
    direct: [],
  }),
}))
vi.mock('../../../../lib/core', () => ({
  partner: {
    // #1247 (D2 v212): no company file reported, unless a test says so.
    companyReview: (id: string) => companyReview(id),
    companyReports: () => companyReports(),
    file: async () => ({
      id: 'f-rp',
      status: 'draft',
      blocks: [
        {
          id: 'b-funds',
          kind: 'wealth_and_source_of_funds',
          status: 'complete',
          validUntil: null,
          data: { sourceOfFunds: ['asset_sale'], evidenceKind: 'sale_deed' },
          enteredBy: 'u-julien',
          enteredByName: 'Julien Abadie',
          createdAt: '2026-11-28T09:00:00.000Z',
        },
      ],
    }),
    positions,
    funds: async () => [],
    spotRequests: async () => [],
    holderTimeline: async () => [
      {
        id: 'l1',
        action: 'holder.direct_orders_shown',
        occurredAt: '2026-11-20T16:32:00.000Z',
        actorName: 'Albane Ravier',
        onBehalfOfHolderId: null,
        onBehalfOfName: null,
        subject: { type: 'holder', id: 'h-albane' },
        before: null,
        after: null,
        reason: null,
      },
    ],
    requests: async () => [],
    holderContact,
    clientMessages: (id: string) => clientMessages(id),
    updatesDue,
    household,
    // PAR-21 state 4 is the firm head's: an adviser's read is refused (#148).
    holderRemuneration: async () => null,
  },
}))
vi.mock('../../../../lib/session', () => ({
  session: async () => ({
    me: { user: { id: 'u-julien', displayName: 'Julien Abadie' } },
    locale: 'fr',
  }),
}))

const { default: ClientOverview } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  updatesDue.mockReset()
  updatesDue.mockResolvedValue(null)
  her.householdId = null
})

const totals = (directValue?: number) => ({
  invested: 7_000_000,
  entryFees: 0,
  paidIn: 7_000_000,
  distributed: 0,
  redeemed: 0,
  value: 7_400_000,
  gain: 400_000,
  multiple: 1.06,
  dpi: 0,
  rvpi: 1.06,
  yearlyReturnBp: 410,
  currency: 'EUR',
  positions: 2,
  funds: 2,
  ...(directValue === undefined ? {} : { directValue }),
})

const ALBANE = {
  person: {
    name: 'Albane Ravier',
    lastName: 'Ravier',
    civility: 'Mme',
    email: null,
    phone: '+33 6 00 00 00 58',
    holderId: null,
  },
  for: null,
  firm: 'Cabinet Abadie Patrimoine',
  pending: null,
  space: 'not_invited',
  invitedAt: null,
  resendAt: null,
  lastSignInAt: null,
  account: false,
  editable: true,
  invite: null,
}

async function render(
  directValue?: number,
  contact: unknown = ALBANE,
  query: Record<string, string> = {},
) {
  holderContact.mockResolvedValue(contact)
  positions.mockResolvedValue({
    holderId: 'h-albane',
    totals: totals(directValue),
    positions: [
      {
        id: 'p',
        fund: { id: 'f', name: 'Fonds', shortName: null },
        shareClass: { id: 'c', code: 'A' },
        nav: { date: '2026-09-30', value: '1' },
        operations: [],
      },
    ],
  })
  const node = await ClientOverview({
    params: Promise.resolve({ id: 'h-albane' }),
    searchParams: Promise.resolve(query),
  })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')
/** « Ce qui est attendu »'s rows, and its first row's title, small line and owner. */
const items = () => [
  ...(document.getElementById('attendu')?.closest('section')?.querySelectorAll('.iv-listitem') ??
    []),
]
const title = () => items()[0]?.querySelector('.iv-listitem__title')?.textContent
const meta = () =>
  (items()[0]?.querySelector('.iv-listitem__meta')?.textContent ?? '').replace(/\s+/g, ' ')
const owner = () =>
  (items()[0]?.querySelector('.iv-owner')?.textContent ?? '')
    .replace(/\s+/g, ' ')
    .replace('Action attendue de : ', '')
    .trim()
const press = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
/** Her file's line of PAR-26: her review, due on 20 December, reminded once. */
const albaneLine = () => ({
  holderId: 'h-albane',
  holderName: 'Albane Ravier',
  holderType: 'person',
  client: { personId: 'p-albane', name: 'Albane Ravier' },
  household: null,
  fileId: 'f-albane',
  status: 'update_due',
  escalationState: 'investor_reminded',
  civility: 'Mme',
  update: { since: '2026-11-02', answerBy: null, sentAt: null } as {
    since: string
    answerBy: null
    sentAt: string | null
  },
  sentToHolder: null,
  invitation: null as { sentAt: string } | null,
  notInvited: null,
  refused: null,
  what: 'review',
  dueOn: '2026-12-20' as string | null,
  bucket: 'within30Days',
  change: null,
  reminders: { count: 1, lastAt: '2026-11-20T09:00:00.000Z', dates: [] as string[] },
  remind: {
    to: { personId: 'p-albane', name: 'Albane Ravier' },
    reachable: true,
    nextAt: '2026-11-22T09:00:00.000Z',
    undeliveredAt: null,
    call: null,
  },
})

describe('PAR-21 « Synthèse », what she shows (D2 v133)', () => {
  it('says what of the value she subscribed alone, only when there is some', async () => {
    await render(2_080_000)
    expect(text().includes('dont 20 800 € souscrits en direct')).toBe(true)
    act(() => root?.unmount())
    await render(0)
    expect(text().includes('souscrits en direct')).toBe(false)
    act(() => root?.unmount())
    await render()
    expect(text().includes('souscrits en direct')).toBe(false)
  })

  it('names her consent in her gender', async () => {
    await render()
    expect(text().includes('Accord donné : souscriptions faites seule montrées au cabinet')).toBe(
      true,
    )
  })

  const request = (id: string, over: Record<string, unknown>) => ({
    id,
    reference: 'RACH-2026-00008',
    status: 'awaiting_confirmation',
    kind: 'amount',
    amount: 800_000,
    unitsScaled: null,
    currency: 'EUR',
    requestedAt: '2026-11-26T10:02:00.000Z',
    updatedAt: '2026-11-26T10:02:00.000Z',
    confirmedAt: null,
    holder: { id: 'h-albane', name: 'Albane Ravier' },
    preparedBy: { userId: 'u-julien', name: 'Julien Abadie', firmId: 'f', firmName: 'C' },
    fund: { id: 'f', name: '1vest Capital Europe 3', shortName: 'VCE 3' },
    shareClass: { id: 'c-vce3', code: 'A', isin: null, unitDecimals: 3 },
    estimate: { unitsScaled: 50_470, amount: 799_998 },
    dates: { lastDay: '2026-11-30', centralisation: '2026-12-31', cutOffAt: '' },
    capped: false,
    ...over,
  })
  const DETAILS: Record<string, unknown> = {
    'r-wait': request('r-wait', {}),
    // A draft is numbered when it is sent (D2 v182).
    'r-draft': request('r-draft', { reference: null, status: 'draft' }),
    'r-central': request('r-central', {
      reference: 'RACH-2026-00010',
      status: 'centralised',
      kind: 'units',
      amount: null,
      unitsScaled: 50_000,
      confirmedAt: '2026-11-27T17:42:00.000Z',
      estimate: { unitsScaled: 50_000, amount: 792_550 },
      capped: true,
    }),
  }
  async function renderRequests() {
    redemptions.lines = [
      { id: 'r-wait', status: 'awaiting_confirmation' },
      { id: 'r-done', status: 'executed' },
      { id: 'r-draft', status: 'draft' },
      { id: 'r-central', status: 'centralised' },
    ]
    detail.mockImplementation(async (id: string) => DETAILS[id])
    await render()
    redemptions.lines = []
  }
  /** The draft's box, which has no reference yet. */
  const draftBox = () =>
    [...document.querySelectorAll('section.iv-box, .iv-box')].find(
      (b) => b.querySelector('.iv-badge')?.textContent === 'Brouillon',
    )
  /** The box of a request, by its reference. */
  const box = (reference: string) =>
    [...document.querySelectorAll('section.iv-box')].find((b) => b.textContent?.includes(reference))

  it('shows a request by amount with its units to come, and asks her to confirm it (7 a)', async () => {
    await renderRequests()
    expect(detail.mock.calls.map(([id]) => id)).toEqual(['r-wait', 'r-draft', 'r-central'])
    const wait = (box('RACH-2026-00008')?.textContent ?? '').replace(/\s/g, ' ')
    expect(wait.includes('Montant demandé8 000,00 € · VCE 3, part A')).toBe(true)
    expect(
      wait.includes(
        'PartsConnues à l’exécution, à la valeur liquidative qui suit la centralisation',
      ),
    ).toBe(true)
    expect(wait.includes('50,47')).toBe(false)
    expect(text().includes('Confirmer la demande de rachat')).toBe(true)
    // Its line to confirm names the amount asked, not units still unknown.
    const all = text().replace(/\s/g, ' ')
    expect(all.includes('RACH-2026-00008 · VCE 3 · 8 000,00 € · par un code')).toBe(true)
    expect(all.includes('50,47 parts')).toBe(false)
  })

  it('says a centralised request no longer cancels, and that the cap may serve it in part (7 b)', async () => {
    await renderRequests()
    const central = (box('RACH-2026-00010')?.textContent ?? '').replace(/\s/g, ' ')
    expect(central.includes('Centralisée')).toBe(true)
    expect(central.includes('Parts50 · VCE 3, part A')).toBe(true)
    expect(central.includes('ConfirméePar Albane Ravier, le 27/11/2026 à 18:42')).toBe(true)
    expect(central.includes('CentraliséeLe 31/12/2026 à 17 h')).toBe(true)
    expect(
      central.includes(
        'La demande ne peut plus être annulée. Le montant versé sera connu à la valeur liquidative qui suit la centralisation ; la cliente reçoit alors un avis. Le plafond de rachat du fonds est activé pour cette centralisation : la demande peut être servie en partie.',
      ),
    ).toBe(true)
  })

  it('keeps the firm’s draft on her record, to resume or withdraw (8)', async () => {
    await renderRequests()
    const draft = draftBox()
    const said = (draft?.textContent ?? '').replace(/\s/g, ' ')
    expect(draft?.querySelector('.iv-badge')?.textContent).toBe('Brouillon')
    expect(
      said.startsWith('Demande de rachatBrouillonRéférenceDonnée à l’envoi à la cliente'),
    ).toBe(true)
    expect(said.includes('PréparéePar Julien Abadie, le 26/11/2026 à 11:02')).toBe(true)
    expect(said.includes('Envoyée à la clientePas encore')).toBe(true)
    expect(said.includes('Pas encore envoyée : la cliente ne la voit pas.')).toBe(true)
    expect(said.includes('Parts')).toBe(false)
    expect(said.includes('Centralisation')).toBe(false)
    const resume = [...(draft?.querySelectorAll('a') ?? [])].find(
      (a) => a.textContent === 'Reprendre',
    )
    expect(resume?.getAttribute('href')).toBe('/clients/h-albane/rachat?part=c-vce3')
    // She is not asked to confirm a draft she never saw.
    expect(text().match(/Confirmer la demande de rachat/g)?.length).toBe(1)

    const ask = [...(draft?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Retirer le brouillon',
    )
    await act(async () => ask?.click())
    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog?.querySelector('h2')?.textContent).toBe(
      'Retirer ce brouillon de demande de rachat ?',
    )
    expect(
      dialog?.textContent?.includes(
        'Il n’a pas été envoyé à Albane Ravier. Il disparaît de sa fiche, et ses parts redeviennent disponibles pour une autre demande.',
      ),
    ).toBe(true)
    // « Annuler » as D2 v166 draws it: a secondary button.
    const keep = [...(dialog?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Annuler',
    )
    expect(keep?.classList.contains('iv-button--secondary')).toBe(true)
    const confirm = [...(dialog?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Retirer le brouillon',
    )
    await act(async () => confirm?.click())
    expect(withdraw.mock.calls.map(([id]) => id)).toEqual(['r-draft'])
    expect(draftBox()).toBe(undefined)
    expect(text().includes('Brouillon de rachat retiré.')).toBe(true)
  })

  it('keeps the draft and says so when it could not be withdrawn', async () => {
    withdraw.mockResolvedValueOnce({ ok: false })
    await renderRequests()
    const ask = [...(draftBox()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Retirer le brouillon',
    )
    await act(async () => ask?.click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Retirer le brouillon',
    )
    await act(async () => (confirm as HTMLButtonElement | undefined)?.click())
    expect(draftBox()?.querySelector('[role="alert"]')?.textContent).toBe(
      'Le brouillon n’a pas pu être retiré. Réessayez.',
    )
    expect(text().includes('Brouillon de rachat retiré.')).toBe(false)
  })

  it('says a refusal of core in its words, not « Réessayez » (#897 lot E)', async () => {
    withdraw.mockResolvedValueOnce({ ok: false, status: 409 } as never)
    await renderRequests()
    const ask = [...(draftBox()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Retirer le brouillon',
    )
    await act(async () => ask?.click())
    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].find(
      (b) => b.textContent === 'Retirer le brouillon',
    )
    await act(async () => (confirm as HTMLButtonElement | undefined)?.click())
    expect(draftBox()?.querySelector('[role="alert"]')?.textContent).toBe(
      'Cette action n’est pas possible dans la situation actuelle.',
    )
  })
})

describe('PAR-21 « Contact » (D2 v177 `PAR-26-suite` state 14)', () => {
  const box = () => document.querySelector('section[aria-labelledby="contact"]')
  // What the block reads at 1280: the phone as text, its `tel:` link shown at 390 px only (15 e).
  const boxText = () => {
    const copy = box()?.cloneNode(true) as Element | undefined
    for (const link of copy?.querySelectorAll('.par-contact__tel') ?? []) link.remove()
    return (copy?.textContent ?? '').replace(/\s/g, ' ')
  }
  const named = (label: string) =>
    [...(box()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label)

  it('lets the adviser add or correct a client’s e-mail and phone while she has no account', async () => {
    await render()
    expect(boxText()).toBe(
      'ContactModifierE-mailAucun · AjouterTéléphone+33 6 00 00 00 58Espace clientPas encore invitée',
    )
    expect(box()?.querySelector('.par-contact__phone')?.textContent).toBe('+33 6 00 00 00 58')
    expect(box()?.querySelector('a.par-contact__tel')?.getAttribute('href')).toBe(
      'tel:+33600000058',
    )
    // « Ajouter » on the E-mail row: state 13 as drawn, the e-mail alone.
    act(() => named('Ajouter')?.click())
    let dialog = document.querySelector('[role="dialog"]')
    expect(dialog?.textContent?.includes('Ajouter l’e-mail d’Albane Ravier')).toBe(true)
    expect(dialog?.querySelector('input[type="tel"]') === null).toBe(true)
    expect(
      [...(dialog?.querySelectorAll('button') ?? [])].some(
        (b) => b.textContent === 'Enregistrer l’e-mail',
      ),
    ).toBe(true)
    act(() => (dialog?.querySelector('button.iv-button--secondary') as HTMLElement)?.click())
    // « Modifier »: the state 13 dialog, with what the file holds.
    act(() => named('Modifier')?.click())
    dialog = document.querySelector('[role="dialog"]')
    expect(dialog?.textContent?.includes('Modifier les coordonnées d’Albane Ravier')).toBe(true)
    const phone = dialog?.querySelector('input[type="tel"]') as HTMLInputElement | null
    expect((phone?.value ?? '').replace(/\s/g, '')).toContain('600000058')
  })

  it('is read only once she signs in: she changes her details in her space (v178 15 b)', async () => {
    await render(undefined, {
      ...ALBANE,
      person: { ...ALBANE.person, email: 'a.ravier@exemple-demo.fr' },
      space: 'active',
      lastSignInAt: '2026-12-02T08:30:00.000Z',
      account: true,
      editable: false,
    })
    expect(named('Modifier') === undefined).toBe(true)
    expect(boxText()).toBe(
      'ContactE-maila.ravier@exemple-demo.frTéléphone+33 6 00 00 00 58Espace clientActif, dernière connexion le 02/12/2026La cliente modifie son e-mail et son téléphone dans son espace, avec un code envoyé à la nouvelle adresse.',
    )
    expect(box()?.querySelector('a[href="tel:+33600000058"]') === null).toBe(false)
  })

  it('offers no « Renvoyer l’invitation » once the person signs in for herself, though invited (15 a, 15 b)', async () => {
    await render(undefined, {
      ...ALBANE,
      space: 'invited',
      invitedAt: '2026-12-01T09:12:00.000Z',
      account: true,
      editable: false,
    })
    expect(named('Renvoyer l’invitation') === undefined).toBe(true)
    expect(boxText()).toContain('La cliente modifie son e-mail et son téléphone dans son espace')
  })

  it('reads without « Modifier » nor the lock line for an adviser who may not fill the file', async () => {
    await render(undefined, { ...ALBANE, editable: false })
    expect(named('Modifier') === undefined).toBe(true)
    expect(boxText()).toBe(
      'ContactE-mailAucunTéléphone+33 6 00 00 00 58Espace clientPas encore invitée',
    )
  })

  it('shows a company’s legal representative, named first, and sends the invitation again by the 48 hours (15 a, 15 c)', async () => {
    await render(undefined, {
      ...ALBANE,
      person: {
        name: 'Olivier Santerre',
        civility: 'M.',
        email: 'o.santerre@exemple-demo.fr',
        phone: null,
        holderId: 'h-olivier',
      },
      for: {
        company: 'Santerre Participations SAS',
        legalForm: 'SAS',
        role: 'legal_representative',
      },
      space: 'invited',
      invitedAt: '2026-12-06T09:12:00.000Z',
      resendAt: '2026-12-08T09:12:00.000Z',
    })
    expect(boxText()).toContain(
      'ContactReprésentant légal de la sociétéModifierNomOlivier Santerre, présidentE-mailo.santerre@exemple-demo.frTéléphoneAucun · AjouterEspace clientInvité le 06/12/2026, pas encore ouvert',
    )
    expect(box()?.querySelector('a[href="/clients/h-olivier"]')?.textContent).toBe(
      'Olivier Santerre',
    )
    const resend = named('Renvoyer l’invitation')
    expect(resend?.getAttribute('aria-disabled')).toBe('true')
    expect(boxText()).toContain('Possible à partir du 08/12/2026, 10:12')
    // Once the 48 hours have run: it goes.
    act(() => root?.unmount())
    await render(undefined, {
      ...ALBANE,
      space: 'invited',
      invitedAt: '2026-12-01T09:12:00.000Z',
    })
    await act(async () => named('Renvoyer l’invitation')?.click())
    expect(resendInvitation).toHaveBeenCalledWith('h-albane')
    expect(boxText()).toContain('Invitation renvoyée.')
  })

  it('says when a company has no validated representative, and who its file designates (15 d)', async () => {
    const none = { ...ALBANE, person: null, editable: false }
    await render(undefined, none)
    expect(boxText()).toBe(
      'ContactAucun représentant légal validé.Il est désigné dans le dossier de la société, à l’étape « Personnes », puis validé par 1vest. Jusque-là, la société ne peut être ni invitée ni relancée.Compléter le dossier de la société',
    )
    act(() => root?.unmount())
    await render(undefined, {
      ...none,
      pending: {
        name: 'Étienne Rouvière',
        civility: 'M.',
        designatedOn: '2026-11-26T10:00:00.000Z',
      },
    })
    expect(boxText()).toBe(
      'ContactÉtienne Rouvière, désigné le 26/11/2026, en vérification par 1vest',
    )
    act(() => root?.unmount())
    await render(undefined, {
      ...none,
      pending: {
        name: 'Claire Rouvière',
        civility: 'Mme',
        designatedOn: '2026-11-26T10:00:00.000Z',
      },
    })
    expect(boxText()).toBe(
      'ContactClaire Rouvière, désignée le 26/11/2026, en vérification par 1vest',
    )
  })
})

describe('PAR-21 « Contact », its dialogs (D2 v179 `PAR-26-suite` state 16)', () => {
  const box = () => document.querySelector('section[aria-labelledby="contact"]')
  const named = (label: string, scope: ParentNode | null = box()) =>
    [...(scope?.querySelectorAll('button') ?? [])].find((b) => b.textContent === label)
  const dialog = () => document.querySelector('[role="dialog"]')
  const type = (input: HTMLInputElement | null | undefined, value: string) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      set?.call(input, value)
      input?.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }
  const INVITED = {
    ...ALBANE,
    person: { ...ALBANE.person, email: 'a.ravier@exemple-demo.fr' },
    space: 'invited',
    invitedAt: '2026-12-06T09:12:00.000Z',
    resendAt: '2026-12-08T09:12:00.000Z',
    invite: 'open',
  }

  it('warns that a new address cancels the invitation sent, never empties a known one, and says it after (16 a, 16 b)', async () => {
    await render(undefined, INVITED)
    act(() => named('Modifier')?.click())
    expect(dialog()?.textContent).toContain('Modifier les coordonnées d’Albane Ravier')
    expect(dialog()?.textContent).toContain(
      'Corrigez son e-mail ou son téléphone. Elle confirmera l’e-mail en ouvrant son espace avec le code qu’elle y recevra.',
    )
    const email = dialog()?.querySelector('input[type="email"]') as HTMLInputElement | null
    expect(email?.value).toBe('a.ravier@exemple-demo.fr')
    // No banner while the address is the one invited.
    expect(dialog()?.querySelector('.iv-banner') === null).toBe(true)
    type(email, 'albane.ravier@exemple-demo.fr')
    expect(dialog()?.querySelector('.iv-banner')?.textContent).toContain(
      'L’invitation du 06/12/2026 sera annulée. Elle est partie à a.ravier@exemple-demo.fr ; son lien ne fonctionnera plus. Vous pourrez l’inviter à la nouvelle adresse.',
    )
    type(email, 'A.Ravier@exemple-demo.fr')
    expect(dialog()?.querySelector('.iv-banner') === null).toBe(true)
    // Emptied: refused, said how to change it.
    type(email, '')
    await act(async () => named('Enregistrer', dialog())?.click())
    expect(dialog()?.textContent).toContain(
      'Saisissez son e-mail. Pour le changer, remplacez l’adresse.',
    )
    expect(saveContact.mock.calls.length).toBe(0)
    type(email, 'albane.ravier@exemple-demo.fr')
    await act(async () => named('Enregistrer', dialog())?.click())
    expect(saveContact.mock.calls.at(-1)).toEqual([
      'h-albane',
      { email: 'albane.ravier@exemple-demo.fr', phone: '+33600000058' },
    ])
    const toast = document.querySelector('.iv-toast')
    expect(toast?.textContent).toContain(
      'Nouvel e-mail enregistré. Invitation du 06/12/2026 annulée.',
    )
    expect(named('Inviter', toast) === undefined).toBe(false)
  })

  it('offers no « Inviter » in the toast with no file to fill (16 b)', async () => {
    await render(undefined, { ...INVITED, invite: null })
    act(() => named('Modifier')?.click())
    type(
      dialog()?.querySelector('input[type="email"]') as HTMLInputElement | null,
      'albane.ravier@exemple-demo.fr',
    )
    await act(async () => named('Enregistrer', dialog())?.click())
    const toast = document.querySelector('.iv-toast')
    expect(toast?.textContent).toContain('Nouvel e-mail enregistré.')
    expect(named('Inviter', toast) === undefined).toBe(true)
  })

  it('says nothing when « Modifier » is saved as it opened', async () => {
    await render(undefined, INVITED)
    act(() => named('Modifier')?.click())
    await act(async () => named('Enregistrer', dialog())?.click())
    expect(document.querySelector('.iv-toast') === null).toBe(true)
  })

  it('never empties a known phone either (16 a)', async () => {
    await render(undefined, INVITED)
    act(() => named('Modifier')?.click())
    type(dialog()?.querySelector('input[type="tel"]') as HTMLInputElement | null, '')
    await act(async () => named('Enregistrer', dialog())?.click())
    expect(dialog()?.textContent).toContain(
      'Saisissez son téléphone. Pour le changer, remplacez le numéro.',
    )
    expect(saveContact.mock.calls.length).toBe(0)
  })

  it('says a phone corrected with no action, the invitation kept (16 a)', async () => {
    await render(undefined, INVITED)
    act(() => named('Modifier')?.click())
    const phone = dialog()?.querySelector('input[type="tel"]') as HTMLInputElement | null
    type(phone, '06 00 00 00 59')
    await act(async () => named('Enregistrer', dialog())?.click())
    const toast = document.querySelector('.iv-toast')
    expect(toast?.textContent).toContain('Coordonnées d’Albane Ravier enregistrées.')
    expect(named('Inviter', toast) === undefined).toBe(true)
  })

  it('draws « Modifier » without the e-mail’s help, the known phone not marked optional (16 a)', async () => {
    await render(undefined, INVITED)
    act(() => named('Modifier')?.click())
    expect(dialog()?.textContent?.includes('Saisi par le conseiller')).toBe(false)
    expect(
      [...(dialog()?.querySelectorAll('label, legend') ?? [])].some((l) =>
        l.textContent?.includes('facultatif'),
      ),
    ).toBe(false)
  })

  it('takes a toast with no action away after 6 seconds, keeps one with « Inviter » (16 b)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await render(undefined, INVITED)
      act(() => named('Modifier')?.click())
      type(
        dialog()?.querySelector('input[type="tel"]') as HTMLInputElement | null,
        '06 00 00 00 59',
      )
      await act(async () => named('Enregistrer', dialog())?.click())
      expect(document.querySelector('.iv-toast') === null).toBe(false)
      act(() => vi.advanceTimersByTime(6100))
      expect(document.querySelector('.iv-toast') === null).toBe(true)
      act(() => named('Modifier')?.click())
      type(
        dialog()?.querySelector('input[type="email"]') as HTMLInputElement | null,
        'albane.ravier@exemple-demo.fr',
      )
      await act(async () => named('Enregistrer', dialog())?.click())
      act(() => vi.advanceTimersByTime(6100))
      expect(document.querySelector('.iv-toast') === null).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('adds the phone alone from the Téléphone row (16 c)', async () => {
    await render(undefined, {
      ...ALBANE,
      person: { ...ALBANE.person, email: 'a.ravier@exemple-demo.fr', phone: null },
    })
    act(() => named('Ajouter')?.click())
    expect(dialog()?.textContent).toContain('Ajouter le téléphone d’Albane Ravier')
    expect(dialog()?.textContent).toContain(
      'Pour l’appeler depuis sa fiche et depuis la liste des mises à jour. Rien ne lui est envoyé à ce numéro.',
    )
    expect(dialog()?.querySelector('input[type="email"]') === null).toBe(true)
    // Saved empty: said of the client, not of the adviser's own number.
    await act(async () => named('Enregistrer le téléphone', dialog())?.click())
    expect(dialog()?.textContent).toContain('Saisissez son numéro de mobile.')
    type(dialog()?.querySelector('input[type="tel"]') as HTMLInputElement | null, '06 00 00 00 44')
    await act(async () => named('Enregistrer le téléphone', dialog())?.click())
    expect(saveContact.mock.calls.at(-1)).toEqual(['h-albane', { phone: '+33600000044' }])
    expect(document.querySelector('.iv-toast')?.textContent).toContain(
      'Téléphone d’Albane Ravier enregistré.',
    )
  })

  it('offers « Inviter » in the block whatever is due, its text by the file (16 b, 17 a, 17 b)', async () => {
    const reachable = {
      ...ALBANE,
      person: { ...ALBANE.person, email: 'a.ravier@exemple-demo.fr' },
    }
    // Each of 17 a's conditions false alone, the others true: none. No file to fill, an
    // invitation open, the details not the adviser's, no e-mail.
    for (const contact of [
      reachable,
      { ...INVITED },
      { ...reachable, invite: 'open', editable: false },
      { ...ALBANE, invite: 'open' },
    ]) {
      await render(undefined, contact)
      expect(named('Inviter Albane Ravier') === undefined).toBe(true)
      act(() => root?.unmount())
    }
    const proposed = async (invite: string) => {
      await render(undefined, { ...reachable, invite })
      const button = named('Inviter Albane Ravier')
      act(() => button?.click())
      const text = (dialog()?.querySelector('textarea') as HTMLTextAreaElement | null)?.value
      act(() => root?.unmount())
      return { button, text }
    }
    const open = await proposed('open')
    expect(open.button?.querySelector('.iv-i') === null).toBe(false)
    expect(open.text).toBe(
      'Bonjour Madame Ravier,\n\nJe vous invite à ouvrir votre espace sécurisé chez 1vest. Vous y retrouverez votre dossier investisseur, vos documents et le suivi de vos placements.\n\nJe reste à votre disposition.\n\nJulien Abadie, Cabinet Abadie Patrimoine',
    )
    expect((await proposed('update')).text).toContain(
      'Une information de votre dossier investisseur est à mettre à jour.',
    )
    expect((await proposed('fill')).text).toContain(
      'Comme convenu, je vous invite à remplir votre dossier investisseur',
    )
    expect((await proposed('confirm')).text).toContain(
      'pour vérifier et confirmer les informations de votre dossier investisseur, que nous avons remplies ensemble.',
    )
  })

  it('proposes the company’s text to its legal representative when nothing is due (17 c)', async () => {
    await render(undefined, {
      ...ALBANE,
      person: {
        ...ALBANE.person,
        name: 'Olivier Santerre',
        lastName: 'Santerre',
        civility: 'M.',
        email: 'o.santerre@exemple-demo.fr',
      },
      for: {
        company: 'Santerre Participations SAS',
        legalForm: 'SAS',
        role: 'legal_representative',
      },
      invite: 'open',
    })
    act(() => named('Inviter Olivier Santerre')?.click())
    expect(dialog()?.textContent).toContain(
      'Inviter Olivier Santerre pour Santerre Participations SAS',
    )
    expect((dialog()?.querySelector('textarea') as HTMLTextAreaElement | null)?.value).toBe(
      'Bonjour Monsieur Santerre,\n\nJe vous invite à ouvrir l’espace sécurisé de Santerre Participations SAS chez 1vest, en tant que représentant légal de la société. Vous y retrouverez son dossier investisseur, ses documents et le suivi de ses placements.\n\nJe reste à votre disposition.\n\nJulien Abadie, Cabinet Abadie Patrimoine',
    )
  })

  it('puts her file\u2019s update in « Ce qui est attendu », as PAR-26 serves it, her name unsaid', async () => {
    const line = albaneLine()
    // Another holder's line served first: never hers.
    const other = { ...line, holderId: 'h-other', what: 'contact', holderName: 'Autre client' }
    updatesDue.mockResolvedValue({ clients: [other, line] })
    await render()
    expect(updatesDue).toHaveBeenCalledWith({ holder: 'h-albane' })
    expect(items().length).toBe(1)
    // On her page, the title does not repeat her name (D2 v193 state 2).
    expect(title()).toBe('Revue du dossier')
    expect(items()[0]?.querySelector('.iv-i')?.getAttribute('style')?.includes('person')).toBe(true)
    expect(meta()).toBe('À revoir avant le 20/12/2026 · 1 relance, le 20/11/2026')
    expect(owner()).toBe('Votre client')
    const relancer = press('Relancer Albane Ravier')
    expect(relancer !== undefined).toBe(true)
    await act(async () => relancer?.click())
    // Asked from her page, which is read again: no household named.
    expect(remindFile).toHaveBeenCalledWith({ holderId: 'h-albane' })

    // An identity piece due, and no date known: what is due, and « Échéance dépassée ».
    act(() => root?.unmount())
    updatesDue.mockResolvedValue({
      clients: [
        { ...line, what: 'identity', dueOn: null, reminders: { ...line.reminders, count: 2 } },
      ],
    })
    await render()
    expect(title()).toBe('Mise à jour du dossier')
    expect(meta()).toBe(
      'Pièce d’identité · Échéance dépassée · 2 relances, la dernière le 20/11/2026',
    )
  })

  it('leaves the invitations to her Contact block, which takes their locks', async () => {
    const invited = { ...albaneLine(), invitation: { sentAt: '2026-11-20T09:00:00.000Z' } }
    const contact = {
      ...ALBANE,
      person: { ...ALBANE.person, email: 'albane@exemple-demo.fr' },
      space: 'invited',
      invitedAt: '2026-11-20T09:00:00.000Z',
    }
    updatesDue.mockResolvedValue({ clients: [invited] })
    // Her block sends it again: the line does not offer it twice; the adviser acts.
    await render(undefined, contact)
    expect(items()[0]?.querySelector('button')).toBe(null)
    expect(owner()).toBe('À vous d’agir')
    // Her block may not (she signs in elsewhere), or none is served: `core` would refuse it.
    for (const other of [{ ...contact, editable: false }, null]) {
      act(() => root?.unmount())
      await render(undefined, other)
      expect(items()[0]?.querySelector('button')).toBe(null)
    }
    // Never invited: « Inviter … » is her block's, not the line's.
    act(() => root?.unmount())
    updatesDue.mockResolvedValue({
      clients: [
        {
          ...albaneLine(),
          notInvited: {
            email: 'albane@exemple-demo.fr',
            lastName: 'Ravier',
            firm: null,
            enteredBy: null,
          },
        },
      ],
    })
    await render()
    expect(items()[0]?.querySelector('button')).toBe(null)
    expect(owner()).toBe('À vous d’agir')
  })

  it('keeps her page when `updates-due` fails, the line left out', async () => {
    updatesDue.mockRejectedValue(new Error('core 503'))
    await render()
    expect(items().length).toBe(0)
    expect(text().includes('Contact')).toBe(true)
  })

  it('lists the updates of the companies she signs for, by their name, and orders the lines', async () => {
    her.householdId = 'hh-ravier'
    household.mockResolvedValue({
      id: 'hh-ravier',
      name: 'Foyer Ravier',
      review: { year: 2026, rows: [] },
      members: [
        {
          personId: 'p-albane',
          holderId: 'h-albane',
          name: 'Albane Ravier',
          signs: [
            { holderId: 'h-albane', name: 'Albane Ravier', type: 'self' },
            { holderId: 'h-sp', name: 'Santerre Participations SAS', type: 'legal_representative' },
            { holderId: 'h-alcyon', name: 'Alcyon Invest', type: 'authorised_signatory' },
          ],
          owns: [],
        },
      ],
      subscribers: [
        { holderId: 'h-sp', name: 'Santerre Participations SAS' },
        { holderId: 'h-alcyon', name: 'Alcyon Invest' },
      ],
    })
    const sent = { since: '2026-11-02', answerBy: null, sentAt: '2026-11-25T10:00:00.000Z' }
    const company = (holderId: string, remindTo: string) => ({
      ...albaneLine(),
      holderId,
      holderType: 'legal_entity',
      dueOn: '2026-12-30',
      remind: { ...albaneLine().remind, to: { personId: remindTo, name: 'Albane Ravier' } },
    })
    updatesDue.mockImplementation(async (query?: { holder?: string }) => ({
      clients:
        query?.holder === 'h-sp'
          ? // Another holder's line first: never the company's.
            [{ ...company('h-other', 'p-albane'), what: 'identity' }, company('h-sp', 'p-albane')]
          : query?.holder === 'h-alcyon'
            ? // Someone else is reminded for Alcyon: not her line to act on.
              [company('h-alcyon', 'p-other')]
            : [{ ...albaneLine(), status: 'in_review', update: sent }],
    }))
    await render()
    expect(updatesDue).toHaveBeenCalledWith({ holder: 'h-sp' })
    const titles = items().map((i) => i.querySelector('.iv-listitem__title')?.textContent)
    // Hers is 1vest's: after the company's, which she owes.
    expect(titles.length).toBe(2)
    expect(titles.slice(0, 2)).toEqual([
      'Revue du dossier de Santerre Participations SAS',
      'Revue du dossier',
    ])
    expect(titles.includes("Revue du dossier d'Alcyon Invest")).toBe(false)
    // She is the one reminded: no name in « 1 relance, le … », the company's icon.
    expect(meta()).toBe('À revoir avant le 30/12/2026 · 1 relance, le 20/11/2026')
    expect(items()[0]?.querySelector('.iv-i')?.getAttribute('style')?.includes('entity')).toBe(true)
    // « Relancer » for the company, asked from her page: her page is read again.
    await act(async () => items()[0]?.querySelector('button')?.click())
    expect(remindFile).toHaveBeenLastCalledWith({ holderId: 'h-sp', clientId: 'h-albane' })
    // The company's invitation is its own page's, under its Contact block's locks.
    act(() => root?.unmount())
    const invitedCompany = {
      ...company('h-sp', 'p-albane'),
      invitation: { sentAt: '2026-11-20T09:00:00.000Z' },
    }
    updatesDue.mockImplementation(async (query?: { holder?: string }) => ({
      clients: query?.holder === 'h-sp' ? [invitedCompany] : [],
    }))
    await render(undefined, { ...ALBANE, space: 'active', editable: false })
    expect(title()).toBe('Revue du dossier de Santerre Participations SAS')
    expect(items()[0]?.querySelector('button')).toBe(null)
  })

  it('names a company\u2019s representative reminded with their role, from the Contact block', async () => {
    updatesDue.mockResolvedValue({
      clients: [
        {
          holderId: 'h-albane',
          holderName: 'Santerre Participations SAS',
          holderType: 'legal_entity',
          client: { personId: 'p-olivier', name: 'Olivier Santerre' },
          household: null,
          fileId: 'f-sp',
          status: 'update_due',
          escalationState: 'investor_reminded',
          civility: 'M.',
          update: { since: '2026-11-02', answerBy: null, sentAt: null },
          sentToHolder: null,
          invitation: null,
          notInvited: null,
          refused: null,
          what: 'review',
          dueOn: '2026-10-02',
          bucket: 'overdue',
          change: null,
          reminders: { count: 2, lastAt: '2026-11-18T08:30:00.000Z', dates: [] },
          remind: {
            to: { personId: 'p-olivier', name: 'Olivier Santerre' },
            reachable: true,
            nextAt: null,
            undeliveredAt: null,
            call: null,
          },
        },
      ],
    })
    await render(undefined, {
      ...ALBANE,
      person: { ...ALBANE.person, name: 'Olivier Santerre', civility: 'M.' },
      for: {
        company: 'Santerre Participations SAS',
        legalForm: 'SAS',
        role: 'legal_representative',
      },
    })
    expect(
      text().includes('2 relances à Olivier Santerre, son président, la dernière le 18/11/2026'),
    ).toBe(true)
  })
})

describe('D2 v214 state 6, a message not opened', () => {
  it('heads « Ce qui est attendu », « Lire » to the message, his to read', async () => {
    clientMessages.mockResolvedValueOnce({
      unread: 1,
      items: [
        {
          id: 'm-1',
          reference: 'DEM-2026-00021',
          createdAt: '2026-12-02T10:20:00.000Z',
          subject: 'subscription',
          message: 'Bonjour',
          attachment: null,
          author: { name: 'Albane Ravier', email: null, phone: null, member: false },
          for: null,
          subscription: {
            id: 's-1',
            fund: '1vest Capital Europe 3',
            fundShort: 'VCE 3',
            shareClass: 'A',
            createdAt: '2026-11-24T10:00:00.000Z',
            open: true,
          },
          unread: true,
          recipient: true,
        },
        {
          id: 'm-0',
          reference: 'DEM-2026-00011',
          createdAt: '2026-12-01T10:20:00.000Z',
          subject: 'other',
          message: 'Lu',
          attachment: null,
          author: { name: 'Albane Ravier', email: null, phone: null, member: false },
          for: null,
          subscription: null,
          unread: false,
          recipient: true,
        },
      ],
    })
    await render()
    expect(title()).toBe('Message d’Albane Ravier, non lu')
    expect(meta()).toBe('« Une souscription » · VCE 3, part A · le 02/12/2026 à 11:20')
    expect(items()[0]?.getAttribute('href')).toBe('/clients/h-albane/messages?message=m-1')
    expect(owner()).toBe('À vous de lire')
    expect(items()[0]?.querySelector('.iv-button')?.textContent).toBe('Lire')
    expect(items().filter((i) => i.textContent?.includes('Message d’')).length).toBe(1)
  })
})

describe('D2 v217, her company’s messages on her page (#1307)', () => {
  const LOU = {
    id: 'm-lou',
    reference: 'DEM-2026-00020',
    createdAt: '2026-12-15T13:10:00.000Z',
    subject: 'subscription',
    message: 'Bonjour',
    attachment: null,
    author: { name: 'Lou Ferrazane', email: null, phone: null, member: true, role: 'member' },
    subscription: null,
    unread: true,
    recipient: true,
  }
  function alone() {
    her.householdId = 'hh-ravier'
    household.mockResolvedValue({
      id: 'hh-ravier',
      name: 'Foyer Ravier',
      review: { year: 2026, rows: [] },
      members: [
        {
          personId: 'p-albane',
          holderId: 'h-albane',
          name: 'Albane Ravier',
          signs: [
            { holderId: 'h-rp', name: 'Ravier Participations SAS', type: 'legal_representative' },
          ],
          owns: [],
        },
      ],
      subscribers: [
        {
          holderId: 'h-albane',
          type: 'person',
          name: 'Albane Ravier',
          legalForm: null,
          registrationNumber: null,
          signatory: { personId: 'p-albane', name: 'Albane Ravier', civility: 'Mme', type: 'self' },
          owners: [],
          line: null,
        },
        {
          holderId: 'h-rp',
          type: 'legal_entity',
          name: 'Ravier Participations SAS',
          legalForm: 'SAS',
          registrationNumber: null,
          signatory: {
            personId: 'p-albane',
            name: 'Albane Ravier',
            civility: 'Mme',
            type: 'legal_representative',
          },
          owners: [],
          line: null,
        },
      ],
    })
    clientMessages.mockImplementation(async (id: string) =>
      id === 'h-rp'
        ? { items: [LOU], unread: 1, page: '/clients/h-albane' }
        : { items: [], unread: 0, entities: [] },
    )
  }
  afterEach(() => {
    clientMessages.mockReset()
    clientMessages.mockImplementation(async () => null)
    household.mockReset()
    household.mockImplementation(async () => null)
  })

  it('heads « Ce qui est attendu » and gives the company’s line its « Messages »', async () => {
    alone()
    await render()
    expect(title()).toBe('Message pour Ravier Participations SAS, non lu')
    expect(items()[0]?.getAttribute('href')).toBe('/clients/h-albane?societe=h-rp&message=m-lou')
    const rows = [...document.querySelectorAll('.par-souscr tbody tr')]
    expect(rows.map((r) => r.querySelector('td a')?.textContent)).toEqual([
      'Albane Ravier',
      'Ravier Participations SAS',
    ])
    expect(rows[1]?.querySelector('td[data-label="Messages"] a')?.getAttribute('href')).toBe(
      '/clients/h-albane?societe=h-rp',
    )
    // Not hers: her own cell stays empty without a message of hers.
    expect(rows[0]?.querySelector('td[data-label="Messages"]')?.textContent).toBe('')
  })

  it('opens the panel on her page, « signataire » without a gendered title', async () => {
    alone()
    await render(undefined, ALBANE, { societe: 'h-rp', message: 'm-lou' })
    const panel = document.querySelector('[role="dialog"]')
    expect(panel?.textContent?.includes('Messages de Ravier Participations SAS')).toBe(true)
    expect(
      panel?.textContent?.includes(
        'Souscripteur du foyer Ravier · signataire : Albane Ravier, au titre de la présidence',
      ),
    ).toBe(true)
  })

  it('shows no company line when its messages open on another page', async () => {
    alone()
    clientMessages.mockImplementation(async (id: string) =>
      id === 'h-rp'
        ? { items: [LOU], unread: 1, page: '/clients/foyers/hh-ravier' }
        : { items: [], unread: 0, entities: [] },
    )
    await render(undefined, ALBANE, { societe: 'h-rp' })
    expect(text().includes('Ravier Participations SAS, non lu')).toBe(false)
    expect(document.querySelector('.par-souscr')).toBe(null)
    expect(document.querySelector('[role="dialog"]')).toBe(null)
  })

  describe('D2 v212, a report on her company’s file (#1247)', () => {
    const section = (key: string, more: Record<string, unknown> = {}) => ({
      key,
      state: 'to_confirm',
      confirmedAt: null,
      report: null,
      corrected: null,
      answer: null,
      transmittedAt: null,
      onevest: null,
      changedAt: null,
      changedBy: null,
      pending: null,
      pendingAt: null,
      before: null,
      ...more,
    })
    const reported = {
      holderId: 'h-rp',
      fileId: 'f-rp',
      company: 'Ravier Participations SAS',
      signer: { name: 'Albane Ravier', office: 'president', clientId: 'h-albane' },
      householdId: null,
      status: 'draft',
      sentAt: '2026-11-28T09:00:00.000Z',
      resentAt: null,
      mine: true,
      sections: [
        section('identity', { state: 'confirmed', confirmedAt: '2026-12-15T17:31:00.000Z' }),
        section('ownership'),
        section('people'),
        section('tax'),
        section('funds_and_account', {
          state: 'reported',
          report: {
            field: 'origin',
            text: 'Les fonds viennent aussi de la trésorerie.',
            at: '2026-12-15T17:40:00.000Z',
            documentId: null,
          },
        }),
      ],
      canResend: false,
      reported: 1,
    }
    afterEach(() => {
      companyReview.mockReset()
      companyReview.mockImplementation(async () => null)
    })

    it('heads « Ce qui est attendu » with it, the client’s line below, the badge on its row', async () => {
      alone()
      companyReview.mockImplementation(async (id: string) => (id === 'h-rp' ? reported : null))
      await render()
      const [first, second] = items()
      expect(first?.querySelector('.iv-listitem__title')?.textContent).toBe(
        'Erreur signalée par Albane Ravier',
      )
      expect(first?.getAttribute('href')).toBe('/clients/h-albane?signalement=h-rp')
      expect(first?.querySelector('.iv-owner')?.textContent).toContain('À vous d’agir')
      expect(second?.querySelector('.iv-listitem__title')?.textContent).toBe(
        'Confirmer et signer le dossier de Ravier Participations SAS',
      )
      expect(second?.querySelector('.iv-owner')?.textContent).toContain('Votre client')
      const rows = [...document.querySelectorAll('.par-souscr tbody tr')]
      expect(rows[1]?.querySelector('.iv-badge')?.textContent).toBe('Erreur signalée')
    })

    it('opens « Aider … » with the reported block first, quoted, and « Renvoyer » off with why', async () => {
      alone()
      companyReview.mockImplementation(async (id: string) => (id === 'h-rp' ? reported : null))
      await render(undefined, ALBANE, { signalement: 'h-rp' })
      const panel = [...document.querySelectorAll('[role="dialog"]')].find((d) =>
        d.textContent?.includes('Aider Albane Ravier'),
      )
      expect(panel?.textContent).toContain(
        'Albane Ravier signale une erreur dans « Origine des fonds et compte ».',
      )
      const heads = [...(panel?.querySelectorAll('h3') ?? [])].map((h) => h.textContent)
      expect(heads[0]).toBe('Origine des fonds et compte')
      // The values as he was shown them, each with where it comes from.
      expect(panel?.querySelector('.par-cr__rows')?.textContent).toContain(
        'Origine des fondsCession d’actif',
      )
      expect(panel?.querySelector('.par-cr__rows')?.textContent).toContain(
        'Saisi par vous le 28/11/2026, d’après l’acte de vente',
      )
      expect(panel?.querySelector('blockquote')?.textContent).toBe(
        '« Les fonds viennent aussi de la trésorerie. »',
      )
      const correct = [...(panel?.querySelectorAll('a') ?? [])].find(
        (a) => a.textContent === 'Corriger',
      )
      expect(correct?.getAttribute('href')).toBe(
        `/clients/h-albane/societe/h-rp/origine?retour=${encodeURIComponent('/clients/h-albane?signalement=h-rp')}`,
      )
      expect(correct?.getAttribute('aria-label')).toBe('Corriger : Origine des fonds et compte')
      const resend = [...(panel?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent === 'Renvoyer à Albane Ravier',
      )
      expect(resend?.getAttribute('aria-disabled')).toBe('true')
      expect(panel?.textContent).toContain(
        'Corrigez ou répondez à chaque bloc signalé pour le renvoyer.',
      )
    })

    it('disables « Corriger » with its reason when the step has nowhere to open (v219 3)', async () => {
      alone()
      const orphan = { ...reported, signer: { ...reported.signer, clientId: null } }
      companyReview.mockImplementation(async (id: string) => (id === 'h-rp' ? orphan : null))
      await render(undefined, ALBANE, { signalement: 'h-rp' })
      const panel = [...document.querySelectorAll('[role="dialog"]')].find((d) =>
        d.textContent?.includes('Aider Albane Ravier'),
      )
      const correct = [...(panel?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent === 'Corriger',
      )
      expect(correct?.getAttribute('aria-disabled')).toBe('true')
      expect(correct?.getAttribute('aria-label')).toBe('Corriger : Origine des fonds et compte')
      const why = document.getElementById(correct?.getAttribute('aria-describedby') ?? '')
      expect(why?.textContent).toBe('Rattachez la société à un foyer pour corriger son dossier')
      // The other actions stay.
      expect(
        [...(panel?.querySelectorAll('button') ?? [])].some(
          (b) => b.textContent === 'Répondre sans corriger',
        ),
      ).toBe(true)
    })

    it('keeps « Corriger » disabled once a colleague corrected it from elsewhere (v219 3)', async () => {
      alone()
      const sections = reported.sections.map((x) =>
        x.key === 'funds_and_account'
          ? { ...x, pending: 'corrected', pendingAt: '2026-12-15T18:00:00.000Z' }
          : x,
      )
      const orphan = { ...reported, sections, signer: { ...reported.signer, clientId: null } }
      companyReview.mockImplementation(async (id: string) => (id === 'h-rp' ? orphan : null))
      await render(undefined, ALBANE, { signalement: 'h-rp' })
      const panel = [...document.querySelectorAll('[role="dialog"]')].find((d) =>
        d.textContent?.includes('Aider Albane Ravier'),
      )
      const buttons = [...(panel?.querySelectorAll('button') ?? [])]
      expect(buttons.some((b) => b.textContent === 'Répondre sans corriger')).toBe(false)
      const correct = buttons.find((b) => b.textContent === 'Corriger')
      expect(correct?.getAttribute('aria-disabled')).toBe('true')
    })

    it('marks a register value with the extract it was read on, no « Corriger » (5)', async () => {
      alone()
      companyIdentity.mockImplementation(async () => ({
        fileId: 'f-rp',
        status: 'draft',
        savedAt: null,
        registry: {
          legalName: 'Ravier Participations SAS',
          legalForm: null,
          registrationNumber: null,
          registeredOn: null,
          address: { city: 'Lyon', postalCode: '69002', country: 'FR' },
          officers: [],
          consultedOn: '2026-11-20',
        },
        can: { fill: true, report: false },
      }))
      const identity = section('identity', {
        state: 'reported',
        report: {
          field: 'seat',
          text: 'Le siège a changé.',
          at: '2026-12-15T17:40:00.000Z',
          documentId: null,
        },
      })
      companyReview.mockImplementation(async (id: string) =>
        id === 'h-rp'
          ? {
              ...reported,
              sections: [identity, ...reported.sections.slice(1)],
              extract: { on: '2026-11-28' },
            }
          : null,
      )
      await render(undefined, ALBANE, { signalement: 'h-rp' })
      const rows = document.querySelector('.par-cr__rows')?.textContent ?? ''
      expect(rows).toContain('Lu sur l’extrait du registre du 28/11/2026')
      companyIdentity.mockReset()
      companyIdentity.mockImplementation(async () => null)
    })

    it('keeps his answer until « Renvoyer », to change, « Corriger » asked first (v219 1)', async () => {
      alone()
      const answered = section('funds_and_account', {
        ...reported.sections[4],
        pending: 'answered',
        pendingAt: '2026-12-16T08:10:00.000Z',
        pendingBy: { userId: 'u-julien', name: 'Julien Abadie' },
        pendingText: 'L’acte de vente fait foi.',
      })
      companyReview.mockImplementation(async (id: string) =>
        id === 'h-rp'
          ? { ...reported, sections: [...reported.sections.slice(0, 4), answered], canResend: true }
          : null,
      )
      await render(undefined, ALBANE, { signalement: 'h-rp' })
      const panel = [...document.querySelectorAll('[role="dialog"]')].find((d) =>
        d.textContent?.includes('Aider Albane Ravier'),
      )
      expect(panel?.querySelector('.iv-badge--info')?.textContent).toBe('Réponse à renvoyer')
      expect(panel?.querySelector('.iv-banner')?.textContent).toContain(
        'Vous avez répondu sans corriger « Origine des fonds et compte ». Renvoyez le bloc à Albane Ravier',
      )
      const kept = panel?.querySelector('.par-cr__quote--kept')
      expect(kept?.textContent).toContain('partira avec « Renvoyer »')
      expect(kept?.querySelector('blockquote')?.textContent).toBe('« L’acte de vente fait foi. »')
      expect(panel?.textContent).toContain(
        'Valeurs inchangées. À confirmer de nouveau par Albane Ravier, avec votre réponse.',
      )
      const buttons = [...(panel?.querySelectorAll('button') ?? [])].map((b) => b.textContent)
      expect(buttons).toContain('Modifier la réponse')
      expect(buttons).not.toContain('Répondre sans corriger')
      // « Corriger » asks first: no link straight to the step.
      expect(
        [...(panel?.querySelectorAll('a') ?? [])].some((a) => a.textContent === 'Corriger'),
      ).toBe(false)
      const correct = [...(panel?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent === 'Corriger',
      ) as HTMLButtonElement
      expect(correct.getAttribute('aria-label')).toBe('Corriger : Origine des fonds et compte')
      await act(async () => correct.click())
      const ask = [...document.querySelectorAll('[role="dialog"]')].find((d) =>
        d.textContent?.includes('Corriger le bloc ?'),
      )
      expect(ask?.textContent).toContain(
        'Votre réponse sera retirée : Albane Ravier verra la correction à la place.',
      )
      const go = [...(ask?.querySelectorAll('a') ?? [])].find((a) => a.textContent === 'Corriger')
      expect(go?.getAttribute('href')).toBe(
        `/clients/h-albane/societe/h-rp/origine?retour=${encodeURIComponent('/clients/h-albane?signalement=h-rp')}`,
      )
      const edit = [...(panel?.querySelectorAll('button') ?? [])].find(
        (b) => b.textContent === 'Modifier la réponse',
      ) as HTMLButtonElement
      await act(async () => edit.click())
      const field = document.querySelector('textarea[name="text"]') as HTMLTextAreaElement
      expect(field.value).toBe('L’acte de vente fait foi.')
      expect(
        [...document.querySelectorAll('button')].some(
          (b) => b.textContent === 'Enregistrer la réponse',
        ),
      ).toBe(true)
    })

    it('says nothing when her company’s file holds no report of the reader’s', async () => {
      alone()
      companyReview.mockImplementation(async (id: string) =>
        id === 'h-rp' ? { ...reported, mine: false } : null,
      )
      await render()
      expect(text().includes('Erreur signalée par')).toBe(false)
    })
  })
})

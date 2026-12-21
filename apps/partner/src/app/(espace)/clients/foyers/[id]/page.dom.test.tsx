// @vitest-environment happy-dom
// PAR-21 « Fiche d'un foyer » (D2 v148 PAR-21-foyer) and « Enregistrer une revue annuelle » from
// it (PAR-62 · États, state 3): the clients present only.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdFile, UpdateDue } from '../../../../../lib/core'

const record = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
const companyReview = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
const companyReports = vi.hoisted(() => vi.fn(async (): Promise<unknown[]> => []))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
  usePathname: () => '/clients/foyers/h',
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
vi.mock('@1vest/portal/client', () => ({
  PageTitle: () => null,
  PageCrumb: () => null,
}))
vi.mock('@1vest/portal/server', () => ({
  core: {
    profiles: async () => ({
      status: 200,
      body: { items: [{ userId: 'u-nadia', civility: 'Mme' }] },
    }),
  },
}))
const remind = vi.hoisted(() => vi.fn())
const leave = vi.hoisted(() => vi.fn())
const nameMain = vi.hoisted(() => vi.fn())
const timeline = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown[]> => []))
vi.mock('../actions', () => ({
  recordHouseholdReview: record,
  prepareReviewDocument: vi.fn(),
  remindFile: remind,
  leaveHousehold: leave,
  nameMainContact: nameMain,
}))

// PAR-26's « Inviter … », sent from the line (D2 v193 `PAR-21-attendu`).
const inviteClient = vi.hoisted(() => vi.fn(async () => ({ ok: true })))
vi.mock('../../mises-a-jour/actions', () => ({
  inviteClient,
  remindClient: vi.fn(),
  saveContact: vi.fn(),
}))

const OLIVIER = '00000000-0000-4000-8000-000000000001'
const ANNE = '00000000-0000-4000-8000-000000000002'
const HOUSEHOLD = '00000000-0000-4000-8000-0000000000aa'
const line = (id: string, name: string, amount: number, status = 'approved') => ({
  id,
  type: 'person' as const,
  name,
  referent: null,
  file: {
    id: `f-${id}`,
    status,
    nextReviewAt: '2027-04-14',
    dueOn: status === 'restricted' ? '2026-10-02' : '2027-04-14',
    due: null,
    overdue: status === 'restricted',
  },
  awaiting: null,
  value: { amount, currency: 'EUR', navTo: '2026-11-13' },
  funds: [{ id: 'fd', name: 'Fonds', shortName: null }],
})
const FILE: HouseholdFile = {
  id: HOUSEHOLD,
  name: 'Foyer Santerre',
  referent: { id: 'u-nadia', name: 'Nadia Ferrand' },
  members: [
    {
      personId: OLIVIER,
      name: 'Olivier Santerre',
      firstNames: 'Olivier',
      lastName: 'Santerre',
      civility: 'M.',
      mainContact: true,
      holderId: 'h-olivier',
      signs: [{ holderId: 'h-sp', name: 'Santerre Participations', type: 'legal_representative' }],
      owns: [{ holderId: 'h-sp', name: 'Santerre Participations', percentBp: 6000 }],
    },
    {
      personId: ANNE,
      name: 'Anne Santerre',
      firstNames: 'Anne',
      lastName: 'Santerre',
      civility: 'Mme',
      mainContact: false,
      tie: 'spouse',
      holderId: null,
      signs: [{ holderId: 'h-alcyon', name: 'Alcyon Invest', type: 'legal_representative' }],
      owns: [{ holderId: 'h-sp', name: 'Santerre Participations', percentBp: 4000 }],
    },
  ],
  subscribers: [
    {
      holderId: 'h-olivier',
      type: 'person',
      name: 'Olivier Santerre',
      legalForm: null,
      registrationNumber: null,
      signatory: { personId: OLIVIER, name: 'Olivier Santerre', civility: 'M.', type: 'self' },
      owners: [],
      line: line('h-olivier', 'Olivier Santerre', 14_813_520),
    },
    {
      holderId: 'h-sp',
      type: 'legal_entity',
      name: 'Santerre Participations',
      legalForm: 'SAS',
      companyKind: 'family_holding',
      registrationNumber: '000 000 081 (fictif)',
      signatory: {
        personId: OLIVIER,
        name: 'Olivier Santerre',
        civility: 'M.',
        type: 'legal_representative',
      },
      owners: [
        { name: 'Olivier Santerre', percentBp: 6000 },
        { name: 'Anne Santerre', percentBp: 4000 },
      ],
      line: line('h-sp', 'Santerre Participations', 15_296_215, 'restricted'),
    },
    {
      holderId: 'h-alcyon',
      type: 'legal_entity',
      name: 'Alcyon Invest',
      legalForm: 'SAS',
      registrationNumber: null,
      signatory: {
        personId: ANNE,
        name: 'Anne Santerre',
        civility: 'Mme',
        type: 'legal_representative',
      },
      owners: [{ name: 'Anne Santerre', percentBp: 10000 }],
      line: line('h-alcyon', 'Alcyon Invest', 12_396_940),
    },
  ],
  review: {
    year: 2026,
    rows: [OLIVIER, ANNE].map((personId) => ({
      personId,
      outcome: 'done' as const,
      reviewedOn: '2026-06-23',
      channel: 'video' as const,
      report: true,
      reportId: 'doc-1',
      recordedBy: 'Nadia Ferrand',
    })),
  },
}
const household = vi.hoisted(() => vi.fn())
// The lines `core` serves to PAR-26, by a test: the page keeps each subscriber's own, whatever
// `holder` asked (as the audit's stand-in serves them).
const due = vi.hoisted(() => ({ lines: [] as UpdateDue[] }))
const updatesDue = vi.hoisted(() =>
  vi.fn(async (_query: { holder?: string }) => ({ clients: due.lines })),
)
// The messages `core` files with each holder (D2 v217): a company's name the page they open on.
const messages = vi.hoisted(() => vi.fn(async (_id: string): Promise<unknown> => null))
vi.mock('../../../../../lib/core', () => ({
  partner: {
    // #1247 (D2 v212): no company file reported, unless a test says so.
    companyReview: (id: string) => companyReview(id),
    companyReports: () => companyReports(),
    household,
    holderTimeline: timeline,
    updatesDue,
    spotRequests: async () => [],
    clientMessages: messages,
  },
}))
vi.mock('../../../../../components/entity-messages/actions', () => ({
  readEntityMessage: vi.fn(async () => true),
  keepEntityUnread: vi.fn(),
}))
vi.mock('../../../../../lib/session', () => ({
  session: async () => ({
    me: { user: { id: 'u-julien', displayName: 'Julien Marchal' } },
    locale: 'fr',
  }),
}))

const { default: HouseholdPage } = await import('./page')
const { default: HouseholdLayout } = await import('./layout')
const { ReviewBox } = await import('../../../../../components/household-box')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  record.mockReset()
  remind.mockReset()
  due.lines = []
  timeline.mockImplementation(async () => [])
  messages.mockReset()
  messages.mockImplementation(async () => null)
})

async function render(file: HouseholdFile = FILE, query: Record<string, string> = {}) {
  household.mockResolvedValue(file)
  const params = Promise.resolve({ id: HOUSEHOLD })
  const node = await HouseholdLayout({
    params,
    children: await HouseholdPage({ params, searchParams: Promise.resolve(query) }),
  })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = () => (document.body.textContent ?? '').replace(/\s/g, ' ')

const REMIND = {
  to: { personId: OLIVIER, name: 'Olivier Santerre' },
  reachable: true,
  nextAt: '2026-11-20T08:30:00.000Z',
  undeliveredAt: null,
  call: null,
}
/** Santerre Participations' line of PAR-26, its review overdue since 2 October 2026. */
const updateLine = (over: Partial<UpdateDue> = {}): UpdateDue => ({
  holderId: 'h-sp',
  holderName: 'Santerre Participations',
  holderType: 'legal_entity',
  client: { personId: OLIVIER, name: 'Olivier Santerre' },
  household: { id: HOUSEHOLD, name: 'Foyer Santerre' },
  fileId: 'f-h-sp',
  status: 'restricted',
  escalationState: 'investor_reminded',
  civility: 'M.',
  update: { since: '2026-10-02', answerBy: null, sentAt: null },
  sentToHolder: null,
  invitation: null,
  notInvited: null,
  refused: null,
  what: 'review',
  dueOn: '2026-10-02',
  bucket: 'overdue',
  change: null,
  reminders: {
    count: 3,
    lastAt: '2026-11-18T08:30:00.000Z',
    dates: ['2026-11-18T08:30:00.000Z', '2026-11-04T08:30:00.000Z', '2026-10-21T07:30:00.000Z'],
  },
  remind: REMIND,
  ...over,
})
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
/** The rows of « Ce qui est attendu », and the chip of its first. */
const expectedItems = () => [
  ...(document.getElementById('attendu')?.closest('section')?.querySelectorAll('.iv-listitem') ??
    []),
]
/** The first row's small line. */
const meta = () =>
  (expectedItems()[0]?.querySelector('.iv-listitem__meta')?.textContent ?? '').replace(/\s+/g, ' ')
const chip = () =>
  (expectedItems()[0]?.querySelector('.iv-owner')?.textContent ?? '')
    .replace(/\s+/g, ' ')
    .replace('Action attendue de : ', '')
    .trim()

describe('PAR-21 « Fiche d’un foyer » (D2 v148)', () => {
  it('names the household, its subscribers with their signatory and owners, and its persons', async () => {
    due.lines = [updateLine()]
    await render()
    due.lines = []
    const t = text()
    expect(
      t.includes(
        'Olivier et Anne Santerre · contact principal : Olivier Santerre · conseillère référente : Nadia Ferrand',
      ),
    ).toBe(true)
    expect(t.includes('Pour Santerre Participations seulement : revue du dossier dépassée')).toBe(
      true,
    )
    // The household's review, once for both clients (D2 v148 « Derniers événements »).
    expect(t.split('Revue annuelle faite, en visio').length - 1).toBe(1)
    expect(t.includes('Enregistrée par Nadia Ferrand · 23/06/2026')).toBe(true)
    expect(t.includes('Revue du dossier de Santerre Participations')).toBe(true)
    expect(t.includes('Lui-même')).toBe(true)
    expect(t.includes('Olivier Santerre, président')).toBe(true)
    expect(t.includes('Anne Santerre, présidente')).toBe(true)
    expect(t.includes('Olivier Santerre, 60 %')).toBe(true)
    expect(t.includes('Valeur totale du foyer chez 1vest, 3 souscripteurs')).toBe(true)
    expect(t.includes('425 066,75 €')).toBe(true)
    expect(
      t.includes(
        'Contact principal · souscrit en nom propre · président de Santerre Participations',
      ),
    ).toBe(true)
    expect(
      t.includes(
        "Épouse · présidente d'Alcyon Invest · bénéficiaire effective de Santerre Participations, sans y signer · pas de souscription en nom propre",
      ),
    ).toBe(true)
    expect(
      t.includes(
        'Le 23/06/2026, en visio, avec Nadia Ferrand. Elle vaut pour Olivier et Anne Santerre et leurs trois souscripteurs.',
      ),
    ).toBe(true)
    const report = document.querySelector('[data-doc-open="/telecharger/doc-1"]')
    expect(report?.textContent).toBe('Compte rendu')
  })

  it('holds « Nouvelle souscription » when no subscriber can take an order (#1009)', async () => {
    const open = () =>
      [...document.querySelectorAll('.par-client__actions a, .par-client__actions button')].find(
        (e) => e.textContent === 'Nouvelle souscription',
      )
    // Santerre restricted, every other subscriber refused by 1vest: nobody to subscribe for.
    await render({
      ...FILE,
      subscribers: FILE.subscribers.map((s) =>
        s.line?.file?.status === 'restricted' || !s.line
          ? s
          : {
              ...s,
              line: { ...s.line, file: s.line.file && { ...s.line.file, status: 'rejected' } },
            },
      ),
    })
    expect(open()?.tagName).toBe('BUTTON')
    expect(open()?.getAttribute('aria-disabled')).toBe('true')
    // Alcyon open: the household still subscribes.
    await render()
    expect(open()?.tagName).toBe('A')
  })

  it('records the review for the clients checked only', async () => {
    record.mockResolvedValue({ ok: true, recorded: 1 })
    await render({ ...FILE, review: { year: 2026, rows: [] } })
    expect(text().includes('À enregistrer')).toBe(true)
    act(() => button('Enregistrer une revue annuelle')?.click())
    const boxes = [
      ...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not([role="switch"])'),
    ]
    expect(boxes.length).toBe(2)
    expect(button('Enregistrer 2 revues')).toBeTruthy()
    act(() => boxes[1]?.click())
    const submit = button('Enregistrer la revue')
    expect(submit).toBeTruthy()
    await act(async () => submit?.click())
    expect(record).toHaveBeenCalledTimes(1)
    expect(record.mock.calls[0]?.[0]).toMatchObject({
      householdId: HOUSEHOLD,
      personIds: [OLIVIER],
      outcome: 'done',
      channel: 'video',
    })
    expect(refresh).toHaveBeenCalled()
  })

  it('records a review per client with « La même revue pour tout le foyer » off (D2 v151)', async () => {
    record.mockResolvedValue({ ok: true, recorded: 1 })
    await render({ ...FILE, review: { year: 2026, rows: [] } })
    act(() => button('Enregistrer une revue annuelle')?.click())
    const same = document.querySelector<HTMLInputElement>('input[role="switch"]')
    expect(same?.checked).toBe(true)
    act(() => same?.click())
    // A block per client checked, each saying what it covers.
    const blocks = [...document.querySelectorAll('.par-review__block')]
    expect(blocks.length).toBe(2)
    expect(blocks.map((b) => b.querySelector('legend')?.textContent)).toEqual([
      'Revue de Olivier Santerre',
      'Revue de Anne Santerre',
    ])
    expect(text().includes('Vaut pour : en nom propre et Santerre Participations')).toBe(true)
    // A company keeps its capital (D2 v151 « Vaut pour : Alcyon Invest SAS »).
    expect(text().includes('Vaut pour : Alcyon Invest')).toBe(true)
    // Anne's by phone.
    const phone = [
      ...(blocks[1]?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []),
    ].find((r) => r.textContent === 'Téléphone')
    act(() => phone?.click())
    // Switching back on asks first, since the blocks differ; keep them separate.
    act(() => same?.click())
    expect(text().includes('Une seule revue pour tout le foyer ?')).toBe(true)
    act(() => button('Garder une revue par client')?.click())
    expect(document.querySelectorAll('.par-review__block').length).toBe(2)
    // Unticking a client removes their block.
    const boxes = [
      ...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not([role="switch"])'),
    ]
    act(() => boxes[0]?.click())
    expect(document.querySelectorAll('.par-review__block').length).toBe(1)
    act(() => boxes[0]?.click())
    await act(async () => button('Enregistrer 2 revues')?.click())
    expect(record).toHaveBeenCalledTimes(2)
    expect(record.mock.calls.map((c) => [c[0].personIds, c[0].channel])).toEqual([
      [[OLIVIER], 'video'],
      [[ANNE], 'phone'],
    ])
  })

  it('refuses to record with nobody present, before calling core', async () => {
    await render({ ...FILE, review: { year: 2026, rows: [] } })
    act(() => button('Enregistrer une revue annuelle')?.click())
    for (const b of document.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]:not([role="switch"])',
    )) {
      act(() => b.click())
    }
    await act(async () => button('Enregistrer la revue')?.click())
    expect(record).not.toHaveBeenCalled()
    expect(text().includes('Cochez au moins un client présent.')).toBe(true)
  })
})

describe('PAR-21 « Revue annuelle » of a client alone on their file (D2 v150, states 1 and 2)', () => {
  it('reads their own row, and records for them alone, without the clients present', async () => {
    record.mockResolvedValue({ ok: true, recorded: 1 })
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    const file = {
      ...FILE,
      review: { year: 2026, rows: FILE.review.rows.filter((r) => r.personId === OLIVIER) },
    }
    act(() =>
      root?.render(<ReviewBox file={file} only={ANNE} paths={['/clients/h']} locale="fr" />),
    )
    expect(text().includes('À enregistrer')).toBe(true)
    expect(text().includes('Aucune revue enregistrée pour 2026.')).toBe(true)
    act(() => button('Enregistrer une revue annuelle')?.click())
    expect(text().includes("Revue annuelle d'Anne Santerre")).toBe(true)
    expect(text().includes('Elle vaut pour ses souscriptions en nom propre.')).toBe(true)
    expect(text().includes('Revue proposée, refusée par la cliente')).toBe(true)
    expect(document.querySelectorAll('input[type="checkbox"]').length).toBe(0)
    await act(async () => button('Enregistrer la revue')?.click())
    expect(record.mock.calls[0]?.[0]).toMatchObject({ personIds: [ANNE], paths: ['/clients/h'] })
  })

  it('reads each line from `core` as PAR-26 does, « Relancer » reminding its signatory', async () => {
    due.lines = [updateLine()]
    // The reminders `core` wrote, under the household's last events (D2 v148).
    const reminded = (id: string, at: string) => ({
      id,
      action: 'file.reminded',
      actorUserId: null,
      actorName: null,
      onBehalfOfHolderId: null,
      source: 'system',
      before: { status: 'update_due' },
      after: { status: 'update_due', toName: 'Olivier Santerre' },
      reason: null,
      occurredAt: at,
      subject: { type: 'investor_file', id: 'f-h-sp' },
    })
    timeline.mockImplementation(async (id: string) =>
      id === 'h-sp' ? [reminded('r3', '2026-11-18T08:30:00.000Z')] : [],
    )
    remind.mockResolvedValue({ ok: true })
    await render()
    expect(updatesDue).toHaveBeenCalledWith({ holder: 'h-sp' })
    const item = expectedItems()[0]
    expect(item?.textContent?.includes('Revue du dossier de Santerre Participations')).toBe(true)
    // A company's line, with its own icon.
    expect(item?.querySelector('.iv-i')?.getAttribute('style')?.includes('entity')).toBe(true)
    const t = text()
    expect(t.includes('Échéance dépassée depuis le 02/10/2026')).toBe(true)
    expect(
      t.includes('3 relances à Olivier Santerre, son président, la dernière le 18/11/2026'),
    ).toBe(true)
    expect(t.includes('Relance : revue du dossier de Santerre Participations')).toBe(true)
    expect(t.includes('Envoyée à Olivier Santerre')).toBe(true)
    // The spouse, and the company's kind (D2 v148).
    expect(t.includes('Épouse')).toBe(true)
    expect(t.includes('Holding patrimoniale · SIREN 000 000 081 (fictif)')).toBe(true)
    const relancer = button('Relancer Olivier Santerre')
    expect(relancer !== undefined).toBe(true)
    await act(async () => relancer?.click())
    expect(remind).toHaveBeenCalledWith({ holderId: 'h-sp', householdId: HOUSEHOLD })
    expect(refresh).toHaveBeenCalled()
    // The button and who acts, side by side (D2 v193 `PAR-21-attendu`).
    expect(chip()).toBe('Votre client')
    // A subscriber `core` serves no line for has none (Olivier, Alcyon).
    expect(expectedItems().length).toBe(1)
    // Another person reminded than the household's signer: no role is lent to them.
    due.lines = [
      updateLine({ remind: { ...REMIND, to: { personId: ANNE, name: 'Anne Santerre' } } }),
    ]
    await render()
    expect(text().includes('3 relances à Anne Santerre, la dernière le 18/11/2026')).toBe(true)
  })

  it('« Renvoyer l’invitation » to a client invited who never signed in: the adviser acts', async () => {
    due.lines = [updateLine({ invitation: { sentAt: '2026-11-20T09:00:00.000Z' } })]
    remind.mockResolvedValue({ ok: false })
    await render()
    expect(button('Relancer Olivier Santerre')).toBe(undefined)
    const resend = button('Renvoyer l’invitation à Olivier Santerre')
    expect(resend !== undefined).toBe(true)
    expect(chip()).toBe('À vous d’agir')
    expect(
      meta().includes(
        'Invitation jamais ouverte : envoyée le 20/11/2026 ; sans compte, il ne voit pas la demande',
      ),
    ).toBe(true)
    await act(async () => resend?.click())
    expect(remind).toHaveBeenCalledWith({ holderId: 'h-sp', householdId: HOUSEHOLD })
    // Its failure is the invitation's, not a reminder's.
    expect(text().includes('L’invitation n’a pas pu être renvoyée.')).toBe(true)
    expect(text().includes('La relance n')).toBe(false)
  })

  it('holds « Relancer » within 48 hours, « Possible à partir du … » beside it (PAR-26)', async () => {
    const next = new Date(Date.now() + 3_600_000).toISOString()
    due.lines = [updateLine({ remind: { ...REMIND, nextAt: next } })]
    await render()
    const held = button('Relancer Olivier Santerre')
    expect(held?.getAttribute('aria-disabled')).toBe('true')
    const note = document.getElementById(held?.getAttribute('aria-describedby') ?? '-')
    expect(note?.textContent?.startsWith('Possible à partir du ')).toBe(true)
    await act(async () => held?.click())
    expect(remind).not.toHaveBeenCalled()
    expect(chip()).toBe('Votre client')
    // Reminded meanwhile by someone else: the page is read again, and nothing says it failed.
    due.lines = [updateLine()]
    remind.mockResolvedValue({ ok: false, later: true })
    await render()
    await act(async () => button('Relancer Olivier Santerre')?.click())
    expect(refresh).toHaveBeenCalled()
    expect(document.querySelector('[role="alert"]')).toBe(null)
  })

  it('names the adviser when nobody can be reminded from here, with PAR-26’s button', async () => {
    // The last e-mail refused: « Appeler … », why, and the file's phone (D2 v193 1 b).
    due.lines = [
      updateLine({
        what: 'identity',
        remind: {
          ...REMIND,
          reachable: false,
          undeliveredAt: '2026-11-25T09:00:00.000Z',
          call: { phone: '04 00 00 00 12', email: 'o.santerre@exemple-demo.fr' },
        },
      }),
    ]
    await render()
    expect(chip()).toBe('À vous d’agir')
    expect(button('Appeler Olivier Santerre') !== undefined).toBe(true)
    expect(
      meta().endsWith(
        'Pièce d’identité · Échéance dépassée depuis le 02/10/2026 · La relance n’a pas pu partir : adresse refusée · 04 00 00 00 12',
      ),
    ).toBe(true)
    // Its invitation refused: it says so.
    due.lines = [
      updateLine({
        invitation: { sentAt: '2026-11-20T09:00:00.000Z' },
        remind: { ...REMIND, reachable: false, undeliveredAt: '2026-11-25T09:00:00.000Z' },
      }),
    ]
    await render()
    expect(meta().includes('L’invitation n’a pas pu partir : adresse refusée')).toBe(true)
    // Never invited, an e-mail in the file: « Inviter … » (D2 v175).
    const notInvited = {
      email: 'o.santerre@exemple-demo.fr',
      lastName: 'Santerre',
      firm: null,
      enteredBy: { me: true, name: null },
    }
    due.lines = [updateLine({ notInvited })]
    await render()
    expect(chip()).toBe('À vous d’agir')
    // Its dialog sends it, and says so over the box, as PAR-26's list does.
    await act(async () => button('Inviter Olivier Santerre')?.click())
    await act(async () => button('Envoyer l’invitation')?.click())
    expect(inviteClient).toHaveBeenCalled()
    expect(text().includes('Invitation envoyée à Olivier Santerre.')).toBe(true)
    // No « Saisi par vous » on PAR-21: the step and why.
    expect(
      meta().includes('Pas encore invité dans son espace : sans compte, il ne voit pas la demande'),
    ).toBe(true)
    // No e-mail, a phone: « Appeler … » by the phone, at the end of the small line.
    due.lines = [
      updateLine({
        notInvited: { ...notInvited, email: null },
        remind: { ...REMIND, call: { phone: '04 00 00 00 12', email: null } },
      }),
    ]
    await render()
    expect(chip()).toBe('À vous d’agir')
    const call = [...document.querySelectorAll('a')].find(
      (a) => a.textContent?.trim() === 'Appeler Olivier Santerre',
    )
    expect(call?.getAttribute('href')).toBe('tel:0400000012')
    expect(meta().endsWith('· 04 00 00 00 12')).toBe(true)
    // Neither e-mail nor phone: the adviser completes the file, no button.
    due.lines = [updateLine({ notInvited: { ...notInvited, email: null } })]
    await render()
    expect(chip()).toBe('À vous d’agir')
    expect(expectedItems()[0]?.querySelector('button, a[href^="tel:"]')).toBe(null)
    // A company with no signatory `core` can remind: the adviser completes its file.
    due.lines = [updateLine({ remind: null })]
    await render()
    expect(chip()).toBe('À vous d’agir')
    expect(expectedItems()[0]?.querySelector('button')).toBe(null)
  })

  it('says 1vest checks a file in its hands, the step at the end of the line', async () => {
    const sent = { since: '2026-10-02', answerBy: null, sentAt: '2026-11-25T10:00:00.000Z' }
    due.lines = [updateLine({ status: 'in_review', what: 'tax_residence', update: sent })]
    await render()
    expect(
      meta().endsWith(
        'Résidence fiscale · Échéance dépassée depuis le 02/10/2026 · Nouvelle certification signée le 25/11/2026, vérification par 1vest',
      ),
    ).toBe(true)
    expect(text().includes('3 relances')).toBe(false)
    expect(expectedItems()[0]?.querySelector('button')).toBe(null)
    expect(chip()).toBe('1vest')
    const icon = expectedItems()[0]?.querySelector('.iv-owner .iv-i')?.getAttribute('style')
    expect(icon?.includes('entity')).toBe(true)
    // Another update sent: sent, and checked.
    due.lines = [updateLine({ status: 'in_review', what: 'identity', update: sent })]
    await render()
    expect(meta().endsWith('· Envoyée le 25/11/2026, vérification par 1vest')).toBe(true)
    // A first file sent, or in review, not an update: 1vest's too.
    for (const status of ['submitted', 'in_review'] as const) {
      due.lines = [updateLine({ status, update: null })]
      await render()
      expect(chip()).toBe('1vest')
      expect(meta().endsWith('· Vérification par 1vest')).toBe(true)
      expect(button('Relancer Olivier Santerre')).toBe(undefined)
    }
  })

  it('« Rappeler … de signer » a new certification, and an update named as such', async () => {
    due.lines = [
      updateLine({
        what: 'tax_residence',
        dueOn: '2026-12-30',
        bucket: 'within30Days',
        reminders: undefined,
        change: {
          kind: 'country',
          residenceCountry: 'BE',
          declaredOn: '2026-12-01',
        } as UpdateDue['change'],
      }),
    ]
    await render()
    expect(button('Rappeler à Olivier Santerre de signer') !== undefined).toBe(true)
    expect(chip()).toBe('Votre client')
    expect(
      expectedItems()[0]?.textContent?.includes(
        'Mise à jour du dossier de Santerre Participations',
      ),
    ).toBe(true)
    expect(
      meta() ===
        'Résidence fiscale · Échéance le 30/12/2026 · Nouvelle certification à signer : changement déclaré par le client',
    ).toBe(true)
  })

  it('orders the lines: « À vous d’agir », « Votre client », « 1vest », then the nearest due', async () => {
    const sent = { since: '2026-10-02', answerBy: null, sentAt: '2026-11-25T10:00:00.000Z' }
    due.lines = [
      // 1vest's, the nearest due.
      updateLine({ status: 'in_review', update: sent, dueOn: '2026-09-01' }),
      // The client's, due later than Alcyon's.
      updateLine({ holderId: 'h-olivier', holderName: 'Olivier Santerre', dueOn: '2026-12-20' }),
      updateLine({ holderId: 'h-alcyon', holderName: 'Alcyon Invest', dueOn: '2026-11-20' }),
    ]
    await render()
    const owners = expectedItems().map((i) =>
      (i.querySelector('.iv-owner')?.textContent ?? '').replace('Action attendue de : ', ''),
    )
    const titles = expectedItems().map((i) => i.querySelector('.iv-listitem__title')?.textContent)
    expect(owners).toEqual(['Votre client', 'Votre client', '1vest'])
    expect(titles).toEqual([
      "Revue du dossier d'Alcyon Invest",
      "Revue du dossier d'Olivier Santerre",
      'Revue du dossier de Santerre Participations',
    ])
    // The adviser's line first, whatever its date.
    due.lines = [...due.lines.slice(0, 2), { ...due.lines[2], remind: null } as UpdateDue]
    await render()
    expect(
      expectedItems()[0]
        ?.querySelector('.iv-listitem__title')
        ?.textContent?.includes('Alcyon Invest'),
    ).toBe(true)
    expect(chip()).toBe('À vous d’agir')
  })

  it('« Aider à mettre à jour » asks « Quel dossier ? », the person in their own name in it', async () => {
    // D2 v197 PAR-avant-clic 2 b (#897): an approved file with nothing due greys its entry; with
    // no file to update, the button is not offered.
    await render()
    expect(button('Aider à mettre à jour')).toBe(undefined)
    const due = {
      ...FILE,
      subscribers: FILE.subscribers.map((s) =>
        s.holderId === 'h-olivier'
          ? { ...s, line: line('h-olivier', 'Olivier Santerre', 14_813_520, 'update_due') }
          : s,
      ),
    }
    await render(due)
    const help = button('Aider à mettre à jour')
    expect(help?.getAttribute('aria-haspopup')).toBe('menu')
    await act(async () => help?.click())
    const items = [...document.querySelectorAll('[role="menuitem"]')] as HTMLElement[]
    expect(items.map((a) => a.getAttribute('href'))).toEqual([
      '/clients/h-olivier/remplir/identite',
    ])
    expect(document.activeElement).toBe(items[0])
    // Escape closes it and gives the focus back to its button.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    })
    expect(document.querySelector('[role="menu"]')).toBe(null)
    expect(document.activeElement).toBe(button('Aider à mettre à jour'))
    const tabs = [...document.querySelectorAll('nav a')].map((a) => a.getAttribute('href'))
    expect(tabs).toEqual(
      ['', '/portefeuille', '/souscriptions', '/dossiers', '/documents', '/activite'].map(
        (x) => `/clients/foyers/${HOUSEHOLD}${x}`,
      ),
    )
    expect(
      [...document.querySelectorAll('a')].some(
        (a) => a.getAttribute('href') === `/clients/nouveau?foyer=${HOUSEHOLD}`,
      ),
    ).toBe(true)
  })
})

describe("PAR-21 « Personnes du foyer », a line's menu (D2 v150 states 7 to 9)", () => {
  const menuOf = (name: string) =>
    document.querySelector<HTMLButtonElement>(`button[aria-label="Actions sur ${name}"]`)
  const item = (label: string) =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (i) => i.textContent?.trim() === label,
    )

  it('the main contact leaving names the next one first, and says what follows them', async () => {
    leave.mockResolvedValue({ ok: true })
    await render()
    act(() => menuOf('Olivier Santerre')?.click())
    expect(item('Nommer contact principal')).toBeUndefined()
    act(() => item('Sortir du foyer')?.click())
    const t = text()
    expect(t.includes('Faire sortir Olivier Santerre du foyer Santerre ?')).toBe(true)
    expect(t.includes('Nouveau contact principal')).toBe(true)
    expect(
      t.includes(
        "Santerre Participations SAS le suit : il en est le président, Anne Santerre n'y signe pas.",
      ),
    ).toBe(true)
    expect(t.includes('Alcyon Invest SAS reste au foyer Santerre, avec Anne Santerre.')).toBe(true)
    expect(t.includes('Sa revue annuelle 2026, du 23/06/2026, reste la sienne')).toBe(true)
    await act(async () => button('Sortir du foyer')?.click())
    expect(leave.mock.calls[0]?.[0]).toEqual({
      householdId: HOUSEHOLD,
      personId: OLIVIER,
      mainContactPersonId: ANNE,
    })
    expect(text().includes('Olivier Santerre est sorti du foyer Santerre.')).toBe(true)
  })

  it('« Nommer contact principal » names another member', async () => {
    nameMain.mockResolvedValue({ ok: true })
    await render()
    act(() => menuOf('Anne Santerre')?.click())
    await act(async () => item('Nommer contact principal')?.click())
    expect(nameMain).toHaveBeenCalledWith({ householdId: HOUSEHOLD, personId: ANNE })
    expect(text().includes('Anne Santerre devient le contact principal du foyer.')).toBe(true)
  })
})

describe('PAR-21 « Revue annuelle » on a company’s file (D2 v150 state 10)', () => {
  it('reads its representative’s row, with them, and says it covers the company', () => {
    document.body.innerHTML = '<div class="iv-app"></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() =>
      root?.render(
        <ReviewBox
          file={FILE}
          only={OLIVIER}
          company="h-sp"
          paths={['/clients/h-sp']}
          locale="fr"
        />,
      ),
    )
    const t = text()
    expect(
      t.includes(
        'Le 23/06/2026, en visio, avec Olivier Santerre, président de Santerre Participations SAS. Elle vaut pour la société.',
      ),
    ).toBe(true)
  })
})

const PAGE = `/clients/foyers/${HOUSEHOLD}`
const LOU = {
  id: '33333333-3333-4333-8333-333333333333',
  reference: 'DEM-2026-00020',
  createdAt: '2026-12-15T13:10:00.000Z',
  subject: 'subscription',
  message: 'Bonjour, pouvez-vous me confirmer la date du prochain appel de fonds ?',
  attachment: null,
  author: {
    name: 'Lou Ferrazane',
    email: 'l.ferrazane@exemple-demo.fr',
    phone: '+33 6 00 00 00 77',
    member: true,
    role: 'member',
  },
  subscription: {
    id: 's-1',
    fund: '1vest Capital Europe 3',
    fundShort: 'VCE 3',
    shareClass: 'A',
    createdAt: '2026-11-28T10:00:00.000Z',
    open: true,
  },
  unread: true,
  recipient: true,
}
const OLIVIER_WROTE = {
  ...LOU,
  id: '44444444-4444-4444-8444-444444444444',
  reference: 'DEM-2026-00011',
  createdAt: '2026-12-11T08:30:00.000Z',
  subject: 'investor_file',
  message: 'Mon dossier',
  author: { ...LOU.author, name: 'Olivier Santerre', role: 'legal_representative' },
  subscription: null,
  unread: false,
}
/** Santerre Participations' two messages, filed with it and opened on this page. */
function filed() {
  messages.mockImplementation(async (id: string) =>
    id === 'h-sp'
      ? { items: [LOU, OLIVIER_WROTE], unread: 1, page: PAGE }
      : id === 'h-alcyon'
        ? { items: [], unread: 0, page: PAGE }
        : id === 'h-olivier'
          ? { items: [{ ...LOU, id: 'own', unread: false }], unread: 0, entities: [] }
          : null,
  )
}

describe('a company’s messages, filed with it (D2 v217 `PAR-messages-entite`, #1307)', () => {
  it('opens them from its line of « Souscripteurs », dotted when unread (state 2)', async () => {
    filed()
    await render()
    const cells = [...document.querySelectorAll('td[data-label="Messages"]')]
    expect(cells.map((c) => c.textContent)).toEqual([
      'Dans l’onglet « Messages »',
      'Messages de Santerre Participations, 1 non lu',
      '',
    ])
    expect(cells[0]?.querySelector('a')?.getAttribute('href')).toBe('/clients/h-olivier/messages')
    expect(cells[1]?.querySelector('a')?.getAttribute('href')).toBe(`${PAGE}?societe=h-sp`)
    expect(cells[1]?.querySelector('.iv-notif__dot') !== null).toBe(true)
    expect(cells[1]?.querySelector('a')?.getAttribute('aria-haspopup')).toBe('dialog')
  })

  it('heads « Ce qui est attendu » with the unread one, « Lire » opening it (state 3)', async () => {
    filed()
    await render()
    const line = [...document.querySelectorAll('.iv-listitem')].find((e) =>
      e.textContent?.includes('Message pour Santerre Participations, non lu'),
    )
    expect(line?.getAttribute('href')).toBe(`${PAGE}?societe=h-sp&message=${LOU.id}`)
    expect(line?.textContent?.includes('De Lou Ferrazane · « Une souscription » ·')).toBe(true)
    expect(line?.textContent?.includes('À vous de lire')).toBe(true)
  })

  it('leaves out a company whose messages open on another page', async () => {
    messages.mockImplementation(async (id: string) =>
      id === 'h-sp' ? { items: [LOU], unread: 1, page: '/clients/h-olivier' } : null,
    )
    await render(FILE, { societe: 'h-sp' })
    expect(text().includes('Message pour Santerre Participations')).toBe(false)
    expect(document.querySelector('[role="dialog"]')).toBe(null)
  })

  it('opens the panel on a message: who wrote it and on what basis, the answer to her (state 1)', async () => {
    filed()
    await render(FILE, { societe: 'h-sp', message: LOU.id })
    const panel = document.querySelector('[role="dialog"]')
    const t = (panel?.textContent ?? '').replace(/\s/g, ' ')
    expect(t.includes('Messages de Santerre Participations')).toBe(true)
    expect(
      t.includes(
        'Souscripteur du foyer Santerre · signataire : Olivier Santerre, au titre de la présidence',
      ),
    ).toBe(true)
    expect(t.includes('De Lou Ferrazane, membre de l’équipe de la société')).toBe(true)
    expect(t.includes('De Olivier Santerre, représentant légal')).toBe(true)
    expect(t.includes('Dossier de la société · le 11/12/2026 à 09:30')).toBe(true)
    expect(t.includes('Au nom de Santerre Participations · VCE 3, part A')).toBe(true)
    expect(t.includes('référence DEM-2026-00020 (fictif)')).toBe(true)
    expect(t.includes('Répondre à Lou Ferrazane')).toBe(true)
    expect(panel?.querySelector('a[href^="tel:"]')?.getAttribute('href')).toBe('tel:+33600000077')
    expect(t.includes('Appeler, +33 6 00 00 00 77')).toBe(true)
    expect(
      panel
        ?.querySelector('a[href^="mailto:"]')
        ?.getAttribute('href')
        ?.startsWith('mailto:l.ferrazane@exemple-demo.fr?'),
    ).toBe(true)
    expect(t.includes('jamais celles du représentant légal à sa place')).toBe(true)
    expect(panel?.querySelector('a[href="/clients/h-sp/dossier"]') !== null).toBe(true)
    expect(panel?.querySelector('a[href="/clients/h-sp/portefeuille"]') !== null).toBe(true)
    expect(panel?.querySelector('a[href="/souscriptions/s-1"]') !== null).toBe(true)
  })

  it('opens the first message when none is named, and ignores an unknown company', async () => {
    filed()
    await render(FILE, { societe: 'h-sp' })
    expect(
      document
        .querySelector('[role="dialog"] .iv-listitem[aria-current="true"]')
        ?.getAttribute('href'),
    ).toBe(`${PAGE}?societe=h-sp&message=${LOU.id}`)
    act(() => root?.unmount())
    await render(FILE, { societe: 'h-ailleurs' })
    expect(document.querySelector('[role="dialog"]')).toBe(null)
  })
})

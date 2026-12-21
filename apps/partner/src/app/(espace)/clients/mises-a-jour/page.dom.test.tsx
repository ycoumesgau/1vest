// @vitest-environment happy-dom
// PAR-26 « Mises à jour à obtenir » (D2 v173 `PAR-26`, `PAR-26-etats`, `PAR-26-suite`): the
// lines, their step and actions, the 48 hours, « Appeler » and the empty list.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { UpdateDue } from '../../../../lib/core'

const updatesDue = vi.hoisted(() => vi.fn())
const remindFile = vi.hoisted(() => vi.fn())
const inviteForUpdate = vi.hoisted(() => vi.fn())
const updateContact = vi.hoisted(() => vi.fn())
const file = vi.hoisted(() => vi.fn())
const aidDraft = vi.hoisted(() => vi.fn())
const registryCheck = vi.hoisted(() => vi.fn())
const companyReports = vi.hoisted(() => vi.fn(async (): Promise<unknown[]> => []))
const companyReview = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null))
const reader = vi.hoisted(() => ({ firmAdmin: false }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/clients/mises-a-jour',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock('../../../../lib/core', () => ({
  partner: {
    updatesDue,
    remindFile,
    inviteForUpdate,
    updateContact,
    file,
    aidDraft,
    registryCheck,
    companyReports,
    companyReview,
  },
}))
vi.mock('../../../../lib/session', () => ({
  session: async () => ({
    locale: 'fr',
    firmAdmin: reader.firmAdmin,
    me: { user: { id: 'u-me', displayName: 'Claire Dumont' }, firms: [{ name: 'Autre cabinet' }] },
  }),
}))

const { default: Page } = await import('./page')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})
async function render(query: Record<string, string> = {}) {
  const node = await Page({ searchParams: Promise.resolve(query) })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const text = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s/g, ' ').replace(/ +/g, ' ').trim()
const rows = () => [...document.querySelectorAll('.par-updates__table tbody tr')]
const cell = (row: Element | undefined, label: string) =>
  text(row?.querySelector(`td[data-label="${label}"]`))

const HOUR = 3_600_000
const later = new Date(Date.now() + 20 * HOUR).toISOString()

const line = (over: Partial<UpdateDue>): UpdateDue => ({
  holderId: '00000000-0000-4000-8000-000000000001',
  holderName: 'Florent Vételay',
  holderType: 'person',
  client: { personId: 'p-1', name: 'Florent Vételay' },
  household: null,
  fileId: 'f-1',
  status: 'approved',
  escalationState: 'none',
  civility: 'M.',
  update: null,
  sentToHolder: null,
  invitation: null,
  notInvited: null,
  refused: null,
  what: 'review',
  dueOn: '2027-01-14',
  bucket: 'within90Days',
  change: null,
  reminders: { count: 0, lastAt: null, dates: [] },
  adviserToldAt: null,
  restriction: null,
  restrictionLifted: null,
  remind: {
    to: { personId: 'p-1', name: 'Florent Vételay' },
    reachable: true,
    nextAt: null,
    undeliveredAt: null,
    call: null,
  },
  ...over,
})

const SIX: UpdateDue[] = [
  line({
    holderId: '00000000-0000-4000-8000-000000000002',
    holderName: 'Santerre Participations SAS',
    holderType: 'legal_entity',
    client: { personId: 'p-2', name: 'Olivier Santerre' },
    household: { id: 'hh-1', name: 'Foyer Santerre' },
    fileId: 'f-2',
    status: 'restricted',
    escalationState: 'compliance_review',
    dueOn: '2026-10-02',
    bucket: 'overdue',
    reminders: { count: 3, lastAt: '2026-11-18T09:00:00Z', dates: [] },
    restriction: { at: '2026-10-05T09:00:00Z' },
  }),
  line({
    holderId: '00000000-0000-4000-8000-000000000003',
    holderName: 'Thibault Lescure',
    client: { personId: 'p-3', name: 'Thibault Lescure' },
    fileId: 'f-3',
    escalationState: 'adviser_notified',
    what: 'identity',
    dueOn: '2026-12-08',
    bucket: 'within30Days',
    reminders: { count: 1, lastAt: '2026-11-24T09:00:00Z', dates: [] },
    adviserToldAt: '2026-12-01T09:00:00Z',
    remind: {
      to: { personId: 'p-3', name: 'Thibault Lescure' },
      reachable: true,
      nextAt: later,
      undeliveredAt: null,
      call: null,
    },
  }),
  line({
    holderId: '00000000-0000-4000-8000-000000000004',
    holderName: 'Albane Ravier',
    client: { personId: 'p-4', name: 'Albane Ravier' },
    fileId: 'f-4',
    status: 'in_review',
    civility: 'Mme',
    what: 'tax_residence',
    dueOn: '2026-12-19',
    bucket: 'within30Days',
    update: { since: '2026-11-19T09:00:00Z', answerBy: null, sentAt: '2026-12-01T09:00:00Z' },
  }),
  line({
    fileId: 'f-1',
    sentToHolder: { at: '2026-12-02T09:00:00Z', byMe: true },
  }),
  line({
    holderId: '00000000-0000-4000-8000-000000000005',
    holderName: 'Margaux Delorme',
    client: { personId: 'p-5', name: 'Margaux Delorme' },
    fileId: 'f-5',
    civility: 'Mme',
    what: 'identity',
    dueOn: '2027-02-02',
    invitation: { sentAt: '2026-11-18T09:00:00Z' },
  }),
  line({
    holderId: '00000000-0000-4000-8000-000000000006',
    holderName: 'Antoine Mercadier',
    client: { personId: 'p-6', name: 'Antoine Mercadier' },
    fileId: 'f-6',
    dueOn: '2027-02-20',
    refused: { at: '2026-12-03T09:00:00Z', reason: 'copie illisible' },
  }),
]
const page = (clients: UpdateDue[], civility = 'M.') => ({
  scope: 'mine',
  asOf: new Date().toISOString(),
  me: { civility },
  overdue: clients.filter((c) => c.bucket === 'overdue').length,
  within30Days: clients.filter((c) => c.bucket === 'within30Days').length,
  within90Days: clients.filter((c) => c.bucket === 'within90Days').length,
  clients,
})

describe('PAR-26, the lines (D2 v173 `PAR-26-suite` states 1 and 2)', () => {
  it('names each line’s step, its reminders, its due date and what it offers', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    await render()
    expect(
      text(document.querySelector('.par-updates__lead')).startsWith(
        '6 clients ont une information à mettre à jour.',
      ),
    ).toBe(true)
    expect([...document.querySelectorAll('.iv-segmented button')].map(text)).toEqual([
      'Toutes (6)',
      'Dépassée (1)',
      'Dans les 30 jours (2)',
      'Dans les 90 jours (3)',
    ])
    const [santerre, lescure, ravier, vetelay, delorme, mercadier] = rows()
    expect(cell(santerre, 'Client')).toBe(
      'Olivier SanterrePour Santerre Participations SAS, sa holdingOpérations restreintes',
    )
    expect(santerre?.querySelector('a.iv-rowlink')?.getAttribute('href')).toBe(
      '/clients/foyers/hh-1',
    )
    expect(cell(santerre, 'À mettre à jour')).toContain('Revue du dossier de la holding')
    expect(santerre?.querySelector('.iv-age--red') !== null).toBe(true)
    expect(cell(santerre, 'Relances')).toBe('3Dernière le 18/11/2026')
    expect(cell(santerre, 'Étape')).toBe(
      'Revue par la conformité de 1vestDistributions et rapports continuent',
    )
    expect(cell(lescure, 'Étape')).toBe('Sans réponse du clientVous avez été prévenu le 01/12/2026')
    expect(lescure?.querySelector('.iv-age--amber') !== null).toBe(true)
    // The 48 hours: held, with from when.
    const held = lescure?.querySelector('button[aria-disabled="true"]')
    expect(text(held)).toBe('Relancer Thibault Lescure')
    expect(text(lescure?.querySelector('.par-updates__held'))).toMatch(
      /^Possible à partir du \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}$/,
    )
    // Sent by the client: no action, the due date plain.
    expect(cell(ravier, 'Étape')).toBe(
      'Envoyée par la cliente, vérification par 1vestSignée le 01/12/2026 ; rien à faire',
    )
    expect(cell(ravier, 'Actions')).toBe(
      'Aucune action. La ligne part une fois la mise à jour acceptée.',
    )
    expect(ravier?.querySelector('.iv-age') === null).toBe(true)
    expect(cell(vetelay, 'Étape')).toBe('À confirmer par le clientEnvoyée par vous le 02/12/2026')
    expect(cell(vetelay, 'Actions')).toContain('Voir l’envoi')
    expect(cell(delorme, 'Étape')).toBe(
      'Invitation jamais ouverteEnvoyée le 18/11/2026 ; sans compte, elle ne voit pas la demande',
    )
    expect(cell(delorme, 'Actions')).toContain('Renvoyer l’invitation à Margaux Delorme')
    expect(cell(mercadier, 'Étape')).toBe(
      'Demande visible par le clientRefusée par 1vest le 03/12/2026 : copie illisible',
    )
    expect(cell(mercadier, 'Relances')).toBe('Aucune')
    // Under 600 px, one card per client, the primary first; none for a line with no action.
    const cards = [...document.querySelectorAll('.par-updates__card')]
    expect(cards.length).toBe(6)
    expect(
      [...(cards[0]?.querySelectorAll('.par-updates__actions .iv-button') ?? [])].map(text),
    ).toEqual(['Aider le client', 'Relancer Olivier Santerre'])
    expect(cards[2]?.querySelector('.par-updates__actions') === null).toBe(true)
    expect(text(cards[0]?.querySelector('.par-updates__kv'))).toContain(
      'Dépassée depuis le 02/10/2026',
    )
  })

  it('genders « prévenue » by the adviser, and filters by due date', async () => {
    updatesDue.mockResolvedValue(page(SIX, 'Mme'))
    await render({ echeance: '30-jours' })
    expect(rows().map((r) => cell(r, 'Client'))).toEqual(['Thibault Lescure', 'Albane Ravier'])
    expect(cell(rows()[0], 'Étape')).toContain('Vous avez été prévenue le 01/12/2026')
  })
})

describe('PAR-26, the step in the order state 2 lists them', () => {
  it('names an invitation never opened before compliance’s review, and offers to resend it', async () => {
    updatesDue.mockResolvedValue(
      page([
        line({
          status: 'restricted',
          escalationState: 'compliance_review',
          restriction: { at: '2026-10-05T09:00:00Z' },
          invitation: { sentAt: '2026-11-18T09:00:00Z' },
        }),
      ]),
    )
    await render()
    expect(cell(rows()[0], 'Étape').startsWith('Invitation jamais ouverte')).toBe(true)
    expect(cell(rows()[0], 'Actions')).toContain('Renvoyer l’invitation à Florent Vételay')
  })

  it('sends a line whose piece 1vest refused back to the first step, with the reason', async () => {
    updatesDue.mockResolvedValue(
      page([
        line({
          escalationState: 'adviser_notified',
          adviserToldAt: '2026-11-20T09:00:00Z',
          reminders: { count: 2, lastAt: '2026-11-15T09:00:00Z', dates: [] },
          refused: { at: '2026-11-28T09:00:00Z', reason: 'Justificatif illisible' },
        }),
      ]),
    )
    await render()
    const step = cell(rows()[0], 'Étape')
    expect(step.startsWith('Demande visible par le client')).toBe(true)
    expect(step).toContain('Justificatif illisible')
  })

  it('offers nothing on a first file in review, which `core` would not remind', async () => {
    updatesDue.mockResolvedValue(page([line({ status: 'in_review', update: null })]))
    await render()
    expect(cell(rows()[0], 'Actions')).toBe(
      'Aucune action. La ligne part une fois la mise à jour acceptée.',
    )
  })

  it('shows no red chip on a sent line with no date: nothing more is owed by the client', async () => {
    updatesDue.mockResolvedValue(
      page([
        line({
          status: 'in_review',
          dueOn: null,
          bucket: 'within30Days',
          update: {
            since: '2026-10-01',
            answerBy: null,
            sentAt: '2026-11-25T10:00:00Z',
          },
        }),
      ]),
    )
    await render()
    const what = rows()[0]?.querySelector('td[data-label="À mettre à jour"]')
    expect(what?.querySelector('.iv-age') === null).toBe(true)
  })
})

describe('PAR-26, nobody to remind (`PAR-26-etats` state 4)', () => {
  it('offers « Appeler … » with the client’s phone and why nothing more is sent', async () => {
    updatesDue.mockResolvedValue(
      page([
        line({
          holderName: 'Thibault Lescure',
          client: { personId: 'p-3', name: 'Thibault Lescure' },
          remind: {
            to: { personId: 'p-3', name: 'Thibault Lescure' },
            reachable: false,
            nextAt: null,
            undeliveredAt: '2026-11-27T09:00:00Z',
            call: { phone: '+33 6 00 00 00 41', email: 't.lescure@exemple-demo.fr' },
          },
        }),
      ]),
    )
    await render()
    const button = [...(rows()[0]?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Appeler Thibault Lescure',
    )
    expect(button !== undefined).toBe(true)
    act(() => (button as HTMLButtonElement).click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog)).toContain('Relance impossible')
    expect(text(dialog)).toContain('27/11/2026, non remis : l’adresse e-mail est refusée')
    expect(text(dialog)).toContain(
      'La plateforme n’envoie plus rien à Thibault Lescure. Appelez-le pour faire la mise à jour avec lui.',
    )
    expect(dialog?.querySelector('a[href="tel:+33600000041"]') !== null).toBe(true)
  })
})

describe('PAR-26, nothing to obtain (`PAR-26-etats` state 3)', () => {
  it('says every file is up to date', async () => {
    updatesDue.mockResolvedValue(page([]))
    await render()
    expect(text(document.querySelector('.iv-empty'))).toBe(
      'Tous vos dossiers clients sont à jour.Une échéance apparaît ici 90 jours avant.',
    )
  })
})

describe('PAR-26, « Relancer » (`PAR-26-etats` state 1)', () => {
  const click = async (name: string) => {
    const button = [...(rows()[0]?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === name,
    ) as HTMLButtonElement
    await act(async () => button.click())
  }
  it('says to whom it went and from when the next one may go, or why it waits', async () => {
    updatesDue.mockResolvedValue(page([line({})]))
    await render()
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: { sent: true, nextAt: '2026-12-04T09:12:00.000Z' },
    })
    await click('Relancer Florent Vételay')
    expect(remindFile).toHaveBeenLastCalledWith('00000000-0000-4000-8000-000000000001')
    expect(text(document.querySelector('.iv-banner--success'))).toContain(
      'Relance envoyée à Florent Vételay. Prochaine relance possible le 04/12/2026 à 10:12.',
    )
    // Reminded meanwhile by someone else: nothing sent, and from when.
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: { sent: false, nextAt: '2026-12-04T09:12:00.000Z' },
    })
    await click('Relancer Florent Vételay')
    expect(text(rows()[0]?.querySelector('[role="alert"]'))).toBe(
      'Florent Vételay a déjà été relancé il y a moins de 48 heures. Prochaine relance possible le 04/12/2026 à 10:12.',
    )
  })

  it('says why core refused it, never « Réessayez » (#897)', async () => {
    updatesDue.mockResolvedValue(page([line({})]))
    await render()
    for (const [status, said] of [
      [409, 'Cette action n’est pas possible dans la situation actuelle.'],
      [429, 'Cette action a atteint la limite fixée par la démonstration.'],
    ] as const) {
      remindFile.mockResolvedValueOnce({ status, body: {} })
      await click('Relancer Florent Vételay')
      expect(text(rows()[0]?.querySelector('[role="alert"]'))?.startsWith(said)).toBe(true)
    }
  })

  it('shows the e-mail the client reads under the banner, and none for an invitation sent again', async () => {
    updatesDue.mockResolvedValue(page([line({})]))
    await render()
    const email = {
      from: '1vest · Espace investisseur · Démo',
      subject: 'Une information de votre dossier est à mettre à jour',
      body: [
        'Bonjour Monsieur Vételay,',
        'Une information de votre dossier investisseur doit être mise à jour. Cela prend quelques minutes dans votre espace, à la demande de votre conseiller, Julien Abadie.',
      ],
      action: 'Ouvrir mon espace',
      footer: ['1vest ne vous demandera jamais vos coordonnées bancaires.', 'Démonstration.'],
    }
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: { sent: true, nextAt: '2026-12-04T09:12:00.000Z', email },
    })
    await click('Relancer Florent Vételay')
    expect(text(document.querySelector('.iv-banner--success'))).toContain(
      'Prochaine relance possible le 04/12/2026 à 10:12. L’e-mail envoyé est ci-dessous.',
    )
    const preview = document.querySelector('section[aria-label="Aperçu de l’e-mail de relance"]')
    expect(text(preview?.querySelector('h2'))).toBe('E-mail envoyé au client')
    expect(text(preview?.querySelector('.iv-badge'))).toBe('Aperçu')
    expect(text(preview?.querySelector('.iv-kv'))).toContain('De')
    expect(text(preview?.querySelector('.iv-kv'))).toContain(email.subject)
    const paragraphs = [...(preview?.querySelectorAll('.par-preview__mail p') ?? [])].map(text)
    expect(paragraphs).toEqual([...email.body, 'Ouvrir mon espace', ...email.footer])
    // The button is shown, never followed: no link nor button in the preview.
    expect(preview?.querySelector('a, button') === null).toBe(true)
    // No e-mail went (every account turned it off): the banner alone.
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: { sent: true, nextAt: '2026-12-06T09:12:00.000Z' },
    })
    await click('Relancer Florent Vételay')
    expect(text(document.querySelector('.iv-banner--success')).includes('ci-dessous')).toBe(false)
    expect(document.querySelector('.par-preview') === null).toBe(true)
  })

  it('resends the invitation of a client who never signed in', async () => {
    updatesDue.mockResolvedValue(
      page([line({ invitation: { sentAt: '2026-11-18T09:00:00Z' }, civility: 'Mme' })]),
    )
    await render()
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: {
        sent: true,
        resent: true,
        nextAt: '2026-12-04T09:12:00.000Z',
        email: { from: 'x', subject: 'x', body: [], action: 'x', footer: [] },
      },
    })
    await click('Renvoyer l’invitation à Florent Vételay')
    expect(text(document.querySelector('.iv-banner--success'))).toContain(
      'Invitation renvoyée à Florent Vételay.',
    )
    // The invitation is its own e-mail: no reminder to preview.
    expect(document.querySelector('.par-preview') === null).toBe(true)
  })

  it('says what `core` did, not what the line showed: a reminder after the client signed in', async () => {
    updatesDue.mockResolvedValue(page([line({ invitation: { sentAt: '2026-11-18T09:00:00Z' } })]))
    await render()
    remindFile.mockResolvedValueOnce({
      status: 200,
      body: { sent: true, nextAt: '2026-12-04T09:12:00.000Z' },
    })
    await click('Renvoyer l’invitation à Florent Vételay')
    expect(text(document.querySelector('.iv-banner--success'))).toContain(
      'Relance envoyée à Florent Vételay.',
    )
  })
})

describe('PAR-26, a client entered by the adviser and never invited (D2 v175, v177 states 10 to 13)', () => {
  const notInvited = (
    email: string | null,
    phone: string | null,
    enteredBy: { me: boolean; name: string | null } = { me: true, name: null },
  ) =>
    line({
      holderName: 'Albane Ravier',
      client: { personId: 'p-4', name: 'Albane Ravier' },
      civility: 'Mme',
      notInvited: { email, lastName: 'Ravier', firm: 'Hélianthe Patrimoine', enteredBy },
      followedBy: { me: false, name: 'Nadia Ferrand' },
      remind: {
        to: { personId: 'p-4', name: 'Albane Ravier' },
        reachable: false,
        nextAt: null,
        undeliveredAt: null,
        call: { phone, email },
      },
    })
  const button = (root: Element | null | undefined, name: string) =>
    [...(root?.querySelectorAll('button') ?? [])].find((b) => text(b) === name) as
      | HTMLButtonElement
      | undefined
  const type = (input: HTMLInputElement, value: string) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('offers « Inviter … »: the address editable, the message signed by the client’s firm', async () => {
    reader.firmAdmin = false
    updatesDue.mockResolvedValue(page([notInvited('a.ravier@exemple-demo.fr', null)]))
    await render()
    const row = rows()[0]
    // No badge in the table; no « Suivi par » in « Mes clients ».
    expect(cell(row, 'Client')).toBe('Albane Ravier')
    expect(cell(row, 'Étape')).toBe(
      'Pas encore invitée dans son espaceSaisie par vous ; sans compte, elle ne voit pas la demande',
    )
    expect(text(row?.querySelector('td[data-label="Actions"] a'))).toBe('Aider le client')
    act(() => button(row, 'Inviter Albane Ravier')?.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog)).toContain('Inviter Albane Ravier dans son espace')
    expect(text(dialog)).toContain('E-mail du client')
    expect(text(dialog)).not.toContain('Modifier dans sa fiche')
    const email = dialog?.querySelector('input[type="email"]') as HTMLInputElement
    expect(email.value).toBe('a.ravier@exemple-demo.fr')
    const area = dialog?.querySelector('textarea') as HTMLTextAreaElement
    expect(area.value.startsWith('Bonjour Madame Ravier,')).toBe(true)
    expect(area.value.endsWith('Claire Dumont, Hélianthe Patrimoine')).toBe(true)
    // Corrected here, the address goes with the invitation.
    type(email, 'albane.ravier@exemple-demo.fr')
    inviteForUpdate.mockResolvedValueOnce({ status: 200, body: { invitationId: 'i-1' } })
    // The primary carries the `send` icon, as PAR-26-suite state 10 draws it.
    expect(!!button(dialog, 'Envoyer l’invitation')?.querySelector('.iv-i')).toBe(true)
    await act(async () => button(dialog, 'Envoyer l’invitation')?.click())
    expect(inviteForUpdate).toHaveBeenLastCalledWith('00000000-0000-4000-8000-000000000001', {
      message: area.value,
      locale: 'fr',
      email: 'albane.ravier@exemple-demo.fr',
    })
    expect(text(document.querySelector('.iv-banner--success'))).toContain(
      'Invitation envoyée à Albane Ravier.',
    )
    // The 390 px card: its badge, the primary first, the step's line as the table's (D2 v177).
    const card = document.querySelector('.par-updates__card')
    expect(text(card?.querySelector('.iv-badge--plain'))).toBe('Pas encore invitée')
    expect(
      [...(card?.querySelectorAll('.par-updates__actions .iv-button') ?? [])].map(text),
    ).toEqual(['Aider le client', 'Inviter Albane Ravier'])
    expect(text(card?.querySelector('.par-updates__kv'))).toContain(
      'Pas encore invitée dans son espaceSaisie par vous ; sans compte, elle ne voit pas la demande',
    )
  })

  it('says why nothing went: an address of another client, named; the line changed meanwhile', async () => {
    updatesDue.mockResolvedValue(page([notInvited('a.ravier@exemple-demo.fr', null)]))
    await render()
    act(() => button(rows()[0], 'Inviter Albane Ravier')?.click())
    const dialog = document.querySelector('[role="dialog"]')
    inviteForUpdate.mockResolvedValueOnce({
      status: 409,
      body: { error: 'taken', fields: { email: 'Antoine Mercadier' } },
    })
    type(dialog?.querySelector('input[type="email"]') as HTMLInputElement, 'a.m@exemple-demo.fr')
    await act(async () => button(dialog, 'Envoyer l’invitation')?.click())
    expect(text(dialog)).toContain(
      'Cette adresse est déjà celle d’Antoine Mercadier, client du cabinet.',
    )
    inviteForUpdate.mockResolvedValueOnce({
      status: 409,
      body: { error: 'wrong_status', status: 'invited' },
    })
    await act(async () => button(dialog, 'Envoyer l’invitation')?.click())
    expect(document.querySelector('.iv-banner--success') === null).toBe(true)
    expect(text(dialog)).toContain('Cette invitation n’est plus à envoyer')
  })

  it('without an e-mail: « Appeler … », « Ajouter son e-mail », the help, the phone under them (state 12)', async () => {
    reader.firmAdmin = true
    updatesDue.mockResolvedValue(
      page([notInvited(null, '+33 6 00 00 00 44', { me: false, name: 'Nadia Ferrand' })]),
    )
    await render({ perimetre: 'cabinet' })
    reader.firmAdmin = false
    const row = rows()[0]
    expect(cell(row, 'Client')).toBe('Albane RavierSuivie par Nadia Ferrand')
    expect(cell(row, 'Étape')).toBe(
      'Pas encore invitée dans son espaceSaisie par Nadia Ferrand ; aucune adresse e-mail, elle ne peut être ni invitée ni relancée',
    )
    const actions = row?.querySelector('td[data-label="Actions"]')
    expect([...(actions?.querySelectorAll('.iv-button') ?? [])].map(text)).toEqual([
      'Appeler Albane Ravier',
      'Ajouter son e-mail',
      'Aider le client',
    ])
    expect(actions?.querySelector('a[href="tel:+33600000044"]') !== null).toBe(true)
    expect(text(actions?.querySelector('.par-updates__phone'))).toBe('+33 6 00 00 00 44')
    expect(document.querySelector('.iv-banner--warning') === null).toBe(true)
    const card = document.querySelector('.par-updates__card')
    expect(text(card?.querySelector('.iv-badge--warning'))).toBe('Ni compte ni e-mail')
    expect(text(card?.querySelector('.par-updates__kv'))).toContain('Téléphone+33 6 00 00 00 44')
    // « Ajouter son e-mail »: a dialog over the list; saved, a toast offers « Inviter ».
    act(() => button(row, 'Ajouter son e-mail')?.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog)).toContain('Ajouter l’e-mail d’Albane Ravier')
    expect(dialog?.querySelector('input[type="tel"]') === null).toBe(true)
    const email = dialog?.querySelector('input[type="email"]') as HTMLInputElement
    type(email, 'albane')
    act(() => email.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(text(dialog)).toContain('Saisissez une adresse complète, par exemple nom@domaine.fr.')
    expect(updateContact).not.toHaveBeenCalled()
    type(email, 'a.ravier@exemple-demo.fr')
    updateContact.mockResolvedValueOnce({
      status: 400,
      body: { error: 'invalid', fields: { email: 'unusable' } },
    })
    await act(async () => button(dialog, 'Enregistrer l’e-mail')?.click())
    expect(text(dialog)).toContain(
      'Cette adresse ne peut pas être utilisée. Vérifiez-la avec le client.',
    )
    updateContact.mockResolvedValueOnce({ status: 200, body: { email: 'x', phone: null } })
    await act(async () => button(dialog, 'Enregistrer l’e-mail')?.click())
    expect(updateContact).toHaveBeenLastCalledWith('00000000-0000-4000-8000-000000000001', {
      email: 'a.ravier@exemple-demo.fr',
    })
    const toast = document.querySelector('.iv-toast')
    expect(text(toast?.querySelector('.iv-toast__msg'))).toBe('E-mail d’Albane Ravier enregistré.')
    expect(text(toast?.querySelector('.iv-toast__action'))).toBe('Inviter')
  })

  it('with neither e-mail nor phone: « Ajouter ses coordonnées » and the help, no « Appeler »', async () => {
    updatesDue.mockResolvedValue(page([notInvited(null, null)]))
    await render()
    const row = rows()[0]
    expect(cell(row, 'Étape')).toBe(
      'Pas encore invitée dans son espaceSaisie par vous ; ni e-mail ni téléphone dans son dossier',
    )
    const actions = row?.querySelector('td[data-label="Actions"]')
    expect([...(actions?.querySelectorAll('.iv-button') ?? [])].map(text)).toEqual([
      'Ajouter ses coordonnées',
      'Aider le client',
    ])
    expect(actions?.querySelector('.iv-button--primary')?.textContent).toBe(
      'Ajouter ses coordonnées',
    )
    const card = document.querySelector('.par-updates__card')
    expect(text(card?.querySelector('.iv-badge--warning'))).toBe('Aucune coordonnée')
    act(() => button(row, 'Ajouter ses coordonnées')?.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog)).toContain('Ajouter les coordonnées d’Albane Ravier')
    // Either one is enough: the phone alone.
    type(dialog?.querySelector('input[type="tel"]') as HTMLInputElement, '+33 6 00 00 00 45')
    updateContact.mockResolvedValueOnce({
      status: 200,
      body: { email: null, phone: '+33600000045' },
    })
    await act(async () => button(dialog, 'Enregistrer')?.click())
    // The kit's PhoneField gives the number as `core` takes it.
    expect(updateContact).toHaveBeenLastCalledWith('00000000-0000-4000-8000-000000000001', {
      phone: '+33600000045',
    })
    // No e-mail saved: nothing to invite, no toast.
    expect(document.querySelector('.iv-toast') === null).toBe(true)
  })

  it('invites a company’s legal representative for it (D2 v177 state 14), whose own address is his', async () => {
    reader.firmAdmin = false
    updatesDue.mockResolvedValue(
      page([
        line({
          holderName: 'Santerre Participations SAS',
          holderType: 'legal_entity',
          client: { personId: 'p-9', name: 'Olivier Santerre' },
          civility: 'M.',
          notInvited: {
            email: 'o.santerre@exemple-demo.fr',
            lastName: 'Santerre',
            firm: 'Hélianthe Patrimoine',
            enteredBy: { me: true, name: null },
            for: { company: 'Santerre Participations SAS', role: 'legal_representative' },
          },
          remind: {
            to: { personId: 'p-9', name: 'Olivier Santerre' },
            reachable: false,
            nextAt: null,
            undeliveredAt: null,
            call: { phone: null, email: 'o.santerre@exemple-demo.fr' },
          },
        }),
      ]),
    )
    await render()
    const row = rows()[0]
    expect(cell(row, 'Étape')).toBe(
      'Représentant légal pas encore invitéSaisi par vous ; e-mail o.santerre@exemple-demo.fr',
    )
    act(() => button(row, 'Inviter Olivier Santerre')?.click())
    const dialog = document.querySelector('[role="dialog"]')
    expect(text(dialog)).toContain('Inviter Olivier Santerre pour Santerre Participations SAS')
    expect(text(dialog?.querySelector('.iv-kv'))).toBe(
      'SociétéSanterre Participations SASSon rôleReprésentant légal, signataire',
    )
    expect(text(dialog)).toContain('E-mail d’Olivier Santerre')
    expect(text(dialog)).toContain(
      'L’adresse de la personne, pas une adresse générique de la société.',
    )
    const area = dialog?.querySelector('textarea') as HTMLTextAreaElement
    expect(area.value).toContain(
      'Le dossier investisseur de Santerre Participations SAS est à mettre à jour.',
    )
    expect(area.value.endsWith('Claire Dumont, Hélianthe Patrimoine')).toBe(true)
    // He signs in for himself already: his address is his to change.
    type(dialog?.querySelector('input[type="email"]') as HTMLInputElement, 'o.s@exemple-demo.fr')
    inviteForUpdate.mockResolvedValueOnce({
      status: 409,
      body: { error: 'wrong_status', status: 'own_account' },
    })
    await act(async () => button(dialog, 'Envoyer l’invitation')?.click())
    expect(text(dialog)).toContain('Le client modifie son e-mail dans son espace.')
    // The company's account opened meanwhile: the line changed, whatever the address.
    inviteForUpdate.mockResolvedValueOnce({
      status: 409,
      body: { error: 'wrong_status', status: 'has_account' },
    })
    await act(async () => button(dialog, 'Envoyer l’invitation')?.click())
    expect(text(dialog)).toContain('Cette invitation n’est plus à envoyer')
  })
})

describe('PAR-26, « Aider le client » on a file review (D2 v173 `PAR-26-suite` states 1 and 3)', () => {
  const MERCADIER = '00000000-0000-4000-8000-000000000006'
  const validated = {
    line1: '3 place Kléber',
    postalCode: '67000',
    city: 'Strasbourg',
    country: 'FR',
  }
  const review = {
    id: 'f-6',
    status: 'update_due',
    blocks: [
      {
        id: 'b-1',
        kind: 'identity',
        status: 'up_to_date',
        validUntil: '2031-06-11',
        data: {
          firstNames: 'Antoine',
          lastName: 'Mercadier',
          idDocument: { type: 'id_card', effectiveExpiresOn: '2031-06-11' },
        },
        source: 'holder',
        createdAt: '2025-01-14T09:00:00Z',
      },
      {
        id: 'b-2',
        kind: 'contact',
        status: 'pending_validation',
        validUntil: null,
        data: {
          address: {
            line1: '14 rue des Tanneurs',
            postalCode: '67000',
            city: 'Strasbourg',
            country: 'FR',
          },
          proof: { source: 'email', receivedOn: '2026-12-01' },
        },
        source: 'adviser_on_behalf',
        enteredBy: 'u-me',
        enteredByName: 'Claire Dumont',
        createdAt: '2026-12-02T09:00:00Z',
        previous: { address: validated },
      },
      {
        id: 'b-3',
        kind: 'wealth_and_source_of_funds',
        status: 'up_to_date',
        validUntil: null,
        data: {},
        source: 'holder',
        createdAt: '2025-01-14T09:00:00Z',
      },
      {
        id: 'b-4',
        kind: 'tax_residence',
        status: 'up_to_date',
        validUntil: null,
        data: { residences: [{ country: 'FR' }] },
        source: 'holder',
        createdAt: '2025-01-14T09:00:00Z',
      },
      {
        id: 'b-5',
        kind: 'bank_details',
        status: 'up_to_date',
        validUntil: null,
        data: { iban: 'FR76 3000 6000 0112 3456 7890 189' },
        source: 'backoffice_from_email',
        enteredBy: 'u-staff',
        enteredByName: 'Nom du collaborateur',
        createdAt: '2026-11-20T09:00:00Z',
        previous: { iban: 'FR76 3000 6000 0198 7654 3210 042' },
      },
    ],
  }
  const panel = () => document.querySelector('#updates-aid')

  it('opens from the line, keeping the filter; « Voir l’envoi » reopens it', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    await render({ echeance: 'toutes' })
    const [, lescure, , vetelay, , mercadier] = rows()
    const help = (row: Element | undefined) =>
      [...(row?.querySelectorAll('td[data-label="Actions"] a') ?? [])].find((a) =>
        ['Aider le client', 'Voir l’envoi'].includes(text(a)),
      )
    expect(help(mercadier)?.getAttribute('href')).toBe(
      `/clients/mises-a-jour?echeance=toutes&aider=${MERCADIER}`,
    )
    // « Voir l'envoi » reopens the same drawer (state 2's table).
    expect(help(vetelay)?.getAttribute('href')).toBe(
      '/clients/mises-a-jour?echeance=toutes&aider=00000000-0000-4000-8000-000000000001',
    )
    // A piece's line opens its own drawer (D2 v184 `PAR-26-aide` 18 a).
    expect(help(lescure)?.getAttribute('href')).toBe(
      '/clients/mises-a-jour?echeance=toutes&aider=00000000-0000-4000-8000-000000000003',
    )
    expect(panel()).toBe(null)
  })

  it('shows one card per step: unchanged, entered by the adviser beside « Avant », the client’s own', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    file.mockResolvedValue(review)
    await render({ aider: MERCADIER })
    expect(file).toHaveBeenCalledWith('f-6')
    expect(text(panel()?.querySelector('h2'))).toBe('Aider Antoine Mercadier')
    expect(text(panel())).toContain('Revue du dossier, échéance le 20/02/2027')
    expect(text(panel())).toContain('Client 6 sur 6')
    expect(text(panel()?.querySelector('.iv-banner'))).toBe(
      'Antoine Mercadier revoit son dossier bloc par bloc, dans son espace, et signe. Vous ne confirmez rien à sa place : vous corrigez ce qu’il vous a dit, il le confirme.',
    )
    const cards = [...(panel()?.querySelectorAll('.par-aid__card') ?? [])]
    expect(cards.map((c) => text(c.querySelector('h3')))).toEqual([
      'Identité',
      'Coordonnées',
      'Situation professionnelle et financière',
      'Résidence fiscale et statut',
      'Coordonnées bancaires',
    ])
    const [identity, contact, situation, tax, bank] = cards
    expect(text(identity?.querySelector('p'))).toBe('Pièce d’identité valable jusqu’au 11/06/2031')
    expect(text(situation?.querySelector('p'))).toBe('Inchangée depuis le 14/01/2025')
    expect(text(contact?.querySelector('.par-aid__head p'))).toBe('Nouvelle adresse')
    expect(text(contact?.querySelector('.iv-badge'))).toBe('Modifié par vous')
    expect([...(contact?.querySelectorAll('dt, dd') ?? [])].map(text)).toEqual([
      'Adresse',
      '14 rue des Tanneurs, 67000 Strasbourg, France',
      'Avant',
      '3 place Kléber, 67000 Strasbourg, France',
    ])
    expect(text(contact?.querySelector('.par-aid__change > p'))).toBe(
      'Saisi par vous le 02/12/2026, d’après le justificatif de domicile reçu par e-mail. À confirmer par Antoine Mercadier.',
    )
    // « Modifier » opens the step in adviser mode and comes back to this drawer.
    expect(contact?.querySelector('a')?.getAttribute('href')).toBe(
      `/clients/${MERCADIER}/remplir/coordonnees?retour=${encodeURIComponent(`/clients/mises-a-jour?aider=${MERCADIER}`)}`,
    )
    // The client's alone: no « Modifier ».
    expect(text(tax?.querySelector('p'))).toBe(
      'Réservé au client : il la confirme ou la change en signant',
    )
    expect(text(tax?.querySelector('.iv-badge'))).toBe('Réservé au client')
    expect(tax?.querySelector('a')).toBe(null)
    // The back office's entry: 1vest's, its staff not named, no « Modifié par vous ».
    expect(bank?.querySelector('.iv-badge')).toBe(null)
    expect(text(bank?.querySelector('.par-aid__change > p'))).toBe(
      'Saisi par 1vest le 20/11/2026. À confirmer par Antoine Mercadier.',
    )
    expect(text(panel()).includes('Nom du collaborateur')).toBe(false)
    // The foot sends the drawer's form, which carries the line and the list to come back to.
    const send = [...(panel()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Envoyer à Antoine Mercadier pour confirmation',
    )
    expect(send?.getAttribute('form')).toBe('updates-aid-form')
    const form = document.getElementById('updates-aid-form') as HTMLFormElement | null
    expect(
      Object.fromEntries(
        [...(form?.querySelectorAll('input[type="hidden"]') ?? [])].map((i) => [
          i.getAttribute('name'),
          i.getAttribute('value'),
        ]),
      ),
    ).toEqual({ holderId: MERCADIER, fileId: 'f-6', back: '/clients/mises-a-jour', locale: 'fr' })
    // The open line is marked in the table.
    expect(rows()[5]?.getAttribute('aria-current')).toBe('true')
  })

  it('opens nothing for a line whose drawer is not built, or that is not in the list', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    file.mockResolvedValue(review)
    file.mockClear()
    // A tax residence sent for review, with no change declared, has no drawer: its line keeps its page.
    await render({ aider: '00000000-0000-4000-8000-000000000004' })
    expect(panel()).toBe(null)
    await render({ aider: '00000000-0000-4000-8000-000000000099' })
    expect(panel()).toBe(null)
    expect(file).not.toHaveBeenCalled()
  })

  it('after the sending: the toast, and « Envoyé à l’instant » on the line (state 1)', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    await render({ envoye: '00000000-0000-4000-8000-000000000001' })
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Envoyé à Florent Vételay pour confirmation. Il est prévenu par e-mail.',
    )
    expect(text(rows()[3]?.querySelector('.iv-badge--success'))).toBe('Envoyé à l’instant')
    // The address forgets it at once; the toast goes after 6 seconds.
    window.history.replaceState(
      null,
      '',
      '/clients/mises-a-jour?echeance=toutes&envoye=00000000-0000-4000-8000-000000000001',
    )
    vi.useFakeTimers()
    try {
      await render({ echeance: 'toutes', envoye: '00000000-0000-4000-8000-000000000001' })
      expect(window.location.search).toBe('?echeance=toutes')
      act(() => vi.advanceTimersByTime(5900))
      expect(document.querySelector('.iv-toast') != null).toBe(true)
      act(() => vi.advanceTimersByTime(200))
      expect(document.querySelector('.iv-toast')).toBe(null)
    } finally {
      vi.useRealTimers()
    }
    // On a line not sent, the address says nothing.
    await render({ envoye: MERCADIER })
    expect(document.querySelector('.iv-toast')).toBe(null)
    expect(document.querySelector('.iv-badge--success')).toBe(null)
  })

  it('opens the company’s drawer for its legal representative (state 5, 20 b)', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    file.mockResolvedValue({
      id: 'f-2',
      status: 'restricted',
      blocks: [
        {
          id: 'b-i',
          kind: 'identity',
          status: 'validated',
          validUntil: null,
          data: { registryExtract: { on: '2023-09-12' } },
          createdAt: '2023-10-02T09:00:00Z',
        },
        {
          id: 'b-o',
          kind: 'beneficial_owners',
          status: 'validated',
          validUntil: null,
          data: {},
          createdAt: '2023-10-02T09:00:00Z',
        },
      ],
    })
    await render({ aider: SIX[0]?.holderId as string })
    expect(text(panel()?.querySelector('.iv-banner'))).toBe(
      'La conformité de 1vest revoit ce dossier depuis le 05/10/2026. Ce que vous préparez lui est transmis. Les nouvelles opérations restent restreintes jusqu’à sa décision ; distributions et rapports continuent.',
    )
    expect(text(panel())).toContain('Santerre Participations SAS · revue du dossier de la holding')
    const cards = [...(panel()?.querySelectorAll('.par-aid__card') ?? [])].map(text)
    expect(cards[0]).toBe(
      'Identité de la sociétéExtrait Kbis du 12/09/2023, à remplacerÀ mettre à jourModifier',
    )
    expect(cards.length).toBe(5)
    expect(
      panel()?.querySelector(
        'a[href^="/clients/p-2/societe/00000000-0000-4000-8000-000000000002/identite?retour="]',
      ) != null,
    ).toBe(true)
    expect(text(panel())).toContain('Envoyer à Olivier Santerre pour confirmation')
  })

  it('holds a refused sending « À corriger » until the fix, the way back keeping it (v218 9)', async () => {
    const santerre = SIX[0] as UpdateDue
    updatesDue.mockResolvedValue(
      page([{ ...santerre, draft: { at: '2026-12-15T10:00:00Z', byMe: true } }]),
    )
    file.mockResolvedValue({ id: 'f-2', status: 'restricted', blocks: [] })
    const piece = '00000000-0000-4000-8000-0000000000aa'
    aidDraft.mockResolvedValue({
      status: 200,
      body: {
        savedBy: { me: true },
        savedAt: '2026-12-15T10:00:00Z',
        data: {
          company: {
            state: { piece: { documentId: piece, name: 'kbis.pdf' }, fields: {}, read: {} },
            extract: { documentId: piece, on: '2026-12-01', registrationNumber: '000 000 018' },
          },
        },
      },
    })
    const note = (over: Record<string, unknown>) => ({
      status: 200,
      body: { state: 'differs', register: null, lines: [], presidency: null, ...over },
    })
    const cardOf = (title: string) =>
      [...(panel()?.querySelectorAll('.par-aid__card') ?? [])].find((c) =>
        text(c).startsWith(title),
      )
    const hold = () => {
      const button = [...(panel()?.querySelectorAll('button') ?? [])].find(
        (b) => text(b) === 'Envoyer à Olivier Santerre pour confirmation',
      )
      return text(document.getElementById(button?.getAttribute('aria-describedby') ?? ''))
    }
    const id = santerre.holderId

    // Another company's extract: at fault before any sending, which `core` would refuse (422).
    registryCheck.mockResolvedValue(note({ state: 'blocked' }))
    await render({ aider: id })
    expect(text(cardOf('Identité de la société'))).toContain('À corriger')
    expect(hold()).toBe('Corrigez « Identité de la société » pour envoyer.')
    expect(text(panel())).not.toContain('pas parti')
    act(() => root?.unmount())
    await render({ aider: id, echec: 'other_company.1' })
    expect(text(panel())).toContain(
      'Le dossier n’est pas parti. Cet extrait est celui d’une autre société : déposez l’extrait de Santerre Participations SAS.',
    )
    const retour = new URL(
      cardOf('Identité de la société')?.querySelector('a')?.getAttribute('href') ?? '',
      'https://x',
    ).searchParams.get('retour')
    expect(retour).toBe(`/clients/mises-a-jour?aider=${id}&echec=other_company`)
    act(() => root?.unmount())

    // A presidency not named: « À mettre à jour » until a sending was refused, then « À corriger ».
    registryCheck.mockResolvedValue(note({ presidency: { pending: true, name: 'Anne Santerre' } }))
    await render({ aider: id })
    expect(text(cardOf('Personnes'))).not.toContain('À corriger')
    expect(hold()).toBe('Renseignez la nouvelle présidence à l’étape Personnes')
    act(() => root?.unmount())
    await render({ aider: id, echec: 'presidency.2' })
    expect(text(cardOf('Personnes'))).toContain('À corriger')
    expect(hold()).toBe('Corrigez « Personnes » pour envoyer.')
    expect(text(panel())).toContain('Le dossier n’est pas parti.')
    act(() => root?.unmount())

    // Fixed: back with the refusal in the address, nothing of it is said any more.
    registryCheck.mockResolvedValue(note({}))
    await render({ aider: id, echec: 'presidency' })
    expect(text(panel())).not.toContain('pas parti')
    expect(text(panel())).not.toContain('À corriger')
    expect(hold()).toBe('')
  })

  it('opens no drawer for a client never invited or one whose invitation waits', async () => {
    const lines = [
      line({
        holderId: '00000000-0000-4000-8000-000000000007',
        holderName: 'Inès Carvalho',
        client: { personId: 'p-7', name: 'Inès Carvalho' },
        fileId: 'f-7',
        civility: 'Mme',
        invitation: { sentAt: '2026-11-18T09:00:00Z' },
      }),
      line({
        holderId: '00000000-0000-4000-8000-000000000008',
        holderName: 'Paul Granger',
        client: { personId: 'p-8', name: 'Paul Granger' },
        fileId: 'f-8',
        notInvited: {
          email: 'p.granger@exemple-demo.fr',
          lastName: 'Granger',
          firm: null,
          enteredBy: null,
          for: null,
        },
        remind: null,
      }),
    ]
    updatesDue.mockResolvedValue(page(lines))
    file.mockResolvedValue(review)
    file.mockClear()
    await render()
    const hrefs = [...document.querySelectorAll('.par-updates__table a')]
      .filter((a) => text(a) === 'Aider le client')
      .map((a) => a.getAttribute('href'))
    expect(hrefs.length > 0).toBe(true)
    expect(hrefs.some((h) => h?.includes('aider='))).toBe(false)
    for (const holder of lines.map((l) => l.holderId)) {
      await render({ aider: holder })
      expect(panel()).toBe(null)
    }
    expect(file).not.toHaveBeenCalled()
  })

  it('names the nearest client with a drawer before and after; the open line’s link says so', async () => {
    const carvalho = '00000000-0000-4000-8000-000000000007'
    updatesDue.mockResolvedValue(
      page([
        line({}),
        // A fiscal residence's line, whose drawer is not built yet.
        { ...(SIX[1] as UpdateDue), what: 'tax_residence' },
        line({
          holderId: carvalho,
          holderName: 'Inès Carvalho',
          client: { personId: 'p-7', name: 'Inès Carvalho' },
          fileId: 'f-7',
          civility: 'Mme',
        }),
      ]),
    )
    file.mockResolvedValue({
      id: 'f-7',
      status: 'update_due',
      blocks: [
        {
          id: 'b-7',
          kind: 'wealth_and_source_of_funds',
          status: 'pending_validation',
          validUntil: null,
          data: { profession: 'Architecte' },
          source: 'adviser_on_behalf',
          enteredBy: 'u-other',
          enteredByName: 'Paul Granger',
          // 23:30 in London is the next day in Paris.
          createdAt: '2026-12-02T23:30:00Z',
          previous: {},
        },
        {
          id: 'b-8',
          kind: 'contact',
          status: 'pending_validation',
          validUntil: null,
          data: {},
          source: 'holder',
          createdAt: '2026-11-30T23:30:00Z',
        },
      ],
    })
    await render({ aider: carvalho })
    const named = (label: string) => panel()?.querySelector(`button[aria-label="${label}"]`)
    // Thibault Lescure's line, between them, opens no drawer: Florent Vételay is the previous.
    expect(named('Client précédent : Florent Vételay') != null).toBe(true)
    expect(named('Client suivant')?.getAttribute('aria-disabled')).toBe('true')
    const link = [...document.querySelectorAll('.par-updates__table a')].find(
      (a) => a.getAttribute('href') === `/clients/mises-a-jour?aider=${carvalho}`,
    )
    expect(link?.getAttribute('aria-controls')).toBe('updates-aid')
    expect(link?.getAttribute('aria-expanded')).toBe('true')
    const cards = [...(panel()?.querySelectorAll('.par-aid__card') ?? [])]
    const card = (title: string) => cards.find((c) => text(c.querySelector('h3')) === title)
    // Another adviser's entry: named, no « Modifié par vous », on Paris's day.
    const situation = card('Situation professionnelle et financière')
    expect(text(situation?.querySelector('.par-aid__head p'))).toBe('Modifié le 03/12/2026')
    expect(situation?.querySelector('.iv-badge')).toBe(null)
    expect(text(situation?.querySelector('.par-aid__change > p'))).toBe(
      'Saisi par Paul Granger le 03/12/2026. À confirmer par Inès Carvalho.',
    )
    // A version 1vest has not validated is never « Inchangée ».
    expect(text(card('Coordonnées')?.querySelector('p'))).toBe('Modifié le 01/12/2026')
    expect(text(card('Résidence fiscale et statut')?.querySelector('.iv-badge'))).toBe(
      'Réservé à la cliente',
    )
  })

  it('stays open after a refusal, saying so; a file it cannot read opens with nothing to send', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    file.mockResolvedValue(review)
    await render({ aider: MERCADIER, echec: 'failed.rs' })
    expect(text(panel()?.querySelector('.iv-banner--error'))).toBe(
      'L’envoi n’a pas pu partir. Réessayez dans un instant.',
    )
    // Why `core` refused, never « Réessayez » (#897): the file no longer open, its cap.
    await render({ aider: MERCADIER, echec: 'closed.rt' })
    expect(text(panel()?.querySelector('.iv-banner--error'))).toBe(
      'Cette mise à jour ne peut plus être faite ici. Rechargez la page.',
    )
    await render({ aider: MERCADIER, echec: 'limit.ru' })
    expect(text(panel()?.querySelector('.iv-banner--error'))?.includes('limite')).toBe(true)
    const send = () =>
      [...(panel()?.querySelectorAll('button') ?? [])].find((b) => text(b).startsWith('Envoyer à'))
    expect(send()?.getAttribute('type')).toBe('submit')
    for (const failure of [
      () => file.mockResolvedValue(null),
      () => file.mockRejectedValue(new Error('core')),
    ]) {
      failure()
      await render({ aider: MERCADIER })
      expect(text(panel()?.querySelector('.iv-banner--error'))).toBe(
        'Le dossier ne peut pas être lu pour le moment. Réessayez dans un instant.',
      )
      expect(panel()?.querySelector('.par-aid__card')).toBe(null)
      expect(send()).toBe(undefined)
      expect(text(panel())).toContain('Annuler')
    }
  })
})

describe('PAR-26, « Aider le client » on an identity piece (D2 v184 `PAR-26-aide`)', () => {
  const LESCURE = '00000000-0000-4000-8000-000000000003'
  const lescure = {
    id: 'f-3',
    status: 'update_due',
    blocks: [
      {
        id: 'b-31',
        kind: 'identity',
        status: 'up_to_date',
        validUntil: '2026-12-08',
        data: {
          firstNames: 'Thibault',
          lastName: 'Lescure',
          idDocument: { type: 'identity_card', expiresOn: '2026-12-08' },
        },
        source: 'holder',
        createdAt: '2023-12-08T09:00:00Z',
      },
      {
        id: 'b-32',
        kind: 'contact',
        status: 'up_to_date',
        validUntil: null,
        data: {},
        source: 'holder',
        createdAt: '2023-12-08T09:00:00Z',
      },
    ],
  }
  const panel = () => document.querySelector('#updates-aid')

  it('opens the piece’s drawer: the note, the drop zone, the steps left as they are (18 a)', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    file.mockResolvedValue(lescure)
    aidDraft.mockClear()
    await render({ aider: LESCURE })
    expect(text(panel()?.querySelector('h2'))).toBe('Aider Thibault Lescure')
    expect(text(panel()?.querySelector('.iv-note'))).toBe(
      'Ce que vous déposez sera marqué « Saisi par le conseiller » ; le client le confirmera.',
    )
    expect(text(panel()?.querySelector('.iv-drop__title .par-aid-id__wide'))).toBe(
      'Déposez la nouvelle pièce d’identité',
    )
    expect([...(panel()?.querySelectorAll('.par-aid-id__others > *') ?? [])].map(text)).toEqual([
      'Coordonnées',
      'Inchangées depuis le 08/12/2023',
      'Situation financière',
      'À remplir',
    ])
    // No draft on the line: none is asked for.
    expect(aidDraft).not.toHaveBeenCalled()
    // Its main action is the drawer's own, not a form's.
    const send = [...(panel()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Envoyer à Thibault Lescure pour confirmation',
    )
    expect(send?.getAttribute('type')).toBe('button')
  })

  it('reopens the adviser’s draft as saved, and says so on the line (18 f)', async () => {
    const lines = SIX.map((l) =>
      l.holderId === LESCURE ? { ...l, draft: { at: '2026-12-02T10:00:00Z', byMe: true } } : l,
    )
    updatesDue.mockResolvedValue(page(lines))
    file.mockResolvedValue(lescure)
    aidDraft.mockResolvedValue({
      status: 200,
      body: {
        data: {
          front: {
            documentId: '00000000-0000-4000-8000-00000000f001',
            name: 'cni-lescure-recto.jpg',
            read: true,
          },
          back: {
            documentId: '00000000-0000-4000-8000-00000000b001',
            name: 'cni-lescure-verso.jpg',
            read: true,
          },
          source: 'email',
          receivedOn: '02/12/2026',
          fields: {
            type: 'identity_card',
            number: 'DEMO0000L41',
            expiresOn: '19/11/2036',
            issuedOn: '',
          },
          read: { type: 'identity_card', number: 'DEMO0000L41', expiresOn: '2036-11-19' },
        },
        savedBy: { me: true },
      },
    })
    await render({ aider: LESCURE })
    expect(aidDraft).toHaveBeenCalledWith('f-3', 'identity')
    expect(text(panel()?.querySelector('.iv-file'))).toContain('cni-lescure-recto.jpg')
    expect(text(panel()?.querySelector('.iv-confirm'))).toContain(
      'Carte nationale d’identité, valable jusqu’au 19/11/2036',
    )
    expect(cell(rows()[1], 'Étape')).toContain('Brouillon enregistré par vous le 02/12/2026')
  })

  it('names the colleague whose draft it is', async () => {
    const draft = { at: '2026-12-02T10:00:00Z', byMe: false, name: 'Nadia Ferrand' }
    updatesDue.mockResolvedValue(
      page(SIX.map((l) => (l.holderId === LESCURE ? { ...l, draft } : l))),
    )
    file.mockResolvedValue(lescure)
    await render({ aider: LESCURE })
    // Not reopened: its pieces are the colleague's to send or withdraw.
    expect(aidDraft).not.toHaveBeenCalled()
    expect(panel()?.querySelector('.iv-drop') != null).toBe(true)
    expect(cell(rows()[1], 'Étape')).toContain(
      'Brouillon enregistré par Nadia Ferrand le 02/12/2026',
    )
  })
})

describe('PAR-26, « Aider le client » on a declared tax residence (D2 v184 `PAR-26-aide` 19 a to 19 d)', () => {
  const RAVIER = '00000000-0000-4000-8000-000000000007'
  const ravier = (over: Partial<UpdateDue> = {}) =>
    line({
      holderId: RAVIER,
      holderName: 'Albane Ravier',
      client: { personId: 'p-7', name: 'Albane Ravier' },
      fileId: 'f-7',
      status: 'update_due',
      civility: 'Mme',
      what: 'tax_residence',
      dueOn: '2026-12-19',
      bucket: 'within30Days',
      update: { since: '2026-11-19T09:00:00Z', answerBy: null, sentAt: null },
      change: { kind: 'country', residenceCountry: 'BE', declaredOn: '2026-11-19' },
      ...over,
    })
  const panel = () => document.querySelector('#updates-aid')
  const at = '2026-12-02T13:05:00.000Z'
  const next = new Date(Date.now() + 20 * HOUR).toISOString()

  it('opens its drawer from her declaration alone, and waits for the 48 hours without a proof (19 a, 19 d)', async () => {
    updatesDue.mockResolvedValue(
      page([
        ravier({
          reminders: { count: 1, lastAt: at, dates: [] },
          remind: {
            to: { personId: 'p-7', name: 'Albane Ravier' },
            reachable: true,
            nextAt: next,
            undeliveredAt: null,
            call: null,
          },
        }),
      ]),
    )
    file.mockClear()
    aidDraft.mockClear()
    await render({ aider: RAVIER })
    expect(text(panel()?.querySelector('h2'))).toBe('Aider Albane Ravier')
    expect(text(panel()?.querySelector('.iv-banner'))).toContain(
      'Seule Albane Ravier peut signer sa nouvelle auto-certification fiscale.',
    )
    expect(text(panel()?.querySelector('.iv-confirm'))).toContain(
      'Résidence fiscale en Belgique, déclarée le 19/11/2026 dans son espace',
    )
    expect(text(panel()?.querySelector('.iv-drop__title'))).toBe(
      'Déposez un justificatif de la nouvelle résidence',
    )
    // Nothing of the file is read for it, and no draft is asked without one on the line.
    expect(file).not.toHaveBeenCalled()
    expect(aidDraft).not.toHaveBeenCalled()
    const remind = [...(panel()?.querySelectorAll('button') ?? [])].find(
      (b) => text(b) === 'Rappeler à Albane Ravier de signer',
    )
    expect(remind?.getAttribute('aria-disabled')).toBe('true')
    // The reminder that holds is the one 48 hours before: its day, whichever file it was sent on.
    const sentOn = new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Europe/Paris',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(new Date(next).getTime() - 48 * HOUR))
    expect(text(document.getElementById('updates-aid-send-note'))).toContain(
      `un rappel est parti le ${sentOn}.`,
    )
  })

  it('reopens the adviser’s draft as saved (18 f)', async () => {
    updatesDue.mockResolvedValue(page([ravier({ draft: { at, byMe: true } })]))
    const data = {
      proof: {
        documentId: '00000000-0000-4000-8000-00000000c001',
        name: 'attestation-residence-ravier.pdf',
        read: true,
      },
      source: 'email',
      receivedOn: '02/12/2026',
      fields: { type: 'residence_certificate', country: 'BE', name: 'Albane Ravier', date: '' },
      read: { type: 'residence_certificate', country: 'BE', name: 'Albane Ravier' },
    }
    aidDraft.mockResolvedValue({ status: 200, body: { data, savedBy: { me: true } } })
    await render({ aider: RAVIER })
    expect(aidDraft).toHaveBeenCalledWith('f-7', 'residence')
    expect(text(panel()?.querySelector('.iv-file'))).toContain('attestation-residence-ravier.pdf')
    expect(cell(rows()[0], 'Étape')).toContain('Brouillon enregistré par vous le 02/12/2026')
    // The line's latest draft is theirs (another kind's), this one a colleague's: not reopened.
    aidDraft.mockResolvedValue({ status: 200, body: { data, savedBy: { me: false } } })
    await render({ aider: RAVIER })
    expect(panel()?.querySelector('.iv-file')).toBe(null)
  })

  it('after the button: the toast as it went, « Envoyé à l’instant », the line’s note (19 c, 19 d)', async () => {
    const helped = (kind: 'proof_reminder' | 'proof' | 'reminder') =>
      page([
        ravier({
          helped: { kind, at, byMe: true, name: null },
          remind: {
            to: { personId: 'p-7', name: 'Albane Ravier' },
            reachable: true,
            nextAt: '2026-12-04T13:05:00.000Z',
            undeliveredAt: null,
            call: null,
          },
        }),
      ])
    updatesDue.mockResolvedValue(helped('proof_reminder'))
    await render({ rappel: RAVIER })
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Rappel envoyé à Albane Ravier. Le justificatif est joint à son dossier.',
    )
    expect(text(rows()[0]?.querySelector('.iv-badge--success'))).toBe('Envoyé à l’instant')
    expect(cell(rows()[0], 'Étape')).toContain(
      'Justificatif déposé par vous le 02/12/2026 ; rappel envoyé',
    )
    updatesDue.mockResolvedValue(helped('proof'))
    await render({ rappel: RAVIER })
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Justificatif joint au dossier d’Albane Ravier.',
    )
    expect(cell(rows()[0], 'Étape')).toContain('Justificatif déposé par vous le 02/12/2026')
    updatesDue.mockResolvedValue(helped('reminder'))
    await render({ rappel: RAVIER })
    expect(text(document.querySelector('.iv-toast'))).toContain(
      'Rappel envoyé à Albane Ravier. Prochain rappel possible le 04/12/2026 à 14:05.',
    )
    expect(cell(rows()[0], 'Étape')).toContain('Rappel envoyé par vous le 02/12/2026')
    // Without the address's word, no toast; a colleague's, named on the line, none either.
    await render()
    expect(document.querySelector('.iv-toast')).toBe(null)
    updatesDue.mockResolvedValue(
      page([ravier({ helped: { kind: 'reminder', at, byMe: false, name: 'Nadia Ferrand' } })]),
    )
    await render({ rappel: RAVIER })
    expect(document.querySelector('.iv-toast')).toBe(null)
    expect(cell(rows()[0], 'Étape')).toContain('Rappel envoyé par Nadia Ferrand le 02/12/2026')
  })
})

describe('PAR-26, « Erreurs signalées dans un dossier de société » (D2 v219 2)', () => {
  const COMPANY = '00000000-0000-4000-8000-0000000000c1'
  const report = (mine: boolean) => ({
    holderId: COMPANY,
    fileId: 'f-c1',
    company: 'Rouvière Participations SAS',
    by: 'Étienne Rouvière',
    sections: ['funds_and_account'],
    at: '2026-12-15T17:40:00Z',
    page: '/clients/00000000-0000-4000-8000-0000000000a1',
    assignee: { userId: mine ? 'u-me' : 'u-2', name: 'Julien Abadie', mine },
  })
  const review = {
    holderId: COMPANY,
    fileId: 'f-c1',
    company: 'Rouvière Participations SAS',
    signer: { name: 'Étienne Rouvière', office: 'president', clientId: null },
    householdId: null,
    status: 'draft',
    sentAt: '2026-11-28T09:00:00Z',
    resentAt: null,
    mine: true,
    sections: [],
    canResend: false,
    reported: 0,
    extract: null,
  }
  const section = () => document.querySelector('section[aria-labelledby="updates-reports"]')

  it('heads the list apart, counted alone, between the lead and the deadline filter', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    companyReports.mockResolvedValue([report(true)])
    await render()
    // An adviser who is no firm administrator reads his own reports only.
    expect(companyReports).toHaveBeenLastCalledWith('mine')
    const box = section()
    expect(text(box?.querySelector('h2'))).toBe('Erreurs signalées dans un dossier de société')
    expect(text(box?.querySelector('.iv-badge'))).toBe('1')
    const item = box?.querySelector('a.iv-listitem')
    expect(item?.getAttribute('href')).toBe(`/clients/mises-a-jour?signalement=${COMPANY}`)
    expect(text(item)).toContain('Erreur signalée par Étienne Rouvière')
    expect(text(item)).toContain(
      'Dossier de Rouvière Participations SAS · bloc « Origine des fonds et compte » · le 15/12/2026, 18:40',
    )
    expect(text(item)).toContain('Voir et corriger')
    expect(text(item?.querySelector('.iv-owner--me'))).toContain('À vous d’agir')
    // At 390 px (v219 7 b, v220 2): the chip under the title, the button and trail chip hidden.
    expect(
      text(item?.querySelector('.iv-listitem__meta .par-cr-line__narrow .iv-owner--me')),
    ).toContain('À vous d’agir')
    expect(text(item?.querySelector('.iv-listitem__trail .par-cr-line__wide .iv-button'))).toBe(
      'Voir et corriger',
    )
    // Not in « [n] clients … », nor in the deadline filter: before it, after the lead.
    expect(text(document.querySelector('.par-updates__lead'))).toContain('6')
    const filter = document.querySelector('.par-updates__filter')
    expect(
      Boolean(
        box && filter && box.compareDocumentPosition(filter) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true)
    expect(rows()).toHaveLength(6)
  })

  it('reads the scope, names whom a colleague’s report waits on, and stays without due files', async () => {
    reader.firmAdmin = true
    updatesDue.mockResolvedValue(page([]))
    companyReports.mockResolvedValue([report(false)])
    await render({ scope: 'firm' })
    reader.firmAdmin = false
    expect(companyReports).toHaveBeenLastCalledWith('firm')
    const owner = section()?.querySelector('.iv-owner')
    expect(owner?.classList.contains('iv-owner--me')).toBe(false)
    expect(text(owner)).toContain('Julien Abadie')
    expect(text(document.querySelector('.iv-empty'))).toContain(
      'Tous vos dossiers clients sont à jour.',
    )
  })

  it('lists the reader’s own reports first in « Tout le cabinet », the badge counting them all (v220 2)', async () => {
    reader.firmAdmin = true
    updatesDue.mockResolvedValue(page([]))
    const other = { ...report(false), holderId: '00000000-0000-4000-8000-0000000000c2' }
    companyReports.mockResolvedValue([other, report(true)])
    await render({ scope: 'firm' })
    reader.firmAdmin = false
    const items = [...(section()?.querySelectorAll('a.iv-listitem') ?? [])]
    expect(items.map((a) => a.querySelector('.iv-owner--me') !== null)).toEqual([true, false])
    expect(text(section()?.querySelector('.iv-badge'))).toBe('2')
  })

  it('has no section without a report, and opens the panel over the list', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    companyReports.mockResolvedValue([])
    await render()
    expect(section()).toBeNull()
    companyReports.mockResolvedValue([report(true)])
    companyReview.mockResolvedValue(review)
    await render({ signalement: COMPANY })
    expect(companyReview).toHaveBeenCalledWith(COMPANY)
    expect(text(document.querySelector('.iv-sidepanel__title'))).toBe('Aider Étienne Rouvière')
  })

  it('says « Renvoyé à … : » and what left, the company gone from the list (v220 4)', async () => {
    updatesDue.mockResolvedValue(page(SIX))
    companyReports.mockResolvedValue([])
    companyReview.mockResolvedValue({
      ...review,
      resentAt: '2026-12-16T08:12:00Z',
      resentWhat: { corrected: 0, answered: 1 },
    })
    await render({ renvoye: COMPANY })
    expect(section()).toBeNull()
    expect(companyReview).toHaveBeenCalledWith(COMPANY)
    expect(text(document.querySelector('.iv-toast .iv-toast__msg'))).toBe(
      'Renvoyé à Étienne Rouvière : 1 réponse sans correction.',
    )
  })
})

// @vitest-environment happy-dom
// BO-82, one event, as D3 v153 draws it after it ends (`BO-82-appel-paye`,
// `-distribution-payee`, `-assemblee-tenue`, `-annulee`) and with an amount given at the
// announcement (`BO-82-echeance-etats` 2).
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Entitlement, EventDetail } from '../../../../../lib/events'
import { formatsOf } from '../../../../../lib/formats'
import type { AssemblyVote } from '../../../../../lib/votes'

const read = vi.hoisted(() => ({ event: null as unknown, vote: null as unknown }))
const confirmProps = vi.hoisted(() => ({ last: null as unknown }))
vi.mock('../../../../../lib/event-reads', () => ({ fundEvent: async () => read.event }))
vi.mock('../../../../../lib/say', async () => {
  const { formatsOf, short } = await import('../../../../../lib/formats')
  return {
    words: async () => ({ ...formatsOf('fr'), me: { user: { id: 'u-sarah' } } }),
    short,
  }
})
vi.mock('../actions', () => ({
  cancelEvent: async () => {},
  holdEvent: async () => {},
  payEvent: async () => {},
}))
vi.mock('../../../../../lib/vote-reads', () => ({ assemblyVote: async () => read.vote }))
const voteAnswer: { add: unknown } = { add: {} }
vi.mock('../vote-actions', () => ({
  addResolutionAction: async () => voteAnswer.add,
  updateResolutionAction: async () => ({}),
  removeResolutionAction: async () => ({}),
  restoreResolutionAction: async () => ({}),
  openVoteAction: async () => ({}),
}))
vi.mock('../confirm-form', () => ({
  ConfirmForm: (props: unknown) => {
    confirmProps.last = props
    return null
  },
}))
vi.mock('../../../_parts/frame', () => ({
  Outcome: () => null,
  Page: ({ children }: { children: ReactNode }) => createElement('main', null, children),
  one: (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v),
}))
vi.mock('../../../_parts/overlay', () => ({ UrlDialog: () => null }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement('a', { href, ...rest }, children),
}))

const { default: EventPage } = await import('./page')
const { cancelVoteLine } = await import('./vote')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const fr = { ...formatsOf('fr'), me: null }
const say = fr.say
const sarah = { id: 'u-sarah', name: 'Sarah Benali' }
const claire = { id: 'u-claire', name: 'Claire Morel' }
const nb = (v: string | null | undefined) => (v ?? '').replace(/[  ]/g, ' ').trim()

let root: Root | undefined
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'))
})
afterAll(() => vi.useRealTimers())
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function pay(status: string, settledAt: string | null, holder = 'Financière Tessandier') {
  return {
    id: `l-${holder}`,
    holder: { id: `h-${holder}`, name: holder },
    shareClass: null,
    origin: null,
    unitsScaled: null,
    commitmentId: `c-${holder}`,
    commitmentAmount: 400_000_000,
    amount: 40_000_000,
    currency: 'EUR',
    payment: {
      id: `p-${holder}`,
      direction: 'incoming',
      status,
      reference: 'R',
      late: false,
      method: 'transfer',
      settledAt,
    },
    noticeId: 'd-1',
    adviser: null,
    firm: null,
    group: null,
  } as Entitlement
}

const detail = (over: Partial<EventDetail>): EventDetail => ({
  id: '11111111-1111-4111-8111-111111111111',
  fund: { id: 'f-1', name: '1vest Scale-up Fund IV', shortName: null },
  shareClass: null,
  kind: 'capital_call',
  status: 'paid',
  announcedOn: '2026-10-06',
  dueDate: '2026-11-05',
  amount: { basis: 'commitment_share', commitmentShareBp: 1_000 },
  example: true,
  holders: 1,
  total: 40_000_000,
  currency: 'EUR',
  open: 0,
  late: 0,
  cancelReason: null,
  concerned: 1,
  payments: 1,
  settled: 1,
  createdBy: sarah,
  cancelledAt: null,
  notice: null,
  announcedAmount: null,
  confirmedAt: '2026-10-20T09:00:00.000Z',
  confirmedBy: sarah,
  closedAt: '2026-11-16T09:00:00.000Z',
  closedBy: null,
  cancelledBy: null,
  noticesFiled: 1,
  entitlements: [pay('matched', '2026-11-16T09:00:00.000Z')],
  convoked: [],
  ...over,
})

async function render(
  e: EventDetail,
  vote: AssemblyVote | null = null,
  query: Record<string, string> = {},
) {
  read.event = e
  read.vote = vote
  const node = await EventPage({
    params: Promise.resolve({ id: e.id }),
    searchParams: Promise.resolve(query),
  })
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
/** The facts under the title: `label → value / sub`. */
const facts = () =>
  [...document.querySelectorAll('.bo-ev__facts dt')].map((dt) => {
    const dd = dt.nextElementSibling
    return `${nb(dt.textContent)} → ${nb(dd?.textContent)}`
  })
const body = () => nb(document.body.textContent)

describe('BO-82, an event that ended (D3 v153)', () => {
  it('a paid call: matched in full, each transfer late by its days, the payments counted', async () => {
    await render(detail({}))
    expect(
      facts().some(
        (f) =>
          f.includes(say('bo.ev.fact.total.capital_call')) &&
          f.includes(nb(say('bo.ev.fact.total.matched.all'))),
      ),
    ).toBe(true)
    expect(body().includes(nb(say('bo.ev.pay.received.late', { date: '16/11/2026', n: 11 })))).toBe(
      true,
    )
    expect(
      nb(document.querySelector('tfoot')?.textContent).endsWith(say('bo.ev.pay.count.matched.one')),
    ).toBe(true)
    expect(
      body().includes(nb(say('bo.ev.read.calendar.capital_call.paid', { date: '16/11/2026' }))),
    ).toBe(true)
  })

  it('a paid distribution: paid that day, its payments sent, and the portfolio read', async () => {
    const sent = (holder: string) => ({
      ...pay('sent', '2026-12-04T09:00:00.000Z', holder),
      commitmentId: null,
      commitmentAmount: null,
      unitsScaled: 31_000,
      shareClass: { id: 'c-a', code: 'A', unitDecimals: 3 },
    })
    await render(
      detail({
        kind: 'distribution',
        dueDate: '2026-12-04',
        closedAt: '2026-12-04T09:00:00.000Z',
        amount: { basis: 'per_unit', perUnit: '50.00' },
        entitlements: [sent('Camille Vasseur'), sent('Mathilde Aubrac')],
      }),
    )
    expect(facts()[1]).toBe(
      `${say('bo.ev.fact.due.distribution')} → 04/12/2026${say('bo.ev.fact.due.paid.sameDay')}`,
    )
    expect(
      nb(document.querySelector('tfoot')?.textContent).includes(
        say('bo.ev.pay.count.sent', { n: 2 }),
      ),
    ).toBe(true)
    expect(body().includes(say('bo.ev.read.portfolio.distribution'))).toBe(true)
    // « Envoyé », then « Le 04/12/2026 » under it.
    expect(
      nb(document.querySelector('tbody tr')?.textContent).includes(
        `${say('bo.ev.pay.sent')}${say('bo.ev.pay.sent.on', { date: '04/12/2026' })}`,
      ),
    ).toBe(true)
    expect(
      body().includes(nb(say('bo.ev.read.calendar.distribution.paid', { date: '04/12/2026' }))),
    ).toBe(true)
  })

  it('a held assembly: held on its day, marked later by someone', async () => {
    await render(
      detail({
        kind: 'assembly',
        status: 'held',
        dueDate: '2026-11-10',
        amount: null,
        total: null,
        confirmedAt: null,
        closedAt: '2026-11-12T09:00:00.000Z',
        closedBy: claire,
        entitlements: [],
        notice: {
          id: 'd-conv',
          title: 'Convocation à l’assemblée du 10/11/2026',
          sizeBytes: 180_000,
          uploadedAt: '2026-10-12T09:00:00.000Z',
          uploadedBy: sarah,
        } as EventDetail['notice'],
        convoked: [
          {
            holder: { id: 'h-1', name: 'Mutuelle Arvène' },
            told: true,
            toldAt: '2026-10-12',
            group: null,
          },
        ],
      }),
    )
    expect(facts()[3]).toBe(
      `${say('bo.ev.fact.held')} → ${say('bo.ev.fact.held.on', { date: '10/11/2026' })}${say('bo.ev.fact.held.marked.by', { date: '12/11/2026', name: 'Claire M.' })}`,
    )
    expect(body().includes(nb(say('bo.ev.convoked.note.held')))).toBe(true)
    // The session's own: « par vous ».
    act(() => root?.unmount())
    await render(
      detail({
        kind: 'assembly',
        status: 'held',
        dueDate: '2026-11-10',
        amount: null,
        total: null,
        confirmedAt: null,
        closedAt: '2026-11-12T09:00:00.000Z',
        closedBy: sarah,
        entitlements: [],
      }),
    )
    expect(facts()[3]?.endsWith(say('bo.ev.fact.held.marked.me', { date: '12/11/2026' }))).toBe(
      true,
    )
  })

  it('a cancelled date: nothing paid, never confirmed, the reason for staff and what holders read', async () => {
    await render(
      detail({
        kind: 'distribution',
        status: 'cancelled',
        dueDate: '2026-10-30',
        amount: null,
        total: null,
        confirmedAt: null,
        closedAt: null,
        cancelledAt: '2026-10-26T15:05:00.000Z',
        cancelledBy: claire,
        cancelReason: 'Le fonds reporte la distribution à 2027.',
        concerned: 2,
        entitlements: [],
      }),
    )
    expect(facts()).toEqual([
      `${say('bo.ev.fact.fund')} → 1vest Scale-up Fund IV${say('bo.ev.class.all')}`,
      `${say('bo.ev.fact.due.distribution')} → 30/10/2026${nb(say('bo.ev.fact.due.nothingPaid'))}`,
      `${say('bo.ev.fact.amount')} → ${say('bo.ev.amount.neverConfirmed')}`,
      `${say('bo.ev.fact.cancelled')} → ${say('bo.ev.fact.announced.on', { date: '26/10/2026' })}${say('bo.ev.fact.by', { name: 'Claire M.' })}`,
    ])
    expect(body().includes(say('bo.ev.cancelled.staffOnly'))).toBe(true)
    expect(
      body().includes(
        nb(
          say('bo.ev.cancelled.written.by', {
            name: 'Claire M.',
            date: '26/10/2026',
            time: '16:05',
          }),
        ),
      ),
    ).toBe(true)
    expect(body().includes(nb(say('bo.ev.read.calendar.cancelled', { date: '30/10/2026' })))).toBe(
      true,
    )
    expect(
      body().includes(nb(say('bo.ev.read.message.cancelled', { date: '26/10/2026', n: 2 }))),
    ).toBe(true)
    expect(body().includes(nb(say('bo.ev.cancelled.final.distribution')))).toBe(true)
  })
})

describe('BO-82, announced with its amount (D3 v153 `BO-82-echeance-etats` 2)', () => {
  it('says the amount is announced, to confirm, and gives it to step 1', async () => {
    await render(
      detail({
        kind: 'distribution',
        status: 'announced',
        announcedOn: '2026-11-02',
        dueDate: '2026-12-15',
        amount: { basis: 'per_unit', perUnit: '100.00' },
        total: null,
        confirmedAt: null,
        closedAt: null,
        entitlements: [],
      }),
    )
    expect(facts()[2]).toBe(
      `${say('bo.ev.fact.amount')} → 100,00 € par part${say('bo.ev.fact.amount.announced')}`,
    )
    expect((confirmProps.last as { announced: unknown }).announced).toEqual({
      typed: '100,00',
      on: '2026-11-02',
    })
  })
})

describe('BO-82, D3 v156 `BO-82-echeance-etats-suite`', () => {
  const assembly = (over: Partial<EventDetail>) =>
    detail({
      kind: 'assembly',
      status: 'announced',
      dueDate: '2027-01-21',
      amount: null,
      total: null,
      confirmedAt: null,
      closedAt: null,
      entitlements: [],
      notice: {
        id: 'd-conv',
        title: 'Convocation à l’assemblée du 21/01/2027',
        sizeBytes: 180_000,
        uploadedAt: '2026-11-12T09:00:00.000Z',
        uploadedBy: sarah,
      } as EventDetail['notice'],
      convoked: [
        {
          holder: { id: 'h-1', name: 'Mutuelle Arvène' },
          told: true,
          toldAt: '2026-11-12',
          group: null,
        },
      ],
      ...over,
    })
  const holdBox = () => body().includes(nb(say('bo.ev.hold.title')))

  it('A: an assembly before its day has no « Clore » box; from its day it has', async () => {
    await render(assembly({}))
    expect(holdBox()).toBe(false)
    expect(body().includes('Réunion à venir')).toBe(true)
    expect(body().includes(nb(say('bo.ev.convoked.note')))).toBe(true)
    act(() => root?.unmount())
    // On its day (the clock is set at 01/12/2026), the box says the meeting is today.
    await render(assembly({ dueDate: '2026-12-01' }))
    expect(holdBox()).toBe(true)
    expect(body().includes(nb(say('bo.ev.hold.text.today')))).toBe(true)
    act(() => root?.unmount())
    await render(assembly({ dueDate: '2026-11-28' }))
    expect(body().includes(nb(say('bo.ev.hold.text')))).toBe(true)
    expect(body().includes(nb(say('bo.ev.hold.text.today')))).toBe(false)
  })

  it('11: without a convocation the caption says so, and « Pas encore » with no message sent', async () => {
    await render(assembly({ notice: null }))
    expect(body().includes(nb(say('bo.ev.convoked.note.noNotice')))).toBe(true)
    act(() => root?.unmount())
    await render(
      assembly({
        notice: null,
        convoked: [
          {
            holder: { id: 'h-1', name: 'Mutuelle Arvène' },
            told: false,
            toldAt: null,
            group: null,
          },
        ],
      }),
    )
    // The frame's « venue du jeu de données » caption labels its example (`iv-sr`), not the page.
    expect(body().includes(nb(say('bo.ev.convoked.note.noNotice')))).toBe(true)
    expect(body().includes(nb(say('bo.ev.told.not')))).toBe(true)
    act(() => root?.unmount())
    await render(
      assembly({
        notice: null,
        status: 'held',
        dueDate: '2026-11-10',
        closedAt: '2026-11-12T09:00:00.000Z',
      }),
    )
    expect(body().includes(nb(say('bo.ev.convoked.note.held.noNotice')))).toBe(true)
    expect(body().includes(nb(say('bo.ev.convoked.note.held')))).toBe(false)
  })

  it('13: a date with no notice filed says « Aucun » in grey and « aucun avis » to holders', async () => {
    const line = { ...pay('sent', '2026-11-05T09:00:00.000Z'), noticeId: null } as Entitlement
    await render(
      detail({
        kind: 'distribution',
        status: 'confirmed',
        amount: { basis: 'per_unit', perUnit: '50.00' } as EventDetail['amount'],
        noticesFiled: 0,
        closedAt: null,
        entitlements: [line],
      }),
    )
    const cells = [...document.querySelectorAll('td .iv-muted')].map((n) => nb(n.textContent))
    expect(cells.includes(say('bo.ev.notice.none'))).toBe(true)
    expect(body().includes(say('bo.ev.read.documents.none'))).toBe(true)
    expect(body().includes(nb(say('bo.ev.read.documents.distribution')))).toBe(false)
  })

  it('13: a call line with no notice filed reads « aucun avis » in its documents', async () => {
    await render(detail({ entitlements: [{ ...pay('matched', null), noticeId: null }] }))
    expect(body().includes(say('bo.ev.read.documents.none'))).toBe(true)
    expect(body().includes(nb(say('bo.ev.read.documents.capital_call')))).toBe(false)
  })
})

describe('BO-82, an assembly’s vote (D3 v145 `BO-82-resolutions`, `-resultat`; v228)', () => {
  const ID = '22222222-2222-4222-8222-222222222222'
  const assembly = (over: Partial<EventDetail> = {}) =>
    detail({
      id: ID,
      fund: { id: 'f-8', name: '1vest Direct Lending VIII', shortName: null },
      kind: 'assembly',
      status: 'announced',
      dueDate: '2027-01-21',
      amount: null,
      total: null,
      confirmedAt: null,
      closedAt: null,
      entitlements: [],
      convoked: [
        {
          holder: { id: 'h-sc', name: 'SC Montclar Patrimoine' },
          told: true,
          toldAt: '2026-11-12',
          group: null,
        },
      ],
      ...over,
    })
  const resolution = (
    rank: number,
    result: NonNullable<AssemblyVote['resolutions'][0]['result']> | null = null,
  ) => ({
    id: `r-${rank}`,
    rank,
    title: `Résolution test ${rank}`,
    text: `Texte de la résolution ${rank}.`,
    majority: 'simple' as const,
    result,
  })
  const voter = (
    name: string,
    weightPpm: number,
    vote: AssemblyVote['voters'][0]['vote'] = null,
    choices: AssemblyVote['voters'][0]['choices'] = null,
  ) => ({
    holderId: `h-${name}`,
    name,
    commitmentAmount: 1_000_000_00,
    weightPpm,
    signatories: [{ id: 'u-hugues', name: 'Hugues Montclar' }],
    vote,
    choices,
  })
  const vote = (
    over: Partial<AssemblyVote> = {},
    consultation: Partial<NonNullable<AssemblyVote['consultation']>> | null = {},
  ): AssemblyVote => ({
    fund: { id: 'f-8', name: '1vest Direct Lending VIII' },
    assembly: { id: ID, date: '2027-01-21', status: 'announced', classCode: null },
    consultation:
      consultation === null
        ? null
        : {
            id: 'c-1',
            state: 'draft',
            opensOn: null,
            closesAt: null,
            openedAt: null,
            openedBy: null,
            started: false,
            weighedAt: null,
            cancelledAt: null,
            example: false,
            commitmentsTotal: null,
            ...consultation,
          },
    resolutions: [resolution(1), resolution(2)],
    voters: [voter('SC Montclar Patrimoine', 600_000), voter('Mutuelle Arvène', 400_000)],
    hiddenVoters: 0,
    others: null,
    commitments: 2_000_000_00,
    cannotOpen: null,
    ...over,
  })
  const has = (key: string, values?: Record<string, string | number>) =>
    body().includes(nb(say(key, values)))
  const badges = () => [...document.querySelectorAll('.iv-badge')].map((x) => nb(x.textContent))
  /** « Suivi » as `state label | meta`, the screen reader's prefix left out. */
  const track = () =>
    [...document.querySelectorAll('.iv-tl')].map((li) => {
      const state = [...li.classList].find((c) => c.startsWith('iv-tl--'))?.slice(7)
      const label = li.querySelector('.iv-tl__label')?.cloneNode(true) as HTMLElement | undefined
      label?.querySelector('.iv-sr')?.remove()
      return `${state} ${nb(label?.textContent).trim()} | ${nb(li.querySelector('.iv-tl__meta')?.textContent)}`
    })
  const buttons = (text: string) =>
    [...document.querySelectorAll('button, a')].filter((b) => nb(b.textContent).startsWith(text))

  it('a draft: resolutions to change, « Ouvrir le vote », who would vote; no choice anywhere', async () => {
    await render(assembly(), vote())
    expect(facts()).toContain(
      `${say('bo.vote.fact')} → ${say('bo.vote.fact.notYet')}${say('bo.vote.fact.ready', { n: 2 })}`,
    )
    expect(buttons(say('bo.vote.edit'))).toHaveLength(2)
    expect(buttons(say('bo.vote.remove'))).toHaveLength(2)
    const open = buttons(say('bo.vote.open.go'))
    expect(open).toHaveLength(1)
    expect(open[0]?.getAttribute('type')).toBe('submit')
    // Closing by default at 18:00 on the assembly's day.
    expect((document.querySelector('input[name="closesAt"]') as HTMLInputElement).value).toBe(
      '21/01/2027, 18:00',
    )
    expect(has('bo.vote.who')).toBe(true)
    expect(has('bo.vote.who.voted')).toBe(false)
    // Before it opens, the convoked table stays; no badge of the vote in the head.
    expect(body().includes('Mutuelle Arvène')).toBe(true)
    expect(document.querySelector('.iv-badge--info')).toBeNull()
  })

  it('a draft past the assembly’s day: no vote to open, the assembly to mark as held', async () => {
    await render(assembly({ dueDate: '2026-11-20' }), vote())
    expect(buttons(say('bo.vote.open.go'))).toHaveLength(0)
    expect(buttons(say('bo.vote.add.go'))).toHaveLength(0)
    expect(has('bo.vote.who')).toBe(false)
    expect(buttons(say('bo.ev.hold.go'))).toHaveLength(1)
  })

  it('a refused resolution keeps what was typed, the error under its field', async () => {
    // React empties a form after its action: the refusal carries the typed values back.
    voteAnswer.add = {
      fields: { text: 'required' },
      values: { title: 'Typed title', text: '', majority: 'simple' },
    }
    await render(assembly(), vote())
    const form = document.querySelector('form:has(textarea[name="text"])') as HTMLFormElement
    ;(form.querySelector('input[name="title"]') as HTMLInputElement).value = 'Typed title'
    await act(async () => {
      ;(form.querySelector('button[type="submit"]') as HTMLButtonElement).click()
      await new Promise((r) => setTimeout(r, 50))
    })
    voteAnswer.add = {}
    expect(has('bo.vote.error.text.required')).toBe(true)
    const title = document.querySelector(
      'form:has(textarea[name="text"]) input[name="title"]',
    ) as HTMLInputElement
    expect(title.value).toBe('Typed title')
  })

  it('no resolution: the reason before the button, which is not a submit', async () => {
    await render(assembly(), vote({ resolutions: [], cannotOpen: 'no_resolution' }, null))
    expect(has('bo.vote.open.noResolution')).toBe(true)
    const [open] = buttons(say('bo.vote.open.go'))
    expect(open?.getAttribute('type')).toBe('button')
    expect(open?.getAttribute('aria-disabled')).toBe('true')
    expect(open?.getAttribute('aria-describedby')).toBe('bo82v-open-why')
    expect(facts()).toContain(
      `${say('bo.vote.fact')} → ${say('bo.vote.fact.notYet')}${say('bo.vote.fact.none')}`,
    )
  })

  it('open: frozen resolutions, who voted, when and by whom, never a choice (v228 1)', async () => {
    const at = '2026-11-30T15:12:00.000Z'
    await render(
      assembly(),
      vote(
        {
          voters: [
            voter('SC Montclar Patrimoine', 600_000, {
              at,
              by: { id: 'u-hugues', name: 'Hugues Montclar' },
            }),
            voter('Mutuelle Arvène', 400_000),
          ],
        },
        {
          state: 'open',
          opensOn: '2026-11-25',
          closesAt: '2027-01-20T17:00:00.000Z',
          openedAt: '2026-11-25T08:00:00.000Z',
          started: true,
        },
      ),
    )
    expect(nb(document.querySelector('.iv-badge--info')?.textContent)).toBe(
      say('bo.vote.badge.open'),
    )
    // The vote's badge stands in for « Annoncée » (v228 1).
    expect(badges()).not.toContain(say('bo.ev.status.announced'))
    expect(buttons(say('bo.vote.edit'))).toHaveLength(0)
    expect(buttons(say('bo.vote.open.go'))).toHaveLength(0)
    expect(buttons(say('bo.vote.add'))).toHaveLength(0)
    expect(has('bo.vote.resolutions.frozen')).toBe(true)
    expect(has('bo.vote.who.count.one', { n: 1, of: 2 })).toBe(true)
    expect(
      has('bo.vote.who.votedBy', {
        date: '30/11/2026',
        time: '16:12',
        name: 'Hugues Montclar',
        amount: '1 000 000 €',
      }),
    ).toBe(true)
    expect(has('bo.vote.who.signatory', { names: 'Hugues Montclar', amount: '1 000 000 €' })).toBe(
      true,
    )
    expect(has('bo.vote.who.secret')).toBe(true)
    // D3 v229 2: open, the close is awaited, then « À clore » on the assembly's day.
    const steps = track()
    expect(steps[2]).toBe(
      `current ${say('bo.vote.track.closed')} | ${nb(say('bo.vote.track.closes.on', { date: '20/01/2027', time: '18:00' }))}. ${nb(say('bo.vote.track.voted.one', { n: 1, of: 2 }))}`,
    )
    expect(steps[3]).toBe(
      `todo ${say('bo.vote.track.toClose')} | ${nb(say('bo.vote.track.toClose.on', { date: '21/01/2027' }))}`,
    )
    // No result, no choice: « Pour », « Contre » are nowhere on the page.
    expect(document.querySelector('#bo82v-result')).toBeNull()
    expect(body().includes(say('bo.vote.choice.against'))).toBe(false)
    // Opened, the convoked table gives way to « Qui vote ».
    expect(document.querySelector('#bo82s-porteurs')).toBeNull()
  })

  it('closed before the day: the result, votes by entity, the PDF, « Marquer comme tenue » not yet (v228 6)', async () => {
    const adopted = { for: 600_000, against: 0, abstain: 0, novote: 400_000, adopted: true }
    const half = { for: 500_000, against: 500_000, abstain: 0, novote: 0, adopted: false }
    await render(
      assembly({
        notice: {
          id: 'd-conv',
          title: 'Convocation à l’assemblée',
          sizeBytes: 180_000,
          uploadedAt: '2026-10-12T09:00:00.000Z',
          uploadedBy: sarah,
        } as EventDetail['notice'],
      }),
      vote(
        {
          resolutions: [resolution(1, adopted), resolution(2, half)],
          voters: [
            voter(
              'SC Montclar Patrimoine',
              600_000,
              { at: '2026-11-30T15:12:00.000Z', by: { id: 'u-hugues', name: 'Hugues Montclar' } },
              { 'r-1': 'for', 'r-2': 'against' },
            ),
            voter('Mutuelle Arvène', 400_000),
          ],
        },
        {
          state: 'closed',
          opensOn: '2026-11-25',
          closesAt: '2026-11-30T17:00:00.000Z',
          openedAt: '2026-11-25T08:00:00.000Z',
          started: true,
          weighedAt: '2026-11-25T08:00:00.000Z',
        },
      ),
    )
    expect(badges()).toContain(say('bo.vote.badge.closed'))
    expect(badges()).not.toContain(say('bo.ev.status.announced'))
    expect(document.querySelector('#bo82v-result')).not.toBeNull()
    expect(has('bo.vote.adopted')).toBe(true)
    expect(has('bo.vote.rejected')).toBe(true)
    expect(has('bo.vote.result.half')).toBe(true)
    expect(document.querySelector('#bo82v-entities')).not.toBeNull()
    expect(has('bo.vote.byEntity.by', { name: 'Hugues Montclar', date: '30/11/2026' })).toBe(true)
    expect(has('bo.vote.byEntity.none')).toBe(true)
    // D3 v228 `BO-82-resultat`: the convocation comes after the votes by entity, not between.
    const text = body()
    expect(text.indexOf(nb('Convocation à l’assemblée'))).toBeGreaterThan(
      text.indexOf(nb(say('bo.vote.byEntity'))),
    )
    expect(has('bo.vote.close.notYet', { date: '21/01/2027' })).toBe(true)
    expect(buttons(say('bo.ev.hold.go'))).toHaveLength(0)
    const [pdf] = buttons(say('bo.vote.pdf'))
    expect(pdf?.getAttribute('href')).toBe(`/operations/echeances/${ID}/resultat`)
    expect(has('bo.vote.read.after')).toBe(true)
    expect(facts()).toContain(
      `${say('bo.vote.fact.participation')} → ${say('bo.vote.fact.participation.value.one', { n: 1, of: 2 })}${say('bo.vote.fact.participation.sub', { share: '60 %' })}`,
    )
  })

  it('closed on its day: « Marquer comme tenue »; an example’s others on one marked line (v228 5)', async () => {
    const result = { for: 700_000, against: 100_000, abstain: 0, novote: 200_000, adopted: true }
    await render(
      assembly({ dueDate: '2026-12-01' }),
      vote(
        {
          resolutions: [resolution(1, result)],
          voters: [
            voter(
              'SC Montclar Patrimoine',
              100_000,
              { at: '2026-11-30T15:12:00.000Z', by: { id: 'u-hugues', name: 'Hugues Montclar' } },
              { 'r-1': 'for' },
            ),
          ],
          others: {
            weightPpm: 900_000,
            shares: { 'r-1': { forBp: 6_000, againstBp: 1_000, abstainBp: 500 } },
          },
        },
        {
          state: 'closed',
          opensOn: '2026-11-25',
          closesAt: '2026-11-30T17:00:00.000Z',
          openedAt: '2026-11-25T08:00:00.000Z',
          started: true,
          example: true,
        },
      ),
    )
    expect(buttons(say('bo.ev.hold.go'))).toHaveLength(1)
    expect(has('bo.vote.close.text')).toBe(true)
    const others = [...document.querySelectorAll('#bo82v-entities ~ tbody tr, table tr')].find(
      (tr) => nb(tr.textContent).startsWith(say('bo.vote.others')),
    )
    expect(others?.querySelector('.iv-demotag, [class*="demo"]')).not.toBeNull()
    expect(nb(others?.textContent)).toContain(nb(say('bo.vote.others.for', { share: '60 %' })))
    expect(nb(others?.textContent)).toContain(nb(say('bo.vote.byEntity.others')))
    expect(has('bo.vote.result.note.example', { share: '90 %' })).toBe(true)
    // From the assembly's day on, « Annoncée » and « À vous d'agir », no vote badge (v145).
    expect(badges()).toContain(say('bo.ev.status.announced'))
    expect(badges()).not.toContain(say('bo.vote.badge.closed'))
  })

  it('held with a closed vote: no hold box, the result still printable', async () => {
    const result = { for: 600_000, against: 0, abstain: 0, novote: 400_000, adopted: true }
    await render(
      assembly({
        status: 'held',
        dueDate: '2026-11-30',
        closedAt: '2026-11-30T18:00:00.000Z',
        closedBy: sarah,
      }),
      vote(
        {
          assembly: { id: ID, date: '2026-11-30', status: 'held', classCode: null },
          resolutions: [resolution(1, result)],
        },
        {
          state: 'closed',
          opensOn: '2026-11-25',
          closesAt: '2026-11-30T12:00:00.000Z',
          openedAt: '2026-11-25T08:00:00.000Z',
          started: true,
        },
      ),
    )
    expect(buttons(say('bo.ev.hold.go'))).toHaveLength(0)
    expect(buttons(say('bo.vote.pdf'))).toHaveLength(1)
    expect(facts()[3]?.startsWith(say('bo.ev.fact.held'))).toBe(true)
    // D3 v229 4: what holders read once held; « Suivi » ends on « Tenue ».
    expect(has('bo.vote.read.calendar.held')).toBe(true)
    expect(has('bo.vote.read.vote.held')).toBe(true)
    expect(has('bo.vote.read.during')).toBe(false)
    expect(track().every((x) => x.startsWith('done '))).toBe(true)
    expect(
      track()
        .at(-1)
        ?.startsWith(`done ${say('bo.ev.track.held')}`),
    ).toBe(true)
  })

  it('cancelled with an opened vote: closed with it, its votes not counted (v228 4)', async () => {
    await render(
      assembly({
        status: 'cancelled',
        cancelledAt: '2026-12-01T09:00:00.000Z',
        cancelledBy: sarah,
        cancelReason: 'Reportée.',
      }),
      vote(
        {
          voters: [
            voter('SC Montclar Patrimoine', 600_000, {
              at: '2026-11-30T15:12:00.000Z',
              by: { id: 'u-hugues', name: 'Hugues Montclar' },
            }),
            voter('Mutuelle Arvène', 400_000),
          ],
        },
        {
          state: 'cancelled',
          opensOn: '2026-11-25',
          closesAt: '2027-01-20T17:00:00.000Z',
          openedAt: '2026-11-25T08:00:00.000Z',
          started: true,
          cancelledAt: '2026-12-01T09:00:00.000Z',
        },
      ),
    )
    expect(facts()).toContain(
      `${say('bo.vote.fact')} → ${say('bo.vote.fact.cancelled')}${say('bo.vote.fact.cancelled.sub.one', { date: '25/11/2026', n: 1 })}`,
    )
    expect(document.querySelector('#bo82v-result')).toBeNull()
    expect(buttons(say('bo.vote.pdf'))).toHaveLength(0)
    expect(document.querySelector('.iv-badge--info')).toBeNull()
    // v228 4: the frozen resolutions say why; the reads add « Le vote »; no « Qui vote ».
    expect(has('bo.vote.resolutions.cancelled')).toBe(true)
    expect(has('bo.vote.read.vote.cancelled')).toBe(true)
    expect(has('bo.ev.read.calendar.cancelled.assembly', { date: '21/01/2027' })).toBe(true)
    expect(has('bo.vote.who')).toBe(false)
    // The reason comes before the resolutions.
    const text = body()
    expect(text.indexOf('Reportée.')).toBeLessThan(text.indexOf(nb(say('bo.vote.resolutions'))))
    // What holders read, as INV-29 shows it (D1 v57 5): the reason, the list, no vote.
    expect(has('bo.ev.cancelled.readByHolders')).toBe(true)
    expect(has('bo.ev.cancelled.staffOnly')).toBe(false)
    expect(has('bo.ev.read.assemblies')).toBe(true)
  })

  it('cancelled once its vote had closed: holders lose its result with it, said before and after', async () => {
    const voters = [
      voter('SC Montclar Patrimoine', 600_000, {
        at: '2026-11-30T15:12:00.000Z',
        by: { id: 'u-hugues', name: 'Hugues Montclar' },
      }),
      voter('Mutuelle Arvène', 400_000),
      voter('Arvène Vie', 0, {
        at: '2026-11-30T16:00:00.000Z',
        by: { id: 'u-b', name: 'Baptiste Morvan' },
      }),
    ]
    const times = {
      opensOn: '2026-11-25',
      closesAt: '2026-11-30T17:00:00.000Z',
      openedAt: '2026-11-25T08:00:00.000Z',
      started: true,
      weighedAt: '2026-11-25T08:00:00.000Z',
    }
    // The dialog, before: the closed vote's result goes with the assembly.
    const w = { ...formatsOf('fr'), me: { user: { id: 'u-sarah' } } } as unknown as Parameters<
      typeof cancelVoteLine
    >[1]
    const closed = vote({ voters }, { state: 'closed', ...times })
    expect(cancelVoteLine(closed, w)).toBe(say('bo.vote.x.text.closed'))
    const open = vote({ voters }, { state: 'open', ...times })
    expect(cancelVoteLine(open, w)).toBe(say('bo.vote.x.text', { n: 2, of: 3 }))
    // After: « Clos le … », and what holders read.
    await render(
      assembly({
        dueDate: '2026-11-30',
        status: 'cancelled',
        cancelledAt: '2026-12-01T09:00:00.000Z',
        cancelledBy: sarah,
        cancelReason: 'Reportée.',
      }),
      vote({ voters }, { state: 'cancelled', ...times, cancelledAt: '2026-12-01T09:00:00.000Z' }),
    )
    expect(facts()).toContain(
      `${say('bo.vote.fact')} → ${say('bo.vote.fact.cancelled')}${say('bo.vote.fact.cancelled.sub.closed', { date: '30/11/2026', n: 2 })}`,
    )
    expect(has('bo.vote.read.vote.cancelled.closed')).toBe(true)
    expect(has('bo.vote.read.vote.cancelled')).toBe(false)
    // D3 v229 5: the result and the votes kept here for the record, no PDF; « Pas tenue ».
    expect(document.querySelector('#bo82v-result')).not.toBeNull()
    expect(has('bo.vote.result.note.cancelled')).toBe(true)
    expect(document.querySelector('#bo82v-entities')).not.toBeNull()
    expect(buttons(say('bo.vote.pdf'))).toHaveLength(0)
    expect(facts().some((f) => f.endsWith(say('bo.ev.fact.due.notHeld')))).toBe(true)
    expect(track().map((x) => x.split(' |')[0])).toEqual([
      `done ${say('bo.ev.track.announced')}`,
      `done ${say('bo.vote.track.opened')}`,
      `done ${say('bo.vote.track.closed')}`,
      `done ${say('bo.ev.track.cancelled')}`,
    ])
  })

  it('cancelled before its programmed day: never open, the assembly « N’aura pas lieu »', async () => {
    await render(
      assembly({
        status: 'cancelled',
        cancelledAt: '2026-12-15T00:07:00.000Z',
        cancelledBy: sarah,
        cancelReason: 'Reportée.',
      }),
      vote(
        {},
        {
          state: 'cancelled',
          opensOn: '2027-01-05',
          closesAt: '2027-01-20T17:00:00.000Z',
          openedAt: '2026-12-15T00:05:00.000Z',
          started: false,
          cancelledAt: '2026-12-15T00:07:00.000Z',
        },
      ),
    )
    expect(facts()).toContain(
      `${say('bo.vote.fact')} → ${say('bo.vote.fact.cancelled')}${say('bo.vote.fact.cancelled.sub.scheduled', { date: '05/01/2027' })}`,
    )
    expect(facts().some((f) => f.endsWith(say('bo.ev.fact.due.wontHappen')))).toBe(true)
    expect(facts().some((f) => f.endsWith(say('bo.ev.fact.due.nothingPaid')))).toBe(false)
    // No holder saw it.
    expect(has('bo.vote.read.vote.cancelled.scheduled')).toBe(true)
    expect(has('bo.vote.read.vote.cancelled')).toBe(false)
    // D3 v229 1: the resolutions say it never opened; « Suivi » keeps the programming.
    expect(has('bo.vote.resolutions.neverOpened')).toBe(true)
    expect(track()[1]).toBe(
      `done ${say('bo.vote.track.upcoming')} | ${nb(say('bo.ev.track.on', { date: '15/12/2026' }))}. ${nb(say('bo.vote.track.wasToOpen', { date: '05/01/2027' }))}`,
    )
    expect(track()[2]?.startsWith(`done ${say('bo.ev.track.cancelled')}`)).toBe(true)
  })

  it('cancelled once open with no vote cast: « 0 entité avait voté », never « 1 »', async () => {
    await render(
      assembly({
        status: 'cancelled',
        cancelledAt: '2026-12-01T09:00:00.000Z',
        cancelledBy: sarah,
        cancelReason: 'Reportée.',
      }),
      vote(
        {},
        {
          state: 'cancelled',
          opensOn: '2026-11-25',
          closesAt: '2027-01-20T17:00:00.000Z',
          openedAt: '2026-11-25T08:00:00.000Z',
          started: true,
          cancelledAt: '2026-12-01T09:00:00.000Z',
        },
      ),
    )
    const line = facts().find((f) => f.startsWith(`${say('bo.vote.fact')} →`)) ?? ''
    expect(line.endsWith('0 entité avait voté')).toBe(true)
  })

  it('on the assembly’s day with its vote still open: nothing asked of the middle office yet', async () => {
    await render(
      assembly({ dueDate: '2026-12-01' }),
      vote(
        {},
        {
          state: 'open',
          opensOn: '2026-11-25',
          closesAt: '2026-12-01T17:00:00.000Z',
          openedAt: '2026-11-25T08:00:00.000Z',
          started: true,
        },
      ),
    )
    expect(body().includes(nb(say('ui.owner.me')))).toBe(false)
    // D3 v229 3: « Clôture aujourd'hui à 18:00 », and when « Marquer comme tenue » comes.
    expect(facts()).toContain(
      `${say('bo.vote.fact')} → ${say('bo.vote.fact.open')}${say('bo.vote.fact.open.sub.today', { time: '18:00' })}`,
    )
    expect(has('bo.vote.hold.when', { time: '18:00' })).toBe(true)
    expect(buttons(say('bo.ev.hold.go'))).toHaveLength(0)
    expect(track()[2]).toBe(
      `current ${say('bo.vote.track.closed')} | ${nb(say('bo.vote.track.closes.today', { time: '18:00' }))}. ${nb(say('bo.vote.track.voted.one', { n: 0, of: 2 }))}`,
    )
  })

  it('programmed: « Ouvre le … », holders told that day, the resolutions frozen (v228 1 bis)', async () => {
    await render(
      assembly(),
      vote(
        {},
        {
          state: 'upcoming',
          opensOn: '2026-12-20',
          closesAt: '2027-01-20T11:00:00.000Z',
          openedAt: '2026-12-10T08:00:00.000Z',
        },
      ),
    )
    expect(facts()).toContain(
      `${say('bo.vote.fact')} → ${say('bo.vote.fact.upcoming', { opens: '20/12/2026' })}${say('bo.vote.fact.upcoming.sub', { date: '20/01/2027', time: '12:00' })}`,
    )
    expect(facts()).toContain(
      `${say('bo.vote.fact.holders')} → ${say('bo.vote.entities', { n: 2 })}${say('bo.vote.fact.holders.told', { date: '20/12/2026' })}`,
    )
    expect(badges()).toContain(say('bo.vote.badge.upcoming'))
    // v228 1 bis: the badge of « Vote ouvert », not a neutral one.
    expect(document.querySelector('.iv-badge--info')?.textContent).toBe(
      say('bo.vote.badge.upcoming'),
    )
    expect(badges()).not.toContain(say('bo.ev.status.announced'))
    expect(has('bo.vote.resolutions.upcoming')).toBe(true)
    expect(buttons(say('bo.vote.edit'))).toHaveLength(0)
    // Nobody can vote before its day and the weights are read that day: no « Qui vote » (1 bis).
    expect(has('bo.vote.who')).toBe(false)
    expect(body().includes(nb(say('bo.vote.who.notYet')))).toBe(false)
    // D3 v229 2: what is awaited is the opening, at its date.
    expect(track().slice(1)).toEqual([
      `done ${say('bo.vote.track.upcoming')} | ${nb(say('bo.ev.track.on', { date: '10/12/2026' }))}`,
      `current ${say('bo.vote.track.opened')} | ${nb(say('bo.vote.track.upcoming.meta', { date: '20/12/2026' }))}`,
      `todo ${say('bo.vote.track.closed')} | ${nb(say('bo.vote.track.closed.on', { date: '20/01/2027', time: '12:00' }))}`,
      `todo ${say('bo.ev.track.held')} | `,
    ])
  })

  it('no committed holder: the reason above the fields, « Qui vote » empty with it (v228 3)', async () => {
    await render(assembly(), vote({ voters: [], commitments: 0, cannotOpen: 'no_holder' }))
    const reason = nb(say('bo.vote.open.noHolder.title'))
    expect(body().split(reason).length - 1).toBe(2)
    const [open] = buttons(say('bo.vote.open.go'))
    expect(open?.getAttribute('aria-disabled')).toBe('true')
    expect(has('bo.vote.who.note')).toBe(false)
  })
})

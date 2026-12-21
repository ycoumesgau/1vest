// @vitest-environment happy-dom
// BO-82 « Annoncer une échéance » and « Confirmer » (D3 v145 `BO-82-annonce`, `-confirmation`):
// what each form offers by the kind, who will see the event, and each holder's amount as `core`
// previews it, nothing written.
import { act, createElement as h, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Preview } from '../../../../lib/events'
import { formatsOf } from '../../../../lib/formats'

const previewOf = vi.fn()
const audienceOf = vi.fn()
vi.mock('./actions', () => ({
  announce: async () => null,
  confirm: async () => null,
  previewOf: (...a: unknown[]) => previewOf(...a),
  audienceOf: (...a: unknown[]) => audienceOf(...a),
  prepareNotice: async () => ({ error: 'unavailable' }),
  fileNotice: async () => ({ error: 'content' }),
}))
vi.mock('@1vest/portal/upload', () => ({ sendToCore: async () => ({ error: 'x' }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    h('a', { href, ...rest }, children),
}))

const { AnnounceForm } = await import('./announce-form')
const { ConfirmForm } = await import('./confirm-form')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const { say } = formatsOf('fr')
let root: Root | undefined
beforeEach(() => {
  previewOf.mockReset()
  audienceOf.mockReset()
  audienceOf.mockResolvedValue({ holders: 12, advisers: 3, firms: 2 })
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})
async function mount(node: ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  await act(async () => root?.render(node))
  await act(async () => {})
}
async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const hidden = (name: string) =>
  (document.querySelector(`input[type="hidden"][name="${name}"]`) as HTMLInputElement).value
const text = () => document.body.textContent ?? ''

const funds = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: '1vest Capital Europe 3',
    classes: [{ id: '22222222-2222-4222-8222-222222222222', code: 'A' }],
  },
]

describe('« Annoncer une échéance »', () => {
  async function kind(label: string) {
    const radio = [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find(
      (r) => r.textContent === label,
    )
    await act(async () => radio?.click())
    await act(async () => {})
  }

  it("offers the fund's class, and says who will see the event as core counts them", async () => {
    await mount(h(AnnounceForm, { funds, locale: 'fr' }))
    expect(hidden('class')).toBe(funds[0]?.classes[0]?.id)
    expect(audienceOf).toHaveBeenLastCalledWith(
      funds[0]?.id,
      funds[0]?.classes[0]?.id,
      'distribution',
    )
    expect(text().includes(say('bo.ev.a.who.holders.class', { n: 12, code: 'A' }))).toBe(true)
    expect(document.querySelector('input[name="amount"]') !== null).toBe(true)
  })

  it('reaches every class for a call, and asks no amount of an assembly', async () => {
    await mount(h(AnnounceForm, { funds, locale: 'fr' }))
    await kind(say('bo.ev.kind.capital_call'))
    expect(hidden('kind')).toBe('capital_call')
    expect(hidden('class')).toBe('')
    expect(audienceOf).toHaveBeenLastCalledWith(funds[0]?.id, '', 'capital_call')
    expect(text().includes(say('bo.ev.a.who.holders.call', { n: 12 }))).toBe(true)
    await kind(say('bo.ev.kind.assembly'))
    expect(document.querySelector('input[name="amount"]') === null).toBe(true)
  })

  it('says the counts are unavailable when core refuses them', async () => {
    audienceOf.mockResolvedValue(null)
    await mount(h(AnnounceForm, { funds, locale: 'fr' }))
    expect(text().includes(say('bo.ev.a.who.unavailable'))).toBe(true)
  })
})

describe('« Confirmer »', () => {
  const event = {
    id: '33333333-3333-4333-8333-333333333333',
    kind: 'distribution' as const,
    fundId: funds[0]?.id ?? '',
    shareClassId: funds[0]?.classes[0]?.id ?? '',
    dueDate: '2026-12-15',
  }
  const preview: Preview = {
    holders: 2,
    total: 1_250_000,
    aboveCommitment: [],
    lines: [
      {
        holderId: 'h-1',
        holderName: 'Camille Vasseur',
        shareClassId: event.shareClassId,
        origin: 'advised',
        unitsScaled: 100_000,
        unitDecimals: 3,
        commitmentId: null,
        commitmentAmount: null,
        calledBefore: null,
        amount: 500_000,
        adviser: { id: 'u-2', name: 'Nadia Ferrand' },
        firm: { id: 'o-1', name: 'Brevandel Patrimoine' },
        group: null,
      },
      {
        holderId: 'h-2',
        holderName: 'Florent Aubry',
        shareClassId: event.shareClassId,
        origin: 'direct',
        unitsScaled: 150_000,
        unitDecimals: 3,
        commitmentId: null,
        commitmentAmount: null,
        calledBefore: null,
        amount: 750_000,
        adviser: null,
        firm: null,
        group: null,
      },
    ],
  }
  const props = {
    event,
    notice: null,
    noticeTitle: 'Avis',
    announced: null,
    today: '2026-12-01',
    locale: 'fr' as const,
  }

  it("previews each holder's amount a moment after the amount typed, the firm beside", async () => {
    previewOf.mockResolvedValue(preview)
    await mount(h(ConfirmForm, props))
    expect(text().includes(say('bo.ev.c.typeAmount'))).toBe(true)
    await type(document.querySelector('input[name="amount"]') as HTMLInputElement, '50')
    expect(previewOf).not.toHaveBeenCalled()
    // Busy until core answers: the box and the confirmation say so.
    const busy = () => [
      document.querySelector('[aria-busy="true"].iv-box'),
      document.querySelector('button[type="submit"][aria-busy="true"]'),
    ]
    expect(busy().every((b) => b !== null)).toBe(true)
    await act(async () => new Promise((r) => setTimeout(r, 400)))
    expect(previewOf).toHaveBeenCalledWith(event.id, 'distribution', '50')
    expect(busy().every((b) => b === null)).toBe(true)
    const rows = [...document.querySelectorAll('tbody tr')].map((r) => r.textContent)
    expect(rows.length).toBe(2)
    expect(rows[0]?.includes('Brevandel Patrimoine')).toBe(true)
    expect(rows[1]?.includes(say('bo.ev.adviser.none'))).toBe(true)
    expect(document.querySelector('tfoot')?.textContent?.includes('250')).toBe(true)
  })

  it("says an amount core cannot read, by the event's kind", async () => {
    previewOf.mockResolvedValue({ error: 'amount' })
    await mount(h(ConfirmForm, props))
    await type(document.querySelector('input[name="amount"]') as HTMLInputElement, 'x')
    await act(async () => new Promise((r) => setTimeout(r, 400)))
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      say('bo.error.invalid.amount.perUnit.invalid'),
    )
  })

  it('submits the step-1 form from step 3, and asks for the notice', async () => {
    await mount(h(ConfirmForm, props))
    const go = document.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(go.getAttribute('form')).toBe(`bo82c-${event.id}`)
    expect(document.getElementById(`bo82c-${event.id}`)?.tagName).toBe('FORM')
    expect(text().includes(say('bo.ev.c.notice.missing'))).toBe(true)
    expect(hidden('notice')).toBe('')
  })

  // D3 v153 `BO-82-confirmation-appel` and `BO-82-echeance-etats` 1 and 2.
  const callLine = (
    holderId: string,
    holderName: string,
    committed: number,
    group: string | null,
  ) => ({
    holderId,
    holderName,
    shareClassId: null,
    origin: null,
    unitsScaled: null,
    unitDecimals: null,
    commitmentId: `c-${holderId}`,
    commitmentAmount: committed,
    calledBefore: (committed * 45) / 100,
    amount: 0,
    adviser: null,
    firm: null,
    group: group ? { id: `g-${group}`, name: group } : null,
  })
  const callOf = (pct: number, above: boolean): Preview => {
    const lines = [
      callLine('h-a', 'Mutuelle Arvène', 1_000_000_000, 'Groupe Arvène'),
      callLine('h-v', 'Arvène Vie', 600_000_000, 'Groupe Arvène'),
      callLine('h-t', 'Financière Tessandier', 400_000_000, null),
    ].map((l) => ({ ...l, amount: ((l.commitmentAmount ?? 0) * pct) / 100 }))
    return {
      holders: 3,
      total: lines.reduce((n, l) => n + l.amount, 0),
      aboveCommitment: above ? lines.map((l) => l.commitmentId as string) : [],
      lines,
    }
  }
  const call = { ...props, event: { ...event, kind: 'capital_call' as const, shareClassId: '' } }
  const nb = (v: string | null | undefined) => (v ?? '').replace(/[\u00a0\u202f]/g, ' ')

  it('a call: each commitment, what is already called, and the share after this call', async () => {
    previewOf.mockResolvedValue(callOf(15, false))
    await mount(h(ConfirmForm, call))
    expect(text().includes(say('bo.ev.c.share'))).toBe(true)
    expect(document.querySelector('h2')?.textContent).toBe(say('bo.ev.c.step1.capital_call'))
    await type(document.querySelector('input[name="amount"]') as HTMLInputElement, '15')
    await act(async () => new Promise((r) => setTimeout(r, 400)))
    const all = nb(text())
    expect(
      all.includes(
        `${say('bo.ev.c.share.help')} ${nb(say('bo.ev.c.share.called', { pct: '45 %' }))}`,
      ),
    ).toBe(true)
    expect(all.includes(nb(say('bo.ev.c.committed.before', { pct: '45 %' })))).toBe(true)
    expect(all.includes(nb(say('bo.ev.c.share.after', { pct: '60 %' })))).toBe(true)
    const head = [...document.querySelectorAll('thead th')].map((t) => t.textContent)
    expect(head).toEqual([
      say('bo.ev.col.holder'),
      say('bo.ev.col.commitment'),
      say('bo.ev.col.calledBefore'),
      say('bo.ev.col.called'),
      say('bo.ev.col.payment'),
    ])
    const first = [...document.querySelectorAll('tbody tr')][0]
    expect(nb(first?.textContent)).toBe(
      nb(
        `Mutuelle ArvèneGroupe Arvène10 000 000 €4 500 000 €1 500 000,00 €${say('bo.ev.c.payment.capital_call')}`,
      ),
    )
    expect(
      nb([...document.querySelectorAll('tbody tr')][2]?.textContent).includes(
        say('bo.ev.group.none'),
      ),
    ).toBe(true)
    expect(nb(document.querySelector('tfoot')?.textContent)).toBe(
      'Total20 000 000 €9 000 000 €3 000 000,00 €',
    )
    const go = document.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(go.disabled).toBe(false)
    expect(document.querySelector('.iv-banner') === null).toBe(true)
  })

  it('a call passing the commitments: said, each row marked, and not confirmable', async () => {
    previewOf.mockResolvedValue(callOf(60, true))
    await mount(h(ConfirmForm, call))
    await type(document.querySelector('input[name="amount"]') as HTMLInputElement, '60')
    await act(async () => new Promise((r) => setTimeout(r, 400)))
    expect(nb(document.querySelector('.iv-field__error')?.textContent)).toBe(
      nb(say('bo.ev.c.share.over', { typed: '60 %', reach: '105 %', left: '55 %' })),
    )
    const banner = document.querySelector('.iv-banner')
    expect(nb(banner?.textContent).includes(nb(say('bo.ev.c.above.title', { n: 3 })))).toBe(true)
    expect(
      nb(banner?.textContent).includes(
        nb(
          say('bo.ev.c.above.body', {
            names: 'Mutuelle Arvène, Arvène Vie et Financière Tessandier',
          }),
        ),
      ),
    ).toBe(true)
    const rows = [...document.querySelectorAll('tbody tr')]
    expect(rows.every((r) => (r.textContent ?? '').includes(say('bo.ev.c.above.row')))).toBe(true)
    const go = document.querySelector('button[type="submit"]') as HTMLButtonElement
    expect(go.disabled).toBe(true)
    expect(text().includes(say('bo.ev.c.above.go'))).toBe(true)
  })

  it('an amount given at the announcement fills step 1, and its preview comes at once', async () => {
    previewOf.mockResolvedValue(preview)
    await mount(h(ConfirmForm, { ...props, announced: { typed: '100,00', on: '2026-11-02' } }))
    const input = document.querySelector('input[name="amount"]') as HTMLInputElement
    expect(input.value).toBe('100,00')
    // The « Repris » sentence replaces the field's first one (`BO-82-echeance-etats` 2).
    const help = nb(document.querySelector('.iv-field__help')?.textContent)
    expect(help).toBe(nb(say('bo.ev.c.amount.announced', { date: '02/11/2026' })))
    expect(document.querySelector('h2')?.textContent).toBe(say('bo.ev.c.step1'))
    await act(async () => new Promise((r) => setTimeout(r, 400)))
    expect(previewOf).toHaveBeenCalledWith(event.id, 'distribution', '100,00')
  })
})

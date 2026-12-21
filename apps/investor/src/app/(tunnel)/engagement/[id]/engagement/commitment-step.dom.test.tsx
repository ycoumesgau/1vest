// INV-67's gestures in a DOM (happy-dom, D1 v248 `Engagement`): a document opened records its
// version and shows it; a group ticked is accepted on behalf of the entity; the amount is saved
// as the field is left; a refusal is said where it happened, never hidden.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Done } from './actions'
import { type CommitmentDoc, type CommitmentGroupRow, CommitmentStep } from './commitment-step'

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
const answer = vi.hoisted(() => ({ next: { ok: true } as Done }))
const actions = vi.hoisted(() => ({
  openDocument: vi.fn(async () => answer.next),
  acceptGroup: vi.fn(async () => answer.next),
  saveAmount: vi.fn(async () => answer.next),
  confirmAmount: vi.fn(async () => answer.next),
  unconfirmAmount: vi.fn(async () => answer.next),
}))
vi.mock('./actions', () => actions)
vi.mock('@/lib/download', () => ({ downloadUrl: vi.fn() }))
vi.mock('@/components/pdf-pages', () => ({
  fileOf: (id: string) => `/documents/${id}/fichier`,
  usePdf: () => ({
    pdf: null,
    state: 'loading',
    retry: vi.fn(),
    fail: vi.fn(),
    drawn: vi.fn(),
    due: () => false,
    viewer: { failures: 0, progress: undefined, busy: true, drawn: false, onRetry: vi.fn() },
  }),
  sizedMeta: (meta: string) => meta,
  PdfPage: () => null,
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ID = 's-1'
let root: Root | undefined
beforeEach(() => {
  answer.next = { ok: true }
  for (const f of Object.values(actions)) f.mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  push.mockReset()
  refresh.mockReset()
  document.body.innerHTML = ''
})

const texts = new Proxy({} as Record<string, string>, {
  get: (_, key: string) =>
    (
      ({
        next: 'Aller aux signatures',
        docOpen: 'Ouvrir',
        docReopen: 'Relire',
        docFailed: 'L’ouverture du document n’a pas pu être enregistrée.',
        declFailed: 'Votre acceptation n’a pas pu être enregistrée.',
        amountMissing: 'Saisissez le montant de l’engagement.',
        amountInvalid: 'Saisissez un montant en euros, par exemple 20 000.',
        amountBelow: 'Le montant est en dessous du minimum de la part I.',
        amountAbove: 'Le montant dépasse le maximum de la part I.',
        amountUnknown: 'Le minimum de la part I n’est pas encore connu.',
        amountFrozen: 'Le montant ne peut plus changer : l’engagement a déjà été signé.',
        amountBelowFloor: 'Le montant est sous le seuil d’accès.',
        amountFailed: 'Le montant n’a pas été enregistré.',
        confirmFailed: 'Votre choix n’a pas été enregistré. Réessayez.',
      }) as Record<string, string>
    )[key] ?? key,
})
const doc = (category: 'regulation' | 'kid', opened: boolean): CommitmentDoc => ({
  category,
  id: `d-${category}`,
  title: category === 'kid' ? 'Document d’informations clés' : 'Règlement du fonds',
  type: 'PDF',
  version: '2026-01-15T00:00:00Z',
  pages: 3,
  meta: opened ? 'Ouvert le 02/12/2026 à 10:51' : 'PDF · 3 pages',
  opened,
  viewerMeta: 'PDF · 3 pages',
})
const groupRow = (key: string, accepted: string | null): CommitmentGroupRow => ({
  key,
  title: key,
  summary: key,
  accepted,
  blocked: false,
})
const mount = (over: Partial<Parameters<typeof CommitmentStep>[0]> = {}) => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <CommitmentStep
        id={ID}
        phases={[] as never}
        at={2}
        who={null}
        saved="11:06"
        complete={null}
        fund={{ name: '1vest Scale-up Fund IV', className: 'Part I', byOnevest: true }}
        amount={{
          cents: 500_000_000,
          currency: 'EUR',
          mark: { icon: 'entity', text: 'Indiqué par 1vest, à confirmer' },
          confirm: { checked: false, note: null },
        }}
        docs={[doc('regulation', true), doc('kid', false)]}
        groups={[groupRow('risks', 'Accepté par Paul Estève'), groupRow('tax', null)]}
        status={null}
        left={{ say: 'Reste 1 document à ouvrir et 1 groupe de déclarations', first: 'h-fdocs' }}
        next={null}
        editable
        texts={texts as never}
        locale="fr"
        {...over}
      />,
    ),
  )
  return host
}
const button = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label))
const flush = () => act(async () => {})
const text = (node: Element | null) => node?.textContent ?? ''

describe('INV-67, a document opened', () => {
  it('records the opening of its version, shows it, and reads the page again', async () => {
    const host = mount()
    await act(async () => button(host, 'Ouvrir')?.click())
    expect(actions.openDocument).toHaveBeenCalledWith(ID, 'kid', '2026-01-15T00:00:00Z')
    expect(text(host.querySelector('.iv-docviewer__title'))).toContain(
      'Document d’informations clés',
    )
    expect(refresh).toHaveBeenCalled()
  })

  it('says a first opening that was not recorded', async () => {
    answer.next = { ok: false, status: 503 }
    const host = mount()
    await act(async () => button(host, 'Ouvrir')?.click())
    expect(host.textContent).toContain('L’ouverture du document n’a pas pu être enregistrée.')
  })

  it('keeps quiet when a document read again is not recorded anew', async () => {
    answer.next = { ok: false, status: 503 }
    const host = mount()
    await act(async () => button(host, 'Relire')?.click())
    expect(actions.openDocument).toHaveBeenCalledWith(ID, 'regulation', '2026-01-15T00:00:00Z')
    expect(host.textContent).not.toContain('n’a pas pu être enregistrée')
  })

  it('records nothing for a reader who only reads', async () => {
    const host = mount({ editable: false })
    await act(async () => button(host, 'Ouvrir')?.click())
    expect(actions.openDocument).not.toHaveBeenCalled()
  })
})

describe('INV-67, a group accepted', () => {
  const box = (host: HTMLElement, key: string) =>
    host.querySelector<HTMLInputElement>(`#decl-${key} input[type="checkbox"]`)

  it('accepts the group ticked, and keeps an accepted one as it is', async () => {
    const host = mount()
    expect(box(host, 'risks')?.disabled).toBe(true)
    await act(async () => box(host, 'tax')?.click())
    expect(actions.acceptGroup).toHaveBeenCalledWith(ID, 'tax')
    expect(refresh).toHaveBeenCalled()
  })

  it('says an acceptance refused, in its group', async () => {
    answer.next = { ok: false, status: 400 }
    const host = mount()
    await act(async () => box(host, 'tax')?.click())
    expect(host.querySelector('#decl-tax')?.textContent).toContain(
      'Votre acceptation n’a pas pu être enregistrée.',
    )
    expect(box(host, 'tax')?.checked).toBe(false)
  })
})

describe('INV-67, the amount', () => {
  const field = (host: HTMLElement) =>
    host.querySelector<HTMLInputElement>('#inv-commitment-amount input') as HTMLInputElement
  const enter = async (host: HTMLElement, value: string) => {
    const input = field(host)
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      set?.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      input.focus()
      input.blur()
    })
    await flush()
  }

  const CONFIRMED = {
    cents: 500_000_000,
    currency: 'EUR',
    mark: {
      icon: 'entity' as const,
      text: 'Indiqué par 1vest, confirmé par Paul Estève le 01/12/2026',
    },
    confirm: { checked: true, note: 'Confirmé par Paul Estève le 01/12/2026 à 11:06' },
  }
  const confirmBox = (host: HTMLElement) =>
    [...host.querySelectorAll<HTMLInputElement>('#inv-commitment-amount input[type="checkbox"]')][0]

  it('saves the amount in cents as the field is left', async () => {
    const host = mount()
    await enter(host, '4 000 000')
    expect(actions.saveAmount).toHaveBeenCalledWith(ID, 400_000_000)
    expect(refresh).toHaveBeenCalled()
  })

  it('says an empty amount missing, and sends nothing', async () => {
    const host = mount({ amount: { cents: null, currency: 'EUR' } })
    await enter(host, '')
    expect(actions.saveAmount).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Saisissez le montant de l’engagement.')
  })

  it('says the class’s minimum when core refuses the amount', async () => {
    answer.next = { ok: false, status: 400, fields: { amount: 'below_minimum' } }
    const host = mount()
    await enter(host, '10 000')
    expect(host.textContent).toContain('Le montant est en dessous du minimum de la part I.')
  })

  it('says each of core’s refusals of the amount by its code', async () => {
    const said: Record<string, string> = {
      below_access_floor: 'Le montant est sous le seuil d’accès.',
      above_maximum: 'Le montant dépasse le maximum de la part I.',
      minimum_unknown: 'Le minimum de la part I n’est pas encore connu.',
      invalid: 'Saisissez un montant en euros, par exemple 20 000.',
    }
    for (const [code, say] of Object.entries(said)) {
      answer.next = { ok: false, status: 400, fields: { amount: code } }
      const host = mount()
      await enter(host, '10 000')
      expect([code, host.textContent?.includes(say)]).toEqual([code, true])
      act(() => root?.unmount())
      document.body.innerHTML = ''
    }
  })

  it('sends nothing when the amount left is the one core holds, once confirmed', async () => {
    const host = mount({ amount: CONFIRMED })
    await enter(host, '5 000 000,00')
    expect(actions.saveAmount).not.toHaveBeenCalled()
    expect(host.querySelector('.iv-field__error')).toBeNull()
    expect(host.textContent).toContain('Indiqué par 1vest, confirmé par Paul Estève le 01/12/2026')
  })

  it('never sends 1vest’s amount left unchanged: leaving the field confirms nothing', async () => {
    const host = mount()
    await enter(host, '5 000 000,00')
    expect(actions.saveAmount).not.toHaveBeenCalled()
  })

  it('sends nothing for an unchanged amount the team entered itself', async () => {
    const host = mount({ amount: { cents: 500_000_000, currency: 'EUR' } })
    await enter(host, '5 000 000,00')
    expect(actions.saveAmount).not.toHaveBeenCalled()
  })

  it('reads the English pre-fill back as it is, without an error', async () => {
    const host = mount({ locale: 'en' })
    expect(field(host).value).toContain('5,000,000.00')
    await enter(host, field(host).value)
    expect(actions.saveAmount).not.toHaveBeenCalled()
    expect(host.textContent?.includes('Saisissez un montant')).toBe(false)
    await enter(host, '20,000')
    expect(actions.saveAmount).toHaveBeenCalledWith(ID, 2_000_000)
  })

  it('says a commitment frozen by a first signature, and turns the field read-only', async () => {
    answer.next = { ok: false, status: 409, error: 'gate_closed', gate: 'signatures' }
    const host = mount()
    await enter(host, '4 000 000')
    expect(host.textContent).toContain('l’engagement a déjà été signé')
    expect(field(host).readOnly).toBe(true)
    actions.saveAmount.mockClear()
    await enter(host, '3 000 000')
    expect(actions.saveAmount).not.toHaveBeenCalled()
  })

  it('confirms 1vest’s amount by the box only, and withdraws it unticked (#721 point 26)', async () => {
    const host = mount()
    expect(host.textContent).toContain('Indiqué par 1vest, à confirmer')
    expect(confirmBox(host)?.checked).toBe(false)
    await act(async () => confirmBox(host)?.click())
    expect(actions.confirmAmount).toHaveBeenCalledWith(ID, 500_000_000)
    expect(refresh).toHaveBeenCalled()
    act(() => root?.unmount())
    document.body.innerHTML = ''
    const ticked = mount({ amount: CONFIRMED })
    expect([confirmBox(ticked)?.checked, ticked.textContent?.includes('à 11:06')]).toEqual([
      true,
      true,
    ])
    await act(async () => confirmBox(ticked)?.click())
    expect(actions.unconfirmAmount).toHaveBeenCalledWith(ID)
  })

  it('says a confirmation core refused, and one a first signature closed', async () => {
    answer.next = { ok: false, status: 500 }
    const host = mount()
    await act(async () => confirmBox(host)?.click())
    expect(host.textContent).toContain('Votre choix n’a pas été enregistré.')
    // The amount itself refused (the class's minimum moved): why, not « Réessayez ».
    answer.next = { ok: false, status: 400, error: 'invalid', fields: { amount: 'below_minimum' } }
    await act(async () => confirmBox(host)?.click())
    expect(host.textContent).toContain('en dessous du minimum de la part I')
    answer.next = { ok: false, status: 409, error: 'gate_closed', gate: 'signatures' }
    await act(async () => confirmBox(host)?.click())
    expect(host.textContent).toContain('l’engagement a déjà été signé')
    expect(confirmBox(host)?.disabled).toBe(true)
  })

  it('has no box for the team’s own amount, its change marked', () => {
    const host = mount({
      amount: {
        cents: 400_000_000,
        currency: 'EUR',
        mark: { icon: 'edit', text: 'Modifié par Paul Estève le 02/12/2026' },
        confirm: null,
      },
    })
    expect(confirmBox(host)).toBeUndefined()
    expect(host.textContent).toContain('Modifié par Paul Estève le 02/12/2026')
  })

  it('reads the amount to a reader who may not fill it: no field, no box', () => {
    const host = mount({
      editable: false,
      amount: {
        cents: 500_000_000,
        currency: 'EUR',
        mark: { icon: 'entity', text: 'Indiqué par 1vest, à confirmer par Paul Estève' },
        plain: true,
      },
    })
    expect(host.querySelector('#inv-commitment-amount input')).toBeNull()
    expect(text(host.querySelector('#inv-commitment-amount dd'))).toContain(
      'Indiqué par 1vest, à confirmer par Paul Estève',
    )
    expect(text(host.querySelector('#inv-commitment-amount dd')).replace(/\s/g, ' ')).toContain(
      '5 000 000,00',
    )
  })

  it('says a document asked that the page cannot offer', () => {
    const host = mount({ unavailable: 'Pas encore disponible ici : Règlement du fonds.' })
    expect(host.textContent).toContain('Pas encore disponible ici : Règlement du fonds.')
  })
})

describe('INV-67, the foot', () => {
  it('keeps « Aller aux signatures » locked, leading to the first point left', async () => {
    const host = mount()
    const next = button(host, 'Aller aux signatures')
    expect(next?.getAttribute('aria-disabled')).toBe('true')
    await act(async () => next?.click())
    expect(push).not.toHaveBeenCalled()
  })

  it('leads to phase 4 once it is open', async () => {
    const host = mount({ left: null, next: `/engagement/${ID}/signatures` })
    await act(async () => button(host, 'Aller aux signatures')?.click())
    expect(push).toHaveBeenCalledWith(`/engagement/${ID}/signatures`)
  })
})

// INV-28 « Consultation » (D1 v269, (suite) v57 9 and 10): nothing is chosen in advance, the code
// is asked only once every resolution has a choice, a change of choice asks for a new one, and
// what `core` refuses is said in the box, never a button that ends in an error.

import { t } from '@1vest/i18n'
import { act, createElement as h } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }),
}))
const askVoteCode = vi.fn()
const castVote = vi.fn()
const recordedVote = vi.fn()
vi.mock('@/lib/vote-actions', () => ({ askVoteCode, castVote, recordedVote }))

const { ConsultationVote } = await import('./consultation-vote')
const { VOTE_KEYS } = await import('./consultation-vote-keys')

const C = '7c0d3f7a-1b2c-4d5e-8f90-0a1b2c3d4e5f'
const SC = '68cfd674-3487-597b-ad83-a3a2b4bd5311'
const R = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
const texts = Object.fromEntries(VOTE_KEYS.map((k) => [k, t(k, 'fr')]))

let root: Root | null = null
let host: HTMLElement
beforeEach(() => {
  for (const f of [askVoteCode, castVote, recordedVote, refresh]) f.mockReset()
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const render = async (over: { canVote?: boolean } = {}) => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      h(ConsultationVote, {
        consultationId: C,
        resolutions: R.map((id, i) => ({
          id,
          rank: i + 1,
          title: `Résolution ${i + 1}`,
          text: null,
          tally: null,
        })),
        voters: [
          {
            holderId: SC,
            name: 'SC Montclar Patrimoine',
            weight: 0.25,
            canVote: over.canVote ?? true,
            cast: null,
          },
        ],
        closed: false,
        titled: false,
        texts,
        locale: 'fr',
      }),
    )
  })
}
const confirmButton = () =>
  [...host.querySelectorAll('button')].find(
    (b) => b.textContent === 'Confirmer le vote',
  ) as HTMLButtonElement
const choose = async (resolution: number, label: string) => {
  const group = host.querySelectorAll('[role="radiogroup"]')[resolution] as HTMLElement
  const radio = [...group.querySelectorAll('[role="radio"]')].find(
    (r) => r.textContent === label,
  ) as HTMLElement
  await act(async () => radio.click())
}
const click = async (el: HTMLElement) => act(async () => el.click())
const typeCode = async (code: string) => {
  const input = host.querySelector('input') as HTMLInputElement
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(input, code)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('« Confirmer le vote » (D1 (suite) v57 9)', () => {
  it('nothing is chosen in advance: the button says why it waits, with a link to each resolution', async () => {
    await render()
    expect(host.textContent).toContain('Pas encore de choix')
    const button = confirmButton()
    expect(button.getAttribute('aria-disabled')).toBe('true')
    const why = host.querySelector(`#${button.getAttribute('aria-describedby')}`)
    expect(why?.textContent).toContain('le vote se confirme quand chaque résolution a un choix')
    expect([...(why?.querySelectorAll('a') ?? [])].map((a) => a.getAttribute('href'))).toEqual([
      '#r-1',
      '#r-2',
    ])
    await click(button)
    expect(askVoteCode).not.toHaveBeenCalled()
  })

  it('asks the code for the very choices once each resolution has one, then votes with it', async () => {
    askVoteCode.mockResolvedValue({ ok: true, to: 'd•••••@example.test' })
    castVote.mockResolvedValue({ ok: true })
    await render()
    await choose(0, 'Pour')
    expect(confirmButton().getAttribute('aria-disabled')).toBe('true')
    await choose(1, 'Abstention')
    expect(confirmButton().getAttribute('aria-disabled')).toBeNull()
    await click(confirmButton())
    expect(askVoteCode).toHaveBeenCalledWith(C, SC, {
      [R[0] as string]: 'for',
      [R[1] as string]: 'abstain',
    })
    expect(host.textContent).toContain('d•••••@example.test')
    await typeCode('123456')
    await click(confirmButton())
    expect(castVote).toHaveBeenCalledWith(
      C,
      SC,
      { [R[0] as string]: 'for', [R[1] as string]: 'abstain' },
      '123456',
    )
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('a change of choice after the code asks for a new one', async () => {
    askVoteCode.mockResolvedValue({ ok: true, to: 'd•••••@example.test' })
    await render()
    await choose(0, 'Pour')
    await choose(1, 'Contre')
    await click(confirmButton())
    expect(host.querySelector('input')).not.toBeNull()
    await choose(1, 'Pour')
    expect(host.querySelector('input')).toBeNull()
    await click(confirmButton())
    expect(askVoteCode).toHaveBeenCalledTimes(2)
    expect(askVoteCode.mock.calls[1]?.[2]).toEqual({
      [R[0] as string]: 'for',
      [R[1] as string]: 'for',
    })
  })

  it('a wrong code says the attempts left; the third, a new code', async () => {
    askVoteCode.mockResolvedValue({ ok: true, to: 'd•••••@example.test' })
    castVote.mockResolvedValue({ ok: false, status: 400, fields: { code: 'invalid' } })
    await render()
    await choose(0, 'Pour')
    await choose(1, 'Pour')
    await click(confirmButton())
    await typeCode('000000')
    await click(confirmButton())
    expect(host.textContent).toContain('Code incorrect. Il vous reste 2 essais.')
    await typeCode('000000')
    await click(confirmButton())
    await typeCode('000000')
    await click(confirmButton())
    expect(host.textContent).toContain(t('inv.cons.code.attempts.title', 'fr'))
    expect(refresh).not.toHaveBeenCalled()
  })

  it('another signatory confirmed meanwhile (10 b): who and when, and « Voir le vote enregistré »', async () => {
    askVoteCode.mockResolvedValue({ ok: true, to: 'd•••••@example.test' })
    castVote.mockResolvedValue({ ok: false, status: 409, current: 'voted' })
    recordedVote.mockResolvedValue({ by: 'Bastien Montclar', at: '2026-11-27T10:04:00.000Z' })
    await render()
    await choose(0, 'Pour')
    await choose(1, 'Pour')
    await click(confirmButton())
    await typeCode('123456')
    await click(confirmButton())
    expect(recordedVote).toHaveBeenCalledWith(C, SC)
    expect(host.textContent).toContain(t('inv.cons.race.title', 'fr'))
    expect(host.textContent).toContain('Bastien Montclar')
    expect(host.textContent).toContain('11:04')
    const see = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === t('inv.cons.race.see', 'fr'),
    ) as HTMLButtonElement
    expect(confirmButton()).toBeUndefined()
    await click(see)
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('the hour’s codes spent: said in the box, no code field; closed in between: the page reread', async () => {
    askVoteCode.mockResolvedValueOnce({ ok: false, status: 429 })
    await render()
    await choose(0, 'Pour')
    await choose(1, 'Pour')
    await click(confirmButton())
    expect(host.textContent).toContain(t('inv.cons.code.hour.title', 'fr'))
    expect(host.querySelector('input')).toBeNull()
    expect(confirmButton().getAttribute('aria-disabled')).toBe('true')
    act(() => root?.unmount())
    askVoteCode.mockResolvedValueOnce({ ok: false, status: 409, current: 'closed' })
    await render()
    await choose(0, 'Pour')
    await choose(1, 'Pour')
    await click(confirmButton())
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(host.querySelector('input')).toBeNull()
  })

  it('a vote confirmed meanwhile by someone unread: the page reread (10 a), no state of its own', async () => {
    askVoteCode.mockResolvedValue({ ok: true, to: 'd•••••@example.test' })
    castVote.mockResolvedValue({ ok: false, status: 409, current: 'voted' })
    recordedVote.mockResolvedValue(null)
    await render()
    await choose(0, 'Pour')
    await choose(1, 'Pour')
    await click(confirmButton())
    await typeCode('123456')
    await click(confirmButton())
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(host.textContent?.includes(t('inv.cons.race.title', 'fr'))).toBe(false)
  })

  it('whom signs for no entity has no choice and no box (7 a)', async () => {
    await render({ canVote: false })
    expect(host.querySelector('[role="radiogroup"]')).toBeNull()
    expect(confirmButton()).toBeUndefined()
  })
})

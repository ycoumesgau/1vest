// @vitest-environment happy-dom
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StaffSettings } from '../../../lib/account'
import type { SettingsAnswer } from './actions'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const { NotificationTable } = await import('./settings')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const CATEGORIES = ['tasks', 'reminders', 'responses', 'operations', 'security'] as const
const initial: StaffSettings = {
  categories: CATEGORIES.map((category) => ({
    category,
    inApp: true,
    email: category !== 'responses' && category !== 'operations',
    locked: category === 'security',
  })),
}
const texts = {
  caption: 'Ce que vous recevez',
  captionBody: 'Chaque case s’enregistre.',
  category: 'Catégorie',
  inApp: 'Dans l’espace',
  email: 'Par e-mail',
  inAppLower: 'dans l’espace',
  emailLower: 'par e-mail',
  box: '{{category}}, {{channel}}',
  categories: Object.fromEntries(CATEGORIES.map((c) => [c, { title: `T-${c}`, body: `B-${c}` }])),
  saved: 'Préférence enregistrée.',
  said: {
    emailOff: '{{category}} : plus d’e-mail.',
    emailOn: '{{category}} : par e-mail aussi.',
    inAppOff: '{{category}} : plus dans l’espace.',
    inAppOn: '{{category}} : dans l’espace aussi.',
  },
  notSaved: 'Ce changement n’est pas enregistré.',
  notSavedBody: 'La case revient à son état précédent.',
} as Parameters<typeof NotificationTable>[0]['texts']

let root: ReturnType<typeof createRoot> | null = null
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

async function draw(setChannel: (...a: unknown[]) => Promise<SettingsAnswer>) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(h(NotificationTable, { initial, texts, setChannel, locale: 'fr' }))
  })
  return host
}

const box = (host: HTMLElement, name: string) =>
  [...host.querySelectorAll<HTMLInputElement>('table input[type="checkbox"]')].find(
    (input) => input.closest('label')?.textContent === name,
  ) as HTMLInputElement

describe('BO-10 « Ce que vous recevez » (D3 v238, #1244)', () => {
  it('saves a box alone and says what changed, by its category', async () => {
    const setChannel = vi.fn(
      async (): Promise<SettingsAnswer> => ({
        ok: true,
        settings: {
          categories: initial.categories.map((c) =>
            c.category === 'reminders' ? { ...c, email: false } : c,
          ),
        },
      }),
    )
    const host = await draw(setChannel)
    await act(async () => box(host, 'T-reminders, par e-mail').click())
    expect(setChannel).toHaveBeenCalledWith('reminders', 'email', false)
    expect(box(host, 'T-reminders, par e-mail').checked).toBe(false)
    expect(document.body.textContent?.includes('T-reminders : plus d’e-mail.')).toBe(true)
    expect(host.querySelector('[role="alert"]')).toBe(null)
  })

  it('puts the box back and says so at the head when `core` refuses', async () => {
    const host = await draw(async () => ({ ok: false }))
    await act(async () => box(host, 'T-tasks, dans l’espace').click())
    expect(box(host, 'T-tasks, dans l’espace').checked).toBe(true)
    expect(host.textContent?.includes('Ce changement n’est pas enregistré.')).toBe(true)
  })

  it('keeps security ticked and locked on both channels', async () => {
    const host = await draw(async () => ({ ok: false }))
    const locked = ['T-security, dans l’espace', 'T-security, par e-mail'].map((n) => box(host, n))
    expect(locked.map((b) => [b.checked, b.disabled])).toEqual([
      [true, true],
      [true, true],
    ])
  })
})

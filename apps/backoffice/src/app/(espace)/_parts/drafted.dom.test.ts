// @vitest-environment happy-dom
import { type MessageKey, t } from '@1vest/i18n'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The person's answers go to `core` through these server actions: stood in for, each call kept.
const calls: string[] = []
let answer: 'done' | 'decided' | 'failed' = 'done'
vi.mock('../copilot-actions', () => ({
  takeDraft: async (id: string) => {
    calls.push(`take:${id}`)
    return answer
  },
  dismissDraft: async (id: string) => {
    calls.push(`dismiss:${id}`)
    return answer
  },
}))

const { DraftedMessage } = await import('./drafted')
const { SendWhenReady } = await import('./client')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const DRAFT = {
  id: '11111111-2222-4333-8444-555555555555',
  message: 'Bonjour, merci de confirmer votre adresse dans votre espace.',
  source: 'Rédigé à partir de la ligne 12 du contrôle. Rien n’est envoyé sans vous.',
}
const say = (key: string) => t(key as MessageKey, 'fr') as string
// The shipped texts, so that a word changed in a key shows here.
const WORDS = {
  title: say('bo.copilot.draft.title'),
  take: say('bo.copilot.draft.take'),
  dismiss: say('bo.copilot.draft.dismiss'),
  failed: say('bo.copilot.draft.failed'),
  dismissed: say('bo.copilot.draft.dismissed'),
  taken: say('bo.copilot.draft.taken'),
  stale: { title: say('bo.copilot.draft.stale.title'), text: say('bo.copilot.draft.stale.text') },
}

let root: ReturnType<typeof createRoot> | null = null
beforeEach(() => {
  calls.length = 0
  answer = 'done'
})
afterEach(() => {
  act(() => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

async function mount(draft: typeof DRAFT | 'stale' | null) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      h(
        'form',
        null,
        h(DraftedMessage, {
          name: 'message',
          label: 'Message',
          placeholder: 'Votre message au destinataire',
          rows: 6,
          draft,
          words: WORDS,
          locale: 'fr',
        }),
        h(SendWhenReady, {
          id: 'why',
          label: 'Envoyer la demande',
          needs: [{ name: 'message', missing: 'Il manque le message.' }],
        }),
      ),
    )
  })
}

const field = () => document.querySelector('textarea[name="message"]') as HTMLTextAreaElement
const send = () => document.querySelector('button[type="submit"]') as HTMLButtonElement
const button = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text) as
    | HTMLButtonElement
    | undefined
const type = async (text: string) => {
  await act(async () => {
    const area = field()
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
    set?.call(area, text)
    area.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const click = async (text: string) => {
  await act(async () => {
    button(text)?.click()
  })
}

describe('BO-24: the copilot’s draft under the message (D3 v145 BO-24-demande)', () => {
  it('shows the draft, marked as the copilot’s, and leaves the field empty until taken up', async () => {
    await mount(DRAFT)
    expect(field().value).toBe('')
    expect(document.querySelector('.iv-proposal .iv-aitag') !== null).toBe(true)
    expect(document.body.textContent?.includes(WORDS.title)).toBe(true)
    expect(document.body.textContent?.includes(DRAFT.source)).toBe(true)
    expect(send().getAttribute('aria-disabled')).toBe('true')
    expect(calls).toEqual([])
    // Still offered, the draft goes with the form: a request sent now dismisses it.
    expect((document.querySelector('input[name="draft"]') as HTMLInputElement)?.value).toBe(
      DRAFT.id,
    )
  })

  it('« Reprendre ce brouillon » logs it, puts the message in the field and lets the form send', async () => {
    await mount(DRAFT)
    await click(WORDS.take)
    expect(calls).toEqual([`take:${DRAFT.id}`])
    expect(field().value).toBe(DRAFT.message)
    expect(document.querySelector('.iv-proposal') === null).toBe(true)
    expect(document.querySelector('input[name="draft"]') === null).toBe(true)
    expect(send().getAttribute('aria-disabled')).toBe(null)
  })

  it('« Écarter » logs it and leaves the field as it is', async () => {
    await mount(DRAFT)
    await click(WORDS.dismiss)
    expect(calls).toEqual([`dismiss:${DRAFT.id}`])
    expect(field().value).toBe('')
    expect(document.querySelector('.iv-proposal') === null).toBe(true)
  })

  it('a choice `core` refused keeps the draft, says so, and fills nothing', async () => {
    answer = 'failed'
    await mount(DRAFT)
    await click(WORDS.take)
    expect(field().value).toBe('')
    expect(document.querySelector('.iv-proposal') !== null).toBe(true)
    expect(document.body.textContent?.includes(WORDS.failed)).toBe(true)
  })

  it('without a draft, the plain message field', async () => {
    await mount(null)
    expect(document.querySelector('.iv-proposal') === null).toBe(true)
    expect(field() !== null).toBe(true)
  })

  it('after « Reprendre », the help stays under the message through edits, and goes with it (D3 v149, 5; v150, 3)', async () => {
    await mount(DRAFT)
    await click(WORDS.take)
    const help = () => document.querySelector('.iv-field__help')?.textContent ?? null
    expect(help()).toBe(WORDS.taken)
    expect(field().getAttribute('aria-describedby') !== null).toBe(true)
    await type('Bonjour, merci.')
    expect(help()).toBe(WORDS.taken)
    await type('')
    expect(help()).toBe(null)
    await type('Bonjour')
    expect(help()).toBe(null)
  })

  it('after « Écarter », a line in the box’s place (D3 v149, 4)', async () => {
    await mount(DRAFT)
    await click(WORDS.dismiss)
    const line = document.querySelector('.bo-propdone')
    expect(line?.textContent).toBe('Brouillon du copilote écarté. Il n’est plus proposé.')
    // The focus of the « Écarter » it replaced moves to it.
    expect(document.activeElement === line).toBe(true)
    expect(document.querySelector('.iv-field__help') === null).toBe(true)
  })

  it('a refusal shows its line between the message and the source, both buttons kept (D3 v149, 6)', async () => {
    answer = 'failed'
    await mount(DRAFT)
    await click(WORDS.dismiss)
    const card = document.querySelector('.iv-proposal') as HTMLElement
    const parts = [...card.children].map((c) => c.className)
    expect(parts).toEqual([
      'iv-proposal__head',
      '',
      'iv-field__error',
      'iv-proposal__src',
      'iv-proposal__actions',
    ])
    expect(card.querySelector('[role="alert"]')?.textContent).toBe(WORDS.failed)
    expect(card.querySelector('.iv-proposal__src')?.textContent).toBe(DRAFT.source)
    expect(button(WORDS.take) !== undefined && button(WORDS.dismiss) !== undefined).toBe(true)
    expect(document.querySelector('.bo-propdone') === null).toBe(true)
    answer = 'done'
    await click(WORDS.take)
    expect(document.querySelector('[role="alert"]') === null).toBe(true)
    expect(field().value).toBe(DRAFT.message)
  })

  it('a draft no longer offered opens the request empty, under its banner (D3 v149, 7)', async () => {
    await mount('stale')
    const banner = document.querySelector('.iv-banner[role="status"]')
    expect(banner?.querySelector('b')?.textContent).toBe(WORDS.stale.title)
    expect(banner?.textContent?.includes(WORDS.stale.text)).toBe(true)
    expect(field().value).toBe('')
    expect(document.querySelector('.iv-proposal') === null).toBe(true)
    expect(document.querySelector('input[name="draft"]') === null).toBe(true)
  })

  it('a draft decided elsewhere meanwhile: the request empties under the banner, not « Réessayez » (v149, 6 to 7)', async () => {
    answer = 'decided'
    await mount(DRAFT)
    await click(WORDS.take)
    expect(document.querySelector('.iv-banner[role="status"] b')?.textContent).toBe(
      'Le brouillon du copilote n’est plus proposé',
    )
    expect(field().value).toBe('')
    expect(document.querySelector('.iv-proposal') === null).toBe(true)
    expect(document.querySelector('[role="alert"]') === null).toBe(true)
    expect(document.querySelector('input[name="draft"]') === null).toBe(true)
  })

  it('a second click while the first runs calls `core` once', async () => {
    await mount(DRAFT)
    await act(async () => {
      button(WORDS.dismiss)?.click()
      button(WORDS.dismiss)?.click()
    })
    expect(calls).toEqual([`dismiss:${DRAFT.id}`])
  })
})

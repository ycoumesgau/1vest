// D0 v124 in a DOM (happy-dom), read against `ChatPanel-tour` (#870): the waiting bubble that
// says what Claire is doing, its line after 30 seconds, no name under the words already come;
// « Envoyer » disabled during a turn, described by the line under the field, Enter sending
// nothing, the field and « Dicter » still there, no suggestion offered.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type ChatMessage, ChatPanel } from './business/assistant'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
})
function mount(node: ReactNode) {
  document.body.innerHTML = '<div class="iv-app"></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)
const text = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/[  ]/g, ' ')

const question: ChatMessage = { id: 'q', from: 'user', text: 'Quelle part dans la santé ?' }

const panel = (messages: ChatMessage[], extra: Partial<Parameters<typeof ChatPanel>[0]> = {}) => (
  <ChatPanel
    messages={messages}
    input={{ value: 'Et dans la technologie ?', onChange: () => {} }}
    onSend={() => {}}
    onDictate={() => {}}
    suggestions={['Et mes documents ?']}
    locale="fr"
    {...extra}
  />
)

describe('ChatPanel during a turn (D0 v124)', () => {
  it('says what Claire is doing in a polite status bubble, with her name, then the late line', () => {
    mount(
      panel([
        question,
        { id: 't', from: 'ai', typing: true, step: 'Je consulte votre portefeuille…' },
      ]),
    )
    const bubble = q('.iv-bubble.iv-bubble--ai.iv-bubble--turn')
    expect(bubble?.getAttribute('role')).toBe('status')
    expect(Boolean(bubble?.querySelector('.iv-bubble__by'))).toBe(true)
    const step = bubble?.querySelector('p.iv-bubble__step')
    expect(text(step)).toBe('Je consulte votre portefeuille…')
    expect(step?.querySelector('.iv-typing')?.getAttribute('aria-hidden')).toBe('true')
    // The visible line is what is read: no second, hidden sentence.
    expect(bubble?.querySelector('.iv-sr')).toBeNull()
    expect(bubble?.querySelector('.iv-bubble__late')).toBeNull()
    act(() =>
      root?.render(
        panel([
          question,
          {
            id: 't',
            from: 'ai',
            typing: true,
            step: 'Je consulte votre portefeuille…',
            late: 'Cela prend un peu plus de temps que d’habitude.',
          },
        ]),
      ),
    )
    expect(text(q('.iv-bubble--turn p.iv-bubble__late'))).toBe(
      'Cela prend un peu plus de temps que d’habitude.',
    )
  })

  it('draws no name above the line under words already come', () => {
    mount(
      panel([
        question,
        { id: 'a', from: 'ai', paragraphs: ['Au 30/09/2026, environ 22 %'] },
        { id: 't', from: 'ai', typing: true, step: 'Je rédige ma réponse…', continued: true },
      ]),
    )
    const bubble = q('.iv-bubble--turn')
    expect(bubble?.querySelector('.iv-bubble__by')).toBeNull()
    expect(text(bubble)).toBe('Je rédige ma réponse…')
  })

  it('keeps the bubble of before v124 when no step is given', () => {
    mount(panel([question, { id: 't', from: 'ai', typing: true }]))
    expect(q('.iv-bubble--turn')).toBeNull()
    expect(text(q('.iv-bubble--ai[role="status"] .iv-sr'))).toBe('L’assistante prépare sa réponse')
  })

  it('disables « Envoyer », described by the line under the field; the field and « Dicter » stay', () => {
    const onSend = vi.fn()
    mount(panel([question], { answering: true, onSend }))
    const send = q<HTMLButtonElement>('.iv-chat__composer button[type="submit"]')
    expect(send?.disabled).toBe(true)
    const wait = q('p.iv-chat__wait')
    expect(text(wait)).toBe(
      'Claire termine sa réponse. Vous pourrez envoyer votre question ensuite.',
    )
    const id = wait?.id ?? ''
    expect(id.length > 0).toBe(true)
    expect(send?.getAttribute('aria-describedby')).toBe(id)
    // Under the field, before R11.
    expect(wait?.previousElementSibling?.classList.contains('iv-chat__composer')).toBe(true)
    expect(wait?.nextElementSibling?.classList.contains('iv-chat__ai')).toBe(true)
    const field = q<HTMLInputElement>('.iv-chat__composer input')
    expect(field?.disabled).toBe(false)
    expect(field?.value).toBe('Et dans la technologie ?')
    expect(q<HTMLButtonElement>('button[aria-label="Dicter"]')?.disabled).toBe(false)
    // Enter submits the form: nothing is sent.
    act(() => q<HTMLFormElement>('form.iv-chat__composer')?.requestSubmit())
    expect(onSend).not.toHaveBeenCalled()
    expect(q('.iv-suggest')).toBeNull()
  })

  it('sends nothing on Enter in a dictated text during a turn', () => {
    const onSend = vi.fn()
    mount(
      panel([question], {
        answering: true,
        onSend,
        input: { value: 'Texte dicté', onChange: () => {}, dictated: true },
      }),
    )
    const area = q<HTMLTextAreaElement>('.iv-chat__composer textarea')
    act(() => {
      area?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(onSend).not.toHaveBeenCalled()
  })

  it('sends again once the turn has ended, with no line under the field', () => {
    const onSend = vi.fn()
    mount(panel([question], { onSend }))
    const send = q<HTMLButtonElement>('.iv-chat__composer button[type="submit"]')
    expect(send?.disabled).toBe(false)
    expect(send?.hasAttribute('aria-describedby')).toBe(false)
    expect(q('.iv-chat__wait')).toBeNull()
    expect(Boolean(q('.iv-suggest'))).toBe(true)
    act(() => q<HTMLFormElement>('form.iv-chat__composer')?.requestSubmit())
    expect(onSend).toHaveBeenCalledTimes(1)
  })

  it('gives the focus back to the field after a send from « Envoyer »', () => {
    mount(panel([question], { onSend: () => {} }))
    const send = q<HTMLButtonElement>('.iv-chat__composer button[type="submit"]')
    act(() => send?.focus())
    act(() => q<HTMLFormElement>('form.iv-chat__composer')?.requestSubmit(send ?? undefined))
    expect(document.activeElement === q('.iv-chat__composer input')).toBe(true)
  })

  it('reads each change of the bubble alone, not her name again', () => {
    mount(panel([question, { id: 't', from: 'ai', typing: true, step: 'Je lis votre question…' }]))
    expect(q('.iv-bubble--turn')?.getAttribute('aria-atomic')).toBe('false')
  })

  it('draws no line under the field when the day’s cap holds it off', () => {
    mount(panel([question], { answering: true, capped: <p>Limite du jour atteinte.</p> }))
    expect(q('.iv-chat__wait')).toBeNull()
    const send = q<HTMLButtonElement>('.iv-chat__composer button[type="submit"]')
    expect(send?.hasAttribute('aria-describedby')).toBe(false)
  })

  it('reads in English', () => {
    mount(panel([question], { answering: true, locale: 'en' }))
    expect(text(q('.iv-chat__wait'))).toBe(
      'Claire is finishing her answer. You can send your question afterwards.',
    )
  })
})

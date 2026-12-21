// D0 v116 (#722, #734): a dictation refused in the mobile app. The field's sentence names the
// phone's settings and offers « Ouvrir les réglages », or, the system able to ask again, says to
// touch the microphone; back from the settings, the microphone allowed, the message goes and the
// kit says so, nothing starting. The chat's banner follows the same rule.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DictationProvider, TextArea } from './app/textarea'
import { ChatPanel } from './business/assistant'
import type { DictationEngine, DictationEvents, MicRefusal } from './dictation'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLElement
beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host.remove()
})

function fakeEngine() {
  const state: { on?: DictationEvents; starts: number } = { starts: 0 }
  const engine: DictationEngine = (on) => {
    state.on = on
    state.starts += 1
    return () => undefined
  }
  return { engine, state }
}

const show = (node: React.ReactNode) => act(() => root?.render(node))
const mic = () => host.querySelector('button.iv-dictate') as HTMLButtonElement
const error = () => host.querySelector('p.iv-dictate__error')?.textContent ?? null
const status = () => host.querySelector('.iv-textarea [role="status"]')?.textContent
const fix = () => host.querySelector<HTMLButtonElement>('p.iv-dictate__fix button')
const APP =
  'Le micro n’est pas autorisé pour l’application. Autorisez-le dans les réglages du téléphone, ou tapez le texte.'
const ASK =
  'Le micro n’est pas autorisé. Touchez le micro pour le demander à nouveau, ou tapez le texte.'

describe('TextArea, the microphone refused in the mobile app (D0 v116)', () => {
  it('names the phone’s settings and offers « Ouvrir les réglages », which the portal opens', () => {
    const { engine, state } = fakeEngine()
    const refusal: MicRefusal = { place: 'app', canAsk: false, onOpenSettings: vi.fn() }
    show(<TextArea label="Votre réponse" dictation={engine} micRefusal={refusal} locale="fr" />)
    act(() => mic().click())
    act(() => state.on?.failed('refused'))
    expect(error()).toBe(APP)
    expect(status()).toBe(APP)
    expect(fix()?.textContent).toBe('Ouvrir les réglages')
    expect(fix()?.className.includes('iv-button--secondary')).toBe(true)
    expect(fix()?.querySelector('.iv-i') === null).toBe(false)
    act(() => fix()?.click())
    expect(refusal.onOpenSettings).toHaveBeenCalledOnce()
    // Another failure is not the phone's: its own sentence, no button.
    act(() => mic().click())
    act(() => state.on?.failed('missing'))
    expect(error()).toBe('Aucun micro trouvé. Branchez-en un, ou tapez le texte.')
    expect(fix()).toBe(null)
  })

  it('lets a field’s own prop win over the provider’s', () => {
    const { engine, state } = fakeEngine()
    const shared: MicRefusal = { place: 'app', canAsk: false, onOpenSettings: () => undefined }
    show(
      <DictationProvider engine={engine} micRefusal={shared}>
        <TextArea label="Votre réponse" micRefusal={{ ...shared, canAsk: true }} locale="fr" />
      </DictationProvider>,
    )
    act(() => mic().click())
    act(() => state.on?.failed('refused'))
    expect(error()).toBe(ASK)
    expect(fix()).toBe(null)
  })

  it('says to touch the microphone again where the system can still ask, with no button', () => {
    const { engine, state } = fakeEngine()
    show(
      <TextArea
        label="Votre réponse"
        dictation={engine}
        micRefusal={{ place: 'app', canAsk: true, onOpenSettings: () => undefined }}
        locale="fr"
      />,
    )
    act(() => mic().click())
    act(() => state.on?.failed('refused'))
    expect(error()).toBe(ASK)
    expect(fix()).toBe(null)
  })

  it('keeps the browser’s sentence without it, a phone’s browser included', () => {
    const { engine, state } = fakeEngine()
    show(<TextArea label="Votre réponse" dictation={engine} locale="fr" />)
    act(() => mic().click())
    act(() => state.on?.failed('refused'))
    expect(error()?.includes('navigateur')).toBe(true)
    expect(fix()).toBe(null)
  })

  it('back from the settings, allowed: the message goes, said once, and nothing starts', () => {
    const { engine, state } = fakeEngine()
    const refusal: MicRefusal = { place: 'app', canAsk: false, onOpenSettings: () => undefined }
    const field = (r?: MicRefusal) => (
      <DictationProvider engine={engine} {...(r ? { micRefusal: r } : {})}>
        <TextArea label="Votre réponse" locale="fr" />
      </DictationProvider>
    )
    show(field(refusal))
    act(() => mic().click())
    act(() => state.on?.failed('refused'))
    expect(error()).toBe(APP)
    show(field())
    expect(error()).toBe(null)
    expect(fix()).toBe(null)
    expect(status()).toBe('Micro autorisé. Touchez-le pour dicter.')
    expect(state.starts).toBe(1)
    expect(host.querySelector('.iv-input--dictating')).toBe(null)
    // Absent without a refusal before: nothing said.
    act(() => root?.unmount())
    root = createRoot(host)
    show(field(refusal))
    show(field())
    expect(status()).toBe('')
  })
})

describe('ChatPanel’s banner in the mobile app (D0 v116)', () => {
  const pane = (more: Partial<Parameters<typeof ChatPanel>[0]> = {}) => (
    <ChatPanel
      messages={[]}
      input={{ value: '', onChange: () => undefined }}
      onSend={() => undefined}
      photo="/claire.png"
      locale="fr"
      {...more}
    />
  )
  const chatStatus = () =>
    host.querySelector('.iv-chat [role="status"]:not(.iv-bubble)')?.textContent
  const banner = () => host.querySelector('.iv-chat__notice .iv-banner__body')?.textContent
  const settings = () =>
    [...host.querySelectorAll<HTMLButtonElement>('.iv-chat__notice button')].find(
      (b) => b.textContent === 'Ouvrir les réglages',
    )

  it('offers « Ouvrir les réglages » as the banner’s action, and says the microphone allowed', () => {
    const onOpenSettings = vi.fn()
    const onDismiss = vi.fn()
    const refusal: MicRefusal = { place: 'app', canAsk: false, onOpenSettings }
    show(pane({ micRefused: { onDismiss }, micRefusal: refusal }))
    expect(
      host
        .querySelector('.iv-chat__notice .iv-banner__body')
        ?.textContent?.includes('réglages de votre téléphone'),
    ).toBe(true)
    expect(settings()?.closest('.iv-banner__actions') === null).toBe(false)
    act(() => settings()?.click())
    expect(onOpenSettings).toHaveBeenCalledOnce()
    show(pane({ micRefused: { onDismiss }, micRefusal: { ...refusal, canAsk: true } }))
    expect(settings()).toBeUndefined()
    expect(banner()?.includes(ASK)).toBe(true)
    // The prop goes while its banner shows: the portal read the microphone allowed.
    show(pane({ micRefused: { onDismiss } }))
    expect(chatStatus()).toBe('Micro autorisé. Touchez-le pour dicter.')
    // Refused again: said no longer.
    show(pane({ micRefused: { onDismiss }, micRefusal: refusal }))
    expect(chatStatus()).toBe('')
  })

  it('says nothing when the prop goes without its banner, and stops saying it at a dictation', () => {
    const refusal: MicRefusal = { place: 'app', canAsk: false, onOpenSettings: () => undefined }
    show(pane({ micRefusal: refusal }))
    show(pane())
    expect(chatStatus()).toBe('')
    show(pane({ micRefused: { onDismiss: () => undefined }, micRefusal: refusal }))
    show(pane({ micRefused: { onDismiss: () => undefined } }))
    expect(chatStatus()).toBe('Micro autorisé. Touchez-le pour dicter.')
    const dictation = { onCancel: () => undefined, onFinish: () => undefined }
    show(pane({ dictation }))
    show(pane())
    expect(chatStatus()).toBe('')
    // A text given as dictated, the dictation not shown by the kit, stops it as well.
    show(pane({ micRefused: { onDismiss: () => undefined }, micRefusal: refusal }))
    show(pane({ micRefused: { onDismiss: () => undefined } }))
    expect(chatStatus()).toBe('Micro autorisé. Touchez-le pour dicter.')
    show(pane({ input: { value: 'Bonjour', onChange: () => undefined, dictated: true } }))
    expect(chatStatus()).toBe('Texte dicté, à relire avant l’envoi')
    show(pane())
    expect(chatStatus()).toBe('')
  })
})

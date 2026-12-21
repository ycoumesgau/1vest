// The pieces of D0 v52 in a DOM (happy-dom): the assistant out of its page, the dictation, the
// toast of a status that changed, the firm in the side menu, read against D0's previews.
import { act, type ReactNode, useState } from 'react'
import { createPortal } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Toast, Toasts } from './app/feedback'
import {
  AssistantCompanion,
  type ChatMessage,
  ChatPanel,
  type CompanionForm,
  VideoFrame,
} from './business/assistant'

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
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}
const q = <T extends Element = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector) as T
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const nbsp = (value: string | null | undefined) => (value ?? '').replace(/[  ]/g, ' ')
const key = (target: Element, name: string, shiftKey = false) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true }))
  })
const labels = (selector: string) =>
  all(selector).map((b) => nbsp(b.getAttribute('aria-label') ?? b.textContent))

const messages: ChatMessage[] = [
  { id: 'u', from: 'user', text: 'Quelle part de mon portefeuille est investie dans la santé ?' },
  { id: 'a', from: 'ai', paragraphs: ['Environ 22 %.'] },
]

function ToastsPage() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button type="button" id="toggle" onClick={() => setOpen((was) => !was)} />
      <Toasts />
      {open && <AssistantCompanion form="mini" mini={{ onOpen: () => {}, onClose: () => {} }} />}
    </>
  )
}

function CompanionPage({
  start = 'chat' as CompanionForm,
  hint,
}: {
  start?: CompanionForm
  hint?: 'new' | 'ended'
}) {
  const [form, setForm] = useState<CompanionForm | undefined>(start)
  return (
    <div className="iv-app">
      <main tabIndex={-1}>
        <button type="button" id="ask" onClick={() => setForm('chat')} />
        <button type="button" id="video" onClick={() => setForm('video')} />
      </main>
      {form && (
        <AssistantCompanion
          form={form}
          photo="/claire.png"
          mini={{ hint, onOpen: () => setForm('chat'), onClose: () => setForm(undefined) }}
          chat={
            <ChatPanel
              float={{ onReduce: () => setForm('mini') }}
              messages={messages}
              input={{ value: '', onChange: () => undefined }}
              onSend={() => undefined}
              onClose={() => setForm(undefined)}
            />
          }
          video={
            <VideoFrame
              mini={{ onWrite: () => setForm('chat'), onExpand: () => undefined }}
              state="listening"
              photo="/light.png"
              onToggleMute={() => undefined}
              onEnd={() => setForm('mini')}
            />
          }
        />
      )}
    </div>
  )
}

function Opener() {
  const [open, setOpen] = useState(false)
  return (
    <div className="iv-app">
      <main tabIndex={-1}>
        <button type="button" id="ask" onClick={() => setOpen(true)} />
      </main>
      {open && (
        <AssistantCompanion
          form="mini"
          mini={{ onOpen: () => {}, onClose: () => setOpen(false) }}
        />
      )}
    </div>
  )
}

describe('The toast of a status that changed, and its place beside the assistant (D0 v52)', () => {
  it('a title, then a line; « Voir » and « Fermer » together', () => {
    const see = vi.fn()
    const close = vi.fn()
    mount(
      <Toast
        icon="check-circle"
        title="Votre souscription est validée"
        action={{ label: 'Voir', onClick: see }}
        onClose={close}
      >
        {'Les instructions de paiement sont disponibles.'}
      </Toast>,
    )
    expect(q('.iv-toast__msg').innerHTML).toBe(
      '<b>Votre souscription est validée</b><span>Les instructions de paiement sont disponibles.</span>',
    )
    expect(labels('.iv-toast button')).toEqual(['Voir', 'Fermer'])
    act(() => q<HTMLButtonElement>('.iv-toast__action').click())
    act(() => q<HTMLButtonElement>('.iv-toast .iv-iconbtn').click())
    expect([see.mock.calls.length, close.mock.calls.length]).toEqual([1, 1])
    // A title alone holds no empty line.
    act(() => root?.render(<Toast title="Votre paiement est reçu" />))
    expect(q('.iv-toast__msg').innerHTML).toBe('<b>Votre paiement est reçu</b>')
  })

  it('the toasts go beside while the assistant is shown, and come back once it is closed', () => {
    mount(<ToastsPage />)
    expect(q('.iv-toasts').className).toBe('iv-toasts iv-toasts--beside')
    act(() => q<HTMLButtonElement>('#toggle').click())
    expect(q('.iv-toasts').className).toBe('iv-toasts')
  })
})

describe('A toast’s type', () => {
  it('a toast says something, a title or a line', () => {
    // @ts-expect-error: a toast says something, a title or a line.
    const empty = <Toast />
    expect(empty.type).toBe(Toast)
  })
})

describe('ChatPanel: the floating pane and the dictation (D0 v52)', () => {
  const pane = (more: Partial<Parameters<typeof ChatPanel>[0]> = {}) => (
    <ChatPanel
      messages={messages}
      input={{ value: '', onChange: () => undefined }}
      onSend={() => undefined}
      photo="/claire.png"
      {...more}
    />
  )

  it('follows a streamed answer as it grows, unless the person scrolled up to read (#446)', () => {
    const scrollTo = vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(() => undefined)
    try {
      const growing = (text: string): ChatMessage[] => [
        messages[0] as ChatMessage,
        { id: 'a', from: 'ai', paragraphs: [text] },
      ]
      mount(pane({ messages: growing('Environ') }))
      scrollTo.mockClear()
      act(() => root?.render(pane({ messages: growing('Environ 22 %') })))
      expect(scrollTo).toHaveBeenCalledTimes(1)
      // Scrolled up, far from the end: the log stays where the person reads.
      const log = q('.iv-chat__log')
      Object.defineProperty(log, 'scrollHeight', { value: 1000, configurable: true })
      Object.defineProperty(log, 'clientHeight', { value: 300, configurable: true })
      log.scrollTop = 100
      act(() => {
        log.dispatchEvent(new Event('scroll'))
      })
      scrollTo.mockClear()
      act(() => root?.render(pane({ messages: growing('Environ 22 %, à la dernière valeur') })))
      expect(scrollTo).toHaveBeenCalledTimes(0)
      // Back at the end, it follows again.
      log.scrollTop = 700
      act(() => {
        log.dispatchEvent(new Event('scroll'))
      })
      act(() => root?.render(pane({ messages: growing('Environ 22 %, à la dernière valeur.') })))
      expect(scrollTo).toHaveBeenCalledTimes(1)
      // A new answer while she reads above leaves her there; a message she sends brings her back.
      log.scrollTop = 100
      act(() => {
        log.dispatchEvent(new Event('scroll'))
      })
      scrollTo.mockClear()
      const read = growing('Environ 22 %, à la dernière valeur.')
      const typing: ChatMessage = { id: 't', from: 'ai', typing: true }
      act(() => root?.render(pane({ messages: [...read, typing] })))
      expect(scrollTo).toHaveBeenCalledTimes(0)
      const asked: ChatMessage = { id: 'u2', from: 'user', text: 'Et le DPI ?' }
      act(() => root?.render(pane({ messages: [...read, asked] })))
      expect(scrollTo).toHaveBeenCalledTimes(1)
    } finally {
      scrollTo.mockRestore()
    }
  })

  it('in the back office (D0 v84): no tools row, « Agrandir la conversation » in the head, a short R11', () => {
    const onExpand = vi.fn()
    mount(
      pane({
        float: { onReduce: () => undefined, onExpand, office: true },
        onClose: () => undefined,
      }),
    )
    expect(labels('.iv-chat__head button')).toEqual([
      'Agrandir la conversation',
      'Réduire l’assistante',
      'Fermer l’assistante',
    ])
    expect(document.querySelector('.iv-chat__tools')).toBe(null)
    expect(q('.iv-chat__ai').textContent).toBe('Mes réponses sont informatives.')
    act(() => all('.iv-chat__head button')[0]?.click())
    expect(onExpand).toHaveBeenCalledTimes(1)
  })

  it('the floating pane: a 32 px portrait, « Réduire » and « Fermer », then the tools; Escape minimises', () => {
    const onReduce = vi.fn()
    const onExpand = vi.fn()
    const onVideo = vi.fn()
    mount(pane({ float: { onReduce, onExpand }, onVideo, onClose: () => undefined }))
    expect(q('section.iv-chat').className).toBe('iv-chat iv-chat--float')
    expect(q('.iv-chat__head .iv-avatar').className).toBe(
      'iv-avatar iv-avatar--photo iv-avatar--sm',
    )
    expect(q('.iv-chat__head img').getAttribute('width')).toBe('32')
    expect(labels('.iv-chat__head button')).toEqual(['Réduire l’assistante', 'Fermer l’assistante'])
    const tools = q('.iv-chat__head + .iv-chat__tools')
    expect(labels('.iv-chat__tools button')).toEqual(['Appel vidéo', 'Agrandir'])
    expect(tools.querySelector('.iv-chat__call')?.className).toBe(
      'iv-button iv-button--secondary iv-button--sm iv-chat__call',
    )
    expect(tools.querySelectorAll('.iv-button--tertiary')).toHaveLength(1)
    act(() => all('.iv-chat__tools button')[1]?.click())
    act(() => all('.iv-chat__tools button')[0]?.click())
    key(q('.iv-chat__composer input'), 'Escape')
    expect([onExpand, onVideo, onReduce].map((f) => f.mock.calls.length)).toEqual([1, 1, 1])
    // An Escape from a layer a message opened (portalled out of the pane) is that layer's.
    const layer = document.createElement('div')
    document.body.append(layer)
    const opened: ChatMessage[] = [
      {
        id: 'p',
        from: 'ai',
        paragraphs: [createPortal(<button type="button" id="in-layer" />, layer)],
      },
    ]
    act(() =>
      root?.render(pane({ messages: opened, float: { onReduce }, onClose: () => undefined })),
    )
    key(q('#in-layer'), 'Escape')
    expect(onReduce).toHaveBeenCalledOnce()
    // An Escape a control inside a message has already answered is that control's.
    const answered: ChatMessage[] = [
      {
        id: 'a',
        from: 'ai',
        paragraphs: [
          <input
            key="a"
            id="answered"
            onKeyDown={(event) => {
              if (event.key === 'Escape') event.preventDefault()
            }}
          />,
        ],
      },
    ]
    act(() =>
      root?.render(pane({ messages: answered, float: { onReduce }, onClose: () => undefined })),
    )
    key(q('#answered'), 'Escape')
    expect(onReduce).toHaveBeenCalledOnce()
    // Outside the companion, « Appel vidéo » stays in the head and Escape does nothing.
    act(() => root?.render(pane({ onVideo, onClose: () => undefined })))
    expect(document.querySelector('.iv-chat__tools')).toBeNull()
    expect(labels('.iv-chat__head button')).toEqual(['Appel vidéo', 'Fermer l’assistante'])
  })

  it('listening: the bars, « Je vous écoute… », « Annuler » and « Terminer »; the focus on « Terminer »', () => {
    const onCancel = vi.fn()
    const onFinish = vi.fn()
    mount(pane({ onDictate: () => undefined, float: { onReduce: () => undefined } }))
    // The region that says the state is there, empty, before the dictation starts.
    const said = q('.iv-chat__composer').previousElementSibling
    expect([said?.className, said?.getAttribute('role'), said?.textContent]).toEqual([
      'iv-sr',
      'status',
      '',
    ])
    q<HTMLButtonElement>('[aria-label="Dicter"]').focus()
    act(() =>
      root?.render(
        pane({ dictation: { onCancel, onFinish }, float: { onReduce: () => undefined } }),
      ),
    )
    const box = q('div.iv-chat__composer.iv-chat__composer--dictating')
    expect(box.querySelector('input, textarea, form')).toBeNull()
    expect(box.querySelectorAll('.iv-chat__level[aria-hidden="true"] > i')).toHaveLength(5)
    // The same region says it, once.
    expect(box.previousElementSibling).toBe(said)
    expect(said?.textContent).toBe('Dictée en cours')
    const heard = q('.iv-chat__heard')
    expect([heard.className, heard.textContent]).toEqual([
      'iv-chat__heard is-waiting',
      'Je vous écoute…',
    ])
    // The words heard are not announced one by one.
    expect(heard.closest('[role="status"], [aria-live]')).toBeNull()
    expect(labels('.iv-chat__composer--dictating > button')).toEqual(['Annuler', 'Terminer'])
    expect(document.activeElement?.textContent).toBe('Terminer')
    act(() =>
      root?.render(
        pane({
          dictation: { heard: 'Où en est ma', onCancel, onFinish },
          float: { onReduce: () => undefined },
        }),
      ),
    )
    expect([q('.iv-chat__heard').className, q('.iv-chat__heard').textContent]).toEqual([
      'iv-chat__heard',
      'Où en est ma',
    ])
    act(() => all('.iv-chat__composer--dictating > button')[1]?.click())
    act(() => all('.iv-chat__composer--dictating > button')[0]?.click())
    // Escape cancels the dictation, and does not minimise the pane.
    key(q('.iv-chat__heard'), 'Escape')
    expect([onFinish.mock.calls.length, onCancel.mock.calls.length]).toEqual([1, 2])
  })

  it('the dictated text: a textarea to read, the caret at its end; Enter sends, Shift+Enter does not', () => {
    const onSend = vi.fn()
    const text = 'Où en est ma souscription ?'
    mount(pane({ input: { value: text, onChange: () => undefined }, onSend }))
    act(() =>
      root?.render(
        pane({ input: { value: text, onChange: () => undefined, dictated: true }, onSend }),
      ),
    )
    const area = q<HTMLTextAreaElement>('.iv-chat__composer .iv-input.iv-chat__area > textarea')
    expect([area.getAttribute('rows'), area.getAttribute('aria-label')]).toEqual([
      '1',
      'Votre question',
    ])
    // It grows with the text: its height is the text's, measured again at each change; the
    // sheet's max-height stops it at five lines.
    Object.defineProperty(area, 'scrollHeight', { configurable: true, get: () => 84 })
    act(() =>
      root?.render(
        pane({ input: { value: `${text} Et`, onChange: () => undefined, dictated: true }, onSend }),
      ),
    )
    expect(area.style.height).toBe('84px')
    act(() =>
      root?.render(
        pane({ input: { value: text, onChange: () => undefined, dictated: true }, onSend }),
      ),
    )
    expect(q('.iv-chat__composer').previousElementSibling?.textContent).toBe(
      'Texte dicté, à relire avant l’envoi',
    )
    expect(document.activeElement).toBe(area)
    expect([area.selectionStart, area.selectionEnd]).toEqual([text.length, text.length])
    key(area, 'Enter', true)
    expect(onSend).not.toHaveBeenCalled()
    key(area, 'Enter')
    expect(onSend).toHaveBeenCalledOnce()
    // An empty text is not sent.
    act(() =>
      root?.render(
        pane({ input: { value: ' ', onChange: () => undefined, dictated: true }, onSend }),
      ),
    )
    key(q('textarea'), 'Enter')
    expect(onSend).toHaveBeenCalledOnce()
  })

  it('a refused microphone: a banner over the field, which stays usable; on a phone, its settings', () => {
    const onDismiss = vi.fn()
    mount(pane({ micRefused: { onDismiss } }))
    const notice = q('.iv-chat__notice')
    expect([notice.className, notice.getAttribute('role')]).toEqual([
      'iv-banner iv-chat__notice',
      'alert',
    ])
    expect(notice.nextElementSibling?.className).toBe('iv-chat__composer')
    expect(nbsp(notice.querySelector('.iv-banner__body')?.innerHTML)).toBe(
      '<b>Le micro n’est pas autorisé.</b>Autorisez-le dans les réglages de votre navigateur, ou écrivez votre question.',
    )
    expect(q<HTMLInputElement>('.iv-chat__composer input').disabled).toBe(false)
    expect(q('.iv-chat__notice button').getAttribute('aria-label')).toBe('Fermer le message')
    act(() => q<HTMLButtonElement>('.iv-chat__notice button').click())
    expect(onDismiss).toHaveBeenCalledOnce()
    // It goes as soon as the person writes.
    act(() => {
      const field = q<HTMLInputElement>('.iv-chat__composer input')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, 'O')
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(onDismiss).toHaveBeenCalledTimes(2)
    act(() => root?.render(pane({ micRefused: { device: 'phone', onDismiss } })))
    expect(
      nbsp(q('.iv-chat__notice .iv-banner__body').textContent).endsWith(
        'Autorisez-le dans les réglages de votre téléphone, ou écrivez votre question.',
      ),
    ).toBe(true)
  })
})

describe('ChatPanel past the day’s video cap (D1 v239 AssistantPlafondVideo)', () => {
  it('« Appel vidéo » off, and the invitation a note that writing is still there', () => {
    const panel = (videoCapped: boolean) => (
      <ChatPanel
        messages={[]}
        input={{ value: '', onChange: () => undefined }}
        onSend={() => undefined}
        onVideo={() => undefined}
        videoCapped={videoCapped}
        photo="/light.png"
      />
    )
    mount(panel(false))
    // Disabled, the kit's button keeps its focus: `aria-disabled`, and no click.
    expect(q('.iv-chat__call').getAttribute('aria-disabled')).toBeNull()
    expect(document.querySelector('.iv-chat__invite[role="note"]')).toBeNull()
    act(() => root?.render(panel(true)))
    expect(q('.iv-chat__call').getAttribute('aria-disabled')).toBe('true')
    expect(
      nbsp(q('.iv-chat__invite[role="note"]').textContent).includes(
        'Plus d’appel vidéo aujourd’hui',
      ),
    ).toBe(true)
  })
})

describe('VideoFrame as the companion’s bubble (D0 v52)', () => {
  it('Claire in her disc, her label and state beside, the captions, five buttons', () => {
    const onWrite = vi.fn()
    const onExpand = vi.fn()
    mount(
      <VideoFrame
        mini={{ onWrite, onExpand }}
        state="speaking"
        still="/navy.png"
        photo="/light.png"
        captions="Votre souscription est en cours de contrôle."
        showCaptions
        onToggleCaptions={() => undefined}
        muted={false}
        onToggleMute={() => undefined}
        onEnd={() => undefined}
      />,
    )
    const bubble = q('section.iv-video')
    expect(bubble.className).toBe('iv-video iv-video--captions iv-video--mini')
    expect(bubble.getAttribute('aria-label')).toBe('Session vidéo avec l’assistante')
    expect([...bubble.children].map((c) => c.className)).toEqual([
      'iv-video__feed',
      'iv-video__who',
      'iv-video__captions',
      'iv-video__bar',
    ])
    // The disc takes the light portrait, never the ink picture of the full size (D0 v76).
    expect(q('.iv-video__feed').style.backgroundImage).toBe('url("/light.png")')
    expect(nbsp(q('.iv-video__who').innerHTML)).toBe(
      '<span class="iv-video__label">Claire, assistante IA</span><span class="iv-video__state" role="status"><i></i>Parle</span>',
    )
    expect(labels('.iv-video__bar button')).toEqual([
      'Couper le micro',
      'Sous-titres',
      'Passer à l’écrit',
      'Agrandir la vidéo',
      'Terminer la session',
    ])
    act(() => all('.iv-video__bar button')[2]?.click())
    act(() => all('.iv-video__bar button')[3]?.click())
    expect([onWrite.mock.calls.length, onExpand.mock.calls.length]).toEqual([1, 1])
    // In the frame at full size, the state stays where it was, and no bubble's buttons.
    act(() =>
      root?.render(
        <VideoFrame
          state="speaking"
          still="/navy.png"
          photo="/light.png"
          onEnd={() => undefined}
        />,
      ),
    )
    expect(q('.iv-video__feed').style.backgroundImage).toBe('url("/navy.png")')
    expect(document.querySelector('.iv-video__who')).toBeNull()
    expect(labels('.iv-video__bar button')).toEqual(['Terminer la session'])
  })

  it('the bubble of the call’s states (D1 v239, v267): its own actions first, retry, writing, close, the time left', () => {
    const allowed = vi.fn()
    const retry = vi.fn()
    const write = vi.fn()
    const close = vi.fn()
    mount(
      <VideoFrame
        mini
        photo="/light.png"
        showCaptions
        captions="Le micro est bloqué."
        actions={[{ icon: 'mic', label: 'J’ai autorisé le micro', onClick: allowed }]}
        onRetry={retry}
        onWrite={write}
        writeLabel="continue"
        onClose={close}
        badge={{ text: '0:42', warning: true }}
        state="listening"
      />,
    )
    const bar = labels('.iv-video__bar button')
    expect(bar[0]).toBe('J’ai autorisé le micro')
    expect(bar.includes('Réessayer l’appel vidéo')).toBe(true)
    expect(bar.includes('Continuer par écrit')).toBe(true)
    expect(bar.includes('Fermer')).toBe(true)
    expect(q('.iv-video__who').textContent?.includes('0:42')).toBe(true)
    for (const button of all('.iv-video__bar button')) act(() => button.click())
    expect([allowed, retry, write, close].map((f) => f.mock.calls.length)).toEqual([1, 1, 1, 1])
  })

  it('at full size, a stage in place of the feed, and « Annuler l’appel » while connecting', () => {
    mount(
      <VideoFrame
        state="connecting"
        stage={{ spinner: true, title: 'Connexion à Claire…', text: 'Cela prend 10 à 20 s.' }}
        onEnd={() => undefined}
        endLabel="cancel"
      />,
    )
    expect(document.querySelector('.iv-video__stage .iv-spinner') !== null).toBe(true)
    expect(q('.iv-video__stage').textContent).toBe('Connexion à Claire…Cela prend 10 à 20 s.')
    expect(labels('.iv-video__bar button')).toEqual(['Annuler l’appel'])
  })

  it('ended in the bubble: no end screen, the bubble keeps its bar (the companion goes to its reduced form)', () => {
    mount(
      <VideoFrame
        mini={{ onWrite: () => undefined, onExpand: () => undefined }}
        state="ended"
        photo="/light.png"
        onEnd={() => undefined}
      />,
    )
    expect(q('.iv-video').classList.contains('iv-video--ended')).toBe(false)
    expect(document.querySelector('.iv-video__bar') !== null).toBe(true)
    expect(q('.iv-video__feed').style.backgroundImage).toBe('url("/light.png")')
  })

  it('a bubble given only the light portrait shows it in its disc (D0 v76)', () => {
    mount(
      <VideoFrame
        mini={{ onWrite: () => undefined, onExpand: () => undefined }}
        state="speaking"
        photo="/light.png"
        onEnd={() => undefined}
      />,
    )
    expect(q('.iv-video__feed').style.backgroundImage).toBe('url("/light.png")')
    expect(document.querySelector('.iv-video__stage')).toBeNull()
  })

  it('a bubble needs the light portrait, and never shows the ink picture in its disc (D0 v76)', () => {
    mount(
      // @ts-expect-error the bubble requires `photo`: a bubble without it has no design.
      <VideoFrame
        mini={{ onWrite: () => undefined, onExpand: () => undefined }}
        state="speaking"
        still="/navy.png"
        onEnd={() => undefined}
      />,
    )
    expect(document.querySelector('.iv-video__feed')).toBeNull()
  })
})

describe('AssistantCompanion (D0 v52)', () => {
  it('a region at the end of the app, no dialog: the page stays usable; the focus goes into each form', () => {
    mount(<CompanionPage start="mini" />)
    const app = q('.iv-app')
    const region = q('.iv-companion')
    expect(region.parentElement?.parentElement).toBe(app)
    expect(app.lastElementChild).toBe(region.parentElement)
    expect(region.className).toBe('iv-companion iv-anim-enter')
    expect([region.getAttribute('role'), document.querySelector('[inert], [aria-modal]')]).toEqual([
      null,
      null,
    ])
    // The reduced form: its button takes the focus.
    expect(document.activeElement).toBe(q('.iv-companion__open'))
    act(() => q<HTMLButtonElement>('.iv-companion__open').click())
    expect(document.activeElement).toBe(q('.iv-companion .iv-chat__composer input'))
    // From the pane, a minimise; then the bubble, focused on its microphone.
    key(q('.iv-chat__composer input'), 'Escape')
    expect(document.activeElement).toBe(q('.iv-companion__open'))
    act(() => q<HTMLButtonElement>('#video').click())
    expect(document.activeElement).toBe(q('.iv-video__bar button'))
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Couper le micro')
    // One form at a time.
    expect(region.children).toHaveLength(1)
  })

  it('the reduced form: Claire, the AI tag, its line announced; « Nouvelle réponse », « Appel terminé »', () => {
    mount(<CompanionPage start="mini" />)
    const open = q('button.iv-companion__open')
    expect(open.querySelector('.iv-avatar.iv-avatar--photo img')?.getAttribute('width')).toBe('40')
    expect(nbsp(open.querySelector('.iv-companion__name')?.textContent)).toBe('Claire IA')
    expect(open.querySelector('.iv-companion__name .iv-aitag')).not.toBeNull()
    const hint = q('.iv-companion__hint')
    expect([hint.className, hint.getAttribute('role'), hint.textContent]).toEqual([
      'iv-companion__hint',
      'status',
      'Reprendre la conversation',
    ])
    expect(labels('.iv-companion__mini > .iv-iconbtn')).toEqual(['Fermer l’assistante'])
    act(() => root?.render(<CompanionPage start="mini" hint="new" />))
    expect([q('.iv-companion__hint').className, q('.iv-companion__hint').textContent]).toEqual([
      'iv-companion__hint is-new',
      'Nouvelle réponse',
    ])
    act(() => root?.render(<CompanionPage start="mini" hint="ended" />))
    expect(q('.iv-companion__hint').textContent).toBe('Appel terminé')
  })

  it('closed, the focus goes back to what opened it, or else to the main content', () => {
    mount(<CompanionPage start="mini" />)
    act(() => root?.unmount())
    // Opened from a button of the page: the focus goes back there.
    mount(<Opener />)
    const ask = q<HTMLButtonElement>('#ask')
    ask.focus()
    act(() => ask.click())
    expect(document.activeElement).toBe(q('.iv-companion__open'))
    act(() => q<HTMLButtonElement>('.iv-companion__mini > .iv-iconbtn').click())
    expect(document.querySelector('.iv-companion')).toBeNull()
    expect(document.activeElement).toBe(ask)
    // Opened with nothing focused: the main content takes it.
    act(() => root?.unmount())
    mount(<CompanionPage start="mini" />)
    act(() => q<HTMLButtonElement>('.iv-companion__mini > .iv-iconbtn').click())
    expect(document.activeElement).toBe(q('main'))
    // Its layer goes with it.
    expect(document.querySelector('[data-iv-companion]')).toBeNull()
  })
})

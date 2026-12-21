// @vitest-environment happy-dom
// The conversation scrolled by the page on a phone (#483): the page keeps the conversation's end
// in view while the person is there, a sent message brings her back, an opened conversation shows
// its end, a new one stays where it starts, and nothing moves when the log scrolls itself.
// happy-dom lays nothing out: the positions are given. The layout itself was run in headless
// Chromium (iPhone 13 and SE, with the app's user agent and in the browser), not in iOS WebKit.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChatFollow, nearEnd, pageScroller, visibleBottom } from './chat-follow'

let root: Root | null = null
let chatBottom = 0
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
const to = vi.fn()

/** The page: the window 800 px high, the chat's bottom at `bottom`. */
const mount = (log: string, { scrolls = false, bottom = 800 } = {}) => {
  // happy-dom computes no default overflow: the log's, as assistante.css gives it, is written.
  document.body.innerHTML = `<div class="asst-chat"><section class="iv-chat"><div class="iv-chat__log" style="overflow-y: ${
    scrolls ? 'auto' : 'visible'
  }">${log}</div></section></div><div id="toasts"></div><div id="app"></div>`
  chatBottom = bottom
  const chat = document.querySelector('.iv-chat') as HTMLElement
  chat.getBoundingClientRect = () => ({ bottom: chatBottom }) as DOMRect
  chat.scrollIntoView = to as unknown as HTMLElement['scrollIntoView']
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
  root = createRoot(document.getElementById('app') as HTMLElement)
  act(() => root?.render(<ChatFollow />))
  return document.querySelector('.iv-chat__log') as HTMLElement
}
const add = (log: HTMLElement, from: 'user' | 'ai') => {
  const bubble = document.createElement('div')
  bubble.className = `iv-bubble iv-bubble--${from}`
  bubble.textContent = 'Message'
  log.append(bubble)
}
/** The person scrolls: the page's scroller tells it, without bubbling, as a body does. */
const scrollTo = (bottom: number) => {
  chatBottom = bottom
  pageScroller(document).dispatchEvent(new Event('scroll', { bubbles: false }))
}
const end = { block: 'end' }

/** An answer streamed into its paragraph: React sets the text node's value. */
const grow = { to: (_text: string) => {} }
function Answer() {
  const [text, setText] = useState('Une')
  grow.to = setText
  return <>{text}</>
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  to.mockClear()
  document.body.innerHTML = ''
  document.body.style.overflowY = ''
  document.documentElement.style.removeProperty('--iv-sticky-bottom')
})

describe('the conversation scrolled by the page', () => {
  it('opens a conversation at its end, and a toast elsewhere moves nothing', async () => {
    mount('<div class="iv-bubble iv-bubble--user">Bonjour</div>', { bottom: 2000 })
    expect(to).toHaveBeenCalledWith(end)
    to.mockClear()
    document.getElementById('toasts')?.append(document.createElement('p'))
    await flush()
    expect(to).not.toHaveBeenCalled()
  })

  it('leaves a new conversation where it starts, whatever changes around it', async () => {
    const log = mount('<div class="iv-bubble iv-bubble--ai">Bienvenue</div>', { bottom: 2000 })
    add(log, 'ai')
    const head = document.createElement('button')
    document.querySelector('.iv-chat')?.prepend(head)
    document.getElementById('toasts')?.append(document.createElement('p'))
    await flush()
    expect(to).not.toHaveBeenCalled()
  })

  it('brings the person back to the end when she sends a message', async () => {
    const log = mount('', { bottom: 2000 })
    add(log, 'user')
    await flush()
    expect(to).toHaveBeenCalledWith(end)
  })

  it('follows a streamed answer growing in its paragraph while she is at the end', async () => {
    const host = document.createElement('p')
    const log = mount('<div class="iv-bubble iv-bubble--user">Bonjour</div>', { bottom: 2000 })
    log.append(host)
    const answer = createRoot(host)
    act(() => answer.render(<Answer />))
    await flush()
    scrollTo(810)
    to.mockClear()
    act(() => grow.to('Une réponse plus longue'))
    await flush()
    expect(to).toHaveBeenCalledWith(end)
    act(() => answer.unmount())
  })

  it('stays where she scrolled up to read, until she sends a message', async () => {
    const log = mount('<div class="iv-bubble iv-bubble--user">Bonjour</div>', { bottom: 2000 })
    document.body.style.overflowY = 'auto'
    document.body.getBoundingClientRect = () => ({ bottom: 800 }) as DOMRect
    scrollTo(1400)
    to.mockClear()
    add(log, 'ai')
    await flush()
    expect(to).not.toHaveBeenCalled()
    add(log, 'user')
    await flush()
    expect(to).toHaveBeenCalledWith(end)
  })

  it('follows what comes after an opened conversation, before any scroll is told', async () => {
    const log = mount('<div class="iv-bubble iv-bubble--user">Bonjour</div>', { bottom: 2000 })
    to.mockClear()
    add(log, 'ai')
    await flush()
    expect(to).toHaveBeenCalledWith(end)
  })

  it('lets her read up while the answer to her message comes', async () => {
    const log = mount('', { bottom: 2000 })
    add(log, 'user')
    await flush()
    scrollTo(1400)
    to.mockClear()
    add(log, 'ai')
    await flush()
    expect(to).not.toHaveBeenCalled()
  })

  it('shows the end of another conversation opened from the list, wherever she was', async () => {
    const log = mount(
      '<div class="iv-bubble iv-bubble--user">A</div><div class="iv-bubble iv-bubble--user">B</div><div class="iv-bubble iv-bubble--user">C</div>',
      { bottom: 2000 },
    )
    scrollTo(1400)
    to.mockClear()
    log.innerHTML =
      '<div class="iv-bubble iv-bubble--user">D</div><div class="iv-bubble iv-bubble--ai">E</div><div class="iv-bubble iv-bubble--user">F</div>'
    await flush()
    expect(to).toHaveBeenCalledWith(end)
  })

  it('leaves a new conversation opened from the list where it starts', async () => {
    const log = mount('<div class="iv-bubble iv-bubble--user">A</div>', { bottom: 2000 })
    to.mockClear()
    log.innerHTML = '<div class="iv-bubble iv-bubble--ai">Bienvenue</div>'
    await flush()
    expect(to).not.toHaveBeenCalled()
  })

  it('leaves a log that scrolls itself to the kit', async () => {
    const log = mount('<div class="iv-bubble iv-bubble--user">Bonjour</div>', { scrolls: true })
    add(log, 'user')
    await flush()
    expect(to).not.toHaveBeenCalled()
  })
})

describe('where the end is seen', () => {
  it('takes the body when it is the page’s scroller, the document otherwise', () => {
    document.body.style.overflowY = 'auto'
    expect(pageScroller(document)).toBe(document.body)
    document.body.style.overflowY = ''
    expect(pageScroller(document) === document.body).toBe(false)
  })

  it('ends above the app’s floating bar, or at the body’s bottom in the browser', () => {
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    document.documentElement.style.setProperty('--iv-sticky-bottom', '98px')
    expect(visibleBottom(document)).toBe(702)
    // Not yet resolved to pixels (before the bar is measured): no bar counted, never NaN.
    document.documentElement.style.setProperty('--iv-sticky-bottom', 'calc(64px + 34px)')
    expect(visibleBottom(document)).toBe(800)
    document.body.style.overflowY = 'auto'
    document.body.getBoundingClientRect = () => ({ bottom: 720 }) as DOMRect
    expect(visibleBottom(document)).toBe(720)
  })

  it('counts the end within 48 px', () => {
    expect([nearEnd(747, 700), nearEnd(748, 700)]).toEqual([true, false])
  })
})

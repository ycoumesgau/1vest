// The assistant's conversation on a phone with the tab bar (#483): one scroller, the page, as D1's
// `MAssistant` draws it (the owner could not scroll the fixed-height log's history in the iOS
// app). happy-dom lays nothing out: the rules are read. The layout was run in headless Chromium
// (iPhone 13 and SE, with the app's user agent and in the browser): the log no scroller.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (name: string) => readFileSync(join(__dirname, name), 'utf8')
const css = read('assistante.css').replace(/\/\*[\s\S]*?\*\//g, '')
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`)
  return at < 0 ? '' : css.slice(at + selector.length, css.indexOf('}', at))
}
const has = (body: string, ...declarations: string[]) => declarations.map((d) => body.includes(d))
const bar = '.iv-phone--bare:has(> .iv-tabbar)'

describe('the conversation on a phone with the tab bar', () => {
  it('grows with its messages, and its log scrolls nothing of its own', () => {
    expect(
      has(rule(`${bar} .asst-chat .iv-chat__log`), 'flex: 1 0 auto;', 'overflow: visible;'),
    ).toEqual([true, true])
    expect(rule(`${bar} .asst-chat > .iv-chat`).includes('height: auto;')).toBe(true)
  })

  it('fills the screen down to the bar when short, as the frame draws it', () => {
    expect(
      rule(`${bar} .asst-chat > .iv-chat`).includes(
        'min-height: calc(100dvh - 180px - var(--iv-sticky-bottom, 0px));',
      ),
    ).toBe(true)
  })

  it('holds for every width the tab bar shows at: its rules are outside the width query', () => {
    const query = css.indexOf('@media (max-width: 839px)')
    const close = css.indexOf('\n}', query)
    expect(css.indexOf(`${bar} .asst-chat > .iv-chat {`) > close).toBe(true)
  })

  it('is followed by the page', () => {
    expect(read('page.tsx').includes('<ChatFollow />')).toBe(true)
  })
})

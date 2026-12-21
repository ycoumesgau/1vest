// BO-47 « Copilote » on a phone (#545): one scroller, the page, as INV-90's phone (#548). happy-dom lays nothing out: the rules are read. The layout was run in headless Chromium
// on the deployed portal with these rules (iPhone 13 and SE): the log no scroller, the field
// reached at its end.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(join(__dirname, path), 'utf8')
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '')
/** The phone's block: the shell's drawer width (`sideNavMedia.drawer`). */
const phone = (css: string) => {
  const at = css.indexOf('@media (max-width: 839.98px) {')
  return at < 0 ? '' : css.slice(at, css.indexOf('\n}', at))
}
const rule = (block: string, selector: string) => {
  const at = block.indexOf(`${selector} {`)
  return at < 0 ? '' : block.slice(at + selector.length, block.indexOf('}', at))
}
/** A rule's declarations, whole: one more (an `overflow-y` after `overflow`) turns a test red. */
const declarations = (body: string) =>
  body
    .replace('{', '')
    .split(';')
    .map((d) => d.trim())
    .filter(Boolean)
const count = (css: string, target: string) => css.split(target).length - 1

describe('BO-47 on a phone', () => {
  const css = bare(read('copilote.css'))
  it('grows the conversation with its messages, its log scrolling nothing of its own', () => {
    expect(declarations(rule(phone(css), '.asst-chat--copilot .iv-chat__log'))).toEqual([
      'flex: 1 0 auto',
      'overflow: visible',
    ])
    expect(declarations(rule(phone(css), '.asst-chat--copilot > .iv-chat'))).toEqual([
      'height: auto',
      'min-height: calc(100dvh - 64px)',
    ])
  })

  it('leaves no other rule on the conversation or its log', () => {
    // The desk's 808 px (with the list) and the phone's rule; the log, the phone's alone.
    expect([count(css, '.iv-chat__log'), count(css, '> .iv-chat')]).toEqual([1, 2])
  })

  it('is followed by the page', () => {
    expect(read('page.tsx').includes('<ChatFollow />')).toBe(true)
  })
})

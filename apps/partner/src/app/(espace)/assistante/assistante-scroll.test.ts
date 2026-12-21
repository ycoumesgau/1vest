// PAR-70's conversation on a phone (#545): one scroller, the page, as INV-90's (#548). happy-dom
// lays nothing out: the rules are read. The layout was run in headless Chromium on the deployed
// portal with these rules (iPhone 13 and SE): the log no scroller, the field reached at its end.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (name: string) => readFileSync(join(__dirname, name), 'utf8')
const css = read('assistante.css').replace(/\/\*[\s\S]*?\*\//g, '')
/** The phone's block: the shell's drawer width (`sideNavMedia.drawer`). */
const phone = (() => {
  const at = css.indexOf('@media (max-width: 839.98px) {')
  return at < 0 ? '' : css.slice(at, css.indexOf('\n}', at))
})()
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
/** How many rules of the file name an element: the phone's are the only ones on the log. */
const rulesOn = (target: string) => css.split(target).length - 1

describe('PAR-70 on a phone', () => {
  it('grows the conversation with its messages, its log scrolling nothing of its own', () => {
    expect(declarations(rule(phone, '.asst-chat .iv-chat__log'))).toEqual([
      'flex: 1 0 auto',
      'overflow: visible',
    ])
    expect(declarations(rule(phone, '.asst-chat > .iv-chat'))).toEqual([
      'height: auto',
      'min-height: calc(100dvh - 64px)',
    ])
  })

  it('leaves no other rule on the conversation or its log', () => {
    expect([rulesOn('.iv-chat__log'), rulesOn('> .iv-chat')]).toEqual([1, 2])
  })

  it('keeps the frame’s 740 px beside the views, above the phone', () => {
    expect(declarations(rule(css, '.asst-chat > .iv-chat'))).toEqual(['height: 740px'])
  })

  it('is followed by the page', () => {
    expect(read('page.tsx').includes('<ChatFollow />')).toBe(true)
  })
})

// The phone's tab bar on a page (#482): it stays at the bottom of the window, nothing scrolls
// under it, it keeps its own margin over the home indicator, and what else stays at the bottom
// rises by its height. happy-dom lays nothing out: the rules are read; the layout and axe's
// target-size rule were run in Chromium at 390 px when they were written (the bar at the
// window's bottom at every scroll, no target under it).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '')
const css = strip(readFileSync(join(__dirname, '../styles/kit.css'), 'utf8'))
const bundle = readFileSync(join(__dirname, '../design-system/components/bundle.css'), 'utf8')
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(selector)
  return at < 0 ? '' : sheet.slice(at + selector.length, sheet.indexOf('}', at))
}
const has = (body: string, ...declarations: string[]) => declarations.map((d) => body.includes(d))

describe('the tab bar of a phone page, in a phone’s browser', () => {
  it('is fixed at the window’s bottom, over the page, under the assistant', () => {
    expect(
      has(
        rule(css, ':root:not([data-os]) .iv-phone--bare > .iv-tabbar {'),
        'position: fixed;',
        'inset-inline: 0;',
        'bottom: 0;',
        'z-index: 2;',
      ),
    ).toEqual([true, true, true, true])
  })

  it('has nothing scroll under it: the body scrolls the page and ends above the bar', () => {
    expect(
      has(
        rule(css, ':root:not([data-os]):has(.iv-phone--bare > .iv-tabbar) {'),
        'height: 100%;',
        'overflow: hidden;',
      ),
    ).toEqual([true, true])
    expect(
      has(
        rule(css, ':root:not([data-os]) body.iv-app:has(.iv-phone--bare > .iv-tabbar) {'),
        'height: calc(100dvh - var(--iv-sticky-bottom));',
        'min-height: 0;',
        'overflow-y: auto;',
      ),
    ).toEqual([true, true, true])
    // The phone grows with the page, its content no scroller of its own.
    expect(
      has(rule(css, ':root:not([data-os]) .iv-phone--bare:has(> .iv-tabbar) {'), 'height: auto;'),
    ).toEqual([true])
    expect(
      has(
        rule(css, ':root:not([data-os]) .iv-phone--bare:has(> .iv-tabbar) > .iv-phone__content {'),
        'overflow-y: visible;',
      ),
    ).toEqual([true])
  })

  it('keeps its margin above the home indicator', () => {
    expect(rule(bundle, '.iv-tabbar{').includes('env(safe-area-inset-bottom')).toBe(true)
  })

  it('has a height, with the inset, that the toasts and the assistant rise by', () => {
    const lift = rule(css, ':root:not([data-os]):has(.iv-phone--bare > .iv-tabbar) {')
    expect(has(lift, '--iv-sticky-bottom:', 'env(safe-area-inset-bottom, 0px)')).toEqual([
      true,
      true,
    ])
  })

  it('leaves a page without it, and a phone on its side, clear of the screen’s edges', () => {
    const footer = rule(css, 'body.iv-app:not(:has(.iv-phone--bare > .iv-tabbar)) .iv-appfooter {')
    expect(
      footer.includes('margin-bottom: var(--iv-safe-bottom, env(safe-area-inset-bottom, 0px));'),
    ).toBe(true)
    expect(
      rule(css, 'body.iv-app {').includes(
        'padding-inline: env(safe-area-inset-left, 0px) env(safe-area-inset-right, 0px);',
      ),
    ).toBe(true)
  })
})

// D0 v107 (#483): in the app (`data-os`, set by the portal from the shell's user agent) the bar
// floats as drawn.
describe('the tab bar of the app', () => {
  const app = '[data-os] .iv-phone--bare > .iv-tabbar'
  const float = '.iv-tabbar.iv-tabbar--float,'
  const root = ':root[data-os]:not([data-keyboard="open"]):has(.iv-phone--bare > .iv-tabbar)'
  const solidAt = (at: string, selector: string) => rule(css.slice(css.indexOf(at)), selector)
  it('floats as drawn: a 64 px pill, 8 px from the edges, right above the system’s reserve', () => {
    const pill = rule(css, `.iv-tabbar.iv-tabbar--float,\n${app} {`)
    expect(
      has(
        pill,
        'height: 64px;',
        'inset-inline: 8px;',
        'border-radius: var(--radius-full);',
        'padding: 0;',
        'overflow: hidden;',
        '8px,\n    calc(var(--iv-safe-bottom, env(safe-area-inset-bottom, 0px)) + var(--iv-tabbar-gap, 0px))',
      ),
    ).toEqual([true, true, true, true, true, true])
    // The gap is 0 but on Android with three buttons, where the app says so (D0 v109).
    expect(pill.includes('--iv-tabbar-gap:')).toBe(false)
    expect(rule(css, '[data-nav="buttons"] {').includes('--iv-tabbar-gap: 8px;')).toBe(true)
    expect(css.includes(`}\n${app} {\n  position: fixed;\n}`)).toBe(true)
    // No system takes its own offset any more: the iPhone's −14 px is gone.
    expect(css.includes('[data-os="ios"]')).toBe(false)
  })

  it('is a light glass with no shadow around it (D0 v110, v111)', () => {
    const pill = rule(css, `.iv-tabbar.iv-tabbar--float,\n${app} {`)
    expect(
      has(
        pill,
        'border: 1px solid color-mix(in srgb, var(--white) 60%, transparent);',
        'background-color: color-mix(in srgb, var(--surface) 72%, transparent);',
        'color-mix(in srgb, var(--white) 35%, transparent),\n    transparent 55%',
        'backdrop-filter: blur(24px) saturate(180%);',
        'inset 0 1px 0 color-mix(in srgb, var(--white) 70%, transparent),',
        '0 0 0 0.5px rgba(35, 40, 47, 0.08);',
      ),
    ).toEqual([true, true, true, true, true, true])
    expect(pill.includes('0 8px 24px')).toBe(false)
    const dark = rule(
      css,
      ':where([data-theme="dark"]) .iv-tabbar.iv-tabbar--float,\n:where([data-theme="dark"])[data-os] .iv-phone--bare > .iv-tabbar {',
    )
    const auto = solidAt(
      '@media (prefers-color-scheme: dark) {\n  :where(:root:not([data-theme])) .iv-tabbar',
      ':where(:root:not([data-theme]))[data-os] .iv-phone--bare > .iv-tabbar {',
    )
    for (const body of [dark, auto]) {
      expect(
        has(
          body,
          'border-color: color-mix(in srgb, var(--white) 16%, transparent);',
          'color-mix(in srgb, var(--white) 8%, transparent),',
          'box-shadow: inset 0 1px 0 color-mix(in srgb, var(--white) 12%, transparent);',
        ),
      ).toEqual([true, true, true])
    }
    // The dark glass keeps the bar's weight, so that the solid fallbacks after it still win.
    const fallbacks = css.indexOf('@supports not ((backdrop')
    expect([
      css.indexOf(':where([data-theme="dark"])') < fallbacks,
      css.indexOf(':where(:root:not([data-theme]))') < fallbacks,
    ]).toEqual([true, true])
  })

  it('fills the whole cell with its states, the outer cells rounded', () => {
    const cell = rule(css, `.iv-tabbar--float a,\n${app} a {`)
    expect(has(cell, 'border-radius: 0;', 'color: var(--text);', 'padding: 0 4px;')).toEqual([
      true,
      true,
      true,
    ])
    expect(
      has(
        rule(css, `.iv-tabbar--float a:first-child,\n${app} a:first-child {`),
        'border-start-start-radius: var(--radius-full);',
        'border-end-start-radius: var(--radius-full);',
        'padding-inline-start: 8px;',
      ),
    ).toEqual([true, true, true])
    expect(
      has(
        rule(css, `.iv-tabbar--float a:last-child,\n${app} a:last-child {`),
        'border-start-end-radius: var(--radius-full);',
        'border-end-end-radius: var(--radius-full);',
        'padding-inline-end: 8px;',
      ),
    ).toEqual([true, true, true])
    expect(
      rule(css, `${app} a[aria-current="page"] {`).includes('background: var(--state-pressed);'),
    ).toBe(true)
    expect(
      solidAt('@media (hover: hover)', `${app} a:not([aria-current="page"]):hover {`).includes(
        'background: var(--state-hover);',
      ),
    ).toBe(true)
    expect(
      rule(css, `${app} a:active {`).includes('box-shadow: inset 0 0 0 64px var(--state-pressed);'),
    ).toBe(true)
  })

  it('keeps its labels on one line and hides with the keyboard', () => {
    expect(
      rule(css, `.iv-tabbar--float .iv-tabbar__label,\n${app} .iv-tabbar__label {`).includes(
        'white-space: nowrap;',
      ),
    ).toBe(true)
    expect(
      rule(css, '[data-keyboard="open"] .iv-phone--bare > .iv-tabbar {').includes('display: none;'),
    ).toBe(true)
  })

  it('leaves the page’s end, a focused field, the toasts and the assistant above it', () => {
    expect(
      has(
        rule(css, '[data-os] .iv-phone--bare:has(> .iv-tabbar) > .iv-phone__content {'),
        'padding-bottom: calc(64px + var(--iv-tabbar-bottom) + 16px);',
      ),
    ).toEqual([true])
    expect(
      has(
        rule(css, `${root} {`),
        '--iv-sticky-bottom: calc(64px + var(--iv-tabbar-bottom));',
        'scroll-padding-bottom: calc(64px + var(--iv-tabbar-bottom) + 16px);',
      ),
    ).toEqual([true, true])
  })

  it('lifts nothing while the keyboard hides it, by the bar right above the reserve', () => {
    // The lift is scoped out of an open keyboard: no rule gives `--iv-sticky-bottom` to a root
    // without that scope.
    const lifts = [...css.matchAll(/([^{}]+)\{[^}]*--iv-sticky-bottom: calc\(64px/g)].map((m) =>
      (m[1] ?? '').trim(),
    )
    expect(lifts).toEqual([root])
    const offset =
      '--iv-tabbar-bottom: max(\n    8px,\n    calc(var(--iv-safe-bottom, env(safe-area-inset-bottom, 0px)) + var(--iv-tabbar-gap, 0px))\n  );'
    expect([
      rule(css, `${root} {`).includes(offset),
      rule(css, '.iv-phone__content--float,\n[data-os] .iv-phone--bare:has(> .iv-tabbar)').includes(
        offset,
      ),
    ]).toEqual([true, true])
  })

  it('falls back to a solid bar without blur, with less transparency or more contrast', () => {
    const solid = (at: string) => solidAt(at, `${float}\n  ${app} {`)
    expect(
      solid('@supports not ((backdrop-filter: blur(1px))').includes('background: var(--surface);'),
    ).toBe(true)
    expect(
      has(
        solid('@media (prefers-reduced-transparency: reduce)'),
        'background: var(--surface);',
        'backdrop-filter: none;',
      ),
    ).toEqual([true, true])
    expect(
      has(
        solid('@media (prefers-contrast: more)'),
        'background: var(--surface);',
        'border-color: var(--border-strong);',
      ),
    ).toEqual([true, true])
  })

  it('narrows its edges under 360 px, and shows a pressed and a focused tab', () => {
    expect(
      solidAt('@media (max-width: 359px)', `${float}\n  ${app} {`).includes('inset-inline: 4px;'),
    ).toBe(true)
    expect(rule(css, `${app} a:active {`).includes('background: var(--state-pressed);')).toBe(true)
    expect(
      has(
        rule(css, `${app} a:focus-visible {`),
        'outline: 2px solid var(--focus-ring);',
        'outline-offset: -2px;',
      ),
    ).toEqual([true, true])
  })

  it('keeps the sheets’ feet above the inset the shell gives', () => {
    const inset = (min: number) =>
      `padding-bottom: max(${min}px, var(--iv-safe-bottom, env(safe-area-inset-bottom, 0px)));`
    expect([
      rule(css, '[data-os] .iv-actionbar__inner {').includes(inset(12)),
      rule(css, '[data-os] .iv-journey__foot--fixed {').includes(inset(12)),
      rule(css, '[data-os] .iv-sidepanel__foot {').includes(inset(16)),
      rule(css, '[data-os] .iv-scrim--modal > .iv-sheet {').includes(inset(24)),
      rule(css, '[data-os] .iv-scrim--modal > .iv-sheet--full {').includes(inset(16)),
    ]).toEqual([true, true, true, true, true])
  })
})

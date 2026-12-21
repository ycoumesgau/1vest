import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { assetFamily, EntryHero, FundMedia, fundVisual, PageHero } from './business/identity'
import { FundCard } from './business/subscription'
import { contrastRatio } from './core'

describe('the 2026 identity (D0 v147)', () => {
  it('gives every picture its `iv-visual`, which hands it to D0’s variables', () => {
    const markup = renderToStaticMarkup(
      <>
        <FundMedia assetClass="private_debt" />
        <PageHero title="Bonjour" greeting />
        <PageHero title="Fonds" assetClass="growth" />
        <EntryHero head={<header />} hero={<h1>Entrer</h1>} next="suite">
          <p>Suite</p>
        </EntryHero>
      </>,
    )
    const classes = [...markup.matchAll(/class="([^"]*iv-visual--[^"]*)"/g)].map((m) => m[1] ?? '')
    expect(classes.length).toBe(4)
    expect(classes.filter((c) => !c.split(' ').includes('iv-visual'))).toEqual([])
  })

  it('reads a fund’s family and picture from its class, equity by name', () => {
    expect([
      assetFamily('private_debt'),
      assetFamily('real_estate'),
      assetFamily('venture'),
    ]).toEqual(['pd', 'ra', 'pe'])
    expect([
      fundVisual('private_equity', '1vest Founders Club 3'),
      fundVisual('private_equity', '1vest Capital Europe 3'),
      fundVisual('private_debt'),
      fundVisual('real_estate'),
      fundVisual('venture'),
      fundVisual('growth'),
      fundVisual('secondaries'),
    ]).toEqual(['growth', 'secondaries', 'debt', 'real-estate', 'future', 'growth', 'secondaries'])
  })

  it('says a hero’s title once: a heading when asked, hidden when the shell names the page', () => {
    const greet = renderToStaticMarkup(<PageHero title="Bonjour" greeting heading="h2" />)
    const fund = renderToStaticMarkup(<PageHero title="Fonds" assetClass="growth" ownsTitle />)
    expect([
      /<h2 class="iv-pagehero__greet">Bonjour<\/h2>/.test(greet),
      /<p class="iv-pagehero__title" aria-hidden="true">Fonds<\/p>/.test(fund),
    ]).toEqual([true, true])
  })

  it('leads the arrow to the next section, which the hero names', () => {
    const markup = renderToStaticMarkup(
      <EntryHero head={<header />} hero={<h1>Entrer</h1>} next="suite">
        <p>Suite</p>
      </EntryHero>,
    )
    expect([markup.includes('href="#suite"'), markup.includes('id="suite"')]).toEqual([true, true])
  })

  it('gives a fund card its picture only when its class is known', () => {
    const card = (family?: 'private_debt') =>
      renderToStaticMarkup(
        <FundCard
          name="Fonds"
          href="#"
          assetClass="Dette privée"
          family={family}
          status={{ tone: 'success', label: 'Ouvert' }}
          facts={[]}
        />,
      )
    expect([
      card('private_debt').includes('iv-fund__media'),
      card().includes('iv-fund__media'),
    ]).toEqual([true, false])
  })

  // The specification (14/12): bronze text on white takes its ink, #7f5730; « a check verifies
  // that no light bronze writes on white ». Every rule of the kit's sheets that writes in
  // `--bronze` is named here with the dark ground it sits on; a new one turns this red.
  it('writes in light bronze only on a dark ground, and in its ink on white', () => {
    const root = join(import.meta.dirname, '..')
    const sheets = [
      'design-system/components/bundle.css',
      ...readdirSync(join(root, 'styles'))
        .filter((name) => name.endsWith('.css'))
        .map((name) => `styles/${name}`),
    ]
    const writers = new Set<string>()
    for (const sheet of sheets) {
      const css = readFileSync(join(root, sheet), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (/(?:^|[;\s])color\s*:\s*var\(--bronze\)/.test(rule[2] ?? '')) {
          for (const selector of (rule[1] ?? '').split(',')) writers.add(selector.trim())
        }
      }
    }
    const onDark: Record<string, string> = {
      '.iv-topbar .iv-quick a': 'navy',
      'a.iv-tag:hover': 'blue',
      '.iv-popin h4': 'navy',
      '.iv-band em': 'navy',
      '.iv-toast a': 'surface-inverse',
      '.iv-toast button.iv-toast__action': 'surface-inverse',
      '.iv-summary__label': 'surface-inverse',
      '.iv-demobanner__switch': 'navy-deep',
      '.iv-demobanner.iv-demobanner .iv-demobanner__switch': 'navy-deep',
      '.iv-videoblock__kicker': 'the video’s navy veil',
      '.iv-jump__go': 'surface-inverse',
      '.iv-entry-player__read': 'the player’s navy',
    }
    expect([...writers].filter((selector) => !(selector in onDark))).toEqual([])
    expect([
      contrastRatio('#7f5730', '#ffffff') >= 4.5,
      contrastRatio('#dcbd96', '#23282f') >= 4.5,
      contrastRatio('#dcbd96', '#111418') >= 4.5,
      contrastRatio('#dcbd96', '#ffffff') < 4.5,
    ]).toEqual([true, true, true, true])
  })

  // The demo home's page carries the classes below; the last rule of the highest specificity, in
  // the order `styles/index.css` imports the sheets, decides its corners.
  it('runs the demo home to the screen’s edges, with no rounded corner', () => {
    const root = join(import.meta.dirname, '..')
    const classes = ['iv-entryhero', 'iv-entry', 'iv-demohome', 'iv-demohome--page']
    const sheets = [
      ...readFileSync(join(root, 'styles/index.css'), 'utf8').matchAll(/@import\s+"([^"]+)"/g),
    ].map((found) => join(root, 'styles', found[1] ?? ''))
    let winner = { specificity: -1, radius: '' }
    for (const sheet of sheets) {
      const css = readFileSync(sheet, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const radius = /(?:^|[;\s])border-radius\s*:\s*([^;]+)/.exec(rule[2] ?? '')?.[1]?.trim()
        if (!radius) continue
        for (const selector of (rule[1] ?? '').split(',').map((part) => part.trim())) {
          const own = /^(?:\.[\w-]+)+$/.test(selector) ? selector.slice(1).split('.') : []
          if (own.length === 0 || !own.every((name) => classes.includes(name))) continue
          if (own.length >= winner.specificity) winner = { specificity: own.length, radius }
        }
      }
    }
    expect(winner.radius).toBe('0')
  })

  it('scrolls to the next section smoothly, unless motion is reduced', () => {
    const css = readFileSync(join(import.meta.dirname, '..', 'styles/identity.css'), 'utf8')
    expect(
      /@media \(prefers-reduced-motion: no-preference\) \{\s*html:has\(\.iv-entryhero\) \{\s*scroll-behavior: smooth;/.test(
        css,
      ),
    ).toBe(true)
  })
  it('stacks the entry head above the hero, so its open language list takes the press', () => {
    const css = readFileSync(join(import.meta.dirname, '../styles/identity.css'), 'utf8').replace(
      /\/\*[\s\S]*?\*\//g,
      '',
    )
    const z = (selector: string) => {
      const block = css.match(new RegExp(`${selector.replace(/[>.]/g, '\\$&')}\\s*\\{([^}]*)\\}`))
      return Number(block?.[1]?.match(/z-index:\s*(\d+)/)?.[1])
    }
    expect(z('.iv-entryhero > .iv-cobrand')).toBeGreaterThan(
      z('.iv-entryhero > .iv-entryhero__main'),
    )
  })
})

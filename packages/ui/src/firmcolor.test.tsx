// The firm's colour (D0 v30, ColorField): the rule that makes it readable, the band of the
// AdviserCard that it tints, and what the field says in each state.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AdviserCard, ColorField } from './business/brand'
import { contrastRatio } from './core'
import { adjustFirmColor, FIRM_TEXT, firmAccent } from './firmcolor'

describe('the rule of the firm’s colour', () => {
  // D0's table (ColorField guide): kept, or only the OKLCH lightness moved, by the smaller move.
  const table: [string, string, 'white' | 'navy', boolean][] = [
    ['#7A3E12', '#7a3e12', 'white', false],
    ['#E0A526', '#e0a526', 'navy', false],
    ['#E2001A', '#e2001a', 'white', false],
    ['#16A34A', '#17a44b', 'navy', true],
    ['#3B82F6', '#448bff', 'navy', true],
    ['#2F80ED', '#2174e0', 'white', true],
    ['#F26B21', '#f26b21', 'navy', false],
  ]
  // Two moves of the same length: the darker one, under white text (D0's rule 3).
  const ties: [string, string][] = [
    ['#EA4A00', '#d64300'],
    ['#AC7800', '#9d6d00'],
  ]
  it.each(table)('%s gives %s under %s text', (given, color, on, adjusted) => {
    const firm = adjustFirmColor(given)
    expect(firm).toEqual({ original: given.toLowerCase(), color, on, adjusted })
    expect(contrastRatio(color, FIRM_TEXT[on]) >= 4.5).toBe(true)
  })

  it.each(ties)('%s, as far from white as from navy text, goes darker: %s', (given, color) => {
    expect(adjustFirmColor(given)).toEqual({
      original: given.toLowerCase(),
      color,
      on: 'white',
      adjusted: true,
    })
  })

  it('an adjusted colour is kept when it comes back, and a value that is not #rrggbb is none', () => {
    for (const [, color] of table) expect(adjustFirmColor(color)?.adjusted).toBe(false)
    for (const value of ['', '#7A3E', '7A3E12', '#7A3E12FF', 'red']) {
      expect(adjustFirmColor(value)).toBe(undefined)
      expect(firmAccent(value)).toBe(undefined)
    }
    expect(firmAccent(undefined)).toBe(undefined)
  })

  it('the AdviserCard’s band takes the colour through the rule, with its text colour', () => {
    const band = (color?: string) =>
      renderToStaticMarkup(<AdviserCard name="Julien Abadie" title="CGP" firm="H" color={color} />)
    expect(
      band('#7A3E12').includes(
        '<div class="iv-adviser__band" style="--iv-firm-accent:#7a3e12;--iv-firm-on-accent:#ffffff">',
      ),
    ).toBe(true)
    expect(band('#e0a526').includes('--iv-firm-accent:#e0a526;--iv-firm-on-accent:#23282f')).toBe(
      true,
    )
    // A colour that fails is adjusted, never posed as given nor dropped.
    expect(band('#3b82f6').includes('--iv-firm-accent:#448bff;--iv-firm-on-accent:#23282f')).toBe(
      true,
    )
    expect(band().includes('<div class="iv-adviser__band"><span>')).toBe(true)
  })

  it('names another contact on the band, with its own letters (D1 v178 « Votre contact »)', () => {
    const card = renderToStaticMarkup(
      <AdviserCard
        label="Votre contact"
        name="Service investisseurs"
        initials="1V"
        title="Du lundi au vendredi"
        firm="1vest"
      />,
    )
    expect(card.includes('aria-label="Votre contact"')).toBe(true)
    expect(card.includes('<span>Votre contact</span><span>1vest</span>')).toBe(true)
    expect(card.includes('aria-hidden="true">1V</span>')).toBe(true)
    const own = renderToStaticMarkup(<AdviserCard name="Julien Abadie" title="CGP" firm="H" />)
    expect([own.includes('>JA</span>'), own.includes('<span>Votre conseiller</span>')]).toEqual([
      true,
      true,
    ])
  })
})

describe('ColorField', () => {
  const field = (value: string, fromSite?: 'kept' | 'adjusted', locale: 'fr' | 'en' = 'fr') =>
    renderToStaticMarkup(
      <ColorField
        id="c"
        value={value}
        onChange={() => undefined}
        fromSite={fromSite}
        onUseProposed={() => undefined}
        onReset={() => undefined}
        locale={locale}
      />,
    )

  it('read from the site, kept or adjusted: one line of help, no alert', () => {
    const kept = field('#7A3E12', 'kept')
    expect(
      kept.includes(
        // The swatch opens the kit's picker (D0 v163, #1242), the hex field beside it.
        '<span class="iv-colorfield__swatch" style="background:#7a3e12" aria-hidden="true"></span><span class="iv-i iv-i--sm" style="--i:var(--iv-icon-chevron-down)" aria-hidden="true"></span></button><input id="c" type="text" placeholder="#RRGGBB" autoComplete="off" spellCheck="false" maxLength="7" aria-describedby="c-h" value="#7A3E12"/>',
      ),
    ).toBe(true)
    expect(
      kept.includes('<p class="iv-field__help" id="c-h">Couleur reprise de votre site.</p>'),
    ).toBe(true)
    const adjusted = field('#17A44B', 'adjusted')
    expect(
      adjusted.includes(
        'Couleur de votre site, légèrement ajustée pour que le texte reste lisible.</p>',
      ),
    ).toBe(true)
    expect(adjusted.includes('iv-colorfield__fix')).toBe(false)
  })

  it('typed and fitting, nothing is said; typed and failing, the nearest shade is proposed', () => {
    const fits = field('#7A3E12')
    expect(fits.includes('iv-field__help')).toBe(false)
    expect(fits.includes('aria-describedby')).toBe(false)
    const fails = field('#3B82F6')
    expect(fails.includes('aria-describedby="c-f"')).toBe(true)
    expect(
      fails.includes(
        '<div class="iv-colorfield__fix" role="status" id="c-f"><p>Avec cette couleur',
      ),
    ).toBe(true)
    expect(fails.includes('#3B82F6<small>Votre saisie</small>')).toBe(true)
    expect(fails.includes('#448BFF<small>Couleur proposée</small>')).toBe(true)
    expect(fails.includes('>Utiliser la couleur proposée</button>')).toBe(true)
    expect(fails.includes('>Revenir à la couleur par défaut</button>')).toBe(true)
    // No contrast ratio, no error mark: a light colour is not a fault.
    expect(/\d[,.]\d+:1|iv-field--error|aria-invalid/.test(fails)).toBe(false)
    expect(
      field('#3B82F6', undefined, 'en').includes('#448BFF<small>Proposed colour</small>'),
    ).toBe(true)
  })

  it('without a colour, the swatch is ink and the help says the band keeps 1vest’s blue', () => {
    const empty = field('')
    expect(
      empty.includes('<span class="iv-colorfield__swatch is-empty" aria-hidden="true"></span>'),
    ).toBe(true)
    expect(empty.includes('Sans couleur, le bandeau garde le bleu de 1vest.')).toBe(true)
  })
})

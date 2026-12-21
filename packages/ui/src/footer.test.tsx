// AppFooter (D0 v30): the level of accessibility in one of the law's three mentions, never cut,
// and the firm's legal line under R8 in the partners' space.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppFooter } from './app/navigation'

const hrefs = { legal: '#l', privacy: '#p', accessibility: '#a', about: '#b' }

describe('AppFooter', () => {
  it('without an evaluation, « Accessibilité » alone; with one, its exact mention on the link', () => {
    expect(
      renderToStaticMarkup(<AppFooter hrefs={hrefs} />).includes(
        '<li><a href="#a">Accessibilité</a></li>',
      ),
    ).toBe(true)
    const level = (accessibility: 'full' | 'partial' | 'none', locale: 'fr' | 'en' = 'fr') =>
      renderToStaticMarkup(
        <AppFooter hrefs={hrefs} accessibility={accessibility} locale={locale} />,
      )
    expect(
      level('partial').includes(
        '<li class="iv-appfooter__wide"><a href="#a">Accessibilité : partiellement conforme</a></li>',
      ),
    ).toBe(true)
    expect(level('full').includes('>Accessibilité : totalement conforme</a>')).toBe(true)
    expect(level('none').includes('>Accessibilité : non conforme</a>')).toBe(true)
    expect(level('partial', 'en').includes('>Accessibility: partially compliant</a>')).toBe(true)
  })

  it('the firm’s line sits under R8, both in the footer’s text, after the links (D0 v32)', () => {
    const html = renderToStaticMarkup(<AppFooter hrefs={hrefs} firm="Hélianthe Patrimoine, CIF." />)
    expect(
      html.startsWith('<footer class="iv-appfooter"><nav aria-label="Informations légales">'),
    ).toBe(true)
    expect(
      html.includes('</nav><div class="iv-appfooter__text"><p class="iv-appfooter__legal">'),
    ).toBe(true)
    expect(
      html.endsWith(
        '</p><p class="iv-appfooter__firm">Hélianthe Patrimoine, CIF.</p></div></footer>',
      ),
    ).toBe(true)
    expect(renderToStaticMarkup(<AppFooter hrefs={hrefs} />).includes('iv-appfooter__text')).toBe(
      false,
    )
  })
})

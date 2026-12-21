// BuilderCredit (D0 v167): the signature of the footers and of the presentation window.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppFooter } from './app/navigation'
import { BuilderCreditHere, BuilderCreditProvider, CreditedFooter } from './business/credit'
import { BuilderCredit } from './business/credit-line'

const hrefs = { legal: '#l', privacy: '#p', accessibility: '#a', about: '#b' }
const linkedin = 'https://www.linkedin.com/in/x/'

describe('BuilderCredit', () => {
  it('signs the footer, with a link only where the CMS holds an address', () => {
    const html = renderToStaticMarkup(
      <AppFooter hrefs={hrefs} credit={{ linkedin, website: null }} locale="fr" />,
    )
    expect(html).toContain('Démonstration construite par')
    expect(html).toContain('Yoann Coumes-Gauchet')
    expect(html).toContain(`href="${linkedin}" target="_blank" rel="noopener noreferrer"`)
    expect(html).not.toContain('Site personnel')
    const alone = renderToStaticMarkup(<AppFooter hrefs={hrefs} locale="fr" />)
    expect(alone).not.toContain('iv-appfooter__credit')
    const nameOnly = renderToStaticMarkup(<AppFooter hrefs={hrefs} credit={{}} locale="fr" />)
    expect(nameOnly).toContain('Yoann Coumes-Gauchet')
    expect(nameOnly).not.toContain('<a href="http')
  })

  it('draws the window’s block, the photo decorative, in both languages', () => {
    const fr = renderToStaticMarkup(
      <BuilderCredit
        links={{ linkedin, website: 'https://example.org' }}
        photo="/builder.jpg"
        locale="fr"
      />,
    )
    expect(fr).toContain('alt=""')
    expect(fr).toContain('Construit par')
    expect(fr.match(/<a /g)).toHaveLength(2)
    const en = renderToStaticMarkup(
      <BuilderCredit links={{ website: 'https://example.org' }} locale="en" />,
    )
    expect(en).toContain('Built by')
    expect(en).toContain('Personal website')
    expect(en).toContain('(new tab)')
    expect(en).not.toContain('<img')
    expect(en.match(/<a /g)).toHaveLength(1)
  })

  it('draws the signature of the page’s provider, in the footer and the window', () => {
    const html = renderToStaticMarkup(
      <BuilderCreditProvider value={{ links: { linkedin }, photo: '/builder.jpg' }}>
        <CreditedFooter hrefs={hrefs} locale="fr" />
        <BuilderCreditHere locale="fr" />
      </BuilderCreditProvider>,
    )
    expect(html.match(new RegExp(linkedin, 'g'))).toHaveLength(2)
    expect(html).toContain('src="/builder.jpg"')
    expect(renderToStaticMarkup(<CreditedFooter hrefs={hrefs} />)).not.toContain('Coumes')
  })
})

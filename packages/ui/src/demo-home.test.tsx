// D0 v149 (14/12/2026): « Accueil de la démo » in the « Démonstration » banner. With a profile, in
// `__who` just before « Changer de profil »; without one (sign-in pages), a direct child before
// « Parcours guidés »; never in a journey's banner, and nowhere without an address.

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DemoBanner, type DemoBannerGuide } from './business/brand'

const link = (label: string) =>
  `<a class="iv-demobanner__switch iv-demobanner__home" href="https://1vest.app" title="${label}"><span class="iv-i" style="--i:var(--iv-icon-home)" aria-hidden="true"></span><span class="iv-demobanner__homelabel">${label}</span></a>`
const count = (html: string) => html.split('iv-demobanner__home"').length - 1
const guide: DemoBannerGuide = {
  others: { on: false, onToggle() {} },
  newMail: 0,
  onCatalogue() {},
  onMailbox() {},
  onProgress() {},
}

describe('DemoBanner’s « Accueil de la démo » (D0 v149)', () => {
  it('stands in the profile’s span, just before « Changer de profil »', () => {
    const html = renderToStaticMarkup(
      <DemoBanner
        persona="Camille Vasseur"
        onSwitch={() => {}}
        home="https://1vest.app"
        locale="fr"
      />,
    )
    const who = html.slice(html.indexOf('class="iv-demobanner__who"'))
    expect(
      who.includes(
        `${link('Accueil de la démo')}<button type="button" class="iv-demobanner__switch">Changer de profil`,
      ),
    ).toBe(true)
    expect(count(html)).toBe(1)
  })

  it('without a profile, is the banner’s own child, before « Parcours guidés »', () => {
    const html = renderToStaticMarkup(
      <DemoBanner guide={guide} home="https://1vest.app" locale="en" />,
    )
    expect(html.includes(`${link('Demo home')}<span class="iv-demobanner__guidewrap">`)).toBe(true)
    expect(html.includes('iv-demobanner__who')).toBe(false)
    expect(count(html)).toBe(1)
  })

  it('is absent without an address, as on the home’s own site', () => {
    const html = renderToStaticMarkup(
      <DemoBanner persona="Camille Vasseur" onSwitch={() => {}} locale="fr" />,
    )
    expect(html.includes('iv-demobanner__home')).toBe(false)
  })
})

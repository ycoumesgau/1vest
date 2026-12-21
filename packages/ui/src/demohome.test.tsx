import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DemoHome } from './index'

const hosts = {
  investor: 'https://investor.1vest.app',
  partner: 'https://partner.1vest.app',
  backoffice: 'https://bo.1vest.app',
}

describe('DemoHome (D0 v101)', () => {
  it('leads to the three portals, one h1, two sections, in French', () => {
    const html = renderToStaticMarkup(<DemoHome hosts={hosts} locale="fr" />)
    expect(html.match(/<h1/g)?.length).toBe(1)
    expect(html.match(/<h2/g)?.length).toBe(2)
    for (const url of Object.values(hosts)) expect(html.includes(`href="${url}"`)).toBe(true)
    expect(html.includes('Une plateforme de souscription aux fonds, en démonstration')).toBe(true)
    expect(html.includes('bo.1vest.app<')).toBe(true)
  })

  it('is English in English, and the steps are numbered by the list', () => {
    const html = renderToStaticMarkup(<DemoHome hosts={hosts} locale="en" />)
    expect(html.includes('A fund subscription platform, in demonstration')).toBe(true)
    expect(html.includes('<ol class="iv-demohome__steps">')).toBe(true)
    expect(html.includes('aria-hidden="true">3</span>')).toBe(true)
  })

  it('drops the specimen frame when it is the page', () => {
    const html = renderToStaticMarkup(<DemoHome page hosts={hosts} locale="fr" />)
    expect(html.includes('iv-demohome iv-demohome--page')).toBe(true)
  })
})

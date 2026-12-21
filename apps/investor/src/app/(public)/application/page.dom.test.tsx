import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

// `/application` (#1107, D1 suite v41 `ApplicationPublique`): a phone with its link goes to its
// store; otherwise the drawn state, and never a choice without its link.

const read = vi.hoisted(() => ({
  links: null as unknown,
  agent: '',
  app: undefined as string | undefined,
  investor: 'https://investisseur.1vest.app',
}))
vi.mock('@1vest/portal/server', () => ({
  PATHS: { signIn: '/connexion' },
  PublicFrame: ({ app, children }: { app?: string; children: ReactNode }) => {
    read.app = app
    return children
  },
  appLinks: async () => {
    if (read.links instanceof Error) throw read.links
    return read.links
  },
  locale: async () => 'fr',
  portalUrls: () => ({ investor: read.investor, partner: '', backoffice: '' }),
  platformOf: (ua: string) => (/iPhone/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : null),
}))
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'user-agent': read.agent }),
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
const { default: Page } = await import('./page')

const ios = 'https://testflight.apple.com/join/AbCd1234'
const android = 'https://play.google.com/apps/testing/app.onevest.demo'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/141.0 Mobile Safari/537.36'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0 Safari/537.36'

const visit = async (links: unknown, agent: string) => {
  read.links = links
  read.agent = agent
  const html = renderToStaticMarkup(await Page())
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return { html, doc, text: doc.body.textContent ?? '' }
}

afterEach(() => {
  read.app = undefined
  read.investor = 'https://investisseur.1vest.app'
})

describe('the app’s page', () => {
  it('sends a phone with its link to its store, with no screen', async () => {
    await expect(visit({ ios, android }, IPHONE)).rejects.toThrow(`redirect ${ios}`)
    await expect(visit({ ios, android }, ANDROID)).rejects.toThrow(`redirect ${android}`)
  })

  it('offers a computer both stores and the QR code of this page (state 1)', async () => {
    const { doc, text } = await visit({ ios, android }, WINDOWS)
    expect(read.app).toBe('Application mobile')
    expect(doc.querySelector('h1')?.textContent).toBe('L’application 1vest')
    const stores = [...doc.querySelectorAll('section.iv-box a')].map((a) => [
      a.getAttribute('href'),
      a.getAttribute('target'),
    ])
    expect(stores).toEqual([
      [ios, '_blank'],
      [android, '_blank'],
    ])
    expect(doc.querySelector('.iv-qr--lg')?.getAttribute('aria-label')).toBe(
      'Code QR de cette page',
    )
    expect(doc.querySelector('.inv-app-page__choose')?.textContent).toBe(
      'Choisissez le système de votre téléphone.',
    )
    expect(text.includes('Continuer sur le site')).toBe(true)
    expect(text.includes('proposée sur')).toBe(false)
  })

  it('shows only the store that has its link, and says so (state 2)', async () => {
    const { doc, text } = await visit({ ios, android: null }, WINDOWS)
    expect(doc.querySelectorAll('section.iv-box').length).toBe(1)
    expect(doc.querySelector('section.iv-box h2')?.textContent).toBe('Sur iPhone')
    expect(text.includes('L’application est proposée sur iPhone.')).toBe(true)
    expect(doc.querySelector('.iv-qr--lg') !== null).toBe(true)
    expect(doc.querySelector('.inv-app-page__choose')).toBe(null)
    const other = await visit({ ios: null, android }, WINDOWS)
    expect(other.doc.querySelector('section.iv-box h2')?.textContent).toBe('Sur Android')
    expect(other.text.includes('L’application est proposée sur Android.')).toBe(true)
  })

  it('shows no QR code without the portal’s own address', async () => {
    read.investor = ''
    const { doc } = await visit({ ios, android }, WINDOWS)
    expect(doc.querySelector('.iv-qr')).toBe(null)
    expect(doc.querySelectorAll('section.iv-box').length).toBe(2)
  })

  it('tells a phone whose platform has no link (state 4 a)', async () => {
    const { doc, text } = await visit({ ios, android: null }, ANDROID)
    expect(doc.querySelector('.iv-banner strong')?.textContent).toBe(
      'L’application n’est pas proposée sur Android',
    )
    expect(text.includes('depuis ce téléphone')).toBe(true)
    expect(doc.querySelector('section.iv-box')).toBe(null)
    expect(doc.querySelector('a.iv-button--primary')?.getAttribute('href')).toBe('/connexion')
    const iphone = await visit({ ios: null, android }, IPHONE)
    expect(iphone.doc.querySelector('.iv-banner strong')?.textContent).toBe(
      'L’application n’est pas proposée sur iPhone',
    )
  })

  it('says the app is not offered without any link, or when they cannot be read (state 3)', async () => {
    for (const links of [{ ios: null, android: null }, new Error('app-links: 503')]) {
      const { doc } = await visit(links, IPHONE)
      expect(doc.querySelector('.iv-banner strong')?.textContent).toBe(
        'L’application n’est pas proposée en ce moment',
      )
      expect(doc.querySelector('.iv-qr')).toBe(null)
      expect(doc.querySelector('section.iv-box')).toBe(null)
    }
  })
})

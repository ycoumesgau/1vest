import { LEGAL_PAGES, locales } from '@1vest/i18n'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LegalDocument, type LegalPage, legalSections } from './legal'

const pages = Object.keys(LEGAL_PAGES) as LegalPage[]

describe('the footer pages', () => {
  it('say in each language that 1vest is a fictitious company, and fill every placeholder', () => {
    for (const locale of locales)
      for (const page of pages) {
        const html = renderToStaticMarkup(<LegalDocument page={page} locale={locale} />)
        expect(html.includes('{{'), `${page} ${locale}`).toBe(false)
        expect(html.includes('demo@1vest.app'), `${page} ${locale}`).toBe(true)
      }
    const fictitious = {
      fr: /1vest n’existe pas/,
      en: /1vest does not exist/,
    }
    for (const locale of locales) {
      const text = [...pages.flatMap((p) => legalSections(p, locale).map((s) => s.body))].join(' ')
      expect(fictitious[locale].test(text), locale).toBe(true)
    }
  })

  it('names the services that receive data on the privacy page', () => {
    const text = legalSections('privacy', 'en')
      .map((s) => s.body)
      .join(' ')
    for (const name of ['Vercel', 'Supabase', 'Resend', 'Mistral', 'Vertex'])
      expect(text.includes(name), name).toBe(true)
  })

  it('gives Google Play an account deletion section, by its anchor, in each language', () => {
    const anchors = { fr: 'supprimer-mon-compte', en: 'delete-my-account' } as const
    for (const locale of locales) {
      const html = renderToStaticMarkup(<LegalDocument page="privacy" locale={locale} />)
      const at = html.indexOf(`id="${anchors[locale]}"`)
      expect(at >= 0, locale).toBe(true)
      // The steps (whom to write to), what is erased and what is kept, in that one section.
      const section = html.slice(at, html.indexOf('</section>', at))
      expect(section.includes('demo@1vest.app'), locale).toBe(true)
      expect(/1vest Démo/.test(section), locale).toBe(true)
      expect(/(effacés|Erased)/.test(section), locale).toBe(true)
      expect(/(Est conservé|Kept)/.test(section), locale).toBe(true)
      // The delay, and that a demo profile is not deleted.
      expect(/(un mois|one month)/.test(section), locale).toBe(true)
      // The path in the app (INV-103), erasing at once (#1105).
      expect(
        /(« Sécurité et préférences », et choisissez « Supprimer mon compte » ; la suppression est faite tout de suite|« Security and preferences », and choose « Delete my account »; the deletion is done at once)/.test(
          section,
        ),
        locale,
      ).toBe(true)
      // An order is cancelled only before its signature: the page does not promise more.
      expect(
        /(pas encore signée est annulée|not yet signed is cancelled)/.test(section),
        locale,
      ).toBe(true)
      expect(/(profils de démonstration|Demonstration profiles)/.test(section), locale).toBe(true)
    }
  })
})

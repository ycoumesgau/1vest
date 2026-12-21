import type { PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'
import { checkTemplate, EmailTemplates } from '../collections/EmailTemplates'
import { renderSignIn, withCodeBox } from './render'
import {
  defaultTemplate,
  EMAIL_TEMPLATE_KEYS,
  refreshedFooter,
  templateProblems,
} from './templates'

const params = {
  code: '482913',
  link: 'https://investor.example.test/auth/link?token=abc',
  requestedAt: '2026-11-25T08:42:00.000Z',
  device: 'iPhone',
  validMinutes: '10',
}

describe('e-mail templates', () => {
  it('names the sender in the footer, and brings a stored footer still at its former default to it', () => {
    const fr = defaultTemplate('sign-in.investor', 'fr').footer
    const en = defaultTemplate('sign-in.investor', 'en').footer
    expect(fr.includes('demo@1vest.app')).toBe(true)
    expect(en.includes('demo@1vest.app')).toBe(true)
    const formerFr = fr.replace(
      ' Cet e-mail part de demo@1vest.app, l’adresse de la démonstration.',
      '',
    )
    const formerEn = en.replace(' This e-mail comes from demo@1vest.app, the demo’s address.', '')
    expect([formerFr === fr, formerEn === en]).toEqual([false, false])
    expect(refreshedFooter(formerFr, 'fr')).toBe(fr)
    expect(refreshedFooter(formerEn, 'en')).toBe(en)
    // A builder's footer, the current one, the other language's and none stay as they are.
    expect(refreshedFooter(`${formerFr} Merci.`, 'fr')).toBeNull()
    expect(refreshedFooter(fr, 'fr')).toBeNull()
    expect(refreshedFooter(formerFr, 'en')).toBeNull()
    expect(refreshedFooter(null, 'fr')).toBeNull()
  })

  it('seeds a sendable template for every key, in French and in English', () => {
    for (const key of EMAIL_TEMPLATE_KEYS) {
      for (const locale of ['fr', 'en'] as const) {
        expect(templateProblems(defaultTemplate(key, locale)), `${key} ${locale}`).toEqual([])
      }
    }
  })

  it('refuses a placeholder the domain does not fill, an empty field, a body without the code', () => {
    const base = defaultTemplate('sign-in.investor', 'fr')
    expect(templateProblems({ ...base, subject: 'Bonjour {{name}}' }).length).toBe(1)
    expect(templateProblems({ ...base, footer: ' ' }).length).toBe(1)
    expect(templateProblems({ ...base, body: 'Cliquez sur le lien.' })).toEqual([
      'body must hold {{code}}',
    ])
  })

  it('keeps the code and the link out of the subject, the button and the footer', () => {
    const base = defaultTemplate('sign-in.investor', 'fr')
    for (const field of ['subject', 'action', 'footer'] as const) {
      for (const name of ['code', 'link']) {
        expect(templateProblems({ ...base, [field]: `Votre code {{${name}}}` }), field).toEqual([
          `${field} uses {{${name}}}, which belongs in the body only`,
        ])
      }
    }
  })

  it('renders the code in its own box, the date and device of the request, the link and the footer', () => {
    const fr = renderSignIn(defaultTemplate('sign-in.investor', 'fr'), 'fr', params)
    expect(fr.subject).toBe('Votre lien de connexion à l’espace investisseur')
    // One word, no space inside: a double tap selects it whole and a paste gives the code.
    expect(fr.text.includes('saisissez ce code\u00a0:\n\n482913')).toBe(true)
    expect(fr.text.includes('482 913')).toBe(false)
    expect(fr.text.includes('25 novembre 2026 à 09:42')).toBe(true)
    expect(fr.text.includes('appareil : iPhone')).toBe(true)
    expect(fr.text.includes('valable 10 minutes')).toBe(true)
    expect(fr.text.includes(`Me connecter : ${params.link}`)).toBe(true)
    expect(fr.text.includes('@1vest.app')).toBe(true)
    expect(fr.text.includes('Démonstration.')).toBe(true)
    expect(/\{\{|\}\}/.test(fr.text + fr.html + fr.subject)).toBe(false)
    const en = renderSignIn(defaultTemplate('sign-in.partner', 'en'), 'en', {
      ...params,
      device: '',
    })
    expect(en.text.includes('25 November 2026 at 09:42')).toBe(true)
    expect(en.text.includes('device: not identified')).toBe(true)
    expect(en.text.includes(`Sign in: ${params.link}`)).toBe(true)
  })

  it('sets the code in a box of its own, in one selectable word shown in two groups', () => {
    const { html } = renderSignIn(defaultTemplate('sign-in.investor', 'fr'), 'fr', params)
    const digits = html.match(/font-size:28px[^>]*>(.*?)<\/p>/)?.[1]
    expect(digits?.replace(/<[^>]+>/g, '')).toBe('482913')
    expect(digits?.includes('<span style="margin-left:.45em">913</span>')).toBe(true)
    // Nowhere else in the page, and the box comes after the button.
    expect(html.split('482913').length - 1).toBe(0)
    expect(html.indexOf('Me connecter') < html.indexOf('font-size:28px')).toBe(true)
    expect(html.includes('ce code')).toBe(true)
  })

  it('takes the code out of a stored sentence that still holds it, as the former default did', () => {
    const former = {
      ...defaultTemplate('sign-in.investor', 'fr'),
      body: 'Ce lien est valable {{validMinutes}} minutes.\n\nVous pouvez aussi ouvrir l’espace vous-même et saisir le code {{code}}.',
    }
    const mail = renderSignIn(former, 'fr', params)
    expect(mail.text.includes('et saisir le code\u00a0:\n\n482913')).toBe(true)
    // No paragraph made of a lone full stop, and the code is in the box only.
    expect(mail.text.split('\n\n').includes('.')).toBe(false)
    expect(mail.text.includes('code 482913')).toBe(false)
  })

  it('escapes the sentence and the digits of the code box', () => {
    const template = {
      ...defaultTemplate('sign-in.investor', 'fr'),
      body: 'Ouvrez <b>x</b> & "q" :\n\n{{code}}',
    }
    const { html } = renderSignIn(template, 'fr', { ...params, code: '<i>913' })
    expect(html.includes('Ouvrez &lt;b&gt;x&lt;/b&gt; &amp; &quot;q&quot;')).toBe(true)
    expect(html.includes('<b>x')).toBe(false)
    expect(html.includes('<i>')).toBe(false)
    expect(html.includes('&lt;i&gt;<span')).toBe(true)
  })

  it('escapes what a builder or a parameter could slip into the HTML', () => {
    const template = { ...defaultTemplate('sign-in.investor', 'fr'), action: '<b>Go</b>' }
    const html = renderSignIn(template, 'fr', {
      ...params,
      link: 'https://x/?a="><script>',
      // The device comes from the request's user agent, which the visitor chooses.
      device: '<img src=x onerror=alert(1)>',
    }).html
    expect(html.includes('<script>')).toBe(false)
    expect(html.includes('<b>')).toBe(false)
    expect(html.includes('<img')).toBe(false)
  })
})

describe('the code taken out of the body (withCodeBox)', () => {
  it('leaves a body without the code as it is', () => {
    expect(withCodeBox(['A', 'B'], 'fr')).toEqual({ body: ['A', 'B'] })
  })

  it('takes the sentence before a code that stands alone, when it ends in a colon', () => {
    expect(withCodeBox(['A', 'Saisissez ce code\u00a0:', '{{code}}', 'B'], 'fr')).toEqual({
      body: ['A', 'B'],
      code: { lead: 'Saisissez ce code\u00a0:' },
    })
    // A sentence that asks for nothing is not the box's.
    expect(withCodeBox(['A', '{{code}}'], 'fr')).toEqual({ body: ['A'], code: {} })
  })

  it('cuts a sentence that holds the code, and keeps what follows it as a paragraph', () => {
    expect(withCodeBox(['A', 'Votre code : {{code}}. Il est valable 10 minutes.'], 'fr')).toEqual({
      body: ['A', 'Il est valable 10 minutes.'],
      code: { lead: 'Votre code\u00a0:' },
    })
    expect(withCodeBox(['Enter the code {{code}}.'], 'en')).toEqual({
      body: [],
      code: { lead: 'Enter the code:' },
    })
  })
})

describe('EmailTemplates collection', () => {
  const anonymous = { user: null, context: {} } as unknown as PayloadRequest
  const builder = { user: { id: 1 }, context: {} } as unknown as PayloadRequest
  type AccessFn = (args: { req: PayloadRequest }) => unknown
  const access = EmailTemplates.access as Record<'read' | 'create' | 'update' | 'delete', AccessFn>

  it('refuses every operation to an anonymous caller, and deletion to everyone', () => {
    for (const verb of ['read', 'create', 'update', 'delete'] as const) {
      expect(access[verb]({ req: anonymous }), verb).toBe(false)
    }
    expect(access.delete({ req: builder })).toBe(false)
    expect(access.update({ req: builder })).toBe(true)
  })

  it('checks the text before it is saved', () => {
    expect(EmailTemplates.hooks?.beforeValidate?.includes(checkTemplate)).toBe(true)
    const run = (data: Record<string, unknown>) =>
      checkTemplate({ data, req: builder, operation: 'update' } as never)
    expect(() => run({ ...defaultTemplate('sign-in.investor', 'fr') })).not.toThrow()
    expect(() => run({ ...defaultTemplate('sign-in.investor', 'fr'), body: 'no code' })).toThrow()
  })
})

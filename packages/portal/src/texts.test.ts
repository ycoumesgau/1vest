import {
  catalogue,
  codeCatalogue,
  keepReplacements,
  onTextRead,
  replacementFits,
  replacements,
  setReplacements,
  t,
} from '@1vest/i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { textsFromCore } from './texts'

/** The interface texts replaced in the CMS (foundations 2), as `t()` reads them. */
const TITLE = 'portal.signin.title'
const NAMED = 'portal.who.line'

afterEach(() => {
  setReplacements({})
  onTextRead(null)
  vi.unstubAllGlobals()
})

describe('the texts replaced in the CMS', () => {
  it('reads a replacement in its own language only, else the code’s text', () => {
    setReplacements({ fr: { [TITLE]: 'Connexion à la démo' } })
    expect([t(TITLE, 'fr'), t(TITLE, 'en')]).toEqual([
      'Connexion à la démo',
      codeCatalogue('en')[TITLE],
    ])
    expect(catalogue('fr')[TITLE]).toBe('Connexion à la démo')
    expect(codeCatalogue('fr')[TITLE]).not.toBe('Connexion à la démo')
    // The whole set at once: a key left out is the code's again.
    setReplacements({ en: { [TITLE]: 'Demo sign-in' } })
    expect([t(TITLE, 'fr'), t(TITLE, 'en'), catalogue('fr')[TITLE]]).toEqual([
      codeCatalogue('fr')[TITLE],
      'Demo sign-in',
      codeCatalogue('fr')[TITLE],
    ])
    expect(replacements()).toEqual({ fr: {}, en: { [TITLE]: 'Demo sign-in' } })
  })

  it('drops a replacement that does not fit: an unknown key, a blank, other placeholders or braces', () => {
    const base = codeCatalogue('fr')[NAMED]
    expect(base.includes('{{name}}') && base.includes('{{role}}')).toBe(true)
    const tries = {
      'portal.unknown': 'Texte',
      [TITLE]: '  ',
      [NAMED]: 'Sans le nom, {{role}}',
    }
    setReplacements({ fr: tries })
    expect(replacements()).toEqual({ fr: {}, en: {} })
    expect([
      replacementFits(NAMED, 'fr', '{{role}} : {{name}}'),
      replacementFits(NAMED, 'fr', '{{ name }}, {{role}}'),
      replacementFits(NAMED, 'fr', '{{name}}, {{role}} {{date}}'),
      replacementFits(NAMED, 'fr', '{{name}}, {{role}} }}'),
      replacementFits(NAMED, 'fr', '{{name}}, {{role}}, {{name}}'),
      replacementFits(NAMED, 'fr', 42),
    ]).toEqual([true, false, false, false, false, false])
    // `{in}`, filled by hand on a few screens, counts as a placeholder too.
    const IN = 'inv.file.tax.tin.in'
    expect(codeCatalogue('fr')[IN].includes('{in}')).toBe(true)
    expect([
      replacementFits(IN, 'fr', 'Numéro fiscal {in}'),
      replacementFits(IN, 'fr', 'Numéro fiscal'),
      replacementFits(IN, 'fr', 'Numéro fiscal {in} {pays}'),
      replacementFits(IN, 'fr', 'Numéro fiscal {in} }'),
    ]).toEqual([true, false, false, false])
    // Held elsewhere: the sign-in e-mail's template and the mailbox's labels.
    const signIn = 'email.sign_in.investor.subject'
    const label = Object.keys(codeCatalogue('fr')).find((k) => k.startsWith('email.label.'))
    expect([
      replacementFits(signIn, 'fr', 'Votre code'),
      replacementFits(String(label), 'fr', 'Étiquette'),
    ]).toEqual([false, false])
  })

  it('holds one set for every copy of the package a server bundles (its start, its pages)', async () => {
    vi.resetModules()
    const start = await import('@1vest/i18n')
    vi.resetModules()
    const pages = await import('@1vest/i18n')
    expect(start === pages).toBe(false)
    start.setReplacements({ fr: { [TITLE]: 'Connexion à la démo' } })
    const read = vi.fn()
    start.onTextRead(read)
    expect([pages.t(TITLE, 'fr'), pages.replacements().fr?.[TITLE]]).toEqual([
      'Connexion à la démo',
      'Connexion à la démo',
    ])
    // A page's read is what keeps the set fresh: the start's refresh hears it.
    expect(read.mock.calls.length > 0).toBe(true)
    pages.setReplacements({})
    pages.onTextRead(null)
  })

  it('reads them again in the background once old, keeps them on a failure, and waits when asked', async () => {
    let clock = 0
    const load = vi.fn(async () => ({ fr: { [TITLE]: `Titre ${load.mock.calls.length}` } }))
    const fresh = keepReplacements(load, 60_000, () => clock)
    await fresh()
    expect([load.mock.calls.length, t(TITLE, 'fr')]).toEqual([1, 'Titre 1'])
    clock = 59_000
    t(TITLE, 'fr')
    await fresh()
    expect(load.mock.calls.length).toBe(1)
    clock = 61_000
    t(TITLE, 'fr')
    expect(load.mock.calls.length).toBe(2)
    await fresh()
    expect(t(TITLE, 'fr')).toBe('Titre 2')
    load.mockRejectedValueOnce(new Error('core is down'))
    clock = 200_000
    await fresh()
    expect([load.mock.calls.length, t(TITLE, 'fr')]).toEqual([3, 'Titre 2'])
    // A failed read waits its minute too: core down is not asked at each text read.
    clock = 201_000
    t(TITLE, 'fr')
    await fresh()
    expect(load.mock.calls.length).toBe(3)
    clock = 261_000
    await fresh()
    expect([load.mock.calls.length, t(TITLE, 'fr')]).toEqual([4, 'Titre 4'])
  })

  it('reads them from core with the portals’ key, and fails on any other answer', async () => {
    const fetch = vi.fn(async () => Response.json({ texts: { fr: { [TITLE]: 'Titre' } } }))
    vi.stubGlobal('fetch', fetch)
    const env = { CORE_URL: 'https://core.test', PORTAL_KEY: 'k'.repeat(40) }
    expect(await textsFromCore(env)).toEqual({ fr: { [TITLE]: 'Titre' } })
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://core.test/v1/texts')
    expect((init.headers as Record<string, string>)['x-portal-key']).toBe('k'.repeat(40))
    expect(init.signal).toBeInstanceOf(AbortSignal)
    // Three seconds at most, then the code's texts stand.
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    await textsFromCore(env)
    expect(timeout).toHaveBeenCalledWith(3_000)
    fetch.mockResolvedValueOnce(Response.json({ error: 'not_found' }, { status: 404 }))
    await expect(textsFromCore(env)).rejects.toThrow('texts: 404')
  })
})

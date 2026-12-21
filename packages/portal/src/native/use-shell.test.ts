import { describe, expect, it } from 'vitest'
import { readWebMessage, SHELL_EVENT, wire } from './grammar'
import { openPhoneSettings, scanPiece, stepOnPage } from './use-shell'

const RAIL = '.iv-journey__rail [aria-current="step"]'

/**
 * A page as far as `stepOnPage` reads it: the rail's current step, a status timeline's own
 * current step (outside the rail), and the title.
 */
function doc(current: { label: string } | null, h1: string | null, timeline = false) {
  const step = current && {
    textContent: `2${current.label}en cours`,
    lastElementChild: { firstChild: { textContent: current.label } },
  }
  const other = timeline && {
    textContent: 'En cours : Vous complétez et signez',
    lastElementChild: { firstChild: { textContent: 'En cours : Vous complétez et signez' } },
  }
  return {
    querySelector: (selector: string) =>
      selector === RAIL
        ? step
        : selector === '[aria-current="step"]'
          ? step || other || null
          : selector === 'h1' && h1
            ? { textContent: h1 }
            : null,
  } as unknown as Document
}

/** The shell as the page sees it: its poster, and its answers on `window`. */
function shell() {
  const target = new EventTarget()
  const posted: string[] = []
  const at = {
    navigator: { userAgent: 'Mozilla/5.0 (iPhone) OnevestDemoApp/0.1.0' },
    ReactNativeWebView: { postMessage: (data: string) => posted.push(data) },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  }
  const answer = (detail: unknown) => target.dispatchEvent(new CustomEvent(SHELL_EVENT, { detail }))
  const asked = () => {
    const m = readWebMessage(posted.at(-1))
    return m?.type === 'scan.request' ? m : null
  }
  return { at, answer, asked, posted }
}

describe('the step a page shows', () => {
  it('is the journey’s current step, without its number or its hidden state', () => {
    expect(stepOnPage(doc({ label: 'Identité' }, 'Votre pièce d’identité'))).toBe('Identité')
  })

  it('is the page’s title when only a status timeline marks a current step', () => {
    expect(stepOnPage(doc(null, 'Mettre à jour votre dossier', true))).toBe(
      'Mettre à jour votre dossier',
    )
  })

  it('is the page’s title outside a journey, on one line and at most 60 characters', () => {
    expect(stepOnPage(doc(null, '  Mettre à jour\n  votre dossier '))).toBe(
      'Mettre à jour votre dossier',
    )
    expect(stepOnPage(doc(null, 'x'.repeat(80)))).toHaveLength(60)
    expect(stepOnPage(doc(null, null))).toBe('')
    expect(stepOnPage(null)).toBe('')
  })
})

describe('a piece scanned in the app', () => {
  it('is one page, a JPEG named after the step', async () => {
    const { at, answer, asked } = shell()
    const pending = scanPiece('Prendre une photo', at, doc({ label: 'Identité' }, null))
    const request = asked()
    expect(request).toMatchObject({ pages: 1, step: 'Identité' })
    answer(
      wire({
        type: 'scan.result',
        id: request?.id ?? '',
        pages: [{ mimeType: 'image/jpeg', base64: btoa('\xff\xd8\xff') }],
      }),
    )
    const file = await pending
    expect([file?.name, file?.type, file?.size]).toEqual(['Identité.jpg', 'image/jpeg', 3])
  })

  it('names the step by the fallback when the page shows none, and is null when cancelled', async () => {
    const { at, answer, asked } = shell()
    const pending = scanPiece('  Prendre une photo ', at, doc(null, null))
    const request = asked()
    expect(request?.step).toBe('Prendre une photo')
    answer(wire({ type: 'scan.cancelled', id: request?.id ?? '' }))
    expect(await pending).toBeNull()
  })
})

describe('« Ouvrir les réglages » (#714)', () => {
  it('asks the shell for the app’s page in the phone’s settings, and nothing outside it', () => {
    const { at, posted } = shell()
    expect(openPhoneSettings(at)).toBe(true)
    expect(readWebMessage(posted.at(-1))).toEqual({ type: 'settings.open' })
    const browser = { ...at, navigator: { userAgent: 'Mozilla/5.0 (iPhone)' } }
    expect(openPhoneSettings(browser)).toBe(false)
    expect(posted.length).toBe(1)
  })
})

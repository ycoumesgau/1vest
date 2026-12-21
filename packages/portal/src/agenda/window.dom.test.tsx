// @vitest-environment happy-dom
// « Ajouter à mon agenda » (lot 7, #439 step 1c): INV-27's window (D1 v236 `CalendrierAgenda*`)
// and PAR-27's (D2 v153 `PAR-27-etats` 7 to 10). The offers by device, the preview, the QR code
// and the phone opening it, « Régénérer le lien », « Copier le lien », a failure.

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Device, FeedAudience } from './addresses'
import { type AgendaActions, AgendaPage, AgendaSent, AgendaWindow } from './window'

const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/portefeuille/calendrier',
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const BASE = 'https://investisseur.example.test'
const TOKEN = `${'a'.repeat(22)}.${'b'.repeat(43)}`
const NEW_TOKEN = `${'c'.repeat(22)}.${'d'.repeat(43)}`
const LINK = 'e'.repeat(43)

let root: Root | undefined
let host: HTMLElement

function actions(overrides: Partial<AgendaActions> = {}): AgendaActions {
  return {
    open: vi.fn(async () => ({ token: TOKEN })),
    preview: vi.fn(async () => ({
      entries: [
        { date: '2026-12-04', title: '1vest : distribution', detail: '' },
        { date: '2026-12-15', title: '1vest : assemblée', detail: 'Maëlle Quintrel' },
      ],
      more: ['capital_call', 'file_update'],
    })),
    renew: vi.fn(async () => ({ token: NEW_TOKEN })),
    link: vi.fn(async () => ({ id: 'link-1', token: LINK, expiresAt: '2099-01-01T00:00:00.000Z' })),
    linkState: vi.fn(async () => 'waiting' as const),
    ...overrides,
  }
}

async function render(
  audience: FeedAudience,
  device: Device,
  calls: AgendaActions,
  extra: { group?: boolean; page?: string } = {},
) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => {
    root?.render(
      <>
        <AgendaSent audience={audience} locale="fr" />
        <AgendaWindow
          audience={audience}
          base={BASE}
          device={device}
          actions={calls}
          locale="fr"
          {...extra}
        />
      </>,
    )
  })
}

const buttonNamed = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
const linkNamed = (name: string) =>
  [...document.querySelectorAll('a')].find((a) => a.textContent?.includes(name))
const dialog = () => document.querySelector('[role="dialog"]')
const offers = () =>
  [...(dialog()?.querySelectorAll('.iv-listitem__title') ?? [])].map((e) => e.textContent)

async function openWindow() {
  await act(async () => {
    buttonNamed('Ajouter à mon agenda')?.click()
  })
}

beforeEach(() => {
  vi.useRealTimers()
  router.push.mockClear()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  host?.remove()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('INV-27 « Ajouter à mon agenda »', () => {
  it('on a Mac: Apple’s Calendar by webcal, then Google, Outlook and the phone', async () => {
    const calls = actions()
    await render('investor', 'mac', calls)
    await openWindow()
    expect(calls.open).toHaveBeenCalledTimes(1)
    expect(calls.preview).toHaveBeenCalledWith('fr')
    expect(dialog()?.textContent?.includes('Recevoir vos échéances dans votre agenda')).toBe(true)
    expect(dialog()?.textContent?.includes('Recommandé sur ce Mac')).toBe(true)
    const primary = linkNamed('Ajouter au Calendrier d’Apple')
    expect(primary?.getAttribute('href')).toBe(
      `webcal://investisseur.example.test/flux-agenda/${TOKEN}.ics`,
    )
    // A webcal link opens the device's calendar, not a new tab.
    expect(primary?.hasAttribute('target')).toBe(false)
    expect(offers()).toEqual(['Google Agenda', 'Outlook', 'Sur votre téléphone'])
    const google = linkNamed('Google Agenda')
    expect(google?.getAttribute('href')).toBe(
      `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(
        `webcal://investisseur.example.test/flux-agenda/${TOKEN}.ics`,
      )}`,
    )
    expect(google?.getAttribute('target')).toBe('_blank')
    expect(google?.getAttribute('rel')).toBe('noopener noreferrer')
    const outlook = linkNamed('Outlook')
    expect(
      outlook
        ?.getAttribute('href')
        ?.includes(
          `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(
            `${BASE}/flux-agenda/${TOKEN}.ics`,
          )}&name=`,
        ),
    ).toBe(true)
  })

  it('shows what the calendar will hold: the first entries, then the other kinds to come', async () => {
    await render('investor', 'mac', actions())
    await openWindow()
    const text = dialog()?.textContent ?? ''
    expect(text).toContain('Ce que votre agenda affichera')
    expect(text).toContain('vendredi 4 décembre 2026')
    expect(text).toContain('1vest : distribution')
    expect(text).toContain('1vest : appel de fonds, mise à jour de votre dossier…')
    // An investor's entry has no description line.
    expect(text.includes('Description')).toBe(false)
  })

  it('on a PC: Outlook on the web first, then Apple’s Calendar, Google and the phone', async () => {
    await render('investor', 'pc', actions())
    await openWindow()
    expect(dialog()?.textContent?.includes('Recommandé sur ce PC')).toBe(true)
    expect(
      linkNamed('Ajouter à Outlook')
        ?.getAttribute('href')
        ?.includes('https://outlook.live.com/calendar/0/addfromweb?url='),
    ).toBe(true)
    expect(offers()).toEqual(['Calendrier d’Apple', 'Google Agenda', 'Sur votre téléphone'])
  })

  it('an LP team’s window says it holds every entity followed', async () => {
    await render('investor', 'pc', actions(), { group: true })
    await openWindow()
    expect(dialog()?.textContent?.includes('toutes les entités que vous suivez')).toBe(true)
  })

  it('on an iPhone: no code to scan, Google Agenda copies the link', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await render('investor', 'iphone', actions())
    await openWindow()
    expect(dialog()?.textContent?.includes('Recommandé sur cet iPhone')).toBe(true)
    expect(offers()).toEqual(['Google Agenda', 'Outlook'])
    await act(async () => {
      ;(
        [...document.querySelectorAll('button.iv-listitem')].find((b) =>
          b.textContent?.includes('Google Agenda'),
        ) as HTMLButtonElement
      ).click()
    })
    expect(writeText).toHaveBeenCalledWith(`${BASE}/flux-agenda/${TOKEN}.ics`)
    // On a phone the field's help says it was copied, in place of a toast.
    expect(dialog()?.textContent?.includes('Lien copié. Dans votre agenda')).toBe(true)
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('the firm’s copy refused: no copy button, the note holds the renewal, « Fermer » ends it (D2 v162, 9)', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn(async () => {
          throw new Error('denied')
        }),
      },
      configurable: true,
    })
    await render('partner', 'pc', actions())
    await openWindow()
    await act(async () => {
      buttonNamed('Copier le lien')?.click()
    })
    expect(dialog()?.querySelector('.iv-input button')).toBeNull()
    expect(dialog()?.querySelector('.iv-field__help')?.textContent?.startsWith('Collez-le')).toBe(
      true,
    )
    expect(dialog()?.querySelector('.iv-note')?.textContent?.includes('Régénérer le lien')).toBe(
      true,
    )
    const foot = [...(dialog()?.querySelectorAll('.iv-dialog__actions button') ?? [])].map(
      (b) => b.textContent,
    )
    expect(foot).toEqual(['Fermer'])
  })

  it('the firm’s code opened or run out: the banner, a new code, « Fermer » (D2 v162, 7 and 8)', async () => {
    vi.useFakeTimers()
    const calls = actions({ linkState: vi.fn(async () => 'used' as const) })
    await render('partner', 'pc', calls)
    await openWindow()
    await showCode()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(
      dialog()?.querySelector('.iv-banner--success')?.textContent?.includes('Ce code a servi.'),
    ).toBe(true)
    expect(dialog()?.textContent?.includes('Scannez ce code')).toBe(false)
    expect(dialog()?.textContent?.includes('Sur Android')).toBe(false)
    const foot = [...(dialog()?.querySelectorAll('.iv-dialog__actions button') ?? [])].map(
      (b) => b.textContent,
    )
    expect(foot).toEqual(['Fermer'])
    expect(
      buttonNamed('Afficher un nouveau code')?.classList.contains('iv-button--secondary'),
    ).toBe(true)
  })

  it('« Copier le lien » copies the https address and says so', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await render('investor', 'mac', actions())
    await openWindow()
    await act(async () => {
      buttonNamed('Copier le lien')?.click()
    })
    expect(writeText).toHaveBeenCalledWith(`${BASE}/flux-agenda/${TOKEN}.ics`)
    const field = document.querySelector<HTMLInputElement>('input[readonly]')
    expect(field?.value).toBe(`${BASE}/flux-agenda/${TOKEN}.ics`)
    expect(document.querySelector('.iv-toast')?.textContent?.includes('Lien copié.')).toBe(true)
    // On a computer the toast says it; the field's help keeps to how to paste it.
    expect(
      document.querySelector('.iv-field__help')?.textContent?.startsWith('Dans votre agenda'),
    ).toBe(true)
  })

  it('a calendar opened: the window closes and the page asks to confirm the subscription', async () => {
    await render('investor', 'mac', actions())
    await openWindow()
    await act(async () => {
      linkNamed('Ajouter au Calendrier d’Apple')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
    })
    expect(dialog()).toBeNull()
    expect(document.body.textContent?.includes('Confirmez l’abonnement dans votre agenda')).toBe(
      true,
    )
    expect(document.body.textContent?.includes('vos échéances y apparaissent')).toBe(true)
  })

  const showCode = async () => {
    await act(async () => {
      ;(
        [...document.querySelectorAll('button.iv-listitem')].find((b) =>
          b.textContent?.includes('Sur votre téléphone'),
        ) as HTMLButtonElement
      ).click()
    })
  }

  it('the QR code holds the link’s address; once opened, the window says the code was used', async () => {
    vi.useFakeTimers()
    let state: 'waiting' | 'used' = 'waiting'
    const calls = actions({ linkState: vi.fn(async () => state) })
    await render('investor', 'mac', calls)
    await openWindow()
    await showCode()
    expect(calls.link).toHaveBeenCalledTimes(1)
    const qr = document.querySelector('.iv-qr[role="img"]')
    expect(qr?.getAttribute('aria-label')).toBe('Code QR qui abonne l’agenda de votre téléphone')
    expect(qr?.querySelector('path')?.getAttribute('d')?.length ?? 0).toBeGreaterThan(100)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(calls.linkState).toHaveBeenCalledWith('link-1')
    expect(dialog()).not.toBeNull()
    state = 'used'
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    // The phone, or an app before it, opened it: this computer's calendar did not open.
    expect(dialog()?.textContent?.includes('Ce code a servi')).toBe(true)
    // The code and its note give way to the banner; a new code is the secondary action (7).
    expect(document.querySelector('.iv-agenda__qr')).toBeNull()
    expect(dialog()?.textContent?.includes('Ce code est valable 10 minutes')).toBe(false)
    expect(
      buttonNamed('Afficher un nouveau code')?.classList.contains('iv-button--secondary'),
    ).toBe(true)
    expect(document.body.textContent?.includes('Confirmez l’abonnement dans votre agenda')).toBe(
      false,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(9_000)
    })
    expect(calls.linkState).toHaveBeenCalledTimes(2)
    state = 'waiting'
    await act(async () => {
      buttonNamed('Afficher un nouveau code')?.click()
    })
    expect(calls.link).toHaveBeenCalledTimes(2)
    expect(document.querySelector('.iv-qr[role="img"]')).not.toBeNull()
    expect(dialog()?.textContent?.includes('Ce code a servi')).toBe(false)
  })

  it('the code’s link is made as the window opens, and replaced at each opening', async () => {
    const calls = actions()
    await render('investor', 'pc', calls)
    await openWindow()
    expect(calls.link).toHaveBeenCalledTimes(1)
    await showCode()
    // The code shown is the one made at the opening.
    expect(calls.link).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.iv-qr[role="img"]')).not.toBeNull()
    await act(async () => {
      ;(document.querySelector('button[aria-label="Fermer"]') as HTMLButtonElement).click()
    })
    await openWindow()
    expect(calls.link).toHaveBeenCalledTimes(2)
  })

  it('a phone has no code to show: no link is made', async () => {
    const calls = actions()
    await render('investor', 'iphone', calls)
    await openWindow()
    expect(calls.link).not.toHaveBeenCalled()
  })

  it('the answer for a window since closed is dropped: the code shown is the last made', async () => {
    vi.useFakeTimers()
    let first: (made: { id: string; token: string; expiresAt: string }) => void = () => {}
    const end = '2099-01-01T00:00:00.000Z'
    const link = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            first = resolve
          }),
      )
      .mockImplementationOnce(async () => ({ id: 'link-2', token: 'f'.repeat(43), expiresAt: end }))
    const calls = actions({ link })
    await render('investor', 'pc', calls)
    await openWindow()
    await act(async () => {
      ;(document.querySelector('button[aria-label="Fermer"]') as HTMLButtonElement).click()
    })
    await openWindow()
    await act(async () => first({ id: 'link-1', token: LINK, expiresAt: end }))
    await showCode()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(calls.linkState).toHaveBeenCalledWith('link-2')
    expect(
      (calls.linkState as ReturnType<typeof vi.fn>).mock.calls.some(([id]) => id === 'link-1'),
    ).toBe(false)
  })

  it('past its end, the code ran out, even when core no longer answers', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'))
    const calls = actions({
      link: vi.fn(async () => ({
        id: 'link-1',
        token: LINK,
        expiresAt: '2026-12-02T10:00:05.000Z',
      })),
      linkState: vi.fn(async () => {
        throw new Error('core out of reach')
      }),
    })
    await render('investor', 'pc', calls)
    await openWindow()
    await showCode()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(dialog()?.textContent?.includes('Ce code a expiré')).toBe(false)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(dialog()?.textContent?.includes('Ce code a expiré')).toBe(true)
  })

  it('a code that ran out, or a state that could not be asked, says so or asks again', async () => {
    vi.useFakeTimers()
    const states: (() => Promise<'expired'>)[] = [
      async () => {
        throw new Error('core out of reach')
      },
      async () => 'expired',
    ]
    const calls = actions({
      linkState: vi.fn(() => (states.shift() as () => Promise<'expired'>)()),
    })
    await render('investor', 'mac', calls)
    await openWindow()
    await showCode()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(dialog()?.textContent?.includes('Ce code a expiré')).toBe(false)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000)
    })
    expect(dialog()?.textContent?.includes('Ce code a expiré')).toBe(true)
    // Run out, a new code is the main action (8).
    expect(buttonNamed('Afficher un nouveau code')?.classList.contains('iv-button--primary')).toBe(
      true,
    )
  })

  it('« Régénérer le lien » asks first, then every address carries the new token', async () => {
    const calls = actions()
    await render('investor', 'mac', calls)
    await openWindow()
    await act(async () => {
      buttonNamed('Régénérer le lien')?.click()
    })
    const ask = document.querySelector('[role="alertdialog"]')
    expect(ask?.textContent?.includes('Régénérer le lien de votre agenda\u00a0?')).toBe(true)
    // The question takes the window's place (D1 `CalendrierAgendaRegenerer`).
    expect(dialog()).toBeNull()
    expect(calls.renew).not.toHaveBeenCalled()
    await act(async () => {
      ;(
        [...(ask?.querySelectorAll('button') ?? [])].find(
          (b) => b.textContent?.trim() === 'Régénérer le lien',
        ) as HTMLButtonElement
      ).click()
    })
    expect(calls.renew).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(dialog()?.textContent?.includes('Nouveau lien créé')).toBe(true)
    expect(linkNamed('Ajouter au Calendrier d’Apple')?.getAttribute('href')).toBe(
      `webcal://investisseur.example.test/flux-agenda/${NEW_TOKEN}.ics`,
    )
  })

  it('a feed not made: the window says so and offers nothing to follow', async () => {
    await render('investor', 'mac', actions({ open: vi.fn(async () => null) }))
    await openWindow()
    expect(
      dialog()?.textContent?.includes('Le lien de votre agenda n’a pas pu être préparé.'),
    ).toBe(true)
    expect(linkNamed('Ajouter au Calendrier d’Apple')?.hasAttribute('href')).toBe(false)
    expect(document.querySelectorAll('[role="dialog"] a[href]').length).toBe(0)
    // A link with no address followed does nothing: the window stays, nothing is said sent.
    await act(async () => {
      linkNamed('Ajouter au Calendrier d’Apple')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
    })
    expect(dialog()).not.toBeNull()
    expect(document.body.textContent?.includes('Confirmez l’abonnement')).toBe(false)
  })

  it('the firm’s banner is a success; the page left, it does not come back (D2 v162, 6)', async () => {
    await render('partner', 'pc', actions())
    await openWindow()
    await act(async () => {
      linkNamed('Ajouter à Outlook')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
    })
    const banner = document.querySelector('.iv-banner--success')
    expect(banner?.textContent?.includes('Confirmez l’abonnement dans votre agenda.')).toBe(true)
    act(() => root?.unmount())
    await act(async () => {
      await new Promise((done) => setTimeout(done, 0))
    })
    await render('partner', 'pc', actions())
    expect(document.body.textContent?.includes('Confirmez l’abonnement')).toBe(false)
  })

  it('a failure: every way to subscribe waits; « Réessayer » asks again (D1 v246, D2 v162, 1)', async () => {
    const open = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ token: TOKEN })
    const calls = actions({ open })
    await render('investor', 'pc', calls)
    await openWindow()
    const disabled = (name: string) =>
      [...(dialog()?.querySelectorAll('a, button') ?? [])].find((e) =>
        e.textContent?.includes(name),
      )
    expect(disabled('Ajouter à Outlook')?.getAttribute('aria-disabled')).toBe('true')
    expect(disabled('Sur votre téléphone')?.getAttribute('aria-disabled')).toBe('true')
    expect((buttonNamed('Copier le lien') as HTMLButtonElement).disabled).toBe(true)
    expect((buttonNamed('Régénérer le lien') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => {
      buttonNamed('Réessayer')?.click()
    })
    expect(open).toHaveBeenCalledTimes(2)
    expect(dialog()?.textContent?.includes('n’a pas pu être préparé')).toBe(false)
    expect(disabled('Ajouter à Outlook')?.getAttribute('href')?.startsWith('https://')).toBe(true)
    expect((buttonNamed('Copier le lien') as HTMLButtonElement).disabled).toBe(false)
  })

  it('the code’s link not made: the feed waits too, and « Réessayer » makes the link again', async () => {
    const link = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'link-1', token: LINK, expiresAt: '2099-01-01T00:00:00.000Z' })
    const calls = actions({ link })
    await render('investor', 'pc', calls)
    await openWindow()
    expect(dialog()?.textContent?.includes('n’a pas pu être préparé')).toBe(true)
    expect(linkNamed('Ajouter à Outlook')?.hasAttribute('href')).toBe(false)
    await act(async () => {
      buttonNamed('Réessayer')?.click()
    })
    expect(link).toHaveBeenCalledTimes(2)
    expect(linkNamed('Ajouter à Outlook')?.getAttribute('href')?.startsWith('https://')).toBe(true)
  })

  it('a device the window cannot name: « Recommandé », Outlook, no phone and no code (3)', async () => {
    const calls = actions()
    await render('investor', 'other', calls)
    await openWindow()
    expect(dialog()?.querySelector('.iv-agenda__h')?.textContent).toBe('Recommandé')
    expect(linkNamed('Ajouter à Outlook')).toBeDefined()
    expect(offers().includes('Sur votre téléphone')).toBe(false)
    expect(calls.link).not.toHaveBeenCalled()
  })

  it('the clipboard refused: the link’s view says so, its address selected, no toast (9)', async () => {
    const writeText = vi.fn(async () => {
      throw new Error('denied')
    })
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await render('partner', 'pc', actions())
    await openWindow()
    await act(async () => {
      buttonNamed('Copier le lien')?.click()
    })
    expect(dialog()?.textContent?.includes('Le lien n’a pas pu être copié')).toBe(true)
    // D2 v162 names the view and its field otherwise.
    expect(dialog()?.querySelector('h2')?.textContent).toBe('Le lien de votre agenda')
    expect(dialog()?.querySelector('.iv-field__label')?.textContent).toBe('Lien d’abonnement')
    const field = document.querySelector<HTMLInputElement>('input[readonly]')
    expect(document.activeElement === field).toBe(true)
    expect(field?.selectionEnd).toBe(field?.value.length)
    expect(document.querySelector('.iv-toast')).toBeNull()
  })

  it('« Annuler » brings the window back; a renewal that fails leaves nothing busy', async () => {
    const calls = actions({
      renew: vi.fn(async () => {
        throw new Error('core out of reach')
      }),
    })
    await render('investor', 'mac', calls)
    await openWindow()
    await act(async () => {
      buttonNamed('Régénérer le lien')?.click()
    })
    await act(async () => {
      buttonNamed('Annuler')?.click()
    })
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(dialog()?.textContent?.includes('Recommandé sur ce Mac')).toBe(true)
    await act(async () => {
      buttonNamed('Régénérer le lien')?.click()
    })
    await act(async () => {
      ;(
        [
          ...(document.querySelector('[role="alertdialog"]')?.querySelectorAll('button') ?? []),
        ].find((b) => b.textContent?.trim() === 'Régénérer le lien') as HTMLButtonElement
      ).click()
    })
    expect(document.querySelector('[role="alertdialog"]')).toBeNull()
    expect(
      dialog()?.textContent?.includes('Le lien de votre agenda n’a pas pu être préparé.'),
    ).toBe(true)
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()
  })

  it('core out of reach: the window says so, and still opens without its preview', async () => {
    await render(
      'investor',
      'mac',
      actions({
        open: vi.fn(async () => {
          throw new Error('core out of reach')
        }),
        preview: vi.fn(async () => {
          throw new Error('core out of reach')
        }),
      }),
    )
    await openWindow()
    expect(
      dialog()?.textContent?.includes('Le lien de votre agenda n’a pas pu être préparé.'),
    ).toBe(true)
    expect(dialog()?.textContent?.includes('Ce que votre agenda affichera')).toBe(false)
  })
})

describe('PAR-27 « Ajouter à mon agenda »', () => {
  it('on a PC: Outlook, then Google, Apple’s Calendar and the phone; entries with their description', async () => {
    await render('partner', 'pc', actions())
    await openWindow()
    const text = dialog()?.textContent ?? ''
    expect(text).toContain('Recevoir les échéances de vos clients dans votre agenda')
    expect(offers()).toEqual(['Google Agenda', 'Calendrier d’Apple', 'Sur votre téléphone'])
    expect(text).toContain('Description\u00a0: Maëlle Quintrel')
    expect(text).toContain('plusieurs fonds le même jour')
    // A firm's preview names no other kinds: its entries already group them.
    expect(text.includes('1vest : appel de fonds, mise à jour')).toBe(false)
  })

  it('a firm with nothing coming: no preview, not even how a day of several funds reads', async () => {
    await render(
      'partner',
      'pc',
      actions({ preview: vi.fn(async () => ({ entries: [], more: [] })) }),
    )
    await openWindow()
    expect(dialog()?.textContent?.includes('plusieurs fonds le même jour')).toBe(false)
    expect(dialog()?.textContent?.includes('Ce que votre agenda affichera')).toBe(false)
  })

  it('a firm’s detail joins its funds with the page’s separator', async () => {
    await render(
      'partner',
      'pc',
      actions({
        preview: vi.fn(async () => ({
          entries: [{ date: '2026-12-15', title: '1vest : distributions', detail: 'A : x\nB : y' }],
          more: [],
        })),
      }),
    )
    await openWindow()
    expect(dialog()?.textContent?.includes('A : x\u00a0; B : y')).toBe(true)
  })

  it('the link and the code are each a narrow window of their own', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => {}) },
      configurable: true,
    })
    await render('partner', 'pc', actions())
    await openWindow()
    await act(async () => {
      buttonNamed('Copier le lien')?.click()
    })
    expect(dialog()?.textContent?.includes('Copier le lien de votre agenda')).toBe(true)
    await act(async () => {
      buttonNamed('Retour')?.click()
    })
    expect(dialog()?.textContent?.includes('Ce que votre agenda affichera')).toBe(true)
  })
})

describe('INV-27 on a phone: a page of its own (D1 `MCalendrierAgenda*`)', () => {
  async function renderPage(calls: AgendaActions) {
    host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    await act(async () => {
      root?.render(
        <>
          <AgendaSent audience="investor" locale="fr" />
          <AgendaPage
            audience="investor"
            base={BASE}
            device="iphone"
            actions={calls}
            back="/portefeuille/calendrier"
            backLabel="Calendrier"
            locale="fr"
          />
        </>,
      )
    })
  }

  it('on a phone the button leads to the page; elsewhere it opens the window', async () => {
    const calls = actions()
    await render('investor', 'iphone', calls, { page: '/portefeuille/calendrier/agenda' })
    expect(linkNamed('Ajouter à mon agenda')?.getAttribute('href')).toBe(
      '/portefeuille/calendrier/agenda',
    )
    expect(buttonNamed('Ajouter à mon agenda')).toBeUndefined()
    act(() => root?.unmount())
    await render('investor', 'mac', calls, { page: '/portefeuille/calendrier/agenda' })
    expect(buttonNamed('Ajouter à mon agenda')).toBeDefined()
  })

  it('the page opens as shown, with its title in the body and no window', async () => {
    const calls = actions()
    await renderPage(calls)
    expect(calls.open).toHaveBeenCalledTimes(1)
    expect(dialog()).toBeNull()
    expect(
      document.querySelector('.iv-agenda__page > h2')?.textContent ===
        'Recevoir vos échéances dans votre agenda',
    ).toBe(true)
    expect(linkNamed('Ajouter au Calendrier d’Apple')?.getAttribute('href')).toBe(
      `webcal://investisseur.example.test/flux-agenda/${TOKEN}.ics`,
    )
    expect(buttonNamed('Fermer')).toBeUndefined()
  })

  it('the link’s view: « Terminé » goes back to the calendar, before the footnote', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => {}) },
      configurable: true,
    })
    await renderPage(actions())
    await act(async () => {
      buttonNamed('Copier le lien')?.click()
    })
    const done = buttonNamed('Terminé')
    expect(
      done?.closest('.iv-agenda__actions')?.nextElementSibling?.matches('.iv-t-footnote'),
    ).toBe(true)
    await act(async () => done?.click())
    expect(router.push).toHaveBeenCalledWith('/portefeuille/calendrier')
  })

  it('a calendar opened from the page: back to the calendar, which asks to confirm', async () => {
    await renderPage(actions())
    await act(async () => {
      linkNamed('Ajouter au Calendrier d’Apple')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true }),
      )
    })
    expect(router.push).toHaveBeenCalledWith('/portefeuille/calendrier')
    expect(document.body.textContent?.includes('Confirmez l’abonnement dans votre agenda')).toBe(
      true,
    )
  })
  it('after a renewal, the page is brought back to its top, where the banner says it', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const calls = actions()
    await renderPage(calls)
    await act(async () => {
      buttonNamed('Régénérer le lien')?.click()
    })
    await act(async () => {
      ;(
        [
          ...(document.querySelector('[role="alertdialog"]')?.querySelectorAll('button') ?? []),
        ].find((b) => b.textContent?.trim() === 'Régénérer le lien') as HTMLButtonElement
      ).click()
    })
    expect(calls.renew).toHaveBeenCalledTimes(1)
    expect(document.body.textContent?.includes('Nouveau lien créé')).toBe(true)
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 })
    scrollTo.mockRestore()
  })
})

// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountArea, DemoBar } from '../client'
import { MailboxWindow } from './client'

/**
 * The top bar's DemoMailButton (D0 v164) in a portal: it counts the e-mails this browser has not
 * opened, opens the guide's own window (no second window), keeps its count when the box is only
 * opened, drops it as an e-mail is opened, and takes the focus back when the window closes.
 */
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push() {}, replace() {}, back() {}, refresh() {} }),
}))

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const items = [
  {
    id: 'm1',
    to: 'Client du dossier',
    subject: 'Votre code',
    at: '2026-12-15T10:00:00Z',
    run: null,
    how: 'code',
  },
  {
    id: 'm2',
    to: 'Client invité',
    subject: 'Invitation',
    at: '2026-12-15T10:05:00Z',
    run: null,
    how: 'link',
  },
]

let root: Root | undefined
beforeEach(() => {
  window.localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.startsWith('/parcours/boite/'))
        return new Response(JSON.stringify({ subject: 'Votre code', html: '<p>123456</p>' }))
      if (url.startsWith('/parcours/boite')) return new Response(JSON.stringify({ items }))
      return new Response('{}')
    }),
  )
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await act(async () => await new Promise((r) => setTimeout(r, 0)))
}

const page = async (mailbox: boolean) => {
  act(() => root?.unmount())
  document.body.innerHTML = '<div id="page"></div>'
  root = createRoot(document.getElementById('page') as HTMLElement)
  act(() =>
    root?.render(
      <>
        <DemoBar
          guide={{
            links: { home: 'https://1vest.app', seen: 'https://1vest.app/parcours/vu' },
            others: false,
            video: false,
          }}
          locale="fr"
        />
        <div className="iv-webshell__end">
          <AccountArea
            name="Camille Vasseur"
            place="Espace investisseur"
            notifications={[]}
            mailbox={mailbox}
            locale="fr"
          />
        </div>
      </>,
    ),
  )
  await settle()
}

const mailButton = () => document.querySelector<HTMLButtonElement>('.iv-mailbtn__btn')
const windows = () => document.querySelectorAll('.iv-demomail')

describe('the mailbox in the top bar (D0 v164)', () => {
  it('stands just before the bell, once journeys are offered', async () => {
    await page(true)
    const end = document.querySelector('.iv-webshell__end') as HTMLElement
    // The sign-out form follows, hidden.
    expect([...end.children].slice(0, 3).map((c) => c.className)).toEqual([
      'iv-mailbtn',
      'iv-iconbtn',
      'iv-accountbtn',
    ])
    await page(false)
    expect(mailButton()).toBe(null)
  })

  it('opens the guide’s window, keeps its count until an e-mail is opened, gives the focus back', async () => {
    await page(true)
    const button = mailButton() as HTMLButtonElement
    expect(button.getAttribute('aria-label')).toBe('Boîte de démonstration, 2 nouveaux e-mails')
    // Safari does not focus a button it clicks: the focus comes back to it all the same.
    act(() => button.click())
    await settle()
    expect(windows().length).toBe(1)
    const dialog = windows()[0] as HTMLElement
    expect(button.getAttribute('aria-expanded')).toBe('true')
    expect(button.getAttribute('aria-controls')).toBe(dialog.id)
    expect(dialog.id).not.toBe('')
    // Opened, nothing read: the count stays.
    act(() => dialog.querySelector<HTMLButtonElement>('.iv-demomail__head .iv-iconbtn')?.click())
    await settle()
    expect(windows().length).toBe(0)
    expect(document.activeElement).toBe(button)
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(button.getAttribute('aria-label')).toBe('Boîte de démonstration, 2 nouveaux e-mails')
    // An e-mail opened: one left, here and in the guide's menu alike.
    act(() => button.click())
    await settle()
    act(() => document.querySelector<HTMLButtonElement>('.iv-demomail__item')?.click())
    await settle()
    expect(button.getAttribute('aria-label')).toBe('Boîte de démonstration, 1 nouvel e-mail')
    expect(button.querySelector('.iv-iconbtn__badge')?.textContent).toBe('1')
    expect(JSON.parse(window.localStorage.getItem('iv_mailbox_opened') ?? '[]')).toHaveLength(1)
  })
})

describe('the mailbox the guide opens for the file’s client (the review of 16 December 2026)', () => {
  const open = async (first: boolean) => {
    act(() => root?.unmount())
    document.body.innerHTML = '<div id="page"></div>'
    root = createRoot(document.getElementById('page') as HTMLElement)
    const opened: string[] = []
    const lines = [items[1], items[0]] as Parameters<typeof MailboxWindow>[0]['lines']
    act(() =>
      root?.render(
        <MailboxWindow
          open
          first={first}
          onClose={() => {}}
          lines={lines}
          // The invitation is opened already: the code is the newest left.
          isNew={(l) => l.id !== 'm2'}
          onOpened={(id) => opened.push(id)}
          list={undefined}
          onRetry={() => {}}
          locale="fr"
        />,
      ),
    )
    await settle()
    return opened
  }

  it('lands on the newest e-mail not opened yet, never on an empty pane', async () => {
    expect(await open(true)).toEqual(['m1'])
    expect(document.querySelector('.iv-portal-mailframe')?.getAttribute('title')).toBe('Votre code')
  })

  it('stays on the list when the visitor opened it', async () => {
    expect(await open(false)).toEqual([])
    expect(document.querySelector('.iv-portal-mailframe')).toBe(null)
  })
})

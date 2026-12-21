// Several modals over one page (D0 v29), in a DOM (happy-dom): which one holds the page, which
// one answers Escape, where the focus goes back, and a Dialog opened from the drawer. Each
// scenario runs twice: the second time, every modal finds its layer already made. happy-dom
// keeps the focus on an element made inert (docs/pitfalls/2026-11-26-happy-dom-inert-focus.md):
// a browser drops it, as the spy below does.
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BottomSheet, Dialog, HelpPanel, WithHelp } from './app/feedback'
import { CollapsibleWebShell } from './app/shell'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

type HappyWindow = {
  happyDOM: { setViewport(viewport: { width: number; height: number }): void }
}

let root: Root | undefined
const setAttribute = Element.prototype.setAttribute

beforeEach(() => {
  vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
    this: Element,
    name: string,
    value: string,
  ) {
    if (name === 'inert' && this.contains(document.activeElement))
      (document.activeElement as HTMLElement).blur()
    setAttribute.call(this, name, value)
  })
})

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  document.body.className = ''
  vi.restoreAllMocks()
})

function mount(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.lastElementChild as HTMLElement)
  act(() => root?.render(node))
}
const byId = (id: string) => document.getElementById(id) as HTMLElement
const click = (id: string) => act(() => byId(id).click())
const focus = (id: string) => act(() => byId(id).focus())
function key(name: string) {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  act(() => {
    ;(document.activeElement ?? document.body).dispatchEvent(event)
  })
}
const held = () => document.documentElement.classList.contains('iv-scroll-lock')

/** A Dialog A whose « B » opens a sheet B; with `replace`, B takes A's place in one commit. */
function Stack({ replace }: { replace: boolean }) {
  const [a, setA] = useState(false)
  const [b, setB] = useState(false)
  return (
    <div className="iv-app">
      <button type="button" id="open-a" onClick={() => setA(true)}>
        {'A'}
      </button>
      <Dialog
        open={a}
        onClose={() => setA(false)}
        title="A"
        actions={
          <button
            type="button"
            id="to-b"
            onClick={() => {
              if (replace) setA(false)
              setB(true)
            }}
          >
            {'B'}
          </button>
        }
      />
      <BottomSheet open={b} onClose={() => setB(false)} title="B">
        <button type="button" id="close-b" onClick={() => setB(false)}>
          {'fermer B'}
        </button>
        <button type="button" id="close-a" onClick={() => setA(false)}>
          {'fermer A'}
        </button>
      </BottomSheet>
    </div>
  )
}

/** A link that opens the help in a sheet. */
function HelpPage() {
  const [open, setOpen] = useState(false)
  return (
    <div className="iv-app">
      <WithHelp
        sheet
        onClose={() => setOpen(false)}
        help={open && <HelpPanel title="Aide" topics={[]} onClose={() => setOpen(false)} />}
      >
        <button type="button" id="link" onClick={() => setOpen(true)}>
          {'Aide'}
        </button>
      </WithHelp>
    </div>
  )
}

/** A Dialog inside a part of the page that its own « Retirer » removes, and a late paragraph. */
function Removable({ late }: { late: boolean }) {
  const [shown, setShown] = useState(true)
  const [open, setOpen] = useState(false)
  return (
    <div className="iv-app">
      <button type="button" id="open" onClick={() => setOpen(true)}>
        {'Ouvrir'}
      </button>
      {late && <p id="late">{'Arrivé après'}</p>}
      {shown && (
        <section>
          <Dialog
            open={open}
            onClose={() => setOpen(false)}
            title="Retirer ?"
            actions={
              <button type="button" id="drop" onClick={() => setShown(false)}>
                {'Retirer'}
              </button>
            }
          />
        </section>
      )}
    </div>
  )
}

/** A help in a sheet whose answer opens a Dialog (« Voir l'exemple »). */
function HelpWithDialog() {
  const [example, setExample] = useState(false)
  return (
    <div className="iv-app">
      <WithHelp
        sheet
        onClose={() => undefined}
        help={
          <HelpPanel
            title="Aide"
            topics={[
              {
                id: 'ex',
                title: 'Exemple',
                children: (
                  <>
                    <button type="button" id="example" onClick={() => setExample(true)}>
                      {'Voir l’exemple'}
                    </button>
                    <Dialog
                      open={example}
                      onClose={() => setExample(false)}
                      title="Exemple"
                      actions={
                        <button type="button" id="ok" onClick={() => setExample(false)}>
                          {'OK'}
                        </button>
                      }
                    />
                  </>
                ),
              },
            ]}
            onClose={() => undefined}
          />
        }
      >
        <span>{'Étape'}</span>
      </WithHelp>
    </div>
  )
}

/** A drawer whose « Se déconnecter » opens a Dialog. */
function DrawerPage() {
  const [open, setOpen] = useState(false)
  return (
    <CollapsibleWebShell
      title="Portefeuille"
      nav={{
        label: 'Navigation',
        groups: [{ items: [{ href: '#h', label: 'Accueil', icon: 'home', current: true }] }],
        footer: (
          <>
            <button type="button" id="logout" onClick={() => setOpen(true)}>
              {'Se déconnecter'}
            </button>
            {/* A link of the drawer closes it; this one opens the Dialog in the same click. */}
            {/* biome-ignore lint/a11y/useValidAnchor: the drawer closes on a link's click, which this test needs */}
            <a href="#profil" id="link-dialog" onClick={() => setOpen(true)}>
              {'Changer de profil'}
            </a>
            <Dialog
              open={open}
              onClose={() => setOpen(false)}
              title="Se déconnecter ?"
              actions={
                <>
                  <button type="button" id="stay" onClick={() => setOpen(false)}>
                    {'Rester'}
                  </button>
                  <button type="button" id="leave" onClick={() => setOpen(false)}>
                    {'Se déconnecter'}
                  </button>
                </>
              }
            />
          </>
        ),
      }}
    >
      <p>{'Contenu'}</p>
    </CollapsibleWebShell>
  )
}

describe('modals over one page', () => {
  it('a modal closing under another leaves the page held, and the top one gives the focus back to the page', () => {
    mount(<Stack replace={false} />)
    for (const round of [1, 2]) {
      focus('open-a')
      click('open-a')
      focus('to-b')
      click('to-b')
      // The Dialog under the sheet is inert too: only the top modal can be reached.
      expect(`${round}:${document.querySelector('.iv-dialog')?.closest('[inert]') !== null}`).toBe(
        `${round}:true`,
      )
      click('close-a')
      expect(document.querySelector('.iv-dialog')).toBe(null)
      expect(document.querySelector('.iv-sheet')?.closest('[inert]')).toBe(null)
      expect(`${round}:${held()}:${byId('open-a').hasAttribute('inert')}`).toBe(
        `${round}:true:true`,
      )
      click('close-b')
      // B's opener went with A: B gives the focus to A's.
      expect(`${round}:${held()}:${document.activeElement?.id}`).toBe(`${round}:false:open-a`)
    }
  })

  it('a modal that replaces another in one commit gives the focus back to the page control', () => {
    mount(<Stack replace />)
    for (const round of [1, 2]) {
      focus('open-a')
      click('open-a')
      focus('to-b')
      click('to-b')
      expect(document.querySelector('.iv-dialog')).toBe(null)
      expect(document.querySelector('.iv-sheet')?.contains(document.activeElement)).toBe(true)
      click('close-b')
      expect(`${round}:${document.activeElement?.id}`).toBe(`${round}:open-a`)
    }
  })

  it('Escape in a sheet opened over a Dialog closes the sheet only, then the Dialog', () => {
    mount(<Stack replace={false} />)
    for (const round of [1, 2]) {
      focus('open-a')
      click('open-a')
      focus('to-b')
      click('to-b')
      key('Escape')
      expect(`${round}:${document.querySelector('.iv-sheet') === null}`).toBe(`${round}:true`)
      expect(document.querySelector('.iv-dialog')).not.toBe(null)
      expect(document.activeElement?.id).toBe('to-b')
      key('Escape')
      expect(document.querySelector('.iv-dialog')).toBe(null)
      expect(document.activeElement?.id).toBe('open-a')
    }
  })

  it('a Dialog removed while open, the focus in it, gives the focus back to its opener', () => {
    mount(<Removable late={false} />)
    focus('open')
    click('open')
    focus('drop')
    click('drop')
    expect(document.querySelector('.iv-dialog')).toBe(null)
    expect(`${held()}:${document.activeElement?.id}`).toBe('false:open')
  })

  it('a part of the page mounted while a modal is open is inert too, until it closes', async () => {
    mount(<Removable late={false} />)
    focus('open')
    click('open')
    await act(async () => root?.render(<Removable late />))
    expect(byId('late').hasAttribute('inert')).toBe(true)
    key('Escape')
    expect(byId('late').hasAttribute('inert')).toBe(false)
  })

  it('a Dialog opened from the help answers Escape and Tab, and the help stays open', () => {
    mount(<HelpWithDialog />)
    for (const round of [1, 2]) {
      focus('example')
      click('example')
      expect(document.activeElement?.id).toBe('ok')
      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      act(() => {
        byId('ok').dispatchEvent(tab)
      })
      expect(document.activeElement?.id).toBe('ok')
      key('Escape')
      expect(`${round}:${document.querySelector('.iv-dialog') === null}`).toBe(`${round}:true`)
      expect(document.querySelector('.iv-help')).not.toBe(null)
      expect(document.activeElement?.id).toBe('example')
    }
  })

  it('the help gives the focus back to its link, each time it opens', () => {
    mount(<HelpPage />)
    for (const round of [1, 2]) {
      focus('link')
      click('link')
      expect(document.querySelector('.iv-help')).not.toBe(null)
      act(() => (document.querySelector('.iv-help .iv-iconbtn') as HTMLElement).click())
      expect(`${round}:${document.activeElement?.id}`).toBe(`${round}:link`)
    }
  })
})

describe('a Dialog opened from the drawer', () => {
  it('is drawn over the open drawer, which leaves it the keys, and the drawer gets the focus back', () => {
    act(() => (window as unknown as HappyWindow).happyDOM.setViewport({ width: 700, height: 800 }))
    document.body.className = 'iv-app'
    mount(<DrawerPage />)
    const menu = () => document.querySelector('.iv-webshell__menu') as HTMLElement
    const drawerOpen = () =>
      document.querySelector('.iv-webshell')?.classList.contains('is-open') ?? false
    for (const round of [1, 2]) {
      act(() => menu().click())
      expect(drawerOpen()).toBe(true)
      focus('logout')
      click('logout')
      const dialog = document.querySelector('.iv-dialog') as HTMLElement
      expect(`${round}:${dialog.closest('[inert]') === null}`).toBe(`${round}:true`)
      expect(document.activeElement?.id).toBe('stay')
      // Tab stays in the Dialog: the drawer, inert under it, does not take the key.
      const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      act(() => {
        byId('leave').focus()
        byId('leave').dispatchEvent(tab)
      })
      expect(document.activeElement?.id).toBe('stay')
      key('Escape')
      expect(document.querySelector('.iv-dialog')).toBe(null)
      expect(drawerOpen()).toBe(true)
      expect(`${round}:${document.activeElement?.id}`).toBe(`${round}:logout`)
      key('Escape')
      expect(drawerOpen()).toBe(false)
    }
    act(() => (window as unknown as HappyWindow).happyDOM.setViewport({ width: 1024, height: 768 }))
  })

  /** The page outside the shell, a banner, which the drawer and the Dialog both make inert. */
  function mountWithBanner() {
    act(() => (window as unknown as HappyWindow).happyDOM.setViewport({ width: 700, height: 800 }))
    document.body.className = 'iv-app'
    document.body.innerHTML = '<a id="banner" href="#b">Démo</a><div></div>'
    root = createRoot(document.body.lastElementChild as HTMLElement)
    act(() => root?.render(<DrawerPage />))
  }
  const banner = () => byId('banner').hasAttribute('inert')
  const wide = () =>
    act(() => (window as unknown as HappyWindow).happyDOM.setViewport({ width: 1024, height: 768 }))

  it('the drawer closing under the open Dialog leaves the page held, until the Dialog closes', () => {
    mountWithBanner()
    act(() => (document.querySelector('.iv-webshell__menu') as HTMLElement).click())
    click('logout')
    // Past 840 px the drawer closes; the Dialog stays open.
    wide()
    expect(document.querySelector('.iv-dialog')).not.toBe(null)
    expect(`under the Dialog: ${banner()}`).toBe('under the Dialog: true')
    click('stay')
    expect(banner()).toBe(false)
  })

  it('a drawer link that opens the Dialog closes the drawer in the same click, and the page stays held', () => {
    mountWithBanner()
    for (const round of [1, 2]) {
      act(() => (document.querySelector('.iv-webshell__menu') as HTMLElement).click())
      focus('link-dialog')
      click('link-dialog')
      expect(document.querySelector('.iv-webshell')?.classList.contains('is-open')).toBe(false)
      expect(document.querySelector('.iv-dialog')).not.toBe(null)
      expect(`${round}: ${banner()}`).toBe(`${round}: true`)
      click('stay')
      expect(`${round}: ${banner()}`).toBe(`${round}: false`)
    }
    wide()
  })

  it('the Dialog closing first leaves the drawer holding the page, until it closes too', () => {
    mountWithBanner()
    act(() => (document.querySelector('.iv-webshell__menu') as HTMLElement).click())
    click('logout')
    click('stay')
    expect(`under the drawer: ${banner()}`).toBe('under the drawer: true')
    key('Escape')
    expect(banner()).toBe(false)
    wide()
  })
})

/** A page with its banner, and a Dialog. */
function Bannered() {
  const [open, setOpen] = useState(false)
  return (
    <div className="iv-app" id="app">
      <div className="iv-demobanner" id="banner" />
      <button type="button" id="open" onClick={() => setOpen(true)}>
        {'Ouvrir'}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="D"
        actions={
          <button type="button" id="close" onClick={() => setOpen(false)}>
            {'Fermer'}
          </button>
        }
      />
    </div>
  )
}

describe('the demonstration banner under a modal (the owner, 27/11/2026)', () => {
  it('is covered like the rest of the page: nothing places the modal under it', () => {
    mount(<Bannered />)
    click('open')
    expect(held()).toBe(true)
    expect(byId('banner').hasAttribute('inert')).toBe(true)
    expect(byId('app').style.getPropertyValue('--iv-modal-top')).toBe('')
    click('close')
    expect(byId('banner').hasAttribute('inert')).toBe(false)
  })
})

describe('a short form with a head (D1 v222 `ProfilEmail`, `MProfilEmail`)', () => {
  const form = (
    <Dialog
      open
      onClose={() => undefined}
      title="Changer d’adresse e-mail"
      phoneSheet
      actions={<button type="button">{'Recevoir le code'}</button>}
    >
      <p>{'Votre adresse actuelle'}</p>
    </Dialog>
  )
  it('keeps its 440 px with a head and « Fermer » at desk width', () => {
    act(() => (window as unknown as HappyWindow).happyDOM.setViewport({ width: 1024, height: 768 }))
    mount(form)
    const dialog = document.querySelector('[role=dialog]') as HTMLElement
    expect(dialog.className).toBe('iv-dialog')
    expect(dialog.querySelector('.iv-dialog__head > h2')?.textContent).toBe(
      'Changer d’adresse e-mail',
    )
    expect(Boolean(dialog.querySelector('.iv-dialog__head button[aria-label="Fermer"]'))).toBe(true)
    expect(
      dialog.querySelector('.iv-dialog__body')?.classList.contains('iv-dialog__body--stack'),
    ).toBe(true)
  })
  it('is a sheet to its content on a phone, not the full screen', () => {
    act(() => (window as unknown as HappyWindow).happyDOM.setViewport({ width: 390, height: 844 }))
    mount(form)
    const dialog = document.querySelector('[role=dialog]') as HTMLElement
    expect(dialog.className).toBe('iv-sheet')
    expect(Boolean(dialog.closest('.iv-scrim--sheet'))).toBe(true)
    expect(Boolean(dialog.querySelector('.iv-sheet__head'))).toBe(true)
    expect(Boolean(dialog.querySelector('.iv-sheet__foot'))).toBe(true)
    act(() => (window as unknown as HappyWindow).happyDOM.setViewport({ width: 1024, height: 768 }))
  })
})

// The kit's additions granted on #764 and #844 for PAR-71 (D2 v167, v169, v182 15 f):
// StatusBanner's `role`, DocumentBuilder's `shareHasPopup` and `shareBlockedBy`. Absent, each
// changes nothing.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StatusBanner } from './app/feedback'
import { DocumentBuilder } from './business/brand'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

function render(node: React.ReactNode) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => root?.render(node))
}

describe('StatusBanner’s role', () => {
  it('keeps the tone’s role by default: alert for an error, status otherwise', () => {
    render(
      <>
        <StatusBanner tone="error" title="a" locale="fr" />
        <StatusBanner tone="warning" title="b" locale="fr" />
      </>,
    )
    const roles = [...document.querySelectorAll('.iv-banner')].map((b) => b.getAttribute('role'))
    expect(roles).toEqual(['alert', 'status'])
  })

  for (const [role, tone] of [
    ['note', 'warning'],
    ['alert', 'warning'],
    ['status', 'error'],
  ] as const) {
    it(`takes the role « ${role} » it is given, whatever the tone`, () => {
      render(<StatusBanner tone={tone} role={role} title="a" locale="fr" />)
      expect(document.querySelector('.iv-banner')?.getAttribute('role')).toBe(role)
    })
  }
})

describe('DocumentBuilder’s shareHasPopup', () => {
  const onShare = vi.fn()
  const onExport = vi.fn()
  const builder = (
    extra: {
      shareHasPopup?: 'dialog'
      shareBlockedBy?: string
      reviewed?: boolean
      why?: string
      blockedBy?: string
    } = {},
  ) => (
    <DocumentBuilder
      label="Contenu du dossier"
      title="Contenu"
      hint="Cochez."
      sections={[]}
      onChange={() => undefined}
      preview={<div />}
      page={1}
      pages={1}
      onPage={() => undefined}
      reviewed={extra.reviewed ?? true}
      onReviewed={() => undefined}
      onShare={onShare}
      onExport={onExport}
      shareLabel="Partager dans l’espace du client"
      locale="fr"
      {...extra}
    />
  )
  const share = () =>
    [...document.querySelectorAll('.iv-docbuild__foot button')].find((b) =>
      b.textContent?.includes('Partager'),
    )

  it('says the share button opens a dialog when asked, and only then', () => {
    render(builder({ shareHasPopup: 'dialog' }))
    expect(share()?.getAttribute('aria-haspopup')).toBe('dialog')
    act(() => root?.unmount())
    render(builder({}))
    expect(share()?.hasAttribute('aria-haspopup')).toBe(false)
    const exported = [...document.querySelectorAll('.iv-docbuild__foot button')].filter((b) =>
      b.hasAttribute('aria-haspopup'),
    )
    expect(exported.length).toBe(0)
  })

  it('closes the share button alone, described by its reason, when asked (#844)', () => {
    render(
      <>
        {builder({ shareBlockedBy: 'why' })}
        <p id="why">Personne à qui le partager.</p>
      </>,
    )
    const exporter = () =>
      [...document.querySelectorAll('.iv-docbuild__foot button')].find((b) =>
        b.textContent?.includes('Exporter'),
      ) as HTMLButtonElement
    expect(share()?.getAttribute('aria-disabled')).toBe('true')
    expect(share()?.getAttribute('aria-describedby')).toBe('why')
    act(() => (share() as HTMLButtonElement).click())
    expect(onShare).not.toHaveBeenCalled()
    // The check and the export are untouched.
    const check = document.querySelector<HTMLInputElement>('.iv-docbuild__foot input')
    expect(check?.disabled).toBe(false)
    expect(exporter().getAttribute('aria-disabled')).toBe(null)
    expect(exporter().getAttribute('aria-describedby')).toBe(null)
    act(() => exporter().click())
    expect(onExport).toHaveBeenCalledTimes(1)
  })

  it('keeps its reason beside the foot’s sentence and what blocks the document', () => {
    render(builder({ shareBlockedBy: 'why', reviewed: false, why: 'Vous relirez.' }))
    const ids = share()?.getAttribute('aria-describedby')?.split(' ') ?? []
    expect(ids.length).toBe(2)
    expect(ids[0]).toBe('why')
    expect(plain(document.getElementById(ids[1] ?? '')?.textContent)).toBe('Vous relirez.')
    act(() => root?.unmount())
    render(builder({ shareBlockedBy: 'why', blockedBy: 'regen' }))
    expect(share()?.getAttribute('aria-describedby')).toBe('why regen')
  })

  it('leaves the share button as it was without it', () => {
    render(builder({}))
    expect(share()?.getAttribute('aria-disabled')).toBe(null)
    expect(share()?.hasAttribute('aria-describedby')).toBe(false)
    act(() => (share() as HTMLButtonElement).click())
    expect(onShare).toHaveBeenCalledTimes(1)
  })
})

const plain = (s: string | null | undefined) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ')

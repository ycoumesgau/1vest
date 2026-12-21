// DocumentBuilder's additions for PAR-71 (#569; D2 v153, v163): a slot under the sections, a badge
// per row, the foot's sentence the check and both buttons are described by, the title's level.
// Without them, the builder is as it was.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type BuilderSection, DocumentBuilder, PagePreview } from './business/brand'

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

const sections: BuilderSection[] = [
  { id: 'a', label: 'Votre portefeuille', on: true, badge: <b data-badge="a">{'Gardé'}</b> },
  { id: 'b', label: 'Vie de vos fonds', on: false },
]

function mount(extra: Partial<Parameters<typeof DocumentBuilder>[0]> = {}, reviewed = false) {
  const onShare = vi.fn()
  const onExport = vi.fn()
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() =>
    root?.render(
      <DocumentBuilder
        label="Contenu du dossier"
        title="Contenu"
        hint="Cochez."
        sections={sections}
        onChange={() => undefined}
        preview={<div />}
        page={1}
        pages={2}
        onPage={() => undefined}
        reviewed={reviewed}
        onReviewed={() => undefined}
        onShare={onShare}
        onExport={onExport}
        locale="fr"
        {...extra}
      />,
    ),
  )
  return { onShare, onExport }
}

const q = (selector: string) => document.querySelector(selector)
const buttons = () => [...document.querySelectorAll('.iv-docbuild__foot button')]

describe('DocumentBuilder (#569)', () => {
  it('renders the aside under the sections, in the side column', () => {
    mount({ aside: <p data-aside="1">{'Mot du conseiller'}</p> })
    const aside = q('[data-aside]')
    expect(aside?.parentElement?.classList.contains('iv-docbuild__side')).toBe(true)
    expect(aside?.previousElementSibling?.classList.contains('iv-sections')).toBe(true)
  })

  it('ends a row with its badge, after the move buttons, and a row without one with nothing', () => {
    mount()
    const rows = [...document.querySelectorAll('.iv-section')]
    const badge = rows[0]?.querySelector('[data-badge]')
    expect(
      badge?.parentElement?.previousElementSibling?.classList.contains('iv-section__move'),
    ).toBe(true)
    expect(rows[1]?.lastElementChild?.classList.contains('iv-section__move')).toBe(true)
  })

  it('writes the foot’s sentence the check and both buttons are described by, while unread', () => {
    const { onShare, onExport } = mount({ why: 'Nécessaire avant l’export ou le partage.' })
    const note = [...document.querySelectorAll('.iv-docbuild__foot span[id]')].find(
      (n) => n.textContent === 'Nécessaire avant l’export ou le partage.',
    )
    const id = note?.id as string
    expect(id.length > 0).toBe(true)
    const check = q('.iv-docbuild__foot input[type="checkbox"]')
    expect(check?.getAttribute('aria-describedby')).toBe(id)
    expect(
      buttons().map((b) => [b.getAttribute('aria-describedby'), b.getAttribute('aria-disabled')]),
    ).toEqual([
      [id, 'true'],
      [id, 'true'],
    ])
    for (const b of buttons()) act(() => (b as HTMLButtonElement).click())
    expect([onShare.mock.calls.length, onExport.mock.calls.length]).toEqual([0, 0])
    // The kit's note is not written beside it.
    expect(q('.iv-docbuild__why')).toBe(null)
  })

  it('keeps the kit’s note, and no description, without the sentence', () => {
    mount()
    expect(q('.iv-docbuild__why') !== null).toBe(true)
    expect(q('.iv-docbuild__foot input[type="checkbox"]')?.hasAttribute('aria-describedby')).toBe(
      false,
    )
  })

  it('runs share and export once read', () => {
    const { onShare, onExport } = mount({ why: 'Nécessaire.' }, true)
    for (const b of buttons()) act(() => (b as HTMLButtonElement).click())
    expect([onShare.mock.calls.length, onExport.mock.calls.length]).toEqual([1, 1])
  })

  it('closes the foot while something blocks it, described by what blocks (D2 v168, #569)', () => {
    const { onShare, onExport } = mount({ why: 'Nécessaire.', blockedBy: 'banner-1' }, true)
    const check = q('.iv-docbuild__foot input[type="checkbox"]') as HTMLInputElement | null
    expect([check?.disabled, check?.getAttribute('aria-describedby')]).toEqual([true, 'banner-1'])
    for (const b of buttons()) {
      expect([b.getAttribute('aria-disabled'), b.getAttribute('aria-describedby')]).toEqual([
        'true',
        'banner-1',
      ])
      act(() => (b as HTMLButtonElement).click())
    }
    expect([onShare.mock.calls.length, onExport.mock.calls.length]).toEqual([0, 0])
  })

  it('hides the drag handle under 600 px, the arrows reordering (D2 v164 state 9, #569)', () => {
    // happy-dom does not evaluate a media query: the kit's rule is read as written.
    const css = readFileSync(join(__dirname, '../styles/kit.css'), 'utf8').replace(/\s+/g, ' ')
    expect(
      css.includes(
        '@media (max-width: 599.98px) { .iv-docbuild .iv-section__drag { display: none; } }',
      ),
    ).toBe(true)
  })

  it('titles the sections at the level asked, h3 by default', () => {
    mount({ titleAs: 'h2' })
    expect(q('.iv-docbuild__title')?.tagName).toBe('H2')
    act(() => root?.unmount())
    root = undefined
    mount()
    expect(q('.iv-docbuild__title')?.tagName).toBe('H3')
  })
})

describe('PagePreview (D2 v164 PAR-71 state 2)', () => {
  function page(editable?: boolean) {
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.firstElementChild as HTMLElement)
    act(() =>
      root?.render(
        <PagePreview label="Aperçu de la page 2" editable={editable} locale="fr">
          <button type="button">{'Modifier le texte'}</button>
        </PagePreview>,
      ),
    )
    return q('.iv-pagepreview')
  }

  it('is an image of the page by default', () => {
    const el = page()
    expect(el?.getAttribute('role')).toBe('img')
    expect(el?.classList.contains('iv-pagepreview--editable')).toBe(false)
    expect(el?.hasAttribute('data-theme')).toBe(false)
  })

  it('is a named group, paper in every theme, once its texts are edited in place', () => {
    const el = page(true)
    expect(el?.getAttribute('role')).toBe('group')
    expect(el?.getAttribute('aria-label')).toBe('Aperçu de la page 2')
    expect(el?.classList.contains('iv-pagepreview--editable')).toBe(true)
    expect(el?.getAttribute('data-theme')).toBe('light')
    expect(el?.querySelector('button')?.textContent).toBe('Modifier le texte')
  })
})

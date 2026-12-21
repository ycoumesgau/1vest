// @vitest-environment happy-dom
// PAR-50 (D2 v144): the lists that put a choice in the address, and a fund document's « Nouveau ».
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/documents',
  useSearchParams: () => new URLSearchParams('fonds=vce3'),
}))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { DocumentsPick } = await import('./documents-pick')
const { FundDocRow } = await import('./fund-doc-row')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  replace.mockClear()
})
function show(node: ReactNode) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(node))
  return host
}

describe('PAR-50 lists', () => {
  it('puts the chosen client in the address and keeps the chosen fund', () => {
    show(
      <DocumentsPick
        name="client"
        label="Client"
        value="h1"
        options={[
          { value: 'h1', label: 'Florent Vételay' },
          { value: 'h2', label: 'Camille Vasseur' },
        ]}
        locale="fr"
      >
        <p id="docs">Bulletin</p>
      </DocumentsPick>,
    )
    expect(document.querySelector('.par-docs__body #docs')?.textContent).toBe('Bulletin')
    act(() => (document.querySelector('[role="combobox"]') as HTMLElement).click())
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    expect(options.map((o) => o.textContent)).toEqual(['Florent Vételay', 'Camille Vasseur'])
    act(() => options[1]?.click())
    expect(replace).toHaveBeenCalledWith('/documents?fonds=vce3&client=h2', { scroll: false })
  })
})

describe('PAR-50 « Nouveau »', () => {
  it('marks a fresh fund document, and only that one', () => {
    const host = show(
      <ul>
        <FundDocRow
          id="d1"
          title="Rapport semestriel"
          type="PDF"
          meta="Au 30/06/2026"
          fresh
          locale="fr"
        />
        <FundDocRow id="d2" title="Règlement du fonds" type="PDF" meta="Version" locale="fr" />
      </ul>,
    )
    const rows = [...host.querySelectorAll('.iv-docrow')]
    expect(rows.map((r) => r.querySelector('.iv-docrow__new') !== null)).toEqual([true, false])
  })
})

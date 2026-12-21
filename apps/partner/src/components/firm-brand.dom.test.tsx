// @vitest-environment happy-dom
// PAR-61 « Personnalisation » (D2 v165 « PAR-61 · Double marque », D2 v153 « PAR-61 · États »):
// the colour read from the site, a typed colour that does not read and its proposed shade on the
// preview's band, the default colour, a refused logo, and what « Enregistrer » sends.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrandView } from '../lib/core'

const actions = vi.hoisted(() => ({ saveBrand: vi.fn(), prepareBrandUpload: vi.fn() }))
vi.mock('../app/(espace)/cabinet/personnalisation/actions', () => actions)
const upload = vi.hoisted(() => ({ sendToCore: vi.fn() }))
vi.mock('./send-to-core', () => upload)
vi.mock('next/navigation', () => ({
  usePathname: () => '/cabinet/personnalisation',
  useRouter: () => ({ refresh: vi.fn() }),
}))

const { BrandForm } = await import('./firm-brand')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
beforeEach(() => {
  actions.saveBrand.mockReset()
  upload.sendToCore.mockReset()
})
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const SITE: BrandView = {
  logo: {
    hash: 'abc',
    name: 'logo-helianthe-patrimoine.svg',
    type: 'image/svg+xml',
    fromSite: true,
  },
  accent: { color: '#7a3e12', original: '#7a3e12', on: 'white', adjusted: false, fromSite: true },
  prepared: true,
}

function show(brand: BrandView = SITE) {
  const host = document.createElement('div')
  host.className = 'iv-app'
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <BrandForm
        firm={{ name: 'Hélianthe Patrimoine', city: 'Lyon' }}
        website="https://helianthe-patrimoine.example"
        brand={brand}
        logoSrc={brand.logo ? '/cabinet/personnalisation/logo?v=abc' : null}
        example={{ name: 'Julien Abadie', female: false }}
        locale="fr"
      />,
    ),
  )
}
const text = () => document.body.textContent ?? ''
const input = () =>
  document.querySelector<HTMLInputElement>('.iv-colorfield input') as HTMLInputElement
const band = () => document.querySelector<HTMLElement>('.iv-adviser__band') as HTMLElement
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
function choose(file: File) {
  const picker = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement
  Object.defineProperty(picker, 'files', { value: [file], configurable: true })
  act(() => {
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
function type(value: string) {
  const field = input()
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('PAR-61 · Double marque', () => {
  it('shows what the site gave, in the three places', () => {
    show()
    expect(input().value).toBe('#7A3E12')
    expect(text()).toContain('Couleur reprise de votre site.')
    expect(text()).toContain('Repris de votre site · fichier vectoriel (SVG)')
    expect(band().style.getPropertyValue('--iv-firm-accent')).toBe('#7a3e12')
    // The partner space's head, the shared document and the card each hold the firm's logo.
    const logos = [...document.querySelectorAll('img[alt="Hélianthe Patrimoine"]')]
    expect(logos.length).toBe(2)
    expect(text()).toContain('Conseiller en gestion de patrimoine, Lyon')
    expect(text()).toContain('Exemple avec la carte de Julien Abadie.')
  })
})

describe('PAR-61 · États', () => {
  it('3: a colour that does not read is proposed in its nearest shade, and saved as typed', async () => {
    show()
    type('#3B82F6')
    expect(text()).toContain('Voici la teinte la plus proche qui convient.')
    expect(text()).toContain('#448BFF')
    // The band already shows the shade that reads, with ink text.
    expect(band().style.getPropertyValue('--iv-firm-accent')).toBe('#448bff')
    expect(band().style.getPropertyValue('--iv-firm-on-accent')).toBe('#23282f')
    actions.saveBrand.mockResolvedValue({ ok: true })
    await act(async () => button('Enregistrer')?.click())
    expect(actions.saveBrand).toHaveBeenCalledWith({ accent: '#3b82f6' })
    expect(text()).toContain('Personnalisation enregistrée.')
  })

  it('4: the default colour leaves 1vest’s ink and saves none', async () => {
    show()
    act(() => button('Revenir à la couleur par défaut')?.click())
    expect(text()).toContain('Sans couleur, le bandeau garde le bleu de 1vest.')
    expect(band().style.getPropertyValue('--iv-firm-accent')).toBe('')
    actions.saveBrand.mockResolvedValue({ ok: true })
    await act(async () => button('Enregistrer')?.click())
    expect(actions.saveBrand).toHaveBeenCalledWith({ accent: null })
  })

  it('7: a file that is not a logo is refused, and « Remplacer » brings the drop zone back', async () => {
    show()
    const picker = document.querySelector<HTMLInputElement>(
      'input[type="file"]',
    ) as HTMLInputElement
    const file = new File(['%PDF-1.7'], 'plaquette-cabinet.pdf', { type: 'application/pdf' })
    Object.defineProperty(picker, 'files', { value: [file] })
    await act(async () => picker.dispatchEvent(new Event('change', { bubbles: true })))
    expect(text()).toContain('plaquette-cabinet.pdf')
    expect(text()).toContain('Fichier refusé : un logo doit être un fichier SVG, PNG ou JPEG.')
    act(() => button('Remplacer')?.click())
    expect(text()).toContain('Déposez un nouveau logo ici')
  })

  it('7 b: a logo too heavy says its weight and the limit, and the logo before stays', async () => {
    show()
    choose(new File([new Uint8Array(412 * 1024)], 'logo-helianthe-hd.png', { type: 'image/png' }))
    await act(async () => undefined)
    expect(text()).toContain('Fichier refusé : il pèse 412\u00a0Ko, 256\u00a0Ko au plus.')
    expect(document.querySelectorAll('img[alt="Hélianthe Patrimoine"]').length).toBe(2)
    expect(upload.sendToCore).not.toHaveBeenCalled()
  })

  it('sends a new logo to core’s signed URL, then saves it by its key', async () => {
    show()
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', {
      type: 'image/png',
    })
    choose(file)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
    upload.sendToCore.mockResolvedValue({
      key: 'firms/k/brand/1',
      mimeType: 'image/png',
      title: 'logo.png',
    })
    actions.saveBrand.mockResolvedValue({ ok: true })
    await act(async () => button('Enregistrer')?.click())
    expect(upload.sendToCore.mock.calls[0]?.[0]).toBe(file)
    expect(upload.sendToCore.mock.calls[0]?.[2]).toBe(actions.prepareBrandUpload)
    expect(actions.saveBrand).toHaveBeenCalledWith({
      logo: { key: 'firms/k/brand/1', name: 'logo.png', mimeType: 'image/png' },
    })
  })

  it('removes the logo: the name stands in its place, and « Enregistrer » sends the removal', async () => {
    show()
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Retirer le logo"]')?.click())
    expect(document.querySelectorAll('img[alt="Hélianthe Patrimoine"]').length).toBe(0)
    actions.saveBrand.mockResolvedValue({ ok: true })
    await act(async () => button('Enregistrer')?.click())
    expect(actions.saveBrand).toHaveBeenCalledWith({ logo: null })
  })
})

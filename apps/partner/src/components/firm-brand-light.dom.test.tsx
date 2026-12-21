// @vitest-environment happy-dom
// PAR-61 with a white logo (D2 v211 PAR-61-logo-clair, #1241): a reading that took the site's
// darker version says so (a); one that found only a white logo changes nothing and says why (b);
// a white file dropped here is refused before its preview, and by `core` on « Enregistrer » (c).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BrandView } from '../lib/core'

const actions = vi.hoisted(() => ({
  saveBrand: vi.fn(),
  prepareBrandUpload: vi.fn(),
  readSite: vi.fn(),
}))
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
  actions.readSite.mockReset()
  upload.sendToCore.mockReset()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
})

const OWN: BrandView = {
  logo: { hash: 'def', name: 'mon-logo.png', type: 'image/png', fromSite: false },
  accent: { color: '#1d6b4f', original: '#1d6b4f', on: 'white', adjusted: false, fromSite: false },
  prepared: false,
}

function show(brand: BrandView = OWN) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <BrandForm
        firm={{ name: 'Hélianthe Patrimoine', city: 'Lyon' }}
        website="https://cabinet-lumiere.fr"
        brand={brand}
        logoSrc="/cabinet/personnalisation/logo?v=def"
        example={null}
        locale="fr"
      />,
    ),
  )
}
const text = () => document.body.textContent ?? ''
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)
const logoBox = () => document.querySelector('[aria-labelledby="par-brand-logo"]') as HTMLElement
const flush = () => act(async () => {})
function choose(file: File) {
  const picker = document.querySelector<HTMLInputElement>('input[type="file"]') as HTMLInputElement
  Object.defineProperty(picker, 'files', { value: [file], configurable: true })
  act(() => {
    picker.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
/** A browser that draws the file chosen in one colour, on a transparent ground when `clear`. */
function paints(rgb: [number, number, number], clear = true) {
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      set src(_: string) {
        queueMicrotask(() => this.onload?.())
      }
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage() {},
    getImageData: () => ({
      // The first half of the pixels clear when `clear`, the rest in the colour.
      data: Uint8ClampedArray.from({ length: 64 * 64 * 4 }, (_, i) =>
        i % 4 === 3 ? (clear && i < 64 * 64 * 2 ? 0 : 255) : (rgb[i % 4] ?? 0),
      ),
    }),
  } as never)
}

describe('PAR-61 · Logo clair', () => {
  it('a: says the site’s logo was white and its dark version was taken', async () => {
    actions.readSite.mockResolvedValue({
      ok: true,
      reading: {
        logo: {
          key: 'firms/f/brand/k',
          name: 'logo-fonce.png',
          type: 'image/png',
          dataUrl: 'data:image/png;base64,AAAA',
          darkerThan: 'logo-blanc.png',
        },
        accent: null,
      },
    })
    show()
    act(() => button('Relire le site')?.click())
    await flush()
    expect(logoBox().textContent).toContain(
      'Repris de votre site · version foncée de votre logo · image (PNG)',
    )
    expect(logoBox().textContent).toContain(
      'Le logo de votre page d’accueil (logo-blanc.png) est blanc : il ne se lirait pas sur fond blanc. Nous avons pris sa version foncée, trouvée sur votre site. Vérifiez-la dans l’aperçu.',
    )
    expect(text()).toContain('Logo repris de votre site, dans sa version foncée.')
  })

  it('b: keeps the logo when the site’s is white with no dark version, and says so', async () => {
    actions.readSite.mockResolvedValue({
      ok: true,
      reading: { logo: null, accent: null, lightLogo: 'logo-blanc.png' },
    })
    show()
    act(() => button('Relire le site')?.click())
    await flush()
    // Not the unreadable site of state 6.
    expect(text()).not.toContain('Nous n’avons pas pu lire ce site.')
    const alert = logoBox().querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Le logo de votre site est blanc.')
    expect(alert?.textContent).toContain(
      'Il ne se lirait pas sur fond blanc : votre logo ne change pas. Déposez une version foncée ou en couleur.',
    )
    expect(logoBox().textContent).toContain('logo-blanc.png')
    expect(logoBox().textContent).toContain(
      'Logo refusé : il est blanc et ne se lirait pas sur fond blanc. Nous n’avons pas trouvé de version foncée sur votre site.',
    )
    expect(text()).toContain('Votre logo ne change pas : le logo trouvé sur votre site est blanc.')
    // The logo kept stays in the preview, and « Enregistrer » sends no logo.
    expect(document.querySelectorAll('img[alt="Hélianthe Patrimoine"]').length).toBe(2)
    actions.saveBrand.mockResolvedValue({ ok: true })
    await act(async () => button('Enregistrer')?.click())
    expect(actions.saveBrand).toHaveBeenCalledWith({})
  })

  it('c: refuses a white file before its preview, and keeps a dark one', async () => {
    paints([255, 255, 255])
    show()
    choose(new File(['png'], 'logo-blanc.png', { type: 'image/png' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(logoBox().textContent).toContain(
      'Fichier refusé : il est blanc et ne se lirait pas sur fond blanc. Déposez une version foncée ou en couleur.',
    )
    expect(logoBox().textContent).not.toContain('mon-logo.png')

    vi.restoreAllMocks()
    paints([16, 42, 67])
    act(() => button('Remplacer')?.click())
    choose(new File(['png'], 'logo-fonce.png', { type: 'image/png' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(logoBox().textContent).toContain('logo-fonce.png')
    expect(logoBox().textContent).not.toContain('Fichier refusé')

    // A white picture that fills its own ground is drawn on it: not refused.
    vi.restoreAllMocks()
    paints([255, 255, 255], false)
    choose(new File(['png'], 'logo-sur-fond.png', { type: 'image/png' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
    expect(logoBox().textContent).toContain('logo-sur-fond.png')
    expect(logoBox().textContent).not.toContain('Fichier refusé')
  })

  it('c: says core’s refusal of a white file on « Enregistrer » the same way', async () => {
    show()
    choose(new File(['png'], 'logo-pale.png', { type: 'image/png' }))
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)))
    upload.sendToCore.mockResolvedValue({ key: 'firms/k/brand/1' })
    actions.saveBrand.mockResolvedValue({
      ok: false,
      status: 400,
      field: 'logo',
      error: 'too_light',
    })
    await act(async () => button('Enregistrer')?.click())
    expect(logoBox().textContent).toContain('logo-pale.png')
    expect(logoBox().textContent).toContain('Fichier refusé : il est blanc')
  })
})

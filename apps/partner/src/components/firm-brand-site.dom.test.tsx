// @vitest-environment happy-dom
// PAR-61 « Votre site » (D2 v165; v201 « PAR-61 · États » 6, 9 and 10): the address from the
// firm record, one typed for this reading only, the button busy while the site is read, what was
// read replacing the logo and the colour, a site that cannot be read, and what « Enregistrer »
// then sends.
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

const WEBSITE = 'https://helianthe-patrimoine.example'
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
const OWN: BrandView = {
  logo: { hash: 'def', name: 'mon-logo.png', type: 'image/png', fromSite: false },
  accent: { color: '#1d6b4f', original: '#1d6b4f', on: 'white', adjusted: false, fromSite: false },
  prepared: false,
}

function show(brand: BrandView = SITE, website: string | null = WEBSITE) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <BrandForm
        firm={{ name: 'Hélianthe Patrimoine', city: 'Lyon' }}
        website={website}
        brand={brand}
        logoSrc={brand.logo ? '/cabinet/personnalisation/logo?v=abc' : null}
        example={{ name: 'Julien Abadie', female: false }}
        locale="fr"
      />,
    ),
  )
}
const text = () => document.body.textContent ?? ''
const box = () => document.querySelector('[aria-labelledby="par-brand-site"]') as HTMLElement
const address = () => box().querySelector('input[type="url"]') as HTMLInputElement
const reread = () =>
  [...box().querySelectorAll('button')].find((b) =>
    b.textContent?.startsWith('Relire le site'),
  ) as HTMLButtonElement
const colour = () => document.querySelector('.iv-colorfield input') as HTMLInputElement
function type(field: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const flush = () => act(async () => {})

describe('PAR-61 · Votre site', () => {
  it('starts from the firm record’s address, an AI mark, and says the space was prepared', () => {
    show()
    expect(box().querySelector('.iv-aitag')).not.toBe(null)
    expect(address().value).toBe(WEBSITE)
    expect(box().textContent).toContain('Reprise de la fiche du cabinet.')
    expect(box().textContent).toContain('Votre espace a été préparé avec le logo')
  })

  it('says a typed address serves the reading only, with the way to the firm record (state 10)', () => {
    show()
    type(address(), 'https://www.cabinet-lumiere.fr')
    expect(box().textContent).toContain(
      'Utilisée seulement pour relire le site. L’adresse de la fiche du cabinet se change dans Le cabinet.',
    )
    expect(box().querySelector('a[href="/cabinet"]')?.textContent).toBe('Le cabinet')
    expect(box().textContent).not.toContain('Reprise de la fiche du cabinet.')
  })

  it('keeps the button busy while reading, then replaces the logo and the colour, saving nothing (state 9)', async () => {
    let answer: (v: unknown) => void = () => {}
    actions.readSite.mockReturnValue(new Promise((r) => (answer = r)))
    show(OWN)
    type(address(), 'cabinet-lumiere.fr')
    act(() => reread().click())
    expect(actions.readSite).toHaveBeenCalledWith('cabinet-lumiere.fr')
    expect(reread().getAttribute('aria-busy')).toBe('true')
    expect(reread().textContent).toBe('Relire le site, lecture en cours')
    // Logo and colour keep their values until the result.
    expect(colour().value).toBe('#1D6B4F')
    expect(text()).toContain('mon-logo.png')
    await act(async () =>
      answer({
        ok: true,
        reading: {
          logo: {
            key: 'firms/f/brand/k',
            name: 'logo.png',
            type: 'image/png',
            dataUrl: 'data:image/png;base64,AAAA',
          },
          accent: { color: '#2174e0', original: '#2f80ed', on: 'white', adjusted: true },
        },
      }),
    )
    expect(reread().getAttribute('aria-busy')).toBe(null)
    expect(box().querySelector('[role="status"]')?.textContent).toContain('Site relu.')
    expect(colour().value).toBe('#2174E0')
    expect(text()).toContain('Couleur de votre site, légèrement ajustée')
    expect(text()).toContain('Repris de votre site · image (PNG)')
    expect(actions.saveBrand).not.toHaveBeenCalled()

    actions.saveBrand.mockResolvedValue({ ok: true })
    const save = [...document.querySelectorAll('button')].find(
      (b) => b.textContent === 'Enregistrer',
    ) as HTMLButtonElement
    act(() => save.click())
    await flush()
    expect(actions.saveBrand).toHaveBeenCalledWith({
      accent: '#2f80ed',
      logo: { key: 'firms/f/brand/k', name: 'logo.png', mimeType: 'image/png' },
    })
  })

  it('sends the colour typed after a reading as the head’s own', async () => {
    actions.readSite.mockResolvedValue({
      ok: true,
      reading: {
        logo: null,
        accent: { color: '#2f80ed', original: '#2f80ed', on: 'white', adjusted: false },
      },
    })
    show(OWN)
    act(() => reread().click())
    await flush()
    type(colour(), '#A0522D')
    actions.saveBrand.mockResolvedValue({ ok: true })
    act(() =>
      (
        [...document.querySelectorAll('button')].find(
          (b) => b.textContent === 'Enregistrer',
        ) as HTMLButtonElement
      ).click(),
    )
    await flush()
    expect(actions.saveBrand.mock.calls[0]?.[0]).toEqual({ accent: '#a0522d' })
  })

  it('says a site that cannot be read, logo and colour unchanged (state 6)', async () => {
    actions.readSite.mockResolvedValue({ ok: true, reading: { logo: null, accent: null } })
    show(OWN)
    act(() => reread().click())
    await flush()
    const alert = box().querySelector('[role="alert"]')
    expect(alert?.textContent).toContain('Nous n’avons pas pu lire ce site.')
    expect(alert?.textContent).toContain('Vérifiez l’adresse ou déposez votre logo.')
    expect(colour().value).toBe('#1D6B4F')
    expect(text()).toContain('mon-logo.png')
  })

  it('ties an address no reading may request to the field', async () => {
    actions.readSite.mockResolvedValue({ ok: false, error: 'invalid' })
    show(SITE, null)
    expect(address().value).toBe('')
    act(() => reread().click())
    await flush()
    expect(address().getAttribute('aria-invalid')).toBe('true')
    expect(box().textContent).toContain('Saisissez l’adresse d’un site')
  })

  it('says a reading that failed as state 6, not as a save that failed', async () => {
    actions.readSite.mockResolvedValue({ ok: false, error: 'unavailable' })
    show(OWN)
    act(() => reread().click())
    await flush()
    expect(box().querySelector('[role="alert"]')?.textContent).toContain(
      'Nous n’avons pas pu lire ce site.',
    )
    expect(text()).not.toContain('n’a pas pu être enregistrée')
    expect(box().querySelector('[role="status"]')?.textContent).toBe('')
  })

  it('draws an SVG read on the site as a PNG and sends its key with the logo, for the PDFs', async () => {
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 300
        naturalHeight = 100
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        set src(_: string) {
          queueMicrotask(() => this.onload?.())
        }
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage() {},
    } as never)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
      done(new Blob(['png'], { type: 'image/png' })),
    )
    actions.readSite.mockResolvedValue({
      ok: true,
      reading: {
        logo: {
          key: 'firms/f/brand/k',
          name: 'logo.svg',
          type: 'image/svg+xml',
          dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        },
        accent: null,
      },
    })
    upload.sendToCore.mockResolvedValue({ key: 'firms/f/brand/r' })
    actions.saveBrand.mockResolvedValue({ ok: true })
    show(OWN)
    act(() => reread().click())
    await flush()
    await flush()
    act(() =>
      (
        [...document.querySelectorAll('button')].find(
          (b) => b.textContent === 'Enregistrer',
        ) as HTMLButtonElement
      ).click(),
    )
    await flush()
    const sent = upload.sendToCore.mock.calls[0]?.[0] as File
    expect(sent.type).toBe('image/png')
    expect(upload.sendToCore.mock.calls[0]?.[2]).toBe(actions.prepareBrandUpload)
    expect(actions.saveBrand).toHaveBeenCalledWith({
      logo: {
        key: 'firms/f/brand/k',
        name: 'logo.svg',
        mimeType: 'image/svg+xml',
        rasterKey: 'firms/f/brand/r',
      },
    })
  })
})

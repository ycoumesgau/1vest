// FileDrop's two options (#721 point 13): `chooseLabel`, the button's label after a refused file
// (« Choisir un autre fichier », D1 v280 `AideContactEtats`, D3 v187), and `plain`, the zone
// without its icon as D1's INV-105 frames draw it. Neither moves the default zone. #721 point 14:
// `describedBy`, the page's error under the zone named by the button (D1 v281).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FileDrop } from './business/journey'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// The converter runs in a browser only (WebAssembly): here it answers a JPEG, or fails on a
// file named « abime ».
vi.mock('heic-to/next', () => ({
  heicTo: async ({ blob }: { blob: File }) => {
    if (blob.name.startsWith('abime')) throw new Error('unreadable')
    return new Blob(['jpeg'], { type: 'image/jpeg' })
  },
}))

let root: Root

function render(props: {
  chooseLabel?: string
  plain?: boolean
  describedBy?: string
  accept?: string
  multiple?: boolean
  onFiles?: (files: File[]) => void
}) {
  document.body.innerHTML = '<div></div>'
  root = createRoot(document.body.firstElementChild as HTMLElement)
  act(() => {
    root.render(
      <FileDrop
        title="Glissez ici un document"
        overTitle="Glissez ici un document"
        hint="Un fichier, PDF, JPEG, PNG ou HEIC, 20 Mo au plus"
        locale="fr"
        {...props}
        onFiles={props.onFiles ?? (() => undefined)}
      />,
    )
  })
  return document.querySelector('.iv-drop') as HTMLElement
}

afterEach(() => act(() => root.unmount()))

describe('FileDrop', () => {
  it('keeps its icon and « Choisir un fichier » by default', () => {
    const zone = render({})
    expect(zone.querySelector('.iv-drop__icon') !== null).toBe(true)
    expect(zone.classList.contains('iv-drop--plain')).toBe(false)
    expect(zone.querySelector('button')?.textContent).toBe('Choisir un fichier')
    expect(zone.querySelector('button')?.hasAttribute('aria-describedby')).toBe(false)
  })

  it('has its button described by the error the page names', () => {
    const zone = render({ describedBy: 'pj-e' })
    expect(zone.querySelector('button')?.getAttribute('aria-describedby')).toBe('pj-e')
  })

  it('names its button as asked, after a refused file', () => {
    const zone = render({ chooseLabel: 'Choisir un autre fichier' })
    expect(zone.querySelector('button')?.textContent).toBe('Choisir un autre fichier')
  })

  it('drops its icon when plain', () => {
    const zone = render({ plain: true })
    expect(zone.querySelector('.iv-drop__icon')).toBeNull()
    expect(zone.classList.contains('iv-drop--plain')).toBe(true)
    expect(zone.querySelector('button')?.textContent).toBe('Choisir un fichier')
  })

  it('hands a HEIC photo on as a JPEG, and refuses one it cannot read (#887)', async () => {
    const got: File[][] = []
    const zone = render({
      accept: 'application/pdf,image/jpeg,image/png',
      multiple: true,
      onFiles: (files) => got.push(files),
    })
    const input = zone.querySelector('input[type="file"]') as HTMLInputElement
    // Served as asked (the page served and the page hydrated agree); widened on « Choisir un
    // fichier », on a computer.
    expect(input.accept).toBe('application/pdf,image/jpeg,image/png')
    act(() => (zone.querySelector('button') as HTMLButtonElement).click())
    expect(input.accept).toBe(
      'application/pdf,image/jpeg,image/png,image/heic,image/heif,.heic,.heif',
    )
    const files = [
      new File(['x'], 'IMG_0412.HEIC', { type: 'image/heic' }),
      new File(['x'], 'abime.heic', { type: '' }),
      new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' }),
    ]
    Object.defineProperty(input, 'files', { value: files, configurable: true })
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise((done) => setTimeout(done, 0))
    })
    expect(got.length).toBe(1)
    expect(got[0]?.map((f) => [f.name, f.type])).toEqual([
      ['IMG_0412.jpg', 'image/jpeg'],
      ['avis.pdf', 'application/pdf'],
    ])
    expect(zone.querySelector('.iv-drop__refused')?.textContent).toBe(
      'Un fichier n’a pas été retenu : son format ne convient pas, ou un seul document est attendu.',
    )
  })

  it('never lets a photo converted late replace a file chosen since', async () => {
    const got: string[][] = []
    const zone = render({ onFiles: (files) => got.push(files.map((f) => f.name)) })
    const input = zone.querySelector('input[type="file"]') as HTMLInputElement
    const choose = (file: File) => {
      Object.defineProperty(input, 'files', { value: [file], configurable: true })
      input.dispatchEvent(new Event('change', { bubbles: true }))
    }
    await act(async () => {
      choose(new File(['x'], 'IMG_0412.HEIC', { type: 'image/heic' }))
      choose(new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' }))
      await new Promise((done) => setTimeout(done, 0))
    })
    expect(got).toEqual([['avis.pdf']])
  })
})

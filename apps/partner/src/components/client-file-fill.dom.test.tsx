// @vitest-environment happy-dom
// PAR-24 step 1 (D2 v119) takes the guide's example (DL-08): the place of birth, a hidden field
// the form posts as JSON, is set from the example as a visitor's pick would set it.
import { FILL_EVENT } from '@1vest/ui'
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))
vi.mock('../app/(parcours)/clients/[id]/remplir/actions', () => ({ saveFileDraft: vi.fn() }))
vi.mock('@1vest/places', () => ({ loadCommunes: async () => [] }))

const { IdentityStep, frontReadKey, otherCard } = await import('./client-file')
const { identityValues } = await import('../lib/file-blocks')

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

describe('PAR-24, the guide’s example', () => {
  it('sets the place of birth from the example, and ignores what is not a place', () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        <IdentityStep
          action={(async () => null) as never}
          steps={[]}
          railTitle="Dossier"
          name="Étienne Rouvière"
          female={false}
          hidden={{ holderId: 'h1', fileId: 'f1', step: 'identite' }}
          initial={identityValues(undefined, null)}
          document={null}
          countries={[{ value: 'FR', label: 'France' }]}
          nationalities={[{ value: 'FR', label: 'Française' }]}
          adviser="Julien Abadie"
          adviserId="u1"
          locale="fr"
        />,
      ),
    )
    const place = host.querySelector<HTMLInputElement>('input[name="birthPlace"]')
    expect(place !== null).toBe(true)
    const fill = (detail: string) =>
      act(() => {
        place?.dispatchEvent(new CustomEvent(FILL_EVENT, { detail }))
      })
    fill(JSON.stringify({ country: 'FR', commune: '69123', department: '69', city: 'Lyon' }))
    const set = JSON.parse(place?.value ?? '{}')
    expect(set).toEqual({ country: 'FR', commune: '69123', department: '69', city: 'Lyon' })
    fill('not a place')
    expect(JSON.parse(place?.value ?? '{}')).toEqual(set)
  })
})

describe('PAR-24, the back of the identity piece (#707, D2 v176 `PAR-24-verso`)', () => {
  const render = (
    initial: ReturnType<typeof identityValues>,
    sameFile = false,
    saved = sameFile,
  ) => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() =>
      root?.render(
        <IdentityStep
          action={(async () => null) as never}
          steps={[]}
          railTitle="Dossier"
          name="Étienne Rouvière"
          female={false}
          hidden={{ holderId: 'h1', fileId: 'f1', step: 'identite' }}
          initial={initial}
          document={
            saved
              ? { title: 'cni.pdf', depositedOn: '25/11/2026', source: 'meeting', receivedOn: '' }
              : null
          }
          sameFile={sameFile}
          countries={[{ value: 'FR', label: 'France' }]}
          nationalities={[{ value: 'FR', label: 'Française' }]}
          adviser="Julien Abadie"
          adviserId="u1"
          locale="fr"
        />,
      ),
    )
    return host
  }
  const headings = (host: HTMLElement) => [...host.querySelectorAll('h3')].map((h) => h.textContent)

  const card = { ...identityValues(undefined, null), docType: 'identity_card' }

  it('gives a card a « Recto » and a « Verso », in one section with one origin and date', () => {
    const host = render(card, false, true)
    expect(headings(host).slice(0, 2)).toEqual(['Recto', 'Verso'])
    expect(host.textContent?.includes('Déposez le verso de la carte d’identité')).toBe(true)
    expect(host.querySelectorAll('[name="document.receivedOn"]').length).toBe(1)
    expect(host.querySelector('[name="back.receivedOn"]')).toBe(null)
  })

  it('shows no « Verso » before the kind is read, chosen or saved', () => {
    const host = render(identityValues(undefined, null))
    expect(headings(host).includes('Verso')).toBe(false)
    expect(host.textContent?.includes('Le recto est lu')).toBe(false)
  })

  it('offers « Prendre en photo » beside the back’s drop alone, as D2 v176 draws it', () => {
    const photo = (host: HTMLElement) =>
      [...host.querySelectorAll('button')].filter((b) => b.textContent === 'Prendre en photo')
    // Nothing given: the front's drop has none (PAR-26's words, not PAR-24's).
    expect(photo(render(identityValues(undefined, null))).length).toBe(0)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    // The front kept: the back's, in the « Verso » section.
    const host = render(card, false, true)
    expect(photo(host).map((b) => b.closest('section')?.getAttribute('aria-label'))).toEqual([
      'Verso',
    ])
    expect(host.querySelectorAll('input[capture="environment"]').length).toBe(1)
  })

  it('never takes one file as both faces of a passport', () => {
    const host = render({ ...identityValues(undefined, null), docType: 'passport' }, true)
    expect(headings(host).includes('Recto et verso')).toBe(false)
    expect(host.querySelector('[name="back.same"]')).toBe(null)
  })

  it('asks the back again once the file that held both faces is taken away', () => {
    const host = render(card, true)
    expect(host.querySelector('[name="back.same"]')).not.toBe(null)
    const remove = host.querySelector<HTMLButtonElement>('button[aria-label^="Retirer"]')
    act(() => remove?.click())
    expect(host.querySelector('[name="back.same"]')).toBe(null)
    expect(headings(host).includes('Verso')).toBe(true)
  })

  it('gives a passport one « Pièce » and no back', () => {
    const host = render({ ...identityValues(undefined, null), docType: 'passport' })
    expect(headings(host).includes('Verso')).toBe(false)
    expect(headings(host).includes('Pièce')).toBe(true)
  })

  it('names one file that holds both faces « Recto et verso », with no back to drop', () => {
    const host = render(card, true)
    expect(headings(host).includes('Recto et verso')).toBe(true)
    expect(headings(host).includes('Verso')).toBe(false)
    expect(host.querySelector<HTMLInputElement>('[name="back.same"]')?.value).toBe('1')
  })

  it('words the front read as the frame does, the kind read named', () => {
    const key = (r: Partial<Parameters<typeof frontReadKey>[0]>) =>
      frontReadKey({ both: false, twoSides: true, typeRead: true, kind: 'identity_card', ...r })
    expect(key({})).toBe('partner.aid.id.read.front.identity_card')
    expect(key({ kind: 'residence_permit' })).toBe('partner.aid.id.read.front.residence_permit')
    expect(key({ typeRead: false })).toBe('partner.aid.id.read.front')
    expect(key({ twoSides: false })).toBe('partner.aid.id.read.single')
    expect(key({ both: true })).toBe('partner.aid.id.read.both')
    // A back held or refused beside it: the face alone.
    expect(key({ backSeen: true })).toBe('partner.aid.id.read.front')
  })

  it('takes a back read with another number for another card’s', () => {
    expect(otherCard('DEMO 0000R74', 'demo0000r74')).toBe(null)
    expect(otherCard('DEMO0000X11', 'DEMO0000R74')).toBe('other')
    // Nothing to compare: not refused.
    expect(otherCard(null, 'DEMO0000R74')).toBe(null)
    expect(otherCard('DEMO0000X11', '')).toBe(null)
  })
})

// @vitest-environment happy-dom
// PAR-24 (#707, D2 v176 `PAR-24-verso`): the back of a card is read once filed. It gives the
// days a card carries on its back (state 2), and is refused when it shows the front again or
// another card (state 3): not kept, said, and the next save no longer names it.
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const BACK = '00000000-0000-4000-8000-00000000b001'
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
const saveFileDraft = vi.hoisted(() => vi.fn())
vi.mock('../app/(parcours)/clients/[id]/remplir/actions', () => ({ saveFileDraft }))
const readStepPiece = vi.hoisted(() => vi.fn())
vi.mock('../app/(parcours)/clients/[id]/remplir/read-actions', () => ({ readStepPiece }))
vi.mock('../lib/upload-actions', () => ({ prepareFileDocument: vi.fn() }))
vi.mock('./send-to-core', () => ({
  sendToCore: vi.fn(async () => ({ key: 'k1' })),
  carry: vi.fn(),
}))
vi.mock('@1vest/places', () => ({ loadCommunes: async () => [] }))

const { IdentityStep } = await import('./client-file')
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
  vi.clearAllMocks()
})

const settle = async () => {
  for (let i = 0; i < 10; i++)
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30))
    })
}

/** A card whose front is kept, then a back dropped and read as `read` says. */
async function dropBack(read: Record<string, unknown>) {
  saveFileDraft.mockResolvedValue({ saved: '10:00', filed: { back: BACK } })
  readStepPiece.mockResolvedValue(read)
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
        initial={{
          ...identityValues(undefined, null),
          docType: 'identity_card',
          docNumber: 'DEMO1',
        }}
        document={{
          title: 'recto.pdf',
          depositedOn: '25/11/2026',
          source: 'meeting',
          receivedOn: '',
        }}
        countries={[{ value: 'FR', label: 'France' }]}
        nationalities={[{ value: 'FR', label: 'Française' }]}
        adviser="Julien Abadie"
        adviserId="u1"
        locale="fr"
      />,
    ),
  )
  const camera = host.querySelector<HTMLInputElement>(
    'section[aria-label="Verso"] input[type="file"]',
  )
  expect(camera !== null).toBe(true)
  const file = new File(['%PDF'], 'verso.pdf', { type: 'application/pdf' })
  Object.defineProperty(camera, 'files', { value: [file], configurable: true })
  act(() => {
    camera?.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await settle()
  expect(readStepPiece).toHaveBeenCalledWith({ fileId: 'f1', piece: 'identity', documentId: BACK })
  return host
}
const value = (host: HTMLElement, name: string) =>
  host.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value ?? ''
/** Whether the last save still named the back filed. */
const namesBack = () => {
  const data = saveFileDraft.mock.calls.at(-1)?.[1] as FormData | undefined
  return data?.get('back.filed') === BACK
}

describe('PAR-24, the back read (D2 v176 `PAR-24-verso`)', () => {
  it('fills the days a card carries on its back', async () => {
    const host = await dropBack({
      ok: true,
      values: { issuedOn: '2021-03-04', expiresOn: '2031-03-03', number: 'DEMO1' },
      count: 2,
      sides: 'back',
    })
    expect([value(host, 'issuedOn'), value(host, 'expiresOn')]).toEqual([
      '04/03/2021',
      '03/03/2031',
    ])
    expect(host.textContent?.includes('Verso · lu automatiquement')).toBe(true)
  })

  it('refuses a back that shows the front again', async () => {
    const host = await dropBack({
      ok: true,
      values: { issuedOn: '2021-03-04', number: 'DEMO1' },
      count: 2,
      sides: 'front',
    })
    expect(host.textContent?.includes('Ce fichier montre de nouveau le recto')).toBe(true)
    expect(value(host, 'issuedOn')).toBe('')
    await settle()
    expect(namesBack()).toBe(false)
  })

  it('refuses another card’s back', async () => {
    const host = await dropBack({
      ok: true,
      values: { number: 'OTHER9' },
      count: 1,
      sides: 'back',
    })
    expect(host.textContent?.includes('Ce verso ne correspond pas au recto')).toBe(true)
    await settle()
    expect(namesBack()).toBe(false)
  })
})

describe('PAR-24, a passport chosen then a card again (#1197)', () => {
  it('asks the back anew: the saved one went with the passport', () => {
    saveFileDraft.mockResolvedValue({ saved: '10:00' })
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
          initial={{ ...identityValues(undefined, null), docType: 'identity_card' }}
          document={{
            title: 'recto.pdf',
            depositedOn: '25/11/2026',
            source: 'meeting',
            receivedOn: '',
          }}
          back={{
            title: 'verso.pdf',
            depositedOn: '25/11/2026',
            source: 'meeting',
            receivedOn: '',
          }}
          countries={[{ value: 'FR', label: 'France' }]}
          nationalities={[{ value: 'FR', label: 'Française' }]}
          adviser="Julien Abadie"
          adviserId="u1"
          locale="fr"
        />,
      ),
    )
    const verso = () => host.querySelector('section[aria-label="Verso"]')
    expect(verso()?.textContent?.includes('verso.pdf')).toBe(true)
    const choose = (option: string) => {
      const label = [...host.querySelectorAll('.iv-field__label')].find(
        (x) => x.textContent === 'Type de pièce',
      )
      const box = label?.closest('.iv-field')?.querySelector<HTMLElement>('[role="combobox"]')
      act(() => {
        box?.focus()
        box?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      })
      const o = [...document.querySelectorAll('[role="option"]')].find(
        (x) => x.textContent === option,
      )
      act(() => (o as HTMLElement | undefined)?.click())
    }
    choose('Passeport')
    expect(verso()).toBe(null)
    choose('Carte nationale d’identité')
    expect(verso() !== null).toBe(true)
    expect(verso()?.textContent?.includes('verso.pdf')).toBe(false)
    expect(host.querySelector('[name="back.kept"]')).toBe(null)
  })
})

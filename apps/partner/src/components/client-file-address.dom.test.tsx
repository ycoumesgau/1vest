// @vitest-environment happy-dom
// PAR-24 step 2 « Coordonnées » (#709 point 6, as INV-42 rule 1): « Adresse » proposes the
// addresses of the national base; a choice fills the postal code, the city and France.
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
const saveFileDraft = vi.hoisted(() => vi.fn(async () => ({ saved: '10:47' })))
vi.mock('../app/(parcours)/clients/[id]/remplir/actions', () => ({ saveFileDraft }))
const readStepPiece = vi.hoisted(() => vi.fn())
vi.mock('../app/(parcours)/clients/[id]/remplir/read-actions', () => ({ readStepPiece }))
const searchAddress = vi.hoisted(() => vi.fn())
vi.mock('../app/(parcours)/clients/[id]/remplir/address-actions', () => ({ searchAddress }))

const { ContactStep } = await import('./client-file-steps')
const { contactValues, FILE_CHOICES } = await import('../lib/file-blocks')
const { SEARCH_DELAY } = await import('@1vest/portal/address-line')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
  searchAddress.mockReset()
  saveFileDraft.mockClear()
  saveFileDraft.mockResolvedValue({ saved: '10:47' })
  readStepPiece.mockReset()
})

function show(country: string) {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() =>
    root?.render(
      <ContactStep
        action={vi.fn(async () => null) as never}
        steps={[]}
        railTitle="Dossier"
        name="Étienne Rouvière"
        female={false}
        hidden={{ holderId: 'h1', fileId: 'f1', step: 'contact' }}
        documents={{}}
        initial={{ ...contactValues({}, undefined, null), country }}
        email=""
        countries={[
          { value: 'FR', label: 'France' },
          { value: 'BE', label: 'Belgique' },
        ]}
        choices={FILE_CHOICES}
        locale="fr"
      />,
    ),
  )
  return host
}

const input = (host: HTMLElement, name: string) =>
  host.querySelector<HTMLInputElement>(`input[name="${name}"]`)

function type(field: HTMLInputElement, text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  act(() => {
    setter?.call(field, text)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('PAR-24 « Coordonnées », « Adresse »', () => {
  it('proposes the addresses found and fills the postal code and the city on a choice', async () => {
    vi.useFakeTimers()
    searchAddress.mockResolvedValue([
      {
        label: '12 rue de la Paix 75002 Paris',
        line1: '12 rue de la Paix',
        postalCode: '75002',
        city: 'Paris',
      },
    ])
    const host = show('FR')
    const line = input(host, 'line1') as HTMLInputElement
    expect(line.getAttribute('role')).toBe('combobox')
    type(line, '12 rue de la')
    // The list arrives, then the typing's own draft is saved.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(searchAddress).toHaveBeenCalledWith('12 rue de la')
    expect(saveFileDraft).toHaveBeenCalledTimes(1)
    const option = host.querySelector('#par-ct-line1-list [role="option"]')
    expect(option?.textContent).toBe('12 rue de la Paix 75002 Paris')
    act(() => {
      option?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(line.value).toBe('12 rue de la Paix')
    expect(input(host, 'postalCode')?.value).toBe('75002')
    expect(input(host, 'city')?.value).toBe('Paris')
    expect(host.querySelector('#par-ct-line1-list [role="option"]')).toBe(null)
    // A choice is an edit: the step saves its draft once typing would have paused.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    expect(saveFileDraft).toHaveBeenCalledTimes(2)
    const sent = (saveFileDraft.mock.calls[1] as unknown[])[1] as FormData
    expect([sent.get('line1'), sent.get('postalCode'), sent.get('city')]).toEqual([
      '12 rue de la Paix',
      '75002',
      'Paris',
    ])
  })

  it('asks nothing for an address outside France: the field stays free', async () => {
    vi.useFakeTimers()
    const host = show('BE')
    type(input(host, 'line1') as HTMLInputElement, 'Rue Neuve 1')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DELAY)
    })
    expect(searchAddress).not.toHaveBeenCalled()
    expect(input(host, 'line1')?.value).toBe('Rue Neuve 1')
  })

  it('takes the proof of address read once filed into the three fields, then the adviser’s choice', async () => {
    vi.useFakeTimers()
    const DOCUMENT = '0b7a6c1e-5f43-4d2a-9c1e-2b3f4a5d6e7f'
    saveFileDraft.mockResolvedValue({ saved: '10:47', filed: { document: DOCUMENT } } as never)
    readStepPiece.mockResolvedValue({
      ok: true,
      values: { line1: '3 place du Marché', postalCode: '29000', city: 'Quimper', country: 'FR' },
      count: 1,
    })
    const host = show('FR')
    // Any edit saves; the save files the proof, which is then read.
    type(input(host, 'line2') as HTMLInputElement, 'Bât. B')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(readStepPiece).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: DOCUMENT, piece: 'address' }),
    )
    expect([
      input(host, 'line1')?.value,
      input(host, 'postalCode')?.value,
      input(host, 'city')?.value,
    ]).toEqual(['3 place du Marché', '29000', 'Quimper'])
    // A choice of hers then replaces what was read.
    searchAddress.mockResolvedValue([
      {
        label: '12 rue de la Paix 75002 Paris',
        line1: '12 rue de la Paix',
        postalCode: '75002',
        city: 'Paris',
      },
    ])
    type(input(host, 'line1') as HTMLInputElement, '12 rue de la')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DELAY)
    })
    act(() => {
      host
        .querySelector('#par-ct-line1-list [role="option"]')
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect([input(host, 'postalCode')?.value, input(host, 'city')?.value]).toEqual([
      '75002',
      'Paris',
    ])
  })

  it('puts France in « Pays » when a choice is made on a file with no country yet', async () => {
    vi.useFakeTimers()
    searchAddress.mockResolvedValue([
      {
        label: '12 rue de la Paix 75002 Paris',
        line1: '12 rue de la Paix',
        postalCode: '75002',
        city: 'Paris',
      },
    ])
    const host = show('')
    type(input(host, 'line1') as HTMLInputElement, '12 rue de la')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SEARCH_DELAY)
    })
    act(() => {
      host
        .querySelector('#par-ct-line1-list [role="option"]')
        ?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    })
    expect(input(host, 'country')?.value).toBe('FR')
  })
})

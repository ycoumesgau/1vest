// @vitest-environment happy-dom
// PAR-24: a document chosen is sent and filed at once, then saved once. The page drawn again by
// each save never saves again on its own (J2 held « Enregistrement… », and its rail's link, the
// replay of 8 December after #1019).
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
const saveFileDraft = vi.hoisted(() => vi.fn(async () => ({ saved: '10:00' })))
vi.mock('../app/(parcours)/clients/[id]/remplir/actions', () => ({ saveFileDraft }))
vi.mock('../lib/upload-actions', () => ({ prepareFileDocument: vi.fn() }))
const sendToCore = vi.hoisted(() => vi.fn(async (): Promise<unknown> => ({ key: 'k1' })))
vi.mock('./send-to-core', () => ({ sendToCore, carry: vi.fn() }))

const { useFileStep } = await import('./client-file')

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

let take: ((files: File[]) => void) | undefined
function Step() {
  const { docs, shell } = useFileStep(
    (async () => null) as never,
    { holderId: 'h1', fileId: 'f1' },
    ['identity'],
  )
  take = docs.of('identity').take
  return (
    <form ref={shell.form}>
      <input name="lastName" defaultValue="Delpérier" />
      <output>{shell.save}</output>
      <data value={String(shell.busy)} />
    </form>
  )
}

describe('PAR-24, a document chosen', () => {
  it('is saved once, and the page saved stays saved', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root?.render(<Step />))
    act(() => take?.([new File(['%PDF'], 'carte.pdf', { type: 'application/pdf' })]))
    for (let i = 0; i < 10; i++)
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30))
      })
    expect(saveFileDraft).toHaveBeenCalledTimes(1)
    expect(host.querySelector('output')?.textContent).toBe('saved')
  })

  it('leaves « Continuer » free when the send threw (#709)', async () => {
    sendToCore.mockRejectedValueOnce(new Error('network'))
    const host = document.createElement('div')
    document.body.append(host)
    root = createRoot(host)
    act(() => root?.render(<Step />))
    act(() => take?.([new File(['%PDF'], 'carte.pdf', { type: 'application/pdf' })]))
    for (let i = 0; i < 10; i++)
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30))
      })
    expect(host.querySelector('output')?.textContent).toBe('error')
    expect(host.querySelector('data')?.getAttribute('value')).toBe('false')
  })
})

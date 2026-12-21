// @vitest-environment happy-dom
// PAR-31's banner and the subscriber line of « Nouvelle souscription », once the adviser sent the
// file to the client (PAR-24): « En attente du client », no longer « Brouillon ».
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FileView, Holder } from '../lib/core'

const core = vi.hoisted(() => ({
  holders: vi.fn(),
  startOptions: vi.fn(async () => null),
  funds: vi.fn(),
  holder: vi.fn(),
  file: vi.fn(),
}))
vi.mock('../lib/core', () => ({ partner: core }))
vi.mock('../lib/session', () => ({ session: async () => ({ locale: 'fr' }) }))
vi.mock('../app/(parcours)/souscriptions/actions', () => ({ startOrder: vi.fn() }))
vi.mock('./journey-forms', () => ({
  StartForm: ({ subscriber }: { subscriber: { label: string; meta: string } | null }) => (
    <p data-subscriber>{subscriber?.meta}</p>
  ),
}))

const { JourneyBanner } = await import('./journey-banner')
const { default: NewSubscription } = await import('../app/(parcours)/souscriptions/nouvelle/page')

const holder = (civility: string): Holder => ({
  id: 'h1',
  type: 'person',
  adviserFirmId: 'firm1',
  referentAdviserId: null,
  person: { civility, firstNames: 'Étienne', lastName: 'Rouvière' },
  organisation: null,
  file: { id: 'f1', status: 'draft' },
})
const SENT: FileView = { id: 'f1', status: 'draft', sentToHolderAt: '2026-11-30T13:25:00Z' }

let root: Root | null = null
let host: HTMLElement | null = null
async function show(node: ReactNode) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root?.render(node))
  return host
}
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
})

const fileValue = (el: HTMLElement) =>
  [...el.querySelectorAll('dt')].find((dt) => dt.textContent === 'Dossier investisseur')
    ?.nextElementSibling?.textContent

describe('a file sent to the client', () => {
  it('reads « En attente du client » in the banner, in the client’s gender', async () => {
    let el = await show(
      <JourneyBanner holder={holder('M.')} file={SENT} referent={null} locale="fr" />,
    )
    expect(fileValue(el)).toBe('En attente du client')
    act(() => root?.unmount())
    el = await show(
      <JourneyBanner holder={holder('Mme')} file={SENT} referent={null} locale="fr" />,
    )
    expect(fileValue(el)).toBe('En attente de la cliente')
    act(() => root?.unmount())
    el = await show(
      <JourneyBanner
        holder={holder('M.')}
        file={{ id: 'f1', status: 'draft', sentToHolderAt: null }}
        referent={null}
        locale="fr"
      />,
    )
    expect(fileValue(el)).toBe('Brouillon')
  })

  it('reads the same on the subscriber line of « Nouvelle souscription »', async () => {
    core.holders.mockResolvedValue({ items: [{ id: 'h1', name: 'Étienne Rouvière' }] })
    core.funds.mockResolvedValue([])
    core.holder.mockResolvedValue(holder('M.'))
    core.file.mockResolvedValue(SENT)
    const page = await NewSubscription({ searchParams: Promise.resolve({ client: 'h1' }) })
    const el = await show(page)
    expect(el.querySelector('[data-subscriber]')?.textContent).toBe('En attente du client')
    expect(fileValue(el)).toBe('En attente du client')
  })
})

// @vitest-environment happy-dom
// « Remplir avec un exemple » (DL-08) on a step that saves its block as it is typed (INV-41 to
// INV-45): the guide's values of its own block over hers, the piece she dropped kept, saved as
// typing saves; another block's example is not hers.
import { FILL_BLOCK_EVENT } from '@1vest/ui'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BLOCK_SAVED_EVENT, SAVE_DELAY, type Save, useBlock } from './use-block'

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
})

let shown: Record<string, unknown> = {}
function Step({ save }: { save: Save }) {
  const block = useBlock({ proof: { documentId: 'd1' }, phone: '+33600000000' }, save, null, {
    kind: 'contact',
  })
  shown = block.data
  return null
}

const give = (kind: string, data: Record<string, unknown>) =>
  act(() => {
    window.dispatchEvent(new CustomEvent(FILL_BLOCK_EVENT, { detail: { kind, data } }))
  })

describe('a block given the guide’s example', () => {
  it('takes its own block’s values, keeps the piece dropped, and saves them', async () => {
    vi.useFakeTimers()
    const save = vi.fn<Save>(async () => ({ ok: true, at: '2026-12-08T09:00:00Z' }))
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.firstElementChild as HTMLElement)
    act(() => root?.render(<Step save={save} />))
    give('tax_residence', { usPerson: false })
    expect(shown).toEqual({ proof: { documentId: 'd1' }, phone: '+33600000000' })
    give('contact', {
      address: { line1: '12 rue de la Démonstration', city: 'Lyon' },
      phone: '+33639981234',
      proof: { type: 'energy_bill', date: '2026-11-26' },
    })
    const merged = {
      proof: { documentId: 'd1', type: 'energy_bill', date: '2026-11-26' },
      phone: '+33639981234',
      address: { line1: '12 rue de la Démonstration', city: 'Lyon' },
    }
    expect(shown).toEqual(merged)
    expect(save).not.toHaveBeenCalled()
    await act(async () => {
      vi.advanceTimersByTime(SAVE_DELAY)
    })
    expect(save.mock.calls[0]?.[0]).toEqual(merged)
  })
})

describe('a block saved in place (#958)', () => {
  it('says so by its kind once `core` took it, not when it refused it', async () => {
    vi.useFakeTimers()
    const heard: unknown[] = []
    const listen = (event: Event) => heard.push((event as CustomEvent).detail)
    window.addEventListener(BLOCK_SAVED_EVENT, listen)
    try {
      let answer: Awaited<ReturnType<Save>> = { ok: false, status: 400 }
      const save = vi.fn<Save>(async () => answer)
      document.body.innerHTML = '<div></div>'
      root = createRoot(document.body.firstElementChild as HTMLElement)
      act(() => root?.render(<Step save={save} />))
      give('contact', { phone: '+33639981234' })
      await act(async () => {
        vi.advanceTimersByTime(SAVE_DELAY)
      })
      expect(save).toHaveBeenCalledTimes(1)
      expect(heard).toEqual([])
      answer = { ok: true, at: '2026-12-08T09:00:00Z' }
      give('contact', { phone: '+33639981235' })
      await act(async () => {
        vi.advanceTimersByTime(SAVE_DELAY)
      })
      expect(heard).toEqual([{ kind: 'contact' }])
    } finally {
      window.removeEventListener(BLOCK_SAVED_EVENT, listen)
    }
  })
})

describe('the steps of the file', () => {
  it('each name the blocks they save, for the guide’s examples of J2 (`steps.ts`)', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = async (name: string) =>
      // The repository's root, where the tests run (happy-dom's `import.meta.url` is no file).
      readFile(`${process.cwd()}/apps/investor/src/components/file/${name}.tsx`, 'utf8')
    const named = {
      identity: ['identity'],
      contact: ['contact', 'tax_residence'],
      situation: ['wealth_and_source_of_funds'],
      'tax-status': ['tax_residence', 'pep_status'],
      bank: ['bank_details'],
    }
    for (const [file, kinds] of Object.entries(named)) {
      const text = await source(file)
      for (const kind of kinds)
        expect(text.includes(`kind: '${kind}'`), `${file}: ${kind}`).toBe(true)
    }
  })
})

// @vitest-environment happy-dom
// PAR-24 (#933, D2 v107 « la pièce d'abord »): the piece of a step read once filed fills its
// fields, never one the adviser typed; each says « Lu sur … » or « Corrigé par vous ».
import { TextField } from '@1vest/ui'
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

const readStepPiece = vi.hoisted(() => vi.fn())
vi.mock('../app/(parcours)/clients/[id]/remplir/read-actions', () => ({ readStepPiece }))

const { useStepReading } = await import('./file-reading')

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const FILE = '00000000-0000-4000-8000-0000000000f3'
const DOC = '00000000-0000-4000-8000-00000000f001'
const edited = vi.fn()
let root: Root | undefined
let setDoc: (id: string | null) => void = () => undefined
const accepted = vi.fn((_: { values: Record<string, string | null>; sides: string | null }) => true)

function Step({ saved = '' }: { saved?: string }) {
  const [documentId, setDocumentId] = useState<string | null>(null)
  setDoc = setDocumentId
  const [holder, setHolder] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const reading = useStepReading<'number' | 'holder'>({
    fileId: FILE,
    piece: 'identity',
    documentId,
    toValues: (r) => ({
      ...(r.number ? { number: r.number } : {}),
      ...(r.lastName ? { holder: r.lastName } : {}),
    }),
    controlled: { holder: setHolder },
    accept: (read) => accepted(read),
    // A new `edited` each render, as the step's own is.
    shell: { edited: (...args: unknown[]) => edited(...args), form } as never,
    locale: 'fr',
  })
  return (
    <form ref={form}>
      <p data-row="">{reading.row()?.message}</p>
      {reading.note(<span>Saisi par vous, partout</span>)}
      <TextField
        key={reading.keyOf('number')}
        id="number"
        label="Numéro"
        name="number"
        defaultValue={reading.valueOf('number', saved)}
        onChange={(event) => reading.touch('number', event.currentTarget.value)}
        help={reading.mark('number', 'Saisi par vous')}
        locale="fr"
      />
      <TextField
        id="holder"
        label="Nom"
        name="holder"
        value={holder}
        onChange={(event) => {
          setHolder(event.currentTarget.value)
          reading.touch('holder', event.currentTarget.value)
        }}
        help={reading.mark('holder', 'Saisi par vous')}
        locale="fr"
      />
    </form>
  )
}

const mount = (saved = '') => {
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(<Step saved={saved} />))
}
const input = (id: string) => document.getElementById(id) as HTMLInputElement
const text = () => document.body.textContent ?? ''
const helpOf = (id: string) => input(id).closest('.iv-field')?.textContent ?? ''
const type = (id: string, value: string) =>
  act(() => {
    const el = input(id)
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const answer = (value: unknown) => {
  let give: (v: unknown) => void = () => undefined
  readStepPiece.mockImplementationOnce(() => new Promise((resolve) => (give = resolve)))
  return async () => {
    await act(async () => give(value))
  }
}

afterEach(() => {
  act(() => root?.unmount())
  root = undefined
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

describe('PAR-24, the piece of a step read', () => {
  it('fills nothing from a piece the step refuses (a back that shows the front, D2 v176)', async () => {
    accepted.mockImplementationOnce(() => false)
    const give = answer({
      ok: true,
      values: { number: 'DEMO1', lastName: 'ROUVIÈRE' },
      count: 2,
      sides: 'front',
    })
    mount()
    act(() => setDoc(DOC))
    await give()
    expect(accepted).toHaveBeenCalledWith({
      values: { number: 'DEMO1', lastName: 'ROUVIÈRE' },
      sides: 'front',
    })
    expect(input('number').value).toBe('')
    expect(input('holder').value).toBe('')
    expect(edited).not.toHaveBeenCalled()
  })

  it('fills each field from the piece once filed, says so, and saves at once', async () => {
    const give = answer({ ok: true, values: { number: 'DEMO1', lastName: 'ROUVIÈRE' }, count: 2 })
    mount()
    act(() => setDoc(DOC))
    expect(readStepPiece).toHaveBeenCalledWith({ fileId: FILE, piece: 'identity', documentId: DOC })
    expect(text().includes('Lecture de la pièce…')).toBe(true)
    expect(text().includes('Les réponses se préremplissent')).toBe(true)
    await give()
    expect(input('number').value).toBe('DEMO1')
    expect(input('holder').value).toBe('ROUVIÈRE')
    expect(helpOf('number').includes('Lu sur la pièce d’identité')).toBe(true)
    expect(text().includes('Déposé par vous · 2 informations lues')).toBe(true)
    expect(text().includes('Réponses préremplies par lecture automatique')).toBe(true)
    expect(text().includes('Saisi par vous, partout')).toBe(false)
    expect(edited).toHaveBeenCalledWith(expect.anything(), true)
  })

  it('a value changed is « Corrigé par vous », and « Revenir à la lecture » puts it back', async () => {
    const give = answer({ ok: true, values: { number: 'DEMO1', lastName: 'ROUVIÈRE' }, count: 2 })
    mount()
    act(() => setDoc(DOC))
    await give()
    type('number', 'DEMO2')
    type('holder', 'ROUVIERE')
    expect(helpOf('number').includes('Corrigé par vous')).toBe(true)
    expect(helpOf('holder').includes('Corrigé par vous')).toBe(true)
    const back = [...document.querySelectorAll('button')].filter(
      (b) => b.textContent === 'Revenir à la lecture',
    )
    act(() => back[0]?.click())
    act(() => back[1]?.click())
    expect(input('number').value).toBe('DEMO1')
    expect(input('holder').value).toBe('ROUVIÈRE')
    expect(helpOf('number').includes('Lu sur la pièce d’identité')).toBe(true)
  })

  it('never fills a field the adviser typed before the reading', async () => {
    const give = answer({ ok: true, values: { number: 'DEMO1', lastName: 'ROUVIÈRE' }, count: 2 })
    mount()
    type('number', 'MINE')
    act(() => setDoc(DOC))
    await give()
    expect(input('number').value).toBe('MINE')
    expect(helpOf('number').includes('Saisi par vous')).toBe(true)
    expect(input('holder').value).toBe('ROUVIÈRE')
  })

  it('never replaces a value the step already held, saved in an earlier visit', async () => {
    const give = answer({ ok: true, values: { number: 'DEMO1', lastName: 'ROUVIÈRE' }, count: 2 })
    mount('SAVED')
    act(() => setDoc(DOC))
    await give()
    expect(input('number').value).toBe('SAVED')
    expect(helpOf('number').includes('Lu sur')).toBe(false)
    expect(input('holder').value).toBe('ROUVIÈRE')
  })

  it('a new piece takes back what the earlier one filled, and reads its own', async () => {
    const give = answer({ ok: true, values: { number: 'DEMO1', lastName: 'ROUVIÈRE' }, count: 2 })
    mount()
    act(() => setDoc(DOC))
    await give()
    type('holder', 'MINE')
    const second = answer({ ok: false, unread: 'unavailable' })
    act(() => setDoc('00000000-0000-4000-8000-00000000f002'))
    await second()
    expect(input('number').value).toBe('')
    expect(input('holder').value).toBe('MINE')
  })

  it('drops the answer of a piece since replaced', async () => {
    const first = answer({ ok: true, values: { number: 'OLD' }, count: 1 })
    mount()
    act(() => setDoc(DOC))
    const second = answer({ ok: true, values: { number: 'NEW' }, count: 1 })
    act(() => setDoc('00000000-0000-4000-8000-00000000f002'))
    await first()
    expect(input('number').value).toBe('')
    await second()
    expect(input('number').value).toBe('NEW')
  })

  it('saves once per reading, never per letter typed after it', async () => {
    const give = answer({ ok: true, values: { number: 'DEMO1' }, count: 1 })
    mount()
    act(() => setDoc(DOC))
    await give()
    const after = edited.mock.calls.length
    type('number', 'DEMO12')
    type('number', 'DEMO123')
    expect(edited.mock.calls.length).toBe(after)
  })

  it('says when the day’s readings are spent, and fills nothing', async () => {
    const give = answer({ ok: false, unread: 'readings' })
    mount()
    act(() => setDoc(DOC))
    await give()
    expect(text().includes('Déposé par vous · non lue')).toBe(true)
    expect(text().includes('La lecture automatique a atteint sa limite du jour.')).toBe(true)
    expect(input('number').value).toBe('')
  })

  it('« Relancer la lecture » reads the piece again when it could not', async () => {
    const give = answer({ ok: false, unread: 'unavailable' })
    mount()
    act(() => setDoc(DOC))
    await give()
    const again = answer({ ok: true, values: { number: 'DEMO1' }, count: 1 })
    act(() =>
      [...document.querySelectorAll('button')]
        .find((b) => b.textContent === 'Relancer la lecture')
        ?.click(),
    )
    await again()
    expect(readStepPiece).toHaveBeenCalledTimes(2)
    expect(input('number').value).toBe('DEMO1')
  })
})

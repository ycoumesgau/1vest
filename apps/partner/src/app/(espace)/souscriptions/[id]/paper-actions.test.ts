// D2 PAR-33-papier (#243): the scans are filed on the order by their keys, read by core, then
// filed as a paper form with the day of receipt and the mandate, or the turn to the transfer.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ paperReading: vi.fn(), act: vi.fn() }))
const store = vi.hoisted(() => vi.fn())
vi.mock('../../../../lib/core', () => ({ partner: core }))
vi.mock('../../../../lib/documents', () => ({ fileDocument: store }))
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { filePaper, fileScan, readScans } = await import('./paper-actions')

const sent = { uploaded: { key: 'holders/h1/k', mimeType: 'application/pdf', title: 'b.pdf' } }
const read = { formChecks: { subscriber: 'conform' }, form: {}, receivedOn: '2026-11-29' }

beforeEach(() => {
  vi.clearAllMocks()
  // The answers queued by a test do not reach the next one.
  store.mockReset()
  core.paperReading.mockReset()
  core.act.mockReset()
  store.mockResolvedValueOnce({ id: 'doc-f' }).mockResolvedValueOnce({ id: 'doc-m' })
  core.paperReading.mockResolvedValue({ status: 200, body: read })
  core.act.mockResolvedValue({ status: 200, body: {} })
})

describe('readScans', () => {
  it('files the form and the mandate in their categories, then reads them', async () => {
    const answer = await readScans({ id: 'o1', holderId: 'h1', form: sent, mandate: sent })
    expect(store.mock.calls.map((c) => c[1].category)).toEqual([
      'signed_paper_form',
      'paper_mandate',
    ])
    expect(store.mock.calls[0]?.[1]).toEqual({
      holderId: 'h1',
      subscriptionId: 'o1',
      category: 'signed_paper_form',
    })
    expect(core.paperReading).toHaveBeenCalledWith('o1', {
      documentId: 'doc-f',
      mandateDocumentId: 'doc-m',
    })
    expect(answer).toEqual({
      ok: true,
      formDocumentId: 'doc-f',
      mandateDocumentId: 'doc-m',
      reading: read,
    })
  })

  it('reads a scan filed before without filing it again', async () => {
    await readScans({ id: 'o1', holderId: 'h1', form: { documentId: 'doc-0' }, mandate: sent })
    expect(store.mock.calls.length).toBe(1)
    expect(core.paperReading).toHaveBeenCalledWith('o1', {
      documentId: 'doc-0',
      mandateDocumentId: 'doc-f',
    })
  })

  it('says the day’s readings spent, the reading unavailable, a form already waiting', async () => {
    core.paperReading.mockResolvedValueOnce({ status: 429, body: { feature: 'readings' } })
    const spent = await readScans({ id: 'o1', holderId: 'h1', form: sent })
    expect(spent).toEqual({
      ok: false,
      error: 'readings',
      formDocumentId: 'doc-f',
      mandateDocumentId: null,
    })
    core.paperReading.mockResolvedValueOnce({ status: 503, body: {} })
    const down = await readScans({ id: 'o1', holderId: 'h1', form: { documentId: 'doc-f' } })
    expect(!down.ok && down.error).toBe('unavailable')
    core.paperReading.mockResolvedValueOnce({
      status: 400,
      body: { fields: { documentId: 'required' } },
    })
    const other = await readScans({ id: 'o1', holderId: 'h1', form: { documentId: 'doc-x' } })
    expect(!other.ok && other.error).toBe('scan')
    core.paperReading.mockResolvedValueOnce({
      status: 400,
      body: { fields: { mandateDocumentId: 'in_force' } },
    })
    const mandate = await readScans({
      id: 'o1',
      holderId: 'h1',
      form: { documentId: 'doc-x' },
      mandate: { documentId: 'doc-y' },
    })
    expect(!mandate.ok && mandate.error).toBe('mandate')
    core.paperReading.mockResolvedValueOnce({
      status: 409,
      body: { error: 'gate', gate: 'paper_waiting' },
    })
    const waiting = await readScans({ id: 'o1', holderId: 'h1', form: { documentId: 'd' } })
    expect(!waiting.ok && waiting.error).toBe('waiting')
  })

  it('refuses a scan of another shape before anything is filed', async () => {
    const bad = await readScans({ id: 'o1', holderId: 'h1', form: { uploaded: { key: 'k' } } })
    expect(bad).toEqual({ ok: false, error: 'plain' })
    expect(store.mock.calls.length).toBe(0)
    expect(core.paperReading.mock.calls.length).toBe(0)
  })
})

describe('filePaper', () => {
  const base = { id: 'o1', formDocumentId: 'doc-f', receivedAt: '2026-11-29' }
  it('files with the mandate, then back on the order with the toast', async () => {
    await expect(
      filePaper({ ...base, mandateDocumentId: 'doc-m', transfer: false }),
    ).rejects.toThrow('redirect /souscriptions/o1?papier=1')
    expect(core.act).toHaveBeenCalledWith('o1', 'file_paper_form', {
      documentId: 'doc-f',
      receivedAt: '2026-11-29',
      mandateDocumentId: 'doc-m',
    })
  })
  it('turns to the transfer only when the adviser said there is no paper mandate', async () => {
    await expect(filePaper({ ...base, mandateDocumentId: null, transfer: true })).rejects.toThrow()
    expect(core.act.mock.calls[0]?.[2]).toEqual({
      documentId: 'doc-f',
      receivedAt: '2026-11-29',
      transfer: true,
    })
    await expect(filePaper({ ...base, mandateDocumentId: null, transfer: false })).rejects.toThrow()
    expect('transfer' in (core.act.mock.calls[1]?.[2] ?? {})).toBe(false)
  })
  it('says a day refused, a form that differs, and refuses a day not written as a day', async () => {
    core.act.mockResolvedValueOnce({ status: 400, body: { fields: { receivedAt: 'future' } } })
    expect(await filePaper({ ...base, mandateDocumentId: null, transfer: true })).toEqual({
      error: 'date',
    })
    core.act.mockResolvedValueOnce({ status: 400, body: { fields: { documentId: 'differs' } } })
    expect(await filePaper({ ...base, mandateDocumentId: null, transfer: true })).toEqual({
      error: 'differs',
    })
    expect(
      await filePaper({
        ...base,
        receivedAt: '29/11/2026',
        mandateDocumentId: null,
        transfer: true,
      }),
    ).toEqual({ error: 'plain' })
    expect(core.act.mock.calls.length).toBe(2)
  })
})

describe('fileScan', () => {
  it('files one scan in its category, once, and gives its id', async () => {
    expect(
      await fileScan({ id: 'o1', holderId: 'h1', which: 'mandate', uploaded: sent.uploaded }),
    ).toEqual({
      id: 'doc-f',
    })
    expect(store.mock.calls[0]).toEqual([
      sent.uploaded,
      { holderId: 'h1', subscriptionId: 'o1', category: 'paper_mandate' },
    ])
  })
  it('refuses another slot or shape, and says a content refused', async () => {
    expect(
      await fileScan({
        id: 'o1',
        holderId: 'h1',
        which: 'other' as never,
        uploaded: sent.uploaded,
      }),
    ).toEqual({
      error: 'plain',
    })
    expect(
      await fileScan({ id: 'o1', holderId: 'h1', which: 'form', uploaded: { key: 'k' } }),
    ).toEqual({
      error: 'plain',
    })
    expect(store.mock.calls.length).toBe(0)
    store.mockReset()
    store.mockResolvedValueOnce({ error: 'content' })
    expect(
      await fileScan({ id: 'o1', holderId: 'h1', which: 'form', uploaded: sent.uploaded }),
    ).toEqual({
      error: 'content',
    })
  })
})

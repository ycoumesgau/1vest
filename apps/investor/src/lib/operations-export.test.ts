// INV-23's exports as `core` answers them: only the file of the type asked, its name only when
// it is a plain one, and never a call of `core` from an id that is not one segment.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls: { path: string; options: Record<string, unknown> }[] = []
let reply = () => new Response('', { status: 200 })
vi.mock('react', async (load) => ({ ...(await load<object>()), cache: (f: unknown) => f }))
vi.mock('@1vest/portal/server', () => ({
  caller: async () => ({ token: 't', ip: '127.0.0.1' }),
  callCore: async (path: string, options: Record<string, unknown>) => {
    calls.push({ path, options })
    return reply()
  },
}))

const { api } = await import('./core')

const PDF = 'application/pdf'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const file =
  (type: string, disposition?: string, status = 200) =>
  () =>
    new Response(new Uint8Array([37, 80, 68, 70]), {
      status,
      headers: {
        'content-type': type,
        ...(disposition ? { 'content-disposition': disposition } : {}),
      },
    })

beforeEach(() => {
  calls.length = 0
})

describe('INV-23 the exports, from core', () => {
  it('asks core with her filters, the format and her language, and keeps its file name', async () => {
    reply = file(PDF, 'attachment; filename="Releve-operations-2026-11-30.pdf"')
    const got = await api.operationsExport('h-1', { fund: 'f-vce', year: '2025' }, 'pdf', 'en')
    expect(calls[0]?.path).toBe('investor/holders/h-1/operations')
    expect(calls[0]?.options.query).toEqual({
      fund: 'f-vce',
      year: '2025',
      format: 'pdf',
      locale: 'en',
    })
    expect(got?.type).toBe(PDF)
    expect(got?.name).toBe('Releve-operations-2026-11-30.pdf')
    expect([...(got?.bytes ?? [])]).toEqual([37, 80, 68, 70])
  })

  it('refuses an answer that is not the file asked for: a refusal, a page, another type', async () => {
    for (reply of [
      file(PDF, undefined, 403),
      file(PDF, undefined, 404),
      file('application/json'),
      file('text/html; charset=utf-8'),
      file(`text/plain; x=${PDF}`),
    ])
      expect(await api.operationsExport('h-1', {}, 'pdf', 'fr')).toBe(null)
    reply = file(PDF)
    expect(await api.operationsExport('h-1', {}, 'xlsx', 'fr')).toBe(null)
    reply = file(`${XLSX}; charset=binary`)
    expect((await api.operationsExport('h-1', {}, 'xlsx', 'fr'))?.type).toBe(
      `${XLSX}; charset=binary`,
    )
  })

  it('keeps only a plain file name: no quote, path or header of its own', async () => {
    for (const disposition of [
      'attachment; filename="../../etc/passwd"',
      'attachment; filename="a b.pdf"',
      'attachment; filename=".pdf"',
      'attachment; filename="relevé.pdf"',
      'attachment',
    ]) {
      reply = file(PDF, disposition)
      expect((await api.operationsExport('h-1', {}, 'pdf', 'fr'))?.name).toBe(null)
    }
    reply = file(PDF, 'attachment; filename=Releve-operations-2026-11-30.pdf; size=4')
    expect((await api.operationsExport('h-1', {}, 'pdf', 'fr'))?.name).toBe(
      'Releve-operations-2026-11-30.pdf',
    )
  })

  it('calls nothing for a holder that is not one segment', async () => {
    expect(await api.operationsExport('../h', {}, 'pdf', 'fr')).toBe(null)
    expect(calls).toEqual([])
  })
})

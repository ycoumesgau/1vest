import { describe, expect, it, vi } from 'vitest'
import { fetchExport, fileNameOf } from './fetch-export'

const HREF = '/administration/journal-d-audit/export'
const answer = (body: BodyInit | null, init: ResponseInit, at?: string) => {
  const response = new Response(body, init)
  if (at) {
    Object.defineProperty(response, 'redirected', { value: true })
    Object.defineProperty(response, 'url', { value: at })
  }
  return response
}

describe('the exported file’s name', () => {
  it('keeps the route’s name, never a path', () => {
    expect(fileNameOf('attachment; filename="registre-2026-12-03.xlsx"', 'f.xlsx')).toBe(
      'registre-2026-12-03.xlsx',
    )
    expect(fileNameOf('attachment; filename="../x.xlsx"', 'f.xlsx')).toBe('f.xlsx')
    expect(fileNameOf('attachment', 'f.xlsx')).toBe('f.xlsx')
    expect(fileNameOf(null, 'f.xlsx')).toBe('f.xlsx')
  })
})

describe('BO-91 « Exporter », the route’s answer read', () => {
  it('asks by POST, and hands over the workbook', async () => {
    const fetcher = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      answer(new Uint8Array([80, 75]), {
        status: 200,
        headers: { 'content-disposition': 'attachment; filename="registre.xlsx"' },
      }),
    )
    const end = await fetchExport(HREF, { fallback: 'f.xlsx', fetcher })
    expect(fetcher.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', cache: 'no-store' })
    expect(end.end).toBe('file')
    expect(end.end === 'file' && end.name).toBe('registre.xlsx')
    expect(end.end === 'file' && [...new Uint8Array(await end.blob.arrayBuffer())]).toEqual([
      80, 75,
    ])
  })

  it('goes to the sign-in the route sent to, signed out', async () => {
    const fetcher = async () => answer('<html>', { status: 200 }, 'https://bo.test/connexion')
    expect(await fetchExport(HREF, { fallback: 'f.xlsx', fetcher })).toEqual({
      end: 'sign-in',
      url: 'https://bo.test/connexion',
    })
  })

  it('fails when sent back to the log, refused, or down', async () => {
    const back = async () =>
      answer(
        '<html>',
        { status: 200 },
        'https://bo.test/administration/journal-d-audit?erreur=export',
      )
    expect(await fetchExport(HREF, { fallback: 'f.xlsx', fetcher: back })).toEqual({
      end: 'failed',
    })
    const html = async () => answer('<html>', { status: 200 })
    expect(await fetchExport(HREF, { fallback: 'f.xlsx', fetcher: html })).toEqual({
      end: 'failed',
    })
    const down = async () => {
      throw new TypeError('network')
    }
    expect(await fetchExport(HREF, { fallback: 'f.xlsx', fetcher: down })).toEqual({
      end: 'failed',
    })
  })

  it('stops past its limit, and when the page is left', async () => {
    const hangs = (_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      })
    expect(await fetchExport(HREF, { fallback: 'f.xlsx', fetcher: hangs, limitMs: 20 })).toEqual({
      end: 'failed',
    })
    const left = new AbortController()
    const pending = fetchExport(HREF, { fallback: 'f.xlsx', fetcher: hangs, signal: left.signal })
    left.abort()
    expect(await pending).toEqual({ end: 'failed' })
  })
})

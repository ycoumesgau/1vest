// A stored document passed on from the portal's origin (D2 v213 PAR-visionneuse, D3
// BO-41-visionneuse): always an attachment, never a page; a refusal and an absence say the same.

import { describe, expect, it, vi } from 'vitest'
import { attachmentName, backTo, disposition, passStored } from './file-route'

const pdf = (headers: Record<string, string> = {}) =>
  vi.fn(async () => new Response('%PDF-1.7', { headers: { 'content-length': '8', ...headers } }))

describe('passStored', () => {
  it('passes a PDF as an attachment named by its title, never sniffed nor run', async () => {
    const store = pdf({ 'content-type': 'text/html' })
    const answer = await passStored(
      {
        status: 200,
        body: {
          url: 'https://store.example/a',
          title: 'Bulletin de souscription',
          mimeType: 'application/pdf',
          pageCount: 3,
          fileName: null,
        },
      },
      store,
    )
    expect(answer.status).toBe(200)
    expect(await answer.text()).toBe('%PDF-1.7')
    // The type is the one `core` checked, not the store's.
    expect(answer.headers.get('content-type')).toBe('application/pdf')
    expect(answer.headers.get('content-disposition')).toBe(
      `attachment; filename="Bulletin de souscription.pdf"; filename*=UTF-8''Bulletin%20de%20souscription.pdf`,
    )
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff')
    expect(answer.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'")
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    expect(answer.headers.get('content-length')).toBe('8')
    expect(answer.headers.get('x-document-pages')).toBe('3')
    expect(store).toHaveBeenCalledWith('https://store.example/a', expect.anything())
  })

  it('sends any other type as bytes to save', async () => {
    const answer = await passStored(
      {
        status: 200,
        body: { url: 'https://store.example/b', title: 'Note', mimeType: 'text/html' },
      },
      pdf(),
    )
    expect(answer.headers.get('content-type')).toBe('application/octet-stream')
    expect(answer.headers.get('content-disposition')).toMatch(/^attachment; filename="Note"/)
    expect(answer.headers.get('x-document-pages')).toBe(null)
  })

  it('answers a refusal like an absence, and a failure of core or the store as a 502', async () => {
    const store = pdf()
    expect((await passStored({ status: 403, body: {} }, store)).status).toBe(404)
    expect((await passStored({ status: 404, body: {} }, store)).status).toBe(404)
    expect((await passStored({ status: 200, body: {} }, store)).status).toBe(404)
    expect((await passStored({ status: 503, body: {} }, store)).status).toBe(502)
    // Signed out stays said, for the route to send to the sign-in.
    expect((await passStored({ status: 401, body: {} }, store)).status).toBe(401)
    expect(store).not.toHaveBeenCalled()
    const down = vi.fn(async () => {
      throw new Error('reset')
    })
    expect((await passStored({ status: 200, body: { url: 'https://s/x' } }, down)).status).toBe(502)
    const gone = vi.fn(async () => new Response(null, { status: 403 }))
    expect((await passStored({ status: 200, body: { url: 'https://s/x' } }, gone)).status).toBe(502)
  })
})

describe('the name a file is saved under', () => {
  it('keeps the back office’s own name, without a path or a quote', () => {
    expect(attachmentName({ fileName: '../scan "1".pdf', title: 'Pièce' })).toBe('..-scan -1-.pdf')
  })

  it('takes the title and the type, without a character a system refuses', () => {
    expect(attachmentName({ title: 'Relevé T3/2026 : Hélianthe', mimeType: 'image/png' })).toBe(
      'Relevé T3-2026 - Hélianthe.png',
    )
    expect(attachmentName({})).toBe('document')
  })

  it('never cuts a character in two, which could not be encoded', () => {
    const title = `${'a'.repeat(159)}📄`
    const name = attachmentName({ title, mimeType: 'application/pdf' })
    expect(name).toBe(`${'a'.repeat(159)}📄.pdf`)
    expect(() => disposition(attachmentName({ title: `${'a'.repeat(160)}📄` }))).not.toThrow()
    expect(() => disposition(attachmentName({ fileName: `${'b'.repeat(179)}😀` }))).not.toThrow()
    expect(() => disposition('\uD800 lone')).not.toThrow()
  })

  it('says it in ASCII and in UTF-8, with no quote to break out of', () => {
    expect(disposition('Relevé "T3".pdf')).toBe(
      `attachment; filename="Releve _T3_.pdf"; filename*=UTF-8''Relev%C3%A9%20%22T3%22.pdf`,
    )
  })
})

describe('backTo', () => {
  const asked = (referer?: string) =>
    backTo(new Request('http://b.test/piece/1', referer ? { headers: { referer } } : {}))
  it('goes back to the page of the same portal, else home', () => {
    expect(asked('http://b.test/fonds/2?onglet=docs')).toBe('/fonds/2?onglet=docs')
    expect(asked('https://elsewhere.test/fonds')).toBe('/')
    expect(asked('http://b.test/telecharger/3')).toBe('/')
    expect(asked('not a url')).toBe('/')
    expect(asked()).toBe('/')
  })
})

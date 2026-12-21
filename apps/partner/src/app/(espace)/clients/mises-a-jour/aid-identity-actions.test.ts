// « Aider le client » on an identity piece (D2 v184 `PAR-26-aide`): what each face dropped asks
// of `core`, what it keeps or withdraws, and what « Envoyer » writes before it sends.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AidIdentityState } from '../../../../lib/aid-identity'

const core = vi.hoisted(() => ({
  addDocument: vi.fn(),
  identityReading: vi.fn(),
  withdrawDocument: vi.fn(async () => ({ status: 200, body: {} })),
  saveAidDraft: vi.fn(async () => ({ status: 200, body: {} })),
  dropAidDraft: vi.fn(async () => ({ status: 200, body: {} })),
  file: vi.fn(),
  saveBlock: vi.fn(),
  fileAction: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../../../lib/core', () => ({ partner: core }))

const { dropAidPiece, saveAidIdentityDraft, sendAidIdentity } = await import(
  './aid-identity-actions'
)

const HOLDER = '00000000-0000-4000-8000-000000000003'
const FILE = '00000000-0000-4000-8000-0000000000f3'
const DOC = '00000000-0000-4000-8000-00000000f001'
const BACK = '00000000-0000-4000-8000-00000000b001'
const OLD = '00000000-0000-4000-8000-00000000d001'
const uploaded = { key: 'k/1', mimeType: 'image/jpeg', title: 'cni-recto.jpg' }
const drop = (side = 'front') => dropAidPiece({ fileId: FILE, holderId: HOLDER, side, uploaded })

beforeEach(() => {
  vi.clearAllMocks()
  core.addDocument.mockResolvedValue({ status: 201, body: { id: DOC } })
})

describe('a face dropped in the drawer', () => {
  it('is filed kept from the client, then read; a face read as asked stays', async () => {
    core.identityReading.mockResolvedValue({ status: 200, body: { number: 'X1', sides: 'front' } })
    const answer = await drop()
    expect(core.addDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        holderId: HOLDER,
        investorFileId: FILE,
        category: 'identity_document',
        unsent: true,
      }),
    )
    expect(core.identityReading).toHaveBeenCalledWith(FILE, { documentId: DOC })
    expect(answer).toMatchObject({ ok: true, documentId: DOC })
    expect(core.withdrawDocument).not.toHaveBeenCalled()
  })

  it('withdraws a back that shows the front again; refuses a file core cannot open', async () => {
    core.identityReading.mockResolvedValueOnce({ status: 200, body: { sides: 'front' } })
    expect(await drop('back')).toEqual({ ok: false, error: 'again' })
    expect(core.withdrawDocument).toHaveBeenCalledWith(DOC)
    core.withdrawDocument.mockClear()
    // A scan of both faces is the face asked.
    core.identityReading.mockResolvedValueOnce({ status: 200, body: { sides: 'both' } })
    expect(await drop('back')).toMatchObject({ ok: true })
    expect(core.withdrawDocument).not.toHaveBeenCalled()
    core.addDocument.mockResolvedValueOnce({ status: 400, body: { fields: { file: 'encrypted' } } })
    expect(await drop()).toEqual({ ok: false, error: 'unreadable' })
    expect(core.identityReading).toHaveBeenCalledTimes(2)
    expect(core.withdrawDocument).not.toHaveBeenCalled()
  })

  it('keeps a face the engine could not read now, saying why (18 d)', async () => {
    core.identityReading.mockResolvedValueOnce({ status: 503, body: {} })
    expect(await drop()).toEqual({
      ok: true,
      documentId: DOC,
      reading: null,
      unread: 'unavailable',
    })
    core.identityReading.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await drop()).toEqual({ ok: true, documentId: DOC, reading: null, unread: 'readings' })
    // Any other failure of the reading is no unreadable file: kept too.
    core.identityReading.mockResolvedValueOnce({ status: 500, body: {} })
    expect(await drop()).toMatchObject({ ok: true, documentId: DOC, unread: 'unavailable' })
    core.identityReading.mockRejectedValueOnce(new Error('network'))
    expect(await drop()).toMatchObject({ ok: true, documentId: DOC, unread: 'unavailable' })
    expect(core.withdrawDocument).not.toHaveBeenCalled()
  })

  it('reads nothing a refused upload would have been', async () => {
    core.addDocument.mockResolvedValueOnce({ status: 400, body: {} })
    expect(await drop()).toEqual({ ok: false, error: 'failed' })
    core.addDocument.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await drop()).toEqual({ ok: false, error: 'closed' })
    // A file the adviser no longer reaches, or `core`'s cap: said by its reason (#897).
    core.addDocument.mockResolvedValueOnce({ status: 404, body: {} })
    expect(await drop()).toEqual({ ok: false, error: 'closed' })
    core.addDocument.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await drop()).toEqual({ ok: false, error: 'limit' })
    expect(core.identityReading).not.toHaveBeenCalled()
    expect(await dropAidPiece({ fileId: 'x', holderId: HOLDER, side: 'front', uploaded })).toEqual({
      ok: false,
      error: 'failed',
    })
  })
})

const state = (over: Partial<AidIdentityState> = {}): AidIdentityState => ({
  front: { documentId: DOC, name: 'cni-recto.jpg', read: true },
  back: { documentId: BACK, name: 'cni-verso.jpg', read: true },
  source: 'email',
  receivedOn: '02/12/2026',
  fields: {
    type: 'identity_card',
    number: 'DEMO0000L41',
    expiresOn: '19/11/2036',
    issuedOn: '20/11/2026',
  },
  read: {
    type: 'identity_card',
    number: 'DEMO0000L41',
    expiresOn: '2035-11-19',
    issuedOn: '2026-11-20',
    issuingCountry: 'FR',
    lastName: 'Lescure',
    firstNames: 'Thibault',
  },
  ...over,
})

describe('« Enregistrer » and « Envoyer »', () => {
  it('keeps a drawer as the adviser’s draft, and an empty one as none', async () => {
    expect(await saveAidIdentityDraft({ fileId: FILE, state: state() })).toBe(true)
    expect(core.saveAidDraft).toHaveBeenCalledWith(
      FILE,
      'identity',
      expect.objectContaining({ source: 'email' }),
    )
    expect(
      await saveAidIdentityDraft({ fileId: FILE, state: state({ front: null, back: null }) }),
    ).toBe(true)
    expect(core.dropAidDraft).toHaveBeenCalledWith(FILE, 'identity')
    // Refused, why (#897): the file no longer open to the adviser, or `core`'s cap.
    for (const [status, said] of [
      [403, 'closed'],
      [404, 'closed'],
      [429, 'limit'],
      [500, false],
    ] as const) {
      core.saveAidDraft.mockResolvedValueOnce({ status, body: {} })
      expect(await saveAidIdentityDraft({ fileId: FILE, state: state() })).toBe(said)
    }
  })

  it('replaces the piece whole and sends it in one request, then withdraws what an earlier draft held', async () => {
    core.file.mockResolvedValue({
      blocks: [
        {
          kind: 'identity',
          data: {
            lastName: 'Lescure',
            idDocument: {
              type: 'identity_card',
              backDocumentId: OLD,
              effectiveExpiresOn: '2036-12-08',
            },
          },
        },
      ],
    })
    core.fileAction.mockResolvedValue({ status: 200, body: {} })
    const result = await sendAidIdentity({
      holderId: HOLDER,
      fileId: FILE,
      state: state(),
      orphans: [DOC, OLD],
      locale: 'fr',
    })
    expect(result).toBe('sent')
    expect(core.saveBlock).not.toHaveBeenCalled()
    const [file, action, body] = core.fileAction.mock.calls[0] ?? []
    expect([file, action]).toEqual([FILE, 'send_to_holder'])
    expect(body).toEqual({
      locale: 'fr',
      block: {
        kind: 'identity',
        data: {
          lastName: 'Lescure',
          idDocument: {
            type: 'identity_card',
            number: 'DEMO0000L41',
            issuingCountry: 'FR',
            issuedOn: '2026-11-20',
            expiresOn: '2036-11-19',
            documentId: DOC,
            backDocumentId: BACK,
            source: 'email',
            receivedOn: '2026-12-02',
          },
        },
      },
    })
    // One field corrected: the reading is not accepted as it was (no `readingOf`).
    // What the drawer sends stays; only the piece the draft no longer holds goes.
    expect(core.withdrawDocument.mock.calls).toEqual([[OLD]])
  })

  it('accepts the reading when nothing was changed, and withdraws nothing a refused sending held', async () => {
    core.file.mockResolvedValue({ blocks: [] })
    core.fileAction.mockResolvedValue({ status: 200, body: {} })
    const unchanged = state({
      fields: {
        type: 'identity_card',
        number: 'DEMO0000L41',
        expiresOn: '19/11/2035',
        issuedOn: '20/11/2026',
      },
    })
    await sendAidIdentity({
      holderId: HOLDER,
      fileId: FILE,
      state: unchanged,
      orphans: [],
      locale: 'fr',
    })
    expect(
      ((core.fileAction.mock.calls[0]?.[2] ?? {}) as { block?: { readingOf?: string } }).block
        ?.readingOf,
    ).toBe(DOC)
    core.fileAction.mockResolvedValue({ status: 400, body: { fields: {} } })
    core.fileAction.mockClear()
    expect(
      await sendAidIdentity({
        holderId: HOLDER,
        fileId: FILE,
        state: unchanged,
        orphans: [OLD],
        locale: 'fr',
      }),
    ).toBe('failed')
    expect(core.withdrawDocument).not.toHaveBeenCalled()
    // A file no longer open to the adviser: said so, not « try again ».
    core.fileAction.mockResolvedValue({ status: 409, body: { error: 'wrong_status' } })
    expect(
      await sendAidIdentity({
        holderId: HOLDER,
        fileId: FILE,
        state: unchanged,
        orphans: [],
        locale: 'fr',
      }),
    ).toBe('closed')
    // A file the adviser no longer reads (404): closed as well (#897).
    core.fileAction.mockResolvedValue({ status: 404, body: {} })
    expect(
      await sendAidIdentity({
        holderId: HOLDER,
        fileId: FILE,
        state: unchanged,
        orphans: [],
        locale: 'fr',
      }),
    ).toBe('closed')
    // `core`'s cap, said as such (#897).
    core.fileAction.mockResolvedValue({ status: 429, body: {} })
    expect(
      await sendAidIdentity({
        holderId: HOLDER,
        fileId: FILE,
        state: unchanged,
        orphans: [],
        locale: 'fr',
      }),
    ).toBe('limit')
    // A card without its back is never written.
    core.fileAction.mockClear()
    expect(
      await sendAidIdentity({
        holderId: HOLDER,
        fileId: FILE,
        state: state({ back: null }),
        orphans: [],
        locale: 'fr',
      }),
    ).toBe('failed')
    expect(core.fileAction).not.toHaveBeenCalled()
  })
})

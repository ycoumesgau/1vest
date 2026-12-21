// « Aider le client » on a declared tax residence (D2 v184 `PAR-26-aide` 19 a to 19 d): what the
// proof dropped asks of `core`, what « Enregistrer » keeps, and what the foot's button sends.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AidResidenceState } from '../../../../lib/aid-residence'

const core = vi.hoisted(() => ({
  addDocument: vi.fn(),
  residenceReading: vi.fn(),
  withdrawDocument: vi.fn(async (_id: string) => ({ status: 200, body: {} })),
  saveAidDraft: vi.fn(async (..._a: unknown[]) => ({ status: 200, body: {} })),
  dropAidDraft: vi.fn(async (..._a: unknown[]) => ({ status: 200, body: {} })),
  joinResidenceProof: vi.fn(),
}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../../../lib/core', () => ({ partner: core }))

const { dropResidenceProof, remindWithResidence, saveAidResidenceDraft } = await import(
  './aid-residence-actions'
)

const HOLDER = '00000000-0000-4000-8000-000000000004'
const FILE = '00000000-0000-4000-8000-0000000000f4'
const DOC = '00000000-0000-4000-8000-00000000c001'
const uploaded = { key: 'k/1', mimeType: 'application/pdf', title: 'attestation.pdf' }
const drop = () => dropResidenceProof({ fileId: FILE, holderId: HOLDER, uploaded })
const READ = { type: 'tax_notice', country: 'BE', name: 'Albane Ravier', date: '2026-11-14' }
const state = (over: Partial<AidResidenceState> = {}): AidResidenceState => ({
  proof: { documentId: DOC, name: 'attestation.pdf', read: true },
  source: 'email',
  receivedOn: '02/12/2026',
  fields: { type: 'tax_notice', country: 'BE', name: 'Albane M. Ravier', date: '14/11/2026' },
  read: READ,
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  core.addDocument.mockResolvedValue({ status: 201, body: { id: DOC, pageCount: 2 } })
})

describe('the proof dropped in the drawer (19 a)', () => {
  it('is filed kept from the client as a proof of residence, then read, with its pages', async () => {
    core.residenceReading.mockResolvedValue({ status: 200, body: { documentId: DOC, ...READ } })
    expect(await drop()).toEqual({
      ok: true,
      documentId: DOC,
      pages: 2,
      reading: { documentId: DOC, ...READ },
    })
    expect(core.addDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        holderId: HOLDER,
        investorFileId: FILE,
        category: 'residence_proof',
        unsent: true,
      }),
    )
    expect(core.residenceReading).toHaveBeenCalledWith(FILE, { documentId: DOC })
  })

  it('refuses a file core cannot open, and keeps one not read now (18 c, 18 d)', async () => {
    core.addDocument.mockResolvedValueOnce({ status: 400, body: { fields: { file: 'encrypted' } } })
    expect(await drop()).toEqual({ ok: false, error: 'unreadable' })
    expect(core.residenceReading).not.toHaveBeenCalled()
    core.residenceReading.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await drop()).toMatchObject({ ok: true, reading: null, unread: 'readings' })
    core.residenceReading.mockResolvedValueOnce({ status: 503, body: {} })
    expect(await drop()).toMatchObject({ ok: true, reading: null, unread: 'unavailable' })
    expect(core.withdrawDocument).not.toHaveBeenCalled()
    // The update closed meanwhile: the proof goes.
    core.residenceReading.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await drop()).toEqual({ ok: false, error: 'closed' })
    expect(core.withdrawDocument).toHaveBeenCalledWith(DOC)
  })

  it('says a file no longer reached, or core’s cap, by its reason (#897)', async () => {
    core.addDocument.mockResolvedValueOnce({ status: 404, body: {} })
    expect(await dropResidenceProof({ fileId: FILE, holderId: HOLDER, uploaded })).toEqual({
      ok: false,
      error: 'closed',
    })
    core.addDocument.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await dropResidenceProof({ fileId: FILE, holderId: HOLDER, uploaded })).toEqual({
      ok: false,
      error: 'limit',
    })
    expect(core.residenceReading).not.toHaveBeenCalled()
  })

  it('refuses what is not a file of a client', async () => {
    expect(await dropResidenceProof({ fileId: 'x', holderId: HOLDER, uploaded })).toEqual({
      ok: false,
      error: 'failed',
    })
    expect(core.addDocument).not.toHaveBeenCalled()
  })
})

describe('« Enregistrer » (18 f)', () => {
  it('keeps the drawer as the adviser’s draft, or clears it when it holds nothing', async () => {
    expect(await saveAidResidenceDraft({ fileId: FILE, state: state() })).toBe(true)
    expect(core.saveAidDraft).toHaveBeenCalledWith(
      FILE,
      'residence',
      expect.objectContaining({ proof: expect.objectContaining({ documentId: DOC }) }),
    )
    expect(
      await saveAidResidenceDraft({
        fileId: FILE,
        state: state({
          proof: null,
          source: '',
          receivedOn: '',
          fields: { type: '', country: '', name: '', date: '' },
        }),
      }),
    ).toBe(true)
    expect(core.dropAidDraft).toHaveBeenCalledWith(FILE, 'residence')
    expect(core.saveAidDraft).toHaveBeenCalledTimes(1)
    // Refused, why (#897): the file no longer open to the adviser, or `core`'s cap.
    core.saveAidDraft.mockResolvedValueOnce({ status: 404, body: {} })
    expect(await saveAidResidenceDraft({ fileId: FILE, state: state() })).toBe('closed')
    core.saveAidDraft.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await saveAidResidenceDraft({ fileId: FILE, state: state() })).toBe('limit')
  })
})

describe('the foot’s button (19 c, 19 d)', () => {
  const remind = (st: AidResidenceState) => remindWithResidence({ holderId: HOLDER, state: st })

  it('joins the proof with its fields and their marks', async () => {
    core.joinResidenceProof.mockResolvedValue({ status: 200, body: { joined: true, sent: true } })
    expect(await remind(state())).toEqual({ ok: true, sent: true })
    expect(core.joinResidenceProof).toHaveBeenCalledWith(HOLDER, {
      documentId: DOC,
      source: 'email',
      receivedOn: '2026-12-02',
      fields: {
        type: 'tax_notice',
        country: 'BE',
        name: 'Albane M. Ravier',
        date: '2026-11-14',
      },
      marks: { type: 'read', country: 'read', name: 'corrected', date: 'read' },
      read: READ,
    })
  })

  it('joins it alone within 48 hours; refused, says why', async () => {
    core.joinResidenceProof.mockResolvedValueOnce({
      status: 200,
      body: { joined: true, sent: false },
    })
    expect(await remind(state())).toEqual({ ok: true, sent: false })
    core.joinResidenceProof.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await remind(state())).toEqual({ ok: false, error: 'closed' })
    core.joinResidenceProof.mockResolvedValueOnce({ status: 400, body: {} })
    expect(await remind(state())).toEqual({ ok: false, error: 'failed' })
    // `core`'s cap, said as such (#897).
    core.joinResidenceProof.mockResolvedValueOnce({ status: 429, body: {} })
    expect(await remind(state())).toEqual({ ok: false, error: 'limit' })
  })

  it('sends nothing for a proof whose fields are incomplete', async () => {
    expect(await remind(state({ source: '' }))).toEqual({ ok: false, error: 'failed' })
    expect(core.joinResidenceProof).not.toHaveBeenCalled()
  })

  it('without a proof, asks core for the reminder alone, or says another just went', async () => {
    const none = state({ proof: null })
    core.joinResidenceProof.mockResolvedValueOnce({
      status: 200,
      body: { joined: false, sent: true },
    })
    expect(await remind(none)).toEqual({ ok: true, sent: true })
    expect(core.joinResidenceProof).toHaveBeenCalledWith(HOLDER, {})
    core.joinResidenceProof.mockResolvedValueOnce({
      status: 200,
      body: { joined: false, sent: false, nextAt: '2026-12-09T09:00:00.000Z' },
    })
    expect(await remind(none)).toEqual({
      ok: false,
      error: 'later',
      nextAt: '2026-12-09T09:00:00.000Z',
    })
  })
})

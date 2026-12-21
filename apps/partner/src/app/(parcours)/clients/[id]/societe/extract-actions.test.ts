// « Modifier » on « Identité de la société » (D2 v184 `PAR-26-aide` 20 a): what the new Kbis
// dropped asks of `core`, and what « Enregistrer et revenir » saves on the company's block.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtractState } from '../../../../../lib/company-extract'

const core = vi.hoisted(() => ({
  addDocument: vi.fn(),
  registryReading: vi.fn(),
  withdrawDocument: vi.fn(async (_id: string) => ({ status: 200, body: {} })),
  saveBlock: vi.fn(),
  aidDraft: vi.fn(),
  saveAidDraft: vi.fn(),
  registryCheck: vi.fn(),
}))
const company = vi.hoisted(() => ({ file: vi.fn() }))
const moved = vi.hoisted(() => ({ moveOn: vi.fn((to: string) => ({ to })) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('../../../../../lib/core', () => ({ partner: core }))
vi.mock('../../../../../lib/company-core', () => ({ companies: company }))
vi.mock('../../../../../lib/move-on', () => moved)

const { checkCompanyExtract, dropCompanyExtract, saveCompanyExtract } = await import(
  './extract-actions'
)

const CLIENT = '00000000-0000-4000-8000-000000000001'
const COMPANY = '00000000-0000-4000-8000-000000000002'
const FILE = '00000000-0000-4000-8000-0000000000f2'
const DOC = '00000000-0000-4000-8000-00000000c002'
const BACK = '/clients/mises-a-jour?aider=00000000-0000-4000-8000-000000000002'
const uploaded = { key: 'k/2', mimeType: 'application/pdf', title: 'kbis.pdf' }
const READ = {
  documentId: DOC,
  date: '2026-12-01',
  legalName: 'Santerre Participations SAS',
  registrationNumber: '000 000 081',
  president: 'Olivier Santerre',
  read: 4,
  note: { state: 'match', lines: [], register: null, presidency: null },
}
const state = (over: Partial<ExtractState> = {}): ExtractState => ({
  piece: { documentId: DOC, name: 'kbis.pdf', read: true },
  source: 'email',
  receivedOn: '02/12/2026',
  fields: {
    date: '01/12/2026',
    legalName: 'Santerre Participations SAS',
    registrationNumber: '000 000 081 (fictif)',
    president: 'Olivier J. Santerre',
  },
  read: {
    date: '2026-12-01',
    legalName: 'Santerre Participations SAS',
    registrationNumber: '000 000 081',
    president: 'Olivier Santerre',
  },
  note: null,
  ...over,
})
const form = (s: unknown, over: Record<string, string> = {}) => {
  const f = new FormData()
  for (const [k, v] of Object.entries({
    clientId: CLIENT,
    companyId: COMPANY,
    retour: BACK,
    state: JSON.stringify(s),
    ...over,
  }))
    f.set(k, v)
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
  company.file.mockResolvedValue({ fileId: FILE })
  core.addDocument.mockResolvedValue({ status: 201, body: { id: DOC, pageCount: 3 } })
  core.saveBlock.mockResolvedValue({ status: 200, body: { id: 'b' } })
  core.aidDraft.mockResolvedValue({ status: 404, body: {} })
  core.saveAidDraft.mockResolvedValue({ status: 200, body: { savedAt: '2026-12-02T10:00:00Z' } })
})

describe('the new extract dropped (20 a)', () => {
  it('is filed on the company’s file, kept from its representative, then read', async () => {
    core.registryReading.mockResolvedValue({ status: 200, body: READ })
    expect(await dropCompanyExtract({ companyId: COMPANY, uploaded })).toEqual({
      ok: true,
      documentId: DOC,
      pages: 3,
      reading: READ,
    })
    expect(core.addDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        holderId: COMPANY,
        investorFileId: FILE,
        category: 'registration_extract',
        unsent: true,
      }),
    )
    expect(core.registryReading).toHaveBeenCalledWith(FILE, { documentId: DOC })
  })

  it('stays, typed by hand, when no reading is left today or none answers', async () => {
    core.registryReading.mockResolvedValue({ status: 429, body: {} })
    expect(await dropCompanyExtract({ companyId: COMPANY, uploaded })).toMatchObject({
      ok: true,
      unread: 'readings',
    })
    core.registryReading.mockResolvedValue({ status: 503, body: {} })
    expect(await dropCompanyExtract({ companyId: COMPANY, uploaded })).toMatchObject({
      ok: true,
      unread: 'unavailable',
    })
  })

  it('is refused unreadable, and closed once the file is no longer the adviser’s', async () => {
    core.addDocument.mockResolvedValueOnce({ status: 400, body: { fields: { file: 'content' } } })
    expect(await dropCompanyExtract({ companyId: COMPANY, uploaded })).toEqual({
      ok: false,
      error: 'unreadable',
    })
    core.addDocument.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await dropCompanyExtract({ companyId: COMPANY, uploaded })).toEqual({
      ok: false,
      error: 'closed',
    })
    core.addDocument.mockResolvedValueOnce({ status: 201, body: { id: DOC } })
    core.registryReading.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await dropCompanyExtract({ companyId: COMPANY, uploaded })).toEqual({
      ok: false,
      error: 'closed',
    })
    expect(core.withdrawDocument).toHaveBeenCalledWith(DOC)
  })
})

describe('« Enregistrer et revenir » (20 a to 20 b)', () => {
  it('keeps the extract as the adviser’s draft, nothing on the block, then goes back', async () => {
    expect(await saveCompanyExtract(null, form(state()))).toEqual({ to: BACK })
    expect(core.saveBlock).not.toHaveBeenCalled()
    expect(core.saveAidDraft).toHaveBeenCalledWith(
      FILE,
      'identity',
      expect.objectContaining({
        // The president corrected: the reading is not named, as for a person.
        company: expect.objectContaining({
          readingOf: null,
          extract: {
            documentId: DOC,
            on: '2026-12-01',
            legalName: 'Santerre Participations SAS',
            registrationNumber: '000000081',
            president: 'Olivier J. Santerre',
            readFields: ['date', 'legalName', 'registrationNumber'],
            source: 'email',
            receivedOn: '2026-12-02',
          },
        }),
      }),
    )
  })

  it('from a report’s panel, puts the extract on the block, no draft, then goes back (D2 v212 5)', async () => {
    const back = `/clients/${CLIENT}?signalement=${COMPANY}`
    expect(await saveCompanyExtract(null, form(state(), { retour: back }))).toEqual({ to: back })
    expect(core.saveAidDraft).not.toHaveBeenCalled()
    expect(core.aidDraft).not.toHaveBeenCalled()
    expect(core.saveBlock).toHaveBeenCalledWith(
      FILE,
      'identity',
      { registryExtract: expect.objectContaining({ documentId: DOC, on: '2026-12-01' }) },
      undefined,
    )
    // Every value kept as read: the reading is named, as the drawer names it.
    const asRead = state({
      fields: {
        date: '01/12/2026',
        legalName: 'Santerre Participations SAS',
        registrationNumber: '000 000 081',
        president: 'Olivier Santerre',
      },
    })
    await saveCompanyExtract(null, form(asRead, { retour: back }))
    expect(core.saveBlock).toHaveBeenLastCalledWith(FILE, 'identity', expect.anything(), DOC)
    core.saveBlock.mockResolvedValueOnce({ status: 422, body: { error: 'other_company' } })
    expect(await saveCompanyExtract(null, form(state(), { retour: back }))).toEqual({
      error: 'other_company',
    })
  })

  it('withdraws the piece of the draft it replaces, never the one it keeps', async () => {
    const OLD = '00000000-0000-4000-8000-00000000c0aa'
    const draft = (id: string) => ({
      status: 200,
      body: {
        savedBy: { me: true },
        data: {
          company: {
            state: state({ piece: { documentId: id, name: 'old.pdf', read: true } }),
            extract: { documentId: id, on: '2026-11-30' },
            readingOf: null,
          },
        },
      },
    })
    core.aidDraft.mockResolvedValueOnce(draft(OLD))
    await saveCompanyExtract(null, form(state()))
    expect(core.withdrawDocument).toHaveBeenCalledWith(OLD)
    core.withdrawDocument.mockClear()
    core.aidDraft.mockResolvedValueOnce(draft(DOC))
    await saveCompanyExtract(null, form(state()))
    expect(core.withdrawDocument).not.toHaveBeenCalled()
  })

  it('names what is missing or wrong, and saves nothing', async () => {
    const wrong = state({
      source: '',
      receivedOn: '',
      fields: { date: '01/12/2999', legalName: '', registrationNumber: '12345', president: 'X' },
    })
    expect(await saveCompanyExtract(null, form(wrong))).toEqual({
      problems: {
        date: 'future',
        legalName: 'required',
        registrationNumber: 'siren',
        source: 'required',
        receivedOn: 'required',
      },
    })
    expect(core.saveBlock).not.toHaveBeenCalled()
  })

  it('asks for the piece first, and goes nowhere but back to the drawer', async () => {
    expect(await saveCompanyExtract(null, form({ ...state(), piece: null }))).toEqual({
      error: 'piece',
    })
    expect(
      await saveCompanyExtract(null, form(state(), { retour: 'https://evil.example' })),
    ).toEqual({ error: 'failed' })
    expect(core.saveBlock).not.toHaveBeenCalled()
  })

  it('says why `core` refused: the file closed', async () => {
    core.saveAidDraft.mockResolvedValueOnce({ status: 409, body: {} })
    expect(await saveCompanyExtract(null, form(state()))).toEqual({ error: 'closed' })
  })

  it('says another company’s SIREN, which `core` refuses (D2 v216 1 b)', async () => {
    core.saveAidDraft.mockResolvedValueOnce({ status: 422, body: { error: 'other_company' } })
    expect(await saveCompanyExtract(null, form(state()))).toEqual({ error: 'other_company' })
    expect(moved.moveOn).not.toHaveBeenCalled()
  })
})

describe('the values corrected, compared again (D2 v216)', () => {
  it('asks `core` with the SIREN’s nine digits, and keeps nothing it cannot use', async () => {
    const note = { state: 'match', lines: [], register: null, presidency: null }
    core.registryCheck.mockResolvedValueOnce({ status: 200, body: note })
    expect(
      await checkCompanyExtract({
        companyId: COMPANY,
        values: { legalName: 'Santerre Participations SAS', registrationNumber: '000000081' },
      }),
    ).toEqual(note)
    expect(core.registryCheck).toHaveBeenCalledWith(FILE, {
      legalName: 'Santerre Participations SAS',
      registrationNumber: '000000081',
      president: null,
    })
    core.registryCheck.mockClear()
    core.registryCheck.mockResolvedValue({ status: 200, body: note })
    await checkCompanyExtract({ companyId: COMPANY, values: { registrationNumber: '000 000 081' } })
    expect(core.registryCheck).toHaveBeenCalledWith(FILE, {
      legalName: null,
      registrationNumber: null,
      president: null,
    })
    core.registryCheck.mockResolvedValueOnce({ status: 429, body: { error: 'limit' } })
    expect(await checkCompanyExtract({ companyId: COMPANY, values: {} })).toBe(null)
    expect(await checkCompanyExtract({ companyId: 'nope', values: {} })).toBe(null)
  })
})

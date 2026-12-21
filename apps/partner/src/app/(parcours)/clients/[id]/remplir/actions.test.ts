// PAR-24 (D2 v120): a step saved as one types (investor PRD 1.3), « Continuer » that checks the
// step, files its documents and writes its blocks merged with what they hold; « Envoyer au client ».
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({ saveBlock: vi.fn(), file: vi.fn(), fileAction: vi.fn() }))
const store = vi.hoisted(() => vi.fn())
const revalidate = vi.hoisted(() => vi.fn())
vi.mock('next/cache', () => ({ revalidatePath: revalidate }))
vi.mock('../../../../../lib/core', () => ({ partner: core }))
vi.mock('../../../../../lib/documents', async (real) => ({
  ...(await real<typeof import('../../../../../lib/documents')>()),
  fileDocument: store,
}))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { saveFileDraft, saveFileStep, sendFile } = await import('./actions')

function form(values: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries({ holderId: 'h1', fileId: 'f1', ...values })) f.set(k, v)
  return f
}

const D1 = '11111111-1111-4111-8111-111111111111'
const D9 = '99999999-9999-4999-8999-999999999999'
// The demo's visibly fictitious account number (rule 9).
const FICTITIOUS = 'FR00 0000 0000 0000 0000 0000 000'

const bank = {
  step: 'bank',
  iban: FICTITIOUS,
  accountHolder: 'M. Étienne ROUVIÈRE',
  'document.source': 'email',
  'document.receivedOn': '24/11/2026',
}
// The keys of a document the browser sent to core (#185).
const rib = {
  documentKey: 'holders/h1/files/f1/k1',
  documentType: 'application/pdf',
  documentTitle: 'rib-rouviere.pdf',
}
const blocks = (list: { kind: string; data: Record<string, unknown> }[]) =>
  core.file.mockResolvedValue({ id: 'f1', blocks: list })
const sent = (kind: string) =>
  core.saveBlock.mock.calls.filter((c) => c[1] === kind).at(-1)?.[2] as Record<string, unknown>

beforeEach(() => {
  vi.clearAllMocks()
  core.saveBlock.mockResolvedValue({ status: 200, body: { id: 'b1' } })
  core.file.mockResolvedValue({ id: 'f1', status: 'draft', blocks: [] })
  store.mockResolvedValue({ id: D9 })
})

describe('PAR-24, « Continuer »', () => {
  it('asks for the document first, and its date of receipt, and writes nothing without them', async () => {
    expect(await saveFileStep(null, form(bank))).toEqual({ fields: { document: 'missing' } })
    expect(await saveFileStep(null, form({ ...bank, 'document.receivedOn': '', ...rib }))).toEqual({
      fields: { 'document.receivedOn': 'required' },
    })
    expect(store).not.toHaveBeenCalled()
    expect(core.saveBlock).not.toHaveBeenCalled()
  })

  it('files the document on the file, puts its id, origin and date in the block, then goes on', async () => {
    await expect(saveFileStep(null, form({ ...bank, ...rib }))).rejects.toThrow(
      'redirect /clients/h1/remplir/envoi',
    )
    // Opened from PAR-26's « Aider le client »: back to its drawer (D2 v173 `PAR-26-suite` 3).
    await expect(
      saveFileStep(null, form({ ...bank, ...rib, back: '/clients/mises-a-jour?aider=h1' })),
    ).rejects.toThrow(/^redirect \/clients\/mises-a-jour\?aider=h1$/)
    await expect(
      saveFileStep(null, form({ ...bank, ...rib, back: 'https://evil.test/' })),
    ).rejects.toThrow('redirect /clients/h1/remplir/envoi')
    // The browser's « Précédent » shows the step as written, not as first drawn (15 December).
    expect(revalidate).toHaveBeenCalledWith('/clients/h1', 'layout')
    expect(store).toHaveBeenCalledWith(
      { key: 'holders/h1/files/f1/k1', mimeType: 'application/pdf', title: 'rib-rouviere.pdf' },
      { holderId: 'h1', investorFileId: 'f1', category: 'bank_statement_header' },
    )
    expect(core.saveBlock).toHaveBeenCalledWith('f1', 'bank_details', {
      iban: 'FR0000000000000000000000000',
      accountHolder: 'M. Étienne ROUVIÈRE',
      jointAccount: false,
      documentId: D9,
      source: 'email',
      receivedOn: '2026-11-24',
    })
  })

  it('keeps the document the block names, and asks one again when the block names none', async () => {
    blocks([{ kind: 'bank_details', data: { iban: 'x', documentId: D1 } }])
    await expect(saveFileStep(null, form({ ...bank, 'document.kept': '1' }))).rejects.toThrow(
      'redirect',
    )
    expect(store).not.toHaveBeenCalled()
    expect(sent('bank_details').documentId).toBe(D1)
    blocks([{ kind: 'bank_details', data: { iban: 'x' } }])
    expect(await saveFileStep(null, form({ ...bank, 'document.kept': '1' }))).toEqual({
      fields: { document: 'missing' },
    })
  })

  it('names a document filed earlier in the visit by its id, and never files it twice', async () => {
    await expect(saveFileStep(null, form({ ...bank, 'document.filed': D1 }))).rejects.toThrow(
      'redirect',
    )
    expect(store).not.toHaveBeenCalled()
    expect(sent('bank_details').documentId).toBe(D1)
  })

  it('writes the tax address into the tax residence, keeping what it holds', async () => {
    blocks([{ kind: 'tax_residence', data: { residences: [{ country: 'FR', tin: '1' }] } }])
    await expect(
      saveFileStep(
        null,
        form({
          step: 'contact',
          line1: '8 rue de l’Essai',
          postalCode: '69002',
          city: 'Lyon',
          country: 'FR',
          proofType: 'energy_bill',
          proofDate: '04/11/2026',
          sameTaxAddress: 'on',
          phone: '+33600000000',
          ...rib,
          'document.source': 'email',
          'document.receivedOn': '24/11/2026',
        }),
      ),
    ).rejects.toThrow('redirect /clients/h1/remplir/situation')
    expect(core.saveBlock).toHaveBeenLastCalledWith('f1', 'tax_residence', {
      residences: [{ country: 'FR', tin: '1' }],
      sameAddress: true,
      taxAddress: null,
    })
  })

  it('keeps, at step 4, the tax address, the other residences and their answers', async () => {
    const brussels = { line1: '1 rue Haute', postalCode: '1000', city: 'Bruxelles', country: 'BE' }
    blocks([
      {
        kind: 'tax_residence',
        data: {
          sameAddress: false,
          taxAddress: brussels,
          residences: [
            { country: 'BE', tin: null, noTinReason: 'not_issued' },
            { country: 'LU', tin: '2' },
          ],
        },
      },
    ])
    await expect(
      saveFileStep(null, form({ step: 'tax', taxCountry: 'FR', tin: '0000000000000' })),
    ).rejects.toThrow('redirect')
    expect(sent('tax_residence')).toEqual({
      sameAddress: false,
      taxAddress: brussels,
      residences: [
        { country: 'FR', tin: '0000000000000', noTinReason: 'not_issued' },
        { country: 'LU', tin: '2' },
      ],
    })
  })

  it('writes one origin and one date for the host’s three documents, and the host’s proof date', async () => {
    const doc = (name: string) => ({
      [`${name}Key`]: `holders/h1/files/f1/${name}`,
      [`${name}Type`]: 'application/pdf',
      [`${name}Title`]: `${name}.pdf`,
    })
    blocks([
      {
        kind: 'contact',
        data: { hosted: false, proof: { type: 'energy_bill' }, host: { name: 'Hôte' } },
      },
    ])
    await expect(
      saveFileStep(
        null,
        form({
          step: 'contact',
          line1: '8 rue de l’Essai',
          postalCode: '69002',
          city: 'Lyon',
          country: 'FR',
          hosted: 'on',
          hostProofDate: '28/10/2026',
          sameTaxAddress: 'on',
          phone: '+33600000000',
          ...doc('hostAttestation'),
          ...doc('hostIdentity'),
          ...doc('hostProof'),
          'hostAttestation.source': 'meeting',
          'hostAttestation.receivedOn': '24/11/2026',
        }),
      ),
    ).rejects.toThrow('redirect')
    expect(store).toHaveBeenCalledTimes(3)
    const contact = sent('contact')
    // The host's name read before stays; the proof of a client now hosted goes.
    expect(contact.host).toEqual({
      name: 'Hôte',
      attestationDocumentId: D9,
      idDocumentId: D9,
      proofDocumentId: D9,
      proofDate: '2026-10-28',
      source: 'meeting',
      receivedOn: '2026-11-24',
    })
    expect('proof' in contact).toBe(false)
  })

  it('gives back the fields refused by the portal or by core, and a failure otherwise', async () => {
    expect(await saveFileStep(null, form({ ...bank, iban: 'FR00', ...rib }))).toEqual({
      fields: { iban: 'iban' },
    })
    core.saveBlock.mockResolvedValue({ status: 400, body: { fields: { iban: 'outside_eea' } } })
    // The document was filed: its key is not offered again, and its id is given back.
    expect(await saveFileStep(null, form({ ...bank, ...rib }))).toEqual({
      fields: { iban: 'outside_eea' },
      spent: true,
      filed: { document: D9 },
    })
    // A refusal on a path the step does not show says the save failed.
    core.saveBlock.mockResolvedValue({ status: 400, body: { fields: { bic: 'unknown' } } })
    expect(await saveFileStep(null, form({ ...bank, 'document.filed': D1 }))).toEqual({
      fields: {},
      error: 'failed',
    })
    core.saveBlock.mockResolvedValue({ status: 500, body: {} })
    expect(await saveFileStep(null, form({ ...bank, ...rib }))).toEqual({
      error: 'failed',
      spent: true,
      filed: { document: D9 },
    })
    store.mockResolvedValue({ error: 'too_large' })
    expect(await saveFileStep(null, form({ ...bank, ...rib }))).toEqual({
      fields: { document: 'too_large' },
      spent: true,
    })
  })

  it('shows core’s refusals under the fields that hold them', async () => {
    core.saveBlock.mockResolvedValue({
      status: 400,
      body: { fields: { 'residences.0.tin': 'too_long' } },
    })
    expect(
      await saveFileStep(null, form({ step: 'tax', taxCountry: 'BE', tin: 'x'.repeat(41) })),
    ).toEqual({ fields: { tin: 'too_long' } })
  })
})

describe('PAR-24, the back of the identity piece (#707, D2 v176 `PAR-24-verso`)', () => {
  const D2 = '22222222-2222-4222-8222-222222222222'
  const identity = (values: Record<string, string>) =>
    form({ step: 'identity', 'document.filed': D1, 'document.source': 'meeting', ...values })
  const idDoc = () => sent('identity').idDocument as Record<string, unknown>

  it('asks for the back of a card or a residence permit, never of a passport', async () => {
    for (const docType of ['identity_card', 'residence_permit']) {
      const answer = await saveFileStep(null, identity({ docType }))
      expect(answer?.fields?.back).toBe('missing')
    }
    const passport = await saveFileStep(null, identity({ docType: 'passport' }))
    expect(passport?.fields && 'back' in passport.fields).toBe(false)
    // One file read as both faces stands for the back.
    const both = await saveFileStep(null, identity({ docType: 'identity_card', 'back.same': '1' }))
    expect(both?.fields && 'back' in both.fields).toBe(false)
  })

  it('writes the back filed, the front again for one file, and none for a passport', async () => {
    await saveFileDraft(null, identity({ docType: 'identity_card', 'back.filed': D2 }))
    expect(idDoc()).toMatchObject({ documentId: D1, backDocumentId: D2 })
    await saveFileDraft(null, identity({ docType: 'identity_card', 'back.same': '1' }))
    expect(idDoc()).toMatchObject({ documentId: D1, backDocumentId: D1 })
    // Never one file as both faces of a passport, whatever is posted.
    await saveFileDraft(null, identity({ docType: 'passport', 'back.same': '1' }))
    expect(idDoc().backDocumentId).toBe(null)
    // A back the block held goes with a passport, or once refused (nothing posted for it).
    blocks([{ kind: 'identity', data: { idDocument: { documentId: D1, backDocumentId: D2 } } }])
    await saveFileDraft(null, identity({ docType: 'passport' }))
    expect(idDoc().backDocumentId).toBe(null)
    await saveFileDraft(null, identity({ docType: 'identity_card' }))
    expect(idDoc().backDocumentId).toBe(null)
    // Kept from the block, it stays.
    await saveFileDraft(null, identity({ docType: 'identity_card', 'back.kept': '1' }))
    expect(idDoc().backDocumentId).toBe(D2)
  })
})

describe('PAR-24, saved as one types (investor PRD 1.3)', () => {
  it('files the evidence 1vest asks on its request, without waiting on it', async () => {
    blocks([])
    core.saveBlock.mockResolvedValue({ status: 200, body: {} })
    store.mockResolvedValue({ id: D1 })
    const base = { step: 'situation', professionalStatus: 'retired', profession: 'Médecin' }
    // Without the document, « Continuer » does not ask it: the request is not the step's.
    const checked = await saveFileStep(
      null,
      form({ ...base, 'evidence.requirement': 'req-1' }),
    ).catch(() => null)
    expect(checked?.fields?.evidence).toBe(undefined)
    await saveFileDraft(
      null,
      form({
        ...base,
        'evidence.requirement': 'req-1',
        evidenceKey: 'holders/h1/files/f1/k9',
        evidenceType: 'application/pdf',
        evidenceTitle: 'donation.pdf',
      }),
    )
    expect(store).toHaveBeenLastCalledWith(
      { key: 'holders/h1/files/f1/k9', mimeType: 'application/pdf', title: 'donation.pdf' },
      {
        holderId: 'h1',
        investorFileId: 'f1',
        category: 'wealth_origin_evidence',
        requirementId: 'req-1',
      },
    )
    expect(JSON.stringify(sent('wealth_and_source_of_funds')).includes(D1)).toBe(false)
  })

  it('writes what is typed, asks nothing as required, and says when', async () => {
    const answer = await saveFileDraft(null, form({ step: 'bank', iban: FICTITIOUS }))
    expect(answer?.saved).toMatch(/^\d{2}:\d{2}$/)
    expect(answer?.fields).toBeUndefined()
    expect(sent('bank_details')).toMatchObject({
      iban: 'FR0000000000000000000000000',
      accountHolder: null,
    })
  })

  it('keeps a wrong value typed, marked, and writes it for core to hold as a point', async () => {
    const answer = await saveFileDraft(null, form({ step: 'tax', taxCountry: 'FR', tin: '123' }))
    expect(answer?.fields).toEqual({ tin: 'tin_fr' })
    expect(sent('tax_residence')).toEqual({ residences: [{ country: 'FR', tin: '123' }] })
  })

  it('leaves out what core refuses, marks it, and writes the rest', async () => {
    core.saveBlock
      .mockResolvedValueOnce({ status: 400, body: { fields: { 'address.country': 'unknown' } } })
      .mockResolvedValue({ status: 200, body: {} })
    const answer = await saveFileDraft(
      null,
      form({ step: 'contact', line1: '8 rue de l’Essai', country: 'ZZ', city: 'Lyon' }),
    )
    expect(answer?.fields).toEqual({ country: 'unknown' })
    expect(answer?.saved).toBeDefined()
    const second = core.saveBlock.mock.calls[1]?.[2] as { address: Record<string, unknown> }
    expect(second.address).toEqual({
      line1: '8 rue de l’Essai',
      line2: null,
      postalCode: null,
      city: 'Lyon',
    })
  })
})

describe('PAR-24, « Envoyer au client »', () => {
  it('sends the file with the statement, the note and the language, or says what held it', async () => {
    core.fileAction.mockResolvedValue({ status: 200, body: {} })
    expect(
      await sendFile(
        null,
        form({ metInPersonOn: '2026-11-25', note: ' Client prudent ', locale: 'en' }),
      ),
    ).toEqual({ sent: true })
    // The banner reads the file again once sent: « En attente du client », not « Brouillon ».
    expect(revalidate).toHaveBeenCalledWith('/clients/h1', 'layout')
    expect(core.fileAction).toHaveBeenCalledWith('f1', 'send_to_holder', {
      metInPersonOn: '2026-11-25',
      note: 'Client prudent',
      locale: 'en',
    })
    // Without a statement or a note, neither is sent: core keeps what an earlier sending gave.
    await sendFile(null, form({}))
    expect(core.fileAction).toHaveBeenLastCalledWith('f1', 'send_to_holder', { locale: 'fr' })
    revalidate.mockClear()
    core.fileAction.mockResolvedValue({
      status: 400,
      body: { fields: { metInPersonOn: 'invalid' } },
    })
    expect(await sendFile(null, form({ metInPersonOn: '2026-13-01' }))).toEqual({
      fields: { metInPersonOn: 'invalid' },
    })
    core.fileAction.mockResolvedValue({ status: 409, body: { error: 'wrong_status' } })
    expect(await sendFile(null, form({}))).toEqual({ error: 'changed' })
    // Nothing was sent: nothing to read again.
    expect(revalidate).not.toHaveBeenCalled()
  })

  it('keeps only the statement’s and the note’s refusals, and fails on any other field', async () => {
    core.fileAction.mockResolvedValue({
      status: 400,
      body: { fields: { note: 'too_long', locale: 'invalid' } },
    })
    expect(await sendFile(null, form({ note: 'x' }))).toEqual({ fields: { note: 'too_long' } })
    core.fileAction.mockResolvedValue({ status: 400, body: { fields: { locale: 'invalid' } } })
    expect(await sendFile(null, form({}))).toEqual({ error: 'failed' })
  })
})

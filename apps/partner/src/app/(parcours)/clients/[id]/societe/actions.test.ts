// PAR-22-societe (D2 v198, #1245): what the adviser's company file sends to `core` and what it
// refuses before, step by step: the company added and its file opened, the self-certification,
// the account, a piece dropped, the sending.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  add: vi.fn(),
  open: vi.fn(),
  file: vi.fn(),
  tax: vi.fn(),
  saveTax: vi.fn(),
  confirmTax: vi.fn(),
  funds: vi.fn(),
  setAccount: vi.fn(),
  send: vi.fn(),
  readRib: vi.fn(),
}))
const partner = vi.hoisted(() => ({ addDocument: vi.fn(), file: vi.fn(), saveBlock: vi.fn() }))
vi.mock('../../../../../lib/company-core', async () => ({
  ...(await vi.importActual<object>('../../../../../lib/company-terms')),
  companies: core,
}))
vi.mock('../../../../../lib/core', () => ({ partner }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))

const { addCompany, dropCompanyPiece, saveCompanyAccount, saveCompanyTax, sendCompanyFile } =
  await import('./actions')

const CLIENT = '11111111-1111-4111-8111-111111111111'
const COMPANY = '22222222-2222-4222-8222-222222222222'
const ITEM = '33333333-3333-4333-8333-333333333333'
const step = (slug: string) => `redirect /clients/${CLIENT}/societe/${COMPANY}/${slug}`

function form(values: Record<string, string>) {
  const f = new FormData()
  for (const [k, v] of Object.entries({ clientId: CLIENT, companyId: COMPANY, ...values }))
    f.set(k, v)
  return f
}

const fileOf = (over: Record<string, unknown> = {}) => ({
  holderId: COMPANY,
  fileId: 'f1',
  canFill: true,
  sections: [{ key: 'funds_and_account', items: [{ id: ITEM, kind: 'bank_statement_header' }] }],
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  core.add.mockResolvedValue({ status: 201, body: { holderId: COMPANY, fileId: 'f1' } })
  core.open.mockResolvedValue({ status: 200, body: { fileId: 'f1', items: 7 } })
})

describe('step 1, the company added', () => {
  const adding = (values: Record<string, string> = {}) =>
    addCompany(null, form({ company: '900000001', entityKind: 'holding', ...values }))

  it('refuses a nature outside the closed list, before core', async () => {
    await expect(adding({ entityKind: 'trust' })).resolves.toEqual({ error: 'kind' })
    expect(core.add).not.toHaveBeenCalled()
  })

  it('opens the file, then step 2', async () => {
    await expect(adding()).rejects.toThrow(step('detention'))
    expect(core.open).toHaveBeenCalledWith(COMPANY)
  })

  it('says a file that did not open, and stays on step 1', async () => {
    core.open.mockResolvedValue({ status: 500, body: {} })
    await expect(adding()).resolves.toEqual({ error: 'not_opened' })
  })

  it('opens, on the next « Continuer », a company added whose file never opened', async () => {
    core.add.mockResolvedValue({
      status: 409,
      body: { fields: { company: 'in_firm', holderId: COMPANY } },
    })
    // As core answers it: the file is made with the company, its items by `open`.
    core.file.mockResolvedValue(fileOf({ sections: [{ key: 'identity', items: [] }] }))
    await expect(adding()).rejects.toThrow(step('detention'))
    expect(core.open).toHaveBeenCalledWith(COMPANY)
  })

  it('refuses a company the firm follows already, its file opened', async () => {
    core.add.mockResolvedValue({
      status: 409,
      body: { fields: { company: 'in_firm', holderId: COMPANY } },
    })
    core.file.mockResolvedValue(fileOf())
    await expect(adding()).resolves.toEqual({ error: 'in_firm', holderId: COMPANY })
    expect(core.open).not.toHaveBeenCalled()
  })
})

describe('step 4, the self-certification', () => {
  const tax = {
    answers: { residences: [{ country: 'FR', tin: '900000001' }], us: 'no' },
    proposal: { reason: 'accounts_missing' },
    can: { edit: true },
  }
  beforeEach(() => {
    core.tax.mockResolvedValue(tax)
    core.saveTax.mockResolvedValue({ status: 200, body: tax })
    core.confirmTax.mockResolvedValue({ status: 200, body: {} })
  })
  const saving = (values: Record<string, string>) =>
    saveCompanyTax(null, form({ us: 'no', status: 'passive_nfe', ...values }))

  it('refuses an American entity, a status outside the list and a GIIN missing, before core', async () => {
    await expect(saving({ us: 'yes' })).resolves.toEqual({ error: 'us_entity' })
    await expect(saving({ status: 'other' })).resolves.toEqual({ error: 'status' })
    await expect(saving({ status: 'financial_institution' })).resolves.toEqual({
      fields: { giin: 'required' },
    })
    await expect(saving({ status: 'financial_institution', giin: 'ABC' })).resolves.toEqual({
      fields: { giin: 'invalid' },
    })
    expect(core.tax).not.toHaveBeenCalled()
  })

  it('refuses a section the adviser can no longer edit', async () => {
    core.tax.mockResolvedValue({ ...tax, can: { edit: false } })
    await expect(saving({})).resolves.toEqual({ error: 'closed' })
    expect(core.saveTax).not.toHaveBeenCalled()
  })

  it('saves, confirms, then step 5, or « Aider le client » and nowhere else', async () => {
    await expect(saving({})).rejects.toThrow(step('origine'))
    expect(core.confirmTax).toHaveBeenCalledWith(COMPANY)
    await expect(saving({ retour: '/clients/mises-a-jour?client=x' })).rejects.toThrow(
      'redirect /clients/mises-a-jour?client=x',
    )
    for (const retour of ['//elsewhere.example/clients/mises-a-jour', '/clients/x']) {
      await expect(saving({ retour })).rejects.toThrow(step('origine'))
    }
  })
})

describe('step 5, the account', () => {
  const account = (over: Record<string, unknown>) => ({
    documentId: 'doc-rib',
    mode: 'read',
    proposed: { iban: 'FR0000000000000000000000000', bic: null, accountHolder: 'Société' },
    iban: null,
    accountHolder: null,
    accepted: { iban: false, accountHolder: false },
    outside: null,
    otherHolder: null,
    ...over,
  })
  const funds = (over: Record<string, unknown>) => ({
    account: account(over),
    can: { edit: true, fill: true },
  })
  const block = (data: Record<string, unknown>) => ({
    id: 'f1',
    status: 'draft',
    blocks: [
      { id: 'b1', kind: 'wealth_and_source_of_funds', status: 'pending', validUntil: null, data },
    ],
  })
  beforeEach(() => {
    core.setAccount.mockResolvedValue({ status: 200, body: {} })
    core.file.mockResolvedValue(fileOf())
    partner.file.mockResolvedValue(
      block({ sourceOfFunds: ['asset_sale'], sourceOfFundsDetail: 'Vente' }),
    )
    partner.saveBlock.mockResolvedValue({ status: 200, body: {} })
  })

  it('keeps the origin of funds and its details in the file’s block, then the account', async () => {
    core.funds.mockResolvedValue(funds({}))
    await expect(
      saveCompanyAccount(null, form({ origin: 'borrowing', explanation: '  Prêt de 2026  ' })),
    ).rejects.toThrow(step('envoi'))
    expect(partner.saveBlock).toHaveBeenCalledWith('f1', 'wealth_and_source_of_funds', {
      sourceOfFunds: ['borrowing'],
      sourceOfFundsDetail: 'Prêt de 2026',
    })
    expect(core.setAccount).toHaveBeenCalled()
  })

  it('writes no block when nothing changed, nor once the file is closed', async () => {
    core.funds.mockResolvedValue(funds({}))
    await expect(
      saveCompanyAccount(null, form({ origin: 'asset_sale', explanation: 'Vente' })),
    ).rejects.toThrow(step('envoi'))
    core.funds.mockResolvedValue({ ...funds({}), can: { edit: false, fill: false } })
    await expect(saveCompanyAccount(null, form({ origin: 'other' }))).rejects.toThrow(step('envoi'))
    expect(partner.saveBlock).not.toHaveBeenCalled()
    expect(core.setAccount).toHaveBeenCalledTimes(2)
  })

  it('says details too long under the field, before core and from core', async () => {
    core.funds.mockResolvedValue(funds({}))
    await expect(saveCompanyAccount(null, form({ explanation: 'x'.repeat(501) }))).resolves.toEqual(
      { fields: { explanation: 'too_long' } },
    )
    expect(partner.saveBlock).not.toHaveBeenCalled()
    partner.saveBlock.mockResolvedValue({
      status: 400,
      body: { fields: { sourceOfFundsDetail: 'invalid' } },
    })
    await expect(saveCompanyAccount(null, form({ explanation: 'x' }))).resolves.toEqual({
      fields: { explanation: 'too_long' },
    })
  })

  it('stops on a refused origin before the account, and refuses the account before the origin', async () => {
    core.funds.mockResolvedValue(funds({}))
    partner.saveBlock.mockResolvedValue({ status: 409, body: {} })
    await expect(saveCompanyAccount(null, form({ origin: 'other' }))).resolves.toEqual({
      error: 'closed',
    })
    partner.saveBlock.mockResolvedValue({ status: 500, body: {} })
    await expect(saveCompanyAccount(null, form({ origin: 'other' }))).resolves.toEqual({
      error: 'origin',
    })
    expect(core.setAccount).not.toHaveBeenCalled()
    partner.saveBlock.mockClear()
    core.funds.mockResolvedValue(funds({ outside: 'US' }))
    await expect(saveCompanyAccount(null, form({ origin: 'other' }))).resolves.toEqual({
      error: 'outside',
    })
    expect(partner.saveBlock).not.toHaveBeenCalled()
  })

  it('accepts what was read, then step 6', async () => {
    core.funds.mockResolvedValue(funds({}))
    await expect(saveCompanyAccount(null, form({}))).rejects.toThrow(step('envoi'))
    expect(core.setAccount).toHaveBeenCalledWith(COMPANY, { accept: 'iban' })
    expect(core.setAccount).toHaveBeenCalledWith(COMPANY, { accept: 'accountHolder' })
  })

  it('refuses a RIB read with no valid IBAN, before core', async () => {
    for (const iban of [null, 'FR7600000000000000000000025']) {
      core.funds.mockResolvedValue(
        funds({ proposed: { iban, bic: null, accountHolder: 'Société' } }),
      )
      await expect(saveCompanyAccount(null, form({}))).resolves.toEqual({ error: 'unusable' })
    }
    expect(core.setAccount).not.toHaveBeenCalled()
  })

  it('refuses another holder and an account outside the area', async () => {
    core.funds.mockResolvedValue(funds({ otherHolder: 'Gaspard Lorient' }))
    await expect(saveCompanyAccount(null, form({}))).resolves.toEqual({ error: 'other_holder' })
    core.funds.mockResolvedValue(funds({ outside: 'US' }))
    await expect(saveCompanyAccount(null, form({}))).resolves.toEqual({ error: 'outside' })
    expect(core.setAccount).not.toHaveBeenCalled()
  })

  it("says core's IBAN check above a RIB read, where no field is shown", async () => {
    core.funds.mockResolvedValue(funds({}))
    core.setAccount.mockResolvedValue({ status: 400, body: { fields: { iban: 'iban_check' } } })
    await expect(saveCompanyAccount(null, form({}))).resolves.toEqual({ error: 'unusable' })
  })

  it("shows core's IBAN check under the typed field", async () => {
    core.funds.mockResolvedValue(funds({ mode: 'unread', proposed: null }))
    core.setAccount.mockResolvedValue({ status: 400, body: { fields: { iban: 'iban_check' } } })
    await expect(
      saveCompanyAccount(null, form({ iban: 'FR12', accountHolder: 'Société' })),
    ).resolves.toEqual({ fields: { iban: 'iban_check' } })
  })
})

describe('a piece dropped', () => {
  const dropping = (over: Record<string, unknown> = {}) =>
    dropCompanyPiece({
      clientId: CLIENT,
      companyId: COMPANY,
      itemId: ITEM,
      step: 'funds',
      uploaded: { key: 'k', mimeType: 'application/pdf', title: 'RIB.pdf' },
      ...over,
    })

  it('files it on its item, its kind from the file, then reads the RIB', async () => {
    core.file.mockResolvedValue(fileOf())
    partner.addDocument.mockResolvedValue({ status: 201, body: { id: 'doc-1' } })
    core.readRib.mockResolvedValue({ status: 200, body: {} })
    await expect(dropping()).resolves.toEqual({ ok: true })
    expect(partner.addDocument).toHaveBeenCalledWith(
      expect.objectContaining({ requirementId: ITEM, category: 'bank_statement_header' }),
    )
    expect(core.readRib).toHaveBeenCalledWith(COMPANY, 'doc-1')
  })

  it('refuses an item outside the file, a closed file and a step with no piece', async () => {
    core.file.mockResolvedValue(fileOf({ sections: [] }))
    await expect(dropping()).resolves.toEqual({ ok: false, error: 'closed' })
    core.file.mockResolvedValue(fileOf({ canFill: false }))
    await expect(dropping()).resolves.toEqual({ ok: false, error: 'closed' })
    await expect(dropping({ step: 'tax' })).resolves.toEqual({ ok: false, error: 'failed' })
    expect(partner.addDocument).not.toHaveBeenCalled()
  })
})

describe('step 6, the sending', () => {
  it('says why core refused it', async () => {
    for (const current of [
      'no_representative',
      'not_this_person',
      'representative_not_invitable',
    ]) {
      core.send.mockResolvedValue({ status: 409, body: { error: 'wrong_status', current } })
      await expect(sendCompanyFile(null, form({}))).resolves.toEqual({ error: current })
    }
    core.send.mockResolvedValue({
      status: 409,
      body: { error: 'wrong_status', current: 'approved' },
    })
    await expect(sendCompanyFile(null, form({}))).resolves.toEqual({ error: 'closed' })
  })

  it('sends, then « Envoyé »', async () => {
    core.send.mockResolvedValue({ status: 200, body: {} })
    await expect(sendCompanyFile(null, form({ message: 'Bonjour' }))).rejects.toThrow(
      `redirect /clients/${CLIENT}/societe/${COMPANY}/envoye`,
    )
    expect(core.send).toHaveBeenCalledWith(COMPANY, { message: 'Bonjour', locale: 'fr' })
  })
})

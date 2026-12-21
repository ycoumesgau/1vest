import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: each write is recorded, and answers what the test set.
const writes: { path: string; body: unknown; method?: string }[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  write: async (path: string, body: unknown, method?: string) => {
    writes.push({ path, body, method })
    return answer
  },
}))

const {
  askBankCode,
  changeBankAccount,
  confirmEnteredAccount,
  confirmUnchanged,
  readBankDocument,
} = await import('./actions')

beforeEach(() => {
  writes.length = 0
  answer = { status: 200, body: {} }
})

const change = {
  iban: 'fr00 0000 0000 0000 0000 0000 000',
  bic: ' demo frpp xxx ',
  accountHolder: '  Camille VASSEUR ',
  documentId: 'doc-1',
  code: '471903',
}

describe('INV-101 the change of bank account, as sent to core', () => {
  it('reads the RIB just filed, a field it is not sure of left empty', async () => {
    answer = { status: 200, body: { iban: 'FR0000000000000000000000000', bic: ' ', read: 1 } }
    expect(await readBankDocument('f-1', 'doc-1')).toEqual({
      ok: true,
      reading: { iban: 'FR0000000000000000000000000', bic: null, accountHolder: null, read: 1 },
    })
    expect(writes).toEqual([
      { path: 'files/f-1/bank-reading', body: { documentId: 'doc-1' }, method: undefined },
    ])
    answer = { status: 400, body: { fields: { documentId: 'unknown_document' } } }
    expect(await readBankDocument('f-1', 'doc-1')).toEqual({ ok: false })
  })

  it('never builds a path of core from an id that is not one segment', async () => {
    expect(await readBankDocument('../f', 'doc-1')).toEqual({ ok: false })
    expect(await readBankDocument('f-1', 'doc/../x')).toEqual({ ok: false })
    expect(await askBankCode('f-1?x')).toEqual({ ok: false })
    expect(await changeBankAccount('f%2F1', change)).toEqual({ ok: false })
    expect(await changeBankAccount('f-1', { ...change, documentId: 'a/b' })).toEqual({ ok: false })
    expect(await confirmUnchanged('f 1')).toEqual({ ok: false })
    expect(writes).toEqual([])
  })

  it('asks the code, and takes only a created code with the address it went to', async () => {
    answer = { status: 201, body: { to: 'c•••••@exemple.fr', expiresAt: '2026-11-30T19:00:00Z' } }
    expect(await askBankCode('f-1')).toEqual({ ok: true, to: 'c•••••@exemple.fr' })
    expect(writes[0]).toEqual({ path: 'files/f-1/bank-account-code', body: {}, method: undefined })
    answer = { status: 200, body: { to: 'c•••••@exemple.fr' } }
    expect(await askBankCode('f-1')).toEqual({ ok: false })
    answer = { status: 201, body: {} }
    expect(await askBankCode('f-1')).toEqual({ ok: false })
  })

  it('sends the account as core reads it: no spaces, capitals, the holder trimmed', async () => {
    answer = {
      status: 200,
      body: { suspended: [{ subscriptionId: 'sub-1', reference: 'SOUS-1', fundName: 'VCE 3' }] },
    }
    expect(await changeBankAccount('f-1', change)).toEqual({
      ok: true,
      suspended: [{ subscriptionId: 'sub-1', reference: 'SOUS-1', fundName: 'VCE 3' }],
    })
    expect(writes).toEqual([
      {
        path: 'files/f-1/bank-account',
        body: {
          iban: 'FR0000000000000000000000000',
          bic: 'DEMOFRPPXXX',
          accountHolder: 'Camille VASSEUR',
          documentId: 'doc-1',
          code: '471903',
        },
        method: 'PUT',
      },
    ])
  })

  it('holds a code that is not six digits, without calling core', async () => {
    for (const code of ['47190', '4719031', '47190a', ' 471903']) {
      expect(await changeBankAccount('f-1', { ...change, code })).toEqual({
        ok: false,
        code: 'invalid',
      })
    }
    expect(writes).toEqual([])
  })

  it('says why core refused the code, and nothing more for any other refusal', async () => {
    for (const code of ['invalid', 'attempts', 'expired']) {
      answer = { status: 400, body: { error: 'validation', fields: { code } } }
      expect(await changeBankAccount('f-1', change)).toEqual({ ok: false, code })
    }
    answer = { status: 409, body: { error: 'wrong_status' } }
    expect(await changeBankAccount('f-1', change)).toEqual({ ok: false, code: undefined })
  })

  it('« Tout est exact »: confirmed only when core says so', async () => {
    expect(await confirmUnchanged('f-1')).toEqual({ ok: true })
    expect(writes[0]).toEqual({
      path: 'files/f-1/actions/confirm_unchanged',
      body: {},
      method: undefined,
    })
    answer = { status: 409, body: { error: 'wrong_status' } }
    expect(await confirmUnchanged('f-1')).toEqual({ ok: false })
  })
})

describe('#345 an account the back office entered, confirmed with her code', () => {
  it('confirms that block with the code, as core reads it', async () => {
    expect(await confirmEnteredAccount('b-1', '471903')).toEqual({ ok: true })
    expect(writes).toEqual([
      { path: 'blocks/b-1/confirm', body: { code: '471903' }, method: undefined },
    ])
  })

  it('never builds a path of core from an id that is not one segment', async () => {
    for (const id of ['../b', 'b/1', 'b?x', 'b 1']) {
      expect(await confirmEnteredAccount(id, '471903')).toEqual({ ok: false })
    }
    expect(writes).toEqual([])
  })

  it('holds a code that is not six digits, without calling core', async () => {
    for (const code of ['47190', '4719031', '47190a', ' 471903']) {
      expect(await confirmEnteredAccount('b-1', code)).toEqual({ ok: false, code: 'invalid' })
    }
    expect(writes).toEqual([])
  })

  it('says why core refused the code, and nothing more for any other refusal', async () => {
    for (const code of ['invalid', 'attempts', 'expired']) {
      answer = { status: 400, body: { error: 'validation', fields: { code } } }
      expect(await confirmEnteredAccount('b-1', '471903')).toEqual({ ok: false, code })
    }
    answer = { status: 403, body: { error: 'forbidden' } }
    expect(await confirmEnteredAccount('b-1', '471903')).toEqual({ ok: false, code: undefined })
  })

  it('an account refused on its own blocking points is refused for good (D1 v235)', async () => {
    answer = { status: 400, body: { error: 'validation', fields: { iban: 'invalid' } } }
    expect(await confirmEnteredAccount('b-1', '471903')).toEqual({ ok: false, refused: true })
  })
})

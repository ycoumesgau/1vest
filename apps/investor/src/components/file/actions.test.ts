import { beforeEach, describe, expect, it, vi } from 'vitest'

// `core` stood in for: what is written or read is recorded, and answers what the test set.
const writes: { path: string; body: unknown; method?: string }[] = []
const reads: string[] = []
let answer: { status: number; body: Record<string, unknown> } = { status: 200, body: {} }
let found: unknown = null
let signedIn = true
vi.mock('@/lib/core', () => ({
  ID: /^[A-Za-z0-9_-]+$/,
  holderId: async () => (signedIn ? 'h-1' : null),
  write: async (path: string, body: unknown, method?: string) => {
    writes.push({ path, body, method })
    return answer
  },
  api: {
    addresses: async (q: string) => {
      reads.push(q)
      if (found instanceof Error) throw found
      return found
    },
  },
}))

const {
  confirmBlocks,
  confirmFile,
  filePiece,
  preparePiece,
  requestFileCode,
  saveBlock,
  searchAddress,
} = await import('./actions')

beforeEach(() => {
  writes.length = 0
  reads.length = 0
  signedIn = true
  found = null
  answer = { status: 200, body: {} }
})

const place = { holderId: 'h-1', fileId: 'f-1', category: 'proof_of_address' }

describe('searchAddress (INV-42 rule 1, from core)', () => {
  const quimper = {
    label: '12 Allée des Tilleuls 29000 Quimper',
    line: '12 Allée des Tilleuls',
    postcode: '29000',
    city: 'Quimper',
    cityCode: '29232',
  }

  it('asks core with what she typed, and cuts its answer into the fields', async () => {
    found = { addresses: [quimper] }
    expect(await searchAddress('  12 allée des ')).toEqual([
      {
        label: '12 Allée des Tilleuls 29000 Quimper',
        line1: '12 Allée des Tilleuls',
        postalCode: '29000',
        city: 'Quimper',
      },
    ])
    expect(reads).toEqual(['12 allée des'])
  })

  it('asks nothing signed out or under three letters', async () => {
    found = { addresses: [quimper] }
    expect(await searchAddress('12 ')).toEqual([])
    signedIn = false
    expect(await searchAddress('12 allée')).toEqual([])
    expect(reads.length).toBe(0)
  })

  it('keeps five at most, drops what is not an address, and none on a refusal or a failure', async () => {
    found = {
      addresses: [
        ...[...Array(7)].map((_, n) => ({ ...quimper, label: `${n} ${quimper.label}` })),
        { label: 3 },
      ],
    }
    expect((await searchAddress('12 allée')).length).toBe(5)
    // The same label twice is one option.
    found = { addresses: [quimper, { ...quimper }, { ...quimper, label: 'Autre' }] }
    expect((await searchAddress('12 allée')).map((a) => a.label)).toEqual([quimper.label, 'Autre'])
    found = { addresses: [{ ...quimper, postcode: 29000 }] }
    expect(await searchAddress('12 allée')).toEqual([])
    found = null
    expect(await searchAddress('12 allée')).toEqual([])
    found = new Error('core answered 503')
    expect(await searchAddress('12 allée')).toEqual([])
  })
})

describe('the pieces of the file', () => {
  it('prepares and files only a piece the file asks, at a place that is one', async () => {
    answer = { status: 201, body: { key: 'k', url: 'u', id: 'd-1', title: 'rib.pdf' } }
    expect(await preparePiece(place, { mimeType: 'application/pdf', sizeBytes: 10 })).toEqual({
      ok: true,
      key: 'k',
      url: 'u',
    })
    expect(
      await filePiece(place, { key: 'k', mimeType: 'application/pdf', name: '  rib.pdf ' }),
    ).toEqual({ ok: true, id: 'd-1', title: 'rib.pdf' })
    expect((writes[1]?.body as { title?: string } | undefined)?.title).toBe('rib.pdf')
    writes.length = 0
    const other = { ...place, category: 'subscription_form' }
    expect(await preparePiece(other, { mimeType: 'application/pdf', sizeBytes: 10 })).toEqual({
      ok: false,
    })
    expect(await filePiece(other, { key: 'k', mimeType: 'application/pdf', name: 'x' })).toEqual({
      ok: false,
    })
    expect(
      await filePiece({ ...place, holderId: '../h' }, { key: 'k', mimeType: 'x', name: 'x' }),
    ).toEqual({ ok: false })
    // A forged argument is refused, not thrown.
    expect(
      await filePiece(place, { key: 'k', mimeType: 'application/pdf', name: 3 } as never),
    ).toEqual({ ok: true, id: 'd-1', title: 'rib.pdf' })
    expect(writes.length).toBe(1)
    expect((writes[0]?.body as { title?: string } | undefined)?.title).toBe('proof_of_address')
  })
})

describe('confirmBlocks (INV-48 « Confirmer »)', () => {
  it('confirms each block, a block confirmed meanwhile is not a failure, another 409 is', async () => {
    answer = { status: 409, body: { error: 'wrong_status' } }
    expect(await confirmBlocks(['b-1', 'b-2'])).toEqual({ ok: true })
    expect(writes.map((w) => w.path)).toEqual(['blocks/b-1/confirm', 'blocks/b-2/confirm'])
    // Refused, with `core`'s status, for its class's text (#897).
    answer = { status: 409, body: { error: 'holder_confirmation' } }
    expect(await confirmBlocks(['b-1'])).toEqual({ ok: false, status: 409 })
  })

  it('refuses what a card does not hold: nothing, too many, or not an id', async () => {
    expect(await confirmBlocks([])).toEqual({ ok: false })
    expect(await confirmBlocks([...Array(13)].map((_, i) => `b-${i}`))).toEqual({ ok: false })
    expect(await confirmBlocks(['../x'])).toEqual({ ok: false })
    expect(await confirmBlocks('b-1' as never)).toEqual({ ok: false })
    expect(writes.length).toBe(0)
  })
})

describe('confirmFile (INV-48 « Confirmer mon dossier »)', () => {
  it('sends six digits only, and says why core refused', async () => {
    expect(await confirmFile('f-1', '12345')).toEqual({ ok: false, code: 'invalid' })
    expect(await confirmFile('f-1', 123456 as never)).toEqual({ ok: false, code: 'invalid' })
    expect(writes.length).toBe(0)
    answer = { status: 400, body: { fields: { code: 'expired' } } }
    expect(await confirmFile('f-1', '123456')).toEqual({ ok: false, code: 'expired', status: 400 })
    expect(writes[0]).toEqual({
      path: 'files/f-1/actions/confirm',
      body: { method: 'email_code', code: '123456' },
      method: undefined,
    })
  })
})

describe('saveBlock (a block of her file, by PUT)', () => {
  it('puts the whole block of a kind of the file, and reads the time core kept it', async () => {
    answer = { status: 200, body: { createdAt: '2026-11-30T10:02:00Z' } }
    expect(await saveBlock('f-1', 'bank_details', { bic: 'X' })).toEqual({
      ok: true,
      at: '2026-11-30T10:02:00Z',
    })
    expect(writes).toEqual([
      { path: 'files/f-1/blocks/bank_details', body: { data: { bic: 'X' } }, method: 'PUT' },
    ])
    answer = { status: 400, body: { fields: { iban: 'invalid' } } }
    expect(await saveBlock('f-1', 'bank_details', {})).toEqual({
      ok: false,
      status: 400,
      fields: { iban: 'invalid' },
    })
  })

  it('writes nothing for a kind that is not the file’s, or a file id that is not one', async () => {
    expect(await saveBlock('f-1', 'mandate', {})).toEqual({ ok: false, status: 400 })
    expect(await saveBlock('f-1', '../blocks', {})).toEqual({ ok: false, status: 400 })
    expect(await saveBlock('../f', 'identity', {})).toEqual({ ok: false, status: 400 })
    expect(await saveBlock('f-1', 'identity', {}, { readingOf: '../d' })).toEqual({
      ok: false,
      status: 400,
    })
    expect(writes.length).toBe(0)
  })

  it('#335: names the piece whose reading she accepts, and only when told', async () => {
    answer = { status: 200, body: { createdAt: '2026-12-01T10:02:00Z' } }
    await saveBlock('f-1', 'contact', { phone: 'X' }, { readingOf: 'd-1' })
    await saveBlock('f-1', 'contact', { phone: 'X' }, {})
    expect(writes.map((w) => w.body)).toEqual([
      { data: { phone: 'X' }, readingOf: 'd-1' },
      { data: { phone: 'X' } },
    ])
  })
})

describe('requestFileCode (INV-48, the code by e-mail)', () => {
  it('says where it went on a 201 only, and asks nothing for a file id that is not one', async () => {
    answer = { status: 201, body: { to: 'e•••••@exemple.fr' } }
    expect(await requestFileCode('f-1')).toEqual({ ok: true, to: 'e•••••@exemple.fr' })
    expect(writes[0]?.path).toBe('files/f-1/confirmation-code')
    answer = { status: 200, body: { to: 'e•••••@exemple.fr' } }
    expect(await requestFileCode('f-1')).toEqual({ ok: false, status: 200 })
    answer = { status: 429, body: {} }
    expect(await requestFileCode('f-1')).toEqual({ ok: false, status: 429 })
    writes.length = 0
    expect(await requestFileCode('f/1')).toEqual({ ok: false })
    expect(writes.length).toBe(0)
  })
})

describe('preparePiece, the day’s cap (#227)', () => {
  it('says the cap is reached on 429 daily_cap, and nothing more on another refusal', async () => {
    answer = { status: 429, body: { error: 'daily_cap' } }
    const capped = await preparePiece(place as never, {
      mimeType: 'application/pdf',
      sizeBytes: 10,
    })
    answer = { status: 429, body: { error: 'rate' } }
    const other = await preparePiece(place as never, { mimeType: 'application/pdf', sizeBytes: 10 })
    expect([capped, other]).toEqual([{ ok: false, error: 'daily_cap' }, { ok: false }])
  })
})

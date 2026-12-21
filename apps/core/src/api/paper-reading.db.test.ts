import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import { parisDay } from '../domain/documents/received'
import { prepareUpload, registerUpload } from '../domain/documents/service'
import { memoryStorage } from '../domain/documents/storage'
import { holderNames } from '../domain/reads'
import { NO_INSTRUCTION } from '../domain/remuneration/attributions'
import { shareClassId } from '../domain/seed/funds'
import { PAPER_FORM } from '../domain/subscriptions/paper'
import type { FormRead } from '../domain/subscriptions/paper-checks'
import { act, createDraft, fill } from '../domain/subscriptions/service'
import { CLIENT_HOLDER, PEOPLE, value } from '../domain/test-kit'
import { writer } from '../domain/write'
import { type ReadingEngine, usePaperEngine, useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * `POST /v1/partner/subscriptions/{id}/paper-reading` and the filing behind it (#243, D2
 * PAR-33): the reading the dialog shows, 503 while no engine reads; with one, a form that
 * differs is not filed.
 */
const storage = memoryStorage()
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const TODAY = parisDay(new Date())
let kit: RouteKit
let adviser: string
let client: string

const as = async (userId: string, audience: 'partner' | 'investor') =>
  writer(await loadRights(kit.db, { sessionId: 'test', userId, audience }))

/** An order « À signer » with a scan of its form uploaded by the adviser. */
async function toSignWithScan() {
  const w = await as(PEOPLE.adviser, 'partner')
  const c = await as(PEOPLE.client, 'investor')
  const draft = value(
    await createDraft(kit.db, w, {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, w, draft.id, 'send_to_client'))
  value(await fill(kit.db, c, draft.id, { answers: { paymentMethod: 'transfer' } }))
  value(await act(kit.db, c, draft.id, 'complete'))
  const onBehalf = { ...w, onBehalfOfHolderId: CLIENT_HOLDER }
  const upload = async (category: string) => {
    const prepared = value(
      await prepareUpload(kit.db, onBehalf, storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: category === PAPER_FORM ? draft.id : null,
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    await storage.write(prepared.key, PDF)
    return value(
      await registerUpload(kit.db, onBehalf, storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: category === PAPER_FORM ? draft.id : null,
        key: prepared.key,
        category,
        title: 'Pièce de démonstration',
        mimeType: 'application/pdf',
      }),
    ).id
  }
  value(
    await act(kit.db, w, draft.id, 'attest', {
      reportDocumentId: await upload('suitability_report'),
    }),
  )
  return { id: draft.id, form: await upload(PAPER_FORM) }
}

const reading = (token: string, audience: string, id: string, body: Record<string, unknown>) =>
  kit.call('POST', '[audience]/subscriptions/[id]/paper-reading', { audience, id }, { token, body })

const file = (id: string, documentId: string) =>
  kit.call(
    'POST',
    '[audience]/subscriptions/[id]/actions/[action]',
    { audience: 'partner', id, action: 'file_paper_form' },
    { token: adviser, body: { documentId, receivedAt: TODAY } },
  )

beforeAll(async () => {
  kit = await openRoutes()
  useStorage(storage)
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  client = await kit.signIn('client1', 'investor')
}, 240_000)
afterAll(async () => {
  usePaperEngine(undefined)
  useStorage(undefined)
  await kit?.close()
})

describe('the reading of a paper form, through the routes', () => {
  it('answers 503 while no engine reads, and files nothing unread', async () => {
    usePaperEngine(null)
    const { id, form } = await toSignWithScan()
    expect((await reading(adviser, 'partner', id, { documentId: form })).status).toBe(503)
    expect((await file(id, form)).status).toBe(503)
    // Rights first: the client may not file, engine or none.
    const byClient = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/actions/[action]',
      { audience: 'investor', id, action: 'file_paper_form' },
      { token: client, body: { documentId: form, receivedAt: TODAY } },
    )
    expect(byClient.status).toBe(403)
  })

  it('shows what was read, and does not file a form that differs', async () => {
    const name = (await holderNames(kit.db, [CLIENT_HOLDER])).get(CLIENT_HOLDER) as string
    let read: FormRead = {
      subscriber: name,
      fund: '1vest Capital Europe 3',
      shareClass: 'A',
      amount: 2_000_000,
      entryFeeBp: 0,
      signed: true,
      signedOn: TODAY,
      receivedOn: TODAY,
    }
    const engine: ReadingEngine = {
      identity: async () => ({
        type: null,
        number: null,
        issuedOn: null,
        expiresOn: null,
        issuingCountry: null,
        civility: null,
        lastName: null,
        firstNames: null,
        birthDate: null,
        birthPlace: null,
        birthCountry: null,
        nationality: null,
      }),
      residence: async () => ({ type: null, country: null, name: null, date: null }),
      registry: async () => ({
        date: null,
        legalName: null,
        registrationNumber: null,
        president: null,
      }),
      address: async () => ({
        type: null,
        date: null,
        line1: null,
        line2: null,
        postalCode: null,
        city: null,
        country: null,
      }),

      form: async () => read,
      mandate: async () => ({ holder: null, iban: null, signed: null }),
      evidence: async () => ({ kind: null, sourceOfFunds: [], sourceOfFundsDetail: null }),
      received: async () => ({ sentOn: null, address: null }),
      invoice: async () => ({ number: null, amount: null }),
      agreement: async () => {
        throw new Error('not read here')
      },
      instruction: async () => NO_INSTRUCTION,
      teamRequest: () => Promise.reject(new Error('unused')),
      kid: async () => {
        throw new Error('no KID here')
      },
      accounts: async () => {
        throw new Error('no accounts here')
      },
      ownership: async () => {
        throw new Error('no chart here')
      },
      rib: async () => ({ iban: null, bic: null, accountHolder: null }),
      piece: async () => {
        throw new Error('not here')
      },
    }
    usePaperEngine(engine)
    const { id, form } = await toSignWithScan()
    // Only the adviser who may file it reads it.
    expect((await reading(client, 'investor', id, { documentId: form })).status).toBe(403)
    expect((await reading(adviser, 'partner', id, {})).body).toMatchObject({
      fields: { documentId: 'required' },
    })
    const shown = await reading(adviser, 'partner', id, { documentId: form })
    expect(shown.status).toBe(200)
    expect(shown.body).toMatchObject({
      conform: true,
      receivedOn: TODAY,
      formChecks: {
        subscriber: 'conform',
        fundAndClass: 'conform',
        amountAndFees: 'conform',
        signature: 'conform',
      },
      mandate: null,
    })
    read = { ...read, amount: 1_000_000, receivedOn: '2020-01-02' }
    const differs = await reading(adviser, 'partner', id, { documentId: form })
    expect(differs.body).toMatchObject({
      conform: false,
      receivedOn: null,
      fields: { amountAndFees: 'differs' },
    })
    expect(await file(id, form)).toMatchObject({
      status: 400,
      body: { fields: { documentId: 'differs', amountAndFees: 'differs' } },
    })
    read = { ...read, amount: 2_000_000 }
    expect((await file(id, form)).status).toBe(200)
    // Filed: nothing more to read.
    expect((await reading(adviser, 'partner', id, { documentId: form })).body).toMatchObject({
      gate: 'paper_waiting',
    })
  })

  it('gives the evidence its origin with the filling it rests on (#239)', async () => {
    const w = await as(PEOPLE.adviser, 'partner')
    const draft = value(
      await createDraft(kit.db, w, {
        holderId: CLIENT_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_000_000,
      }),
    )
    value(await act(kit.db, w, draft.id, 'send_to_client'))
    const onBehalf = { ...w, onBehalfOfHolderId: CLIENT_HOLDER }
    const prepared = value(
      await prepareUpload(kit.db, onBehalf, storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: draft.id,
        mimeType: 'application/pdf',
        sizeBytes: PDF.length,
      }),
    )
    await storage.write(prepared.key, PDF)
    const documentId = value(
      await registerUpload(kit.db, onBehalf, storage, {
        holderId: CLIENT_HOLDER,
        subscriptionId: draft.id,
        key: prepared.key,
        category: 'source_of_funds',
        title: 'Justificatif d’origine des fonds',
        mimeType: 'application/pdf',
      }),
    ).id
    const save = (source: string) =>
      kit.call(
        'PATCH',
        '[audience]/subscriptions/[id]',
        { audience: 'partner', id: draft.id },
        {
          token: adviser,
          body: {
            answers: { sourceOfFunds: ['property_sale'] },
            evidence: { documentId, source, receivedAt: TODAY },
          },
        },
      )
    expect(await save('phone')).toMatchObject({
      status: 400,
      body: { fields: { 'evidence.source': 'invalid' } },
    })
    expect((await save('post')).status).toBe(200)
  })
})

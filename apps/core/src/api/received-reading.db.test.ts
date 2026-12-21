import { and, count, desc, eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { DOCUMENT_READ } from '../domain/demo/caps'
import { setLimit } from '../domain/demo/limit-testing'
import { parisDay } from '../domain/documents/received'
import { prepareUpload, registerUpload } from '../domain/documents/service'
import { memoryStorage } from '../domain/documents/storage'
import { saveBlock } from '../domain/files/blocks'
import { BANDS } from '../domain/files/fields'
import { BANDS_PARAMETER } from '../domain/files/parameters'
import { NO_INSTRUCTION } from '../domain/remuneration/attributions'
import { shareClassId } from '../domain/seed/funds'
import {
  RECEIVED_CATEGORY,
  RECEIVED_PROPOSED,
  type ReceivedRead,
} from '../domain/subscriptions/received-reading'
import { act, createDraft } from '../domain/subscriptions/service'
import { CLIENT_HOLDER, PEOPLE, refusal, value } from '../domain/test-kit'
import { writer } from '../domain/write'
import { type ReadingEngine, usePaperEngine, useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * `POST /v1/backoffice/subscriptions/{id}/received-reading` (D3 BO-21-saisir-envoye): the e-mail
 * or letter the middle office filed for the order's holder, read to pre-fill « Nouvelle adresse »
 * and « Reçu le »; 503 while no engine reads, for the back office alone.
 */
const storage = memoryStorage()
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const TODAY = parisDay(new Date())
let kit: RouteKit
let middle: string
let adviser: string
let compliance: string
let read: ReceivedRead = { sentOn: null, address: null }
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

  form: async () => {
    throw new Error('not here')
  },
  mandate: async () => {
    throw new Error('not here')
  },
  evidence: async () => {
    throw new Error('not here')
  },
  received: async () => read,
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
  rib: async () => {
    throw new Error('not here')
  },
  piece: async () => {
    throw new Error('not here')
  },
}

const as = async (userId: string, audience: 'partner' | 'backoffice') =>
  writer(await loadRights(kit.db, { sessionId: 'test', userId, audience }))

/** An order sent to the client, and a message filed by the middle office for her holder. */
async function sentWithMessage(category = RECEIVED_CATEGORY) {
  const w = await as(PEOPLE.adviser, 'partner')
  const draft = value(
    await createDraft(kit.db, w, {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, w, draft.id, 'send_to_client'))
  const staff = { ...(await as(PEOPLE.middle, 'backoffice')), onBehalfOfHolderId: CLIENT_HOLDER }
  const prepared = value(
    await prepareUpload(kit.db, staff, storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId: draft.id,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await storage.write(prepared.key, PDF)
  const doc = value(
    await registerUpload(kit.db, { ...staff, source: 'email' }, storage, {
      source: 'email',
      holderId: CLIENT_HOLDER,
      subscriptionId: draft.id,
      key: prepared.key,
      category,
      title: 'E-mail de la cliente',
      mimeType: 'application/pdf',
      receivedAt: TODAY,
    }),
  )
  return { id: draft.id, documentId: doc.id }
}

const reading = (token: string, audience: string, id: string, body: Record<string, unknown>) =>
  kit.call(
    'POST',
    '[audience]/subscriptions/[id]/received-reading',
    { audience, id },
    { token, body },
  )

beforeAll(async () => {
  kit = await openRoutes()
  useStorage(storage)
  middle = await kit.signIn('bo-middle', 'backoffice')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  compliance = await kit.signIn('bo-compliance', 'backoffice')
}, 240_000)
afterAll(async () => {
  usePaperEngine(undefined)
  useStorage(undefined)
  await kit?.close()
})

it('answers 503 while no engine reads', async () => {
  usePaperEngine(null)
  const { id, documentId } = await sentWithMessage()
  const answered = await reading(middle, 'backoffice', id, { documentId })
  expect([answered.status, answered.body]).toEqual([503, { error: 'reading_unavailable' }])
})

it('reads the day and the new address, in the file’s shapes, for the middle office alone', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage()
  read = {
    sentOn: '2026-11-28',
    address: {
      line1: '  12   rue des Lilas ',
      line2: null,
      postalCode: '69003',
      city: 'Lyon',
      country: 'fr',
    },
  }
  // Not the adviser's: the route is the back office's.
  expect((await reading(adviser, 'partner', id, { documentId })).status).toBe(404)
  expect((await reading(middle, 'backoffice', id, {})).body).toMatchObject({
    fields: { documentId: 'required' },
  })
  const answered = await reading(middle, 'backoffice', id, { documentId })
  expect(answered.status).toBe(200)
  expect(answered.body).toEqual({
    documentId,
    // « Reçu le »: the day staff gave when filing it; « Envoyé le »: the day read.
    receivedAt: TODAY,
    sentOn: '2026-11-28',
    address: {
      line1: '12 rue des Lilas',
      line2: null,
      postalCode: '69003',
      city: 'Lyon',
      country: 'FR',
    },
    phone: null,
    situation: null,
    proof: null,
    residences: null,
    identity: null,
    rib: null,
    // Nothing read that helps check: no hour, no sentence, no notice, no page counted.
    sentAt: null,
    quotes: { situation: null, origin: null },
    taxNotice: null,
    contents: { pageCount: null, parts: [] },
    read: 5,
  })
  // Staff's line: the document and the day, never the address, not even hashed.
  const [line] = await kit.db
    .select({ after: t.timelineEvent.after, client: t.timelineEvent.visibleToClient })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, RECEIVED_PROPOSED)))
  expect(line?.client).toBe('no')
  expect(line?.after).toEqual({
    documentId,
    sentOn: '2026-11-28',
    addressRead: true,
    phoneRead: false,
    situationRead: false,
    proofRead: false,
    residencesRead: false,
    identityRead: false,
    ribRead: false,
  })
  // A day to come, an impossible one, an unknown country, a country alone: not proposed.
  for (const [sentOn, country] of [
    ['2999-01-01', 'ZZ'],
    ['2026-02-31', 'FR'],
  ] as const) {
    read = {
      sentOn,
      address: { line1: null, line2: null, postalCode: '69003', city: null, country },
    }
    expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
      sentOn: null,
      address: null,
      read: 0,
    })
  }
})

it('reads the mobile and the situation, each in the list its block accepts now (D3 v128)', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage()
  // BO-94 changed the income bands: a band of the defaults no longer exists.
  const [saved] = await kit.db
    .select({ value: t.parameter.value })
    .from(t.parameter)
    .where(eq(t.parameter.key, BANDS_PARAMETER))
  const bands = { ...BANDS, income: ['under_40k', '40k_to_100k', 'over_100k'] }
  await kit.db
    .insert(t.parameter)
    .values({ key: BANDS_PARAMETER, value: bands, updatedAt: new Date() })
    .onConflictDoUpdate({ target: t.parameter.key, set: { value: bands } })
  try {
    read = {
      sentOn: null,
      address: null,
      phone: '06 12 34 56 78',
      situation: {
        professionalStatus: 'executive',
        profession: '  Directrice   financière ',
        sector: 'naf_k',
        company: ' Brasserie   Vasseur ',
        incomeBand: '40k_to_100k',
        netWealthBand: 'a lot',
        financialAssetsBand: '150k_to_300k',
        debtServiceBand: null,
        sourceOfFunds: ['savings', 'lottery', 'savings'],
        sourceOfFundsDetail: null,
      },
    }
    const answered = await reading(middle, 'backoffice', id, { documentId })
    expect(answered.body).toMatchObject({
      phone: '+33612345678',
      situation: {
        professionalStatus: 'executive',
        profession: 'Directrice financière',
        sector: 'naf_k',
        company: 'Brasserie Vasseur',
        incomeBand: '40k_to_100k',
        // Not a band of the list: nothing proposed.
        netWealthBand: null,
        financialAssetsBand: '150k_to_300k',
        debtServiceBand: null,
        sourceOfFunds: ['savings'],
        sourceOfFundsDetail: null,
      },
      // The mobile, then seven fields of the situation.
      read: 8,
    })
    // The line says what was read, never a band nor an origin.
    const lines = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, RECEIVED_PROPOSED)))
    const after = lines.at(-1)?.after as Record<string, unknown>
    expect([after.phoneRead, after.situationRead]).toEqual([true, true])
    expect(JSON.stringify(lines).includes('40k_to_100k')).toBe(false)
    // A default band the list no longer holds, a number that is no phone, nothing else: none.
    read = {
      sentOn: null,
      address: null,
      phone: '12 34',
      situation: {
        professionalStatus: 'astronaut',
        profession: '  ',
        sector: 'naf_zz',
        company: null,
        incomeBand: '50k_to_100k',
        netWealthBand: null,
        financialAssetsBand: null,
        debtServiceBand: null,
        sourceOfFunds: [],
        sourceOfFundsDetail: null,
      },
    }
    expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
      phone: null,
      situation: null,
      read: 0,
    })
  } finally {
    if (saved) {
      await kit.db
        .update(t.parameter)
        .set({ value: saved.value })
        .where(eq(t.parameter.key, BANDS_PARAMETER))
    } else {
      await kit.db.delete(t.parameter).where(eq(t.parameter.key, BANDS_PARAMETER))
    }
  }
})

it('proposes the proof of address the letter carries, in her name and at the new address (D3 v130)', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage()
  const address = {
    line1: '12 rue des Lilas',
    line2: null,
    postalCode: '69003',
    city: 'Lyon',
    country: 'FR',
  }
  const bill = {
    type: 'energy_bill',
    date: '2026-11-05',
    name: 'Mme VASSEUR Camille',
    line1: '12, Rue des lilas',
    postalCode: '69003',
    city: 'LYON',
  }
  read = { sentOn: null, address, proof: bill }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    proof: { type: 'energy_bill', date: '2026-11-05', nameMatches: true, addressMatches: true },
    // Street, postal code, town and country, then the kind and the date of the proof.
    read: 6,
  })
  // Another name, another street: said, not hidden. An unknown kind and a date to come: none.
  read = {
    sentOn: null,
    address,
    proof: {
      ...bill,
      name: 'Paul Martin',
      line1: '3 avenue Foch',
      type: 'gas_meter',
      date: '2999-01-01',
    },
  }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    proof: null,
  })
  read = {
    sentOn: null,
    address,
    proof: { ...bill, name: '  Paul   Martin ', line1: '3 avenue Foch', city: null },
  }
  // D3 v138: the name and the address read, as written (spaces made one), cited beside.
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    proof: {
      nameMatches: false,
      addressMatches: false,
      name: 'Paul Martin',
      line1: '3 avenue Foch',
      postalCode: '69003',
      city: null,
    },
  })
  // No new address read: the address of the proof is not checked.
  read = { sentOn: null, address: null, proof: bill }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    proof: { nameMatches: true, addressMatches: null },
  })
  // What the middle office entered is what the proof is checked against, before what was read.
  const typed = { line1: '12 rue des Lilas', postalCode: '69003' }
  expect(
    (await reading(middle, 'backoffice', id, { documentId, address: typed })).body,
  ).toMatchObject({ proof: { addressMatches: true } })
  read = { sentOn: null, address, proof: bill }
  expect(
    (
      await reading(middle, 'backoffice', id, {
        documentId,
        address: { line1: '3 avenue Foch', postalCode: '75016' },
      })
    ).body,
  ).toMatchObject({ proof: { addressMatches: false } })
  // The line says a proof was read, never what.
  const [last] = await kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, RECEIVED_PROPOSED)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  expect((last?.after as { proofRead?: boolean } | undefined)?.proofRead).toBe(true)
})

it('reads the countries of tax residence and their numbers, as the block keeps them (#340)', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage()
  read = {
    sentOn: null,
    address: null,
    residences: [
      { country: ' fr ', tin: '  12 34 567 890 123 ' },
      { country: 'BE', tin: null },
      // A country the file does not know, and one read twice: none.
      { country: 'XX', tin: '1' },
      { country: 'FR', tin: '999' },
    ],
  }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    residences: [
      { country: 'FR', tin: '12 34 567 890 123' },
      { country: 'BE', tin: null },
    ],
    // Two countries and one number.
    read: 3,
  })
  // At most five, as the block holds them; none read is null.
  const six = ['FR', 'BE', 'DE', 'IT', 'ES', 'LU'].map((country) => ({ country, tin: null }))
  read = { sentOn: null, address: null, residences: six }
  const five = (await reading(middle, 'backoffice', id, { documentId })).body as {
    residences: unknown[]
  }
  expect(five.residences.length).toBe(5)
  read = { sentOn: null, address: null, residences: [{ country: 'XX', tin: '1' }] }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    residences: null,
    read: 0,
  })
  // The line says a residence was read, never which, nor its number.
  read = { sentOn: null, address: null, residences: [{ country: 'FR', tin: '1234567890123' }] }
  await reading(middle, 'backoffice', id, { documentId })
  const [last] = await kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, RECEIVED_PROPOSED)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  expect((last?.after as { residencesRead?: boolean } | undefined)?.residencesRead).toBe(true)
  expect(JSON.stringify(last?.after).includes('1234567890123')).toBe(false)
})

it('reads an identity piece and a RIB received, as the file’s own readings propose them (D3 v133)', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage()
  const identity = {
    type: 'identity_card',
    number: ' X4RTBPFW4 ',
    issuedOn: '2021-03-15',
    expiresOn: '2031-03-14',
    issuingCountry: 'fr',
    civility: 'Mme',
    lastName: 'VASSEUR',
    firstNames: 'Camille Marie',
    birthDate: '1979-06-02',
    birthPlace: 'Lyon',
    birthCountry: 'FR',
    nationality: 'FR',
    sides: 'both',
  }
  const rib = {
    iban: 'FR76 3000 6000 0112 3456 7890 189',
    bic: 'agrifrpp',
    accountHolder: ' Camille Vasseur ',
  }
  read = { sentOn: null, address: null, identity, rib }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    identity: { ...identity, number: 'X4RTBPFW4', issuingCountry: 'FR' },
    rib: { iban: 'FR7630006000011234567890189', bic: 'AGRIFRPP', accountHolder: 'Camille Vasseur' },
    // Twelve fields of the piece, three of the RIB; its sides are not a field.
    read: 15,
  })
  // What the file would not keep is none; nothing kept is null.
  read = {
    sentOn: null,
    address: null,
    identity: { ...identity, type: 'library_card', issuedOn: '2021-02-30', civility: 'Dr' },
    rib: { iban: 'FR76 0000', bic: 'nope', accountHolder: '  ' },
  }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    identity: { type: null, issuedOn: null, civility: null, number: 'X4RTBPFW4' },
    rib: null,
    read: 9,
  })
  // The line says what was read, never a name, a number nor an IBAN.
  const [last] = await kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, RECEIVED_PROPOSED)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  expect(last?.after).toMatchObject({ identityRead: true, ribRead: false })
  for (const secret of ['X4RTBPFW4', 'VASSEUR', 'FR76']) {
    expect(JSON.stringify(last?.after).includes(secret)).toBe(false)
  }
})

it('gives the back office what helps it check: the hour, the sentences, the notice, the pages', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage()
  const said = 'Je suis à la retraite depuis le 1er novembre.'
  read = {
    sentOn: '2026-11-12',
    sentTime: '09:02',
    address: null,
    situation: {
      professionalStatus: 'retired',
      profession: null,
      sector: null,
      company: null,
      incomeBand: null,
      netWealthBand: null,
      financialAssetsBand: null,
      debtServiceBand: null,
      sourceOfFunds: [],
      sourceOfFundsDetail: null,
    },
    quotes: { situation: said, origin: 'Mon patrimoine vient de la vente de mon cabinet.' },
    taxNotice: { noticeYear: 2026, incomeYear: 2025 },
    contents: { pageCount: 2, parts: ['letter', 'tax_notice', 'insurance_certificate'] },
  }
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    sentOn: '2026-11-12',
    // Paris' offset, none being written.
    sentAt: '2026-11-12T09:02:00+01:00',
    // No origin read: its sentence stands by nothing.
    quotes: { situation: said, origin: null },
    taxNotice: { noticeYear: 2026, incomeYear: 2025 },
    // D3 v138, state 9: « une attestation d'assurance » among the parts (#366).
    contents: { pageCount: 2, parts: ['letter', 'tax_notice', 'insurance_certificate'] },
    // The day and the status: what helps check them is not counted.
    read: 2,
  })
  // The line keeps none of it: no sentence, no year, no hour.
  const [last] = await kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, RECEIVED_PROPOSED)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  // Its document's id aside: a random UUID's hex can hold « 2025 » though nothing leaked (#518).
  const { documentId: _, ...line } = (last?.after ?? {}) as Record<string, unknown>
  for (const kept of ['retraite', '2025', '09:02', 'tax_notice', 'quotes']) {
    expect(JSON.stringify(line).includes(kept)).toBe(false)
  }
})

it('records the entry of what it read as an accepted reading, its channel kept (#335)', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage()
  const unread = await sentWithMessage()
  read = { sentOn: null, address: null, phone: '06 12 34 56 78' }
  expect((await reading(middle, 'backoffice', id, { documentId })).status).toBe(200)
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  const staff = {
    ...(await as(PEOPLE.middle, 'backoffice')),
    onBehalfOfHolderId: CLIENT_HOLDER,
    source: 'email' as const,
  }
  const save = (piece: string, readingOf?: string) =>
    saveBlock(kit.db, staff, file?.id as string, {
      kind: 'contact',
      data: { phone: '+33612345678' },
      receivedAt: TODAY,
      reason: 'Nouveau numéro donné par e-mail.',
      documentId: piece,
      ...(readingOf ? { readingOf } : {}),
    })
  // A piece received but never read, or read but not the one this save publishes: refused.
  for (const [piece, named] of [
    [unread.documentId, unread.documentId],
    [unread.documentId, documentId],
  ] as const) {
    expect(refusal(await save(piece, named))).toMatchObject({ fields: { readingOf: 'unknown' } })
  }
  value(await save(documentId, documentId))
  const [line] = await kit.db
    .select({ source: t.timelineEvent.source, after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectId, file?.id as string),
        eq(t.timelineEvent.action, 'file.block_saved'),
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  expect([line?.source, line?.after?.source]).toEqual([
    'ai_proposal_accepted',
    'backoffice_from_email',
  ])
})

it('counts a reading in the day’s cap, and refuses one past it before the engine reads', async () => {
  const { id, documentId } = await sentWithMessage()
  let calls = 0
  usePaperEngine({
    ...engine,
    received: async () => {
      calls += 1
      return read
    },
  })
  const [{ used } = { used: 0 }] = await kit.db
    .select({ used: count() })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, DOCUMENT_READ),
        eq(t.timelineEvent.actorUserId, PEOPLE.middle),
      ),
    )
  await setLimit(kit.db, 'demo.readings_per_day', used)
  try {
    const refused = await reading(middle, 'backoffice', id, { documentId })
    expect([refused.status, refused.body]).toEqual([
      429,
      { error: 'daily_cap', feature: 'readings' },
    ])
    expect(calls).toBe(0)
  } finally {
    await setLimit(kit.db, 'demo.readings_per_day', null)
  }
  expect((await reading(middle, 'backoffice', id, { documentId })).status).toBe(200)
  expect(calls).toBe(1)
})

it('reads only a message staff filed for the order’s holder, of its category, on an order sent', async () => {
  usePaperEngine(engine)
  const { id, documentId } = await sentWithMessage('suitability_report')
  expect((await reading(middle, 'backoffice', id, { documentId })).body).toMatchObject({
    fields: { documentId: 'required' },
  })
  const message = await sentWithMessage()
  const filed = (set: Partial<typeof t.document.$inferInsert>) =>
    kit.db.update(t.document).set(set).where(eq(t.document.id, message.documentId))
  const refused = async () => (await reading(middle, 'backoffice', message.id, message)).body.fields
  // Never a piece the client filed in the app, nor one her adviser filed, nor a deleted one.
  await filed({ source: 'in_app' })
  expect(await refused()).toEqual({ documentId: 'required' })
  await filed({ source: 'email', uploadedBy: PEOPLE.adviser })
  expect(await refused()).toEqual({ documentId: 'required' })
  await filed({ uploadedBy: PEOPLE.middle, deletedAt: new Date() })
  expect(await refused()).toEqual({ documentId: 'required' })
  await filed({ deletedAt: null })
  // Compliance reads the order but does not fill her file.
  expect((await reading(compliance, 'backoffice', message.id, message)).status).toBe(403)
  // A message filed for another holder is not this order's.
  const [other] = await kit.db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(ne(t.holder.id, CLIENT_HOLDER))
    .limit(1)
  await kit.db
    .update(t.document)
    .set({ holderId: other?.id as string })
    .where(eq(t.document.id, message.documentId))
  expect((await reading(middle, 'backoffice', message.id, message)).body).toMatchObject({
    fields: { documentId: 'required' },
  }) // An order ended, or not sent: nothing to enter for it.
  const ended = await sentWithMessage()
  await kit.db
    .update(t.subscription)
    .set({ status: 'cancelled' })
    .where(eq(t.subscription.id, ended.id))
  expect((await reading(middle, 'backoffice', ended.id, ended)).body).toMatchObject({
    error: 'wrong_status',
    status: 'cancelled',
  })
})

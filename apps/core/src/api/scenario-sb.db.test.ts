import { and, desc, eq, inArray, isNull, like } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { unseal } from '../domain/auth/secrets'
import * as t from '../domain/db/schema'
import { DOCUMENT_READ } from '../domain/demo/caps'
import { memoryStorage } from '../domain/documents/storage'
import type { PieceRead } from '../domain/files/piece-reading'
import { shareClassId } from '../domain/seed/funds'
import { CONFIRMED_ON_THE_CARD } from '../domain/subscriptions/checks'
import { type ReadingEngine, useLater, usePaperEngine, useStorage } from './domain'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * Scenario S-B through the API, with no screen (#210, « Done when »; screen inventory 6): a new
 * client, on the advised path (the adviser creates the client, fills the file on their behalf
 * and sends it; the client signs in from the invitation, answers what is theirs alone and
 * confirms with a code) and on the direct path (a visitor signs up alone, fills the file, takes
 * the test and subscribes). Compliance reviews each new file, the advised one clearing its
 * possible match (BO-43), then each goes on as S-A up to its step 8: the middle office checks
 * the order and both gates pass. Every call goes through a route, with a session opened by a code.
 */
const secret = 's'.repeat(40)
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

/** Every knowledge answer right for an evergreen fund, some experience, can stay invested. */
const GOOD_EVERGREEN = {
  K1: 'c',
  K2: 'c',
  K3: 'a',
  K4: 'b',
  K5: 'a',
  E1: ['shares', 'funds'],
  E2: '1_2',
  E3: '5k_20k',
  E4: 'no',
  O1: 'yes',
  O2: 'limited',
  O3: 'long_term_growth',
}

const storage = memoryStorage()

/** The work each route leaves for after its answer (#711: the readings of a sent file's pieces). */
const pending: (() => Promise<void>)[] = []
let pieceCalls = 0
const notHere = async () => {
  throw new Error('not read in S-B')
}
const READ: PieceRead = {
  legible: true,
  complete: true,
  type: 'identity_card',
  name: null,
  birthDate: null,
  issuingCountry: 'FR',
  issuedOn: null,
  expiresOn: null,
  documentDate: null,
  postalCode: null,
}
/** The engine of the readings (Mistral in production), only the pieces' reading asked here. */
const engine: ReadingEngine = {
  form: notHere,
  mandate: notHere,
  evidence: notHere,
  received: notHere,
  rib: notHere,
  invoice: notHere,
  agreement: notHere,
  instruction: notHere,
  teamRequest: notHere,
  kid: notHere,
  accounts: notHere,
  ownership: notHere,
  address: notHere,
  identity: notHere,
  residence: notHere,
  registry: notHere,
  piece: async () => {
    pieceCalls += 1
    return READ
  },
}

/** Runs what the routes left for after their answers. */
async function runLater() {
  while (pending.length > 0) await (pending.shift() as () => Promise<void>)()
}
let kit: RouteKit
let adviser: string
let middle: string
let compliance: string
let compliance2: string

beforeAll(async () => {
  kit = await openRoutes()
  // The demo mailbox, which the guards and the invitations count from (the seed's).
  vi.stubEnv('DEMO_MAILBOX', 'demo.mailbox@example.test')
  useStorage(storage)
  usePaperEngine(engine)
  useLater((task) => {
    pending.push(task)
  })
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  middle = await kit.signIn('bo-middle', 'backoffice')
  compliance = await kit.signIn('bo-compliance', 'backoffice')
  compliance2 = await kit.signIn('bo-compliance2', 'backoffice')
}, 240_000)
afterAll(async () => {
  useStorage(undefined)
  useLater(undefined)
  usePaperEngine(undefined)
  await kit?.close()
})

const dayFrom = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)

/** The latest e-mail of a template to an address, its sealed parameters opened. */
async function latestMail(template: string, address: string) {
  const [row] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(
      and(eq(t.outboxMessage.recipientAddress, address), like(t.outboxMessage.template, template)),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  expect(row, `${template} to ${address}`).toBeDefined()
  return unseal(secret, row?.params.sealed as string) as Record<string, string>
}

/** A piece filed through the two document routes (upload, then the document). */
async function piece(
  token: string,
  audience: 'investor' | 'partner',
  holderId: string,
  category: string,
  extra: Json = {},
) {
  const upload = await kit.call(
    'POST',
    '[audience]/documents/uploads',
    { audience },
    { token, body: { holderId, mimeType: 'application/pdf', sizeBytes: 20 } },
  )
  expect(upload.status, `upload ${category}`).toBe(201)
  await storage.write?.(upload.body.key as string, Buffer.from('%PDF-1.7\n% piece\n'))
  const filed = await kit.call(
    'POST',
    '[audience]/documents',
    { audience },
    {
      token,
      body: {
        holderId,
        key: upload.body.key,
        category,
        title: category,
        mimeType: 'application/pdf',
        ...extra,
      },
    },
  )
  expect(filed.status, `document ${category}: ${JSON.stringify(filed.body)}`).toBe(201)
  return filed.body.id as string
}

/** The blocks of a person's file, whole; `own` adds what the holder alone answers. */
function blocks(
  name: { civility: string; firstNames: string; lastName: string },
  documentId: string,
  source: string,
) {
  const proofOf = { documentId, source, receivedOn: dayFrom(-2) }
  return {
    identity: {
      civility: name.civility,
      firstNames: name.firstNames,
      lastName: name.lastName,
      birthName: name.lastName,
      birthDate: '1968-09-21',
      birthCountry: 'FR',
      birthCommune: '69123',
      birthPlace: 'Lyon',
      birthDepartment: '69',
      nationalities: ['FR'],
      idDocument: {
        type: 'identity_card',
        number: 'DEMO00000042',
        issuingCountry: 'FR',
        issuedOn: '2024-02-15',
        expiresOn: '2034-02-14',
        effectiveExpiresOn: '2034-02-14',
        backDocumentId: documentId,
        ...proofOf,
      },
    },
    contact: {
      address: {
        line1: '2 rue de la Démonstration',
        postalCode: '69002',
        city: 'Lyon',
        country: 'FR',
      },
      phone: '+33639980042',
      proof: { type: 'energy_bill', date: dayFrom(-10), ...proofOf },
    },
    wealth_and_source_of_funds: {
      professionalStatus: 'employee',
      profession: 'Ingénieur',
      sector: 'naf_c',
      incomeBand: '100k_to_150k',
      netWealthBand: 'over_1m',
      financialAssetsBand: '300k_to_1m',
      debtServiceBand: 'none',
      sourceOfFunds: ['savings'],
    },
    bank_details: {
      iban: 'FR7600000000000000000000000',
      bic: 'DEMOFRPP',
      accountHolder: `${name.firstNames} ${name.lastName}`,
      ...proofOf,
    },
  } as Record<string, Json>
}

/** The holder's own answers (INV-43, INV-44): never written on behalf. */
const OWN = {
  tax_residence: {
    residences: [{ country: 'FR', tin: '0000000000042' }],
    usPerson: false,
    selfCertification: true,
  },
  pep_status: { isPep: false, closeToPep: false },
} as Record<string, Json>

const saveBlock = (token: string, audience: string, fileId: string, kind: string, data: Json) =>
  kit.call(
    'PUT',
    '[audience]/files/[id]/blocks/[kind]',
    { audience, id: fileId, kind },
    { token, body: { data } },
  )

const fileAction = (token: string, audience: string, id: string, action: string, body = {}) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience, id, action },
    { token, body },
  )

const subAction = (token: string, audience: string, id: string, action: string, body = {}) =>
  kit.call(
    'POST',
    '[audience]/subscriptions/[id]/actions/[action]',
    { audience, id, action },
    { token, body },
  )

/**
 * The items the submission asked (PRD 10.2), each already answered by the piece her blocks name
 * (« Pièce d'abord », investor PRD 1.4: deposited in the journey, by her or by the adviser), so
 * nothing is asked again; then BO-40, BO-41, BO-43: compliance accepts them, clears the file's
 * possible matches and approves it.
 */
async function review(fileId: string, holderId: string, client: string, doc: string) {
  const asked = await kit.call(
    'GET',
    '[audience]/holders/[id]/file',
    { audience: 'investor', id: holderId },
    { token: client },
  )
  const items = (asked.body.requirements as Json[]).map((r) => [r.kind, r.status]).sort()
  expect(items).toEqual([
    ['bank_statement_header', 'received'],
    ['identity_document', 'received'],
    ['proof_of_address', 'received'],
  ])
  const filed = await kit.db
    .select({ documentId: t.requirement.documentId })
    .from(t.requirement)
    .where(eq(t.requirement.investorFileId, fileId))
  expect(filed.map((r) => r.documentId)).toEqual([doc, doc, doc])
  // #711: each piece filed from her journey is read once, after the answer to her sending.
  const before = pieceCalls
  await runLater()
  expect(pieceCalls - before).toBe(3)
  const spent = async () =>
    (
      await kit.db
        .select({ id: t.timelineEvent.id })
        .from(t.timelineEvent)
        .innerJoin(t.requirement, eq(t.requirement.id, t.timelineEvent.subjectId))
        .where(
          and(eq(t.requirement.investorFileId, fileId), eq(t.timelineEvent.action, DOCUMENT_READ)),
        )
    ).length
  expect(await spent()).toBe(3)
  // Compliance takes the file's review from the queue (BO-10 « Prendre »), which starts it.
  const [review] = await kit.db
    .select({ id: t.task.id })
    .from(t.task)
    .where(
      and(
        eq(t.task.investorFileId, fileId),
        eq(t.task.kind, 'review_file'),
        eq(t.task.status, 'open'),
      ),
    )
  const taken = await kit.call(
    'POST',
    '[audience]/tasks/[id]/take',
    { audience: 'backoffice', id: review?.id as string },
    { token: compliance },
  )
  expect(taken.status, JSON.stringify(taken.body)).toBe(200)
  const [reviewed] = await kit.db
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, fileId))
  expect(reviewed?.status).toBe('in_review')
  const record = await kit.call(
    'GET',
    '[audience]/holders/[id]/file',
    { audience: 'backoffice', id: holderId },
    { token: compliance },
  )
  expect(record.status).toBe(200)
  // BO-41 « 2. Risque »: the grid proposes a level for the new file (#709, « Niveau proposé : — »).
  const risk = await kit.call(
    'GET',
    '[audience]/files/[id]/risk',
    { audience: 'backoffice', id: fileId },
    { token: compliance },
  )
  expect(risk.status, JSON.stringify(risk.body)).toBe(200)
  expect(risk.body.proposed).toBe('standard')
  // BO-41 « Lecture automatique »: what the reading made of each piece, beside it.
  const states = (record.body.requirements as Json[]).map(
    (r) => (r.reading as Json | null)?.state ?? null,
  )
  expect(states.every((s) => s === 'proposed' || s === 'unread')).toBe(true)
  expect(states).toHaveLength(3)
  for (const item of record.body.requirements as Json[]) {
    if (item.status === 'accepted') continue
    const accepted = await kit.call(
      'POST',
      '[audience]/requirements/[id]/actions/[action]',
      { audience: 'backoffice', id: item.id as string, action: 'accept' },
      { token: compliance, body: {} },
    )
    expect(accepted.status, `${item.kind}: ${JSON.stringify(accepted.body)}`).toBe(200)
  }
  // BO-41 « Pièces et criblage »: the runs of the file, one row per possible match.
  const hits = ((record.body.screening as Json[] | null) ?? []).filter((r) => r.hitId)
  for (const hit of hits) {
    expect(hit.decision).toBe('pending')
    const cleared = await kit.call(
      'POST',
      '[audience]/screening-hits/[id]/actions/[action]',
      { audience: 'backoffice', id: hit.hitId as string, action: 'clear' },
      { token: compliance, body: { reason: 'Homonyme : autre date et autre lieu de naissance.' } },
    )
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200)
  }
  let approved = await fileAction(compliance, 'backoffice', fileId, 'approve')
  expect(approved.status, JSON.stringify(approved.body)).toBe(200)
  if (approved.body.status !== 'approved') {
    approved = await fileAction(compliance2, 'backoffice', fileId, 'approve')
  }
  expect(approved.body.status).toBe('approved')
  return hits
}

/** S-A steps 4 to 8 on a subscription the holder signs: the middle office checks it. */
async function signAndCheck(client: string, id: string, onBehalf: number) {
  expect(
    (
      await kit.call(
        'POST',
        '[audience]/subscriptions/[id]/kid',
        { audience: 'investor', id },
        { token: client, body: { version: '2026-02' } },
      )
    ).status,
  ).toBe(200)
  const groups = ['risks', 'documents', 'fees', 'tax', 'source_of_funds', 'advice']
  const declared = await kit.call(
    'POST',
    '[audience]/subscriptions/[id]/declarations',
    { audience: 'investor', id },
    { token: client, body: { groups } },
  )
  expect(declared.status, JSON.stringify(declared.body)).toBe(200)
  // INV-50 « Tout est exact »: she confirms, card by card, what was entered on her behalf.
  const entered = await kit.db
    .select({ id: t.fileBlock.id })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .innerJoin(t.subscription, eq(t.subscription.holderId, t.investorFile.holderId))
    .where(
      and(
        eq(t.subscription.id, id),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.source, 'adviser_on_behalf'),
        isNull(t.fileBlock.supersededAt),
        inArray(t.fileBlock.kind, [...CONFIRMED_ON_THE_CARD]),
      ),
    )
  expect(entered.length).toBe(onBehalf)
  for (const block of entered) {
    const confirmed = await kit.call(
      'POST',
      '[audience]/blocks/[id]/confirm',
      { audience: 'investor', id: block.id },
      { token: client, body: {} },
    )
    expect(confirmed.status).toBe(200)
  }
  const readings = await kit.call(
    'GET',
    '[audience]/subscriptions/[id]/readings',
    { audience: 'investor', id },
    { token: client },
  )
  for (const doc of readings.body.documents as Json[]) {
    const done = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/readings',
      { audience: 'investor', id },
      {
        token: client,
        body: { category: doc.category, version: doc.version, page: doc.pages, done: true },
      },
    )
    expect(done.status, String(doc.category)).toBe(200)
  }
  const code = await kit.signatureCode(client, id, 'sign')
  const signed = await subAction(client, 'investor', id, 'sign', { method: 'email_code', code })
  expect([signed.status, signed.body.status], JSON.stringify(signed.body)).toEqual([
    200,
    'under_review',
  ])
  // Step 8: the middle office sees the task and checks the order; the file gate has passed.
  const queue = await kit.call(
    'GET',
    '[audience]/tasks',
    { audience: 'backoffice' },
    { token: middle },
  )
  expect((queue.body as unknown as Json[]).some((task) => task.subscriptionId === id)).toBe(true)
  const bo = await kit.call(
    'GET',
    '[audience]/subscriptions/[id]',
    { audience: 'backoffice', id },
    { token: middle },
  )
  expect(bo.body.fileGate).toBe('passed')
  const lines = (
    await kit.call(
      'GET',
      '[audience]/subscriptions/[id]/checks',
      { audience: 'backoffice', id },
      { token: middle },
    )
  ).body.lines as Json[]
  for (const line of lines.filter((l) => l.result === 'look')) {
    const seen = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/checks/[line]/seen',
      { audience: 'backoffice', id, line: String(line.n) },
      { token: middle, body: { comment: 'Vu.' } },
    )
    expect(seen.status).toBe(200)
  }
  const checked = await subAction(middle, 'backoffice', id, 'check')
  expect(
    [checked.status, checked.body.status],
    JSON.stringify(lines.filter((l) => l.result !== 'ok')),
  ).toEqual([200, 'approved'])
}

describe('scenario S-B through the routes', () => {
  it('advised: the adviser creates the client and sends the file; the client confirms it; compliance clears the match and approves; then S-A to step 8', async () => {
    const email = 'demo.mailbox+rouviere@example.test'
    const name = { civility: 'M.', firstNames: 'Étienne', lastName: 'Rouvière' }
    // 1a. PAR-22: the adviser enters the client by hand.
    const created = await kit.call(
      'POST',
      '[audience]/clients',
      { audience: 'partner' },
      {
        token: adviser,
        body: {
          entryMode: 'type',
          civility: 'mr',
          firstNames: name.firstNames,
          lastName: name.lastName,
          email,
          mobilePhone: '+33639980042',
        },
      },
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const { holderId, fileId } = created.body as { holderId: string; fileId: string }
    expect(created.body.invitationId).toBeNull()
    // PAR-24: the file on the client's behalf, a piece received in the meeting.
    const doc = await piece(adviser, 'partner', holderId, 'id_document')
    for (const [kind, data] of Object.entries(blocks(name, doc, 'meeting'))) {
      const saved = await saveBlock(adviser, 'partner', fileId, kind, data)
      expect(saved.status, `${kind}: ${JSON.stringify(saved.body)}`).toBe(200)
    }
    // What the holder alone answers is never written on behalf (PAR-24, rules 2 and 3).
    const onBehalf = await saveBlock(
      adviser,
      'partner',
      fileId,
      'pep_status',
      OWN.pep_status as Json,
    )
    expect([onBehalf.status, onBehalf.body.fields]).toEqual([
      400,
      { isPep: 'holder_only', closeToPep: 'holder_only' },
    ])
    // « Envoyer au client »: the meeting stated, a note for compliance; E2 invites the client.
    const sent = await fileAction(adviser, 'partner', fileId, 'send_to_holder', {
      metInPersonOn: dayFrom(-1),
      note: 'Rencontré au cabinet, pièces vues en original.',
    })
    expect(sent.status, JSON.stringify(sent.body)).toBe(200)
    const { link } = await latestMail('invitation.%', email)
    const invitation = new URL(link as string).searchParams.get('token') as string

    // 2a. INV-03, INV-04: the client signs in from the invitation, by a code to its address.
    expect(
      await kit.call(
        'POST',
        'auth/[audience]/code',
        { audience: 'investor' },
        { body: { invitation } },
      ),
    ).toEqual({ status: 202, body: { status: 'sent' } })
    const { code } = await latestMail('sign-in.investor', email)
    const opened = await kit.call(
      'POST',
      'auth/[audience]/session',
      { audience: 'investor' },
      { body: { invitation, code } },
    )
    expect(opened.status).toBe(201)
    const client = opened.body.token as string
    const took = await kit.call(
      'POST',
      '[audience]/invitations/accept',
      { audience: 'investor' },
      { token: client, body: { token: invitation } },
    )
    expect(took.status, JSON.stringify(took.body)).toBe(200)
    // INV-41 to INV-48: she reads the file prepared for her, answers her own blocks, confirms.
    const hers = await kit.call(
      'GET',
      '[audience]/holders/[id]/file',
      { audience: 'investor', id: holderId },
      { token: client },
    )
    expect([hers.status, hers.body.id]).toEqual([200, fileId])
    for (const [kind, data] of Object.entries(OWN)) {
      const saved = await saveBlock(client, 'investor', fileId, kind, data)
      expect(saved.status, `${kind}: ${JSON.stringify(saved.body)}`).toBe(200)
    }
    const confirmed = await kit.confirmFile(client, fileId)
    expect([confirmed.status, confirmed.body.status], JSON.stringify(confirmed.body)).toEqual([
      200,
      'submitted',
    ])

    // 5. Compliance reviews the new file: his namesake is a possible match, cleared (BO-43).
    const hits = await review(fileId, holderId, client, doc)
    expect(hits.map((h) => h.name)).toEqual(['Etienne ROUVIER'])

    // 6. Then as S-A: the adviser's order, the client signs, the middle office checks.
    const order = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'partner' },
      {
        token: adviser,
        body: { holderId, shareClassId: VCE3_A, amount: 2_500_000, entryFeeBp: 300 },
      },
    )
    expect(order.status, JSON.stringify(order.body)).toBe(201)
    const id = order.body.id as string
    expect((await subAction(adviser, 'partner', id, 'send_to_client')).status).toBe(200)
    expect(
      (
        await kit.call(
          'PATCH',
          '[audience]/subscriptions/[id]',
          { audience: 'investor', id },
          { token: client, body: { answers: { paymentMethod: 'transfer' } } },
        )
      ).status,
    ).toBe(200)
    expect((await subAction(client, 'investor', id, 'complete')).status).toBe(200)
    const report = await piece(adviser, 'partner', holderId, 'suitability_report')
    const attested = await subAction(adviser, 'partner', id, 'attest', { reportDocumentId: report })
    expect(attested.status, JSON.stringify(attested.body)).toBe(200)
    // The four blocks the adviser entered; her tax residence and PEP status are her own.
    await signAndCheck(client, id, 4)
  })

  it('direct: a visitor signs up, fills the file, takes the test, subscribes and confirms; compliance approves; then S-A to step 8', async () => {
    const email = 'demo.mailbox+marvand@example.test'
    const name = { civility: 'Mme', firstNames: 'Lise', lastName: 'Marvand' }
    // 1b. INV-05: she signs up alone, by a code to the address she typed.
    expect(
      (
        await kit.call(
          'POST',
          'auth/[audience]/code',
          { audience: 'investor' },
          {
            body: {
              email,
              signUp: {
                firstNames: name.firstNames,
                lastName: name.lastName,
                phone: '+33639980043',
                consent: true,
              },
            },
          },
        )
      ).status,
    ).toBe(202)
    const { code } = await latestMail('sign-in.investor', email)
    const opened = await kit.call(
      'POST',
      'auth/[audience]/session',
      { audience: 'investor' },
      { body: { email, code } },
    )
    expect(opened.status).toBe(201)
    const client = opened.body.token as string
    // She is born with her holder and a draft file (#256).
    const me = await kit.call('GET', '[audience]/me', { audience: 'investor' }, { token: client })
    const holders = await kit.call(
      'GET',
      '[audience]/holders',
      { audience: 'investor' },
      { token: client },
    )
    const holderId = ((holders.body.items as Json[])[0]?.id ?? '') as string
    expect(holderId, JSON.stringify(me.body)).not.toBe('')
    const file = await kit.call(
      'GET',
      '[audience]/holders/[id]/file',
      { audience: 'investor', id: holderId },
      { token: client },
    )
    const fileId = file.body.id as string
    expect(file.body.status).toBe('draft')
    // 2b, 3b. INV-41 to INV-45: her own file, her own pieces.
    const doc = await piece(client, 'investor', holderId, 'id_document')
    for (const [kind, data] of Object.entries({ ...blocks(name, doc, 'client_upload'), ...OWN })) {
      const saved = await saveBlock(client, 'investor', fileId, kind, data)
      expect(saved.status, `${kind}: ${JSON.stringify(saved.body)}`).toBe(200)
    }
    // 4. INV-30, INV-31, INV-46, INV-51: she chooses VCE 3, takes the test before the amount.
    const draft = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'investor' },
      { token: client, body: { holderId, shareClassId: VCE3_A, amount: 2_500_000 } },
    )
    expect(draft.status, JSON.stringify(draft.body)).toBe(201)
    const id = draft.body.id as string
    expect(draft.body.channel).toBe('direct')
    // D1 v282 (#774): her « Portefeuille » counts it as one subscription to complete.
    const waits = await kit.call(
      'GET',
      '[audience]/counts',
      { audience: 'investor' },
      { token: client },
    )
    expect(
      (waits.body.sections as Record<string, { kinds: Record<string, number> }>).portfolio?.kinds,
    ).toEqual({ 'subscription.to_complete': 1 })
    const test = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/appropriateness',
      { audience: 'investor', id },
      { token: client, body: GOOD_EVERGREEN },
    )
    expect([test.status, test.body.result], JSON.stringify(test.body)).toEqual([201, 'appropriate'])
    // INV-48: she confirms her file with a code, which submits it.
    const confirmed = await kit.confirmFile(client, fileId)
    expect([confirmed.status, confirmed.body.status], JSON.stringify(confirmed.body)).toEqual([
      200,
      'submitted',
    ])
    expect(
      (
        await kit.call(
          'PATCH',
          '[audience]/subscriptions/[id]',
          { audience: 'investor', id },
          { token: client, body: { answers: { paymentMethod: 'transfer' } } },
        )
      ).status,
    ).toBe(200)
    const completed = await subAction(client, 'investor', id, 'complete')
    expect(completed.status, JSON.stringify(completed.body)).toBe(200)
    // 5. Compliance reviews the new file: no match for an invented name.
    expect(await review(fileId, holderId, client, doc)).toEqual([])
    // 6. Then as S-A from the signature to step 8.
    await signAndCheck(client, id, 0)
  })
})

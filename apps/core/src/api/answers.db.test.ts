import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { memoryStorage } from '../domain/documents/storage'
import { shareClassId } from '../domain/seed/funds'
import { seedId } from '../domain/seed/ids'
import { useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * A write answers with the object as the session reads it (domain API ADR, "Answers"): what a
 * read hides from an audience, the answer of a write hides too. The fields of the auth ADR: the
 * compliance fields of an investor file, the internal reason of a refusal, the CRM id of a
 * subscription, the rule that asked an item.
 */
const HOLDER = seedId('holder', 'client-1')
const FILE = seedId('investor_file', 'client-1')
const CLIENT = seedId('user', 'client-1')
const COMPLIANCE = seedId('user', 'staff-compliance')
const COMPLIANCE_2 = seedId('user', 'staff-compliance-second')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')

const FILE_HIDDEN = [
  'vigilanceLevel',
  'riskScore',
  'riskReasons',
  'secondLookBy',
  'secondLookAt',
  'noteToCompliance',
  'rejectionReasonInternal',
]
const SUBSCRIPTION_HIDDEN = ['salesforceId', 'rejectionReasonInternal']

const storage = memoryStorage()
let kit: RouteKit
let client: string
let adviser: string
let middle: string
let compliance: string

/** The hidden fields an answer carries with a value: none is the rule. */
const carried = (body: Record<string, unknown>, fields: string[]) =>
  fields.filter((f) => body[f] !== undefined && body[f] !== null)

const dueForUpdate = () =>
  kit.db
    .update(t.investorFile)
    .set({
      status: 'update_due',
      vigilanceLevel: 'enhanced',
      riskScore: 71,
      riskReasons: [{ code: 'pep', points: 40 }],
      approvedBy: COMPLIANCE,
      secondLookBy: COMPLIANCE_2,
      secondLookAt: new Date(),
      rejectionReasonInternal: 'Note interne de démonstration',
      noteToCompliance: 'Note du conseiller pour la conformité',
    })
    .where(eq(t.investorFile.id, FILE))

beforeAll(async () => {
  kit = await openRoutes()
  useStorage(storage)
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  middle = await kit.signIn('bo-middle', 'backoffice')
  compliance = await kit.signIn('bo-compliance', 'backoffice')
}, 240_000)
afterAll(async () => {
  useStorage(undefined)
  await kit?.close()
})

describe('the answer of a write on an investor file', () => {
  const act = (token: string, audience: string, action: string) =>
    kit.call(
      'POST',
      '[audience]/files/[id]/actions/[action]',
      { audience, id: FILE, action },
      { token, body: {} },
    )

  it('hides the compliance fields from the holder who confirms nothing has changed', async () => {
    await dueForUpdate()
    const answer = await act(client, 'investor', 'confirm_unchanged')
    expect(answer.status).toBe(200)
    expect(carried(answer.body, FILE_HIDDEN)).toEqual([])
    expect(answer.body.status).toBe('in_review')
  })

  it('hides them from the holder who confirms an update with a code (INV-48)', async () => {
    await dueForUpdate()
    // The holder's submission is the confirmation: `submit` alone is refused to them.
    expect((await act(client, 'investor', 'submit')).status).toBe(409)
    const answer = await kit.confirmFile(client, FILE)
    expect(answer.status).toBe(200)
    expect(carried(answer.body, FILE_HIDDEN)).toEqual([])
  })

  it('hides them from the adviser and the middle office who send the file', async () => {
    await dueForUpdate()
    const sent = await kit.call(
      'POST',
      '[audience]/files/[id]/actions/[action]',
      { audience: 'partner', id: FILE, action: 'send_to_holder' },
      { token: adviser, body: { metInPersonOn: '2026-11-20', note: 'Pour la conformité' } },
    )
    expect(sent.status).toBe(200)
    expect(carried(sent.body, FILE_HIDDEN)).toEqual([])
    expect(sent.body.metInPersonOn).toBe('2026-11-20')
    expect((await act(adviser, 'partner', 'submit')).status).toBe(409)
    await dueForUpdate()
    // The middle office's `submit` is gated too; it sends the file it filled from paper.
    expect((await act(middle, 'backoffice', 'submit')).status).toBe(409)
    const byMiddle = await act(middle, 'backoffice', 'send_to_holder')
    expect(byMiddle.status).toBe(200)
    // Staff outside compliance keep the internal reason of a refusal, not the compliance fields.
    expect(
      carried(
        byMiddle.body,
        FILE_HIDDEN.filter((f) => f !== 'rejectionReasonInternal'),
      ),
    ).toEqual([])
    expect(byMiddle.body.rejectionReasonInternal).toBe('Note interne de démonstration')
  })

  it('shows them to compliance, who decides with them', async () => {
    await dueForUpdate()
    await kit.db
      .update(t.investorFile)
      .set({ status: 'submitted' })
      .where(eq(t.investorFile.id, FILE))
    const answer = await act(compliance, 'backoffice', 'start_review')
    expect(answer.status).toBe(200)
    expect(answer.body.vigilanceLevel).toBe('enhanced')
    expect(answer.body.riskScore).toBe(71)
  })
})

describe('the answer of a write on a subscription', () => {
  it('hides the staff fields from the adviser and the investor, and shows them to staff', async () => {
    const created = await kit.call(
      'POST',
      '[audience]/subscriptions',
      { audience: 'partner' },
      {
        token: adviser,
        body: { holderId: HOLDER, shareClassId: VCE3_A, amount: 2_500_000, entryFeeBp: 0 },
      },
    )
    expect(created.status).toBe(201)
    const id = created.body.id as string
    await kit.db
      .update(t.subscription)
      .set({ salesforceId: 'a0B-DEMO', rejectionReasonInternal: 'Note interne' })
      .where(eq(t.subscription.id, id))
    const filled = await kit.call(
      'PATCH',
      '[audience]/subscriptions/[id]',
      { audience: 'partner', id },
      { token: adviser, body: { amount: 3_000_000 } },
    )
    expect(filled.status).toBe(200)
    expect(filled.body.amount).toBe(3_000_000)
    expect(carried(filled.body, SUBSCRIPTION_HIDDEN)).toEqual([])
    const sent = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/actions/[action]',
      { audience: 'partner', id, action: 'send_to_client' },
      { token: adviser, body: {} },
    )
    expect(sent.status).toBe(200)
    expect(carried(sent.body, SUBSCRIPTION_HIDDEN)).toEqual([])
    const opened = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/kid',
      { audience: 'investor', id },
      { token: client, body: { version: '2026-02' } },
    )
    expect(opened.status).toBe(200)
    expect(carried(opened.body, SUBSCRIPTION_HIDDEN)).toEqual([])
    const accepted = await kit.call(
      'POST',
      '[audience]/subscriptions/[id]/declarations',
      { audience: 'investor', id },
      { token: client, body: { groups: ['risks'] } },
    )
    expect(accepted.status).toBe(200)
    expect(carried(accepted.body, SUBSCRIPTION_HIDDEN)).toEqual([])
    const byMiddle = await kit.call(
      'PATCH',
      '[audience]/subscriptions/[id]',
      { audience: 'backoffice', id },
      { token: middle, body: { amount: 3_100_000 } },
    )
    expect(byMiddle.status).toBe(200)
    expect(byMiddle.body.salesforceId).toBe('a0B-DEMO')
  })
})

describe('the answer of a write on a requirement', () => {
  it('hides the rule that asked the item from the holder and the middle office', async () => {
    const [item] = await kit.db
      .insert(t.requirement)
      .values({
        investorFileId: FILE,
        kind: 'source_of_wealth_evidence',
        ruleCode: 'person.enhanced',
        addresseeRole: 'investor',
      })
      .returning({ id: t.requirement.id })
    const id = item?.id as string
    const assign = (token: string, audience: string) =>
      kit.call(
        'PATCH',
        '[audience]/requirements/[id]',
        { audience, id },
        { token, body: { addresseeUserId: CLIENT } },
      )
    const byClient = await assign(client, 'investor')
    expect(byClient.status).toBe(200)
    expect(byClient.body.addresseeUserId).toBe(CLIENT)
    expect(byClient.body.ruleCode ?? null).toBeNull()
    const byMiddle = await assign(middle, 'backoffice')
    expect(byMiddle.status).toBe(200)
    expect(byMiddle.body.ruleCode ?? null).toBeNull()
    const waived = await kit.call(
      'POST',
      '[audience]/requirements/[id]/actions/[action]',
      { audience: 'backoffice', id, action: 'waive' },
      { token: compliance, body: { reason: 'Reçu par ailleurs' } },
    )
    expect(waived.status).toBe(200)
    expect(waived.body.ruleCode).toBe('person.enhanced')
    expect(waived.body.waivedReason).toBe('Reçu par ailleurs')
  })
})

describe('the answer of an upload', () => {
  it('is the document as the list shows it, without where it is stored', async () => {
    const upload = await kit.call(
      'POST',
      '[audience]/documents/uploads',
      { audience: 'investor' },
      { token: client, body: { holderId: HOLDER, mimeType: 'application/pdf', sizeBytes: 20 } },
    )
    expect(upload.status).toBe(201)
    await storage.write?.(upload.body.key as string, Buffer.from('%PDF-1.7\n% scan\n'))
    const filed = await kit.call(
      'POST',
      '[audience]/documents',
      { audience: 'investor' },
      {
        token: client,
        body: {
          holderId: HOLDER,
          key: upload.body.key,
          category: 'proof_of_address',
          title: 'Justificatif de domicile',
          mimeType: 'application/pdf',
        },
      },
    )
    expect(filed.status).toBe(201)
    expect(filed.body.title).toBe('Justificatif de domicile')
    expect(filed.body.uploadedBySide).toBe('investor')
    expect(carried(filed.body, ['storageKey', 'sha256', 'uploadedBy', 'visibility'])).toEqual([])
    // Filed by the middle office, the same answer says so by its side.
    const staffUpload = await kit.call(
      'POST',
      '[audience]/documents/uploads',
      { audience: 'backoffice' },
      { token: middle, body: { holderId: HOLDER, mimeType: 'application/pdf', sizeBytes: 20 } },
    )
    expect(staffUpload.status).toBe(201)
    await storage.write?.(staffUpload.body.key as string, Buffer.from('%PDF-1.7\n% scan\n'))
    const byStaff = await kit.call(
      'POST',
      '[audience]/documents',
      { audience: 'backoffice' },
      {
        token: middle,
        body: {
          holderId: HOLDER,
          key: staffUpload.body.key,
          category: 'proof_of_address',
          title: 'Justificatif de domicile',
          mimeType: 'application/pdf',
        },
      },
    )
    expect([byStaff.status, byStaff.body.uploadedBySide]).toEqual([201, 'staff'])
  })
  it('takes a piece the adviser received outside the app on that route only (#183)', async () => {
    const [order] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, HOLDER))
    const subscriptionId = order?.id as string
    const upload = await kit.call(
      'POST',
      '[audience]/documents/uploads',
      { audience: 'partner' },
      {
        token: adviser,
        body: { holderId: HOLDER, subscriptionId, mimeType: 'application/pdf', sizeBytes: 20 },
      },
    )
    expect(upload.status).toBe(201)
    await storage.write?.(upload.body.key as string, Buffer.from('%PDF-1.7\n% scan\n'))
    const filed = await kit.call(
      'POST',
      '[audience]/documents',
      { audience: 'partner' },
      {
        token: adviser,
        body: {
          holderId: HOLDER,
          subscriptionId,
          key: upload.body.key,
          category: 'source_of_funds',
          title: 'Justificatif d’origine des fonds',
          mimeType: 'application/pdf',
          source: 'dropped_off',
          receivedAt: '2026-11-27',
        },
      },
    )
    expect([
      filed.status,
      filed.body.source,
      filed.body.receivedAt,
      filed.body.uploadedBySide,
    ]).toEqual([201, 'dropped_off', '2026-11-27', 'partner'])
    // Anywhere else, the adviser writes from the app: a meeting is no source there, the post is
    // the staff's.
    const patch = (source: string) =>
      kit.call(
        'PATCH',
        '[audience]/subscriptions/[id]',
        { audience: 'partner', id: subscriptionId },
        { token: adviser, body: { source, amount: 2_000_000 } },
      )
    expect((await patch('meeting')).body).toMatchObject({ fields: { source: 'unknown' } })
    expect((await patch('post')).status).toBe(403)
  })
})

import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { saveBlock } from '../domain/files/blocks'
import { CLIENT_HOLDER, PEOPLE } from '../domain/test-kit'
import { record, writer } from '../domain/write'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * « Valider le bloc » through its route (BO-41 on an update, D3 v172; ADR block-validation): the
 * block validated is answered as the read shows it, the contact masked for staff, and the read
 * says which fields changed though their values are masked.
 */
let kit: RouteKit
let compliance: string
let fileId: string
const at = new Date('2026-11-11T17:40:00Z')

beforeAll(async () => {
  kit = await openRoutes()
  compliance = await kit.signIn('bo-compliance', 'backoffice')
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
}, 240_000)
afterAll(async () => kit?.close())

const as = async (userId: string, audience: 'investor' | 'backoffice', now: Date) =>
  writer(await loadRights(kit.db, { sessionId: 'test', userId, audience }), { now })
const status = (s: (typeof t.investorFile.$inferSelect)['status']) =>
  kit.db.update(t.investorFile).set({ status: s }).where(eq(t.investorFile.id, fileId))
const line = async (action: string, before: string, after: string, when: Date) => {
  const w = await as(PEOPLE.client, 'investor', when)
  await kit.db.transaction((tx) =>
    record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: CLIENT_HOLDER,
      action,
      before: { status: before },
      after: { status: after },
    }),
  )
}

it('answers the contact validated masked for staff; the read names what changed', async () => {
  const [contact] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, fileId), eq(t.fileBlock.kind, 'contact')))
    .orderBy(t.fileBlock.version)
  const before = contact?.data as Record<string, unknown>
  await status('update_due')
  await line('file.update_due', 'approved', 'update_due', new Date('2026-11-02T09:00:00Z'))
  // She changes her phone (her e-mail is her account's).
  const saved = await saveBlock(
    kit.db,
    await as(PEOPLE.client, 'investor', new Date('2026-11-11T17:30:00Z')),
    fileId,
    {
      kind: 'contact',
      data: { ...before, phone: '+33 6 00 00 00 99' },
    },
  )
  if (!saved.ok) throw new Error(JSON.stringify(saved))
  await line('file.confirmed_by_holder', 'update_due', 'submitted', at)
  await status('in_review')

  const read = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'backoffice', id: fileId },
    { token: compliance },
  )
  const block = (read.body.blocks as { kind: string; data: { email: string } }[]).find(
    (b) => b.kind === 'contact',
  ) as { data: { email: string }; previous?: { email: string }; changedKeys?: string[] }
  // Masked before and after alike, the phone is still said changed.
  expect(block.data.email.startsWith('•••@')).toBe(true)
  expect(block.changedKeys).toEqual(['phone'])

  const validated = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'backoffice', id: fileId, action: 'validate_block' },
    { token: compliance, body: { kind: 'contact', version: saved.value.version } },
  )
  expect(validated.status).toBe(200)
  const data = validated.body.data as { email: string; phone: string }
  expect([data.email.startsWith('•••@'), data.phone]).toEqual([true, '•••99'])
  // « Valider la mise à jour »: the review date an approval would set, by the file's level.
  expect(/^\d{4}-\d{2}-\d{2}$/.test(String(read.body.nextReviewOnApproval))).toBe(true)
  // « Déposée »: the piece of the update says when it came and from which side.
  const [doc] = await kit.db
    .insert(t.document)
    .values({
      class: 'kyc',
      category: 'proof_of_address',
      title: 'justificatif.pdf',
      holderId: CLIENT_HOLDER,
      investorFileId: fileId,
      visibility: 'holder',
      storageKey: 'test/justificatif.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'upload',
      uploadedBy: PEOPLE.client,
      createdAt: new Date('2026-11-11T17:20:00Z'),
    })
    .returning({ id: t.document.id })
  await kit.db.insert(t.requirement).values({
    investorFileId: fileId,
    kind: 'proof_of_address',
    status: 'received',
    documentId: doc?.id,
  })
  const again = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'backoffice', id: fileId },
    { token: compliance },
  )
  const piece = (again.body.requirements as { documentId: string | null; piece?: unknown }[]).find(
    (r) => r.documentId === doc?.id,
  )?.piece
  expect(piece).toEqual({ addedAt: '2026-11-11T17:20:00.000Z', addedBy: 'investor' })
})

it('keeps the update sent while an item it asked is awaited; nothing is validated then', async () => {
  await status('info_requested')
  const read = await kit.call(
    'GET',
    '[audience]/files/[id]',
    { audience: 'backoffice', id: fileId },
    { token: compliance },
  )
  expect(Boolean((read.body.update as { sentAt: string | null } | null)?.sentAt)).toBe(true)
  const tax = (read.body.blocks as { kind: string; version: number }[]).find(
    (b) => b.kind === 'contact',
  )
  const refused = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'backoffice', id: fileId, action: 'validate_block' },
    { token: compliance, body: { kind: 'contact', version: tax?.version } },
  )
  expect(refused.status).toBe(409)
})

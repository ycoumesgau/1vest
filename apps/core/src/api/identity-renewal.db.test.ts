import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * « Mettre à jour » and « Remplacer la pièce » (D1 v228 `MiseAJourRevue`; ADR file-update,
 * `renew_identity`): the holder in person opens her update, whatever the piece's end; INV-106 then
 * reads it, and the review date, the answer date and the escalation are kept.
 */
const HOLDER = seedId('holder', 'client-1')
const FILE = seedId('investor_file', 'client-1')

let kit: RouteKit
let client: string
let adviser: string
let other: string

beforeAll(async () => {
  kit = await openRoutes()
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  other = await kit.signIn('lp-montclar-comptable', 'investor')
}, 240_000)
afterAll(async () => kit?.close())

const act = (token: string, audience: string) =>
  kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience, id: FILE, action: 'renew_identity' },
    { token, body: {} },
  )
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const endsOn = (validUntil: string) =>
  kit.db
    .update(t.fileBlock)
    .set({ validUntil })
    .where(
      and(
        eq(t.fileBlock.investorFileId, FILE),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
const opened = () =>
  kit.db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, FILE), eq(t.timelineEvent.action, 'file.update_due')))
    .orderBy(desc(t.timelineEvent.seq))

it('opens the update of a piece that ends, by the holder alone, answered by its end', async () => {
  const [before] = await kit.db
    .select({ status: t.investorFile.status, nextReviewAt: t.investorFile.nextReviewAt })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, FILE))
  expect(before?.status).toBe('approved')

  // Whatever its end: a piece valid for years is replaced as well (« Remplacer la pièce »).
  const end = inDays(800)
  await endsOn(end)
  // Never on her behalf: the adviser has her own way to help (PAR-24).
  expect((await act(adviser, 'partner')).status).toBe(403)
  // Nor by an investor who sees her file without being her (a signatory's grant to another
  // person): the update asks the holder's own piece and code.
  const grantId = seedId('access_grant', 'renewal-other-person')
  await kit.db.insert(t.accessGrant).values({
    id: grantId,
    userId: seedId('user', 'montclar-nadege'),
    scope: 'holder',
    holderId: HOLDER,
    role: 'signatory',
    startsAt: new Date('2026-01-01T00:00:00Z'),
  })
  expect((await act(other, 'investor')).status).toBe(403)
  await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, grantId))
  const linesBefore = (await opened()).length

  const done = await act(client, 'investor')
  expect(done.status).toBe(200)
  expect(done.body.status).toBe('update_due')
  const lines = await opened()
  expect(lines.length).toBe(linesBefore + 1)
  // The piece and its end, never `block`: BO-45 would read a block that has ended.
  expect(lines[0]?.after).toMatchObject({
    status: 'update_due',
    piece: 'identity',
    validUntil: end,
  })
  expect(Object.hasOwn(lines[0]?.after ?? {}, 'block')).toBe(false)

  // The review date is kept: the escalation counts from it, as at the piece's end.
  const [after] = await kit.db
    .select({
      nextReviewAt: t.investorFile.nextReviewAt,
      escalation: t.investorFile.escalationState,
    })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, FILE))
  expect(after?.nextReviewAt).toBe(before?.nextReviewAt)
  expect(after?.escalation).toBe('none')

  // INV-106 reads the update, answered by the date the escalation keeps: the review's, plus the
  // delay before a restriction (never the piece's end, which blocks nothing at standard risk).
  const read = await kit.call(
    'GET',
    '[audience]/holders/[id]/file',
    { audience: 'investor', id: HOLDER },
    { token: client },
  )
  expect(read.status).toBe(200)
  const restrictBy = new Date(Date.parse(`${before?.nextReviewAt}T00:00:00Z`) + 60 * 86_400_000)
  expect(read.body.update).toMatchObject({
    change: null,
    answerBy: restrictBy.toISOString().slice(0, 10),
    sentAt: null,
  })

  // BO-45 says why it opened: the client asked to replace the piece, not that it ended.
  const compliance = await kit.signIn('bo-compliance', 'backoffice')
  const reviews = await kit.call(
    'GET',
    '[audience]/file-reviews',
    { audience: 'backoffice' },
    { token: compliance },
  )
  const row = (reviews.body.files as { holderId: string; endingBlock: unknown }[]).find(
    (f) => f.holderId === HOLDER,
  )
  expect(row?.endingBlock).toEqual({ kind: 'identity', validUntil: end, byHolder: true })

  // A second click finds it open: answered as it is, no second line.
  const again = await act(client, 'investor')
  expect(again.status).toBe(200)
  expect((await opened()).length).toBe(linesBefore + 1)

  // « Rien n'a changé » does not answer it: the review date would move on the old piece.
  const unchanged = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'investor', id: FILE, action: 'confirm_unchanged' },
    { token: client, body: {} },
  )
  expect([unchanged.status, unchanged.body.gate]).toEqual([409, 'identity_piece'])
  const [kept] = await kit.db
    .select({ status: t.investorFile.status, nextReviewAt: t.investorFile.nextReviewAt })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, FILE))
  expect(kept).toEqual({ status: 'update_due', nextReviewAt: before?.nextReviewAt })

  // The new piece given, it is a change: it goes with her code, never as « nothing has
  // changed », which sent the file to review with no code (J10, the review of 16 December 2026).
  await kit.db
    .update(t.fileBlock)
    .set({ createdAt: new Date(Date.now() + 1000) })
    .where(
      and(
        eq(t.fileBlock.investorFileId, FILE),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const renewed = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'investor', id: FILE, action: 'confirm_unchanged' },
    { token: client, body: {} },
  )
  expect([renewed.status, renewed.body.gate]).toEqual([409, 'holder_confirmation'])
  const [still] = await kit.db
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, FILE))
  expect(still?.status).toBe('update_due')

  // Approved since, the file's last update line still names the piece: INV-101's « Tout est
  // exact » on the approved file is answered, never held by the renewal already sent.
  await kit.db.update(t.investorFile).set({ status: 'approved' }).where(eq(t.investorFile.id, FILE))
  const later = await kit.call(
    'POST',
    '[audience]/files/[id]/actions/[action]',
    { audience: 'investor', id: FILE, action: 'confirm_unchanged' },
    { token: client, body: {} },
  )
  expect(later.status).toBe(200)
})

it('opens nothing on a file under review', async () => {
  await kit.db
    .update(t.investorFile)
    .set({ status: 'in_review' })
    .where(eq(t.investorFile.id, FILE))
  const answer = await act(client, 'investor')
  expect(answer.status).toBe(409)
  await kit.db
    .update(t.investorFile)
    .set({ status: 'update_due' })
    .where(eq(t.investorFile.id, FILE))
})

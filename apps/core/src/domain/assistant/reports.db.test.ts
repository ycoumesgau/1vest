import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import { write } from '../write'
import {
  deleteConversation,
  openConversation,
  purgeExpiredConversations,
  readConversation,
} from './conversations'
import { ANSWER_REPORTED, answerHash, REPORT_PURGED, reportAnswer } from './reports'

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 120_000)
afterAll(async () => {
  await kit?.close()
})

const WORDS = ['La valeur liquidative est publiée', 'chaque trimestre.']

/** A conversation of the user with one question and one written answer, in two text parts. */
async function answered(userId: string, audience: 'investor' | 'partner' | 'backoffice') {
  const rights = await kit.rights(userId, audience)
  const c = value(await openConversation(kit.db, rights, {}))
  await kit.db.insert(t.aiMessage).values({
    conversationId: c.id,
    role: 'user',
    parts: [{ type: 'text', text: 'Quand la VL est-elle publiée ?' }],
    createdAt: new Date(Date.now() - 1000),
  })
  const [answer] = await kit.db
    .insert(t.aiMessage)
    .values({
      conversationId: c.id,
      role: 'assistant',
      parts: [
        { type: 'step-start' },
        { type: 'text', text: WORDS[0] },
        { type: 'tool-explain_term', toolCallId: 'x', state: 'output-available', input: {} },
        { type: 'text', text: WORDS[1] },
      ],
    })
    .returning({ id: t.aiMessage.id })
  return { rights, conversationId: c.id, messageId: (answer as { id: string }).id }
}

// The chat hashes the words it showed, as `answerText` joins them; spacing does not count.
const shown = answerHash(`${WORDS[0]}\n${WORDS[1]}  `)
// The digest the chat computes for these words (report-answer.dom.test.tsx asserts it too).
const CHAT_DIGEST = 'eb773e9e920764b5453d1ce06d8dbcead28a10b67e7b1b97472cecb1ee4a2837'

describe('« Signaler cette réponse » (#1106, D1 suite v40)', () => {
  it('names an answer by the digest the chat computes', () => {
    expect(shown).toBe(CHAT_DIGEST)
  })

  it('keeps one report per answer, marks it in the history, and outlives the conversation', async () => {
    const { rights, conversationId, messageId } = await answered(PEOPLE.client, 'investor')
    const first = value(
      await reportAnswer(kit.db, rights, conversationId, {
        answerHash: shown,
        reason: 'wrong',
        details: '  Le règlement dit chaque semestre.  ',
      }),
    )
    expect(first).toEqual({ reported: true, created: true })
    const again = value(
      await reportAnswer(kit.db, rights, conversationId, { answerHash: shown, reason: 'other' }),
    )
    expect(again.created).toBe(false)
    const rows = await kit.db.select().from(t.aiReport).where(eq(t.aiReport.messageId, messageId))
    expect(rows.map((r) => [r.reason, r.details, r.answer, r.audience])).toEqual([
      ['wrong', 'Le règlement dit chaque semestre.', `${WORDS[0]}\n\n${WORDS[1]}`, 'investor'],
    ])
    // The staff's timeline says an answer was reported, its reason, no words.
    const [event] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, ANSWER_REPORTED),
          eq(t.timelineEvent.subjectId, rows[0]?.id as string),
        ),
      )
    expect([event?.visibleToClient, event?.after]).toEqual(['no', { reason: 'wrong' }])
    // « Réponse signalée » on reload: on that answer, not on the question.
    const read = value(await readConversation(kit.db, rights, conversationId)) as {
      messages: { id: string; reported?: boolean }[]
    }
    expect(read.messages.map((m) => m.reported === true)).toEqual([false, true])
    // The conversation deleted, the report stays, with the answer's words.
    value(await deleteConversation(kit.db, rights, conversationId))
    const [kept] = await kit.db
      .select()
      .from(t.aiReport)
      .where(eq(t.aiReport.id, rows[0]?.id as string))
    expect([kept?.conversationId, kept?.messageId, kept?.answer]).toEqual([
      null,
      null,
      `${WORDS[0]}\n\n${WORDS[1]}`,
    ])
  })

  it('asks a reason, bounds the details, and finds only the person’s own answer', async () => {
    const { rights, conversationId } = await answered(PEOPLE.adviser, 'partner')
    const status = (o: { ok: boolean; status?: number }) => (o.ok ? 200 : o.status)
    // Sent with no reason: the dialog's error, never a report.
    expect(status(await reportAnswer(kit.db, rights, conversationId, { answerHash: shown }))).toBe(
      400,
    )
    expect(
      status(
        await reportAnswer(kit.db, rights, conversationId, {
          answerHash: shown,
          reason: 'other',
          details: 'x'.repeat(1001),
        }),
      ),
    ).toBe(400)
    expect(
      status(
        await reportAnswer(kit.db, rights, conversationId, { answerHash: 'abc', reason: 'other' }),
      ),
    ).toBe(400)
    // Exactly 1 000 characters is allowed (« 1 000 caractères au plus »).
    expect(
      status(
        await reportAnswer(kit.db, rights, conversationId, {
          answerHash: shown,
          reason: 'other',
          details: 'x'.repeat(1000),
        }),
      ),
    ).toBe(200)
    // A spoken answer (a video session) has no control: not found.
    await kit.db.insert(t.aiMessage).values({
      conversationId,
      role: 'assistant',
      channel: 'video',
      parts: [{ type: 'text', text: 'Une réponse dite.' }],
    })
    const spoken = answerHash('Une réponse dite.')
    expect(
      status(
        await reportAnswer(kit.db, rights, conversationId, { answerHash: spoken, reason: 'other' }),
      ),
    ).toBe(404)
    // Words Claire did not write here, and the question's words: not found.
    const other = answerHash('Une autre réponse.')
    expect(
      status(
        await reportAnswer(kit.db, rights, conversationId, { answerHash: other, reason: 'other' }),
      ),
    ).toBe(404)
    const question = answerHash('Quand la VL est-elle publiée ?')
    expect(
      status(
        await reportAnswer(kit.db, rights, conversationId, {
          answerHash: question,
          reason: 'other',
        }),
      ),
    ).toBe(404)
    // Another person's conversation: not found, nothing kept.
    const client = await kit.rights(PEOPLE.client, 'investor')
    expect(
      status(
        await reportAnswer(kit.db, client, conversationId, { answerHash: shown, reason: 'other' }),
      ),
    ).toBe(404)
    const kept = await kit.db
      .select()
      .from(t.aiReport)
      .where(eq(t.aiReport.conversationId, conversationId))
    // Only the adviser's own report of 1 000 characters.
    expect(kept.map((r) => [r.userId === rights.userId, r.details?.length])).toEqual([[true, 1000]])
  })

  it('ends a report with its conversation, or twelve months on (ninety days for staff), by the daily purge', async () => {
    const at = new Date('2026-01-10T09:00:00Z')
    const report = async (
      userId: string,
      audience: 'investor' | 'backoffice',
      conversationId?: string,
    ) => {
      const [row] = await kit.db
        .insert(t.aiReport)
        .values({ userId, audience, conversationId, answer: 'a', reason: 'other', createdAt: at })
        .returning({ id: t.aiReport.id })
      return row?.id as string
    }
    // A conversation still open (it moved on since): its report lives on with it.
    const live = value(
      await openConversation(kit.db, await kit.rights(PEOPLE.client, 'investor'), {}),
    )
    const ids = {
      old: await report(PEOPLE.client, 'investor'),
      staff: await report(PEOPLE.middle, 'backoffice'),
      open: await report(PEOPLE.client, 'investor', live.id),
    }
    const left = () =>
      kit.db
        .select({ id: t.aiReport.id })
        .from(t.aiReport)
        .where(inArray(t.aiReport.id, Object.values(ids)))
        .then((rows) => rows.map((r) => r.id).sort())
    // Through the daily run's purge, on days when no conversation of the test ends.
    const purge = (day: string) =>
      write(kit.db, async (tx) =>
        purgeExpiredConversations(tx, await kit.as(PEOPLE.admin, 'backoffice', new Date(day))),
      )
    // 91 days on: the staff's report is gone.
    await purge('2026-04-11T09:00:00Z')
    expect(await left()).toEqual([ids.old, ids.open].sort())
    const [row] = await kit.db
      .select({ visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.action, REPORT_PURGED), eq(t.timelineEvent.subjectId, ids.staff)),
      )
    expect(row?.visible).toBe('no')
    // A year and a day on: the investor's goes; the one of the open conversation stays.
    await purge('2027-01-11T09:00:00Z')
    expect(await left()).toEqual([ids.open])
  })
})

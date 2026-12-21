import { type MessageKey, t as text } from '@1vest/i18n'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import type { Rights } from '../access/authorize'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { getSubscription } from '../reads/index'
import { record, type Writer, write } from '../write'
import type { ToolContext } from './tools'

/**
 * What the copilot proposes and a person accepts or dismisses (foundations 11.1, rule 3;
 * back-office PRD, principle 11 and BO-46): today a draft request (`draft_request`, foundations
 * 11.2), written by the copilot and opened in BO-24, where the person rereads, edits and sends it
 * themselves. The draft is a row of `ai_proposal`; it never writes in the file, never sends, never
 * changes a status. Its proposal, its acceptance and its dismissal are each a line of the timeline
 * in the same transaction (rule 7): staff only, with no words of the draft in them.
 */

export const DRAFT_TOOL = 'draft_request'
/**
 * Whether a conversation may draft: only the copilot opened from a file (BO-46 beside BO-41),
 * the one surface that shows a draft with « Ouvrir dans une demande » and « Écarter ». The
 * copilot's page (BO-95) and Claire elsewhere hold no draft they could not show.
 */
export const draftsHere = (context?: Record<string, unknown>) =>
  typeof context?.file === 'string' && context.file.length > 0
/** The timeline's lines: the draft proposed (on the proposal), then taken up or dismissed (on the
 * file or the subscription it is about, so that its « Historique » shows it, BO-46's note). */
export const DRAFT_PROPOSED = 'copilot.draft_proposed'
export const SUGGESTION_ACCEPTED = 'copilot.suggestion_accepted'
export const SUGGESTION_DISMISSED = 'copilot.suggestion_dismissed'

/** The pieces a request may ask for, as BO-24 lists them (`compliance.requirement_rules`). */
export const DRAFT_PIECES = [
  'identity_document',
  'second_identity_document',
  'proof_of_address',
  'bank_statement_header',
  'tax_self_certification',
  'source_of_funds_statement',
  'wealth_origin_evidence',
] as const
/** The lines of the subscription's control (foundations 7.3). */
export const CONTROL_LINES = 14
/** As BO-24's message field and the investor's answer (INV-52). */
export const MAX_MESSAGE = 1000
const MAX_SUMMARY = 240
/** As BO-24's free subject field. */
const MAX_SUBJECT = 160

const lineNames = Array.from(
  { length: CONTROL_LINES },
  (_, i) => `${i + 1}. ${text(`bo.check.${i + 1}` as MessageKey, 'en')}`,
).join('; ')

export const draftInput = z.object({
  target: z
    .enum(['file', 'subscription'])
    .optional()
    .describe(
      'What the request is about: the investor file (compliance) or a subscription (middle office). Leave it out when the copilot was opened from one.',
    ),
  id: z
    .string()
    .max(60)
    .optional()
    .describe('The file’s or the subscription’s id. Leave it out when opened from one.'),
  subject: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('piece'), piece: z.enum(DRAFT_PIECES) }),
      z.object({
        kind: z.literal('line'),
        line: z
          .number()
          .int()
          .min(1)
          .max(CONTROL_LINES)
          .describe(`The control's line: ${lineNames}.`),
      }),
      z.object({ kind: z.literal('free'), text: z.string().min(3).max(MAX_SUBJECT) }),
    ])
    .describe('What is asked: a piece of the file, a line of the subscription’s control, or free.'),
  addressee: z
    .enum(['investor', 'adviser'])
    .default('investor')
    .describe('Who is asked. A file’s request goes to the investor.'),
  summary: z
    .string()
    .min(3)
    .max(MAX_SUMMARY)
    .describe(
      'One sentence for the user saying what the request asks, e.g. « Demander au client … ».',
    ),
  message: z
    .string()
    .min(3)
    .max(MAX_MESSAGE)
    .describe(
      'The message to the addressee, ready to edit: polite, short, what is expected and why; never an amount, never a risk level, never a screening result.',
    ),
})
export type DraftInput = z.infer<typeof draftInput>

/** What a draft holds, as `ai_proposal.content` keeps it and BO-24 reads it. */
export type DraftContent = {
  target: 'file' | 'subscription'
  targetId: string
  subject: DraftInput['subject']
  addressee: 'investor' | 'adviser'
  summary: string
  message: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** The file statuses BO-24 opens a request on (the owner's rule, S-A step 9). */
const ASKABLE_FILE = ['in_review', 'info_requested', 'approved', 'update_due']

const writerOf = (rights: Rights, now: Date, source: Writer['source'] = 'in_app'): Writer => ({
  rights,
  source,
  onBehalfOfHolderId: null,
  now,
})

/** Whether the session's user still reads the draft's subject. */
async function readable(
  db: Database,
  rights: Rights,
  target: 'file' | 'subscription',
  id: string,
): Promise<boolean> {
  if (target === 'file') {
    return (await authorize(db, rights, 'file.read', { kind: 'investor_file', id })).allowed
  }
  return (await getSubscription(db, rights, id)).ok
}

/** The subject a draft is about, checked as BO-24 would open it for this session. */
async function draftTarget(
  db: Database,
  rights: Rights,
  target: 'file' | 'subscription',
  id: string,
): Promise<{ ok: true; holderId: string | null } | { ok: false; error: string; note: string }> {
  const refused = {
    ok: false as const,
    error: 'not_allowed',
    note: 'This user may not open a request on it: say so; draft nothing.',
  }
  if (!UUID.test(id)) return { ok: false, error: 'not_found', note: 'No such file or order.' }
  if (target === 'file') {
    const decision = await authorize(db, rights, 'file.decide', { kind: 'investor_file', id })
    if (!decision.allowed) return refused
    const [file] = await db
      .select({ status: t.investorFile.status, holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, id))
    if (!file) return { ok: false, error: 'not_found', note: 'No such file.' }
    if (!ASKABLE_FILE.includes(file.status)) {
      return { ok: false, error: 'not_now', note: 'No request can be opened on this file now.' }
    }
    return { ok: true, holderId: file.holderId }
  }
  const sub = await getSubscription(db, rights, id)
  if (!sub.ok) return { ok: false, error: 'not_found', note: 'No such order.' }
  if (!(sub.value.actions as string[]).includes('request_info')) return refused
  return { ok: true, holderId: sub.value.holderId ?? null }
}

/**
 * `draft_request` (foundations 11.2): the copilot drafts a targeted request and keeps it as a
 * proposal; the user opens it in BO-24, where nothing is sent without them.
 */
export async function proposeDraft(ctx: ToolContext, input: DraftInput) {
  const opened = ctx.context ?? {}
  const target =
    input.target ??
    (typeof opened.file === 'string'
      ? 'file'
      : typeof opened.subscription === 'string'
        ? 'subscription'
        : null)
  const id = input.id ?? (target ? opened[target] : undefined)
  if (!target || typeof id !== 'string') {
    return {
      error: 'which_subject',
      note: 'Ask the user which file or order the request is about; or open the copilot from it.',
    }
  }
  if (target === 'file' && input.subject.kind === 'line') {
    return { error: 'invalid', note: 'A control line belongs to a subscription, not to a file.' }
  }
  if (target === 'file' && input.addressee !== 'investor') {
    return { error: 'invalid', note: 'A file’s request goes to the investor.' }
  }
  const checked = await draftTarget(ctx.db, ctx.rights, target, id)
  if (!checked.ok) return { error: checked.error, note: checked.note }
  const content: DraftContent = {
    target,
    targetId: id,
    subject: input.subject,
    addressee: input.addressee,
    summary: input.summary.trim(),
    message: input.message.trim(),
  }
  const now = new Date()
  const row = await write(ctx.db, async (tx) => {
    const [proposal] = await tx
      .insert(t.aiProposal)
      .values({
        conversationId: ctx.conversationId ?? null,
        userId: ctx.rights.userId,
        holderId: checked.holderId,
        tool: DRAFT_TOOL,
        content,
        createdAt: now,
      })
      .returning({ id: t.aiProposal.id })
    await record(tx, writerOf(ctx.rights, now), {
      subjectType: 'ai_proposal',
      subjectId: proposal?.id as string,
      holderId: checked.holderId,
      action: DRAFT_PROPOSED,
      after: { tool: DRAFT_TOOL, target, targetId: id },
      staffOnly: true,
    })
    return proposal as { id: string }
  })
  return {
    draft: { id: row.id, ...content },
    note: 'The draft is shown with « Ouvrir dans une demande » and « Écarter »: nothing is sent; the user rereads and sends it. Do not repeat the message in full.',
  }
}

type Proposal = typeof t.aiProposal.$inferSelect

/** The draft, when it is the session's user's own. */
async function ownDraft(db: Database, rights: Rights, id: string): Promise<Proposal | null> {
  if (!UUID.test(id)) return null
  const [row] = await db
    .select()
    .from(t.aiProposal)
    .where(
      and(
        eq(t.aiProposal.id, id),
        eq(t.aiProposal.userId, rights.userId),
        eq(t.aiProposal.tool, DRAFT_TOOL),
      ),
    )
  return row ?? null
}

const served = (p: Proposal) => ({
  id: p.id,
  status: p.status,
  createdAt: p.createdAt,
  decidedAt: p.decidedAt,
  ...(p.content as DraftContent),
})

/** `GET …/assistant/proposals/{id}`: a draft of the session's user, for BO-24 to show. */
export async function readDraft(db: Database, rights: Rights, id: string) {
  if (rights.audience !== 'backoffice') return notFound()
  const p = await ownDraft(db, rights, id)
  if (!p) return notFound()
  // The draft holds words written from its subject: read only while the subject is still read.
  const content = p.content as DraftContent
  if (!(await readable(db, rights, content.target, content.targetId))) return notFound()
  return ok(served(p))
}

/**
 * `POST …/assistant/proposals/{id}/actions/{accept|dismiss}`: the user takes the draft up in BO-24
 * (« Reprendre ce brouillon ») or dismisses it (« Écarter », in the copilot or in BO-24). Once
 * only: a draft decided is not decided again. The line goes on the file or the subscription, so
 * its « Historique » says it; the draft's words stay out of it.
 */
export async function decideDraft(
  db: Database,
  rights: Rights,
  id: string,
  decision: 'accept' | 'dismiss',
  now: Date = new Date(),
): Promise<Outcome<ReturnType<typeof served>>> {
  if (rights.audience !== 'backoffice') return notFound()
  if (decision !== 'accept' && decision !== 'dismiss')
    return invalid({ decision: 'accept_or_dismiss' })
  const found = await ownDraft(db, rights, id)
  if (!found) return notFound()
  const content = found.content as DraftContent
  // Taken up, the draft must still open where it was meant to; dismissed, its subject must still
  // be one the user reads, since the line goes in its « Historique ».
  if (decision === 'accept') {
    const checked = await draftTarget(db, rights, content.target, content.targetId)
    // A subject the user no longer reads is not found, as on a read; one still read where BO-24
    // opens no request now (its status moved on, or the request is no longer theirs) is closed.
    if (!checked.ok) {
      return checked.error !== 'not_found' &&
        (await readable(db, rights, content.target, content.targetId))
        ? wrongStatus('closed')
        : notFound()
    }
  } else if (!(await readable(db, rights, content.target, content.targetId))) {
    return notFound()
  }
  return write(db, async (tx) => {
    const [row] = await tx
      .update(t.aiProposal)
      .set({
        status: decision === 'accept' ? 'accepted' : 'rejected',
        decidedBy: rights.userId,
        decidedAt: now,
      })
      .where(and(eq(t.aiProposal.id, id), eq(t.aiProposal.status, 'proposed')))
      .returning()
    if (!row) return wrongStatus(found.status)
    // Foundations 11.1, rule 3: an accepted proposal is recorded with its own source.
    const source = decision === 'accept' ? 'ai_proposal_accepted' : 'in_app'
    await record(tx, writerOf(rights, now, source), {
      subjectType: content.target === 'file' ? 'investor_file' : 'subscription',
      subjectId: content.targetId,
      holderId: row.holderId,
      action: decision === 'accept' ? SUGGESTION_ACCEPTED : SUGGESTION_DISMISSED,
      // The history names the draft's subject, never its words (D3 v149, 9). A free subject is
      // the copilot's own words, which every staff reader of the file would get: its kind only.
      after: {
        tool: DRAFT_TOOL,
        proposalId: id,
        subject: content.subject.kind === 'free' ? { kind: 'free' } : content.subject,
      },
      staffOnly: true,
    })
    return ok(served(row))
  })
}

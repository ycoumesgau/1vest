import {
  convertToModelMessages,
  createUIMessageStream,
  isStepCount,
  type LanguageModel,
  streamText,
  toUIMessageStream,
  type UIMessage,
  type UIMessageChunk,
  type UIMessageStreamOutcome,
} from 'ai'
import { and, asc, eq } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { ASSISTANT_TURN, capReached, dailyCap } from '../demo/caps'
import { atomically, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Tx, type Writer, write } from '../write'
import { assistantTools, FOLLOW_UPS, resolveView } from './catalogue'
import { packTools } from './meeting-pack-tool'
import { PRELOAD_ID, preload, preloadedLines, usedIn } from './preload'
import { type Channel, instructions, r11 } from './prompt'
import { pickReadyView, READY_ID, readySpec, showable, wordsOf } from './ready-views'
import { retentionEnd } from './retention'
import type { LexiconEntry, Locale } from './tools'

/**
 * A turn of a conversation with Claire (INV-90, PAR-70, BO-95, and the video session of #395):
 * the user's words are kept, the model answers with the session's tools under its rights, and
 * the answer streams back as the AI SDK's UI message stream, then is kept in the history.
 *
 * - The conversation is the user's own: another's, or an expired one, is not found.
 * - The first answer of a conversation opens with R11, written by `core`, not by the model
 *   (foundations 11.1, point 5; brand guide 7.1): she says she is an AI whatever the model does.
 * - Each turn writes a timeline row `assistant.turn`, staff only, with no words in it: what the
 *   daily cap counts (`demo/caps.ts`).
 * - A conversation answers one question at a time: a question asked while an answer is being
 *   written, from another tab, after a reload or twice over, is refused (409, `answering`) before
 *   anything is kept, so that no two answers are written from the same history (ADR
 *   `2026-12-07-assistant-one-turn-at-a-time.md`). The history a turn reads is read under that
 *   lock, after the previous answer was kept.
 * - The model's reasoning is neither kept nor read again: it is long, and nobody reads it.
 * - The model, its tools and its answer stay on `core`'s server; no browser reaches a provider
 *   (inference ADR).
 */

/** A question longer than this is refused: a turn is a question, not a document. */
export const MAX_TEXT = 2000
/** Steps of tool calls and answers in one turn. */
export const MAX_STEPS = 8
/** How long a turn may run; a video session waits on it. */
export const TURN_TIMEOUT_MS = 120_000
/** The history the model reads: the last messages only. */
const HISTORY = 30
/**
 * How long a turn holds its conversation at most: its own bound, and the time to keep its answer.
 * A server stopped mid-turn (a deployment, the platform's bound) leaves a lock this old, which
 * holds nothing.
 */
export const TURN_LOCK_MS = TURN_TIMEOUT_MS + 30_000
/**
 * How long a question waits for the turn before it, when that turn is ending: the video session's
 * worker stops listening to an answer the person interrupts, and asks the next question at once.
 */
const LOCK_WAIT_MS = 3_000
const LOCK_POLL_MS = 250

export type TurnInput = {
  conversationId: string
  text: string
  channel: Channel
  locale: Locale
}

export type TurnDeps = {
  model: LanguageModel
  lexicon: (locale: Locale) => Promise<LexiconEntry[]>
  now?: Date
  /** The day the figures are read at; today otherwise. */
  today?: string
  /** For tests: the provider's settings the model takes. */
  providerOptions?: Record<string, Record<string, string>>
  /** The caller's request: when it is cancelled (its caller gone), the turn stops at once. */
  signal?: AbortSignal
  /** Keeps the server alive until the turn is kept and the conversation freed (`after`). */
  keepAlive?: (work: Promise<unknown>) => void
}

type Conversation = typeof t.aiConversation.$inferSelect

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The conversation, when it is this session's user's and still open. */
export async function conversationRow(
  db: Database | Tx,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Conversation | null> {
  // A name the video session or a route was given, not one of ours: not found, never a 500.
  if (!UUID.test(id)) return null
  const [row] = await db
    .select()
    .from(t.aiConversation)
    .where(and(eq(t.aiConversation.id, id), eq(t.aiConversation.userId, rights.userId)))
  if (!row) return null
  if (row.expiresAt && row.expiresAt <= now) return null
  return row
}

/**
 * The conversation's id when it is the writer's user's and still open, else null: what the
 * video session checks before it opens a room, and again in its transaction (#395).
 */
export async function ownConversation(
  db: Database | Tx,
  w: Writer,
  id: string,
): Promise<string | null> {
  return (await conversationRow(db, w.rights, id, w.now))?.id ?? null
}

/** Whether a turn is being answered in the conversation now. */
export const answering = (c: { answeringSince: Date | null }, now: Date) =>
  c.answeringSince !== null && c.answeringSince.getTime() > now.getTime() - TURN_LOCK_MS

/** The parts of a message the model and the portals read: steps' markers and reasoning are not. */
const kept = (parts: UIMessage['parts']) =>
  parts.filter((p) => p.type !== 'step-start' && p.type !== 'reasoning')

/** The messages of a conversation as the AI SDK's UI messages, oldest first. */
export async function conversationMessages(
  db: Database | Tx,
  conversationId: string,
): Promise<(UIMessage & { channel: Channel; createdAt: Date })[]> {
  const rows = await db
    .select()
    .from(t.aiMessage)
    .where(eq(t.aiMessage.conversationId, conversationId))
    .orderBy(asc(t.aiMessage.createdAt), asc(t.aiMessage.id))
  return rows.map((m) => ({
    id: m.id,
    role: m.role as UIMessage['role'],
    // An answer kept before 7 December 2026 may hold the model's reasoning: it is not read again.
    parts: kept(m.parts as UIMessage['parts']),
    channel: m.channel as Channel,
    createdAt: m.createdAt,
  }))
}

const writerOf = (rights: Rights, now: Date): Writer => ({
  rights,
  source: 'in_app',
  onBehalfOfHolderId: null,
  now,
})

/**
 * Checks and keeps the user's words, then answers in a stream. Refused before any model call:
 * an unknown conversation (404), words empty or too long (400), another question of the
 * conversation being answered (409 `answering`, once its end was waited for up to 3 s), the
 * day's cap reached (429).
 */
export async function takeTurn(
  db: Database,
  rights: Rights,
  input: TurnInput,
  deps: TurnDeps,
): Promise<Outcome<ReadableStream>> {
  const now = deps.now ?? new Date()
  const text = input.text.trim()
  if (!text) return invalid({ text: 'required' })
  if (text.length > MAX_TEXT) return invalid({ text: 'too_long' })
  if (input.channel !== 'chat' && input.channel !== 'video') return invalid({ channel: 'unknown' })
  if (input.locale !== 'fr' && input.locale !== 'en') return invalid({ locale: 'fr_or_en' })
  if (!(await conversationRow(db, rights, input.conversationId, now))) return notFound()
  // Counted and written under the chain's lock, so a burst cannot pass the cap (demo guards ADR);
  // the conversation is marked answering in the same transaction (its row locked too, defence in depth).
  // A question that waited is kept at the hour it is written, after the answer it waited for.
  const deadline = Date.now() + LOCK_WAIT_MS
  let started = await begin(db, rights, input, text, now)
  while (!started.ok && started.status === 409 && Date.now() < deadline && !deps.signal?.aborted) {
    await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS))
    // The caller went while it waited: no question is kept for nobody.
    if (deps.signal?.aborted) break
    started = await begin(db, rights, input, text, deps.now ?? new Date())
  }
  if (!started.ok) return started
  const { conversation, earlier, userMessage, since } = started.value
  // Anything that throws before the stream exists frees the conversation, as its end would.
  const respond = (): ReadableStream => {
    // The video session's worker speaks the opening itself (brand guide 7.1, its spoken version).
    const firstAnswer = input.channel === 'chat' && !earlier.some((m) => m.role === 'assistant')

    const history: UIMessage[] = [
      ...earlier.slice(-HISTORY).map(({ id, role, parts }) => ({ id, role, parts })),
      { id: userMessage.id, role: 'user', parts: [{ type: 'text', text }] },
    ]
    const ctx = {
      db,
      rights,
      locale: input.locale,
      lexicon: () => deps.lexicon(input.locale),
      today: deps.today,
      conversationId: conversation.id,
      context: conversation.context,
      // An adviser's chat assembles the meeting pack it prepares with the turn's model (PAR-70).
      ...(rights.audience === 'partner' && input.channel === 'chat'
        ? packTools(db, deps.model, deps.lexicon, deps.today, Date.now() + TURN_TIMEOUT_MS)
        : {}),
    }
    const tools = assistantTools(ctx, input.channel)
    const today = deps.today ?? now.toISOString().slice(0, 10)

    // A reader gone (the page left or reloaded) stops the model too (its tools are given the same signal): the next
    // question may start at once.
    const stop = new AbortController()
    const stream = createUIMessageStream({
      originalMessages: history,
      execute: async ({ writer }) => {
        writer.write({ type: 'start' })
        // When her first word and her last were written, from here: logged, no word of them.
        const askedAt = Date.now()
        // Which ready view answers the question (`ready-views.ts`), asked beside her answer: the
        // view is there when her words end, with no step of the model after them.
        const pickStarted = Date.now()
        const picking = pickReadyView({
          model: deps.model,
          audience: rights.audience,
          conversation: wordsOf(history),
          signal: stop.signal,
          ...(deps.providerOptions ? { providerOptions: deps.providerOptions } : {}),
        }).then((id) => ({ id, ms: Date.now() - pickStarted }))
        if (firstAnswer) {
          // R11, as the interface writes it, before anything the model says.
          const id = 'r11'
          writer.write({ type: 'text-start', id })
          writer.write({ type: 'text-delta', id, delta: r11(input.locale) })
          writer.write({ type: 'text-end', id })
        }
        // The portfolio and the actions waiting, read beforehand with the same rights (`preload.ts`).
        const loaded = await preload(ctx)
        // The reader went while they were read: the model is not asked.
        if (stop.signal.aborted) return
        const said =
          instructions({
            rights,
            locale: input.locale,
            channel: input.channel,
            today,
            context: conversation.context,
          }) + preloadedLines(loaded)
        // The reads made beforehand in earlier turns are not sent back: this turn has its own,
        // and their ids are not a provider's.
        const messages = await convertToModelMessages(withoutPreloaded(history), {
          tools,
          ignoreIncompleteToolCalls: true,
        })
        const common = {
          model: deps.model,
          tools,
          temperature: 0,
          maxRetries: 1,
          abortSignal: AbortSignal.any([AbortSignal.timeout(TURN_TIMEOUT_MS), stop.signal]),
          ...(deps.providerOptions ? { providerOptions: deps.providerOptions } : {}),
        }
        const names = Object.keys(tools)
        // A tool that fails says so, never why: its message may hold a query or a host.
        const onError = () => 'tool_failed'

        // Her words first (the owner's choice of 7 December 2026, « Les mots d'abord »): her
        // reads, then her answer, with none of what is shown under it. The last step allowed
        // calls no tool, so the answer always ends with words (#461).
        const answer = streamText({
          ...common,
          instructions: said,
          messages,
          activeTools: names.filter((n) => !isShown(n)),
          stopWhen: isStepCount(ANSWER_STEPS),
          prepareStep: ({ stepNumber }) =>
            stepNumber >= ANSWER_STEPS - 1 ? { toolChoice: 'none' as const } : undefined,
        })
        let words = ''
        let firstWordMs = -1
        // How each part ended, as its stream says when it closes.
        const ended: { outcome?: UIMessageStreamOutcome; broken?: boolean } = {}
        await relay(
          toUIMessageStream({
            stream: answer.stream,
            sendStart: false,
            sendFinish: false,
            // The model's reasoning stays on the server: nobody reads it, and it is long.
            sendReasoning: false,
            onError,
            onEnd: ({ outcome }) => {
              ended.outcome = outcome
            },
          }),
          (chunk) => {
            if (chunk.type === 'text-delta') {
              if (firstWordMs < 0) firstWordMs = Date.now() - askedAt
              words += chunk.delta
            }
            // The provider broke off: the stream says so and ends as if completed.
            if (chunk.type === 'error') ended.broken = true
            writer.write(chunk)
          },
        )
        console.info(
          `assistant: ${input.channel} words from ${firstWordMs} ms to ${Date.now() - askedAt} ms`,
        )
        if (ended.broken || ended.outcome?.status !== 'completed' || stop.signal.aborted) {
          writer.setOutcome(ended.outcome ?? { status: 'aborted' })
          return
        }

        // A ready view, when one answers the question: filled by its tools, as `render_view` would,
        // and shown as one of its calls (pinned and printed as any view).
        let readyShown = false
        if (words.trim().length > 0) {
          let timer: ReturnType<typeof setTimeout> | undefined
          const picked = await Promise.race([
            picking,
            new Promise<null>((resolve) => {
              timer = setTimeout(() => resolve(null), PICK_GRACE_MS)
            }),
          ])
          clearTimeout(timer)
          const spec = picked?.id ? readySpec(picked.id, input.locale) : null
          // A read that fails shows nothing, never an error: her answer is whole (turn latency ADR).
          const view = spec ? await resolveView(ctx, spec).catch(() => null) : null
          if (spec && showable(view) && !stop.signal.aborted) {
            const toolCallId = `${READY_ID}${crypto.randomUUID()}`
            writer.write({
              type: 'tool-input-available',
              toolCallId,
              toolName: 'render_view',
              input: spec,
            })
            writer.write({ type: 'tool-output-available', toolCallId, output: view })
            readyShown = true
          }
          // Which view, and how long after the question: no word of the conversation.
          console.info(
            `assistant: ready view ${picked ? (picked.id ?? 'none') : 'late'}${picked ? ` in ${picked.ms} ms` : ''}${spec && !readyShown ? ' (not shown)' : ''}`,
          )
        }

        // Then, under her words, what helps: a view, a screen to open, the questions to ask
        // next, in one step (a second only to draw again a view refused). Words of this step
        // are not shown: her answer is written. With a ready view shown, only the questions to
        // ask next, in the chat; the video session's turn ends with her words.
        const shown = names.filter(
          (n) => isShown(n) && !(readyShown && (n === 'render_view' || input.channel === 'video')),
        )
        if (words.trim().length > 0 && shown.length > 0) {
          const after = streamText({
            ...common,
            instructions: said,
            messages: [
              ...messages,
              ...(await answer.response).messages,
              { role: 'user', content: readyShown ? SHOW_NOW_VIEW_SHOWN : SHOW_NOW },
            ],
            activeTools: shown,
            stopWhen: [isStepCount(SHOW_STEPS), ({ steps }) => !refusedView(steps)],
            prepareStep: ({ stepNumber }) =>
              stepNumber > 0 ? { activeTools: ['render_view'] } : undefined,
          })
          const shownEnd: { outcome?: UIMessageStreamOutcome } = {}
          await relay(
            toUIMessageStream({
              stream: after.stream,
              sendStart: false,
              sendFinish: false,
              sendReasoning: false,
              onError,
              onEnd: ({ outcome }) => {
                shownEnd.outcome = outcome
              },
            }),
            (chunk) => {
              // Her answer is whole: a failure here shows nothing under it, never an error.
              if (chunk.type === 'error') return
              if (!chunk.type.startsWith('text-') && !chunk.type.startsWith('reasoning-')) {
                writer.write(chunk)
              }
            },
          )
          if (shownEnd.outcome?.status === 'aborted' || stop.signal.aborted) {
            writer.setOutcome({ status: 'aborted' })
            return
          }
        }

        // The reads made beforehand that her words used, as the calls they would have been: their
        // chips say where her figures come from, and the history keeps them.
        for (const l of loaded) {
          if (!usedIn(words, l.output)) continue
          writer.write({
            type: 'tool-input-available',
            toolCallId: l.toolCallId,
            toolName: l.name,
            input: {},
          })
          writer.write({
            type: 'tool-output-available',
            toolCallId: l.toolCallId,
            output: l.output,
          })
        }
        writer.write({ type: 'finish' })
        writer.setOutcome({ status: 'completed' })
      },
      // The provider's message may quote the conversation: none of it leaves, nor a tool's.
      onError: () => 'assistant_failed',
      // However the turn ends (its answer whole, an error, the reader gone), its answer is kept as
      // far as it went and the conversation is free for the next question.
      onEnd: async ({ responseMessage }) => {
        stop.abort()
        try {
          await endTurn(
            db,
            conversation.id,
            since,
            responseMessage ?? null,
            input.channel,
            userMessage.createdAt,
            // The video session's worker gave up the question: if she had said no word yet, the
            // question is forgotten, for the user went on speaking and the worker sends their
            // words again, whole (#395).
            cancelled && input.channel === 'video' ? userMessage.id : null,
          )
        } finally {
          deps.signal?.removeEventListener('abort', cancel)
          done()
        }
      },
    })
    return cancellable(stream)
  }

  // The caller gone (the video worker cut its request, a page closed), the turn stops: its model,
  // its tools, and the stream, whose end keeps what was said and frees the conversation at once.
  // Without it, the turn ran to its end with the conversation held, and the next question was
  // refused (409 `answering`). The server is kept alive for that end.
  let cancelled = false
  let done = () => {}
  const ended = new Promise<void>((resolve) => {
    done = resolve
  })
  let source: ReadableStreamDefaultReader | undefined
  let closed = false
  const cancel = () => {
    if (closed) return
    closed = true
    cancelled = true
    void source?.cancel().catch(() => {})
  }
  const cancellable = (inner: ReadableStream): ReadableStream => {
    const reader = inner.getReader()
    source = reader
    if (deps.signal?.aborted) cancel()
    else deps.signal?.addEventListener('abort', cancel, { once: true })
    return new ReadableStream({
      async pull(controller) {
        if (closed) {
          controller.close()
          return
        }
        const { done: last, value } = await reader
          .read()
          .catch(() => ({ done: true, value: undefined }))
        if (last) {
          closed = true
          controller.close()
        } else controller.enqueue(value)
      },
      // The reader gone, the turn's end is awaited: what was said is kept, the conversation free.
      cancel: async () => {
        cancel()
        await ended
      },
    })
  }
  try {
    deps.keepAlive?.(ended)
    return ok(respond())
  } catch (error) {
    try {
      await endTurn(db, conversation.id, since, null, input.channel, userMessage.createdAt, null)
    } finally {
      done()
    }
    throw error
  }
}

/**
 * What is shown under her words: asked of the model once her answer is written. A function, not
 * a set built at load: `catalogue.ts` and this module import each other.
 */
const isShown = (name: string) => name === 'render_view' || name === FOLLOW_UPS
/** Steps of her answer: her reads, then her words. */
const ANSWER_STEPS = MAX_STEPS - 2
/** Steps of what is shown under it: one, and one more to draw again a view refused. */
const SHOW_STEPS = 2
/** The question of the second part of a turn, never kept nor shown. */
const SHOW_NOW =
  'Your answer above is written and shown to the user. Now, under it, call render_view or suggest_follow_ups if they help, by your rules; call nothing if none helps. Write no words.'
/** The same, once a ready view is shown under the answer. */
const SHOW_NOW_VIEW_SHOWN =
  'Your answer above is written and shown to the user, with a view under it. Now call suggest_follow_ups if it helps, by your rules; call nothing if it does not. Write no words.'
/**
 * How long her finished words wait for the pick of a ready view: it started with her answer and
 * is shorter, so it is nearly always there before. Past this, the view is the model's, as before.
 */
const PICK_GRACE_MS = 2_500

/**
 * A history without the reads made beforehand (`preload-…`), the model being given them anew, nor
 * the ready views (`ready-…`): their calls are none of a provider's.
 */
const withoutPreloaded = (history: UIMessage[]): UIMessage[] =>
  history.map((m) => ({
    ...m,
    parts: m.parts.filter(
      (p) =>
        !(
          'toolCallId' in p &&
          (String(p.toolCallId).startsWith(PRELOAD_ID) || String(p.toolCallId).startsWith(READY_ID))
        ),
    ),
  }))

/** Reads a stream to its end, handing each chunk on. */
async function relay(
  stream: ReadableStream<UIMessageChunk>,
  each: (chunk: UIMessageChunk) => void,
): Promise<void> {
  const reader = stream.getReader()
  for (;;) {
    const { done, value: chunk } = await reader.read()
    if (done) return
    each(chunk)
  }
}

type Steps = { content: { type: string; toolName?: string; output?: unknown }[] }[]
/** The last step's view was refused (`view_refused`, or its input invalid): the turn goes on. */
const refusedView = (steps: Steps) =>
  (steps.at(-1)?.content ?? []).some(
    (part) =>
      part.toolName === 'render_view' &&
      (part.type === 'tool-error' ||
        (part.type === 'tool-result' &&
          typeof part.output === 'object' &&
          part.output !== null &&
          'error' in part.output)),
  )

type Begun = {
  conversation: Conversation
  earlier: Awaited<ReturnType<typeof conversationMessages>>
  userMessage: typeof t.aiMessage.$inferSelect
  since: Date
}

/**
 * The turn's start, in one transaction: the conversation locked and still the user's, no other
 * turn under way in it (409 `answering`), the day's cap, then the question kept and the history
 * read as it stands, the previous answer included.
 */
function begin(
  db: Database,
  rights: Rights,
  input: TurnInput,
  text: string,
  now: Date,
): Promise<Outcome<Begun>> {
  return atomically(db, async (tx) => {
    const [conversation] = await tx
      .select()
      .from(t.aiConversation)
      .where(
        and(
          eq(t.aiConversation.id, input.conversationId),
          eq(t.aiConversation.userId, rights.userId),
        ),
      )
      .for('update')
    if (!conversation || (conversation.expiresAt && conversation.expiresAt <= now)) {
      return notFound()
    }
    if (answering(conversation, new Date())) return wrongStatus('answering')
    if (await capReached(tx as unknown as Database, rights.userId, 'assistant', now)) {
      return dailyCap('assistant')
    }
    const earlier = await conversationMessages(tx, conversation.id)
    // Always after the answer before it, even one kept between the request and this lock.
    const after = earlier.at(-1)?.createdAt.getTime() ?? 0
    const [row] = await tx
      .insert(t.aiMessage)
      .values({
        conversationId: conversation.id,
        role: 'user',
        parts: [{ type: 'text', text }],
        channel: input.channel,
        createdAt: new Date(Math.max(now.getTime(), after + 1)),
      })
      .returning()
    // The lock's own clock: a turn's `now` may be a test's.
    const since = new Date()
    // A conversation is kept for its retention after its last question (#454).
    await tx
      .update(t.aiConversation)
      .set({ expiresAt: retentionEnd(rights.audience, now), answeringSince: since })
      .where(eq(t.aiConversation.id, conversation.id))
    await record(tx, writerOf(rights, now), {
      subjectType: 'ai_conversation',
      subjectId: conversation.id,
      action: ASSISTANT_TURN,
      after: { channel: input.channel },
      staffOnly: true,
    })
    return ok({
      conversation,
      earlier,
      userMessage: row as typeof t.aiMessage.$inferSelect,
      since,
    })
  })
}

/**
 * The turn's end: Claire's answer kept in the history, as far as the stream built it, and the
 * conversation free again, in one transaction. A later turn's lock (this one ran past its bound)
 * is left alone.
 */
async function endTurn(
  db: Database,
  conversationId: string,
  since: Date,
  message: UIMessage | null,
  channel: Channel,
  asked: Date,
  /** A question given up by its caller, forgotten if she said nothing to it. */
  forget: string | null,
): Promise<void> {
  let parts = message ? kept(message.parts) : []
  // Given up before any word of hers (her reads alone): neither the question nor her reads stay.
  if (forget && !parts.some((p) => p.type === 'text' && p.text.trim())) parts = []
  // On the same clock as the question, and after it, whatever the server's clock says.
  const createdAt = new Date(Math.max(Date.now(), asked.getTime() + 1))
  await write(db, async (tx) => {
    // Deleted while she answered: the answer goes with it.
    const [open] = await tx
      .select({ id: t.aiConversation.id })
      .from(t.aiConversation)
      .where(eq(t.aiConversation.id, conversationId))
      .for('update')
    if (!open) return
    if (parts.length > 0) {
      await tx
        .insert(t.aiMessage)
        .values({ conversationId, role: 'assistant', parts, channel, createdAt })
    } else if (forget) {
      await tx
        .delete(t.aiMessage)
        .where(and(eq(t.aiMessage.id, forget), eq(t.aiMessage.conversationId, conversationId)))
    }
    await tx
      .update(t.aiConversation)
      .set({ answeringSince: null })
      .where(
        and(eq(t.aiConversation.id, conversationId), eq(t.aiConversation.answeringSince, since)),
      )
  })
}

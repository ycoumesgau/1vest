import { t as text } from '@1vest/i18n'
import { and, asc, count, eq, isNull } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { renderPdf } from '../documents/pdf'
import { invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { record, type Tx, write, writer } from '../write'
import { resolveView, type ViewRefusal } from './catalogue'
import type { ToolContext } from './tools'
import { conversationMessages, conversationRow } from './turns'
import { MAX_COMPONENTS, type ResolvedView, type ViewSpec, viewSchema } from './view'
import { viewDocument, viewFileName } from './view-pdf'

/**
 * Pinned views (#447; INV-10 « Vues épinglées », MI-19 « Épinglé »): a `render_view` of one
 * answer of the user's own conversation, kept on the home of the audience it was drawn in. `core`
 * keeps its specification, never its figures: the home fills it again under the session's
 * rights, so a pinned view shows what its user may read today. A pin is the user's own: deleting
 * the conversation it came from keeps it (announced on #447).
 */

export const VIEW_PINNED = 'assistant.view_pinned'
export const VIEW_UNPINNED = 'assistant.view_unpinned'

/** The home shows a few: past these, the user unpins one first. */
export const MAX_PINS = 12

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type ToolPart = { type: string; toolCallId?: string; input?: unknown; state?: string }

/** The view a `render_view` call of the conversation drew, as the model asked it. */
async function drawnView(
  db: Database,
  rights: Rights,
  conversationId: string,
  toolCallId: string,
  now: Date,
): Promise<{ spec: unknown; question: string | null } | 'not_found' | 'not_a_view'> {
  const c = await conversationRow(db, rights, conversationId, now)
  if (!c) return 'not_found'
  // The question the view answered: the user's last words before it.
  let question: string | null = null
  for (const m of await conversationMessages(db, c.id)) {
    if (m.role === 'user') {
      const said = (m.parts as { type: string; text?: string }[]).find((p) => p.type === 'text')
      question = said?.text?.slice(0, 500) ?? question
      continue
    }
    if (m.role !== 'assistant') continue
    for (const part of m.parts as ToolPart[]) {
      if (part.toolCallId !== toolCallId) continue
      if (part.type !== 'tool-render_view') return 'not_a_view'
      return { spec: part.input, question }
    }
  }
  return 'not_found'
}

/** The user's pin of this chart (or this whole view) of this answer on this home, if any. */
function samePin(
  db: Database | Tx,
  rights: Rights,
  conversationId: string,
  toolCallId: string,
  component: number | null,
) {
  return db
    .select()
    .from(t.pinnedView)
    .where(
      and(
        eq(t.pinnedView.userId, rights.userId),
        eq(t.pinnedView.audience, rights.audience),
        eq(t.pinnedView.conversationId, conversationId),
        eq(t.pinnedView.toolCallId, toolCallId),
        component === null ? isNull(t.pinnedView.component) : eq(t.pinnedView.component, component),
      ),
    )
    .limit(1)
}

/**
 * The specification a chart's pin keeps: the chart alone, its title the pin's (the view's when it
 * has none). Null when the view has no such chart.
 */
export function pinnedSpec(spec: unknown, component: number): ViewSpec | null {
  const parsed = viewSchema.safeParse(spec)
  if (!parsed.success) return null
  const chart = parsed.data.components[component]
  if (!chart) return null
  // Its title becomes the card's, never said twice.
  const { title, ...alone } = chart
  return { title: title ?? parsed.data.title, components: [alone] }
}

/**
 * `POST …/assistant/pins` `{ conversationId, toolCallId, component? }`: pins one chart of the view
 * of one answer, by its place in the view; without `component`, the whole view.
 */
export async function pinView(
  ctx: ToolContext,
  input: { conversationId?: unknown; toolCallId?: unknown; component?: unknown },
  now: Date = new Date(),
): Promise<Outcome<{ id: string; title: string; pinnedAt: Date; created: boolean }>> {
  const { db, rights } = ctx
  const { conversationId, toolCallId } = input
  if (typeof conversationId !== 'string' || !UUID.test(conversationId)) {
    return invalid({ conversationId: 'uuid' })
  }
  if (typeof toolCallId !== 'string' || toolCallId.length === 0 || toolCallId.length > 200) {
    return invalid({ toolCallId: 'required' })
  }
  const { component = null } = input
  if (
    component !== null &&
    (typeof component !== 'number' ||
      !Number.isInteger(component) ||
      component < 0 ||
      component >= MAX_COMPONENTS)
  ) {
    return invalid({ component: 'index' })
  }
  // The same answer pinned again answers the pin it has (#491), before the view is read again:
  // a pin stays the user's even when its conversation or her rights have changed since.
  const [held] = await samePin(db, rights, conversationId.toLowerCase(), toolCallId, component)
  if (held) return ok({ id: held.id, title: held.title, pinnedAt: held.createdAt, created: false })
  const drawn = await drawnView(db, rights, conversationId.toLowerCase(), toolCallId, now)
  if (drawn === 'not_found') return notFound()
  if (drawn === 'not_a_view') return invalid({ toolCallId: 'not_a_view' })
  // The whole view is kept as the model wrote it, as pins made before.
  const spec = component === null ? drawn.spec : pinnedSpec(drawn.spec, component)
  if (!spec) return invalid({ component: 'not_in_view' })
  // A view the session could no longer fill is not pinned: its home would show only a refusal.
  const view = await resolveView(ctx, spec)
  if ('error' in view) return invalid({ view: 'view_refused' })
  const pinned = await write(db, async (tx) => {
    // Again under the register's lock, which serialises writes: two clicks make one row.
    const [same] = await samePin(tx, rights, conversationId.toLowerCase(), toolCallId, component)
    if (same) return { pin: same, created: false }
    const [held] = await tx
      .select({ n: count() })
      .from(t.pinnedView)
      .where(
        and(eq(t.pinnedView.userId, rights.userId), eq(t.pinnedView.audience, rights.audience)),
      )
    if ((held?.n ?? 0) >= MAX_PINS) return null
    const [row] = await tx
      .insert(t.pinnedView)
      .values({
        userId: rights.userId,
        audience: rights.audience,
        title: view.title,
        specification: spec as Record<string, unknown>,
        conversationId: conversationId.toLowerCase(),
        toolCallId,
        component,
        createdAt: now,
      })
      .returning()
    const pin = row as typeof t.pinnedView.$inferSelect
    await record(tx, writer(rights, { now }), {
      subjectType: 'pinned_view',
      subjectId: pin.id,
      action: VIEW_PINNED,
      staffOnly: true,
    })
    return { pin, created: true }
  })
  if (!pinned) return wrongStatus('max_pins')
  const { pin, created } = pinned
  return ok({ id: pin.id, title: pin.title, pinnedAt: pin.createdAt, created })
}

export type PinLine = {
  id: string
  title: string
  pinnedAt: Date
  /** The conversation and the call it was pinned from (#491); null once the conversation is gone. */
  conversationId: string | null
  toolCallId: string | null
  /** The chart of that view it keeps, by its place; null, the whole view. */
  component: number | null
  /** The view filled now; left out when the list is asked without it (`fill: false`, #510). */
  view?: ResolvedView | ViewRefusal
}

/**
 * `GET …/assistant/pins`: the user's pins of this audience, oldest first, each filled now, and
 * the most a home holds (#510). With `fill: false`, the titles alone, before the figures.
 */
export async function listPins(
  ctx: ToolContext,
  options: { fill?: boolean } = {},
): Promise<Outcome<{ items: PinLine[]; max: number }>> {
  const rows = await ctx.db
    .select()
    .from(t.pinnedView)
    .where(
      and(
        eq(t.pinnedView.userId, ctx.rights.userId),
        eq(t.pinnedView.audience, ctx.rights.audience),
      ),
    )
    .orderBy(asc(t.pinnedView.createdAt))
  const items: PinLine[] = []
  for (const r of rows) {
    const line: PinLine = {
      id: r.id,
      title: r.title,
      pinnedAt: r.createdAt,
      conversationId: r.conversationId,
      toolCallId: r.toolCallId,
      component: r.component,
    }
    if (options.fill !== false) line.view = await resolveView(ctx, r.specification)
    items.push(line)
  }
  return ok({ items, max: MAX_PINS })
}

/** `DELETE …/assistant/pins/{id}`: the user unpins one of hers. */
export async function unpinView(
  db: Database,
  rights: Rights,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<{ deleted: true }>> {
  if (!UUID.test(id)) return notFound()
  const done = await write(db, async (tx) => {
    const [row] = await tx
      .delete(t.pinnedView)
      .where(
        and(
          eq(t.pinnedView.id, id.toLowerCase()),
          eq(t.pinnedView.userId, rights.userId),
          eq(t.pinnedView.audience, rights.audience),
        ),
      )
      .returning({ id: t.pinnedView.id })
    if (!row) return false
    await record(tx, writer(rights, { now }), {
      subjectType: 'pinned_view',
      subjectId: row.id,
      action: VIEW_UNPINNED,
      staffOnly: true,
    })
    return true
  })
  return done ? ok({ deleted: true }) : notFound()
}

export type ViewPdf = { bytes: Uint8Array; fileName: string }

/** Who exports: at the back office, with the role (D0 v104, « Sarah Benali, middle office »). */
function personOf(ctx: ToolContext, name: string): string {
  const role = ctx.rights.audience === 'backoffice' ? ctx.rights.staffRoles[0] : undefined
  if (!role) return name
  const label = text(`bo.mails.role.${role}`, ctx.locale)
  return `${name}, ${label.charAt(0).toLowerCase()}${label.slice(1)}`
}

/** The view filled now, printed as D0 v104's ViewPdf, with the name of who reads it. */
async function printed(
  ctx: ToolContext,
  spec: unknown,
  question: string | null,
  now: Date,
): Promise<Outcome<ViewPdf>> {
  const view = await resolveView(ctx, spec, { print: true })
  if ('error' in view) return invalid({ view: 'view_refused' })
  const [user] = await ctx.db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, ctx.rights.userId))
  const doc = viewDocument({
    view,
    question,
    readAt: now,
    locale: ctx.locale,
    audience: ctx.rights.audience,
    person: personOf(ctx, user?.name ?? ''),
  })
  const { bytes } = await renderPdf(doc)
  return ok({ bytes, fileName: viewFileName(view.title, now, ctx.locale) })
}

/**
 * The question a pin answered, read from its conversation, live: gone with the conversation,
 * never kept on the pin (the user's words do not outlive what they deleted).
 */
export async function pinQuestion(
  ctx: ToolContext,
  pin: { conversationId: string | null; toolCallId: string | null },
  now: Date = new Date(),
): Promise<string | null> {
  if (!pin.conversationId || !pin.toolCallId) return null
  const drawn = await drawnView(ctx.db, ctx.rights, pin.conversationId, pin.toolCallId, now)
  return typeof drawn === 'object' ? drawn.question : null
}

/** `GET …/assistant/pins/{id}/pdf`: « Exporter en PDF » of one of the user's pins. */
export async function pinPdf(
  ctx: ToolContext,
  id: string,
  now: Date = new Date(),
): Promise<Outcome<ViewPdf>> {
  if (!UUID.test(id)) return notFound()
  const [pin] = await ctx.db
    .select()
    .from(t.pinnedView)
    .where(
      and(
        eq(t.pinnedView.id, id.toLowerCase()),
        eq(t.pinnedView.userId, ctx.rights.userId),
        eq(t.pinnedView.audience, ctx.rights.audience),
      ),
    )
  if (!pin) return notFound()
  return printed(ctx, pin.specification, await pinQuestion(ctx, pin, now), now)
}

/** `POST …/assistant/views/pdf` `{ conversationId, toolCallId }`: the view of one answer. */
export async function answerViewPdf(
  ctx: ToolContext,
  input: { conversationId?: unknown; toolCallId?: unknown },
  now: Date = new Date(),
): Promise<Outcome<ViewPdf>> {
  const { conversationId, toolCallId } = input
  if (typeof conversationId !== 'string' || !UUID.test(conversationId)) {
    return invalid({ conversationId: 'uuid' })
  }
  if (typeof toolCallId !== 'string' || toolCallId.length === 0 || toolCallId.length > 200) {
    return invalid({ toolCallId: 'required' })
  }
  const drawn = await drawnView(ctx.db, ctx.rights, conversationId.toLowerCase(), toolCallId, now)
  if (drawn === 'not_found') return notFound()
  if (drawn === 'not_a_view') return invalid({ toolCallId: 'not_a_view' })
  return printed(ctx, drawn.spec, drawn.question, now)
}

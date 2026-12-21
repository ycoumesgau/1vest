import type { LanguageModel } from 'ai'
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { firmOfHousehold } from '../households/file'
import {
  assemblyOf,
  createPack,
  FUNDS_MAX,
  getPack,
  type PackView,
  PURPOSE_TEXT_MAX,
  PURPOSES,
  presentableClasses,
  runAssembly,
  STALE_MS,
} from '../meeting-packs/service'
import { writer } from '../write'
import { pickHolders } from './holders'
import { findFund, holderRefusal, type LexiconEntry, type Locale, type ToolContext } from './tools'

/**
 * PAR-70 « Prépare mon rendez-vous avec … » (D2 `PAR-70-etats`, state 5): Claire creates the
 * adviser's meeting pack (PAR-71) for a client or a household of the firm and assembles it in the
 * turn, so that she can say what it holds; a button « Ouvrir le dossier » under her answer opens
 * it (`screen: 'meeting_pack'`). It is the pack the page creates, under the same rights and the
 * same day's cap: nothing is shared or sent, the adviser rereads and validates it. The funds it
 * presents are those the adviser named, never one Claire chose (PRD PAR-70: no recommendation).
 */

export const PREPARE_PACK = 'prepare_meeting_pack'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const prepareInput = z.object({
  client: z
    .string()
    .min(1)
    .max(120)
    .describe(
      'Who the meeting is with: the client, by name or id; for a household, one of its clients or the household’s id.',
    ),
  household: z
    .boolean()
    .optional()
    .describe(
      'True when the meeting is with the household (a couple, a family): the pack reads every member’s holdings.',
    ),
  purpose: z
    .enum(PURPOSES)
    .optional()
    .describe(
      'annual_review (« Point annuel », when the user names no purpose), fund_presentation, file_update or other.',
    ),
  purposeText: z
    .string()
    .min(1)
    .max(PURPOSE_TEXT_MAX)
    .optional()
    .describe('For other only: the purpose in the user’s words.'),
  funds: z
    .array(
      z.object({
        fund: z.string().min(1).max(120).describe('The fund, by its code, short name or name.'),
        shareClass: z
          .string()
          .min(1)
          .max(20)
          .optional()
          .describe('Its class, only when the tool asked which one.'),
      }),
    )
    .max(FUNDS_MAX)
    .optional()
    .describe('The funds to present, only those the user named. Never choose one yourself.'),
})
export type PrepareInput = z.infer<typeof prepareInput>

export const PREPARE_DESCRIPTION =
  'Prepare the adviser’s meeting pack (« dossier de rendez-vous ») for a client or a household of their firm, when the user asks to prepare a meeting: it is created and assembled now from today’s data, then a button « Ouvrir le dossier » under your answer opens it. Nothing is shared with the client before the adviser rereads and validates it. Call it once per request.'

/** What the portal reads of a pack prepared: the button, and the dated sources under the answer. */
export type Prepared = {
  screen: 'meeting_pack'
  id: string
  /** Whom it is for: the client's holder id, or the household's id. */
  for: { kind: 'client' | 'household'; id: string; name: string }
  assembly: 'running' | 'done' | 'failed'
  /** The sections ticked by the assembly, in the pack's order. */
  sections: string[]
  sources: {
    /** The latest NAV date of the positions the pack reads. */
    positionsAt: string | null
    /** The report of the largest line the look-through reads: its fund and the date described. */
    reports: { fund: string; fundId: string; date: string }[]
    /** A client's pack: the day their current file was approved. */
    fileApprovedOn: string | null
  }
}

export type PrepareRefusal = { error: string; note: string; choices?: string[] }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)

/** The dated sources of an assembled pack, read from its sections' facts. */
export async function sourcesOfPack(db: Database, view: PackView): Promise<Prepared['sources']> {
  const facts = (kind: string) => obj(view.sections.find((s) => s.kind === kind)?.facts)
  const navDates = arr(facts('portfolio').holders).flatMap((h) =>
    arr(obj(h).positions).map((p) => str(obj(obj(p).nav).date)),
  )
  const positionsAt =
    navDates.filter((d): d is string => d !== null).sort((a, b) => b.localeCompare(a))[0] ?? null
  // The report of the pack's largest line, as PAR-70's frame shows one (« Rapport VCE 3 au
  // 30/06/2026 »): the fund by its short name, the date its report describes. The pack's page
  // cites every fund's report.
  const dated = arr(facts('look_through').funds)
    .flatMap((f) => {
      const name = str(obj(f).fund)
      const date = str(obj(obj(f).report).asOf)
      const value = obj(f).holdingValueEur
      return name && date ? [{ name, date, value: typeof value === 'number' ? value : -1 }] : []
    })
    .sort((a, b) => b.value - a.value)
  const known =
    dated.length === 0
      ? []
      : await db
          .select({ id: t.fund.id, name: t.fund.name, shortName: t.fund.shortName })
          .from(t.fund)
          .where(
            inArray(
              t.fund.name,
              dated.map((d) => d.name),
            ),
          )
  const reports: Prepared['sources']['reports'] = []
  for (const d of dated) {
    const fund = known.find((k) => k.name === d.name)
    if (!fund) continue
    reports.push({ fund: fund.shortName ?? fund.name, fundId: fund.id, date: d.date })
    break
  }
  const files = arr(facts('file').files)
  const fileApprovedOn =
    view.for.kind === 'client' && files.length === 1
      ? str(obj(obj(files[0]).file).approvedOn)
      : null
  return { positionsAt, reports, fileApprovedOn }
}

/** The client or the household the adviser named, as `createPack` takes it. */
async function targetOf(
  ctx: ToolContext,
  input: PrepareInput,
): Promise<{ holderId: string } | { householdId: string } | PrepareRefusal> {
  const ref = input.client.trim()
  if (input.household && UUID.test(ref)) {
    const found = await firmOfHousehold(ctx.db, ctx.rights, ref)
    if (found.ok) return { householdId: ref.toLowerCase() }
  }
  const picked = await pickHolders(ctx.db, ctx.rights, ref)
  if (!picked.ok) return holderRefusal(picked)
  const holder = picked.holders[0]
  if (!holder) return { error: 'not_found', note: 'No such client.' }
  if (!input.household) return { holderId: holder.id }
  return holder.household
    ? { householdId: holder.household.id }
    : { error: 'not_found', note: 'This client is in no household of the firm.' }
}

/** The classes of the funds named, one per fund, or why one cannot be presented. */
async function classesOf(
  ctx: ToolContext,
  target: { holderId: string } | { householdId: string },
  funds: NonNullable<PrepareInput['funds']>,
  now: Date,
): Promise<string[] | PrepareRefusal> {
  const ids: string[] = []
  for (const asked of funds) {
    const fund = await findFund(ctx, asked.fund)
    if (!fund) {
      return { error: 'not_found', note: `No fund « ${asked.fund} » that this user may read.` }
    }
    const classes = await presentableClasses(ctx.db, ctx.rights, target, fund.id, now)
    if (!classes.ok) return { error: 'not_found', note: 'No such client.' }
    const wanted = asked.shareClass?.trim().toLowerCase()
    const open = wanted
      ? classes.value.filter((c) => c.code.toLowerCase() === wanted)
      : classes.value
    if (open.length === 0) {
      return {
        error: 'not_presentable',
        note: `${fund.name}${wanted ? ` ${asked.shareClass}` : ''} is not open for subscription through this firm: it cannot be presented. Say so.`,
      }
    }
    if (open.length > 1) {
      return {
        error: 'which_class',
        note: `Ask the user which class of ${fund.name} to present.`,
        choices: open.map((c) => c.code),
      }
    }
    ids.push((open[0] as { id: string }).id)
  }
  return [...new Set(ids)]
}

const REFUSED: Record<string, string> = {
  daily_cap: 'Today’s number of meeting packs is reached: say the user may prepare one tomorrow.',
}

/** Creates the pack, assembles it, and says what it holds. */
export async function preparePack(
  ctx: ToolContext,
  input: PrepareInput,
  budgetMs = budgetOf(ctx),
): Promise<Prepared | PrepareRefusal> {
  if (ctx.rights.audience !== 'partner' || !ctx.assemblePack) {
    return { error: 'not_found', note: 'No meeting pack here.' }
  }
  const target = await targetOf(ctx, input)
  if ('error' in target) return target
  const w = writer(ctx.rights)
  const fundIds = await classesOf(ctx, target, input.funds ?? [], w.now)
  if ('error' in fundIds) return fundIds
  const purpose = input.purpose ?? 'annual_review'
  // The same request again soon after (a turn retried, its answer lost): the same pack.
  const purposeText = purpose === 'other' ? (input.purposeText?.trim() ?? null) : null
  const again = await recentPack(ctx, target, { purpose, purposeText, fundIds }, w.now)
  if (again) return described(ctx, again.id, assemblyOf(again, w.now))
  const created = await createPack(ctx.db, w, {
    ...target,
    purpose,
    purposeText: purposeText ?? undefined,
    fundIds,
    origin: { from: 'assistant', conversationId: ctx.conversationId ?? null },
  })
  if (!created.ok) {
    const code = 'error' in created && typeof created.error === 'string' ? created.error : null
    if (code && REFUSED[code]) return { error: code, note: REFUSED[code] }
    if (created.status === 400) {
      return 'fields' in created && created.fields.fundIds
        ? { error: 'not_presentable', note: 'A fund named is no longer open through this firm.' }
        : { error: 'invalid', note: 'Ask the user what the meeting is about, in a few words.' }
    }
    return { error: 'not_found', note: 'No such client among those this user may prepare for.' }
  }
  const { id } = created.value
  return described(ctx, id, await within(ctx.assemblePack(writer(ctx.rights), id), budgetMs))
}

/**
 * The assembly's share of the turn (`TURN_TIMEOUT_MS`, 120 seconds): past it the answer says the
 * pack is still being assembled, and the assembly goes on; one that never ends reads as failed
 * after `STALE_MS`, and the page offers « Régénérer ».
 */
export const ASSEMBLY_BUDGET_MS = 75_000
/** What the turn keeps after the assembly: the model's last step, its words. */
export const ANSWER_RESERVE_MS = 25_000

/** The assembly's time: 75 seconds, or less when the turn has already spent its share. */
export const budgetOf = (ctx: ToolContext, now = Date.now()) =>
  ctx.deadline === undefined
    ? ASSEMBLY_BUDGET_MS
    : Math.max(0, Math.min(ASSEMBLY_BUDGET_MS, ctx.deadline - ANSWER_RESERVE_MS - now))

async function within(
  assembly: Promise<Prepared['assembly']>,
  ms: number,
): Promise<Prepared['assembly']> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<'running'>((resolve) => {
    timer = setTimeout(() => resolve('running'), ms)
  })
  try {
    return await Promise.race([assembly.catch(() => 'failed' as const), late])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * The pack this conversation prepared for the same request within the last minutes (`STALE_MS`,
 * an assembly's longest run): a retried turn finds it instead of spending another of the day's
 * packs on a second one. Keyed on the conversation and its user, as the creation's line records
 * them, then on the request itself: whom for, purpose, its words, funds.
 */
async function recentPack(
  ctx: ToolContext,
  target: { holderId: string } | { householdId: string },
  meeting: { purpose: string; purposeText: string | null; fundIds: string[] },
  now: Date,
) {
  if (!ctx.conversationId) return null
  const created = await ctx.db
    .select({ id: t.timelineEvent.subjectId })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, 'meeting_pack.created'),
        eq(t.timelineEvent.actorUserId, ctx.rights.userId),
        sql`${t.timelineEvent.after}->>'from' = 'assistant'`,
        sql`${t.timelineEvent.after}->>'conversationId' = ${ctx.conversationId}`,
        gte(t.timelineEvent.occurredAt, new Date(now.getTime() - STALE_MS)),
      ),
    )
  if (created.length === 0) return null
  const packs = await ctx.db
    .select()
    .from(t.meetingPack)
    .where(
      and(
        inArray(
          t.meetingPack.id,
          created.map((c) => c.id),
        ),
        eq(t.meetingPack.createdBy, ctx.rights.userId),
        'holderId' in target
          ? eq(t.meetingPack.holderId, target.holderId)
          : and(eq(t.meetingPack.householdId, target.householdId), isNull(t.meetingPack.holderId)),
        eq(t.meetingPack.purpose, meeting.purpose),
        meeting.purposeText === null
          ? isNull(t.meetingPack.purposeText)
          : eq(t.meetingPack.purposeText, meeting.purposeText),
      ),
    )
    .orderBy(desc(t.meetingPack.createdAt))
  for (const pack of packs) {
    const funds = await ctx.db
      .select({ id: t.meetingPackFund.shareClassId })
      .from(t.meetingPackFund)
      .where(eq(t.meetingPackFund.meetingPackId, pack.id))
    const ids = funds.map((f) => f.id.toLowerCase())
    if (ids.length === meeting.fundIds.length && ids.every((f) => meeting.fundIds.includes(f))) {
      return pack
    }
  }
  return null
}

/** What the answer says of a pack: whom it is for, how its assembly ended, its dated sources. */
async function described(
  ctx: ToolContext,
  id: string,
  assembly: Prepared['assembly'],
): Promise<Prepared | PrepareRefusal> {
  const view = await getPack(ctx.db, ctx.rights, id)
  if (!view.ok) return { error: 'not_found', note: 'No such pack.' }
  const v = view.value
  return {
    screen: 'meeting_pack',
    id,
    for: { kind: v.for.kind, id: v.for.id, name: v.for.name },
    assembly,
    sections: v.sections.filter((s) => s.kept).map((s) => s.kind),
    sources:
      assembly === 'done'
        ? await sourcesOfPack(ctx.db, v)
        : { positionsAt: null, reports: [], fileApprovedOn: null },
  }
}

/** What the model reads: what the pack holds and the rule of its sharing, never its figures. */
export const preparedForModel = (out: Prepared | PrepareRefusal) =>
  'error' in out
    ? out
    : {
        prepared: true,
        for: out.for.name,
        assembly: out.assembly,
        sections: out.sections,
        dates: out.sources,
        note:
          out.assembly === 'done'
            ? 'A button « Ouvrir le dossier » under your answer opens it. Say what it holds, that every figure is dated, and that nothing is shared with the client before the user rereads and validates it.'
            : out.assembly === 'running'
              ? 'The pack is still being assembled: say so; the button « Ouvrir le dossier » under your answer opens it.'
              : 'The pack was created but could not be assembled: say so; the page it opens offers to assemble it again.',
      }

/**
 * The assembly of a pack in the turn, with the turn's model: the figures read with the adviser's
 * rights in the pack's language, as `assembleLater` does after the page's request.
 */
export const packAssembler =
  (
    db: Database,
    model: LanguageModel,
    lexicon: (locale: Locale) => Promise<LexiconEntry[]>,
    today?: string,
  ): NonNullable<ToolContext['assemblePack']> =>
  async (w, id) => {
    const [pack] = await db
      .select({ language: t.meetingPack.language })
      .from(t.meetingPack)
      .where(eq(t.meetingPack.id, id))
    const locale: Locale = pack?.language === 'en' ? 'en' : 'fr'
    return runAssembly(
      db,
      w,
      {
        model,
        tools: { db, rights: w.rights, locale, lexicon: () => lexicon(locale), today },
      },
      id,
    )
  }

/** What an adviser's chat turn gives the tool: the assembler, and when the turn ends. */
export const packTools = (
  db: Database,
  model: LanguageModel,
  lexicon: (locale: Locale) => Promise<LexiconEntry[]>,
  today: string | undefined,
  deadline: number,
): Pick<ToolContext, 'assemblePack' | 'deadline'> => ({
  assemblePack: packAssembler(db, model, lexicon, today),
  deadline,
})

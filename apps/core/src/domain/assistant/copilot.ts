import { type MessageKey, t as text } from '@1vest/i18n'
import { z } from 'zod'
import { authorize } from '../access/authorize'
import { currentFileId, getFile, holderNames, listSubscriptions } from '../reads/index'
import { pickHolders } from './holders'
import type { Locale, ReadTool, ToolContext } from './tools'

/**
 * The compliance copilot's reads (BO-46, foundations 11.2: `summarise_investor_file`,
 * `cross_check_file`, `explain_screening_hit`), held by the back office only. Each reads the file
 * as BO-41 reads it (`getFile`, under `file.read`: compliance and the middle office), so the
 * copilot never sees what the same session could not open on the screen: the screening's hits
 * stay compliance's (`screening.decide`), and nothing of the risk level or score is given, since
 * the copilot never decides nor proposes one (back-office PRD, BO-46).
 *
 * What a tool returns goes to the model: its notes are in English for the model to say in the
 * user's language; the labels it shows are the interface's own texts.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * Months ahead within which a piece is said to be about to expire: the investor PRD's « Lead time
 * before an identity document expires », 3 months, a BO-94 parameter not seeded yet.
 */
export const EXPIRY_HORIZON_MONTHS = 3

const label = (key: string, locale: Locale) => {
  const v = text(key as MessageKey, locale)
  return v === key ? null : v
}

const fileArg = z
  .string()
  .max(120)
  .optional()
  .describe(
    'The file, by its id, or its holder by name. Leave it out when the copilot was opened from a file: that file is meant.',
  )

type FileRead = Extract<Awaited<ReturnType<typeof getFile>>, { ok: true }>['value']
type Requirement = FileRead['requirements'][number]
type Block = FileRead['blocks'][number]
type Hit = NonNullable<FileRead['screening']>[number]

const noFile = {
  error: 'which_file',
  note: 'Ask the user which file they mean, by its holder; or open the copilot from the file’s review.',
}
const fileNotFound = { error: 'not_found', note: 'No file of that holder this user may read.' }

/** The file a tool is asked about: named, else the one the copilot was opened from. */
async function fileOf(
  ctx: ToolContext,
  ref: unknown,
): Promise<{ ok: true; file: FileRead } | { ok: false; refusal: Record<string, unknown> }> {
  const named = typeof ref === 'string' ? ref.trim() : ''
  const opened = typeof ctx.context?.file === 'string' ? ctx.context.file : ''
  let id = UUID.test(named) ? named : !named && UUID.test(opened) ? opened : ''
  if (!id && named) {
    const picked = await pickHolders(ctx.db, ctx.rights, named)
    if (!picked.ok) {
      return {
        ok: false,
        refusal:
          picked.error === 'which_holder'
            ? { error: 'which_holder', note: noFile.note, choices: picked.choices }
            : fileNotFound,
      }
    }
    const current = await currentFileId(ctx.db, ctx.rights, picked.holders[0]?.id as string)
    if (!current.ok) return { ok: false, refusal: fileNotFound }
    id = current.value
  }
  if (!id) return { ok: false, refusal: noFile }
  const read = await getFile(ctx.db, ctx.rights, id)
  if (!read.ok) return { ok: false, refusal: fileNotFound }
  return { ok: true, file: read.value }
}

const kindLabel = (kind: string, locale: Locale) => label(`bo.req.kind.${kind}`, locale) ?? kind

const CROSS_RULES = ['holder_name', 'birth_date', 'address', 'expected_type'] as const

/** A piece's automatic reading, as `getFile` gives it. */
type Reading = {
  state: string
  decision?: string | null
  rule?: string | null
  warning?: string | null
  facts?: { expiresOn?: string | null; documentDate?: string | null } | null
}

/**
 * What the automatic reading found to differ from the declaration (name, birth date, address,
 * type of document), as a fact; null when it found nothing to compare against. The reading's own
 * proposal (accept or refuse, with its reason) is never given: it is shown as « Lecture
 * automatique », and the assistant and the copilot never present it (foundations 11.2,
 * `propose_item_decision`).
 */
export const differsFromDeclaration = (reading: Reading | null) =>
  reading?.state === 'proposed' &&
  reading.decision === 'reject' &&
  (CROSS_RULES as readonly string[]).includes(String(reading.rule))
    ? (reading.rule as (typeof CROSS_RULES)[number])
    : null

/** A piece of the file as the model reads it: what it is, where it stands, what was read. */
function pieceLine(r: Requirement, locale: Locale) {
  const reading = ('reading' in r ? r.reading : null) as Reading | null
  return {
    pieceId: r.id,
    kind: r.kind,
    kindLabel: kindLabel(r.kind, locale),
    status: r.status,
    expiresOn: r.expiresOn ?? null,
    hasDocument: Boolean(r.documentId),
    decidedAt: r.decidedAt ?? null,
    automaticReading:
      reading && reading.state !== 'running'
        ? {
            read: true,
            differsFromDeclaration: differsFromDeclaration(reading),
            warning: reading.warning ?? null,
            expiresOn: reading.facts?.expiresOn ?? null,
            documentDate: reading.facts?.documentDate ?? null,
          }
        : reading
          ? { read: false, note: 'Being read.' }
          : null,
  }
}

type PieceLine = ReturnType<typeof pieceLine>

/**
 * The pieces expired (before `today`, or too old by the reading's warning) and those about to
 * expire (from `today` to `horizon`, both included), each by its expiry: the piece's own, else
 * the one the reading found.
 */
export function byExpiry(pieces: PieceLine[], today: string, horizon: string) {
  const expiryOf = (p: PieceLine) =>
    p.expiresOn ?? (p.automaticReading?.read ? p.automaticReading.expiresOn : null) ?? null
  const expired = pieces.flatMap(
    (p): { pieceId: string; kindLabel: string; expiredOn?: string; warning?: string }[] => {
      const on = expiryOf(p)
      const warned = p.automaticReading?.read ? p.automaticReading.warning : null
      if (on && on < today) return [{ pieceId: p.pieceId, kindLabel: p.kindLabel, expiredOn: on }]
      if (warned) return [{ pieceId: p.pieceId, kindLabel: p.kindLabel, warning: warned }]
      return []
    },
  )
  const expiring = pieces.flatMap((p) => {
    const on = expiryOf(p)
    return on && on >= today && on <= horizon
      ? [{ pieceId: p.pieceId, kindLabel: p.kindLabel, expiresOn: on }]
      : []
  })
  return { expired, expiring }
}

const identityOf = (blocks: Block[]) =>
  (blocks.find((b) => b.kind === 'identity')?.data ?? {}) as Record<string, unknown>

const holderNameOf = async (ctx: ToolContext, holderId: string) =>
  (await holderNames(ctx.db, [holderId])).get(holderId) ?? null

const SOURCE = 'The file as the back office reads it in BO-41, today.'

/**
 * The holder's orders this session reads, and whether it may ask a request on each (BO-24 on a
 * subscription, `request_info`): the middle office drafts there, a file's request being
 * compliance's (`file.decide`).
 */
async function subscriptionsOf(ctx: ToolContext, holderId: string) {
  const listed = await listSubscriptions(ctx.db, ctx.rights, { holderId, limit: 10 })
  if (!listed.ok) return []
  return listed.value.items.map((o) => ({
    subscriptionId: o.id,
    reference: o.reference,
    status: o.status,
    statusLabel: o.statusKey ? label(o.statusKey, ctx.locale) : null,
    canRequest: o.actions.includes('request_info'),
  }))
}

const summariseInvestorFile: ReadTool = {
  description:
    'Summary of an investor file in review (BO-41, BO-42): the holder, the file’s status and dates, each piece with its status, its dates and what the automatic reading found to differ from the declaration, the requests sent, the holder’s subscriptions (with whether a request may be drafted on each), the screening’s possible matches (compliance only). Each piece has a pieceId: cite it so the user can open the piece. Never a risk level.',
  input: z.object({ file: fileArg }),
  audiences: ['backoffice'],
  run: async (ctx, { file: ref }) => {
    const found = await fileOf(ctx, ref)
    if (!found.ok) return found.refusal
    const f = found.file
    const hits = (f.screening ?? []).filter((h): h is Hit & { hitId: string } => Boolean(h.hitId))
    return {
      fileId: f.id,
      holder: await holderNameOf(ctx, f.holderId as string),
      status: f.status,
      statusLabel: label(`bo.file.status.${f.status}`, ctx.locale),
      sentToHolderAt: f.sentToHolderAt ?? null,
      metInPersonOn: f.metInPersonOn ?? null,
      approvedAt: f.approvedAt ?? null,
      nextReviewAt: f.nextReviewAt ?? null,
      pieces: f.requirements.map((r) => pieceLine(r, ctx.locale)),
      requests: f.requests.map((r) => ({
        subject: r.subject,
        status: r.status,
        statusLabel: label(`bo.req.state.${r.status}`, ctx.locale),
        addressee: r.addresseeRole,
        sentAt: r.createdAt,
      })),
      subscriptions: await subscriptionsOf(ctx, f.holderId as string),
      screening:
        f.screening === null
          ? { shown: false, note: 'The screening is compliance’s: not read in this session.' }
          : {
              shown: true,
              runs: new Set((f.screening ?? []).map((h) => h.runId)).size,
              possibleMatches: hits.map((h) => ({
                hitId: h.hitId,
                listedName: h.name,
                scorePercent: Math.round((h.scoreBp ?? 0) / 100),
                decision: h.decision,
                ranAt: h.ranAt,
              })),
            },
      source: SOURCE,
    }
  },
}

/** The day `months` after `day` (YYYY-MM-DD), the last of its month when it has fewer days. */
export const monthsAfter = (day: string, months: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const first = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(d, last))
  return first.toISOString().slice(0, 10)
}

const crossCheckFile: ReadTool = {
  description: `Inconsistencies of an investor file: each piece whose automatic reading does not match the declaration (name, birth date, address, type of document), each point the declared blocks raise, the pieces expired or too old, and the pieces about to expire within ${EXPIRY_HORIZON_MONTHS} months. Each item names its pieceId. It states what differs; it never says what to decide.`,
  input: z.object({ file: fileArg }),
  audiences: ['backoffice'],
  run: async (ctx, { file: ref }) => {
    const found = await fileOf(ctx, ref)
    if (!found.ok) return found.refusal
    const f = found.file
    const today = ctx.today ?? new Date().toISOString().slice(0, 10)
    const horizon = monthsAfter(today, EXPIRY_HORIZON_MONTHS)
    const pieces = f.requirements.map((r) => pieceLine(r, ctx.locale))
    const inconsistencies = pieces.flatMap((p) => {
      const differs = p.automaticReading?.read ? p.automaticReading.differsFromDeclaration : null
      return differs ? [{ pieceId: p.pieceId, kindLabel: p.kindLabel, differs }] : []
    })
    const points = f.blocks.flatMap((b) => {
      const c = b as Block & { points?: { field: string; code: string; level: string }[] }
      return (c.points ?? []).map((pt) => ({
        block: b.kind,
        field: pt.field,
        code: pt.code,
        level: pt.level,
      }))
    })
    const { expired, expiring } = byExpiry(pieces, today, horizon)
    const identity = identityOf(f.blocks)
    const idDoc = (identity.idDocument ?? {}) as { expiresOn?: unknown }
    const declaredExpiry = typeof idDoc.expiresOn === 'string' ? idDoc.expiresOn : null
    return {
      fileId: f.id,
      today,
      expiringBefore: horizon,
      inconsistencies,
      pointsOfTheDeclaration: points,
      expired,
      expiring,
      identityDocumentExpiresOn: declaredExpiry,
      nextReviewAt: f.nextReviewAt ?? null,
      note:
        inconsistencies.length + points.length + expired.length + expiring.length === 0
          ? 'Nothing found by these checks; say so, and that the decision stays the user’s.'
          : 'State each item with its piece; the user decides.',
      source: SOURCE,
    }
  },
}

/** Same, different, or not known on one side. */
export const compare = (a: unknown, b: unknown) => {
  const plain = (v: unknown) =>
    typeof v === 'string' && v.trim()
      ? v
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .toLowerCase()
          .trim()
      : null
  const x = plain(a)
  const y = plain(b)
  if (x === null || y === null) return 'unknown'
  return x === y ? 'same' : 'different'
}

const explainScreeningHit: ReadTool = {
  description:
    'Why a possible match of the screening matched and what differs: the listed name beside the holder’s, the similarity score, the lists’ topics, and the birth date, birth place and nationality on each side. Compliance only. A match is never a decision: say that clearing or confirming it is the user’s.',
  input: z.object({
    file: fileArg,
    hit: z
      .string()
      .max(60)
      .optional()
      .describe('The possible match, by its hitId. Leave it out for every match of the file.'),
  }),
  audiences: ['backoffice'],
  run: async (ctx, { file: ref, hit }) => {
    const found = await fileOf(ctx, ref)
    if (!found.ok) return found.refusal
    const f = found.file
    const decide = await authorize(ctx.db, ctx.rights, 'screening.decide', {
      kind: 'investor_file',
      id: f.id as string,
    })
    if (!decide.allowed || f.screening === null) {
      return {
        error: 'not_allowed',
        note: 'The screening is compliance’s: this session does not read it.',
      }
    }
    const hits = (f.screening ?? []).filter(
      (h): h is Hit & { hitId: string } => Boolean(h.hitId) && (!hit || h.hitId === hit),
    )
    if (hits.length === 0) return { error: 'not_found', note: 'No possible match of that file.' }
    const identity = identityOf(f.blocks)
    const holder = [identity.firstNames, identity.lastName].filter(Boolean).join(' ')
    const nationalities = Array.isArray(identity.nationalities)
      ? (identity.nationalities as string[])
      : []
    return {
      fileId: f.id,
      matches: hits.map((h) => {
        const d = (h.details ?? {}) as Record<string, unknown>
        const listedNationality = typeof d.nationality === 'string' ? d.nationality : null
        return {
          hitId: h.hitId,
          ranAt: h.ranAt,
          decision: h.decision,
          listedName: h.name,
          holderName: holder || null,
          scorePercent: Math.round((h.scoreBp ?? 0) / 100),
          topics: (h.topics ?? []).map((tp) => label(`bo.topic.${tp}`, ctx.locale) ?? tp),
          position: typeof d.position === 'string' ? d.position : null,
          birthDate: {
            listed: d.birthDate ?? null,
            holder: identity.birthDate ?? null,
            is: compare(d.birthDate, identity.birthDate),
          },
          birthPlace: {
            listed: d.birthPlace ?? null,
            holder: identity.birthPlace ?? null,
            is: compare(d.birthPlace, identity.birthPlace),
          },
          nationality: {
            listed: listedNationality,
            holder: nationalities,
            is:
              listedNationality === null || nationalities.length === 0
                ? 'unknown'
                : nationalities.includes(listedNationality)
                  ? 'same'
                  : 'different',
          },
        }
      }),
      note: 'A possible match is never a decision; clearing or confirming it is the user’s, in the match’s review.',
      source: 'The screening run of the file, as compliance reads it in BO-43.',
    }
  },
}

export const COPILOT_READ_TOOLS: Record<string, ReadTool> = {
  summarise_investor_file: summariseInvestorFile,
  cross_check_file: crossCheckFile,
  explain_screening_hit: explainScreeningHit,
}

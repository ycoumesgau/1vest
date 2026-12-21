import type { MessageKey } from '@1vest/i18n'
import type { Audience } from '../core'
import { isText, isTool, type Part, type ToolPart, toolName } from './stream'

/**
 * What a portal draws of one of Claire's answers (INV-90, PAR-70, BO-47; #436), from its parts:
 * the paragraphs of its text, the generated views (`render_view`, filled by `core` from its tools,
 * foundations 11.3) and the source chips (MI-19), each chip derived from a tool the answer called
 * and from what that tool returned: its date, its document and page. The figures of a view are
 * never computed here; they are `core`'s.
 */

// ---------- The views, as `core` fills them (apps/core/src/domain/assistant/view.ts) ----------

export type Unit = 'EUR' | 'percent' | 'units' | 'count' | 'multiple'
export type Dataset =
  | { kind: 'figures'; items: { label: string; value: number; unit: Unit; date?: string | null }[] }
  | {
      kind: 'series'
      unit: Unit
      items: { label: string; value: number; group?: string | null }[]
      asOf?: string | null
      estimate?: boolean
    }
  | {
      kind: 'stack'
      unit: Unit
      categories: string[]
      series: { label: string; values: number[] }[]
    }
  | { kind: 'line'; unit: Unit; label: string; points: { date: string; value: number }[] }
  | { kind: 'table'; columns: string[]; rows: (string | number | null)[][] }
  | {
      kind: 'events'
      items: {
        date: string
        kind: 'capital_call' | 'distribution' | 'subscription' | 'redemption' | 'other'
        label: string
        amount: number | null
      }[]
    }
  | { kind: 'funds'; items: { id: string; code: string; name: string }[] }
  | {
      kind: 'documents'
      items: { id: string; title: string; date: string | null; page?: number | null }[]
    }

export type ComponentType =
  | 'key_figures'
  | 'bar_chart'
  | 'stacked_bars'
  | 'donut'
  | 'treemap'
  | 'line_chart'
  | 'data_table'
  | 'timeline'
  | 'fund_card'
  | 'document_card'

export type ViewComponent = {
  type: ComponentType
  title: string | null
  source: { tool: string; dataset: string }
  data: Dataset
}
export type View = { id: string; title: string; components: ViewComponent[] }

const isView = (v: unknown): v is Omit<View, 'id'> =>
  Boolean(v) &&
  typeof v === 'object' &&
  typeof (v as View).title === 'string' &&
  Array.isArray((v as View).components)

/** The views an answer drew, in order; a refused view (`view_refused`) draws nothing. */
export function viewsOf(parts: Part[]): View[] {
  return parts
    .filter(isTool)
    .filter((p) => toolName(p) === 'render_view' && p.state === 'output-available')
    .flatMap((p) => (isView(p.output) ? [{ id: p.toolCallId, ...p.output }] : []))
}

// ---------- The text ----------

/** A run of an answer's text: plain, or bold (`**…**`). */
export type Run = { text: string; bold?: boolean }
/** A block of an answer: a paragraph, or one item of a list (the kit holds no list yet, #446). */
export type Block = { runs: Run[]; item?: boolean }

const ITEM = /^\s*(?:[-*•]|\d{1,2}[.)])\s+/

function runsOf(text: string): Run[] {
  const runs: Run[] = []
  const pieces = text.split(/(\*\*[^*]+\*\*)/)
  for (const piece of pieces) {
    if (!piece) continue
    if (piece.startsWith('**') && piece.endsWith('**') && piece.length > 4) {
      runs.push({ text: piece.slice(2, -2), bold: true })
    } else runs.push({ text: piece.replace(/\*\*/g, '') })
  }
  return runs
}

/**
 * The paragraphs of an answer: its texts in order, split at blank lines; a line that starts a
 * list item is a block of its own. The model is told to write no markdown but this; whatever
 * else it writes is shown as text, never as markup.
 */
export function blocksOf(parts: Part[]): Block[] {
  const blocks: Block[] = []
  for (const part of parts) {
    if (!isText(part)) continue
    for (const para of part.text.split(/\n\s*\n/)) {
      const lines = para.split('\n')
      let current: string[] = []
      const flush = (item = false) => {
        const text = current
          .map((l) => l.trim())
          .join(' ')
          .trim()
        if (text) blocks.push(item ? { runs: runsOf(text), item: true } : { runs: runsOf(text) })
        current = []
      }
      let inItem = false
      for (const line of lines) {
        if (ITEM.test(line)) {
          flush(inItem)
          current.push(line.replace(ITEM, ''))
          inItem = true
        } else current.push(line)
      }
      flush(inItem)
    }
  }
  return blocks
}

/** The text of a message, plain (a user's question, a conversation's title). */
export const plainOf = (parts: Part[]) =>
  parts
    .filter(isText)
    .map((p) => p.text)
    .join('\n')
    .trim()

// ---------- The sources ----------

export type SourceIcon =
  | 'folder'
  | 'document'
  | 'info'
  | 'check-circle'
  | 'id-card'
  | 'shield-check'
/** A chip, before its words: its text's key and values, where it leads. */
export type Source = {
  icon: SourceIcon
  key: MessageKey
  values: Record<string, string>
  href: string
}

/** The latest of some ISO dates, as `YYYY-MM-DD`; null without any. */
function latest(dates: unknown[]): string | null {
  const days = dates
    .filter((d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d))
    .map((d) => d.slice(0, 10))
    .sort()
  return days.at(-1) ?? null
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const s = (v: unknown) => (typeof v === 'string' ? v : null)
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Where a portal shows a family of facts. */
const PLACES: Record<Audience, Record<string, string>> = {
  investor: {
    portfolio: '/portefeuille',
    operations: '/portefeuille/operations',
    subscriptions: '/souscriptions',
    documents: '/documents',
    document: '/documents/',
    actions: '/',
    funds: '/souscrire',
  },
  partner: {
    portfolio: '/clients',
    operations: '/clients',
    subscriptions: '/souscriptions',
    documents: '/documents',
    actions: '/',
    funds: '/fonds',
    clients: '/clients',
  },
  backoffice: {
    portfolio: '/investisseurs',
    operations: '/operations',
    subscriptions: '/souscriptions',
    documents: '/documents',
    actions: '/',
    funds: '/fonds',
    clients: '/investisseurs',
  },
}

/**
 * The chips of one tool call. A tool whose result names no fact a person can open (a refusal, an
 * empty search) gives none.
 */
function sourcesOfCall(part: ToolPart, audience: Audience, answeredAt: string | null): Source[] {
  if (part.state !== 'output-available') return []
  const out = obj(part.output)
  if ('error' in out) return []
  const place = PLACES[audience]
  const name = toolName(part)
  switch (name) {
    case 'get_portfolio':
    case 'get_positions': {
      const date = latest(
        arr(out.holders).flatMap((h) => arr(obj(h).positions).map((p) => obj(p).figuresAt)),
      )
      const own = audience === 'investor'
      const key = own
        ? date
          ? 'assistant.source.portfolio'
          : 'assistant.source.portfolio.undated'
        : date
          ? 'assistant.source.positions'
          : 'assistant.source.positions.undated'
      return [
        { icon: 'folder', key, values: date ? { date } : {}, href: place.portfolio as string },
      ]
    }
    case 'get_operations':
      return [
        {
          icon: 'folder',
          key: 'assistant.source.operations',
          values: {},
          href: place.operations as string,
        },
      ]
    case 'get_subscription_status':
      return [
        {
          icon: 'folder',
          key: 'assistant.source.subscriptions',
          values: {},
          href: place.subscriptions as string,
        },
      ]
    case 'list_my_actions':
      return [
        answeredAt
          ? {
              icon: 'check-circle',
              key:
                audience === 'backoffice'
                  ? 'assistant.source.worklist'
                  : 'assistant.source.actions',
              values: { date: answeredAt },
              href: place.actions as string,
            }
          : {
              icon: 'check-circle',
              key:
                audience === 'backoffice'
                  ? 'assistant.source.worklist.undated'
                  : 'assistant.source.actions.undated',
              values: {},
              href: place.actions as string,
            },
      ]
    case 'list_documents':
      return [
        {
          icon: 'folder',
          key: 'assistant.source.documents',
          values: {},
          href: place.documents as string,
        },
      ]
    case 'list_clients':
    case 'get_client_summary':
      return place.clients
        ? [{ icon: 'folder', key: 'assistant.source.clients', values: {}, href: place.clients }]
        : []
    case 'get_nav_history': {
      const cls = s(out.shareClass)
      return cls
        ? [
            {
              icon: 'document',
              key: 'assistant.source.nav',
              values: { class: cls },
              href: place.funds as string,
            },
          ]
        : []
    }
    case 'get_fund':
    case 'list_funds':
      return [
        { icon: 'folder', key: 'assistant.source.funds', values: {}, href: place.funds as string },
      ]
    case 'search_fund_documents': {
      const seen = new Set<string>()
      const chips: Source[] = []
      for (const p of arr(out.passages)) {
        const passage = obj(p)
        const id = s(passage.documentId)
        const title = s(passage.document)
        if (!id || !title || seen.has(id)) continue
        seen.add(id)
        const page = n(passage.page)
        const href = place.document ? `${place.document}${id}` : (place.documents as string)
        chips.push(
          page === null
            ? { icon: 'document', key: 'assistant.source.document', values: { title }, href }
            : {
                icon: 'document',
                key: 'assistant.source.document.page',
                values: { title, page: String(page) },
                href,
              },
        )
      }
      return chips.slice(0, 6)
    }
    case 'get_look_through': {
      const chips: Source[] = []
      for (const f of arr(out.funds)) {
        const fund = obj(f)
        const report = obj(fund.report)
        const title = s(report.document)
        const date = s(report.asOf)
        if (!title || !date) continue
        // The report itself where the portal has a page for one document, else the list.
        const doc = s(report.documentId)
        const href = doc && place.document ? `${place.document}${doc}` : (place.documents as string)
        const page = arr(fund.companies)
          .map((c) => n(obj(c).page))
          .find((p) => p !== null)
        chips.push(
          page === undefined || page === null
            ? {
                icon: 'document',
                key: 'assistant.source.report',
                values: { title, date },
                href,
              }
            : {
                icon: 'document',
                key: 'assistant.source.report.page',
                values: { title, date, page: String(page) },
                href,
              },
        )
      }
      return chips.slice(0, 6)
    }
    case 'explain_term': {
      // The lexicon's entry: its words are `core`'s (« Lexique, « DPI » »). It opens its own
      // published source when it has one; the lexicon's sheet has no address to link to.
      const label = s(out.source)
      const url = s(obj(out.publishedSource).url)
      return out.inLexicon === true && label && url && /^https:\/\//.test(url)
        ? [{ icon: 'info', key: 'assistant.source.raw', values: { text: label }, href: url }]
        : []
    }
    // BO-46: the pieces the copilot read, each opening beside its fields (BO-41's « Pièces »),
    // and the match it explained, opening its review (BO-43). Back office only.
    case 'summarise_investor_file':
    case 'cross_check_file': {
      const file = s(out.fileId)
      if (audience !== 'backoffice' || !file) return []
      const named =
        name === 'summarise_investor_file'
          ? arr(out.pieces)
          : [...arr(out.inconsistencies), ...arr(out.expired), ...arr(out.expiring)]
      return named.flatMap((p) => {
        const piece = obj(p)
        const id = s(piece.pieceId)
        const label = s(piece.kindLabel)
        if (!id || !label) return []
        const identity = /identity/.test(s(piece.kind) ?? '') || /identit/i.test(label)
        return [
          {
            icon: identity ? 'id-card' : 'document',
            key: 'assistant.source.raw',
            values: { text: label },
            href: `/conformite/dossiers/${file}?onglet=pieces&piece=${id}`,
          } satisfies Source,
        ]
      })
    }
    // PAR-70 state 5: the dated facts the meeting pack it prepared was assembled from.
    case 'prepare_meeting_pack': {
      // Each chip opens where PAR-70's frame sends it: the client's page (or the household's) for
      // the positions and the file, the fund's page for its report.
      if (audience !== 'partner') return []
      const sources = obj(out.sources)
      const whom = obj(out.for)
      const id = s(whom.id)
      const own =
        id && UUID.test(id)
          ? whom.kind === 'household'
            ? `/clients/foyers/${id}`
            : `/clients/${id}`
          : (place.clients as string)
      const chips: Source[] = []
      const date = s(sources.positionsAt)
      if (date) {
        chips.push({
          icon: 'folder',
          key: 'assistant.source.positions',
          values: { date },
          href: own,
        })
      }
      for (const r of arr(sources.reports).slice(0, 3)) {
        const fund = s(obj(r).fund)
        const fundId = s(obj(r).fundId)
        const at = s(obj(r).date)
        if (!fund || !at || !fundId || !UUID.test(fundId)) continue
        chips.push({
          icon: 'folder',
          key: 'assistant.source.fund_report',
          values: { fund, date: at },
          href: `/fonds/${fundId}`,
        })
      }
      const approved = s(sources.fileApprovedOn)
      if (approved) {
        chips.push({
          icon: 'folder',
          key: 'assistant.source.file',
          values: { date: approved },
          href: own,
        })
      }
      return chips
    }
    case 'explain_screening_hit': {
      const file = s(out.fileId)
      if (audience !== 'backoffice' || !file) return []
      return arr(out.matches).flatMap((m) => {
        const hit = s(obj(m).hitId)
        return hit
          ? [
              {
                icon: 'shield-check',
                key: 'assistant.source.hit',
                values: {},
                href: `/conformite/correspondances/${hit}?dossier=${file}`,
              } satisfies Source,
            ]
          : []
      })
    }
    default:
      return []
  }
}

/** The chips of an answer, in the order its tools were called, each once. */
export function sourcesOf(
  parts: Part[],
  audience: Audience,
  answeredAt: string | null = null,
): Source[] {
  const all = parts.filter(isTool).flatMap((p) => sourcesOfCall(p, audience, answeredAt))
  const seen = new Set<string>()
  return all.filter((chip) => {
    const id = `${chip.key}|${JSON.stringify(chip.values)}|${chip.href}`
    if (seen.has(id)) return false
    seen.add(id)
    return true
  })
}

// ---------- What an answer offers next (#448) ----------

/** « Ouvrir … » under an answer: the button's words and where it leads. */
export type Offer = { key: MessageKey; href: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The back office's subscriptions list (BO-20), by `core`'s filter, as its address reads it. */
const BO_SUBSCRIPTIONS: Record<string, string> = {
  in_progress: '/souscriptions',
  to_check: '/souscriptions?statut=under_review',
  awaiting_onevest: '/souscriptions?onevest=1',
  mine: '/souscriptions?pour=moi',
  all: '/souscriptions?statut=tous',
}

/**
 * Each portal's screens that `open_screen` offers (`core`'s `SCREENS`), as routes: those that take
 * an id, with it. A screen the portal has not built yet (the investor's look-through, the back
 * office's fund sheet) has no route: no button is drawn.
 */
const SCREEN_ROUTES: Record<Audience, Record<string, (id: string | null) => string | null>> = {
  investor: {
    portfolio: () => '/portefeuille',
    operations: () => '/portefeuille/operations',
    documents: () => '/documents',
    subscription: (id) => (id ? `/souscriptions/${id}` : null),
    fund: (id) => (id ? `/souscrire/fonds/${id}` : null),
  },
  partner: {
    client: (id) => (id ? `/clients/${id}` : null),
    household: (id) => (id ? `/clients/foyers/${id}` : null),
    subscriptions: () => '/souscriptions',
    fund: (id) => (id ? `/fonds/${id}` : null),
    meeting_pack: (id) => (id ? `/rendez-vous/${id}` : null),
  },
  backoffice: {
    worklist: () => '/',
    subscription: (id) => (id ? `/souscriptions/${id}` : null),
    investor: (id) => (id ? `/investisseurs/${id}` : null),
  },
}

/**
 * The screens an answer offers (`open_screen`, and the pack `prepare_meeting_pack` prepared), each
 * once, in order: only a target `core` checked
 * under the session's rights (a refusal draws nothing), and only one this portal has built.
 */
export function offersOf(parts: Part[], audience: Audience): Offer[] {
  const out: Offer[] = []
  for (const p of parts.filter(isTool)) {
    // A meeting pack the answer prepared (PAR-70) is offered as `open_screen` offers a screen.
    const name = toolName(p)
    if (name !== 'open_screen' && name !== 'prepare_meeting_pack') continue
    if (p.state !== 'output-available') continue
    const target = obj(p.output)
    const screen = s(target.screen)
    if (!screen || 'error' in target) continue
    const id = s(target.id)
    if (id !== null && !UUID.test(id)) continue
    const href =
      audience === 'backoffice' && screen === 'subscriptions'
        ? Object.hasOwn(BO_SUBSCRIPTIONS, s(target.filter) ?? 'in_progress')
          ? (BO_SUBSCRIPTIONS[s(target.filter) ?? 'in_progress'] ?? null)
          : null
        : Object.hasOwn(SCREEN_ROUTES[audience], screen)
          ? (SCREEN_ROUTES[audience][screen]?.(id) ?? null)
          : null
    if (!href || out.some((o) => o.href === href)) continue
    out.push({ key: `assistant.open.${audience}.${screen}` as MessageKey, href })
  }
  // « Un ou deux boutons » (D0 v103 ChatPanel).
  return out.slice(0, 2)
}

/** The questions an answer suggests to ask next (`suggest_follow_ups`), at most three. */
export function followUpsOf(parts: Part[]): string[] {
  const out: string[] = []
  for (const p of parts.filter(isTool)) {
    if (toolName(p) !== 'suggest_follow_ups' || p.state !== 'output-available') continue
    for (const q of arr(obj(p.output).questions)) {
      const text = s(q)?.trim()
      if (text && !out.includes(text)) out.push(text)
    }
  }
  return out.slice(0, 3)
}

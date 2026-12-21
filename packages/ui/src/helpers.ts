// Pure helpers: the layout of the charts and the ownership graph, and the file filter of
// FileDrop. No 'use client' here, so a server component can call them; the client modules
// import them from this file.
import type { ReactNode } from 'react'
import type { IconName } from './icons'

/** The data colours of the tokens (`--data-1` to `--data-6`): a chart's series cycle through them. */
export const DATA_COLOURS = 6

export type Cell = { r1: number; c1: number; r2: number; c2: number }

/** The lines and columns of `.iv-treemap` (D0's sheet). */
const TREEMAP_GRID = 12

/**
 * Splits `cells` grid lines between weights in proportion, each part one line at least, the
 * rounding left to the largest remainders: the parts always add up to the whole.
 */
function allot(weights: number[], cells: number): number[] {
  const free = cells - weights.length
  const sum = weights.reduce((s, w) => s + w, 0) || 1
  const exact = weights.map((w) => (w / sum) * free)
  const out = exact.map((e) => 1 + Math.floor(e))
  let left = cells - out.reduce((s, n) => s + n, 0)
  const order = exact
    .map((e, i) => ({ i, r: e - Math.floor(e) }))
    .sort((a, b) => b.r - a.r || a.i - b.i)
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--)
    out[(order[k] as { i: number }).i] = (out[(order[k] as { i: number }).i] as number) + 1
  return out
}

/**
 * Lays the shares out on the 12 × 12 grid of `.iv-treemap`, in reading order (the owner,
 * 8 December 2026: largest first, top left, then to the right and down): the list, largest
 * first, fills rows across the rectangle, a share joining the row while that keeps the row's
 * tiles closer to squares (in real proportions); the rows then take grid lines by their sums,
 * and each tile its columns by its value, one line at least, so no tile overlaps another.
 */
export function treemapAreas(values: number[], aspect: number): Cell[] {
  const out: Cell[] = new Array(values.length)
  if (values.length === 0) return out
  const items = values.map((v, i) => ({ v: Math.max(v, 0.0001), i })).sort((a, b) => b.v - a.v)
  const total = items.reduce((s, it) => s + it.v, 0)
  // The rectangle is `aspect` wide and 1 high; a row of sum s across it is s / total high.
  const worst = (row: number[]) => {
    const s = row.reduce((a, b) => a + b, 0)
    const h = s / total
    return Math.max(
      ...row.map((v) => {
        const w = (v / s) * aspect
        return Math.max(w / h, h / w)
      }),
    )
  }
  const rows: { v: number; i: number }[][] = []
  let row: { v: number; i: number }[] = []
  for (const it of items) {
    const next = [...row, it]
    if (
      row.length === 0 ||
      (row.length < TREEMAP_GRID && worst(next.map((x) => x.v)) <= worst(row.map((x) => x.v)))
    ) {
      row = next
    } else {
      rows.push(row)
      row = [it]
    }
  }
  rows.push(row)
  // More rows than grid lines (many small shares): the list, still in order, in even rows.
  if (rows.length > TREEMAP_GRID) {
    const per = Math.ceil(items.length / TREEMAP_GRID)
    rows.length = 0
    for (let k = 0; k < items.length; k += per) rows.push(items.slice(k, k + per))
  }
  const heights = allot(
    rows.map((r) => r.reduce((s, it) => s + it.v, 0)),
    TREEMAP_GRID,
  )
  let r1 = 1
  rows.forEach((r, k) => {
    const r2 = r1 + (heights[k] as number)
    const widths = allot(
      r.map((it) => it.v),
      TREEMAP_GRID,
    )
    let c1 = 1
    r.forEach((it, j) => {
      const c2 = c1 + (widths[j] as number)
      out[it.i] = { c1, r1, c2, r2 }
      c1 = c2
    })
    r1 = r2
  })
  return out
}

/** Three or four round ticks covering [min, max]. */
export function niceTicks(min: number, max: number, count = 3): number[] {
  const range = max - min || Math.abs(max) || 1
  const raw = range / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag
  const out: number[] = []
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step)
    out.push(Number(v.toFixed(10)))
  return out
}

// ---------- OwnershipGraph ----------

export type GraphNode = {
  id: string
  name: string
  kind: { icon: IconName; label: string }
  /** Row from the top: a holder sits above what it holds. */
  level: number
  /**
   * `sub`: a subscription, in the reading of a person's or a group's links (D0 v49); `ext`: an
   * intermediary or an outside adviser, dashed (D3 v174 `BO-32-graphe`).
   */
  state?: 'validated' | 'proposed' | 'ubo' | 'subject' | 'incomplete' | 'sub' | 'ext'
  /** « Bénéficiaire effectif », « Candidate, à confirmer », « Lyon, France », « Fonds reçus ». */
  flag?: ReactNode
  /**
   * Whether the assistant proposed a `proposed` node, which then carries « IA »: true unless
   * told otherwise (a person declared it, no reading did).
   */
  ai?: boolean
  /** The reading of links: the node opens the sheet of what it shows (`a.iv-node`). */
  href?: string
}

export type GraphEdge = {
  from: string
  to: string
  /** « Capital 80 % », « Usufruit 60 % ». */
  label: string
  state?: 'validated' | 'proposed' | 'ubo'
}

const NODE_W = 184
const NODE_H = 80
const GAP_X = 74
/** Two nodes of one row joined by a link: room for its label between them (« Administrateur de
 * l’équipe » on BO-32's graph). */
const GAP_LINKED = 200
const ROW = 158
const PAD_Y = 24

type Placed = GraphNode & { x: number; y: number }

/** Places the nodes row by row, each row centred, and draws orthogonal edges between them. */
export function layoutGraph(nodes: GraphNode[], edges: GraphEdge[]) {
  const levels = Math.max(0, ...nodes.map((node) => node.level)) + 1
  const levelOf = new Map(nodes.map((node) => [node.id, node.level]))
  const rows = Array.from({ length: levels }, (_, l) => {
    const row = nodes.filter((node) => node.level === l)
    const linked = edges.some((e) => levelOf.get(e.from) === l && levelOf.get(e.to) === l)
    const gap = linked ? GAP_LINKED : GAP_X
    return { row, gap, total: row.length * NODE_W + Math.max(0, row.length - 1) * gap }
  })
  const width = Math.max(780, ...rows.map((r) => r.total + 80))
  const height = PAD_Y * 2 + (levels - 1) * ROW + NODE_H
  const placed = new Map<string, Placed>()
  rows.forEach(({ row, gap, total }, l) => {
    row.forEach((node, i) => {
      placed.set(node.id, {
        ...node,
        x: (width - total) / 2 + i * (NODE_W + gap),
        y: PAD_Y + l * ROW,
      })
    })
  })
  const lines = edges.flatMap((edge) => {
    const a = placed.get(edge.from)
    const b = placed.get(edge.to)
    if (!a || !b) return []
    // Two nodes of one row (a person beside the entity it signs for): a level line between the
    // sides that face each other, its label halfway.
    if (a.level === b.level) {
      const [l, r] = a.x < b.x ? [a, b] : [b, a]
      const y = a.y + NODE_H / 2
      const xs = l.x + NODE_W
      return [{ edge, d: `M${xs} ${y} H${r.x}`, labelAt: { x: (xs + r.x) / 2, y } }]
    }
    const x1 = a.x + NODE_W / 2
    const y1 = a.y + NODE_H
    if (b.level - a.level <= 1) {
      const incoming = edges
        .filter((e) => e.to === edge.to && placed.get(e.from)?.level === b.level - 1)
        .map((e) => placed.get(e.from) as Placed)
        .sort((p, q) => p.x - q.x)
      const i = incoming.findIndex((p) => p.id === a.id)
      const x2 = b.x + NODE_W / 2 + (i - (incoming.length - 1) / 2) * 28
      // Each holder of a row runs its links at its own height, so two holders' children are
      // not joined by one line (BO-32's graph: each entity to its own people and subscriptions).
      const holders = [
        ...new Set(
          edges
            .map((e) => placed.get(e.from) as Placed | undefined)
            .filter((p): p is Placed => p?.level === a.level)
            .filter((p) =>
              edges.some((e) => e.from === p.id && placed.get(e.to)?.level === b.level),
            )
            .map((p) => p.x),
        ),
      ].sort((p, q) => p - q)
      const k = holders.indexOf(a.x)
      const mid =
        y1 + (b.y - y1) / 2 + (holders.length > 1 ? (k - (holders.length - 1) / 2) * 18 : 0)
      return [
        {
          edge,
          d: x1 === x2 ? `M${x1} ${y1} V${b.y}` : `M${x1} ${y1} V${mid} H${x2} V${b.y}`,
          // A straight link: its label on the run below the holder's line, clear of both.
          labelAt: x1 === x2 ? { x: x1, y: (mid + b.y) / 2 } : { x: (x1 + x2) / 2, y: mid },
        },
      ]
    }
    // A link that skips a row runs down the holder's side, then into the side of the held.
    const left = x1 < b.x + NODE_W / 2
    const xs = a.x + (left ? 52 : NODE_W - 52)
    const ye = b.y + NODE_H / 2
    const xe = left ? b.x : b.x + NODE_W
    return [{ edge, d: `M${xs} ${y1} V${ye} H${xe}`, labelAt: { x: xs, y: (y1 + ye) / 2 } }]
  })
  return { width, height, placed: [...placed.values()], lines }
}

// ---------- FileDrop ----------

/**
 * Whether a file matches an `accept` list (`.pdf,image/*,application/pdf`), as the file picker
 * applies it. A drop does not apply it, so FileDrop filters with this. `core` checks the type and
 * the size again: this only spares the person a refused upload.
 */
export function acceptsFile(file: { name: string; type: string }, accept?: string): boolean {
  if (!accept?.trim()) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)
    .some((part) =>
      part.startsWith('.')
        ? name.endsWith(part)
        : part.endsWith('/*')
          ? type.startsWith(part.slice(0, -1))
          : type === part,
    )
}

/** The dropped files FileDrop hands on: those `accept` lets through, and one only unless `multiple`. */
export function droppedFiles<T extends { name: string; type: string; size?: number }>(
  files: T[],
  accept?: string,
  multiple?: boolean,
  maxBytes?: number,
): { kept: T[]; refused: number } {
  const matching = files.filter(
    (file) =>
      acceptsFile(file, accept) &&
      (maxBytes === undefined || file.size === undefined || file.size <= maxBytes),
  )
  const kept = multiple ? matching : matching.slice(0, 1)
  return { kept, refused: files.length - kept.length }
}

// ---------- OtpField ----------

/**
 * What a box of OtpField holds after an input, and the box to focus. The code fills the boxes
 * from the left, so no digit ever changes box:
 * - a digit typed into a filled box replaces it (the box briefly holds the old and the new one);
 * - a whole code typed or autofilled into one box (one-time-code, a keyboard suggestion) fills
 *   the boxes from there;
 * - a digit typed past the end of the code lands at its end;
 * - a box emptied without Backspace (a cut) empties the boxes after it as well.
 */
export function otpTyped(
  value: string,
  index: number,
  typed: string,
  length: number,
): { value: string; focus: number } {
  let clean = typed.replace(/\D/g, '')
  const before = value[index]
  if (before && clean.length === 2 && clean.includes(before))
    clean = clean.startsWith(before) ? clean.slice(1) : clean.slice(0, 1)
  const at = Math.min(index, value.length)
  const last = length - 1
  if (clean.length > 1) {
    const next = `${value.slice(0, at)}${clean}`.slice(0, length)
    return { value: next, focus: Math.min(next.length, last) }
  }
  if (!clean) return { value: value.slice(0, at), focus: at }
  return {
    value: `${value.slice(0, at)}${clean}${value.slice(at + 1)}`.slice(0, length),
    focus: Math.min(at + 1, last),
  }
}

/**
 * The side menu's state at a width (D0 v14 and v17, SideNav and WebShell). From 840 px the
 * person's stored choice wins, and with none the menu is folded under 1200 px. Under 840 px the
 * menu is a drawer that the « Menu » button of the top bar opens: no folded form there, so the
 * stored choice is kept for a wider window.
 */
export function sideNavState({
  stored,
  narrow,
  drawer,
}: {
  stored: boolean | undefined
  narrow: boolean
  drawer: boolean
}): { drawer: boolean; collapsed: boolean } {
  if (drawer) return { drawer: true, collapsed: false }
  return { drawer: false, collapsed: stored ?? narrow }
}

/**
 * Where a folded side menu's tooltip goes, fixed to the window: beside the entry, 8 px from it,
 * centred on it (the sheet moves it up by half its height). In a right-to-left page the start
 * edge is the right one, so the distance is measured from the window's right edge.
 */
export function sideNavTip(
  entry: { top: number; height: number; left: number; right: number },
  rtl: boolean,
  windowWidth: number,
): { x: number; y: number } {
  return {
    x: rtl ? windowWidth - entry.left + 8 : entry.right + 8,
    y: entry.top + entry.height / 2,
  }
}

/**
 * Tab inside an open drawer (D0 v17): from the last stop Tab goes back to the first, and from the
 * first Shift+Tab goes to the last. Returns the stop to focus, or undefined to let Tab move on.
 */
export function tabLoop(index: number, count: number, shift: boolean): number | undefined {
  if (count === 0) return undefined
  if (shift && index <= 0) return count - 1
  if (!shift && index === count - 1) return 0
  return undefined
}

/** Who holds `inert` on an element, counted, and whether the kit set it (it was absent then). */
const inertClaims = new Map<Element, { count: number; set: boolean }>()

/**
 * Makes an element `inert` for one owner (the drawer, a modal) until the returned function lets
 * it go. The kit's owners share the count, so one that lets go never frees an element another
 * still holds, in whatever order they close; an element the page had made inert itself before
 * the first claim is left as it is.
 */
export function claimInert(node: Element): () => void {
  let claim = inertClaims.get(node)
  if (!claim) {
    claim = { count: 0, set: !node.hasAttribute('inert') }
    inertClaims.set(node, claim)
  }
  claim.count += 1
  if (claim.set) node.setAttribute('inert', '')
  const held = claim
  let done = false
  return () => {
    if (done) return
    done = true
    held.count -= 1
    if (held.count > 0) return
    inertClaims.delete(node)
    if (held.set) node.removeAttribute('inert')
  }
}

/**
 * What Tab reaches inside a dialog, before what is not drawn is left out: links, enabled
 * controls, `summary` and `tabindex` 0 or more; never an element taken out with `tabindex="-1"`.
 */
export const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]',
]
  .map((selector) => `${selector}:not([tabindex="-1"])`)
  .join(', ')

/**
 * The widths of CollapsibleWebShell, in the sheet's notation (`.98`, so that a fractional width
 * between 839 and 840 px is on one side for the script and the stylesheet alike): folded by
 * default under 1200 px, a drawer under 840 px. kit.css writes the same drawer query.
 */
export const sideNavMedia = {
  narrow: '(max-width: 1199.98px)',
  drawer: '(max-width: 839.98px)',
} as const

/** Under 1 024 px the help leaves the page for a Dialog, under 600 px for a sheet (D0 v27). */
export const helpDialogMedia = '(max-width: 1023.98px)'

/** Under 600 px a wide Dialog becomes a full-screen BottomSheet (D0 v23, Dialog). */
export const dialogSheetMedia = '(max-width: 599.98px)'

/**
 * A key in the open drawer (D0 v17): Escape closes it, unless a menu inside it is open (that
 * menu's own Escape closes it first); Tab loops between the first and the last stop.
 */
export function drawerKey(
  key: string,
  shift: boolean,
  { index, count, menuOpen }: { index: number; count: number; menuOpen: boolean },
): 'close' | { focus: number } | undefined {
  if (key === 'Escape') return menuOpen ? undefined : 'close'
  if (key !== 'Tab') return undefined
  const next = tabLoop(index, count, shift)
  return next === undefined ? undefined : { focus: next }
}

/**
 * A figure rolling to its value (D0 MI-10, FeeBar): the value at `progress` (0 to 1) on the way
 * from `from` to `to`, decelerating as `easing-standard` does, rounded to the cent so that every
 * frame shows an amount that can be read.
 */
export function rollValue(from: number, to: number, progress: number): number {
  const p = Math.min(1, Math.max(0, progress))
  const eased = 1 - (1 - p) ** 3
  return p === 1 ? to : Math.round((from + (to - from) * eased) * 100) / 100
}

/** The decimals a rate is written with: « 4 % », « 2,5 % », « 2,25 % » (two at most). */
export function rateDecimals(rate: number): number {
  const text = String(rate)
  const dot = text.indexOf('.')
  return dot < 0 ? 0 : Math.min(2, text.length - dot - 1)
}

/**
 * The share of an amount in the top of a declared band, as ConcentrationGauge writes it: whole
 * percent, unless rounding would hide that the threshold is passed. Over it, the share is never
 * written at or under the threshold: 10,4 % is not « 10 % », and 10,003 % is raised to « 10,1 % »,
 * never rounded down to « 10,0 % ». `shown` is what is written, and what the fill draws.
 */
export function concentration(amount: number, base: number, threshold: number) {
  const share = base > 0 ? (amount * 100) / base : 0
  const over = share > threshold
  const whole = Math.round(share)
  const decimals = over && whole <= threshold ? 1 : 0
  const shown = decimals === 1 ? Math.max(Math.round(share * 10) / 10, threshold + 0.1) : whole
  return { share, shown, over, decimals, fill: Math.min(100, (shown / (threshold * 3)) * 100) }
}

/**
 * A sum of money in cents, rounded half away from zero on what was meant, not on the float:
 * 45 150 × 1,15 is 51 922,499… in binary, and is 51 922,5 cents, so 519,23 €.
 */
export function roundCents(cents: number): number {
  return Math.round(Number(cents.toPrecision(15)))
}

/** The class of a FieldGrid's child that takes both columns (`.iv-fieldgrid__wide`, D0 v39). */
export const fieldGridWide = 'iv-fieldgrid__wide'

/** The initials of a name, two at most (« Grégoire Aubertin-Lesueur » gives « GA »): Avatar. */
export const initials = (name: string): string =>
  name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')

// ---------- MonthCalendar (D0 v50) ----------

/** A day of the month at noon UTC: no time zone moves it to the day before. */
export const monthDay = (year: number, month: number, day: number) =>
  new Date(Date.UTC(year, month - 1, day, 12))

const isoDay = (date: Date) => date.toISOString().slice(0, 10)

/** `YYYY-MM` of the month before or after. */
export const monthShift = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return isoDay(monthDay(y, m + by, 1)).slice(0, 7)
}

/**
 * The weeks of a month, Monday first: each day with its date and whether it is of the month.
 */
export function monthWeeks(month: string) {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const first = monthDay(y, m, 1)
  const lead = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const count = Math.ceil((lead + days) / 7) * 7
  const weeks: { date: string; day: number; out: boolean }[][] = []
  for (let i = 0; i < count; i++) {
    const date = monthDay(y, m, 1 - lead + i)
    if (i % 7 === 0) weeks.push([])
    weeks[weeks.length - 1]?.push({
      date: isoDay(date),
      day: date.getUTCDate(),
      out: date.getUTCMonth() !== m - 1,
    })
  }
  return weeks
}

/**
 * The day of a date, as `YYYY-MM-DD`: a calendar date as it is, a date-time (with its offset)
 * as the day it falls on in Paris, where the kit reads every date.
 */
export const parisDay = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date
    : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date(date))

/**
 * A text without its accents and capitals, for a search that ignores both (D0 v53); « œ » and
 * « æ » read as « oe » and « ae », so « coeur » finds « cœur ».
 */
const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')

/**
 * Where a search first occurs in a text, accents and capitals ignored (D0 v53): the text cut in
 * three, the match kept as written, or `undefined` when it does not occur. Each character is
 * folded on its own, so the cut falls between characters of the original text: never inside a
 * character written as two code units (an emoji) or folded to two letters (« œ »), and an accent
 * written apart from its letter stays with it.
 */
export function firstMatch(
  text: string,
  query: string,
): { before: string; match: string; after: string } | undefined {
  const wanted = fold(query.trim())
  if (!wanted) return undefined
  // The folded text, and for each of its code units the start and the end of the original
  // character it came from (« œ » gives two units, one character). A character that folds to
  // nothing (an accent written apart) adds no unit.
  let folded = ''
  const from: number[] = []
  const until: number[] = []
  let at = 0
  for (const char of text) {
    const piece = fold(char)
    folded += piece
    for (let unit = 0; unit < piece.length; unit += 1) {
      from.push(at)
      until.push(at + char.length)
    }
    at += char.length
  }
  const start = folded.indexOf(wanted)
  if (start < 0) return undefined
  const begin = from[start] ?? 0
  // The match ends after the character that holds its last unit, even when the search stops
  // inside it (« co » in « cœur »), and after any accent written apart from it.
  let end = until[start + wanted.length - 1] ?? text.length
  for (const char of text.slice(end)) {
    if (fold(char)) break
    end += char.length
  }
  return { before: text.slice(0, begin), match: text.slice(begin, end), after: text.slice(end) }
}

/**
 * The glossary's search (D0 v53): the terms whose name holds the letters typed, then those whose
 * definition does, accents and capitals ignored, each group in the glossary's order.
 */
export function searchGlossary<T extends { term: string; definition: string }>(
  terms: readonly T[],
  query: string,
): T[] {
  if (!fold(query.trim())) return [...terms]
  const byName = terms.filter((entry) => firstMatch(entry.term, query))
  const byText = terms.filter(
    (entry) => !byName.includes(entry) && firstMatch(entry.definition, query),
  )
  return [...byName, ...byText]
}

// ---------- RowPanel, SideBySide ----------

/**
 * What takes the arrows for itself: a field, a choice, a list. Out of these, ↑ and ↓ (or ← and
 * →) go to the neighbour (D0 v58).
 */
export const arrowsOwner =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="radio"], [role="slider"], [role="spinbutton"], [role="listbox"], [role="combobox"], [role="tab"], [role="menu"]'

/** Where a key types: a text field, a list, an editable block. Out of these, a key may be a shortcut. */
export const typingOwner =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/**
 * A RowPanel's question about an unsaved entry, held for the screen: RowPanel fills it while
 * open. A move the screen makes itself (a click on another row of the table) goes through it.
 */
export type RowGuard = { current: ((go: () => void) => void) | null }

/** Runs `go` once RowPanel's question allows it, or at once when no panel holds the guard. */
export function throughGuard(guard: RowGuard, go: () => void) {
  if (guard.current) guard.current(go)
  else go()
}

/**
 * Whether a key is free for a shortcut of a panel, a comparison or a viewer, heard on the
 * document: not used already (an inner control called `preventDefault`), not the browser's or
 * the system's (Ctrl, ⌘ or Alt held: Alt+← is « Retour »), and not a control's own: Escape in a
 * search field that holds text empties it first, an arrow in a field or a choice moves in it, any
 * other key in a field types.
 */
export function freeKey(event: {
  key: string
  defaultPrevented: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  target: EventTarget | null
}): boolean {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false
  const target =
    event.target && typeof (event.target as Element).closest === 'function'
      ? (event.target as Element)
      : null
  if (!target) return true
  if (event.key === 'Escape') {
    const field = target as HTMLInputElement
    return !(target.tagName === 'INPUT' && field.type === 'search' && field.value !== '')
  }
  if (event.key.startsWith('Arrow')) return !target.closest(arrowsOwner)
  return !target.closest(typingOwner)
}

// Select's combobox is a field; the hidden select under it, which holds its value, is not.
const fields =
  ':is(input:not([type="hidden"]), select:not(.iv-selectbox__native), textarea, [role="combobox"]:not([aria-disabled="true"])):not(:disabled)'

/**
 * What takes the focus as a form panel opens (D0 v72): its first field that can take it (not
 * hidden, not disabled); in a group of radios, the one that is checked, as the browser's Tab
 * would. Its title when it has no field.
 */
export function firstField(panel: HTMLElement): HTMLElement | null {
  const field = panel.querySelector<HTMLElement>(`.iv-sidepanel__body ${fields}`)
  if (field instanceof HTMLInputElement && field.type === 'radio' && field.name && !field.checked) {
    const group = panel.querySelectorAll<HTMLInputElement>(
      '.iv-sidepanel__body input[type="radio"]:checked:not(:disabled)',
    )
    const checked = Array.from(group).find((radio) => radio.name === field.name)
    if (checked) return checked
  }
  return field ?? panel.querySelector<HTMLElement>('.iv-sidepanel__title')
}

/** A count, whole, or none: zero, a negative, infinity or not a number counts nothing. */
export const counted = (n: number | undefined) =>
  n !== undefined && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0

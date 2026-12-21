'use client'

import { type Locale, t } from '@1vest/i18n'
import { Button, Icon, TextButton } from '@1vest/ui'
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'

/**
 * The automatic reading of a piece in the file's rail (« Pièce d'abord », foundations 11.1,
 * rule 3; D1 `Identite`, `IdentiteChamps`, `Coordonnees`, `Banque`): the piece dropped is read by
 * `core` within the day's share of readings, and each value read is proposed on its field, never
 * written alone. Accepted, it goes into the block; typed over, it is hers, and the field says what
 * the piece gave; « Annuler » takes an accepted value back to its proposal. A field the piece did
 * not give says so while it is empty. What was read is kept for the tab's life (`sessionStorage`),
 * so that coming back to the step does not read the piece again.
 */

/** What became of a value read: proposed, accepted as read, or typed over. */
export type Fate = 'proposed' | 'accepted' | 'corrected'

/** A reading's answer: the values it gives, as the block keeps them, and how many. */
export type ReadAnswer<K extends string> =
  | { ok: true; values: Partial<Record<K, string>>; count: number }
  | { ok: false }

/** `idle` before any piece; `reading`; `read` with values proposed; `unread`; `typing`, her choice. */
export type ReadStatus = 'idle' | 'reading' | 'read' | 'unread' | 'typing'

type Kept<K extends string> = {
  /** The pieces read, each with how many values it gave. */
  counts: Record<string, number>
  read: Partial<Record<K, string>>
  /** The piece each value was read on, for #335 (`readingOf`). */
  from: Partial<Record<K, string>>
  fate: Partial<Record<K, Fate>>
  status: ReadStatus
}

const empty = <K extends string>(): Kept<K> => ({
  counts: {},
  read: {},
  from: {},
  fate: {},
  status: 'idle',
})

const storeKey = (store: string) => `inv-read:${store}`

/** A reading of the step is kept for the tab (`sessionStorage`): the page need not read again. */
export function hasKeptReading(store: string): boolean {
  try {
    return typeof window !== 'undefined' && window.sessionStorage.getItem(storeKey(store)) !== null
  } catch {
    return false
  }
}

function load<K extends string>(store: string, pieces: readonly string[]): Kept<K> {
  if (typeof window === 'undefined') return empty()
  try {
    const raw = window.sessionStorage.getItem(storeKey(store))
    const kept = raw ? (JSON.parse(raw) as Kept<K>) : null
    // Only the reading of pieces the block still names: another piece is another reading.
    if (!kept || typeof kept.counts !== 'object' || kept.status === 'reading') return empty()
    const read = Object.keys(kept.counts)
    return read.length > 0 && read.every((id) => pieces.includes(id)) ? kept : empty()
  } catch {
    return empty()
  }
}

/**
 * The reading of a step's pieces. `store` names the step in its file (`{fileId}:identity`);
 * `pieces` are the pieces its block names now.
 */
export function useReading<K extends string>(store: string, pieces: readonly (string | null)[]) {
  const named = pieces.filter((p): p is string => typeof p === 'string')
  const [kept, setKept] = useState<Kept<K>>(empty)
  const latest = useRef(kept)
  latest.current = kept
  // The reading waited for, by piece: a reading that comes back for a piece since removed, or
  // after « saisir moi-même », is dropped.
  const waiting = useRef(new Set<string>())

  // Read after the first render: the server's page has no `sessionStorage`.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, on the pieces first named.
  useEffect(() => {
    const found = load<K>(store, named)
    if (found.status !== 'idle') setKept(found)
  }, [store])

  const put = useCallback(
    (next: Kept<K>) => {
      latest.current = next
      setKept(next)
      try {
        if (next.status === 'idle') window.sessionStorage.removeItem(storeKey(store))
        else window.sessionStorage.setItem(storeKey(store), JSON.stringify(next))
      } catch {
        // A full or refused storage only costs a reading again.
      }
    },
    [store],
  )

  /**
   * Reads a piece just filed. `fresh`: a new piece in place of the read ones (the front of
   * another card), nothing of their reading kept; otherwise its values add to the others' (the
   * back of a card), a value already proposed or settled staying as it is.
   */
  const start = useCallback(
    (documentId: string, run: () => Promise<ReadAnswer<K>>, fresh = true) => {
      if (fresh) waiting.current.clear()
      waiting.current.add(documentId)
      const base = fresh ? empty<K>() : latest.current
      put({ ...base, status: 'reading' })
      void run()
        .catch((): ReadAnswer<K> => ({ ok: false }))
        .then((answer) => {
          if (!waiting.current.delete(documentId)) return
          const now = latest.current
          const next: Kept<K> = {
            ...now,
            // -1: the reading did not happen (the day's share spent, the engine away).
            counts: { ...now.counts, [documentId]: answer.ok ? answer.count : -1 },
            read: { ...now.read },
            from: { ...now.from },
            fate: { ...now.fate },
          }
          if (answer.ok) {
            for (const [k, v] of Object.entries(answer.values) as [K, string | undefined][]) {
              if (!v || next.read[k] !== undefined) continue
              next.read[k] = v
              next.from[k] = documentId
              next.fate[k] = 'proposed'
            }
          }
          const any = Object.keys(next.read).length > 0
          next.status = waiting.current.size > 0 ? 'reading' : any ? 'read' : 'unread'
          put(next)
        })
    },
    [put],
  )

  /** « Saisir les informations moi-même »: the reading waited for is no longer awaited. */
  const skip = useCallback(() => {
    waiting.current.clear()
    const now = latest.current
    put({ ...now, status: Object.keys(now.read).length > 0 ? 'read' : 'typing' })
  }, [put])

  /** A piece taken back: what was read on it and not yet settled goes with it. */
  const drop = useCallback(
    (documentId: string) => {
      waiting.current.delete(documentId)
      const now = latest.current
      const counts = { ...now.counts }
      delete counts[documentId]
      if (Object.keys(counts).length === 0 && waiting.current.size === 0) return put(empty())
      const next: Kept<K> = { ...now, counts, read: {}, from: {}, fate: {} }
      for (const k of Object.keys(now.read) as K[]) {
        if (now.from[k] === documentId && now.fate[k] === 'proposed') continue
        next.read[k] = now.read[k]
        next.from[k] = now.from[k]
        next.fate[k] = now.fate[k]
      }
      next.status =
        waiting.current.size > 0
          ? 'reading'
          : Object.keys(next.read).length > 0
            ? 'read'
            : now.status === 'typing'
              ? 'typing'
              : 'unread'
      put(next)
    },
    [put],
  )

  const settle = useCallback(
    (k: K, fate: Fate) => {
      const now = latest.current
      if (now.read[k] === undefined || now.fate[k] === fate) return
      put({ ...now, fate: { ...now.fate, [k]: fate } })
    },
    [put],
  )

  /** Every piece taken back: nothing read is kept. */
  const clear = useCallback(() => {
    waiting.current.clear()
    put(empty())
  }, [put])

  const fateOf = (k: K): Fate | null => kept.fate[k] ?? null
  return {
    status: kept.status,
    /** What the piece gave for a field, as the block keeps it. */
    readOf: (k: K): string | undefined => kept.read[k],
    /** The piece a field was read on (#335). */
    fromOf: (k: K): string | undefined => kept.from[k],
    fateOf,
    /** How many values a piece gave, once read. */
    countOf: (documentId: string | null): number | null =>
      documentId && kept.counts[documentId] !== undefined ? kept.counts[documentId] : null,
    /** A value is still to accept or correct: nothing is kept until it is. */
    pending: (Object.values(kept.fate) as Fate[]).includes('proposed'),
    /**
     * A first reading under way, nothing read yet: the fields wait (D1 `Identite`). A back read
     * after the front leaves the front's values in view.
     */
    waiting: kept.status === 'reading' && Object.keys(kept.read).length === 0,
    /** The step has read something, so that each field says where its value comes from. */
    read: kept.status === 'read',
    start,
    skip,
    drop,
    clear,
    accept: (k: K) => settle(k, 'accepted'),
    undo: (k: K) => settle(k, 'proposed'),
    /** Typed over: a value read becomes hers. */
    typed: (k: K) => {
      if (fateOf(k) !== null) settle(k, 'corrected')
    },
  }
}

export type Reading<K extends string> = ReturnType<typeof useReading<K>>

/**
 * A field of a step that reads its piece, in the kit's ProposedField look (`.iv-proposed`), around
 * any field (a day, the birth place, the address search) where the kit's wraps a text input only:
 * proposed, with « Accepter » under it; accepted, with « Annuler »; typed over, with what the
 * piece said; not read, while it is empty. Outside a reading, the field alone.
 */
export function Proposed<K extends string>({
  field,
  reading,
  shown,
  filled,
  source,
  onAccept,
  onUndo,
  className,
  children,
  locale,
}: {
  field: K
  reading: Reading<K>
  /** The value read as the field shows it (« 22/07/1991 », « Passeport »). */
  shown?: (value: string) => string
  /** The field holds a value now (a field not read says so only while it is empty). */
  filled: boolean
  /** « Lu sur votre document », or another piece's words. */
  source: string
  onAccept: () => void
  onUndo: () => void
  className?: string
  children: ReactNode
  locale: Locale
}) {
  const fate = reading.fateOf(field)
  const read = reading.readOf(field)
  const unread = reading.read && read === undefined && !filled
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [named, setNamed] = useState<string | undefined>(undefined)
  const on = fate !== null || unread
  // The group, and its « Accepter », are named by the field's own label (`label` or `legend`),
  // and described by the tag: a reader hears which value is proposed, and from where.
  useEffect(() => {
    if (!on) return
    const label = box.current?.querySelector('label, legend')
    if (!label) return
    if (!label.id) label.id = `${id}-l`
    setNamed(label.id)
  }, [on, id])
  if (!on) return className ? <div className={className}>{children}</div> : children
  const state = fate ?? 'unread'
  const said = read === undefined ? '' : shown ? shown(read) : read
  const tag = `${id}-d`
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would restyle any field it holds.
    <div
      ref={box}
      role="group"
      aria-labelledby={named}
      aria-describedby={tag}
      className={[
        'iv-proposed inv-proposed',
        state === 'accepted' && 'iv-proposed--accepted',
        state === 'corrected' && 'iv-proposed--corrected',
        state === 'unread' && 'iv-proposed--unread',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
      <p className="iv-proposed__tag" id={tag}>
        {state === 'proposed' && (
          // The engine gives no confidence: the tag says where the value comes from, no more.
          <span>
            <Icon name="document" />
            {source}
          </span>
        )}
        {state === 'accepted' && (
          <>
            <span>
              <Icon name="check-circle" />
              {t('ui.proposed.accepted', locale).replace(
                '{{source}}',
                `${source.charAt(0).toLowerCase()}${source.slice(1)}`,
              )}
            </span>
            <TextButton onClick={onUndo} aria-describedby={named}>
              {t('ui.cancel', locale)}
            </TextButton>
          </>
        )}
        {state === 'corrected' && (
          <span>
            <Icon name="edit" />
            {t('ui.proposed.corrected', locale).replace('{{read}}', said)}
          </span>
        )}
        {state === 'unread' && (
          <span>
            <Icon name="document" />
            {t('ui.proposed.unread', locale)}
          </span>
        )}
      </p>
      {state === 'proposed' && (
        <div>
          <Button
            variant="secondary"
            size="sm"
            icon="check"
            onClick={onAccept}
            aria-describedby={named}
          >
            {t('ui.proposed.accept', locale)}
          </Button>
        </div>
      )}
    </div>
  )
}

/**
 * The fields while the piece is read (D1 `Identite`): their outline, and « La lecture prend
 * quelques secondes. Vous n'êtes pas obligée d'attendre : saisir les informations moi-même. »
 */
export function ReadingWait({
  label,
  note,
  skip,
  onSkip,
}: {
  label: string
  note: string
  skip: string
  onSkip: () => void
}) {
  // « … pas obligée d'attendre : {{skip}}. »: the link where the sentence names it.
  const [before = '', after = ''] = note.split('{{skip}}')
  return (
    <>
      <div role="status" className="inv-pair inv-reading-wait">
        <span className="iv-sr">{label}</span>
        {[40, 30, 55, 45, 25, 35].map((width) => (
          <div key={width} className="inv-stack inv-gap8" aria-hidden="true">
            <span className="iv-skeleton inv-reading-wait__label" style={{ width: `${width}%` }} />
            <span className="iv-skeleton inv-reading-wait__input" />
          </div>
        ))}
      </div>
      <p className="iv-note">
        <Icon name="info" />
        <span>
          {before}
          <TextButton onClick={onSkip}>{skip}</TextButton>
          {after}
        </span>
      </p>
    </>
  )
}

/** « 1 information lue… » or « 8 informations lues, à accepter une par une ». */
export const readCount = (
  count: number | null,
  words: { one: string; many: string; failed: string },
) =>
  count === null || count === 0
    ? null
    : count < 0
      ? words.failed
      : (count === 1 ? words.one : words.many).replace('{{count}}', String(count))

'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { fill, Mark, Note, TextButton } from '@1vest/ui'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { readStepPiece, type StepPiece } from '../app/(parcours)/clients/[id]/remplir/read-actions'
import type { ShellState } from './client-file'

/** Where the reading of a step's piece stands: none yet, under way, or answered. */
export type ReadPhase = 'idle' | 'reading' | 'done'

/**
 * The reading of the piece a step of PAR-24 rests on (D2 v107, « la pièce d'abord »; the same
 * marks as « Remplir pour le client », #239): once the piece is filed on the client's file, `core`
 * reads it, and each value read fills its field, never one the adviser typed in this visit. The
 * field says « Lu sur la pièce d'identité » while it holds the value read, « Corrigé par vous » with
 * « Revenir à la lecture » once changed. The step's own save writes what the form holds, so the
 * values filled are saved at once, as a choice is.
 *
 * `documentId`: the id `core` gave the step's piece when this visit filed it. `toValues` turns
 * what was read (the block's shape) into the form's values. A field the step holds in its own
 * state is filled by its setter in `controlled`; any other field takes the value read as its
 * `defaultValue`, under a new `key`.
 */
export function useStepReading<K extends string>({
  fileId,
  piece,
  documentId,
  toValues,
  controlled = {},
  open = {},
  accept,
  shell,
  locale,
}: {
  fileId: string
  piece: StepPiece
  documentId: string | null
  toValues: (read: Record<string, string | null>) => Partial<Record<K, string>>
  controlled?: Partial<Record<K, (value: string) => void>>
  /**
   * The value a field holds while nothing was given yet (a list's first choice, « France », an
   * empty birth place): such a field is filled. Any other value is the adviser's, typed or saved,
   * and a reading never replaces it (« la lecture ne remplace jamais ce que vous avez saisi »).
   */
  open?: Partial<Record<K, string>>
  /**
   * What was read, before it fills anything: false refuses the piece (a back that shows the
   * front again, D2 v176 `PAR-24-verso`), and nothing it read is used.
   */
  accept?: (read: { values: Record<string, string | null>; sides: string | null }) => boolean
  shell: ShellState
  locale: Locale
}) {
  const [phase, setPhase] = useState<ReadPhase>('idle')
  const [unread, setUnread] = useState<'readings' | 'unavailable' | null>(null)
  const [count, setCount] = useState(0)
  /** The values the reading put in their fields. */
  const [filled, setFilled] = useState<Partial<Record<K, string>>>({})
  /** What those fields hold now. */
  const [now, setNow] = useState<Partial<Record<K, string>>>({})
  const [versions, setVersions] = useState<Partial<Record<K, number>>>({})
  const [saves, setSaves] = useState(0)
  /** The fields the adviser typed in this visit: a reading never fills them. */
  const typed = useRef(new Set<K>())
  const asked = useRef<string | null>(null)
  const map = useRef(toValues)
  map.current = toValues
  const setters = useRef(controlled)
  setters.current = controlled
  const blank = useRef(open)
  blank.current = open
  const check = useRef(accept)
  check.current = accept
  const filledNow = useRef(filled)
  filledNow.current = filled
  const nowNow = useRef(now)
  nowNow.current = now
  const { edited, form } = shell
  /** What the form holds now for a field, as it would post it. */
  const held = useCallback(
    (k: K) => {
      const field = form.current?.elements.namedItem(k)
      return field && 'value' in field ? String(field.value).trim() : ''
    },
    [form],
  )

  const bump = useCallback(
    (keys: readonly K[]) =>
      setVersions((all) => {
        const next = { ...all }
        for (const k of keys) if (!setters.current[k]) next[k] = (next[k] ?? 0) + 1
        return next
      }),
    [],
  )

  const run = useCallback(
    (id: string) => {
      asked.current = id
      setPhase('reading')
      setUnread(null)
      // What an earlier reading filled and still stands goes: it was another piece's.
      const stale = (Object.keys(filledNow.current) as K[]).filter(
        (k) => nowNow.current[k] === filledNow.current[k],
      )
      if (stale.length > 0) {
        for (const k of stale) setters.current[k]?.(blank.current[k] ?? '')
        setNow((all) => {
          const next = { ...all }
          for (const k of stale) next[k] = blank.current[k] ?? ''
          return next
        })
        setFilled({})
        bump(stale)
        setSaves((n) => n + 1)
      }
      void readStepPiece({ fileId, piece, documentId: id })
        .catch(() => ({ ok: false as const, unread: 'unavailable' as const }))
        .then((answer) => {
          if (asked.current !== id) return
          setPhase('done')
          if (!answer.ok) {
            setUnread(answer.unread)
            setCount(0)
            return
          }
          if (
            check.current &&
            !check.current({ values: answer.values, sides: answer.sides ?? null })
          ) {
            setCount(0)
            return
          }
          const put: Partial<Record<K, string>> = {}
          for (const [k, v] of Object.entries(map.current(answer.values)) as [K, string][]) {
            const there = held(k)
            const free = there === '' || there === (blank.current[k] ?? '')
            if (v && free && !typed.current.has(k)) put[k] = v
          }
          for (const [k, v] of Object.entries(put) as [K, string][]) setters.current[k]?.(v)
          setFilled(put)
          setNow(put)
          bump(Object.keys(put) as K[])
          setCount(answer.count)
          setSaves((n) => n + 1)
        })
    },
    [fileId, piece, bump, held],
  )

  useEffect(() => {
    if (documentId && documentId !== asked.current) run(documentId)
  }, [documentId, run])
  // The values filled are saved as a choice is: at once; the adviser checks them before the file
  // goes to the client (« Envoyer au client »), who confirms them.
  // Keyed on the saves the reading asks alone: `edited` changes on each render of the step.
  const save = useRef(edited)
  save.current = edited
  useEffect(() => {
    if (saves > 0 && form.current) save.current(form.current, true)
  }, [saves, form])

  const read = filled
  const kind = t(`partner.file.read.kind.${piece}` as MessageKey, locale)
  /** The adviser typed in a field: it is hers, and the mark says whether it still is as read. */
  const touch = (k: K, value: string) => {
    typed.current.add(k)
    setNow((all) => ({ ...all, [k]: value }))
  }
  const back = (k: K) => {
    const value = read[k]
    if (value === undefined) return
    typed.current.delete(k)
    setNow((all) => ({ ...all, [k]: value }))
    setters.current[k]?.(value)
    bump([k])
    setSaves((n) => n + 1)
  }
  const retry = () => {
    if (asked.current) run(asked.current)
  }
  return {
    phase,
    unread,
    count,
    /** Whether the reading gave this field (the piece's kind read on the front, D2 v176). */
    wasRead: (k: K) => read[k] !== undefined,
    /** The field's `key`: a value read or taken back renews it, so it shows that value. */
    keyOf: (k: K) => `${k}-${versions[k] ?? 0}`,
    /** The field's `defaultValue`: the value read once filled, else its own. */
    valueOf: (k: K, initial: string) => (versions[k] ? (now[k] ?? read[k] ?? initial) : initial),
    touch,
    /** Under the field: where its value comes from, or `fallback` (« Saisi par vous »). */
    mark: (k: K, fallback: ReactNode): ReactNode => {
      const value = read[k]
      if (value === undefined) return fallback
      if (now[k] === value) {
        return <Mark icon="document" text={fill(t('partner.fill.read.on', locale), { kind })} />
      }
      return (
        <span className="iv-hstack">
          <Mark icon="edit" text={t('partner.fill.corrected', locale)} />
          <TextButton onClick={() => back(k)}>{t('partner.fill.read.back', locale)}</TextButton>
        </span>
      )
    },
    /** The piece's row: read, how many values, or not read. */
    row: (): { state?: 'reading'; message: string } | null =>
      phase === 'reading'
        ? { state: 'reading', message: t('partner.file.read.row', locale) }
        : phase !== 'done'
          ? null
          : {
              message: unread
                ? t('partner.fill.unread', locale)
                : count === 1
                  ? t('partner.fill.read.one', locale)
                  : count > 1
                    ? fill(t('partner.fill.read.many', locale), { count: String(count) })
                    : t('partner.fill.read.none', locale),
            },
    /** The note above the fields: the reading under way, its values to check, or none read. */
    note: (fallback: ReactNode): ReactNode =>
      phase === 'reading' ? (
        <Note icon="document">{t('partner.fill.reading.note', locale)}</Note>
      ) : phase === 'done' && unread ? (
        <Note icon="info">
          <b>
            {t(
              unread === 'readings' ? 'partner.fill.unread.readings' : 'partner.fill.unread.failed',
              locale,
            )}
          </b>{' '}
          {t('partner.fill.unread.body', locale)}
          {unread === 'readings' ? (
            ` ${t('partner.fill.unread.tomorrow', locale)}`
          ) : (
            <>
              {' '}
              <button type="button" className="iv-link" onClick={retry}>
                {t('partner.fill.unread.retry', locale)}
              </button>
            </>
          )}
        </Note>
      ) : phase === 'done' && Object.keys(read).length > 0 ? (
        <Note icon="document">{t('partner.fill.prefilled', locale)}</Note>
      ) : (
        fallback
      ),
  }
}

export type StepReading<K extends string> = ReturnType<typeof useStepReading<K>>

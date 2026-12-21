'use client'

import type { Locale } from '@1vest/i18n'
import {
  Check,
  ChoiceGroup,
  Combobox,
  type ComboEntry,
  Disclosure,
  Icon,
  Select,
  TextField,
} from '@1vest/ui'
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { LinkInexact } from '../../../../../lib/core'
import { type Nature, SHARED, typedBp } from '../../../../../lib/ownership'

type Who = 'graph' | 'person' | 'entity'

const NARROW = '(max-width: 599.98px)'
const narrowNow = () => window.matchMedia?.(NARROW).matches ?? false

/**
 * « Écartées par le client (n) » (D3 v232 1): open at 1440 px, folded at the foot of the list under
 * 600 px (`-390`: folded, opened in its state 3), until the reader opens it.
 */
export function OpenWhenWide({ summary, children }: { summary: ReactNode; children?: ReactNode }) {
  const narrow = useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia?.(NARROW)
      media?.addEventListener?.('change', changed)
      return () => media?.removeEventListener?.('change', changed)
    },
    narrowNow,
    () => false,
  )
  return (
    <Disclosure plain open={!narrow} summary={summary}>
      {children}
    </Disclosure>
  )
}

/** What « Corriger le lien » may send, as typed (D3 v232 2 bis). */
export type ReportedInput = {
  inexact: readonly LinkInexact[]
  current: { from: string; type: Nature; percentBp: number | null }
  who: Who | null
  from: string
  firstNames: string
  lastName: string
  legalName: string
  type: Nature
  percent: string
  piece: string
  /** What each nature may still take into the entity held, this link not counted (`roomOf`). */
  room: Record<string, number>
}

/**
 * Whether « Corriger » may send: each field the report names, filled as `core` takes it, a piece
 * chosen, and a link that differs from the one on the graph (`core` refuses it unchanged, #897).
 */
export function reportedReady(v: ReportedInput): boolean {
  if (!v.piece) return false
  const share = SHARED.includes(v.type)
  if (v.inexact.includes('who')) {
    if (!v.who) return false
    if (v.who === 'graph' && !v.from) return false
    if (v.who === 'person' && !(v.firstNames.trim() && v.lastName.trim())) return false
    if (v.who === 'entity' && !v.legalName.trim()) return false
  }
  const bp = typedBp(v.percent)
  const percentNamed = v.inexact.includes('percent') || v.inexact.includes('nature')
  if (share && percentNamed && (bp === null || bp <= 0 || bp > 10_000)) return false
  if (share && percentNamed && bp !== null && bp > (v.room[v.type] ?? 10_000)) return false
  const from = v.inexact.includes('who') ? (v.who === 'graph' ? v.from : 'new') : v.current.from
  const nextBp = share ? (percentNamed ? bp : v.current.percentBp) : null
  return from !== v.current.from || v.type !== v.current.type || nextBp !== v.current.percentBp
}

/**
 * The fields of « Corriger le lien » (D3 v232 2 bis): those « Ce qui est inexact » names, « Qui »
 * (a node of the graph, a new person, a new entity), the nature, the percentage, prefilled with
 * what the team says when it reads; then « Sur quelle pièce », the report's own piece first. The
 * panel's button waits on `ready`, which this part fills and announces by a `change` on the form.
 */
export function ReportedLinkFields({
  form,
  inexact,
  current,
  told,
  nodes,
  natures,
  room,
  pieces,
  countries,
  t,
  locale,
}: {
  form: string
  inexact: readonly LinkInexact[]
  current: { from: string; type: Nature; percent: string; percentBp: number | null }
  /** The percentage the team says exact, when it reads; else the link's. */
  told: string | null
  /** The graph's people and entities but the subscriber and the link's holder. */
  nodes: { id: string; name: string; kind: 'person' | 'organisation' }[]
  natures: readonly Nature[]
  room: Record<string, number>
  /** The report's own piece first, then the file's accepted ones. */
  pieces: { id: string; label: string }[]
  countries: ComboEntry[]
  t: Record<string, string>
  locale: Locale
}) {
  const [who, setWho] = useState<Who | null>(null)
  const [from, setFrom] = useState('')
  const [names, setNames] = useState({ firstNames: '', lastName: '', legalName: '' })
  const [country, setCountry] = useState<string | null>(null)
  const [type, setType] = useState<Nature>(current.type)
  const [percent, setPercent] = useState(told ?? current.percent)
  const [piece, setPiece] = useState(pieces[0]?.id ?? '')
  const ready = reportedReady({
    inexact,
    current,
    who,
    from,
    ...names,
    type,
    percent,
    piece,
    room,
  })
  const flag = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (flag.current) flag.current.value = ready ? '1' : ''
    document.getElementById(form)?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [ready, form])
  const share = SHARED.includes(type)
  const bp = typedBp(percent)
  const percentNamed = inexact.includes('percent') || inexact.includes('nature')
  const over = share && percentNamed && bp !== null && bp > (room[type] ?? 10_000)
  return (
    <>
      <input ref={flag} type="hidden" name="ready" defaultValue="" />
      {inexact.includes('who') && (
        <>
          <input type="hidden" name="who" value={who ?? ''} />
          <ChoiceGroup legend={t.who}>
            {nodes.length > 0 && (
              <Check
                type="radio"
                name="whoChoice"
                value="graph"
                label={t.whoGraph}
                checked={who === 'graph'}
                onChange={() => setWho('graph')}
              />
            )}
            <Check
              type="radio"
              name="whoChoice"
              value="person"
              label={t.whoPerson}
              checked={who === 'person'}
              onChange={() => setWho('person')}
            />
            <Check
              type="radio"
              name="whoChoice"
              value="entity"
              label={t.whoEntity}
              checked={who === 'entity'}
              onChange={() => setWho('entity')}
            />
          </ChoiceGroup>
          {who === 'graph' && (
            <ChoiceGroup legend={t.whoGraph}>
              {nodes.map((n) => (
                <Check
                  key={n.id}
                  type="radio"
                  name="from"
                  value={n.id}
                  label={n.name}
                  description={n.kind === 'person' ? t.kindPerson : t.kindEntity}
                  checked={from === n.id}
                  onChange={() => setFrom(n.id)}
                />
              ))}
            </ChoiceGroup>
          )}
          {who === 'person' && (
            <div className="bo-stack">
              <TextField
                name="firstNames"
                label={t.firstNames}
                value={names.firstNames}
                onChange={(e) => setNames({ ...names, firstNames: e.target.value })}
                maxLength={200}
                locale={locale}
              />
              <TextField
                name="lastName"
                label={t.lastName}
                value={names.lastName}
                onChange={(e) => setNames({ ...names, lastName: e.target.value })}
                maxLength={200}
                locale={locale}
              />
            </div>
          )}
          {who === 'entity' && (
            <div className="bo-stack">
              <TextField
                name="legalName"
                label={t.legalName}
                value={names.legalName}
                onChange={(e) => setNames({ ...names, legalName: e.target.value })}
                maxLength={200}
                locale={locale}
              />
              <TextField
                name="legalForm"
                label={t.legalForm}
                optional
                maxLength={200}
                locale={locale}
              />
              <Combobox
                name="country"
                label={t.country}
                entries={countries}
                value={country}
                onChange={setCountry}
                optional
                locale={locale}
              />
            </div>
          )}
        </>
      )}
      {inexact.includes('nature') && (
        <Select
          name="type"
          label={t.nature}
          value={type}
          onChange={(e) => setType(e.target.value as Nature)}
          options={natures.map((x) => ({ value: x, label: t[`nature.${x}`] as string }))}
          locale={locale}
        />
      )}
      {share && percentNamed && (
        <TextField
          name="percent"
          label={t.percent}
          help={t.percentHint}
          inputMode="decimal"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
          suffix="%"
          locale={locale}
        />
      )}
      {over && (
        <p className="iv-note" role="status">
          <Icon name="warning" />
          <span>{t['problem.over_total']}</span>
        </p>
      )}
      <Select
        name="documentId"
        label={t.onPiece}
        help={t.onPieceHint}
        value={piece}
        onChange={(e) => setPiece(e.target.value)}
        options={pieces.map((d) => ({ value: d.id, label: d.label }))}
        locale={locale}
      />
    </>
  )
}

'use client'

import type { Locale } from '@1vest/i18n'
import { Check, ChoiceGroup, Combobox, type ComboEntry, Icon, TextField } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'
import { NATURES, type Nature, SHARED, typedBp } from '../../../../../lib/ownership'

type Who = 'graph' | 'person' | 'entity'

/** A link of the graph as the panel needs it: who, what, which nature. */
export type LinkSeen = { from: string; to: string; type: string; fromEntity: boolean }

type AddInput = {
  who: Who | null
  from: string
  fromKind: 'person' | 'organisation' | null
  firstNames: string
  lastName: string
  legalName: string
  to: string
  subject: string
  type: Nature | null
  percent: string
  /** The graph's links, proposed ones too, as `core` reads them for a duplicate or a loop. */
  links?: LinkSeen[]
  /** What each nature may still take into each entity, in basis points (`roomOf`). */
  room?: Record<string, Record<string, number>>
}

/**
 * Why the link typed would be refused though complete: already in the graph, a loop (an entity
 * holding itself, or what holds it), or a share past 100 %. `core` refuses each (#897): the
 * panel says it and keeps its button closed.
 */
export function addProblem(v: AddInput): 'exists' | 'cycle' | 'over_total' | null {
  if (!v.type || !v.to) return null
  const links = v.links ?? []
  if (v.who === 'graph' && v.from) {
    if (links.some((l) => l.from === v.from && l.to === v.to && l.type === v.type)) return 'exists'
    if (v.fromKind === 'organisation') {
      // Climb from `from` through its holders: reaching `to` means `to` holds `from`.
      const stack = [v.from]
      const seen = new Set<string>()
      while (stack.length > 0) {
        const org = stack.pop() as string
        if (org === v.to) return 'cycle'
        if (seen.has(org)) continue
        seen.add(org)
        for (const l of links) if (l.to === org && l.fromEntity) stack.push(l.from)
      }
    }
  }
  if (SHARED.includes(v.type)) {
    const bp = typedBp(v.percent)
    const room = v.room?.[v.to]?.[v.type]
    if (bp !== null && room !== undefined && bp > room) return 'over_total'
  }
  return null
}

/**
 * Whether the panel « Ajouter une personne ou une entité » may send: who, what is held, the
 * nature, and the percentage where the nature carries one, and nothing `core` would refuse. A
 * representative is a person's, of the subscriber (#897: the button never offers the rest).
 */
export function addReady(v: AddInput): boolean {
  if (!v.who || !v.type || !v.to) return false
  if (v.who === 'graph' && !v.from) return false
  if (v.who === 'person' && !(v.firstNames.trim() && v.lastName.trim())) return false
  if (v.who === 'entity' && !v.legalName.trim()) return false
  if (v.type === 'legal_representative') {
    if (v.to !== v.subject) return false
    if (v.who === 'entity' || (v.who === 'graph' && v.fromKind !== 'person')) return false
  }
  if (SHARED.includes(v.type)) {
    const bp = typedBp(v.percent)
    if (bp === null || bp <= 0 || bp > 10_000) return false
  }
  return addProblem(v) === null
}

/**
 * The fields of « Ajouter une personne ou une entité » (D3 v210 state 1): « Qui » (a node of the
 * graph, a new person, a new entity), what it holds, the nature as radios (never a native list),
 * the percentage where it applies, and the piece, optional. The panel's button waits on `ready`,
 * which this part fills and announces by a `change` on the form.
 */
export function AddLinkFields({
  form,
  subject,
  nodes,
  holdable,
  documents,
  countries,
  links,
  room,
  t,
  locale,
}: {
  form: string
  subject: string
  /** The graph's people and entities but the subscriber. */
  nodes: { id: string; name: string; kind: 'person' | 'organisation' }[]
  /** The subscriber first, then the graph's entities. */
  holdable: { id: string; name: string }[]
  documents: { id: string; title: string }[]
  countries: ComboEntry[]
  links: LinkSeen[]
  room: Record<string, Record<string, number>>
  t: Record<string, string>
  locale: Locale
}) {
  const [who, setWho] = useState<Who | null>(nodes.length > 0 ? null : 'person')
  const [from, setFrom] = useState('')
  const [names, setNames] = useState({ firstNames: '', lastName: '', legalName: '' })
  const [country, setCountry] = useState<string | null>(null)
  const [to, setTo] = useState(subject)
  const [type, setType] = useState<Nature | null>(null)
  const [percent, setPercent] = useState('')
  const input: AddInput = {
    who,
    from,
    fromKind: nodes.find((n) => n.id === from)?.kind ?? null,
    ...names,
    to,
    subject,
    type,
    percent,
    links,
    room,
  }
  const ready = addReady(input)
  const problem = addProblem(input)
  const flag = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (flag.current) flag.current.value = ready ? '1' : ''
    document.getElementById(form)?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [ready, form])
  const share = type !== null && SHARED.includes(type)
  return (
    <>
      <input ref={flag} type="hidden" name="ready" defaultValue="" />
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
      <ChoiceGroup legend={t.holds}>
        {holdable.map((h) => (
          <Check
            key={h.id}
            type="radio"
            name="to"
            value={h.id}
            label={h.name}
            description={h.id === subject ? t.subscriber : undefined}
            checked={to === h.id}
            onChange={() => setTo(h.id)}
          />
        ))}
      </ChoiceGroup>
      <ChoiceGroup legend={t.nature}>
        {NATURES.map((n) => (
          <Check
            key={n}
            type="radio"
            name="type"
            value={n}
            label={t[`nature.${n}`]}
            description={n === 'legal_representative' ? t.repHint : undefined}
            checked={type === n}
            onChange={() => setType(n)}
          />
        ))}
      </ChoiceGroup>
      {share && (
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
      {problem && (
        <p className="iv-note" role="status">
          <Icon name="warning" />
          <span>{t[`problem.${problem}`]}</span>
        </p>
      )}
      <ChoiceGroup legend={t.piece}>
        <Check type="radio" name="sourceDocumentId" value="" label={t.noPiece} defaultChecked />
        {documents.map((d) => (
          <Check key={d.id} type="radio" name="sourceDocumentId" value={d.id} label={d.title} />
        ))}
      </ChoiceGroup>
    </>
  )
}

/**
 * « Corriger » a proposal and « Modifier le lien » (D3 v210 states 3 and 5): the nature, as
 * radios, and the percentage where it carries one. Who and what is held are not corrected. The
 * button waits until the link differs from `current` (`core` refuses a link unchanged, #897).
 */
export function NatureFields({
  form,
  current,
  natures,
  room,
  t,
  locale,
}: {
  form: string
  current: { type: Nature; percent: string } | null
  natures: readonly Nature[]
  /** What each nature may take into the entity held, this link not counted (`roomOf`). */
  room: Record<string, number>
  t: Record<string, string>
  locale: Locale
}) {
  const [type, setType] = useState<Nature | null>(current?.type ?? null)
  const [percent, setPercent] = useState(current?.percent ?? '')
  const share = type !== null && SHARED.includes(type)
  const bp = typedBp(percent)
  const valid = type !== null && (!share || (bp !== null && bp > 0 && bp <= 10_000))
  const same =
    current !== null && type === current.type && (!share || bp === typedBp(current.percent))
  // Past 100 % with the other validated links into the entity: `core` would refuse it (#897).
  const over = share && bp !== null && type !== null && bp > (room[type] ?? 10_000)
  const ready = valid && !same && !over
  const flag = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (flag.current) flag.current.value = ready ? '1' : ''
    document.getElementById(form)?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [ready, form])
  return (
    <>
      <input ref={flag} type="hidden" name="ready" defaultValue="" />
      <ChoiceGroup legend={t.nature}>
        {natures.map((x) => (
          <Check
            key={x}
            type="radio"
            name="type"
            value={x}
            label={t[`nature.${x}`]}
            checked={type === x}
            onChange={() => setType(x)}
          />
        ))}
      </ChoiceGroup>
      {share && (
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
    </>
  )
}

/**
 * « Ajouter un contrôle par d'autres moyens » (D3 v210 state 10): a person of the graph or a new
 * one, who enters the graph with no link. The reason is the panel's own field.
 */
export function OtherMeansFields({
  form,
  people,
  t,
  locale,
}: {
  form: string
  people: { id: string; name: string }[]
  t: Record<string, string>
  locale: Locale
}) {
  const [who, setWho] = useState<string | null>(people.length > 0 ? null : 'new')
  const [names, setNames] = useState({ firstNames: '', lastName: '' })
  const ready =
    who !== null && (who !== 'new' || Boolean(names.firstNames.trim() && names.lastName.trim()))
  const flag = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (flag.current) flag.current.value = ready ? '1' : ''
    document.getElementById(form)?.dispatchEvent(new Event('change', { bubbles: true }))
  }, [ready, form])
  return (
    <>
      <input ref={flag} type="hidden" name="ready" defaultValue="" />
      <ChoiceGroup legend={t.who}>
        {people.map((p) => (
          <Check
            key={p.id}
            type="radio"
            name="personId"
            value={p.id}
            label={p.name}
            checked={who === p.id}
            onChange={() => setWho(p.id)}
          />
        ))}
        <Check
          type="radio"
          name="personId"
          value="new"
          label={t.whoPerson}
          checked={who === 'new'}
          onChange={() => setWho('new')}
        />
      </ChoiceGroup>
      {who === 'new' && (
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
    </>
  )
}

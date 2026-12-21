import type { MessageKey } from '@1vest/i18n'
import type { GraphEdge, GraphNode } from '@1vest/ui'

/**
 * INV-63's read (`GET /v1/investor/subscriptions/{id}/entity-file/ownership`), as `core` serves it
 * in JSON: the graph as the entity's team reads it (each link with its origin, its state and what
 * the reader may do with it), the links set aside, the candidates, what still holds the section.
 * The words the page draws from it are made here, without React, so that a test reads them.
 */
export type LinkType =
  | 'owns_capital'
  | 'usufruct'
  | 'bare_ownership'
  | 'owns_voting_rights'
  | 'controls'
  | 'legal_representative'

/** The natures with a percentage (« Pourcentage »). */
export const SHARE_TYPES: readonly LinkType[] = [
  'owns_capital',
  'owns_voting_rights',
  'usufruct',
  'bare_ownership',
]

export const CONTROL_MEANS = ['appoints_officers', 'veto', 'agreement', 'other'] as const
export type ControlMeans = (typeof CONTROL_MEANS)[number]

/** `core`'s bound of « Précisions » and « Pourquoi ? » (`OWNERSHIP_TEXT_MAX`). */
export const OWNERSHIP_TEXT_MAX = 2000

export type EntityFlags = { listed: boolean; regulated: boolean; public: boolean }

export type OwnNode =
  | { id: string; kind: 'person'; name: string; firstNames: string; lastName: string }
  | {
      id: string
      kind: 'organisation'
      name: string
      legalForm: string | null
      place: { city: string | null; country: string | null } | null
      subscriber: boolean
      flags: EntityFlags | null
      /** Each status the team declared, and 1vest's word on it (D1 (suite) v62 2). */
      statuses?: StatusRow[]
    }

export type EntityStatus = 'listed' | 'regulated' | 'public'
export type StatusRow = {
  status: EntityStatus
  decision:
    | {
        kind: 'confirmed'
        at: string
        reason: null
        source:
          | { kind: 'document'; title: string | null }
          | { kind: 'public'; name: string; consultedOn: string }
          | null
      }
    | { kind: 'not_retained'; at: string; reason: string | null; source: null }
    | null
}

export type LinkInexact = 'who' | 'nature' | 'percent' | 'missing'
/** 1vest's answer to the team's report on a read link (D1 (suite) v62 3). */
export type LinkAnswer =
  | {
      kind: 'piece_requested'
      at: string
      reportedAt: string
      inexact: LinkInexact[]
      requestId: string
      subject: string
      requirementKind: string | null
      /** The file's item the piece answers: its drop zone opens in the link's box (21 d). */
      itemId?: string | null
      given: boolean
    }
  | {
      kind: 'kept'
      at: string
      reportedAt: string
      answer: string | null
      text: string | null
      inexact: LinkInexact[]
      documentTitle: string | null
      /** A declared link the team reported, accepted as declared (D3 v238): « Accepté tel quel ». */
      accepted?: boolean
    }
  | {
      kind: 'corrected'
      at: string
      reportedAt: string
      fields: ('from' | 'type' | 'percent')[]
      after: {
        from: string | null
        type: LinkType
        percentBp: number | null
        fromName: string | null
      }
      documentTitle: string | null
      /** A declared link the team reported, corrected and accepted (D3 v238). */
      accepted?: boolean
    }

export type Source = { documentId: string; title: string; page: number | null } | null
export type Who = { id: string; name: string | null; you: boolean } | null

export type OwnLink = {
  id: string
  from: string
  to: string
  type: LinkType
  percentBp: number | null
  origin: 'register' | 'read' | 'added' | 'onevest'
  state: 'proposed' | 'declared' | 'validated' | 'to_correct' | 'register'
  startsOn: string | null
  source: Source
  office: string | null
  function: string | null
  control: { means: ControlMeans; detail: string } | null
  registeredAt: string | null
  readAt: string | null
  addedAt: string | null
  declared: { by: Who; at: string; modifiedAt: string | null } | null
  validatedAt: string | null
  refused: { at: string; reason: string } | null
  corrected: { type: string | null; percentBp: number | null; by: Who; at: string } | null
  correctedAfterRefusal: { by: Who; at: string; refusedAt: string | null } | null
  /** An error the team reported on this read link, open (v50 11 d'): it counts as it is. */
  reported?: { at: string; by: Who; documentTitle?: string | null } | null
  answer?: LinkAnswer | null
  /** A proposal the team discarded, validated by 1vest anyway (D1 (suite) v62 19 a). */
  validatedAnyway?: {
    at: string
    reason: string | null
    discardedBy: Who
    discardedAt: string | null
    discardReason: string | null
  } | null
  can: {
    /** « Signaler une erreur » (v50 11 d): a read link declared or validated, none open. */
    report?: boolean
    validate: boolean
    correct: boolean
    discard: boolean
    edit: boolean
    remove: boolean
    correctRefused: boolean
  }
}

export type Aside = {
  id: string
  from: string
  to: string
  fromName: string | null
  toName: string | null
  type: LinkType
  percentBp: number | null
  origin: 'read' | 'added'
  source: Source
  readAt: string | null
  addedAt: string | null
  addedBy: Who
  by: Who
  at: string | null
  reason: string | null
  can: { restore: boolean }
}

export type OwnCandidate = {
  personId: string
  name: string | null
  shareBp: number | null
  capitalBp: number
  votesBp: number
  basis: 'capital' | 'votes' | 'legal_representative' | 'other_means'
  /** Each chain from the person down to the entity, as link ids from the person. */
  paths: string[][]
  linkIds: string[]
  toValidate: boolean
}

/** A read link 1vest removed after the team's report (D1 (suite) v62 21 b): no « Rétablir ». */
export type RemovedByOnevest = {
  linkId: string
  from: string | null
  type: LinkType
  percentBp: number | null
  fromName: string | null
  to: string | null
  toName: string | null
  /** Where it was read and who declared it, as « Liens retirés » says (v62 21 b). Older core: absent. */
  source?: Source
  declaredBy?: Who
  declaredAt?: string | null
  at: string | null
  reportedAt: string
  reason: string | null
}

export type EntityOwnership = {
  subject: string
  nodes: OwnNode[]
  links: OwnLink[]
  discarded: Aside[]
  removed: Aside[]
  removedByOnevest?: RemovedByOnevest[]
  /** The incomplete branches a status 1vest did not retain left (D1 (suite) v62 20 c). */
  refusedBranches?: string[]
  candidates: OwnCandidate[]
  incomplete: { organisationId: string; capitalBp: number; name: string | null }[]
  proposals: string[]
  toCorrect: string[]
  /** The names of the people of « Personnes » the graph still owes a link to. */
  linksOwed: string[]
  declared: number
  /** The entity's people with no link; `userId`: the member of the team the person is, if any. */
  unlinked: { id: string; name: string; userId: string | null }[]
  documents: { id: string; title: string }[]
  canFill: boolean
  open: boolean
  /** The readings of the section's pieces (D1 (suite) v30 2): found links, or null if not read. */
  readings?: {
    itemId: string
    kind: string
    documentId: string
    /** The file's name, as its line says it. */
    name: string
    /** Null while it waits to be read (« en attente de lecture »). */
    at: string | null
    found: number | null
  }[]
  /** The one-time banners this member has seen (D1 (suite) v62 19 a, 21 a, 21 b). */
  seen?: string[]
}

export type Say = (key: MessageKey, values?: Record<string, string | number>) => string
export type Words = { say: Say; day: (at: string) => string; l: string }

/** « 60 % », « 60% »: a share in basis points, two decimals at most. */
export function percent(bp: number, locale: string): string {
  const n = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 2,
  }).format(bp / 100)
  return locale === 'en' ? `${n}%` : `${n} %`
}

const nameOf = (o: EntityOwnership, id: string) => o.nodes.find((n) => n.id === id)?.name ?? ''

/** Whether the entity's units are split (usufruct and bare ownership): « Pleine propriété ». */
const split = (o: EntityOwnership, organisationId: string) =>
  o.links.some(
    (l) => l.to === organisationId && (l.type === 'usufruct' || l.type === 'bare_ownership'),
  )

/** What counts in the graph: neither a proposal nor a link to correct (v50 16 c). */
export const counts = (l: OwnLink) => l.state !== 'proposed' && l.state !== 'to_correct'

/** The type's word, « full » for capital in an entity whose units are split. */
export const word = (o: EntityOwnership, l: Pick<OwnLink, 'type' | 'to'>) =>
  l.type === 'owns_capital' && split(o, l.to) ? 'full' : l.type

/** The role of a legal representative: the team's function, else the register's office. */
export function roleOf(l: Pick<OwnLink, 'function' | 'office'>, w: Words) {
  if (l.function) return l.function
  const office = l.office
  return office === 'president' || office === 'chief_executive' || office === 'manager'
    ? w.say(`inv.ep.office.${office}`)
    : null
}

/** « Pleine propriété de 40 % de SC Montclar Patrimoine », from the holder's side. */
export function linkWords(
  o: EntityOwnership,
  l: Pick<OwnLink, 'type' | 'to' | 'percentBp' | 'function' | 'office'>,
  w: Words,
  toName = nameOf(o, l.to),
): string {
  const p = l.percentBp === null ? '' : percent(l.percentBp, w.l)
  if (l.type === 'legal_representative') {
    const fn = roleOf(l, w)
    return fn
      ? w.say('inv.ed.link.legal_representative', { function: fn, to: toName })
      : w.say('inv.ed.link.legal_representative.bare', { to: toName })
  }
  if (l.type === 'controls') return w.say('inv.ed.link.controls', { to: toName })
  return w.say(`inv.ed.link.${word(o, l)}` as MessageKey, { percent: p, to: toName })
}

/** « Capital 80 % », « Usufruit 60 % », « Représentant légal »: an edge's label. */
export function edgeLabel(o: EntityOwnership, l: OwnLink, w: Words): string {
  if (l.type === 'legal_representative') return w.say('inv.ed.edge.legal_representative')
  if (l.type === 'controls') return w.say('inv.ed.edge.controls')
  return w.say(`inv.ed.edge.${word(o, l)}` as MessageKey, {
    percent: l.percentBp === null ? '' : percent(l.percentBp, w.l),
  })
}

/** « table-capitalisation.pdf, page 1 ». */
export const sourceWords = (s: Source, w: Words) =>
  s
    ? s.page
      ? w.say('inv.ed.source.page', { doc: s.title, page: s.page })
      : w.say('inv.ed.source', { doc: s.title })
    : null

const whoWords = (who: Who, w: Words) => (who?.you ? w.say('inv.ed.who.you') : (who?.name ?? ''))

/** « Signalée par vous le … ; le lien compte tel quel jusqu'à la réponse de 1vest » (v50 11 d'). */
export const reportedWords = (l: OwnLink, w: Words): string | null =>
  l.reported
    ? l.reported.documentTitle
      ? w.say('inv.ed.mark.linkReported.with', {
          who: whoWords(l.reported.by, w),
          date: w.day(l.reported.at),
          doc: l.reported.documentTitle,
        })
      : w.say('inv.ed.mark.linkReported', {
          who: whoWords(l.reported.by, w),
          date: w.day(l.reported.at),
        })
    : null

/** Under « Signaler une erreur sur ce lien » (v50 11 d): where the link was read, and by whom. */
export function reportSourceWords(l: OwnLink, w: Words): string {
  const s = sourceWords(l.source, w)
  // Discarded by the team, validated anyway: the dialog says both (v62 19 b).
  const v = l.validatedAnyway
  if (v) {
    const who = whoWords(v.discardedBy, w)
    return s
      ? w.say('inv.ed.lr.source.anyway', { source: s, who })
      : w.say('inv.ed.lr.source.anyway.bare', { who })
  }
  if (l.state === 'validated' && l.validatedAt)
    return s
      ? w.say('inv.ed.lr.source.validated', { source: s, date: w.day(l.validatedAt) })
      : w.say('inv.ed.lr.source.validated.bare', { date: w.day(l.validatedAt) })
  const who = whoWords(l.declared?.by ?? null, w)
  return s
    ? w.say('inv.ed.lr.source.declared', { source: s, who })
    : w.say('inv.ed.lr.source.declared.bare', { who })
}

export type Tone = 'neutral' | 'success' | 'warning' | 'error' | 'info'

/** A link's origin badge (v50 11, 16). */
export function badgeOf(l: OwnLink, w: Words): { tone: Tone; text: string } {
  if (l.state === 'to_correct') return { tone: 'error', text: w.say('inv.ed.badge.to_correct') }
  if (l.state === 'proposed') return { tone: 'warning', text: w.say('inv.ed.badge.proposed') }
  if (l.state === 'validated' || l.origin === 'onevest')
    return { tone: 'success', text: w.say('inv.ed.badge.validated') }
  if (l.origin === 'register' || l.state === 'register')
    return { tone: 'neutral', text: w.say('inv.ed.badge.register') }
  return { tone: 'neutral', text: w.say('inv.ed.badge.declared') }
}

/** A link's dated mark: where it comes from, who declared it, 1vest's decision (v50 11, 16). */
export function markOf(l: OwnLink, w: Words): string {
  if (l.state === 'to_correct' && l.refused)
    return w.say('inv.ed.mark.refused', { date: w.day(l.refused.at) })
  if (l.state === 'proposed') {
    const s = sourceWords(l.source, w)
    return s ? w.say('inv.ed.proposal.source', { source: s }) : w.say('inv.ed.proposal.source.none')
  }
  if (l.origin === 'onevest')
    return l.validatedAt ? w.say('inv.ed.mark.onevest', { date: w.day(l.validatedAt) }) : ''
  if (l.origin === 'register' || l.state === 'register')
    return l.registeredAt ? w.say('inv.ed.mark.register', { date: w.day(l.registeredAt) }) : ''
  const d = l.declared
  if (l.state === 'validated' && d && l.validatedAt)
    return w.say('inv.ed.mark.validated', {
      who: whoWords(d.by, w),
      date: w.day(d.at),
      validated: w.day(l.validatedAt),
    })
  if (l.correctedAfterRefusal) {
    const f = l.correctedAfterRefusal
    return w.say('inv.ed.mark.fixed', {
      who: whoWords(f.by, w),
      date: w.day(f.at),
      refused: f.refusedAt ? w.day(f.refusedAt) : '',
    })
  }
  if (l.corrected)
    return w.say('inv.ed.mark.corrected', {
      who: whoWords(l.corrected.by, w),
      date: w.day(l.corrected.at),
    })
  const s = sourceWords(l.source, w)
  if (l.origin === 'added') {
    if (d?.modifiedAt)
      return w.say('inv.ed.mark.modified', { who: whoWords(d.by, w), date: w.day(d.modifiedAt) })
    const at = l.addedAt ?? d?.at
    if (!at) return ''
    return s
      ? w.say('inv.ed.mark.added.source', {
          who: whoWords(d?.by ?? null, w),
          date: w.day(at),
          source: s,
        })
      : w.say('inv.ed.mark.added', { who: whoWords(d?.by ?? null, w), date: w.day(at) })
  }
  if (!d) return ''
  return s
    ? w.say('inv.ed.mark.read', { source: s, who: whoWords(d.by, w), date: w.day(d.at) })
    : w.say('inv.ed.mark.read.bare', { who: whoWords(d.by, w), date: w.day(d.at) })
}

/** The chain lit in the graph: the chosen node's if it is a candidate, else the first's. */
export function litChain(o: EntityOwnership, chosen: string | undefined) {
  const standing = o.candidates.filter((c) => !c.toValidate)
  const c = standing.find((x) => x.personId === chosen) ?? standing[0]
  return c ? { person: c.personId, links: new Set(c.paths.flat()) } : null
}

/** The order of the graph: top to bottom, left to right, as the drawing places the nodes. */
export function order(nodes: GraphNode[]) {
  const at = new Map(nodes.map((n, i) => [n.id, [n.level, i] as const]))
  return (a: string, b: string) => {
    const [la, ia] = at.get(a) ?? [99, 0]
    const [lb, ib] = at.get(b) ?? [99, 0]
    return la - lb || ia - ib
  }
}

/** The flag of an entity that stops a branch, by order: listed, regulated, public. */
const stopsOf = (n: Extract<OwnNode, { kind: 'organisation' }>) =>
  n.flags?.listed ? 'listed' : n.flags?.regulated ? 'regulated' : n.flags?.public ? 'public' : null

/**
 * The status that stops the entity's branch now, and whether 1vest confirmed it (D1 (suite)
 * v62 20 to 20 b): a status not retained stops nothing. Without `statuses`, the flags alone.
 */
export function stopOf(
  n: Extract<OwnNode, { kind: 'organisation' }>,
): { status: EntityStatus; confirmed: boolean } | null {
  if (!n.statuses) {
    const status = stopsOf(n)
    return status ? { status, confirmed: true } : null
  }
  const row = n.statuses.find((r) => r.decision?.kind !== 'not_retained')
  return row ? { status: row.status, confirmed: row.decision?.kind === 'confirmed' } : null
}

/**
 * The drawing (D1 v269, suite v30, v50): each holder above what it holds, the subscriber at the
 * foot; proposals and links to correct dashed; the lit candidate's chain.
 */
export function drawing(
  o: EntityOwnership,
  w: Words,
  countryName: (iso2: string) => string,
  chosen?: string,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const depth = new Map<string, number>([[o.subject, 0]])
  for (let round = 0; round < o.nodes.length + 1; round++) {
    let moved = false
    for (const l of o.links) {
      const below = depth.get(l.to)
      if (below === undefined) continue
      if ((depth.get(l.from) ?? -1) < below + 1 && below + 1 <= o.nodes.length) {
        depth.set(l.from, below + 1)
        moved = true
      }
    }
    if (!moved) break
  }
  const deepest = Math.max(0, ...depth.values())
  const lit = litChain(o, chosen)
  const candidate = new Map(o.candidates.map((c) => [c.personId, c]))
  const incomplete = new Set(o.incomplete.map((i) => i.organisationId))
  const held = (id: string) => o.links.filter((l) => l.from === id)
  const nodes: GraphNode[] = o.nodes
    .filter((n) => depth.has(n.id))
    .map((n) => {
      const level = deepest - (depth.get(n.id) ?? 0)
      const own = held(n.id)
      const onlyProposed = own.length > 0 && own.every((l) => l.state === 'proposed')
      const fixing = own.some((l) => l.state === 'to_correct')
      if (n.kind === 'organisation') {
        if (n.id === o.subject || n.subscriber)
          return {
            id: n.id,
            name: n.name,
            kind: { icon: 'entity', label: w.say('inv.ed.kind.subscriber') },
            level,
            state: 'subject',
          }
        const stop = stopOf(n)
        const place = [n.place?.city, n.place?.country ? countryName(n.place.country) : null]
          .filter(Boolean)
          .join(', ')
        const kind = { icon: 'entity' as const, label: n.legalForm ?? w.say('inv.ed.kind.entity') }
        if (fixing)
          return {
            id: n.id,
            name: n.name,
            kind,
            level,
            state: 'incomplete',
            flag: w.say('inv.ed.node.to_correct'),
          }
        if (onlyProposed)
          return {
            id: n.id,
            name: n.name,
            kind,
            level,
            state: 'proposed',
            flag: w.say('inv.ed.node.proposed'),
          }
        if (incomplete.has(n.id))
          return {
            id: n.id,
            name: n.name,
            kind,
            level,
            state: 'incomplete',
            flag: w.say('inv.ed.node.incomplete'),
          }
        return {
          id: n.id,
          name: n.name,
          kind,
          level,
          // « Déclarée cotée » until 1vest confirms it, then « Cotée » (D1 (suite) v62 20, 20 b).
          ...(stop
            ? {
                flag: w.say(
                  stop.confirmed
                    ? `inv.ed.node.stops.${stop.status}`
                    : `inv.ed.ans.node.declared.${stop.status}`,
                ),
              }
            : place
              ? { flag: place }
              : {}),
        }
      }
      const kind = { icon: 'person' as const, label: w.say('inv.ed.kind.person') }
      if (fixing)
        return {
          id: n.id,
          name: n.name,
          kind,
          level,
          state: 'incomplete',
          flag: w.say('inv.ed.node.to_correct'),
        }
      if (onlyProposed)
        return {
          id: n.id,
          name: n.name,
          kind,
          level,
          state: 'proposed',
          flag: w.say('inv.ed.node.proposed'),
        }
      const c = candidate.get(n.id)
      if (c && !c.toValidate) {
        const flag =
          c.shareBp !== null && c.basis !== 'legal_representative'
            ? w.say('inv.ed.node.candidate', { percent: percent(c.shareBp, w.l) })
            : w.say('inv.ed.node.candidate.bare')
        return {
          id: n.id,
          name: n.name,
          kind,
          level,
          ...(lit?.person === n.id ? { state: 'ubo' as const } : {}),
          flag,
        }
      }
      return { id: n.id, name: n.name, kind, level }
    })
  const edges: GraphEdge[] = o.links
    .filter((l) => depth.has(l.from))
    .map((l) => ({
      from: l.from,
      to: l.to,
      label: edgeLabel(o, l, w),
      state: !counts(l) ? 'proposed' : lit?.links.has(l.id) ? 'ubo' : 'validated',
    }))
  // The nodes in their drawing order, as the kit places them row by row.
  return { nodes, edges }
}

/** A person's chain in words (v269): « 20 % en direct, plus l'usufruit de 60 % de … : 20 % + 48 % ». */
export function candidateMeta(o: EntityOwnership, c: OwnCandidate, w: Words): string {
  const byId = new Map(o.links.map((l) => [l.id, l]))
  if (c.basis === 'legal_representative') {
    const rep = o.links.find(
      (l) => l.from === c.personId && l.type === 'legal_representative' && l.to === o.subject,
    )
    const fn = rep ? roleOf(rep, w) : null
    return fn ? w.say('inv.ed.cand.rep.meta', { function: fn }) : w.say('inv.ed.cand.rep.meta.bare')
  }
  if (c.basis === 'other_means') {
    const control = c.paths
      .flat()
      .map((id) => byId.get(id))
      .find((l) => l?.control)
    return control?.control
      ? w.say('inv.ed.cand.other_means', { detail: control.control.detail })
      : w.say('inv.ed.cand.other_means.bare')
  }
  const chains = c.paths
    .map((p) => p.map((id) => byId.get(id)).filter((l): l is OwnLink => Boolean(l)))
    .filter((p) => p.length > 0)
  const product = (p: OwnLink[]) =>
    p.reduce((acc, l) => (acc * (l.percentBp ?? 0)) / 10_000, 10_000)
  const said = chains.map((p, i) => {
    const [first, ...rest] = p as [OwnLink, ...OwnLink[]]
    const p0 = percent(first.percentBp ?? 0, w.l)
    if (rest.length === 0 && first.to === o.subject && first.type === 'owns_capital')
      return w.say('inv.ed.cand.direct', { percent: p0 })
    const head = w.say(
      `inv.ed.cand.${i === 0 ? 'first' : 'more'}.${word(o, first)}` as MessageKey,
      { percent: p0, to: nameOf(o, first.to) },
    )
    const then = rest.map((l) =>
      l.to === o.subject
        ? w.say('inv.ed.cand.then', { percent: percent(l.percentBp ?? 0, w.l) })
        : w.say('inv.ed.cand.then.of', {
            percent: percent(l.percentBp ?? 0, w.l),
            to: nameOf(o, l.to),
          }),
    )
    return [head, ...then].join(', ')
  })
  let meta = said.join(w.say('inv.ed.cand.plus'))
  if (chains.length > 1)
    meta += w.say('inv.ed.cand.sum', {
      parts: chains.map((p) => percent(Math.round(product(p)), w.l)).join(' + '),
    })
  const extra: string[] = []
  // « Parts démembrées » on the bare owner's line, as v269 draws Aurélie Montclar's.
  if (chains.flat().some((l) => l.type === 'bare_ownership')) extra.push(w.say('inv.ed.cand.split'))
  if (c.toValidate) extra.push(w.say('inv.ed.cand.pending'))
  return [meta, ...extra].join('. ')
}

/** What still holds the section, in the bar's order (v30 6, 12; v50 16 c; #1069 owed links). */
export type Owing =
  | { kind: 'fix'; n: number; names: string[]; first: string }
  | { kind: 'proposals'; n: number; names: string[]; first: string }
  | { kind: 'incomplete'; n: number; names: string[]; first: string }
  | { kind: 'owed'; n: number; names: string[] }
  | null

export function owingOf(o: EntityOwnership, sort: (a: string, b: string) => number): Owing {
  const linkNodes = (ids: string[]) => {
    const froms = ids
      .map((id) => o.links.find((l) => l.id === id)?.from)
      .filter((x): x is string => Boolean(x))
    return [...new Set(froms)].sort(sort)
  }
  if (o.toCorrect.length > 0) {
    const nodes = linkNodes(o.toCorrect)
    return {
      kind: 'fix',
      n: o.toCorrect.length,
      names: nodes.map((id) => nameOf(o, id)),
      first: nodes[0] as string,
    }
  }
  if (o.proposals.length > 0) {
    const nodes = linkNodes(o.proposals)
    return {
      kind: 'proposals',
      n: o.proposals.length,
      names: nodes.map((id) => nameOf(o, id)),
      first: nodes[0] as string,
    }
  }
  if (o.incomplete.length > 0) {
    const ids = o.incomplete.map((i) => i.organisationId).sort(sort)
    return {
      kind: 'incomplete',
      n: ids.length,
      names: ids.map((id) => nameOf(o, id)),
      first: ids[0] as string,
    }
  }
  if (o.linksOwed.length > 0) return { kind: 'owed', n: o.linksOwed.length, names: o.linksOwed }
  return null
}

/** « Montclar Aurélie SAS » posted with its legal form as the register writes it. */
export const LEGAL_FORMS = {
  sas: 'SAS',
  sa: 'SA',
  sarl: 'SARL',
  sc: 'Société civile',
  sci: 'Société civile immobilière',
  sca: 'SCA',
  snc: 'SNC',
  fund: 'Fonds d’investissement',
  foundation: 'Fondation',
  association: 'Association',
  foreign: 'Société de droit étranger',
} as const
export type LegalForm = keyof typeof LEGAL_FORMS | 'other'

/** The panel's choice for a stored legal form: its code, else « Autre forme ». */
export const legalFormOf = (stored: string | null): LegalForm | null => {
  if (!stored) return null
  const found = (Object.keys(LEGAL_FORMS) as (keyof typeof LEGAL_FORMS)[]).find(
    (k) => LEGAL_FORMS[k].toLowerCase() === stored.toLowerCase(),
  )
  return found ?? 'other'
}

const FAMILIES: readonly (readonly LinkType[])[] = [
  ['owns_capital', 'bare_ownership'],
  ['owns_capital', 'usufruct'],
  ['owns_voting_rights'],
]

/**
 * What « Avec ce lien, le capital de … dépasserait 100 % (160 %, …) » names (v30 9): the highest
 * total of the type's families with the link, validated, declared and proposed links counted.
 */
export function totalWith(
  o: EntityOwnership,
  to: string,
  type: LinkType,
  bp: number,
  except: string | null,
): { votes: boolean; totalBp: number } {
  const totals = FAMILIES.filter((f) => f.includes(type)).map((f) =>
    o.links
      .filter(
        (l) => l.id !== except && l.state !== 'to_correct' && l.to === to && f.includes(l.type),
      )
      .reduce((sum, l) => sum + (l.percentBp ?? 0), bp),
  )
  return { votes: type === 'owns_voting_rights', totalBp: Math.max(bp, ...totals) }
}

/** « 40 », « 40,5 », « 12.25 »: a percentage typed, in basis points; null when it is none. */
export function typedBp(text: string): number | null | 'invalid' {
  const t = text.replace(/\s|%/g, '').replace(',', '.')
  if (!t) return null
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return 'invalid'
  return Math.round(Number(t) * 100)
}

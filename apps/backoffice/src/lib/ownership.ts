import type { GraphEdge, GraphNode } from '@1vest/ui'
import type { RegistryReport } from './core'
import type { Say } from './formats'

/**
 * BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » as `core` serves them
 * (`GET files/{id}/ownership`, #889): to compliance alone. The words the page draws from them
 * (D3 v174 `BO-42-entite`) are made here, without React, so that a test reads them as written.
 */
export type OwnershipNode =
  | {
      id: string
      kind: 'person'
      name: string
      firstNames: string
      lastName: string
      civility: string | null
    }
  | {
      id: string
      kind: 'organisation'
      name: string
      legalForm: string | null
      place: { city: string | null; country: string | null } | null
      subscriber: boolean
    }

export type LinkType =
  | 'owns_capital'
  | 'usufruct'
  | 'bare_ownership'
  | 'owns_voting_rights'
  | 'controls'
  | 'legal_representative'

export type OwnershipLink = {
  id: string
  from: string
  to: string
  type: LinkType
  percentBp: number | null
  /** `declared`: the entity's team's declaration (INV-63); `to_correct`: refused, back with it. */
  status: 'proposed' | 'validated' | 'declared' | 'to_correct'
  /** `client`: added by the entity's team in its space (INV-63). */
  proposedBy: 'reading' | 'staff' | 'client' | null
  source: { documentId: string; title: string; page: number | null } | null
  validatedBy: { id: string; name: string | null } | null
  validatedAt: string | null
  /** A proposal corrected keeps what it proposed (D3 v210 state 3: « Proposé à 40 %, corrigé »). */
  corrected: {
    type: LinkType | null
    percentBp: number | null
    by: User | null
    at: string | null
  } | null
  /** The decisions of block 2 that withdrawing this link re-opens (D3 v210 state 6's warning). */
  reopens: {
    personId: string
    name: string | null
    decision: 'confirmed' | 'set_aside'
    shareBp: number | null
    nextShareBp: number | null
  }[]
  /** Added by compliance, not proposed (D3 v210 state 2: « Ajouté par vous le … »). */
  added: { by: User | null; at: string | null } | null
  /** The team's declaration (D3 v224): who, in which part of the team, when. */
  declared: {
    by: (User & { role: string | null }) | null
    at: string
    modifiedAt: string | null
  } | null
  /** Compliance's latest refusal of the declaration, with its reason. */
  refused: { by: User | null; at: string; reason: string | null } | null
  /** A control by other means the team declared (D3 v232 3): how, and its « Précisions ». */
  control?: { means: string; detail: string } | null
  /** « Écartée par … le …, rétablie par lui le … » (D3 v232 1 ter): the team's discard undone. */
  restoredByClient?: {
    discardedBy: (User & { role: string | null }) | null
    discardedAt: string | null
    by: User | null
    at: string | null
  } | null
  /** « Validé malgré l'écart » (D3 v232 1 bis): the team's discard, then compliance's reason. */
  validatedAnyway?: {
    discardedBy: (User & { role: string | null }) | null
    discardedAt: string | null
    discardReason: string | null
    by: User | null
    at: string
    reason: string | null
  } | null
  /** « Avant la correction » (D3 v224 state 4): the version the team corrected after a refusal. */
  correctedByClient: {
    type: LinkType | null
    percentBp: number | null
    declaredAt: string | null
    /** Who of the team corrected it, and when (the correction's line). */
    by: User | null
    at: string
  } | null
}

type User = { id: string; name: string | null }

export const ENTITY_STATUSES = ['listed', 'regulated', 'public'] as const
export type EntityStatus = (typeof ENTITY_STATUSES)[number]

export type StatusDecision = {
  kind: 'confirmed' | 'not_retained'
  by: User | null
  at: string
  reason: string | null
  source:
    | { kind: 'document'; documentId: string; title: string | null }
    | { kind: 'public'; name: string; consultedOn: string }
    | null
}

export type EntityStatusRow = {
  organisationId: string
  declared: { by: (User & { role: string | null }) | null; at: string } | null
  statuses: { status: EntityStatus; decision: StatusDecision | null }[]
  undecided: boolean
  incomplete: boolean
}

/** An entity's declared statuses, if the team declared any (D3 v232 4). */
export const statusRowOf = (o: Ownership, nodeId: string) =>
  o.entityStatuses?.find((e) => e.organisationId === nodeId) ?? null

/**
 * The status a node's flag says (D3 v232 4 quater: one flag, the first in the order listed,
 * regulated, public): « Déclarée cotée, à confirmer », « Cotée, confirmé », or « Branche
 * incomplète » once none is retained and no one is above; null when the team declared none.
 */
export function statusFlag(
  o: Ownership,
  nodeId: string,
): { kind: 'declared' | 'confirmed' | 'incomplete'; status: EntityStatus } | null {
  const row = statusRowOf(o, nodeId)
  if (!row || row.statuses.length === 0) return null
  if (row.incomplete) return { kind: 'incomplete', status: row.statuses[0]?.status as EntityStatus }
  const undecided = row.statuses.find((s) => s.decision === null)
  if (undecided) return { kind: 'declared', status: undecided.status }
  const confirmed = row.statuses.find((s) => s.decision?.kind === 'confirmed')
  return confirmed ? { kind: 'confirmed', status: confirmed.status } : null
}

/** A link as a line of the history told it, its ends named even once they left the graph. */
export type ToldLink = {
  from: string | null
  to: string | null
  type: LinkType | null
  percentBp: number | null
  fromName?: string | null
  toName?: string | null
}

export type BeneficialOwner = {
  personId: string
  name: string | null
  /** Every link the candidacy rests on. */
  path: string[]
  /** Each chain from the person down to the entity, as link ids. */
  paths: string[][]
  sharePercentBp: number | null
  capitalBp: number
  votesBp: number
  basis: 'capital' | 'votes' | 'legal_representative' | 'other_means'
  legalRepresentative: boolean
  decision: 'candidate' | 'confirmed' | 'set_aside' | 'other_means'
  decidedBy: { id: string; name: string | null } | null
  decidedAt: string | null
  reason: string | null
  /** Re-opened by a change of the graph after it (D3 v210 state 9, « À revoir »). */
  reopened: {
    decision: 'confirmed' | 'set_aside' | 'other_means'
    decidedBy: User | null
    decidedAt: string | null
    shareBp: number | null
    changes: {
      kind: 'added' | 'corrected' | 'removed'
      linkId: string
      at: string
      link: ToldLink
      was: ToldLink | null
    }[]
  } | null
  /** The decision « Annuler » took back, kept in grey (D3 v210 state 8). */
  cancelled: {
    decision: 'confirmed' | 'set_aside' | 'other_means'
    decidedBy: User | null
    decidedAt: string | null
    cancelledBy: User | null
    cancelledAt: string | null
  } | null
}

/** A section's latest send: when, and the member who sent it (#1238). */
export type SectionSent = { at: string; by: string | null }

export type Ownership = {
  /** In review, or a draft whose « Détention et contrôle » is sent (#1228); else nothing (#897). */
  decidable: boolean
  /** A draft's sections sent (D3 v236 `BO-42-brouillon-sections-etats`); null out of draft. */
  draftSections?: { ownership: SectionSent | null; people: SectionSent | null } | null
  subject: string
  nodes: OwnershipNode[]
  links: OwnershipLink[]
  beneficialOwners: BeneficialOwner[]
  /** « Écartées (n) » of the box « Propositions » (D3 v210 state 4), newest first. */
  setAside: (ToldLink & {
    linkId: string | null
    reason: string | null
    by: User | null
    at: string
  })[]
  /**
   * « Écartées par le client (n) » (D3 v232 1): a reading's proposal the team set aside, still
   * aside, newest first; « Valider quand même » is compliance's gesture.
   */
  discardedByClient?: (ToldLink & {
    linkId: string
    from: string
    to: string
    source: { documentId: string; title: string; page: number | null } | null
    reason: string | null
    by: (User & { role: string | null }) | null
    at: string
  })[]
  /** The team's reports on read links (D3 v232 2), open and closed: block 1's. */
  linkReports?: RegistryReport[]
  /** What became of the proposals received (D3 v210 state 7). */
  proposals: { validated: number; corrected: number; setAside: number; open: number }
  /**
   * The statuses the team declared on an entity it added (D3 v232 4): each with compliance's
   * decision; `incomplete` once none is retained and no one is declared above the entity.
   */
  entityStatuses?: EntityStatusRow[]
  /** « Déclarés par le client » (D3 v224): to decide, back with the team, accepted. */
  declarations: { toDecide: number; withClient: number; accepted: number }
  /** People whose links are proposed only: not candidates yet. */
  pending: { personId: string; name: string | null }[]
  open: { links: number; owners: number }
}

/** The links block 1 draws: an officer's powers are block 4's. */
export const DRAWN: readonly LinkType[] = [
  'owns_capital',
  'usufruct',
  'bare_ownership',
  'owns_voting_rights',
  'controls',
]
export const drawn = (o: Ownership) => o.links.filter((l) => DRAWN.includes(l.type))

/**
 * Where a link the entity's team declared stands (D3 v224 state 5): to decide, corrected after a
 * refusal and to decide again, back with the team, or accepted; null for any other link.
 */
export type Declaration = 'declared' | 'corrected' | 'to_correct' | 'accepted'
export function declarationOf(l: OwnershipLink): Declaration | null {
  if (l.status === 'to_correct') return 'to_correct'
  if (l.status === 'declared') return l.correctedByClient ? 'corrected' : 'declared'
  return l.status === 'validated' && l.declared ? 'accepted' : null
}

/**
 * A node's flag among the team's declarations: what waits on compliance first, then what waits
 * on the team; « accepted » once every link it holds was declared and accepted.
 */
export function nodeDeclaration(o: Ownership, nodeId: string): Declaration | null {
  const own = drawn(o).filter((l) => l.from === nodeId)
  const states = own.map(declarationOf)
  for (const s of ['declared', 'corrected', 'to_correct'] as const) {
    if (states.includes(s)) return s
  }
  return own.length > 0 && states.every((s) => s === 'accepted') ? 'accepted' : null
}

/** Whether a node's links all wait on a decision (proposed, declared, back with the team). */
const undecidedOnly = (o: Ownership, nodeId: string) => {
  const own = drawn(o).filter((l) => l.from === nodeId)
  return own.length > 0 && own.every((l) => l.status !== 'validated')
}

/**
 * The team's flag a node carries in the drawing (D3 v224), after a beneficial owner's and a
 * candidate's: « Déclaré par le client », « Corrigé par le client », « À corriger par le
 * client » while its links all wait; « Déclaré, accepté » once accepted. Null: none.
 */
export function declarationFlag(o: Ownership, nodeId: string): Declaration | null {
  const declaration = nodeDeclaration(o, nodeId)
  if (!declaration || nodeId === o.subject) return null
  // D3 v224 draws a person's declared link; an entity's keeps its own flag (#1202).
  if (o.nodes.find((n) => n.id === nodeId)?.kind !== 'person') return null
  const b = o.beneficialOwners.find((x) => x.personId === nodeId)
  if (b && standing(b)) return null
  if (declaration !== 'accepted') return undecidedOnly(o, nodeId) ? declaration : null
  return b?.decision === 'candidate' ? null : declaration
}

/**
 * Whether the graph holds a link the team declared, decided or not: the legend reads « Proposé
 * ou déclaré, à décider » (D3 v224, state 2 too).
 */
export const hasDeclarations = (o: Ownership) => drawn(o).some((l) => declarationOf(l) !== null)

/** The key of a line's link in the list under 600 px (`NarrowWords.states`): a pair of nodes. */
export const edgeKey = (from: string, to: string) => `${from}-${to}`

/** « 60 % », « 25,5 % »: basis points as a percentage, as the canvas writes it. */
export function percent(bp: number, locale: string): string {
  const n = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 2,
  }).format(bp / 100)
  return locale === 'en' ? `${n}%` : `${n} %`
}

/** « f » for a person whose civility is « Mme », else « m »: the words agree with the person. */
export const genderOf = (node: OwnershipNode | undefined) =>
  node?.kind === 'person' && node.civility === 'Mme' ? 'f' : 'm'

/** Whether the organisation's units are split (usufruct and bare ownership): « Pleine propriété ». */
const split = (o: Ownership, organisationId: string) =>
  o.links.some(
    (l) => l.to === organisationId && (l.type === 'usufruct' || l.type === 'bare_ownership'),
  )

/** The kind of a link as its label names it: full ownership beside a split, else capital. */
const kindOf = (o: Ownership, l: OwnershipLink) =>
  l.type === 'owns_capital' && split(o, l.to) ? 'full' : l.type

/** An edge's label: « Usufruit 60 % », « Pleine propriété 40 % », « Capital 80 % ». */
export function edgeLabel(o: Ownership, l: OwnershipLink, say: Say, locale: string): string {
  const kind = kindOf(o, l)
  if (l.percentBp === null) return say(`bo.own.edge.${kind}.bare`)
  return say(`bo.own.edge.${kind}`, { percent: percent(l.percentBp, locale) })
}

/**
 * A link told in a sentence, from its holder's side: « Usufruit de 60 % de SC Montclar
 * Patrimoine », « 20 % du capital de Corbélie Participations SAS ».
 */
export const CONTROL_MEANS = ['appoints_officers', 'veto', 'agreement', 'other'] as const

/**
 * A control by other means the team declared (D3 v232 3): « Contrôle de SC Montclar Patrimoine
 * par un autre moyen : » and its means, « un droit de veto », apart so a card sets it in bold.
 * Null for any other link.
 */
export function controlWords(
  o: Ownership,
  l: OwnershipLink,
  say: Say,
): { lead: string; means: string } | null {
  if (l.type !== 'controls' || !l.control) return null
  const to = o.nodes.find((n) => n.id === l.to)?.name ?? ''
  const means = (CONTROL_MEANS as readonly string[]).includes(l.control.means)
    ? l.control.means
    : 'other'
  return { lead: say('bo.ctl.link', { to }), means: say(`bo.ctl.means.${means}`) }
}

export function linkWords(o: Ownership, l: OwnershipLink, say: Say, locale: string): string {
  const control = controlWords(o, l, say)
  if (control) return `${control.lead}${control.means}`
  const to = o.nodes.find((n) => n.id === l.to)?.name ?? ''
  const kind = kindOf(o, l)
  if (l.percentBp === null) return say(`bo.own.link.${kind}.bare`, { to })
  return say(`bo.own.link.${kind}`, { percent: percent(l.percentBp, locale), to })
}

/**
 * A link told apart from the graph's links (a proposal the team set aside, D3 v232 1), as
 * `linkWords` tells it: full ownership beside a split.
 */
export function asideWords(o: Ownership, l: ToldLink, say: Say, locale: string): string {
  const to = l.toName ?? ''
  if (!l.type) return to
  const kind = l.type === 'owns_capital' && l.to && split(o, l.to) ? 'full' : l.type
  if (l.percentBp === null) return say(`bo.own.link.${kind}.bare`, { to })
  return say(`bo.own.link.${kind}`, { percent: percent(l.percentBp, locale), to })
}

/** A link told without what it holds (« nue-propriété de 60 % », D3 v232 2's column box). */
export function shortLinkWords(o: Ownership, l: OwnershipLink, say: Say, locale: string): string {
  const kind = kindOf(o, l)
  if (l.percentBp === null) return say(`bo.lr.short.${kind}.bare`)
  return say(`bo.lr.short.${kind}`, { percent: percent(l.percentBp, locale) })
}

/** The owners whose decision stands (confirmed, or control by other means): « Bénéficiaire effectif ». */
const standing = (b: BeneficialOwner) =>
  (b.decision === 'confirmed' || b.decision === 'other_means') && !b.reopened

/**
 * The drawing of block 1 (D3 v174): each node a row from the top, a holder above what it holds,
 * the entity at the bottom; the owners decided and their chains stand out; a proposal is dashed.
 * The longest chain from a node to the entity gives its row, so a direct link that skips a row
 * runs down the side, as the canvas draws Hugues Montclar's 20 %.
 */
export function drawing(
  o: Ownership,
  say: Say,
  locale: string,
  countryName: (iso2: string) => string,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const links = drawn(o)
  const byId = new Map(o.nodes.map((n) => [n.id, n]))
  const owners = new Map(o.beneficialOwners.map((b) => [b.personId, b]))
  // The longest chain from each node down to the entity, in links.
  const depth = new Map<string, number>([[o.subject, 0]])
  for (let round = 0; round < o.nodes.length + 1; round++) {
    let moved = false
    for (const l of links) {
      const below = depth.get(l.to)
      if (below === undefined) continue
      if ((depth.get(l.from) ?? -1) < below + 1 && below + 1 <= o.nodes.length) {
        depth.set(l.from, below + 1)
        moved = true
      }
    }
    if (!moved) break
  }
  // A person controlling by other means enters the graph with no link (D3 v210 state 10): beside
  // the entity, on its row, where no chain reaches it.
  for (const b of o.beneficialOwners) {
    if (b.decision === 'other_means' && !depth.has(b.personId)) depth.set(b.personId, 0)
  }
  const deepest = Math.max(0, ...depth.values())
  const chain = new Set(o.beneficialOwners.filter(standing).flatMap((b) => b.path))
  const rank = (id: string) => {
    const b = owners.get(id)
    return [undecidedOnly(o, id) ? 1 : 0, -(b?.sharePercentBp ?? -1), byId.get(id)?.name ?? '']
  }
  const shown = [...depth.keys()].filter((id) => byId.has(id))
  shown.sort((a, b) => {
    const [pa, sa, na] = rank(a) as [number, number, string]
    const [pb, sb, nb] = rank(b) as [number, number, string]
    return pa - pb || sa - sb || na.localeCompare(nb, locale)
  })
  const nodes: GraphNode[] = shown.map((id) => {
    const n = byId.get(id) as OwnershipNode
    const level = deepest - (depth.get(id) ?? 0)
    if (n.kind === 'organisation') {
      if (n.subscriber || id === o.subject) {
        return {
          id,
          name: n.name,
          kind: { icon: 'entity', label: say('bo.own.kind.subscriber') },
          level,
          state: 'subject',
        }
      }
      const place = [n.place?.city, n.place?.country ? countryName(n.place.country) : null]
        .filter(Boolean)
        .join(', ')
      return {
        id,
        name: n.name,
        kind: { icon: 'entity', label: n.legalForm ?? say('bo.own.kind.entity') },
        level,
        ...(place ? { flag: place } : {}),
      }
    }
    const g = genderOf(n)
    const kind = { icon: 'person' as const, label: say('bo.own.kind.person') }
    const b = owners.get(id)
    if (b && standing(b)) {
      return { id, name: n.name, kind, level, state: 'ubo', flag: say('bo.own.node.ubo') }
    }
    const declaration = declarationFlag(o, id)
    if (undecidedOnly(o, id)) {
      return {
        id,
        name: n.name,
        kind,
        level,
        state: 'proposed',
        // « IA » only where a reading proposed (#889): a preparer's declaration carries none, nor
        // a reading the team declared since (D3 v224: « jamais le badge IA »).
        // Nor a node the team's flag names (D3 v228): its proposal's tag is on its own line.
        ai:
          !declaration &&
          links.some((l) => l.from === id && l.proposedBy === 'reading' && l.status === 'proposed'),
        flag: declaration ? say(`bo.own.node.${declaration}`) : say(`bo.own.node.proposed.${g}`),
      }
    }
    if (b?.decision === 'candidate') {
      return { id, name: n.name, kind, level, flag: say(`bo.own.node.candidate.${g}`) }
    }
    // « Déclaré, accepté » (D3 v224 state 2).
    if (declaration === 'accepted') {
      return { id, name: n.name, kind, level, flag: say('bo.own.node.accepted') }
    }
    return { id, name: n.name, kind, level }
  })
  // One edge for a pair: the kit draws a pair once, so two links of one pair share it.
  const pairs = new Map<string, OwnershipLink[]>()
  for (const l of links) {
    if (!depth.has(l.from)) continue
    const key = `${l.from}-${l.to}`
    pairs.set(key, [...(pairs.get(key) ?? []), l])
  }
  const edges: GraphEdge[] = [...pairs.values()].map((pair) => {
    const first = pair[0] as OwnershipLink
    return {
      from: first.from,
      to: first.to,
      label: pair.map((l) => edgeLabel(o, l, say, locale)).join(say('bo.own.edge.sep')),
      // Dashed while nothing is validated: proposed, declared or back with the team (D3 v224).
      state: pair.some((l) => l.status !== 'validated')
        ? 'proposed'
        : pair.some((l) => chain.has(l.id))
          ? 'ubo'
          : 'validated',
    }
  })
  return { nodes, edges }
}

/**
 * A chain of block 2 in a sentence (v174): « Usufruit de 60 % de SC Montclar Patrimoine, qui
 * détient 80 % de Corbélie Participations SAS. », « 20 % de Corbélie Participations SAS en
 * direct. »
 */
export function pathWords(o: Ownership, path: string[], say: Say, locale: string): string {
  const links = path.flatMap((id) => o.links.filter((l) => l.id === id))
  const [first, ...rest] = links
  if (!first) return ''
  const to = (l: OwnershipLink) => o.nodes.find((n) => n.id === l.to)?.name ?? ''
  if (rest.length === 0 && first.type === 'owns_capital' && first.percentBp !== null) {
    return say('bo.own.path.direct', { percent: percent(first.percentBp, locale), to: to(first) })
  }
  const head = linkWords(o, first, say, locale)
  const tail = rest.map((l) =>
    l.percentBp === null
      ? say('bo.own.path.then.bare', { to: to(l) })
      : say('bo.own.path.then', { percent: percent(l.percentBp, locale), to: to(l) }),
  )
  return `${[head, ...tail].join(say('bo.own.path.sep'))}.`
}

/**
 * A candidate by a control the team declared (D3 v232 3 bis): « Contrôle par d'autres moyens :
 * un droit de veto sur SC Montclar Patrimoine, qui détient 80 % de Corbélie Participations SAS. »,
 * the controlled entity followed down to the subscriber by validated holdings (the shortest
 * chain). Null when the candidacy rests on no such link.
 */
export function controlPathWords(
  o: Ownership,
  b: BeneficialOwner,
  say: Say,
  locale: string,
): { words: string; link: OwnershipLink } | null {
  const link = o.links.find(
    (l) => b.path.includes(l.id) && l.type === 'controls' && l.from === b.personId && l.control,
  )
  if (!link?.control) return null
  const name = (id: string) => o.nodes.find((n) => n.id === id)?.name ?? ''
  const means = (CONTROL_MEANS as readonly string[]).includes(link.control.means)
    ? link.control.means
    : 'other'
  const head = say('bo.ctl.path', { means: say(`bo.ctl.means.${means}`), to: name(link.to) })
  // The shortest chain of validated holdings from the controlled entity down to the subscriber.
  const holds = drawn(o).filter(
    (l) => l.status === 'validated' && l.type !== 'controls' && l.type !== 'legal_representative',
  )
  let chain: OwnershipLink[] = []
  const queue: { at: string; via: OwnershipLink[] }[] = [{ at: link.to, via: [] }]
  const seen = new Set([link.to])
  while (queue.length > 0) {
    const step = queue.shift() as { at: string; via: OwnershipLink[] }
    if (step.at === o.subject) {
      chain = step.via
      break
    }
    for (const l of holds.filter((x) => x.from === step.at && !seen.has(x.to))) {
      seen.add(l.to)
      queue.push({ at: l.to, via: [...step.via, l] })
    }
  }
  const tail = chain.map((l) =>
    l.percentBp === null
      ? say('bo.own.path.then.bare', { to: name(l.to) })
      : say('bo.own.path.then', { percent: percent(l.percentBp, locale), to: name(l.to) }),
  )
  return { words: `${[head, ...tail].join(say('bo.own.path.sep'))}.`, link }
}

/**
 * Units split on the chain (v174, under Aurélie Montclar's row): the usufructuary and the bare
 * owner are both candidates for those units. The words agree with each of them. Null when no
 * link of the chain is a bare ownership.
 */
export function splitWords(o: Ownership, b: BeneficialOwner, say: Say): string | null {
  const bare = o.links.find((l) => b.path.includes(l.id) && l.type === 'bare_ownership')
  if (!bare) return null
  const usufruct = o.links.find((l) => l.to === bare.to && l.type === 'usufruct')
  const node = (id: string | undefined) => o.nodes.find((n) => n.id === id)
  return say('bo.own.split', {
    usufructuary: say(`bo.own.split.usufructuary.${genderOf(node(usufruct?.from))}`),
    bare: say(`bo.own.split.bare.${genderOf(node(bare.from))}`),
  })
}

/** The words of a person's links, for the box of the node chosen: « Usufruit de 60 % de … ; … ». */
export function nodeLinks(o: Ownership, nodeId: string, say: Say, locale: string): string {
  return drawn(o)
    .filter((l) => l.from === nodeId)
    .map((l) => linkWords(o, l, say, locale))
    .join(say('bo.own.links.sep'))
}

/**
 * « 18 % du capital », « 34 % des droits de vote » (D3 v210 state 12): both when they differ, the
 * one above 25 % marked; one figure when they are equal, or when the basis is no share.
 */
export function shareParts(
  b: BeneficialOwner,
  say: Say,
  locale: string,
): { text: string; over: boolean }[] {
  if (b.basis === 'legal_representative' || b.basis === 'other_means') {
    return [{ text: say('bo.own.share.none'), over: false }]
  }
  if (b.capitalBp === b.votesBp || b.sharePercentBp === null) {
    return b.sharePercentBp === null
      ? []
      : [{ text: percent(b.sharePercentBp, locale), over: false }]
  }
  return [
    {
      text: say('bo.own.share.capital', { percent: percent(b.capitalBp, locale) }),
      over: b.capitalBp > THRESHOLD_BP,
    },
    {
      text: say('bo.own.share.votes', { percent: percent(b.votesBp, locale) }),
      over: b.votesBp > THRESHOLD_BP,
    },
  ]
}

/** More than 25 %: strictly above, in basis points, as `core`'s rules count. */
export const THRESHOLD_BP = 2500

/** A link of the history in words: « 70 % du capital de Corbélie Participations SAS ». */
export function toldWords(l: ToldLink, say: Say, locale: string): string {
  const to = l.toName ?? ''
  if (!l.type) return to
  const kind = l.type
  if (l.percentBp === null) return say(`bo.own.link.${kind}.bare`, { to })
  return say(`bo.own.link.${kind}`, { percent: percent(l.percentBp, locale), to })
}

/**
 * What changed under a decision re-opened (D3 v210 state 9): « Lien corrigé le 08/12/2026 :
 * SC Montclar Patrimoine, 80 % → 70 % du capital de Corbélie Participations SAS. »
 */
export function changeWords(
  c: NonNullable<BeneficialOwner['reopened']>['changes'][number],
  say: Say,
  locale: string,
  date: (iso: string | null) => string,
): string {
  const link = toldWords(c.link, say, locale)
  const from = c.link.fromName ?? ''
  if (c.kind === 'corrected' && c.was && c.was.percentBp !== null && c.link.percentBp !== null) {
    return say('bo.own.change.corrected', {
      date: date(c.at),
      from,
      was: percent(c.was.percentBp, locale),
      link,
    })
  }
  return say(`bo.own.change.${c.kind}`, { date: date(c.at), from, link })
}

/** Whether every link a node holds was added by compliance (D3 v210 state 2, « Ajouté par vous »). */
export const addedOnly = (o: Ownership, nodeId: string) => {
  const own = o.links.filter((l) => l.from === nodeId)
  return own.length > 0 && own.every((l) => l.added !== null)
}

/** The six natures of a link (D3 v210 `BO-42-graphe-etats` state 1), in the panel's order. */
export const NATURES = [
  'owns_capital',
  'usufruct',
  'bare_ownership',
  'owns_voting_rights',
  'controls',
  'legal_representative',
] as const
export type Nature = (typeof NATURES)[number]

/** The natures that carry a percentage: neither a control by other means nor a representative. */
export const SHARED: readonly Nature[] = [
  'owns_capital',
  'usufruct',
  'bare_ownership',
  'owns_voting_rights',
]

/**
 * The families of shares that cannot pass 100 % of one entity, as `core` counts them: the units'
 * owners (capital and bare ownership), their users (capital and usufruct), the votes.
 */
const FAMILIES: readonly (readonly Nature[])[] = [
  ['owns_capital', 'bare_ownership'],
  ['owns_capital', 'usufruct'],
  ['owns_voting_rights'],
]

/**
 * How many basis points each nature may still take into `to`, the validated links but `except`
 * counted: what a panel offers before `core` would refuse it (`percentBp: over_total`, #897).
 */
export function roomOf(o: Ownership, to: string, except: string | null): Record<string, number> {
  const room: Record<string, number> = {}
  for (const type of SHARED) {
    room[type] = Math.min(
      ...FAMILIES.filter((f) => f.includes(type)).map(
        (f) =>
          10_000 -
          o.links
            .filter(
              (l) =>
                l.id !== except &&
                l.status === 'validated' &&
                l.to === to &&
                (f as readonly string[]).includes(l.type),
            )
            .reduce((sum, l) => sum + (l.percentBp ?? 0), 0),
      ),
    )
  }
  return room
}

/** A percentage typed (« 68,5 », « 68.5 %»), in basis points; null when it is no number. */
export function typedBp(text: string): number | null {
  const n = Number(text.replace(/\s/g, '').replace(',', '.').replace(/%$/, ''))
  return text.trim() && Number.isFinite(n) ? Math.round(n * 100) : null
}

/** The review ended (approved, its update due, restricted or rejected): what was left undecided says so. */
export function reviewEnded(status: string): boolean {
  return ['approved', 'update_due', 'restricted', 'rejected'].includes(status)
}

/**
 * Why blocks 1 and 2 offer no gesture (D3 v210 state 14), for the banner: the file approved,
 * rejected, not yet sent, or returned to the team (`info_requested`); null while compliance
 * decides.
 */
export function closedOf(
  status: string,
  decidable: boolean,
): 'approved' | 'rejected' | 'draft' | 'returned' | null {
  if (decidable) return null
  if (['approved', 'update_due', 'restricted'].includes(status)) return 'approved'
  if (status === 'rejected') return 'rejected'
  if (status === 'draft') return 'draft'
  if (status === 'info_requested') return 'returned'
  return null
}

/**
 * Which of a draft's sections compliance may already decide (D3 v236, #1238): none sent (today's
 * banner, its sentence changed), « Détention et contrôle » (blocks 1 and 2), « Personnes » (block
 * 4), or both; null out of draft.
 */
export function draftOf(
  o: Pick<Ownership, 'draftSections'> | null,
): 'none' | 'ownership' | 'people' | 'both' | null {
  const d = o?.draftSections
  if (!d) return null
  if (d.ownership && d.people) return 'both'
  return d.ownership ? 'ownership' : d.people ? 'people' : 'none'
}

/**
 * The blocks a draft shows « Pas encore envoyée(s) par l'équipe » (D3 v236 states 1, 2 and 2 bis):
 * those of every section not sent yet. Nothing of an unsent section is shown.
 */
export function notSentOf(draft: ReturnType<typeof draftOf>): {
  ownership: boolean
  powers: boolean
} {
  return {
    ownership: draft === 'none' || draft === 'people',
    powers: draft === 'none' || draft === 'ownership',
  }
}

/** « Retourné le … »: the latest request still open on the file, null when none is. */
export function returnedOn(
  requests: readonly { status: string; createdAt: string }[],
): string | null {
  return (
    requests
      .filter((r) => r.status === 'open')
      .map((r) => r.createdAt)
      .sort()
      .at(-1) ?? null
  )
}

/**
 * Whom « Ajouter une personne qui contrôle par d'autres moyens » offers: the graph's people,
 * neither controlling by other means already nor candidates by capital or votes, whom `core`
 * would refuse (`a_candidate`, #889, #897).
 */
export function otherMeansPeople(o: Ownership): { id: string; name: string }[] {
  const inGraph = new Set(drawn(o).flatMap((l) => [l.from, l.to]))
  const taken = new Set(
    o.beneficialOwners
      .filter((b) => b.decision === 'other_means' || b.basis === 'capital' || b.basis === 'votes')
      .map((b) => b.personId),
  )
  return o.nodes
    .filter((n) => n.kind === 'person' && inGraph.has(n.id) && !taken.has(n.id))
    .map((n) => ({ id: n.id, name: n.name }))
}

/** The team's report still open on a link (D3 v232 2): the link counts as it is meanwhile. */
export const openReportOn = (o: Ownership, linkId: string) =>
  (o.linkReports ?? []).find((r) => r.link?.id === linkId && r.state === 'open')

/** The latest report closed on a link: « Corrigé … sur signalement du client », « Lien gardé ». */
export const closedReportOn = (o: Ownership, linkId: string) =>
  (o.linkReports ?? []).filter((r) => r.link?.id === linkId && r.state !== 'open').at(-1)

/** The reports open on the links block 1 draws, oldest first: « n à traiter ». */
export const openLinkReports = (o: Ownership) =>
  (o.linkReports ?? []).filter(
    (r) => r.state === 'open' && drawn(o).some((l) => l.id === r.link?.id),
  )

/**
 * The value the team says exact, when it reads as a percentage (D3 v232 2 bis: « prérempli avec
 * ce que l'équipe dit exact quand la valeur se lit »): the first one that is not the link's.
 */
export function toldPercent(text: string, currentBp: number | null): string | null {
  for (const m of text.matchAll(/(\d{1,3}(?:[.,]\d{1,2})?)\s?%/g)) {
    const typed = m[1] as string
    const bp = typedBp(typed)
    if (bp !== null && bp > 0 && bp <= 10_000 && bp !== currentBp) return typed
  }
  return null
}

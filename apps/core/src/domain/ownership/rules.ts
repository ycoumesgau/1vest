/**
 * The rules that find an entity's beneficial owners in its ownership graph (BO-42 block 2, #889;
 * CMF art. R. 561-1 to R. 561-3-0 [V]): a natural person who holds, directly or through a chain,
 * more than 25 % of the entity's capital or of its voting rights; failing any, its legal
 * representative. Pure: the same rules serve compliance's review (BO-42) and, later, the entity's
 * own graph in the LP tunnel (INV-63), each with the links it may read.
 *
 * - Only **validated** links count. A person whose only links are proposed, declared by the
 *   entity's team or back with it to correct (INV-63) is not a candidate; the read names them
 *   apart (`pending`).
 * - Along a chain the shares multiply; over several chains they add up.
 * - Dismembered shares count in full for both the usufructuary and the bare owner (D3 v174:
 *   « l'usufruitier et la nue-propriétaire sont tous deux candidats pour ces parts »).
 * - Voting rights follow the `owns_voting_rights` links into an entity that has any, and its
 *   capital links otherwise (one share, one vote, unless the graph says better).
 * - Failing anyone above 25 %, or once every such candidate is set aside with nobody controlling
 *   it by other means, the legal representatives are the candidates.
 */

export const CAPITAL_TYPES = ['owns_capital', 'usufruct', 'bare_ownership'] as const
export const VOTE_TYPE = 'owns_voting_rights'
/** The types the graph of BO-42 block 1 reads, besides the subject's legal representative. */
export const GRAPH_TYPES = [...CAPITAL_TYPES, VOTE_TYPE, 'controls'] as const
/** The types that carry a percentage. */
export const SHARE_TYPES = [...CAPITAL_TYPES, VOTE_TYPE] as const
export const LINK_TYPES = [...GRAPH_TYPES, 'legal_representative'] as const
export type LinkType = (typeof LINK_TYPES)[number]

/** More than 25 %: strictly above, in basis points. */
export const THRESHOLD_BP = 2500
/** A chain longer than this is not followed (a graph is never that deep; a cycle never ends). */
const MAX_DEPTH = 12

export type RuleLink = {
  id: string
  fromPersonId: string | null
  fromOrganisationId: string | null
  toOrganisationId: string
  type: LinkType
  percentBp: number | null
  /** `declared` and `to_correct`: the entity's team's declaration, not compliance's (INV-63). */
  status: 'proposed' | 'validated' | 'declared' | 'to_correct'
}

export type Basis = 'capital' | 'votes' | 'legal_representative'

export type Candidate = {
  personId: string
  /** Basis points of capital and of votes, rounded once summed. */
  capitalBp: number
  votesBp: number
  /** The share the basis gives (null for a legal representative). */
  shareBp: number | null
  basis: Basis
  /** Each chain from the person to the entity, as link ids from the person down. */
  paths: string[][]
  /** Every link the candidacy rests on, sorted: what a decision on it rests on. */
  linkIds: string[]
}

type Walk = { fraction: number; paths: string[][] }

/**
 * Each person's share of `subject` through `types`, and the chains that give it. `typesInto`
 * picks, for an entity, the link types that count into it.
 */
function walk(
  subject: string,
  links: RuleLink[],
  typesInto: (organisationId: string) => readonly string[],
): Map<string, Walk> {
  const into = new Map<string, RuleLink[]>()
  for (const link of links) {
    if (link.status !== 'validated' || link.percentBp === null) continue
    into.set(link.toOrganisationId, [...(into.get(link.toOrganisationId) ?? []), link])
  }
  const found = new Map<string, Walk>()
  const climb = (org: string, fraction: number, below: string[], seen: Set<string>) => {
    if (below.length >= MAX_DEPTH) return
    const types = typesInto(org)
    for (const link of into.get(org) ?? []) {
      if (!types.includes(link.type)) continue
      const share = fraction * ((link.percentBp ?? 0) / 10_000)
      const path = [link.id, ...below]
      if (link.fromPersonId) {
        const walked = found.get(link.fromPersonId) ?? { fraction: 0, paths: [] }
        walked.fraction += share
        walked.paths.push(path)
        found.set(link.fromPersonId, walked)
      } else if (link.fromOrganisationId && !seen.has(link.fromOrganisationId)) {
        climb(link.fromOrganisationId, share, path, new Set([...seen, link.fromOrganisationId]))
      }
    }
  }
  climb(subject, 1, [], new Set([subject]))
  return found
}

const bp = (fraction: number) => Math.round(fraction * 10_000)
/** Above 25 %, past the float's dust (0.25 must stay out). */
const above = (fraction: number) => fraction * 10_000 > THRESHOLD_BP + 1e-6

/**
 * The candidates the validated graph gives, by capital or votes, and the people whose links are
 * all still undecided (proposed, declared, to correct). `setAside` holds the people compliance set aside, and `otherMeans` whether
 * someone controls the entity by other means: together they decide whether the legal
 * representatives stand in (« à défaut »).
 */
export function candidatesOf(
  subject: string,
  links: RuleLink[],
  decided: { setAside?: ReadonlySet<string>; otherMeans?: boolean } = {},
): { candidates: Candidate[]; pending: string[] } {
  const capital = walk(subject, links, () => CAPITAL_TYPES)
  const withVotes = new Set(
    links
      .filter((l) => l.status === 'validated' && l.type === VOTE_TYPE)
      .map((l) => l.toOrganisationId),
  )
  const votes = walk(subject, links, (org) => (withVotes.has(org) ? [VOTE_TYPE] : CAPITAL_TYPES))
  const people = new Set([...capital.keys(), ...votes.keys()])
  const candidates: Candidate[] = []
  for (const personId of people) {
    const c = capital.get(personId)
    const v = votes.get(personId)
    const byCapital = c !== undefined && above(c.fraction)
    const byVotes = v !== undefined && above(v.fraction)
    if (!byCapital && !byVotes) continue
    const capitalBp = bp(c?.fraction ?? 0)
    const votesBp = bp(v?.fraction ?? 0)
    // The larger share names the basis; capital when both are equal.
    const basis: Basis = byCapital && capitalBp >= votesBp ? 'capital' : 'votes'
    const paths = unique([
      ...(byCapital ? (c?.paths ?? []) : []),
      ...(byVotes ? (v?.paths ?? []) : []),
    ])
    candidates.push({
      personId,
      capitalBp,
      votesBp,
      shareBp: basis === 'capital' ? capitalBp : votesBp,
      basis,
      paths,
      linkIds: [...new Set(paths.flat())].sort(),
    })
  }
  const standing = candidates.filter((c) => !decided.setAside?.has(c.personId))
  if (standing.length === 0 && !decided.otherMeans) {
    for (const link of links) {
      if (
        link.status === 'validated' &&
        link.type === 'legal_representative' &&
        link.toOrganisationId === subject &&
        link.fromPersonId &&
        !candidates.some((c) => c.personId === link.fromPersonId)
      ) {
        candidates.push({
          personId: link.fromPersonId,
          capitalBp: 0,
          votesBp: 0,
          shareBp: null,
          basis: 'legal_representative',
          paths: [[link.id]],
          linkIds: [link.id],
        })
      }
    }
  }
  candidates.sort(
    (a, b) => (b.shareBp ?? -1) - (a.shareBp ?? -1) || a.personId.localeCompare(b.personId),
  )
  const known = new Set(candidates.map((c) => c.personId))
  const pending = [
    ...new Set(
      links
        .filter(
          (l) =>
            l.status !== 'validated' &&
            l.fromPersonId !== null &&
            (SHARE_TYPES as readonly string[]).includes(l.type) &&
            !known.has(l.fromPersonId),
        )
        .map((l) => l.fromPersonId as string),
    ),
  ]
  return { candidates, pending }
}

function unique(paths: string[][]): string[][] {
  const seen = new Set<string>()
  return paths.filter((p) => {
    const key = p.join('>')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * Whether `from` may hold `to` without closing a cycle: `to` must not already hold `from`,
 * directly or through a chain, by any link not rejected.
 */
export function closesCycle(links: RuleLink[], fromOrganisationId: string, to: string): boolean {
  if (fromOrganisationId === to) return true
  const holders = new Map<string, string[]>()
  for (const l of links) {
    if (l.fromOrganisationId) {
      holders.set(l.toOrganisationId, [
        ...(holders.get(l.toOrganisationId) ?? []),
        l.fromOrganisationId,
      ])
    }
  }
  // Climb from `from` through its holders: reaching `to` means `to` holds `from`.
  const stack = [fromOrganisationId]
  const seen = new Set<string>()
  while (stack.length > 0) {
    const org = stack.pop() as string
    if (seen.has(org)) continue
    seen.add(org)
    for (const holder of holders.get(org) ?? []) {
      if (holder === to) return true
      stack.push(holder)
    }
  }
  return false
}

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { fill, type GraphEdge, type GraphNode } from '@1vest/ui'
import type { CompanyOwnership } from './company-core'

const say = (key: MessageKey, locale: Locale, values: Record<string, string> = {}) =>
  fill(t(key, locale), values)

/** « 100 % », a share in basis points. */
export const percentOf = (bp: number, locale: Locale) =>
  `${new Intl.NumberFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: 2 }).format(bp / 100)} %`

/** The link types `core` keeps, as INV-63 names them on the drawing (`inv.ed.edge.*`). */
const EDGE_TYPES = [
  'owns_capital',
  'full',
  'usufruct',
  'bare_ownership',
  'owns_voting_rights',
  'controls',
  'legal_representative',
] as const

function edgeLabel(type: string, bp: number | null, locale: Locale): string {
  const known = EDGE_TYPES.find((k) => k === type)
  if (!known) return bp === null ? '' : percentOf(bp, locale)
  return say(`inv.ed.edge.${known}`, locale, {
    percent: bp === null ? '' : percentOf(bp, locale),
  }).trim()
}

/**
 * PAR-22 step 2's drawing (D2 v198 `PAR-22-societe-etats` 1), as INV-63 draws it: each holder
 * above what it holds, the company at the foot; the beneficial owners and their chain lit, the
 * links still to validate dashed. Links between the same two parties make one edge.
 */
export function companyGraph(
  o: CompanyOwnership,
  locale: Locale,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const depth = new Map<string, number>([[o.subject, 0]])
  for (let round = 0; round <= o.nodes.length; round++) {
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
  // A holder only the adviser declared (D2 v215 2): dashed, « Saisi par vous », no « IA ».
  const declaredOnly = (id: string) => {
    const own = o.links.filter((l) => l.from === id && l.type !== 'legal_representative')
    return own.length > 0 && own.every((l) => l.declared?.by.you)
  }
  const ubo = new Map(o.candidates.map((c) => [c.personId, c]))
  const lit = new Set(o.candidates.flatMap((c) => c.linkIds))
  const nodes: GraphNode[] = o.nodes
    .filter((n) => depth.has(n.id))
    .map((n) => {
      const level = deepest - (depth.get(n.id) ?? 0)
      if (n.id === o.subject) {
        return {
          id: n.id,
          name: n.name,
          kind: { icon: 'entity', label: t('inv.ed.kind.subscriber', locale) },
          level,
          state: 'subject',
        }
      }
      const yours =
        declaredOnly(n.id) && !ubo.has(n.id)
          ? {
              state: 'proposed' as const,
              flag: t('partner.company.edit.line.yours', locale),
              ai: false,
            }
          : {}
      if (n.kind === 'organisation') {
        return {
          id: n.id,
          name: n.name,
          kind: { icon: 'entity', label: n.legalForm ?? t('inv.ed.kind.entity', locale) },
          level,
          ...yours,
        }
      }
      const owner = ubo.get(n.id)
      return {
        id: n.id,
        name: n.name,
        kind: { icon: 'person', label: t('inv.ed.kind.person', locale) },
        level,
        ...(owner
          ? {
              state: 'ubo' as const,
              flag:
                owner.shareBp === null
                  ? t('partner.company.own.ubo', locale)
                  : say('partner.company.own.ubo.share', locale, {
                      percent: percentOf(owner.shareBp, locale),
                    }),
            }
          : yours),
      }
    })
  const held = new Set(
    o.links.filter((l) => l.type !== 'legal_representative').map((l) => `${l.from}>${l.to}`),
  )
  const capital = new Map(
    o.links.filter((l) => l.type === 'owns_capital').map((l) => [`${l.from}>${l.to}`, l]),
  )
  const votes = new Map(
    o.links.filter((l) => l.type === 'owns_voting_rights').map((l) => [`${l.from}>${l.to}`, l]),
  )
  // Whatever order core lists them in (by creation: the representative's link first), the
  // capital is named first, and an edge is lit or proposed if one of its links is.
  const rank = (type: string) => {
    const at = (EDGE_TYPES as readonly string[]).indexOf(type)
    return at < 0 ? EDGE_TYPES.length : at
  }
  const pairs = new Map<
    string,
    { from: string; to: string; parts: [number, string][]; states: Set<string> }
  >()
  for (const l of o.links) {
    if (!depth.has(l.from) || !depth.has(l.to)) continue
    const key = `${l.from}>${l.to}`
    // The drawing carries holdings (D2 v198 1): a role beside a holding is step 3's, not an edge.
    if (l.type === 'legal_representative' && held.has(key)) continue
    // Capital and votes in the same share read as one: « Capital et droits de vote 100 % ».
    const cap = capital.get(key)
    const vote = votes.get(key)
    const together = cap && vote && cap.percentBp !== null && cap.percentBp === vote.percentBp
    if (together && l.type === 'owns_voting_rights') continue
    const label =
      together && l.type === 'owns_capital' && l.percentBp !== null
        ? say('partner.company.edge.capital_and_votes', locale, {
            percent: percentOf(l.percentBp, locale),
          })
        : edgeLabel(l.type, l.percentBp, locale)
    const lights = lit.has(l.id) || (together && vote && lit.has(vote.id))
    // Declared by the adviser, to confirm by the representative: dashed, unless it makes a
    // beneficial owner (the chain stays lit).
    const state =
      l.state === 'proposed' || l.state === 'to_correct' || (l.declared?.by.you && !lights)
        ? 'proposed'
        : lights
          ? 'ubo'
          : 'validated'
    const pair = pairs.get(key) ?? { from: l.from, to: l.to, parts: [], states: new Set() }
    pair.parts.push([rank(l.type), label])
    pair.states.add(state)
    pairs.set(key, pair)
  }
  const edges: GraphEdge[] = [...pairs.values()].map((p) => ({
    from: p.from,
    to: p.to,
    label: p.parts
      .sort((a, b) => a[0] - b[0])
      .map(([, label]) => label)
      .filter(Boolean)
      .join(t('inv.ed.edge.sep', locale)),
    state: p.states.has('proposed') ? 'proposed' : p.states.has('ubo') ? 'ubo' : 'validated',
  }))
  return { nodes, edges }
}

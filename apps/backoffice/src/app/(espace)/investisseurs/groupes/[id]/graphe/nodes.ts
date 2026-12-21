import type { GraphEdge, GraphNode } from '@1vest/ui'
import type { Team } from '../../../../../../lib/groups'
import type { Words } from '../../../../../../lib/say'
import { groupHref, roleWords } from '../head'

/** What a node shows beside the team: an entity's file, an order's amount and status. */
export type Facts = {
  files: Map<string, string | null>
  forms?: Map<string, string | null>
  orders: Map<string, { amount: number | null; currency: string; status: string }>
}

/**
 * The nodes and links of the group (D3 v174 `BO-32-graphe`, v226 4): the group and the people
 * of its whole scope on the first row, its entities under it, then the people of an entity and
 * its subscriptions, then the people of one subscription. A link carries the role, or the
 * amount subscribed; the outside advisers only when asked.
 */
export function groupGraph(team: Team, facts: Facts, outside: boolean, w: Words) {
  const { say } = w
  const id = team.group.id
  const nodes: GraphNode[] = [
    {
      id,
      name: team.group.name,
      kind: { icon: 'group', label: say('bo.grp.badge') },
      level: 0,
      state: 'subject',
      href: groupHref(id),
    },
  ]
  const edges: GraphEdge[] = []
  const levelOf = { client_group: 0, holder: 2, subscription: 3 } as const
  for (const e of team.entities) {
    const status = facts.files.get(e.holderId)
    nodes.push({
      id: e.holderId,
      name: e.name,
      // « Entité, SAS » (D3 v174 `BO-32-graphe`): the short form of the company, as a code.
      kind: {
        icon: 'entity',
        label: facts.forms?.get(e.holderId)
          ? say('bo.grp.graph.entityForm', {
              form: (facts.forms.get(e.holderId) as string).toUpperCase(),
            })
          : say('bo.grp.graph.entity'),
      },
      level: 1,
      // « Dossier validé » (D3 v174 `BO-32-graphe`): the file's status names the file itself.
      flag: (status && say(`bo.file.status.${status}`)) || undefined,
      href: `/investisseurs/${e.holderId}`,
    })
    edges.push({ from: id, to: e.holderId, label: say('bo.grp.graph.ofGroup') })
    for (const s of e.subscriptions) {
      const order = facts.orders.get(s.id)
      nodes.push({
        id: s.id,
        name: s.fund,
        kind: { icon: 'document', label: say('bo.grp.graph.subscription') },
        level: 2,
        state: 'sub',
        flag: say(`status.backoffice.${order?.status ?? s.status}`) || undefined,
        href: `/souscriptions/${s.id}`,
      })
      edges.push({
        from: e.holderId,
        to: s.id,
        label: order?.amount != null ? w.money(order.amount, order.currency) : '',
      })
    }
  }
  const placed = new Set(nodes.map((n) => n.id))
  for (const m of team.members) {
    if (m.outside && !outside) continue
    if (!placed.has(m.scope.id)) continue
    const person = `p-${m.grantId}`
    nodes.push({
      id: person,
      name: m.user.name,
      kind: {
        icon: 'person',
        label: m.outside
          ? m.position
            ? upperFirst(say('bo.grp.graph.outsidePerson', { position: m.position }))
            : say('bo.grp.acc.outside')
          : m.position
            ? upperFirst(m.position)
            : say('bo.grp.graph.person'),
      },
      level: levelOf[m.scope.kind],
      ...(m.outside ? { state: 'ext' as const } : {}),
      href: `${groupHref(id, 'qui-voit-quoi')}?personne=${m.grantId}`,
    })
    // From the scope down to the person: a link runs from its upper end (`layoutGraph`).
    edges.push({ from: m.scope.id, to: person, label: roleWords(m.role, w) })
  }
  // The people of the whole group on its row, one on each side of it in turn (D3 v174
  // `BO-32-graphe`): each link to the group then meets no other node.
  const onGroup = nodes.filter((n) => n.level === 0 && n.id !== id)
  const left = onGroup.filter((_, i) => i % 2 === 1).reverse()
  const right = onGroup.filter((_, i) => i % 2 === 0)
  // Below, each row in the order of the row above: a node sits under the one it hangs from, so
  // the links of two entities do not cross (D3 v174 `BO-32-graphe`).
  const order = new Map<string, number>()
  for (const [i, n] of [...left, nodes[0] as GraphNode, ...right].entries()) order.set(n.id, i)
  const parentOf = new Map(edges.map((e) => [e.to, e.from]))
  const rest: GraphNode[] = []
  const deepest = Math.max(0, ...nodes.map((n) => n.level))
  for (let level = 1; level <= deepest; level++) {
    const row = nodes
      .filter((n) => n.level === level)
      .map((n, i) => ({ n, i, at: order.get(parentOf.get(n.id) ?? '') ?? -1 }))
      .sort((a, b) => a.at - b.at || a.i - b.i)
    row.forEach(({ n }, i) => {
      order.set(n.id, i)
      rest.push(n)
    })
  }
  return { nodes: [...left, nodes[0] as GraphNode, ...right, ...rest], edges }
}

/** « Directeur financier » (D3 v174 `BO-32-graphe`): a position as typed, its first letter raised. */
function upperFirst(text: string) {
  return text.charAt(0).toLocaleUpperCase('fr') + text.slice(1)
}

'use client'

import type { Locale } from '@1vest/i18n'
import { AiTag, BottomSheet, type GraphEdge, type GraphNode, Icon, OwnershipGraph } from '@1vest/ui'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { edgeKey } from '../../../../../lib/ownership'

/** The zoom's steps: « Réduire » and « Agrandir » move one step, the drawing starts at 1. */
export const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5] as const

/** The node chosen first: a beneficial owner, as the canvas draws Hugues Montclar, else a holder. */
export const firstChosen = (nodes: GraphNode[], subject: string) =>
  (nodes.find((n) => n.state === 'ubo') ?? nodes.find((n) => n.id !== subject))?.id

/** One row of the list under 600 px: a node, and the link it holds by (none for the subject). */
export type Row = { node: GraphNode; edge?: GraphEdge; under: Row[] }

/**
 * The list under 600 px (D3 v218 `BO-42-graphe-390`): a tree from the subscriber, each entity with
 * its holders indented under it, a holder by several paths under each; the nodes no chain reaches
 * (control by other means kept in block 2) apart, last, never left out.
 */
export function narrowTree(nodes: GraphNode[], edges: GraphEdge[], subject: string) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const reached = new Set<string>([subject])
  const under = (id: string, seen: Set<string>): Row[] =>
    edges.flatMap((edge) => {
      const node = edge.to === id && !seen.has(edge.from) ? byId.get(edge.from) : undefined
      if (!node) return []
      reached.add(node.id)
      return [{ node, edge, under: under(node.id, new Set([...seen, node.id])) }]
    })
  const root = byId.get(subject)
  const tree: Row | null = root ? { node: root, under: under(subject, new Set([subject])) } : null
  const loose = nodes.filter((n) => !reached.has(n.id)).map((node) => ({ node, under: [] }))
  return { tree, loose }
}

/** The words of the list under 600 px, said on the server. */
export type NarrowWords = {
  /** « 1. Détention et contrôle », which names the list. */
  title: string
  /** The badge of the proposals (« 1 à valider », « Fait »), none when the box has none. */
  badge?: ReactNode
  validated: string
  proposed: string
  ubo: string
  /** « Sous chaque entité, en retrait, ceux qui la détiennent. » */
  reading: string
  /** « Sans lien de détention » */
  loose: string
  /** « Ouvrir Hugues Montclar », by node. */
  open: Record<string, string>
  /** A node no chain reaches: « Contrôle par d'autres moyens, retenu au bloc 2 », by node. */
  looseLink: Record<string, string>
  /** « Déclaré par le client », with the team's icon, when the team declared links (D3 v228). */
  declared?: string
  /**
   * A line's state by its link, keyed `from-to` (D3 v228 2): « Déclaré par le client, à décider »
   * on a declared link, a proposal's words on a read one, the « IA » tag only there.
   */
  states?: Record<string, { text: ReactNode; ai?: boolean }>
}

function NarrowRow({
  row,
  words,
  onOpen,
  locale,
}: {
  row: Row
  words: NarrowWords
  onOpen?: (id: string) => void
  locale: Locale
}) {
  const { node, edge } = row
  // An entity's flag in words is its place, beside its kind; any other flag (a person's state,
  // « Ajouté par vous ») is the state, on its own line.
  const place = node.kind.icon === 'entity' && typeof node.flag === 'string' ? node.flag : null
  const kind = [node.kind.label, place].filter(Boolean).join(', ')
  const link = edge?.label ?? words.looseLink[node.id]
  const own = edge ? words.states?.[edgeKey(edge.from, edge.to)] : undefined
  const state = place ? null : (own?.text ?? node.flag)
  const ai = own ? own.ai === true : node.state === 'proposed' && node.ai !== false
  return (
    <li className={node.state === 'proposed' ? 'is-proposed' : undefined}>
      <div>
        <Icon name={node.kind.icon} size="sm" />
        <b>{node.name}</b>
        {onOpen && words.open[node.id] && (
          <button
            type="button"
            className="iv-iconbtn bo-graphlist__open"
            aria-label={words.open[node.id]}
            title={words.open[node.id]}
            onClick={() => onOpen(node.id)}
          >
            <Icon name="chevron-right" />
          </button>
        )}
        <small>
          {kind}
          {link && (
            <>
              {'\u00a0· '}
              {link}
            </>
          )}
        </small>
        {state && (
          <small className="bo-graphlist__state">
            {node.state === 'ubo' && <Icon name="check-circle" size="sm" />}
            {ai && <AiTag locale={locale} />}
            {node.state === 'ubo' || ai ? '\u00a0' : null}
            {state}
          </small>
        )}
      </div>
      {row.under.length > 0 && (
        <ul>
          {row.under.map((r, i) => (
            <NarrowRow
              // biome-ignore lint/suspicious/noArrayIndexKey: a holder by several paths repeats
              key={`${r.node.id}-${i}`}
              row={r}
              words={words}
              onOpen={onOpen}
              locale={locale}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** The list under 600 px, with what the drawing's tools and legend carry (D3 v218). */
export function NarrowList({
  nodes,
  edges,
  subject,
  add,
  words,
  onOpen,
  locale,
}: {
  nodes: GraphNode[]
  edges: GraphEdge[]
  subject: string
  add?: ReactNode
  words: NarrowWords
  onOpen?: (id: string) => void
  locale: Locale
}) {
  const { tree, loose } = narrowTree(nodes, edges, subject)
  const titleId = useId()
  return (
    <section className="iv-graphlist" aria-labelledby={titleId}>
      <div className="bo-graphlist__head">
        <b id={titleId}>{words.title}</b>
        {words.badge}
      </div>
      {add && <div className="bo-graphlist__add">{add}</div>}
      <p className="iv-graph__legend bo-graphlist__legend">
        <span>
          <i />
          {words.validated}
        </span>
        <span>
          <i className="is-proposed" />
          {words.proposed}
        </span>
        {words.declared && (
          <span>
            <Icon name="group" size="sm" />
            {words.declared}
          </span>
        )}
        <span>
          <Icon name="check-circle" size="sm" />
          {words.ubo}
        </span>
        <span>{words.reading}</span>
      </p>
      {tree && (
        <ul className="bo-graphlist__tree">
          <NarrowRow row={tree} words={words} onOpen={onOpen} locale={locale} />
        </ul>
      )}
      {loose.length > 0 && (
        <>
          <p className="iv-t-label bo-graphlist__loose">{words.loose}</p>
          <ul className="bo-graphlist__tree">
            {loose.map((r) => (
              <NarrowRow key={r.node.id} row={r} words={words} onOpen={onOpen} locale={locale} />
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/**
 * BO-42 block 1's drawing and its side (D3 v174): the graph, its tools, the proposals, and the
 * box of the node chosen. A node chosen shows its box; the zoom scales the drawing only. The
 * boxes are made on the server, one per node, so that this part only chooses.
 */
export function OwnershipView({
  label,
  title,
  nodes,
  edges,
  subject,
  add,
  zoomOut,
  zoomIn,
  legend,
  proposedLegend,
  proposals,
  boxes,
  narrow,
  initial,
  locale,
}: {
  label: string
  title: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  subject: string
  /** « Ajouter une personne ou une entité »: a link to its panel, none when nothing is decided. */
  add?: ReactNode
  zoomOut: string
  zoomIn: string
  legend: string
  /** « Proposé ou déclaré, à décider » once the team declared links (D3 v224). */
  proposedLegend?: string
  /** « Propositions », none when no proposal waits. */
  proposals?: ReactNode
  boxes: Record<string, ReactNode>
  /** The list under 600 px's words (D3 v218). */
  narrow: NarrowWords
  /** The node chosen from the address (« Personne » of a report, D3 v221), when it has a box. */
  initial?: string
  locale: Locale
}) {
  const [chosen, choose] = useState(
    initial && boxes[initial] ? initial : firstChosen(nodes, subject),
  )
  // « Ouvrir … » under 600 px: the node's box in a sheet, as the side column holds it at 1440.
  const [sheet, setSheet] = useState<string | null>(null)
  const [step, setStep] = useState<number>(ZOOMS.indexOf(1))
  const drawing = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const canvas = drawing.current?.querySelector<HTMLElement>('.iv-graph__canvas')
    if (canvas) canvas.style.zoom = String(ZOOMS[step])
  }, [step])
  // The sheet open, the side column leaves the box to it: one copy of its forms on the page.
  const box = chosen && !sheet ? boxes[chosen] : undefined
  return (
    <div className="iv-graphwrap" id="bo42-s1">
      <div ref={drawing} style={{ minWidth: 0 }}>
        <OwnershipGraph
          label={label}
          nodes={nodes}
          edges={edges}
          subject={subject}
          selected={chosen}
          onSelect={(id) => choose(boxes[id] ? id : chosen)}
          tools={
            <>
              <b>{title}</b>
              {add}
              <button
                type="button"
                className="iv-iconbtn"
                aria-label={zoomOut}
                title={zoomOut}
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                <Icon name="zoom-out" />
              </button>
              <button
                type="button"
                className="iv-iconbtn"
                aria-label={zoomIn}
                title={zoomIn}
                disabled={step === ZOOMS.length - 1}
                onClick={() => setStep((s) => Math.min(ZOOMS.length - 1, s + 1))}
              >
                <Icon name="zoom-in" />
              </button>
            </>
          }
          legend={legend}
          proposedLegend={proposedLegend}
          list={
            <NarrowList
              nodes={nodes}
              edges={edges}
              subject={subject}
              add={add}
              words={narrow}
              onOpen={(id) => {
                if (!boxes[id]) return
                choose(id)
                setSheet(id)
              }}
              locale={locale}
            />
          }
          locale={locale}
        />
      </div>
      <div className="iv-graphside">
        {proposals}
        {box}
      </div>
      {sheet && boxes[sheet] && (
        <BottomSheet
          open
          onClose={() => setSheet(null)}
          title={nodes.find((n) => n.id === sheet)?.name ?? ''}
          locale={locale}
        >
          {/* A gesture of the box opens its panel by the page's address: the sheet gives way. */}
          {/* biome-ignore lint/a11y/noStaticElementInteractions: the links inside take the keys */}
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: the links inside take the keys */}
          <div
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) setSheet(null)
            }}
          >
            {boxes[sheet]}
          </div>
        </BottomSheet>
      )}
    </div>
  )
}

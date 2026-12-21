'use client'

import type { Locale } from '@1vest/i18n'
import { type GraphEdge, type GraphNode, Icon, OwnershipGraph } from '@1vest/ui'
import { useEffect, useRef, useState } from 'react'

/** The zoom's steps, as BO-42's drawing: « Réduire » and « Agrandir » move one step. */
const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5] as const

/**
 * BO-33's « Détention et contrôle » (D3 v92 `BO-33-entite`): the validated graph, read only; its
 * title, the date it was validated and the zoom in its tools. Under 600 px, the kit's list.
 */
export function EntityGraph({
  label,
  nodes,
  edges,
  subject,
  title,
  read,
  legend,
  zoomIn,
  zoomOut,
  locale,
}: {
  label: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  subject: string
  title: string
  read: string
  legend: string
  zoomIn: string
  zoomOut: string
  locale: Locale
}) {
  const [step, setStep] = useState<number>(ZOOMS.indexOf(1))
  const drawing = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const canvas = drawing.current?.querySelector<HTMLElement>('.iv-graph__canvas')
    if (canvas) canvas.style.zoom = String(ZOOMS[step])
  }, [step])
  return (
    <section className="iv-graphwrap bo33-graph" aria-label={title} ref={drawing}>
      {/* Under 600 px the kit's list replaces the drawing and its tools: the title stays (v174). */}
      <h2 className="iv-box__title bo33-graph__title">{title}</h2>
      <OwnershipGraph
        label={label}
        nodes={nodes}
        edges={edges}
        subject={subject}
        legend={legend}
        locale={locale}
        // A node with no record of its own leads to its row in « Personnes et rôles ».
        onSelect={(id) => {
          const row = [`bo33-p-${id}`, `bo33-pp-${id}`]
            .map((key) => document.getElementById(key))
            .find((el) => el && el.offsetParent !== null)
          row?.scrollIntoView({ block: 'center' })
          row?.focus({ preventScroll: true })
        }}
        tools={
          <>
            <b>{title}</b>
            <span className="iv-muted">{read}</span>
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
      />
    </section>
  )
}

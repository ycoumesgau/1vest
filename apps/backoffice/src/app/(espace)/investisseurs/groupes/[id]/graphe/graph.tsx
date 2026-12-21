'use client'

import type { Locale } from '@1vest/i18n'
import { type GraphEdge, type GraphNode, Icon, OwnershipGraph } from '@1vest/ui'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Fragment, useEffect, useRef, useState } from 'react'

const ZOOMS = [0.6, 0.8, 1, 1.25, 1.5] as const

/**
 * BO-32 « Vue en graphe » (D3 v174 `BO-32-graphe`): the kit's reading of links, read only, each
 * node a link of the router; « Intermédiaires et conseils » shows or hides the outside advisers
 * (the address keeps it), « Réduire » and « Agrandir » scale the drawing.
 */
export function GroupGraph({
  label,
  nodes,
  edges,
  subject,
  texts,
  outside,
  locale,
}: {
  label: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  subject: string
  texts: {
    title: string
    readonly: string
    outside: string
    subject: string
    legend: string
    zoomIn: string
    zoomOut: string
  }
  outside: boolean
  locale: Locale
}) {
  const router = useRouter()
  const path = usePathname()
  const [step, setStep] = useState<number>(ZOOMS.indexOf(1))
  const drawing = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const canvas = drawing.current?.querySelector<HTMLElement>('.iv-graph__canvas')
    if (canvas) canvas.style.zoom = String(ZOOMS[step])
  }, [step])
  return (
    <div ref={drawing} style={{ minWidth: 0 }}>
      <OwnershipGraph
        label={label}
        nodes={nodes}
        edges={edges}
        subject={subject}
        links
        subjectLabel={texts.subject}
        legend={[
          // « Intermédiaires et conseils » (D3 v174 `BO-32-graphe`): dashed, as their nodes.
          <Fragment key="ext">
            <i className="is-ext" />
            {texts.outside}
          </Fragment>,
          texts.legend,
        ]}
        linkAs={Link}
        tools={
          <>
            <b>{texts.title}</b>
            <span className="iv-muted">{texts.readonly}</span>
            <label className="iv-check">
              <input
                type="checkbox"
                checked={outside}
                onChange={(event) =>
                  router.replace(event.target.checked ? path : `${path}?externes=non`, {
                    scroll: false,
                  })
                }
              />
              <span>{texts.outside}</span>
            </label>
            <button
              type="button"
              className="iv-iconbtn"
              aria-label={texts.zoomOut}
              title={texts.zoomOut}
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <Icon name="zoom-out" />
            </button>
            <button
              type="button"
              className="iv-iconbtn"
              aria-label={texts.zoomIn}
              title={texts.zoomIn}
              disabled={step === ZOOMS.length - 1}
              onClick={() => setStep((s) => Math.min(ZOOMS.length - 1, s + 1))}
            >
              <Icon name="zoom-in" />
            </button>
          </>
        }
        locale={locale}
      />
    </div>
  )
}

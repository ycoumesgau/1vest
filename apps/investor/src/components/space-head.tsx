'use client'

import { PageHead } from '@1vest/portal/client'
import { Badge } from '@1vest/ui'
import type { ReactNode } from 'react'
import type { SpaceView } from '@/lib/dossier-frame'

/**
 * The head of an entity's file in the space's shell, outside any order (D1 (suite) v61
 * `DossierEntiteHorsSouscription`, #1214): the back link and the title in the space's header,
 * then a line with INV-71's badge, what the page is and its save. On the phone the bar keeps its
 * name, and INV-61's whole title heads the content with its badge and save
 * (`MDossierEntiteHorsSouscription`).
 */
export function SpaceHead({ head, save }: { head: SpaceView['head']; save?: ReactNode }) {
  const badge = head.badge && <Badge tone={head.badge.tone}>{head.badge.label}</Badge>
  const meta = (
    <div className="iv-hstack inv-spacehead">
      {badge}
      {head.line && <span className="iv-t-footnote iv-muted">{head.line}</span>}
      {save}
    </div>
  )
  const lead = head.lead ? (
    <div className="inv-spacehead__lead">
      <p className="iv-t-title-3">{head.title}</p>
      {(badge || save) && (
        <div className="iv-hstack inv-spacehead">
          {badge}
          {save}
        </div>
      )}
    </div>
  ) : undefined
  return <PageHead title={head.title} phone={head.phone} back={head.back} meta={meta} lead={lead} />
}

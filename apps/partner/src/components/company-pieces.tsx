'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { Badge, fill } from '@1vest/ui'
import { CompanyPieceDrop } from './company-piece'

/** The statuses on which a piece is still to give (`registerUpload`'s open items). */
const OPEN = ['requested', 'expired', 'rejected']

const STATUS: Record<string, { key: MessageKey; tone: 'success' | 'info' | 'neutral' }> = {
  received: { key: 'partner.company.piece.status.received', tone: 'info' },
  in_review: { key: 'partner.company.piece.status.in_review', tone: 'info' },
  accepted: { key: 'partner.company.piece.status.accepted', tone: 'success' },
  waived: { key: 'partner.company.piece.status.waived', tone: 'neutral' },
  waiver_requested: { key: 'partner.company.piece.status.waiver_requested', tone: 'neutral' },
}

/**
 * The pieces of one section of the company's file (D2 v198 `PAR-22-societe-etats` 1, « Pièces de
 * la société »): each still to give has its zone, each given says where it stands.
 */
export function CompanyPieces({
  clientId,
  companyId,
  fileId,
  step,
  items,
  editable,
  locale,
}: {
  clientId: string
  companyId: string
  fileId: string
  step: 'ownership' | 'people'
  items: { id: string; kind: string; status: string }[]
  editable: boolean
  locale: Locale
}) {
  const label = (kind: string) => t(`inv.ef.kind.${kind}` as MessageKey, locale)
  return (
    <ul className="iv-flat iv-vstack par-company__pieces">
      {items.map((item) => {
        const status = STATUS[item.status]
        return (
          <li key={item.id} className="iv-vstack par-company__piece">
            {OPEN.includes(item.status) && editable ? (
              <CompanyPieceDrop
                clientId={clientId}
                companyId={companyId}
                fileId={fileId}
                itemId={item.id}
                step={step}
                title={fill(t('partner.company.piece.drop', locale), { name: label(item.kind) })}
                hint={t('partner.company.piece.hint', locale)}
                reading={t('partner.company.piece.reading', locale)}
                locale={locale}
              />
            ) : (
              <div className="iv-box par-company__pieceline">
                <span className="iv-t-body">{label(item.kind)}</span>
                {status && <Badge tone={status.tone}>{t(status.key, locale)}</Badge>}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

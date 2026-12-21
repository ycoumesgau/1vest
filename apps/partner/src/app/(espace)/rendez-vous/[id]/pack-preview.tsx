'use client'

import { type Locale, type MessageKey, t } from '@1vest/i18n'
import {
  AiTag,
  BarChart,
  Button,
  DataTable,
  fill,
  PagePreview,
  StatusBanner,
  SummaryCard,
  TextArea,
} from '@1vest/ui'
import { type CSSProperties, useId } from 'react'
import { day as dayOf } from '../../../../lib/format'
import type { Figure, Pack, PackSection } from '../../../../lib/meeting-pack-shape'
import { TEXT_MAX } from '../../../../lib/meeting-pack-shape'

/**
 * PAR-71's preview (D2 v153, v164 items 2 and 8, v163 state 3): page 1 the cover (« PAR-71 ·
 * Couverture du PDF », its words as `core` prints them), page 2 the head,
 * « Mot du conseiller » and the first section kept, then one section a page. Each section draws
 * the figures `core` prints in the PDF, from the same blocks, then its text, marked as the
 * assistant's or the adviser's, with « Modifier le texte »; the field opens in place of the text.
 */

const say = (key: MessageKey, locale: Locale, values: Record<string, string | number> = {}) =>
  fill(t(key, locale), Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)])))

export type Editing = { key: string; text: string } | null

/** A section's title, as « Contenu » and the page name it (`core`'s `sectionTitle`). */
export function titleOf(s: PackSection, pack: Pack, locale: Locale) {
  if (s.kind !== 'fund_presented') return t(`partner.pack.section.${s.kind}`, locale)
  const f = pack.funds.find((x) => x.shareClassId === s.shareClassId)
  return say('partner.pack.section.fund_presented', locale, {
    fund: f?.shortName ?? f?.fund ?? '',
  })
}

/** The pages the preview turns: the cover, then the kept sections, the first with the head. */
export const pagesOf = (pack: Pack) => 1 + Math.max(1, pack.sections.filter((s) => s.kept).length)

/** The subheading right before a block, if any: a fund's name over its bars. */
function titleBefore(figures: Figure[], i: number): string | null {
  const before = figures[i - 1]
  return before?.kind === 'subheading' ? before.text : null
}

function Figures({
  figures,
  caption,
  locale,
}: {
  figures: Figure[]
  caption: string
  locale: Locale
}) {
  const id = useId()
  return (
    <>
      {figures.map((f, i) => {
        const key = `${id}-${i}`
        switch (f.kind) {
          case 'figures':
            return f.items.map((item, j) => (
              <SummaryCard
                // biome-ignore lint/suspicious/noArrayIndexKey: the figures have no identity of their own
                key={`${key}-${j}`}
                id={`${key}-${j}`}
                label={item.label}
                value={item.value}
                meta={item.note ? <span>{item.note}</span> : undefined}
                locale={locale}
              />
            ))
          case 'table':
            return (
              <DataTable
                key={key}
                id={key}
                caption={caption}
                hideCaption
                stack
                density="compact"
                columns={f.columns.map((c, n) => ({
                  key: String(n),
                  header: c.label,
                  numeric: c.align === 'right',
                  cell: (row: (typeof f.rows)[number]) => {
                    const cell = row[n]
                    if (!cell) return null
                    return cell.bold ? <b>{cell.text}</b> : cell.text
                  },
                }))}
                rows={f.rows}
                rowKey={(row) => `${f.rows.indexOf(row)}`}
                locale={locale}
              />
            )
          case 'subheading':
            // A fund's name over its bars titles the chart (D2 v164 item 8).
            if (figures[i + 1]?.kind === 'bars') return null
            return (
              <p key={key}>
                <b>{f.text}</b>
              </p>
            )
          case 'bars':
            return (
              <BarChart
                key={key}
                id={key}
                title={titleBefore(figures, i) ?? caption}
                single
                bars={f.items.map((b) => ({ label: b.label, value: b.value, display: b.text }))}
                labelHeader={t('partner.pack.fig.col.fund', locale)}
                valueHeader={caption}
                locale={locale}
              />
            )
          case 'note':
            return (
              <p key={key} className="iv-pagepreview__ai">
                {f.text}
              </p>
            )
          case 'bullets':
            return (
              <ul key={key} className="par-pack__bullets">
                {f.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )
          case 'text':
            return (
              <p key={key}>{f.runs.map((r) => (r.bold ? <b key={r.text}>{r.text}</b> : r.text))}</p>
            )
        }
        return null
      })}
    </>
  )
}

function AiLine({ locale }: { locale: Locale }) {
  return (
    <p className="iv-pagepreview__ai">
      <AiTag locale={locale} /> {t('partner.pack.ai', locale)}
    </p>
  )
}

function Section({
  section,
  pack,
  editing,
  onEdit,
  onEditing,
  onSave,
  onClear,
  busy,
  locale,
}: {
  section: PackSection
  pack: Pack
  editing: Editing
  onEdit: (key: string | null) => void
  onEditing: (text: string) => void
  onSave: () => void
  onClear: () => void
  busy: boolean
  locale: Locale
}) {
  // The document's words are in the pack's language, as the PDF prints them; the controls, the
  // adviser's (D2 v164, item 8).
  const doc = pack.language
  const title = titleOf(section, pack, doc)
  const open = editing?.key === section.key
  // The assistant writes no text for a fund presented: its lines are the fund's (D2 v163).
  const editable = section.kind !== 'fund_presented'
  const stale = section.text && section.textByHand && section.factsChanged
  return (
    <>
      <div className="par-pack__title">
        <h5>{title}</h5>
        {editable && !open && (
          <Button
            variant="tertiary"
            size="sm"
            icon="edit"
            disabled={busy || editing !== null}
            onClick={() => onEdit(section.key)}
          >
            {t('partner.par71.edit', locale)}
          </Button>
        )}
      </div>
      <Figures figures={section.figures} caption={title} locale={doc} />
      {open ? (
        <div className="iv-vstack par-pack__edit">
          <TextArea
            label={say('partner.par71.edit.label', locale, { section: title })}
            value={editing.text}
            onChange={onEditing}
            help={t('partner.par71.edit.help', locale)}
            maxLength={TEXT_MAX}
            rows={5}
            locale={locale}
          />
          <div className="iv-hstack par-pack__actions">
            <Button size="sm" disabled={busy} onClick={onSave}>
              {t('partner.par71.edit.save', locale)}
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => onEdit(null)}>
              {t('partner.par71.edit.cancel', locale)}
            </Button>
            <span className="par-pack__clear">
              <Button variant="tertiary" size="sm" disabled={busy} onClick={onClear}>
                {t('partner.par71.edit.clear', locale)}
              </Button>
            </span>
          </div>
        </div>
      ) : section.text ? (
        <>
          <p className={stale ? 'par-pack__stale' : undefined}>{section.text}</p>
          {section.textByHand ? (
            <p className="iv-pagepreview__ai">{t('partner.pack.by_hand', doc)}</p>
          ) : (
            <AiLine locale={doc} />
          )}
          {stale && section.textFactsOn && (
            <StatusBanner
              tone="warning"
              wide
              title={say('partner.par71.stale', locale, {
                date: dayOf(section.textFactsOn, locale),
              })}
              locale={locale}
            >
              {` ${t('partner.par71.stale.text', locale)}`}
            </StatusBanner>
          )}
        </>
      ) : (
        editable && (
          <p className="iv-pagepreview__ai par-pack__cleared">
            {t('partner.par71.cleared', locale)}
          </p>
        )
      )}
      {(section.kind === 'portfolio' || section.kind === 'fund_life') && (
        <p className="iv-pagepreview__ai">{t('partner.pack.r2', doc)}</p>
      )}
      {section.kind === 'look_through' && (
        <p className="iv-pagepreview__ai">{t('partner.pack.r6', doc)}</p>
      )}
    </>
  )
}

export function PackPreview({
  pack,
  page,
  editing,
  onEdit,
  onEditing,
  onSave,
  onClear,
  busy,
  locale,
}: {
  pack: Pack
  page: number
  editing: Editing
  onEdit: (key: string | null) => void
  onEditing: (text: string) => void
  onSave: () => void
  onClear: () => void
  busy: boolean
  locale: Locale
}) {
  const kept = pack.sections.filter((s) => s.kept)
  const label = say('partner.par71.preview.page', locale, { n: page })
  const { cover, head } = pack
  // The firm has no logo in the demo: its name stands in its place, as on the PDF.
  const brand = cover.firm ? { name: cover.firm } : undefined
  const doc = pack.language
  if (page <= 1) {
    return (
      <PagePreview
        label={label}
        firm={brand}
        foot={[cover.risk, ...cover.footer].map((line) => (
          <span key={line} className="par-pack__footline">
            {line}
          </span>
        ))}
        // The PDF's own lines, which the A4 ratio would cut at a phone's width: as tall as they need.
        editable
        locale={doc}
      >
        <div className="par-pack__cover">
          <span className="par-pack__bar" aria-hidden="true" />
          <p className="iv-pagepreview__ai">{cover.kicker}</p>
          <p className="iv-pagepreview__title">{cover.title}</p>
          <p>{cover.forLine}</p>
        </div>
        <div className="par-pack__bottom">
          <section
            className="par-pack__contact"
            aria-label={cover.adviserLabel}
            // The firm's colour tints one element, the rule above the adviser (D2 v165 item 12).
            style={
              cover.firmColor ? ({ '--par-firm': cover.firmColor } as CSSProperties) : undefined
            }
          >
            <div>
              <p className="iv-pagepreview__ai">{cover.adviserLabel}</p>
              {cover.adviser.map((line, n) => (
                <p key={line}>{n === 0 ? <b>{line}</b> : line}</p>
              ))}
            </div>
            {cover.status.length > 0 && (
              <div>
                <p className="iv-pagepreview__ai">{cover.statusLabel}</p>
                {cover.status.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            )}
          </section>
        </div>
      </PagePreview>
    )
  }
  const section = kept[page - 2]
  return (
    <PagePreview
      label={label}
      firm={brand}
      foot={t('partner.pack.foot', doc)}
      editable
      locale={doc}
    >
      {page === 2 && (
        <>
          <p className="iv-pagepreview__title">{head.title}</p>
          <p>{head.by}</p>
          {pack.note && (
            <>
              <p className="par-pack__note">{pack.note}</p>
              {!pack.noteByHand && <AiLine locale={doc} />}
            </>
          )}
        </>
      )}
      {section && (
        <Section
          section={section}
          pack={pack}
          editing={editing}
          onEdit={onEdit}
          onEditing={onEditing}
          onSave={onSave}
          onClear={onClear}
          busy={busy}
          locale={locale}
        />
      )}
    </PagePreview>
  )
}

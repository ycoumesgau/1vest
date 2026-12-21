import { ButtonLink, Icon } from '@1vest/ui'
import Link from 'next/link'
import type { HistoryLine } from '../../../../../lib/delays'
import {
  type DATED,
  entryChange,
  isDated,
  labelKey,
  reasonKey,
  SHAREABLE_MAX,
  type Shareable,
  TEXTED,
  type Texted,
  type Texts,
  VALIDITY_ROWS,
  type Validity,
  type ValidityRow,
} from '../../../../../lib/refusal-params'
import type { Words } from '../../../../../lib/say'
import { UrlDialog, UrlPanel } from '../../../_parts/overlay'
import { Changed, HERE, Traced } from './parts'
import { removeShareable } from './refusal-actions'
import { ReasonTextForm, ShareableForm, type TextWords, ValidityForm } from './refusal-forms'

const at = (name: string, value: string) => `${HERE}?${name}=${encodeURIComponent(value)}`
const textIn = (t: Texts, locale: string) => (locale === 'en' ? t.en : t.fr)

/** The row's « Modifier », named by the row for whoever hears it. */
function Modify({ href, row, w }: { href: string; row: string; w: Words }) {
  return (
    <ButtonLink
      as={Link}
      href={href}
      variant="tertiary"
      size="sm"
      aria-label={`${w.say('bo.params.co.modify')}, ${row}`}
    >
      {w.say('bo.params.co.modify')}
    </ButtonLink>
  )
}

/**
 * « Motifs de refus d'une pièce » (D3 v172 `BO-94-parametres`, v189 its edits): each reason and
 * the text its client reads, in the page's language; « Autre » has none and no « Modifier ».
 */
export function ReasonsTable({
  texts,
  history,
  w,
}: {
  texts: Record<Texted, Texts>
  history: readonly HistoryLine[]
  w: Words
}) {
  const { say, locale } = w
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo94c-m">
      <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo94c-stack1">
        <caption id="bo94c-m">
          {say('bo.params.re.reasons')}
          <small>{say('bo.params.re.reasons.sub')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col" style={{ width: '30%' }}>
              {say('bo.params.re.reason')}
            </th>
            <th scope="col">{say('bo.params.re.text')}</th>
            <th scope="col" style={{ width: 96 }}>
              <span className="iv-sr">{say('bo.params.co.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {TEXTED.map((r) => {
            const change = entryChange(history, (v) => {
              const t = (v as Record<string, Texts> | null)?.[r]
              return t ? textIn(t, locale) : undefined
            })
            return (
              <tr key={r}>
                <td data-label={say('bo.params.re.reason')}>{say(reasonKey(r))}</td>
                <td data-label={say('bo.params.re.text')}>
                  {textIn(texts[r], locale)}
                  {change && <Changed change={change} was={change.was} w={w} />}
                </td>
                <td>
                  <Modify href={at('motif', r)} row={say(reasonKey(r))} w={w} />
                </td>
              </tr>
            )
          })}
          <tr>
            <td data-label={say('bo.params.re.reason')}>{say(reasonKey('other'))}</td>
            <td data-label={say('bo.params.re.text')}>
              <span className="iv-muted">{say('bo.params.re.other')}</span>
            </td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** What a row's « Valable » says: its months after the date, or its own rule. */
function validText(row: ValidityRow | 'bank_details', months: number | null, w: Words) {
  if (months !== null) {
    return w.say(months === 1 ? 'bo.params.re.valid.month' : 'bo.params.re.valid.months', {
      n: months,
    })
  }
  return w.say(`bo.params.re.valid.${row}`)
}

const monthsOf = (row: ValidityRow, v: Validity) =>
  isDated(row) ? v.months[row as (typeof DATED)[number]] : null

/**
 * « Validité des pièces » (D3 v172, v189 `BO-94-validite`): each kind of piece, how long it stays
 * valid, and the reason the reading proposes past it; the bank details, controlled apart, have
 * nothing to change and no button.
 */
export function ValidityTable({
  validity,
  history,
  w,
}: {
  validity: Validity
  /** The histories of `file.proof_max_months` and `file.piece_validity`. */
  history: { proof: readonly HistoryLine[]; validity: readonly HistoryLine[] }
  w: Words
}) {
  const { say } = w
  const monthsChange = (row: ValidityRow) => {
    if (row === 'bills') {
      return entryChange(history.proof, (v) => (typeof v === 'number' ? v : undefined))
    }
    const field = row === 'home_insurance' ? 'homeInsuranceMonths' : 'registerExtractMonths'
    return isDated(row)
      ? entryChange(history.validity, (v) => {
          const n = (v as Record<string, unknown> | null)?.[field]
          return typeof n === 'number' ? n : undefined
        })
      : null
  }
  const reasonChange = (row: ValidityRow) =>
    entryChange(history.validity, (v) => {
      const r = (v as { reasons?: Record<string, unknown> } | null)?.reasons?.[row]
      return typeof r === 'string' ? r : undefined
    })
  return (
    // biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div
    // biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus
    <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo94c-v">
      <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo94c-stack1">
        <caption id="bo94c-v">
          {say('bo.params.re.validity')}
          <small>{say('bo.params.re.validity.sub')}</small>
        </caption>
        <thead>
          <tr>
            <th scope="col">{say('bo.params.re.piece')}</th>
            <th scope="col" style={{ width: '30%' }}>
              {say('bo.params.re.valid')}
            </th>
            <th scope="col" style={{ width: 150 }}>
              {say('bo.params.re.proposed')}
            </th>
            <th scope="col" style={{ width: 96 }}>
              <span className="iv-sr">{say('bo.params.co.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {VALIDITY_ROWS.map((row) => {
            const months = monthsChange(row)
            const reason = reasonChange(row)
            // The latest of the two changes the row shows, as its value was before it.
            const change =
              months && (!reason || months.at >= reason.at)
                ? { ...months, was: validText(row, months.was, w) }
                : reason
                  ? { ...reason, was: say(reasonKey(reason.was)) }
                  : null
            return (
              <tr key={row}>
                <td data-label={say('bo.params.re.piece')}>{say(`bo.params.re.row.${row}`)}</td>
                <td data-label={say('bo.params.re.valid')}>
                  {validText(row, monthsOf(row, validity), w)}
                  {row === 'tax_notice' && (
                    <span className="bo-sub">{say('bo.params.re.valid.tax_notice.sub')}</span>
                  )}
                  {change && <Changed change={change} was={change.was} w={w} />}
                </td>
                <td data-label={say('bo.params.re.proposed')}>
                  {say(reasonKey(validity.reasons[row]))}
                </td>
                <td>
                  <Modify href={at('validite', row)} row={say(`bo.params.re.row.${row}`)} w={w} />
                </td>
              </tr>
            )
          })}
          <tr>
            <td data-label={say('bo.params.re.piece')}>{say('bo.params.re.row.bank_details')}</td>
            <td data-label={say('bo.params.re.valid')}>{validText('bank_details', null, w)}</td>
            <td data-label={say('bo.params.re.proposed')}>
              <span className="iv-muted">{say('bo.params.re.none')}</span>
            </td>
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/**
 * « Motifs partageables d'un refus » (D3 v172; v190 state 4): each reason, its label, its text in
 * French then in English, « Modifier » and « Retirer »; none, the canvas's empty state. « Ajouter
 * un motif » under it.
 */
export function ShareableBox({
  list,
  history,
  w,
}: {
  list: readonly Shareable[]
  history: readonly HistoryLine[]
  w: Words
}) {
  const { say, locale } = w
  // At `core`'s 30, no more is added: one is removed first.
  const add = (
    <div className="iv-box__foot">
      {list.length >= SHAREABLE_MAX ? (
        <p className="iv-note">
          {say('bo.params.re.shareable.full', { max: String(SHAREABLE_MAX) })}
        </p>
      ) : (
        <ButtonLink
          as={Link}
          href={at('partageable', 'nouveau')}
          variant="secondary"
          size="sm"
          icon="add"
        >
          {say('bo.params.re.shareable.add')}
        </ButtonLink>
      )}
    </div>
  )
  if (list.length === 0) {
    return (
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{say('bo.params.re.shareable')}</h2>
        </div>
        <div className="iv-empty">
          <span className="iv-empty__icon">
            <Icon name="document" />
          </span>
          <p className="iv-t-headline">{say('bo.params.re.shareable.empty')}</p>
          <p>{say('bo.params.re.shareable.empty.text')}</p>
        </div>
        {add}
      </div>
    )
  }
  return (
    <div className="iv-box">
      {/* biome-ignore lint/a11y/useSemanticElements: the design system's scrolling region is a div */}
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the scrolling region takes the focus */}
      <div className="iv-datatable-wrap" tabIndex={0} role="region" aria-labelledby="bo94c-p">
        <table className="iv-datatable iv-datatable--compact iv-datatable--stack bo94c-stack1">
          <caption id="bo94c-p">
            {say('bo.params.re.shareable')}
            <small>{say('bo.params.re.shareable.sub')}</small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: '26%' }}>
                {say('bo.params.re.reason')}
              </th>
              <th scope="col">{say('bo.params.re.text')}</th>
              <th scope="col" style={{ width: 150 }}>
                <span className="iv-sr">{say('bo.params.co.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map((r) => {
              const change = entryChange(history, (v) => {
                const was = Array.isArray(v)
                  ? (v as Shareable[]).find((o) => labelKey(o.label) === labelKey(r.label))
                  : undefined
                return was ? textIn(was, locale) : undefined
              })
              return (
                <tr key={r.label}>
                  <td data-label={say('bo.params.re.reason')}>{r.label}</td>
                  <td data-label={say('bo.params.re.text')}>
                    {r.fr}
                    <span className="bo-sub" lang="en">
                      {r.en}
                    </span>
                    {change && <Changed change={change} was={change.was} w={w} />}
                  </td>
                  <td>
                    <span className="bo-row bo-row--nowrap">
                      <Modify href={at('partageable', r.label)} row={r.label} w={w} />
                      <ButtonLink
                        as={Link}
                        href={at('retirer', r.label)}
                        variant="tertiary"
                        size="sm"
                        aria-label={`${say('bo.params.re.remove')}, ${r.label}`}
                      >
                        {say('bo.params.re.remove')}
                      </ButtonLink>
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {add}
    </div>
  )
}

const textWords = (w: Words, kind: 'reason' | 'shared'): TextWords => ({
  fr: w.say('bo.params.re.fr'),
  frHelp: w.say(kind === 'reason' ? 'bo.params.re.fr.help' : 'bo.params.re.shared.help'),
  en: w.say('bo.params.re.en'),
  enHelp: w.say(kind === 'reason' ? 'bo.params.re.en.help' : 'bo.params.re.shared.help'),
  errors: Object.fromEntries(
    ['reason.fr', 'reason.en', 'shared.fr', 'shared.en', 'label', 'long', 'taken'].map((k) => [
      `bo.params.re.error.${k}`,
      w.say(`bo.params.re.error.${k}`),
    ]),
  ),
})

/** « Modifier un motif de refus » (D3 v189 `BO-94-motif`). */
export function ReasonPanel({ reason, held, w }: { reason: Texted; held: Texts; w: Words }) {
  const { say, locale } = w
  return (
    <UrlPanel
      close={HERE}
      quietCancel
      title={say('bo.params.re.reason.title')}
      sub={say('bo.params.re.reasons')}
      form="bo94c-motif"
      submit={say('bo.params.save')}
      locale={locale}
    >
      <ReasonTextForm
        id="bo94c-motif"
        reason={reason}
        held={held}
        head={
          <section className="iv-sidepanel__sec">
            <dl className="iv-kv">
              <dt>{say('bo.params.re.reason')}</dt>
              <dd>
                {say(reasonKey(reason))}
                <span className="bo-sub">{say('bo.params.re.reason.fixed')}</span>
              </dd>
            </dl>
          </section>
        }
        note={
          <section className="iv-sidepanel__sec">
            <Traced lead={say('bo.params.re.reason.note')} w={w} />
          </section>
        }
        words={textWords(w, 'reason')}
        locale={locale}
      />
    </UrlPanel>
  )
}

/**
 * « Modifier la validité d'une pièce » (D3 v189 `BO-94-validite`, v190 state 3): the piece and its
 * rule, then what may change on it.
 */
export function ValidityPanel({
  row,
  validity,
  w,
}: {
  row: ValidityRow
  validity: Validity
  w: Words
}) {
  const { say, locale } = w
  const dated = isDated(row)
  const fixed = dated ? null : say('bo.params.re.rule.fixed')
  const more = row === 'tax_notice' ? say('bo.params.re.rule.tax_notice.more') : ''
  return (
    <UrlPanel
      close={HERE}
      quietCancel
      title={say('bo.params.re.validity.title')}
      sub={say('bo.params.re.validity')}
      form="bo94c-validite"
      submit={say('bo.params.save')}
      locale={locale}
    >
      <ValidityForm
        id="bo94c-validite"
        row={row}
        months={monthsOf(row, validity)}
        reason={validity.reasons[row]}
        extension={
          row === 'identity'
            ? {
                held: validity.idExtension,
                label: say('bo.params.re.extension'),
                description: say('bo.params.re.extension.help'),
              }
            : null
        }
        reasons={TEXTED.map((r) => ({ value: r, label: say(reasonKey(r)) }))}
        head={
          <section className="iv-sidepanel__sec">
            <dl className="iv-kv">
              <dt>{say('bo.params.re.piece')}</dt>
              <dd>{say(`bo.params.re.row.${row}`)}</dd>
              <dt>{say('bo.params.re.rule')}</dt>
              <dd>
                {dated
                  ? say('bo.params.re.rule.dated')
                  : row === 'tax_notice'
                    ? say('bo.params.re.rule.tax_notice')
                    : validText(row, null, w)}
                {fixed && <span className="bo-sub">{[fixed, more].filter(Boolean).join(' ')}</span>}
              </dd>
            </dl>
          </section>
        }
        note={
          <section className="iv-sidepanel__sec">
            <Traced
              lead={say(dated ? 'bo.params.re.validity.note' : 'bo.params.re.validity.note.fixed')}
              w={w}
            />
          </section>
        }
        words={{
          months: say('bo.params.re.valid'),
          monthsHelp: say('bo.params.re.months.help'),
          unit: { one: say('bo.params.re.unit.month'), many: say('bo.params.re.unit.months') },
          reason: dated ? (
            <>
              {say('bo.params.re.proposed')}{' '}
              <span className="iv-nowrap">{say('bo.params.re.proposed.past')}</span>
            </>
          ) : (
            say('bo.params.re.proposed')
          ),
          reasonHelp: dated ? say('bo.params.re.proposed.help') : undefined,
          error: say('bo.params.re.error.months'),
        }}
        locale={locale}
      />
    </UrlPanel>
  )
}

/**
 * « Ajouter un motif partageable », « Modifier un motif partageable » (D3 v189
 * `BO-94-partageable`, v190 state 4): never a reason tied to a suspicion, then the label and the
 * two texts.
 */
export function ShareablePanel({
  list,
  was,
  w,
}: {
  list: readonly Shareable[]
  /** The reason changed, or null for one added. */
  was: Shareable | null
  w: Words
}) {
  const { say, locale } = w
  return (
    <UrlPanel
      close={HERE}
      quietCancel
      title={say(was ? 'bo.params.re.shareable.edit' : 'bo.params.re.shareable.new')}
      sub={say('bo.params.re.shareable')}
      form="bo94c-partageable"
      submit={say(was ? 'bo.params.save' : 'bo.params.re.shareable.submit')}
      locale={locale}
    >
      <ShareableForm
        id="bo94c-partageable"
        was={was?.label ?? null}
        held={was ?? { label: '', fr: '', en: '' }}
        others={list.filter((r) => r !== was).map((r) => r.label)}
        head={
          <section className="iv-sidepanel__sec">
            <div className="iv-banner" role="status">
              <Icon name="info" />
              <div className="iv-banner__body">
                <b>{say('bo.params.re.shareable.warn.title')}</b>
                {say('bo.params.re.shareable.warn')}
              </div>
            </div>
          </section>
        }
        note={
          <section className="iv-sidepanel__sec">
            <Traced lead={say('bo.params.re.shareable.note')} w={w} />
          </section>
        }
        words={textWords(w, 'shared')}
        label={{ text: say('bo.params.re.label'), help: say('bo.params.re.label.help') }}
        locale={locale}
      />
    </UrlPanel>
  )
}

/** « Retirer « … » ? » (D3 v190 state 4): the reason leaves the list once confirmed. */
export function RemoveDialog({ reason, w }: { reason: Shareable; w: Words }) {
  const { say, locale } = w
  return (
    <UrlDialog
      close={HERE}
      title={say('bo.params.re.remove.title', { label: reason.label })}
      form="bo94c-retirer"
      submit={say('bo.params.re.remove')}
      cancel={say('bo.cancel')}
      alert
      locale={locale}
    >
      <form id="bo94c-retirer" action={removeShareable}>
        <input type="hidden" name="label" value={reason.label} />
        <p>{say('bo.params.re.remove.text')}</p>
      </form>
    </UrlDialog>
  )
}

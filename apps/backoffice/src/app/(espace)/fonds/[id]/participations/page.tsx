import { COUNTRIES } from '@1vest/places'
import {
  AiTag,
  EmptyState,
  FieldGrid,
  Icon,
  Select,
  StatusBanner,
  TextArea,
  TextField,
} from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { short } from '../../../../../lib/formats'
import {
  type FundHoldings,
  fundHoldings,
  type HoldingLine,
  isoDay,
  pagesOf,
  percentOf,
} from '../../../../../lib/holdings'
import { type Words, words } from '../../../../../lib/say'
import { EnterDone } from '../../../_parts/enter'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { UrlDialog, type UrlRowNav, UrlRowPanel } from '../../../_parts/overlay'
import { Region } from '../../../_parts/region'
import { addHoldingAction, correctHoldingAction, deleteHoldingAction } from './actions'
import { BasisField } from './basis'
import { reportName } from './names'
import { RefreshWhileReading } from './refresh'
import { RetryTranslation } from './retry'
import { SaveWhenChanged } from './save'
import './participations.css'

export const dynamic = 'force-dynamic'

/**
 * BO-63 « Participations du fonds » (#437, step 2; D3 v145 `BO-63-participations`, v151
 * `BO-63-ajouter`): the lines of the fund's latest report, each corrected in a panel over the
 * table (`?ligne=`), and a line added by hand (`?ajouter=1`). The middle office's and the
 * administrator's (`fund.manage`); `core` answers 404 to anyone else. The fund page (BO-61) is
 * lot 3's and not built yet: the way back leads to « Fonds et VL » until it is (#493).
 * A line added by hand is deleted from its panel, after a confirmation (`&supprimer=1`), and a
 * date whose lines were all added by hand shows its basis there, to change (D3 v154).
 * « Importer un fichier » leads to the import of a report (`/import`, D3 v151); a fund with no
 * line shows the empty state of D3 v155 (2), and the English of an activity its machine
 * translation's state (D3 v151, 5).
 */
export default async function Page63({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say, locale } = w
  const read = await fundHoldings(id)
  if (!read) notFound()
  const list = `/fonds/${id}/participations`
  const lines = read.items
  const openId = one(query.ligne)
  const index = lines.findIndex((l) => l.id === openId)
  const open = index >= 0 ? lines[index] : undefined
  const adding = one(query.ajouter) === '1' && !open
  const deleting = Boolean(open?.added) && one(query.supprimer) === '1'
  // Every line of the date added by hand: its basis is shown, and can be changed (D3 v154).
  const handMade = lines.length > 0 && lines.every((l) => l.added !== null)
  const report = read.documents.find((d) => d.id === lines[0]?.sourceDocumentId)
  const weighted = lines.filter((l) => l.weightBp !== null)
  const sum = weighted.reduce((n, l) => n + (l.weightBp ?? 0), 0)
  const all = weighted.length === lines.length
  // A date's only line has no neighbour to walk to: no arrows, no keys (D3 v154, 1).
  const nav: UrlRowNav =
    open && lines.length > 1
      ? {
          position: say('bo.holdings.panel.position', {
            n: String(index + 1),
            total: String(lines.length),
          }),
          previous: {
            label: say('bo.holdings.panel.previous'),
            href: index > 0 ? `${list}?ligne=${lines[index - 1]?.id}` : null,
          },
          next: {
            label: say('bo.holdings.panel.next'),
            href: index < lines.length - 1 ? `${list}?ligne=${lines[index + 1]?.id}` : null,
          },
          keysLabel: say('bo.holdings.panel.keys'),
        }
      : {}
  const dash = <span className="iv-muted">{say('bo.holdings.unpublished')}</span>
  return (
    <Page title={say('bo.holdings.title')}>
      <Done query={query} read={read} list={list} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/fonds">
          <Icon name="chevron-left" />
          {read.fund.name}
        </Link>
        <div className="bo-actions">
          <Link className="iv-button iv-button--secondary" href={`${list}/import`}>
            <Icon name="upload" size="sm" />
            {say('bo.holdings.import')}
          </Link>
          <Link
            className="iv-button iv-button--secondary"
            href={`${list}?ajouter=1`}
            scroll={false}
            aria-expanded={adding}
            aria-controls={adding ? 'bo63-ajout-panel' : undefined}
          >
            <Icon name="add" size="sm" />
            {say('bo.holdings.add')}
          </Link>
        </div>
      </div>
      {lines.length === 0 ? (
        <EmptyState
          box
          icon="document"
          title={say('bo.holdings.empty.title')}
          action={
            <div className="bo-row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
              <Link
                className="iv-button iv-button--secondary iv-button--sm"
                href={`${list}/import`}
              >
                {say('bo.holdings.import')}
              </Link>
              <Link
                className="iv-button iv-button--secondary iv-button--sm"
                href={`${list}?ajouter=1`}
                scroll={false}
              >
                {say('bo.holdings.add')}
              </Link>
            </div>
          }
        >
          {say('bo.holdings.empty.text')}
        </EmptyState>
      ) : (
        <Region cls="iv-datatable-wrap" by="bo63-liste">
          <table className="iv-datatable iv-datatable--dense">
            <caption id="bo63-liste">
              {say(elides(read.fund.name) ? 'bo.holdings.caption.elided' : 'bo.holdings.caption', {
                fund: read.fund.name,
              })}
              <small>
                {lines.length === 0 || !read.asOf
                  ? say('bo.holdings.caption.empty')
                  : say('bo.holdings.caption.note', {
                      date: w.date(read.asOf),
                      source: report
                        ? say('bo.holdings.caption.source', {
                            kind: (
                              say(`inv.doc.cat.${report.category}`) ||
                              say('bo.holdings.panel.source')
                            ).toLocaleLowerCase(locale),
                            // The report's own date: a date added by hand reads an older one.
                            date: w.date(report.periodEnd ?? read.asOf),
                          })
                        : say('bo.holdings.panel.source'),
                    })}
              </small>
            </caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: 150 }}>
                  {say('bo.holdings.col.name')}
                </th>
                <th scope="col" style={{ width: 126 }}>
                  {say('bo.holdings.col.sector')}
                </th>
                <th scope="col" style={{ width: 110 }}>
                  {say('bo.holdings.col.country')}
                </th>
                <th scope="col" className="is-num" style={{ width: 104 }}>
                  {say('bo.holdings.col.weight')}
                </th>
                <th scope="col">{say('bo.holdings.col.activity')}</th>
                <th scope="col" style={{ width: 92 }}>
                  {say('bo.holdings.col.source')}
                </th>
                <th scope="col" style={{ width: 104 }}>
                  <span className="iv-sr">{say('bo.holdings.col.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const current = l.id === open?.id
                return (
                  <tr key={l.id} aria-current={current ? 'true' : undefined}>
                    <td>
                      <b>{l.name}</b>
                    </td>
                    <td>{l.sector ?? dash}</td>
                    <td>{l.country ?? dash}</td>
                    <td className="is-num">
                      {l.weightBp === null ? dash : `${percentOf(l.weightBp, locale)} %`}
                    </td>
                    <td>
                      {l.activity ? (
                        <>
                          {l.activity.fr}
                          {l.activity.en && (
                            <span className="bo-sub" lang="en">
                              {l.activity.en}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="iv-muted">{say('bo.holdings.nothing')}</span>
                      )}
                    </td>
                    <td className="iv-nowrap">
                      {l.sourcePage === null
                        ? dash
                        : l.sourcePageLast === null
                          ? say('bo.holdings.page', { page: l.sourcePage })
                          : say(
                              l.sourcePageLast === l.sourcePage + 1
                                ? 'bo.holdings.pages.two'
                                : 'bo.holdings.pages.range',
                              { first: l.sourcePage, last: l.sourcePageLast },
                            )}
                    </td>
                    <td>
                      <Link
                        className="iv-button iv-button--tertiary iv-button--sm"
                        href={`${list}?ligne=${l.id}`}
                        scroll={false}
                        aria-expanded={current}
                        aria-controls={current ? 'bo63-ligne' : undefined}
                      >
                        {say('bo.holdings.correct')}
                        <span className="iv-sr"> {l.name}</span>
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            {weighted.length > 0 && (
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3}>
                    {say(
                      // One line: « 1 ligne », not « Les 1 lignes » (a date added by hand).
                      weighted.length === 1
                        ? all
                          ? 'bo.holdings.foot.one'
                          : 'bo.holdings.foot.firstOne'
                        : all
                          ? 'bo.holdings.foot.all'
                          : 'bo.holdings.foot.first',
                      { n: String(weighted.length) },
                    )}
                  </th>
                  <td className="is-num">{`${percentOf(sum, locale)} %`}</td>
                  <td colSpan={3}>
                    {!all && <span className="iv-muted">{say('bo.holdings.foot.rest')}</span>}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </Region>
      )}
      {open && (
        <UrlRowPanel
          id="bo63-ligne"
          row={open.id}
          close={list}
          title={say('bo.holdings.panel.title', { name: open.name })}
          sub={subOf(open, read, w)}
          {...nav}
          form="bo63-form"
          wide
          actions={
            <>
              {open.added && (
                <Link
                  className="iv-button iv-button--tertiary bo63-delete"
                  href={`${list}?ligne=${open.id}&supprimer=1`}
                  scroll={false}
                  aria-haspopup="dialog"
                >
                  <Icon name="delete" />
                  {say('bo.holdings.delete')}
                </Link>
              )}
              <Link className="iv-button iv-button--tertiary" href={list} scroll={false}>
                {say('bo.holdings.panel.cancel')}
              </Link>
              <SaveWhenChanged
                key={open.id}
                form="bo63-form"
                label={say('bo.holdings.panel.save')}
              />
            </>
          }
          locale={locale}
        >
          {refusedIn(query, read) && <Refused query={query} w={w} />}
          <form id="bo63-form" key={open.id} action={correctHoldingAction}>
            <input type="hidden" name="fund" value={read.fund.id} />
            <input type="hidden" name="line" value={open.id} />
            <HoldingFields
              line={open}
              read={read}
              w={w}
              handMade={handMade}
              refused={basisRefused(query, read)}
            />
          </form>
        </UrlRowPanel>
      )}
      {open && deleting && <DeleteDialog line={open} lines={lines} read={read} list={list} w={w} />}
      {adding && (
        <UrlRowPanel
          id="bo63-ajout-panel"
          row="new"
          close={list}
          title={say('bo.holdings.add.title')}
          sub={say('bo.holdings.add.sub')}
          form="bo63-ajout"
          wide
          actions={
            <>
              <Link className="iv-button iv-button--tertiary" href={list} scroll={false}>
                {say('bo.holdings.panel.cancel')}
              </Link>
              <SaveWhenChanged form="bo63-ajout" label={say('bo.holdings.add.submit')} />
            </>
          }
          locale={locale}
        >
          <form id="bo63-ajout" action={addHoldingAction}>
            <input type="hidden" name="fund" value={read.fund.id} />
            <HoldingFields read={read} w={w} adding />
          </form>
        </UrlRowPanel>
      )}
    </Page>
  )
}

/** « Participations de Qorval… »: French elides « de » before a vowel or a mute h. */
function elides(name: string) {
  return /^[aeiouyhàâéèêîôûAEIOUYHÀÂÉÈÊÎÔÛ]/.test(name)
}

/** « Importée le 25/11/2026 depuis le rapport périodique, jamais corrigée » (#485, 2). */
function subOf(line: HoldingLine, read: FundHoldings, w: Words) {
  const { say } = w
  const doc = read.documents.find((d) => d.id === line.sourceDocumentId)
  const source = doc
    ? say(`inv.doc.cat.${doc.category}`) || say('bo.holdings.panel.source')
    : say('bo.holdings.panel.source')
  const values = { date: w.date(line.importedAt), source: source.toLocaleLowerCase(w.locale) }
  if (line.added) {
    // « Ajoutée à la main le 01/12/2026 par Sarah B., d’après le compte rendu semestriel » (D3
    // v154), and its last correction after it when there is one.
    const added = { at: w.date(line.added.at), source: values.source }
    const sub = line.added.by
      ? say('bo.holdings.panel.sub.added', { ...added, by: short(line.added.by) })
      : say('bo.holdings.panel.sub.addedBy', added)
    if (!line.corrected) return sub
    const at = w.date(line.corrected.at)
    return line.corrected.by
      ? say('bo.holdings.panel.sub.addedCorrected', { sub, at, by: short(line.corrected.by) })
      : say('bo.holdings.panel.sub.addedCorrectedBy', { sub, at })
  }
  if (!line.corrected) return say('bo.holdings.panel.sub.never', values)
  const at = w.date(line.corrected.at)
  return line.corrected.by
    ? say('bo.holdings.panel.sub.corrected', { ...values, at, by: short(line.corrected.by) })
    : say('bo.holdings.panel.sub.correctedBy', { ...values, at })
}

const BASES = ['nav', 'portfolio_value', 'portfolio_cost'] as const
type Basis = (typeof BASES)[number]
const isBasis = (v: string | null): v is Basis => BASES.includes(v as Basis)

/** A day the calendar has: « 2026-02-30 » and « 2026-13-45 » are not. */
const realDay = (day: string) => {
  const at = Date.parse(`${day}T00:00:00Z`)
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === day
}

/**
 * `core`'s refusal of an imported line (409), reached by an old link: it shows at the top of the
 * line's panel, titled by what was refused, until the panel closes (D3 v155, 5).
 */
const REFUSED = 'conflict.wrong_status.imported'
/**
 * `core`'s refusal of a weight at a date without a basis (« Ajouter », « Corriger »): « Le même
 * texte, en erreur sous le champ » (D3 v157 `BO-63-base-etats`, 4), not the page's banner.
 */
const BASIS_UNKNOWN = 'invalid.weightBp.basis_unknown'
const basisRefused = (query: Awaited<Query>, read: FundHoldings) => {
  if (one(query.erreur) !== BASIS_UNKNOWN) return false
  // « Corriger » opens at the line's date: when that date has no basis, the field shows the
  // refusal. « Ajouter » comes back empty, with no date to show it at: the banner says it.
  const line = read.items.find((l) => l.id === one(query.ligne))
  return Boolean(line && !read.reports.find((r) => r.asOf === line.asOf)?.basis)
}
const refusedIn = (query: Awaited<Query>, read: FundHoldings) =>
  one(query.erreur) === REFUSED && read.items.some((l) => l.id === one(query.ligne))

function Refused({ query, w }: { query: Awaited<Query>; w: Words }) {
  return (
    <StatusBanner
      tone="error"
      title={w.say(
        one(query.refus) === 'supprimer'
          ? 'bo.holdings.refused.delete'
          : 'bo.holdings.refused.basis',
      )}
      locale={w.locale}
    >
      {w.say(`bo.error.${REFUSED}`)}
    </StatusBanner>
  )
}

/**
 * The page's outcome. « Ligne supprimée » is a toast (D3 v154, 4), which says, when the line was
 * its date's last, that the list shows the previous date again; closing it drops `?fait=`. « N
 * lignes gardées » after an import is a toast too (D3 v151, 4). Every other outcome is the back
 * office's banner.
 */
function Done({
  query,
  read,
  list,
  w,
}: {
  query: Awaited<Query>
  read: FundHoldings
  list: string
  w: Words
}) {
  const fait = one(query.fait)
  if (refusedIn(query, read) || basisRefused(query, read)) return null
  if (!one(query.erreur) && fait === 'holding.imported')
    return <Kept query={query} list={list} w={w} />
  if (one(query.erreur) || (fait !== 'holding.deleted' && fait !== 'holding.deleted.last'))
    return <Outcome query={query} w={w} />
  // The date is the address bar's: only a real day the list no longer shows gets the line.
  const typed = fait === 'holding.deleted.last' ? isoDay(one(query.date) ?? '') : null
  const gone = typed && realDay(typed) && typed !== read.asOf ? typed : null
  return (
    <EnterDone
      title={w.say('bo.holdings.deleted.title')}
      text={
        !gone
          ? ''
          : read.asOf
            ? w.say('bo.holdings.deleted.last', {
                date: w.date(gone),
                previous: w.date(read.asOf),
              })
            : w.say('bo.holdings.deleted.none')
      }
      close={list}
      locale={w.locale}
    />
  )
}

/**
 * « 8 lignes gardées » (D3 v151, 4): how many lines the import kept, and their date, from the
 * address bar; a count or a date that is not one leaves the toast its title alone, or none.
 */
function Kept({ query, list, w }: { query: Awaited<Query>; list: string; w: Words }) {
  const n = one(query.n) ?? ''
  const typed = isoDay(one(query.date) ?? '')
  const day = typed && realDay(typed) ? typed : null
  if (!/^[1-9]\d{0,3}$/.test(n)) return null
  return (
    <EnterDone
      title={w.say(n === '1' ? 'bo.holdings.kept.title.one' : 'bo.holdings.kept.title', { n })}
      text={day ? w.say('bo.holdings.kept.text', { date: w.date(day) }) : ''}
      close={list}
      locale={w.locale}
    />
  )
}

/**
 * « Supprimer la ligne ? » (D3 v154, 2 and 3): what goes with the line. Its date keeps the other
 * lines, with their weight and basis; or it was the date's only line, and the date goes with
 * its basis: holders' and advisers' views go back to the previous date that has lines.
 */
function DeleteDialog({
  line,
  lines,
  read,
  list,
  w,
}: {
  line: HoldingLine
  lines: HoldingLine[]
  read: FundHoldings
  list: string
  w: Words
}) {
  const { say, locale } = w
  const others = lines.filter((l) => l.id !== line.id && l.asOf === line.asOf).length
  const date = w.date(line.asOf)
  const previous = read.reports.find((r) => r.asOf < line.asOf)?.asOf
  const basis = read.reports.find((r) => r.asOf === line.asOf)?.basis ?? line.weightBasis
  return (
    <UrlDialog
      close={`${list}?ligne=${line.id}`}
      title={say('bo.holdings.delete.title')}
      form="bo63-supprimer"
      submit={say('bo.holdings.delete')}
      cancel={say('bo.holdings.panel.cancel')}
      danger
      locale={locale}
    >
      <form id="bo63-supprimer" action={deleteHoldingAction}>
        <input type="hidden" name="fund" value={read.fund.id} />
        <input type="hidden" name="line" value={line.id} />
        <input type="hidden" name="asOf" value={line.asOf} />
        <input type="hidden" name="last" value={others === 0 ? '1' : ''} />
      </form>
      {others > 0 ? (
        <div className="iv-vstack" style={{ gap: 16 }}>
          <p>
            {say(others === 1 ? 'bo.holdings.delete.keeps.one' : 'bo.holdings.delete.keeps', {
              name: line.name,
              date,
              n: String(others),
            })}
          </p>
          <p className="bo-sub">{say('bo.holdings.delete.final')}</p>
        </div>
      ) : (
        <div className="iv-vstack" style={{ gap: 16 }}>
          <p>
            {/* The fund's only date says so (D3 v155, 2). */}
            {isBasis(basis)
              ? say(previous ? 'bo.holdings.delete.only' : 'bo.holdings.delete.alone', {
                  name: line.name,
                  date,
                  basis: say(`bo.holdings.basis.${basis}`),
                })
              : say(
                  previous
                    ? 'bo.holdings.delete.only.unweighted'
                    : 'bo.holdings.delete.alone.unweighted',
                  { name: line.name, date },
                )}
          </p>
          {!previous && <p>{say('bo.holdings.delete.nothing')}</p>}
          {previous && (
            <dl className="iv-kv">
              <dt>{say('bo.holdings.delete.holders')}</dt>
              <dd>{say('bo.holdings.delete.holders.back', { date: w.date(previous) })}</dd>
              <dt>{say('bo.holdings.delete.advisers')}</dt>
              <dd>{say('bo.holdings.delete.advisers.back', { date: w.date(previous) })}</dd>
            </dl>
          )}
          {/* « à la bonne date » only when the fund keeps another date (D3 v155, 2 and 3). */}
          <p className="bo-sub">
            {say(previous ? 'bo.holdings.delete.final.date' : 'bo.holdings.delete.final')}
          </p>
        </div>
      )}
    </UrlDialog>
  )
}

/** The panel's fields (D3 v152): a line's values, or empty to add one. */
function HoldingFields({
  line,
  read,
  w,
  adding,
  handMade,
  refused,
}: {
  line?: HoldingLine
  read: FundHoldings
  w: Words
  adding?: boolean
  /** Every line of the line's date added by hand: its basis is shown, to change (D3 v154). */
  handMade?: boolean
  /** `core` refused the weight without a basis: said under the field (D3 v157 base-etats). */
  refused?: boolean
}) {
  const { say, locale } = w
  // « Pays » (D3 v152): the official list's names, and any other name a line already holds.
  const countries = [
    ...new Set([
      ...COUNTRIES.map((c) => c.name),
      ...read.countries,
      ...(line?.country ? [line.country] : []),
    ]),
  ].sort((a, b) => a.localeCompare(b, 'fr'))
  const options = BASES.map((value) => ({ value, label: say(`bo.holdings.basis.${value}`) }))
  const dateBasis = line ? (read.reports.find((r) => r.asOf === line.asOf)?.basis ?? null) : null
  return (
    <>
      <FieldGrid>
        <TextField
          name="name"
          label={say('bo.holdings.field.name')}
          defaultValue={line?.name ?? ''}
          required
          maxLength={120}
          className="iv-fieldgrid__wide"
          locale={locale}
        />
        <TextField
          name="weight"
          label={say('bo.holdings.field.weight')}
          defaultValue={line?.weightBp != null ? percentOf(line.weightBp, locale) : ''}
          inputMode="decimal"
          suffix="%"
          className="iv-fieldgrid__wide"
          locale={locale}
        />
        {line && handMade && isBasis(dateBasis) ? (
          <BasisField
            form="bo63-form"
            initial={dateBasis}
            label={say('bo.holdings.field.basis')}
            help={say('bo.holdings.field.basis.hand', { date: w.date(line.asOf) })}
            options={options}
            locale={locale}
          />
        ) : (
          // A weight typed at a date with no basis yet asks for it (D3 v157 `BO-63-base-etats`).
          <BasisField
            form={adding ? 'bo63-ajout' : 'bo63-form'}
            dates={read.reports}
            label={say('bo.holdings.field.basis')}
            help={say(adding ? 'bo.holdings.field.basis.add' : 'bo.holdings.field.basis.correct')}
            cleared={say('bo.holdings.field.basis.cleared')}
            error={say(`bo.error.${BASIS_UNKNOWN}`)}
            refused={refused}
            asOf={line?.asOf}
            options={options}
            locale={locale}
          />
        )}
        <TextField
          name="sector"
          label={say('bo.holdings.field.sector')}
          defaultValue={line?.sector ?? ''}
          maxLength={80}
          className="iv-fieldgrid__wide"
          locale={locale}
        />
        <Select
          name="country"
          label={say('bo.holdings.field.country')}
          defaultValue={line?.country ?? ''}
          placeholder={say('bo.holdings.field.country.choose')}
          options={countries.map((c) => ({ value: c, label: c }))}
          className="iv-fieldgrid__wide"
          locale={locale}
        />
        <TextArea
          name="activityFr"
          label={say('bo.holdings.field.activityFr')}
          help={say('bo.holdings.field.activityFr.help')}
          defaultValue={line?.activity?.fr ?? ''}
          maxLength={120}
          rows={2}
          className="iv-fieldgrid__wide"
          locale={locale}
        />
        <EnglishField line={line} w={w} />
        {line && (
          // The activity as the panel gave it: « Enregistrer » sends it only once it differs, so
          // a save of another field neither asks the machine again nor empties its English.
          <>
            <input type="hidden" name="activityWas" value="1" />
            <input type="hidden" name="activityFrWas" value={line.activity?.fr ?? ''} />
            <input type="hidden" name="activityEnWas" value={line.activity?.en ?? ''} />
          </>
        )}
        <TextField
          name="asOf"
          label={say('bo.holdings.field.asOf')}
          defaultValue={line ? w.date(line.asOf) : ''}
          required
          className="iv-fieldgrid__wide"
          locale={locale}
        />
        <SourceField line={line} read={read} w={w} />
      </FieldGrid>
      <p className="iv-note" style={{ marginTop: 20 }}>
        <Icon name="info" />
        <span>
          {say(
            !line
              ? 'bo.holdings.add.note'
              : line.added
                ? 'bo.holdings.panel.note.added'
                : 'bo.holdings.panel.note',
          )}
        </span>
      </p>
    </>
  )
}

/**
 * « Activité, en anglais » (D3 v151, 5; v152): the machine's English says so, with « IA »; while
 * the machine translates, a spinner, the page reading `core` again until it ends (the field
 * then shows the English); failed, the error, « Réessayer la traduction » and what saving
 * without the English does. An English a person wrote says who, and when, and how to give it
 * back to the machine (D3 v157, 5).
 */
function EnglishField({ line, w }: { line?: HoldingLine; w: Words }) {
  const { say, locale } = w
  const state = line?.translation ?? null
  const machine = !line || (!line.activityEnByHand && state === null)
  const help =
    state === 'running' ? (
      <>
        <span className="iv-spinner iv-spinner--sm" aria-hidden="true" /> <AiTag locale={locale} />{' '}
        {say('bo.holdings.en.running')}
      </>
    ) : machine ? (
      <>
        <AiTag locale={locale} /> {say('bo.holdings.en.machine')}
      </>
    ) : line?.activityEnBy?.by ? (
      say('bo.holdings.en.byhand', {
        by: short(line.activityEnBy.by),
        date: w.date(line.activityEnBy.at),
      })
    ) : line?.activityEnBy ? (
      // Its writer unknown, its date said (D3 v159, 8).
      say('bo.holdings.en.byhand.date', { date: w.date(line.activityEnBy.at) })
    ) : line?.activityEnByHand ? (
      // Neither writer nor date: the flag set with no write logged (D3 v159, 8, « ligne marquée »).
      say('bo.holdings.en.byhand.unknown')
    ) : undefined
  return (
    <>
      <TextArea
        // Remounted when the translation ends, to show the English `core` now holds (the page is
        // read again only while nobody has changed a field of the panel).
        key={`${state}:${line?.activity?.en ?? ''}`}
        name="activityEn"
        lang="en"
        label={say('bo.holdings.field.activityEn')}
        defaultValue={line?.activity?.en ?? ''}
        help={help}
        error={state === 'failed' ? say('bo.holdings.en.failed') : undefined}
        maxLength={200}
        rows={2}
        className="iv-fieldgrid__wide"
        locale={locale}
      />
      {state === 'running' && <RefreshWhileReading form="bo63-form" />}
      {state === 'failed' && (
        <div className="iv-fieldgrid__wide iv-vstack" style={{ gap: 12 }}>
          <div>
            <RetryTranslation label={say('bo.holdings.en.retry')} />
          </div>
          <p className="bo-sub">{say('bo.holdings.en.without')}</p>
        </div>
      )}
    </>
  )
}

/**
 * « Document source et page » (D3 v152, `.bo-srcpage`): the fund's published documents in the
 * kit's `Select` and a short « Page » field beside it, under one label, with its help.
 */
function SourceField({ line, read, w }: { line?: HoldingLine; read: FundHoldings; w: Words }) {
  const { say, locale } = w
  return (
    <div className="iv-field iv-fieldgrid__wide">
      <span className="iv-field__label" id="bo63-src-l" aria-hidden="true">
        {say('bo.holdings.field.source')}
      </span>
      <div className="bo-srcpage">
        <Select
          name="document"
          label={say('bo.holdings.field.document')}
          hideLabel
          defaultValue={line?.sourceDocumentId ?? ''}
          placeholder={say('bo.holdings.field.document.choose')}
          options={read.documents.map((d) => ({ value: d.id, label: reportName(d, w) }))}
          required
          locale={locale}
        />
        <div className="iv-input bo-srcpage__page">
          <input
            name="page"
            type="text"
            aria-label={say('bo.holdings.field.page')}
            placeholder={say('bo.holdings.field.page')}
            defaultValue={line ? pagesOf(line.sourcePage, line.sourcePageLast) : ''}
          />
        </div>
      </div>
      <span className="iv-field__help">{say('bo.holdings.field.source.help')}</span>
    </div>
  )
}

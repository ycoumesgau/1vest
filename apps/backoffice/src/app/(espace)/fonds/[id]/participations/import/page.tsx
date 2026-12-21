import { EmptyState, Icon, RadioCard, RadioCards, StatusBanner, Stepper } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import {
  type FundHoldings,
  fundHoldings,
  type HoldingsImport,
  percentOf,
  type ReadLine,
} from '../../../../../../lib/holdings'
import { type Words, words } from '../../../../../../lib/say'
import { Outcome, one, Page, type Query } from '../../../../_parts/frame'
import { Region } from '../../../../_parts/region'
import { abandonImportAction, keepImportAction, startImportAction } from '../actions'
import { reportName } from '../names'
import { RefreshWhileReading } from '../refresh'
import { ImportBasis, KeepAsk, KeepButton } from './basis'
import '../participations.css'

export const dynamic = 'force-dynamic'

/**
 * BO-63 « Importer un fichier » (#437 steps 2c and 2f; D3 v151 `BO-63-import`,
 * `BO-63-import-etats`, v157 `BO-63-import-etats-suite`, v158 `BO-63-import-base`): a report of
 * the fund chosen, read by the automatic reading, then its lines and their basis checked and
 * kept in place of their date's, or abandoned. The step shown is the one `core` holds for the
 * fund: no reading waiting, the reading running, nothing read, or the lines read. Nothing is
 * kept without « Garder ».
 */
export default async function Import63({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Query
}) {
  const { id } = await params
  const query = await searchParams
  const w = await words()
  const { say } = w
  const read = await fundHoldings(id)
  if (!read) notFound()
  const list = `/fonds/${id}/participations`
  const waiting = read.import
  // `core`'s refusal of « Garder » without a basis says so under the field (v158, 3), while the
  // reading still waits; ended meanwhile, the banner says it.
  const refused = one(query.erreur) === BASIS_REFUSED && waiting?.state === 'read'
  const steps = [
    say('bo.holdings.import.step.choose'),
    say('bo.holdings.import.step.read'),
    say('bo.holdings.import.step.check'),
  ]
  const stepper = (current: number) => (
    <div>
      <Stepper
        label={say('bo.holdings.import.steps')}
        steps={steps}
        current={current}
        locale={w.locale}
      />
    </div>
  )
  return (
    <Page title={say('bo.holdings.title')}>
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href={list}>
          <Icon name="chevron-left" />
          {say(elides(read.fund.name) ? 'bo.holdings.caption.elided' : 'bo.holdings.caption', {
            fund: read.fund.name,
          })}
        </Link>
      </div>
      {!refused && <Outcome query={query} w={w} />}
      {!waiting && <Choose read={read} w={w} stepper={stepper(0)} />}
      {waiting?.state === 'reading' && (
        <div className="iv-box">
          <div className="bo-stack">
            {stepper(1)}
            <p>
              <b>{say('bo.holdings.import.reading.title')}</b>
              <br />
              {say('bo.holdings.import.reading.text')}
            </p>
            <span
              className="iv-progress iv-progress--indeterminate"
              role="progressbar"
              aria-label={say('bo.holdings.import.reading.progress')}
            >
              <span />
            </span>
            <p className="bo-sub">{say('bo.holdings.import.reading.leave')}</p>
          </div>
          <RefreshWhileReading />
        </div>
      )}
      {waiting?.state === 'empty' && (
        <>
          <StatusBanner
            tone="error"
            title={say('bo.holdings.import.empty.title')}
            locale={w.locale}
          >
            {say('bo.holdings.import.empty.text')}
          </StatusBanner>
          <form action={abandonImportAction} className="bo-row">
            <input type="hidden" name="fund" value={read.fund.id} />
            <input type="hidden" name="reading" value={waiting.id} />
            <button
              type="submit"
              name="to"
              value="choose"
              className="iv-button iv-button--secondary"
            >
              {say('bo.holdings.import.empty.other')}
            </button>
            <button type="submit" name="to" value="list" className="iv-button iv-button--tertiary">
              {say('bo.holdings.import.back')}
            </button>
          </form>
        </>
      )}
      {waiting?.state === 'read' && (
        <Check read={read} waiting={waiting} w={w} stepper={stepper(2)} refused={refused} />
      )}
    </Page>
  )
}

/** « Participations de Qorval… »: French elides « de » before a vowel or a mute h. */
function elides(name: string) {
  return /^[aeiouyhàâéèêîôûAEIOUYHÀÂÉÈÊÎÔÛ]/.test(name)
}

const REPORTS = ['annual_report', 'periodic_report']
const BASIS_REFUSED = 'invalid.basis.unknown'
const BASES = ['nav', 'portfolio_value', 'portfolio_cost'] as const

/**
 * 1. « Choisir le document »: the fund's reports, newest first; one older than the current
 * lines does not import, and one already imported says when (its lines are replaced after the
 * check).
 */
function Choose({ read, w, stepper }: { read: FundHoldings; w: Words; stepper: ReactNode }) {
  const { say } = w
  const reports = read.documents
    .filter((d) => REPORTS.includes(d.category))
    // Newest first; a report whose period is unknown after the dated ones (#534).
    .sort((a, b) =>
      a.periodEnd && b.periodEnd
        ? b.periodEnd.localeCompare(a.periodEnd)
        : Number(!a.periodEnd) - Number(!b.periodEnd),
    )
  const older = (d: (typeof reports)[number]) =>
    Boolean(read.asOf && d.periodEnd && d.periodEnd < read.asOf)
  // The newest report that imports, dated: one of unknown period is never chosen for a person.
  const first = reports.find((d) => d.periodEnd && !older(d))
  // No report to read (v157, 3 bis): the step says where one is published, or to add by hand.
  if (reports.length === 0)
    return (
      <div className="iv-box">
        <div className="bo-stack">
          {stepper}
          <EmptyState
            icon="document"
            title={say('bo.holdings.import.none.title')}
            action={
              <div className="bo-row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
                <Link
                  className="iv-button iv-button--secondary iv-button--sm"
                  href={`/documents?fonds=${encodeURIComponent(read.fund.id)}&deposer=1`}
                >
                  {say('bo.holdings.import.none.publish')}
                </Link>
                <Link
                  className="iv-button iv-button--secondary iv-button--sm"
                  href={`/fonds/${read.fund.id}/participations?ajouter=1`}
                >
                  {say('bo.holdings.add')}
                </Link>
              </div>
            }
          >
            {say('bo.holdings.import.none.text')}
          </EmptyState>
        </div>
      </div>
    )
  // A report never imported at a date after the lines' adds its lines there (v157, 3).
  const added = (d: (typeof reports)[number]) =>
    !d.keptAt && d.periodEnd && (!read.asOf || d.periodEnd > read.asOf)
  const { cap, reached } = read.readings
  return (
    <div className="iv-box">
      <form action={startImportAction} className="bo-stack">
        {stepper}
        <input type="hidden" name="fund" value={read.fund.id} />
        <RadioCards
          legend={
            <>
              {say('bo.holdings.import.docs')}
              <small>
                {say(
                  elides(read.fund.name)
                    ? 'bo.holdings.import.docs.help.elided'
                    : 'bo.holdings.import.docs.help',
                  { fund: read.fund.name },
                )}
              </small>
            </>
          }
        >
          {reports.map((d) => (
            <RadioCard
              key={d.id}
              name="document"
              value={d.id}
              label={reportName(d, w)}
              description={say('bo.holdings.import.doc.desc')}
              meta={
                older(d)
                  ? say('bo.holdings.import.doc.older', { date: w.date(read.asOf ?? '') })
                  : d.keptAt
                    ? say('bo.holdings.import.doc.kept', { date: w.date(d.keptAt) })
                    : added(d)
                      ? say('bo.holdings.import.doc.never', { date: w.date(d.periodEnd ?? '') })
                      : undefined
              }
              disabled={older(d)}
              defaultChecked={d.id === first?.id}
              required
            />
          ))}
        </RadioCards>
        {/* The day's readings spent (v157, 4): said here, and « Lire le document » shut. */}
        {reached && (
          <div id="bo63-cap">
            <StatusBanner
              tone="error"
              title={say('bo.holdings.import.cap.title')}
              locale={w.locale}
            >
              {say(cap === 1 ? 'bo.holdings.import.cap.text.one' : 'bo.holdings.import.cap.text', {
                n: String(cap),
              })}
            </StatusBanner>
          </div>
        )}
        <div className="bo-row" style={{ justifyContent: 'space-between' }}>
          <Link
            className="iv-link"
            href={`/documents?fonds=${encodeURIComponent(read.fund.id)}&deposer=1`}
          >
            {say('bo.holdings.import.publish')}
          </Link>
          <button
            type="submit"
            className="iv-button iv-button--primary"
            style={{ flex: 'none' }}
            disabled={!first || reached}
            aria-describedby={reached ? 'bo63-cap' : undefined}
          >
            {say('bo.holdings.import.read')}
          </button>
        </div>
      </form>
    </div>
  )
}

/** « p. 3 », « p. 3 et 4 », « p. 3-11 », as BO-63's table writes a line's pages. */
function pagesOfLine(l: ReadLine, w: Words) {
  if (l.page === null) return null
  if (l.pageLast === null) return w.say('bo.holdings.page', { page: l.page })
  return w.say(l.pageLast === l.page + 1 ? 'bo.holdings.pages.two' : 'bo.holdings.pages.range', {
    first: l.page,
    last: l.pageLast,
  })
}

/** « pages 3 et 4 » for the caption: from the first page any line is on to the last. */
function pagesOfTable(lines: ReadLine[], w: Words) {
  const firsts = lines.map((l) => l.page).filter((p): p is number => p !== null)
  if (firsts.length === 0) return null
  const lasts = lines.map((l) => l.pageLast ?? l.page).filter((p): p is number => p !== null)
  const first = Math.min(...firsts)
  const last = Math.max(...lasts)
  if (last === first) return w.say('bo.holdings.import.page', { page: first })
  return w.say(
    last === first + 1 ? 'bo.holdings.import.pages.two' : 'bo.holdings.import.pages.range',
    { first, last },
  )
}

const FIELDS = ['country', 'weight', 'activity', 'sector'] as const
type Missing = (typeof FIELDS)[number]
const missingOf = (l: ReadLine): Missing[] =>
  FIELDS.filter((f) =>
    f === 'weight' ? l.weightBp === null : f === 'country' ? !l.country : !l[f],
  )

/** « Pays, poids et activité » from the fields a line lacks, in the order the frame names them. */
function fieldList(fields: Missing[], w: Words) {
  const names = fields.map((f) => w.say(`bo.holdings.import.field.${f}`))
  const text =
    names.length === 1
      ? (names[0] ?? '')
      : `${names.slice(0, -1).join(', ')}${w.say('bo.holdings.import.and')}${names.at(-1)}`
  return text.charAt(0).toLocaleUpperCase(w.locale) + text.slice(1)
}

/**
 * « Ce qui n'a pas été lu » (D3 v151): the values the document does not publish, by the lines
 * that lack the same ones; and the weights it publishes for its first lines only.
 */
function unreadOf(lines: ReadLine[], w: Words) {
  const items: string[] = []
  const groups = new Map<string, number>()
  for (const l of lines) {
    // A line without a weight is counted here too, as the frame does (« Pays, poids et activité
    // de 4 sociétés », then « … ne publie que les quatre premières »).
    const missing = missingOf(l)
    if (missing.length === 0) continue
    const key = missing.join(',')
    groups.set(key, (groups.get(key) ?? 0) + 1)
  }
  for (const [key, n] of groups) {
    const fields = fieldList(key.split(',') as Missing[], w)
    items.push(
      w.say(n === 1 ? 'bo.holdings.import.unread.fields.one' : 'bo.holdings.import.unread.fields', {
        fields,
        n: String(n),
      }),
    )
  }
  const weighted = lines.filter((l) => l.weightBp !== null).length
  const leading = lines.slice(0, weighted).every((l) => l.weightBp !== null)
  if (weighted > 0 && weighted < lines.length && leading) {
    items.push(
      w.say(
        weighted === 1
          ? 'bo.holdings.import.unread.weights.one'
          : 'bo.holdings.import.unread.weights',
        { n: String(weighted) },
      ),
    )
  }
  return items
}

/**
 * 3. « Vérifier et garder »: what the lines replace, the lines read with those to check first,
 * what was not read, then « Garder » or « Abandonner l'import ».
 */
function Check({
  read,
  waiting,
  w,
  stepper,
  refused,
}: {
  read: FundHoldings
  waiting: Extract<HoldingsImport, { state: 'read' }>
  w: Words
  stepper: ReactNode
  /** `core` refused « Garder » without a basis (v158, 3). */
  refused: boolean
}) {
  const { say, locale } = w
  const lines = waiting.lines
  // « Les lignes à vérifier d'abord »: the uncertain ones, then the rest, each in the report's
  // order.
  const shown = [...lines.filter((l) => l.doubt), ...lines.filter((l) => !l.doubt)]
  const doc = read.documents.find((d) => d.id === waiting.documentId)
  const pages = pagesOfTable(lines, w)
  const date = waiting.asOf ? w.date(waiting.asOf) : ''
  const { replaces } = waiting
  // « Rien de votre travail ne se perd » only when it holds: nothing corrected or added by
  // hand, every line from this same report (#534 asks for the other cases).
  const same =
    replaces.corrected === 0 &&
    replaces.added === 0 &&
    replaces.documentId === waiting.documentId &&
    replaces.importedAt
  const unread = unreadOf(lines, w)
  const byHand = replaces.corrected + replaces.added
  // Weights read: their basis is checked as the lines are (v158); none, no field (v158, 4).
  const weighted = lines.some((l) => l.weightBp !== null)
  const basisRead = waiting.basis?.basis
  const options = BASES.map((value) => ({ value, label: say(`bo.holdings.basis.${value}`) }))
  const dash = <span className="iv-muted">{say('bo.holdings.import.nothing')}</span>
  return (
    <>
      <div className="iv-box">{stepper}</div>
      {replaces.count > 0 && waiting.asOf && byHand > 0 && (
        <StatusBanner tone="warning" title={byHandTitle(replaces, date, w)} locale={locale}>
          {byHandText(replaces, w)}
        </StatusBanner>
      )}
      {/* A report at a new date replaces nothing: the lines are added (v157, 2). */}
      {replaces.count === 0 && waiting.asOf && read.asOf && waiting.asOf > read.asOf && (
        <StatusBanner
          title={say(
            lines.length === 1
              ? 'bo.holdings.import.newdate.title.one'
              : 'bo.holdings.import.newdate.title',
            { n: String(lines.length), date },
          )}
          locale={locale}
        >
          {say(
            lines.length === 1
              ? 'bo.holdings.import.newdate.text.one'
              : 'bo.holdings.import.newdate.text',
            { current: w.date(read.asOf), date },
          )}
        </StatusBanner>
      )}
      {replaces.count > 0 && waiting.asOf && byHand === 0 && (
        <StatusBanner
          title={say(
            replaces.count === 1
              ? 'bo.holdings.import.replaces.one'
              : 'bo.holdings.import.replaces',
            { n: String(replaces.count), date },
          )}
          locale={locale}
        >
          {same
            ? say('bo.holdings.import.replaces.same', { date: w.date(replaces.importedAt ?? '') })
            : null}
        </StatusBanner>
      )}
      {weighted && (
        <ImportBasis
          form="bo63-keep"
          read={basisRead}
          label={say('bo.holdings.import.basis.label')}
          help={
            waiting.basis
              ? say('bo.holdings.import.basis.read', {
                  page: waiting.basis.page,
                  text: waiting.basis.text,
                })
              : say('bo.holdings.import.basis.none')
          }
          error={refused ? say('bo.holdings.import.basis.refused') : undefined}
          options={options}
        />
      )}
      <Region cls="iv-datatable-wrap" by="bo63i-l">
        <table className="iv-datatable iv-datatable--dense">
          <caption id="bo63i-l">
            {lines.length === 1
              ? say('bo.holdings.import.caption.one')
              : say('bo.holdings.import.caption', { n: String(lines.length) })}
            <small>
              {pages
                ? say('bo.holdings.import.caption.note', {
                    doc: doc ? reportName(doc, w) : '',
                    pages,
                  })
                : say('bo.holdings.import.caption.noPages', { doc: doc ? reportName(doc, w) : '' })}
            </small>
          </caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 130 }}>
                {say('bo.holdings.col.name')}
              </th>
              <th scope="col" style={{ width: 120 }}>
                {say('bo.holdings.col.sector')}
              </th>
              <th scope="col" style={{ width: 100 }}>
                {say('bo.holdings.col.country')}
              </th>
              <th scope="col" className="is-num" style={{ width: 80 }}>
                {say('bo.holdings.col.weight')}
              </th>
              <th scope="col">{say('bo.holdings.import.col.activity')}</th>
              <th scope="col" style={{ width: 84 }}>
                {say('bo.holdings.import.col.page')}
              </th>
              <th scope="col" style={{ width: 200 }}>
                {say('bo.holdings.import.col.reading')}
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((l, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines read have no id, and keep their order
              <tr key={i}>
                <td>
                  <b>{l.name}</b>
                </td>
                <td>{l.sector ?? dash}</td>
                <td>{l.country ?? dash}</td>
                <td className="is-num">
                  {l.weightBp === null ? dash : `${percentOf(l.weightBp, locale)} %`}
                </td>
                <td>{l.activity ?? dash}</td>
                <td className="iv-nowrap">{pagesOfLine(l, w) ?? dash}</td>
                <td>
                  <span className="iv-conf">
                    <span className="iv-conf__bars" aria-hidden="true">
                      <i className="is-on" />
                      <i className={l.doubt ? undefined : 'is-on'} />
                      <i className={l.doubt ? undefined : 'is-on'} />
                    </span>
                    {say(l.doubt ? 'bo.holdings.import.unsure' : 'bo.holdings.import.clear')}
                  </span>
                  {/* The one doubt v151 words; the others show the badge alone (#534, 7). */}
                  {l.doubt === 'weight_chart' && l.page !== null && (
                    <span className="bo-sub">
                      {say('bo.holdings.import.doubt.weight_chart', { page: l.page })}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
      {unread.length > 0 && (
        <div className="iv-box">
          <div className="iv-box__head">
            <h2 className="iv-box__title">{say('bo.holdings.import.unread.title')}</h2>
          </div>
          <ul className="bo-list">
            {unread.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <form
        id="bo63-keep"
        action={keepImportAction}
        className="bo-row"
        style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}
      >
        <input type="hidden" name="fund" value={read.fund.id} />
        <input type="hidden" name="reading" value={waiting.id} />
        <input type="hidden" name="to" value="list" />
        <KeepAsk
          form="bo63-keep"
          asks={weighted}
          read={basisRead}
          open={refused}
          text={say(
            lines.length === 1
              ? 'bo.holdings.import.basis.choose.one'
              : 'bo.holdings.import.basis.choose',
          )}
        />
        <button
          type="submit"
          formAction={abandonImportAction}
          className="iv-button iv-button--tertiary"
        >
          {say('bo.holdings.import.abandon')}
        </button>
        <KeepButton
          form="bo63-keep"
          asks={weighted}
          read={basisRead}
          open={refused}
          label={
            lines.length === 1
              ? say('bo.holdings.import.keep.one')
              : say('bo.holdings.import.keep', { n: String(lines.length) })
          }
        />
      </form>
      <p className="iv-note">
        <Icon name="info" />
        {/* A report at a new date replaces nothing (#534, 2): the note does not say it does. */}
        <span>
          {replaces.count > 0
            ? say('bo.holdings.import.note', { date })
            : say('bo.holdings.import.note.new')}
        </span>
      </p>
    </>
  )
}

type Replaces = Extract<HoldingsImport, { state: 'read' }>['replaces']

/** « Ces lignes remplacent les 8 lignes au 30/06/2026, dont 3 retouchées à la main » (v157, 1). */
function byHandTitle(replaces: Replaces, date: string, w: Words) {
  const k = replaces.corrected + replaces.added
  const key =
    replaces.count === 1
      ? 'bo.holdings.import.byhand.title.one'
      : k === 1
        ? 'bo.holdings.import.byhand.title.k1'
        : 'bo.holdings.import.byhand.title'
  return w.say(key, { n: String(replaces.count), date, k: String(k) })
}

/** « A, B et C », as the frame names the lines corrected. */
function namesOf(names: string[], w: Words) {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')}${w.say('bo.holdings.import.and')}${names.at(-1)}`
}

/**
 * « Vorilore et Tanizor ont été corrigées à la main, et une ligne a été ajoutée à la main. En
 * gardant l'import, ces corrections et cet ajout se perdent … » (v157, 1).
 */
function byHandText(replaces: Replaces, w: Words) {
  const { say, locale } = w
  // More than three lines retouched: three names, in the table's order, then « et N autres » (v159, 7).
  const touched = replaces.retouchedNames
  if (touched.length > 3) {
    const others = touched.length - 3
    return say(
      others === 1 ? 'bo.holdings.import.byhand.many.one' : 'bo.holdings.import.byhand.many',
      { names: touched.slice(0, 3).join(', '), n: String(others) },
    )
  }
  const c = replaces.correctedNames.length
  const a = replaces.added
  const corrected =
    c > 0
      ? say(
          c === 1
            ? 'bo.holdings.import.byhand.corrected.one'
            : 'bo.holdings.import.byhand.corrected',
          { names: namesOf(replaces.correctedNames, w) },
        )
      : null
  const added =
    a > 0
      ? say(a === 1 ? 'bo.holdings.import.byhand.added.one' : 'bo.holdings.import.byhand.added', {
          n: String(a),
        })
      : null
  const capital = (text: string) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
  const who =
    corrected && added
      ? say('bo.holdings.import.byhand.both', { corrected, added })
      : say('bo.holdings.import.byhand.alone', { what: capital(corrected ?? added ?? '') })
  const parts = [
    ...(c > 0
      ? [
          say(
            c === 1
              ? 'bo.holdings.import.byhand.what.correction.one'
              : 'bo.holdings.import.byhand.what.correction',
          ),
        ]
      : []),
    ...(a > 0
      ? [
          say(
            a === 1
              ? 'bo.holdings.import.byhand.what.addition.one'
              : 'bo.holdings.import.byhand.what.addition',
          ),
        ]
      : []),
  ]
  const lost = say(
    c + a === 1 ? 'bo.holdings.import.byhand.lost.one' : 'bo.holdings.import.byhand.lost',
    { what: parts.join(say('bo.holdings.import.and')) },
  )
  return `${who} ${lost}`
}

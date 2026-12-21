import { COUNTRIES } from '@1vest/places'
import { Badge, ButtonLink, Icon, StatusBanner, TextArea } from '@1vest/ui'
import Link from 'next/link'
import type { CardSource, PersonField, RegistryReport, ReportCard } from '../../../../../lib/core'
import { short } from '../../../../../lib/formats'
import type { Words } from '../../../../../lib/say'
import { UrlPanel } from '../../../_parts/overlay'
import { registryReportAction } from './actions'
import { type CorrectField, PersonCorrectForm } from './person-correct-form'
import { ReportAsked, ReportPiece, ReportSender, whoOf } from './registry-reports'

/**
 * BO-42 « 3. Registres », an error the team reports on a person's card (D3 v221
 * `BO-42-signalement-personne-etats`, #1095): the point after the register's, with the card's value
 * and where it comes from; « Corriger à la main » one field of the card on a piece; « Demander une
 * pièce » through BO-24 in the person's name; the third gesture named by the value's source
 * (« La pièce fait foi », « Le registre fait foi », « Garder la valeur »); and the marker on the
 * person in blocks 1, 2 and 4 while the point is open.
 */

/** The point's anchor, which « Voir le signalement » leads to. */
export const reportAnchor = (id: string) => `signalement-${id}`

/** The open reports on people, by person (the latest): the marker of blocks 1, 2 and 4. */
export function reportedPeople(reports: RegistryReport[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const r of reports) if (r.person && r.state === 'open') out.set(r.person.id, r.id)
  return out
}

/** « Erreur signalée » under the person's name, and « Voir le signalement » (state 2). */
export function ReportedMark({ reportId, w }: { reportId: string | undefined; w: Words }) {
  if (!reportId) return null
  return (
    <>
      <span className="bo-row" style={{ marginTop: 4 }}>
        <Badge tone="warning">{w.say('bo.pr.mark')}</Badge>
      </span>
      <a className="iv-link" href={`#${reportAnchor(reportId)}`}>
        {w.say('bo.pr.mark.see')}
      </a>
    </>
  )
}

const DATES: readonly PersonField[] = ['birth_date', 'id_expires_on']
const PLACES: readonly PersonField[] = ['birth_country', 'nationality']
const OFFICES = ['president', 'chief_executive', 'manager']
const PIECES = ['identity_card', 'passport', 'residence_permit']

const countryName = (code: string, w: Words) =>
  new Intl.DisplayNames([w.locale === 'en' ? 'en-GB' : 'fr-FR'], { type: 'region' }).of(code) ??
  code

/** The person among the register's officers, once consulted: her office and civility. */
export type Officer = { role?: string; civility?: string | null }

/** « directrice générale »: an officer's office, by her civility (the register's words). */
const officeWords = (officer: Officer | undefined, w: Words) =>
  officer?.role && OFFICES.includes(officer.role)
    ? w.say(`inv.vehicle.role.${officer.role}.${officer.civility === 'Mme' ? 'f' : 'm'}`)
    : ''

/** A value of the card as BO-42 prints it: a date, a country by name, an office in words (« Directrice
 * générale » for an officer of the register, D3 v225 7; the office's noun otherwise). */
export function cardValue(field: PersonField, value: string, w: Words, officer?: Officer): string {
  if (DATES.includes(field)) return w.date(value)
  if (PLACES.includes(field))
    return value
      .split(/,\s*/)
      .map((c) => countryName(c, w))
      .join(', ')
  if (field === 'entity_function' && OFFICES.includes(value)) {
    const titled = officer?.role === value ? officeWords(officer, w) : ''
    return titled
      ? `${titled.charAt(0).toLocaleUpperCase(w.locale)}${titled.slice(1)}`
      : w.say(`bo.pr.office.${value}`)
  }
  return value
}

/** « sa carte d'identité »: the identity document written on the card. */
const pieceWords = (card: ReportCard | undefined, w: Words) =>
  w.say(
    `bo.pr.piece.${card?.piece && PIECES.includes(card.piece.type) ? card.piece.type : 'other'}`,
  )

/** « Lu sur sa carte d'identité, pièce acceptée le … », « Lu au registre des sociétés ». */
function sourceLine(
  source: CardSource,
  card: ReportCard | undefined,
  w: Words,
  registerAt?: string | null,
) {
  // No piece on the card nor on the file (D3 v225 3): « Déclaré par l'équipe, sans pièce ».
  if (source === 'team' && card && !card.piece && card.pieces.length === 0)
    return w.say('bo.pr.source.team.nopiece')
  // The register's reading, dated once consulted (D3 v225 7).
  if (source === 'register' && registerAt)
    return w.say('bo.pr.source.register.at', { date: w.date(registerAt) })
  if (source !== 'document') return w.say(`bo.pr.source.${source}`)
  const piece = pieceWords(card, w)
  return card?.piece?.acceptedAt
    ? w.say('bo.pr.source.document.at', { piece, date: w.date(card.piece.acceptedAt) })
    : w.say('bo.pr.source.document', { piece })
}

/** State 4's « Sur la fiche »: « Carte d'identité, valable jusqu'au … », « Pièce acceptée le … ». */
function DocumentLine({
  card,
  officer,
  w,
}: {
  card: ReportCard | undefined
  officer?: Officer
  w: Words
}) {
  const piece = card?.piece
  const expires = card?.fields.find((f) => f.field === 'id_expires_on')?.value
  const name = piece && w.say(`bo.pr.doc.${PIECES.includes(piece.type) ? piece.type : 'other'}`)
  return (
    <>
      <dt>{w.say('bo.pr.card')}</dt>
      <dd>
        {!name ? (
          <span className="iv-muted">{w.say('bo.pr.doc.none')}</span>
        ) : expires ? (
          w.say('bo.pr.doc.valid', { piece: name, date: w.date(expires) })
        ) : (
          name
        )}
        {!name ? (
          // Where the card was read (D3 v225 5); a card the team declared is not drawn: no line.
          card?.identity === 'register' ? (
            <span className="bo-sub">
              {officeWords(officer, w)
                ? w.say('bo.pr.doc.register.office', { office: officeWords(officer, w) })
                : w.say('bo.pr.doc.register')}
            </span>
          ) : (
            !card?.identity && <span className="bo-sub">{w.say('bo.pr.source.none')}</span>
          )
        ) : (
          piece?.acceptedAt && (
            <span className="bo-sub">
              {w.say('bo.pr.doc.accepted', { date: w.date(piece.acceptedAt) })}
            </span>
          )
        )}
      </dd>
    </>
  )
}

/** The one field the report bears on, when it names one or its information has one. */
const oneField = (report: RegistryReport) =>
  report.card?.fields.length === 1 ? report.card.fields[0] : undefined

/** The third gesture, named by the value's source (state 5); « Garder la valeur » without one,
 * and always for « Autre » (state 6); « Laisser non renseigné » when the card holds nothing of
 * the information (D3 v225 4 and 5). */
export type Gesture = CardSource | 'empty'
export function gestureOf(report: RegistryReport): Gesture {
  if (report.person?.info === 'other') return 'team'
  const fields = report.card?.fields ?? []
  if (fields.length > 0 && fields.every((f) => !f.value)) return 'empty'
  return oneField(report)?.source ?? 'team'
}

/** « 14/03/1962, sur sa carte d'identité acceptée le 04/11/2026. » (state 3): the identity
 * document by its kind, any other piece by its title. */
function keptWords(report: RegistryReport, w: Words) {
  const kept = report.personCorrection as NonNullable<RegistryReport['personCorrection']>
  const on = report.keptPiece
  const piece =
    on?.type && PIECES.includes(on.type)
      ? w.say(`bo.pr.piece.${on.type}`)
      : w.say('bo.pr.kept.titled', { title: kept.documentTitle ?? '' })
  const at = on?.acceptedAt ? w.say('bo.pr.kept.at', { date: w.date(on.acceptedAt) }) : ''
  return kept.value
    ? w.say('bo.pr.kept.on', { value: cardValue(kept.field, kept.value, w), piece, at })
    : w.say('bo.pr.kept.piece', { piece, at })
}

/**
 * « Demander une pièce » on a person's card (D3 v221 state 4): a piece in the person's name; an
 * identity document is the people's item, which `core` opens; « Autre », the piece one names.
 */
export function personRequestPoint(report: RegistryReport, say: Words['say']) {
  const person = report.person as NonNullable<RegistryReport['person']>
  return {
    id: report.id,
    field: 'registryReportId' as const,
    subject:
      person.info === 'other' ? null : say(`bo.pr.ask.${person.info}`, { name: person.name ?? '' }),
    kind:
      person.info === 'identity' || person.info === 'document'
        ? 'people_identity_documents'
        : undefined,
    person: true,
  }
}

/**
 * The toast after a gesture on a person's card (D3 v225 8): « Signalement clos. » « Hugues
 * Montclar, date de naissance corrigée. »; « Pièce demandée. » « Hugues Montclar : une pièce
 * d'identité en cours de validité. ». No banner.
 */
export function personToast(
  report: RegistryReport | undefined,
  kind: string | undefined,
  w: Words,
): { title: string; text: string } | null {
  const person = report?.person
  if (!report || !person) return null
  const { say, locale } = w
  const name = person.name ?? ''
  // The toast says what the point now shows, never a gesture it did not take.
  if (kind === 'asked' && (report.state !== 'open' || !report.request)) return null
  if (kind !== 'asked' && (report.state === 'open' || !report.closed)) return null
  if (kind === 'corrected' && report.state !== 'corrected') return null
  if ((kind === 'retained' || kind === 'empty') && report.state !== 'retained') return null
  if (kind === 'asked') {
    const subject = report.request?.subject ?? ''
    const piece =
      person.info === 'other'
        ? `${subject.charAt(0).toLocaleLowerCase(locale)}${subject.slice(1)}`.replace(/\.$/, '')
        : say(`bo.pr.toast.asked.${person.info}`)
    return { title: say('bo.pr.toast.asked'), text: say('bo.pr.toast.piece', { name, piece }) }
  }
  if (kind === 'corrected') {
    const field = report.personCorrection?.field
    return {
      title: say('bo.pr.toast.closed'),
      text: say(field ? `bo.pr.toast.corrected.${field}` : 'bo.pr.toast.corrected', { name }),
    }
  }
  if (kind === 'retained' || kind === 'empty')
    return { title: say('bo.pr.toast.closed'), text: say(`bo.pr.toast.${kind}`, { name }) }
  return null
}

/** The fields « Corriger à la main » may set: a piece's number or end of validity only on an
 * identity document written on the card (`core` refuses it otherwise). */
export const correctable = (card: ReportCard | undefined) =>
  (card?.fields ?? []).filter(
    (f) => card?.piece || (f.field !== 'id_number' && f.field !== 'id_expires_on'),
  )

/** « Identité : date de naissance », « Pièce d'identité », « Fonction »: only Identité names
 * its field (D3 v221, note point 2). */
function infoWords(report: RegistryReport, w: Words) {
  const person = report.person as NonNullable<RegistryReport['person']>
  const info = w.say(`bo.pr.info.${person.info}`)
  return person.field && person.info === 'identity'
    ? w.say('bo.pr.info.with', { info, field: w.say(`bo.pr.field.${person.field}`) })
    : info
}

/** The point of a report on a person's card (D3 v221 states 1, 3, 4 and 5). */
export function PersonReportItem({
  report,
  fileId,
  entity,
  decidable,
  inGraph,
  seen,
  officer,
  registerAt,
  w,
}: {
  report: RegistryReport
  fileId: string
  entity: string
  /** Compliance, the file in review: the gestures are offered (#897). */
  decidable: boolean
  /** The person is a node of block 1: « Personne » opens their box there. */
  inGraph: boolean
  /** Elsewhere, where they appear (D3 v225 7): block 4, or the register's officers above. */
  seen?: 'powers' | 'register'
  /** Among the register's officers: her office in her words (D3 v225 5 and 7). */
  officer?: Officer
  /** When the registers were consulted: « Lu au registre des sociétés le … ». */
  registerAt?: string | null
  w: Words
}) {
  const { say } = w
  const person = report.person as NonNullable<RegistryReport['person']>
  const base = `/conformite/entites/${fileId}`
  const name = person.name ?? ''
  const title = say('bo.pr.title', { name })
  if (report.state !== 'open' && report.closed) {
    const kept = report.personCorrection
    return (
      <li className="iv-point iv-point--resolved" id={reportAnchor(report.id)}>
        <p className="iv-point__title">
          <Icon name="check-circle" />
          <span>
            <b>{title}</b>
            {say(
              `bo.pr.closed.${report.state === 'corrected' ? 'corrected' : report.leftEmpty ? 'empty' : 'retained'}`,
              {
                name: whoOf(report.closed.by, report.closed.name, w),
                date: w.date(report.closed.at),
              },
            )}
          </span>
        </p>
        <div className="iv-point__answer">
          {report.state === 'corrected' && !kept ? (
            // Replaced since by a newer reading: `core` keeps no value (D3 v225 2).
            <>
              {say('bo.pr.changed')}{' '}
              {inGraph ? (
                <Link
                  className="iv-link"
                  href={`${base}?personne=${encodeURIComponent(person.id)}#bo42-s1`}
                >
                  {say('bo.pr.changed.see', { name })}
                </Link>
              ) : (
                say('bo.pr.changed.see', { name })
              )}
              {say('bo.pr.changed.end')}
              <small>
                {say('bo.reg.report.reported.by', {
                  name: report.by.name ?? '',
                  date: w.date(report.at),
                })}
              </small>
            </>
          ) : report.state === 'corrected' && kept ? (
            <>
              <b>{say(`bo.pr.kept.${kept.field}`)}</b>
              {keptWords(report, w)}
              <small>
                {say('bo.reg.report.reported.by', {
                  name: report.by.name ?? '',
                  date: w.date(report.at),
                })}
              </small>
            </>
          ) : (
            <>
              <b>{say('bo.reg.report.answer')}</b>
              {say('bo.reg.quoted', { text: report.answer ?? '' })}
              <small>{say('bo.reg.reason.by', { name: short(report.closed.name ?? '') })}</small>
            </>
          )}
        </div>
      </li>
    )
  }
  const field = person.info === 'document' ? undefined : oneField(report)
  return (
    <li className="iv-point" id={reportAnchor(report.id)}>
      <h4 className="iv-point__title">{title}</h4>
      <dl className="iv-kv">
        <dt>{say('bo.pr.person')}</dt>
        <dd>
          {inGraph ? (
            <Link
              className="iv-link"
              href={`${base}?personne=${encodeURIComponent(person.id)}#bo42-s1`}
            >
              {name}
            </Link>
          ) : (
            <>
              {name}
              <span className="bo-sub">
                {say('bo.pr.notgraph')}
                {seen && <> {say(`bo.pr.notgraph.${seen}`)}</>}
              </span>
            </>
          )}
        </dd>
        <dt>{say('bo.pr.info')}</dt>
        <dd>{infoWords(report, w)}</dd>
        {field && (
          <>
            <dt>{say('bo.pr.card')}</dt>
            <dd>
              {field.value ? (
                cardValue(field.field, field.value, w, officer)
              ) : (
                <span className="iv-muted">{say('bo.pr.card.none')}</span>
              )}
              <span className="bo-sub">
                {field.source
                  ? sourceLine(field.source, report.card, w, registerAt)
                  : say('bo.pr.source.none')}
              </span>
            </dd>
          </>
        )}
        {person.info === 'document' && <DocumentLine card={report.card} officer={officer} w={w} />}
        <dt>{say('bo.reg.report.text')}</dt>
        <dd>{say('bo.reg.quoted', { text: report.text })}</dd>
        <dt>{say('bo.reg.report.by')}</dt>
        <dd>
          <ReportSender report={report} entity={entity} w={w} />
        </dd>
      </dl>
      <ReportPiece report={report} w={w} />
      <ReportAsked report={report} fileId={fileId} w={w} />
      {decidable && (
        <div className="iv-point__actions">
          {correctable(report.card).length > 0 && (
            <Link
              className="iv-button iv-button--primary iv-button--sm"
              href={`${base}?signalement=${report.id}&geste=corriger`}
              scroll={false}
            >
              {say('bo.reg.report.correct')}
            </Link>
          )}
          <Link
            className="iv-button iv-button--secondary iv-button--sm"
            href={`/conformite/dossiers/${fileId}/demande?signalement=${report.id}`}
          >
            {say('bo.reg.report.ask')}
          </Link>
          {report.card && (
            <Link
              className="iv-button iv-button--secondary iv-button--sm"
              href={`${base}?signalement=${report.id}&geste=registre`}
              scroll={false}
            >
              {say(`bo.pr.gesture.${gestureOf(report)}`)}
            </Link>
          )}
        </div>
      )}
    </li>
  )
}

/** The panel's « Sur la fiche » of one field: « 14/03/1961, lu sur sa carte d'identité ». */
function onCard(
  f: ReportCard['fields'][number],
  card: ReportCard,
  w: Words,
  officer?: Officer,
): string | null {
  if (!f.value) return null
  const value = cardValue(f.field, f.value, w, officer)
  if (!f.source) return value
  const source =
    f.source === 'document'
      ? w.say('bo.pr.from.document', { piece: pieceWords(card, w) })
      : w.say(`bo.pr.from.${f.source}`)
  return w.say('bo.pr.panel.card', { value, source })
}

/** A refusal of `core` under the panel's fields: `invalid.{field|value|documentId|answer}.{code}`;
 * the panel stays open (D3 v225 8). */
export function personErrors(error: string | undefined, w: Words) {
  const m = error ? /^invalid\.(field|value|documentId|answer)\.(.+)$/.exec(error) : null
  if (!m) return {}
  if (m[1] === 'answer')
    return { answer: w.say(`bo.pr.error.answer.${m[2]}`) || w.say('bo.pr.error.answer.required') }
  if (m[1] === 'field')
    return { field: w.say(`bo.pr.error.field.${m[2]}`) || w.say('bo.pr.error.field') }
  if (m[1] === 'documentId') return { piece: w.say('bo.reg.report.error.documentId') }
  return {
    value: w.say(`bo.pr.error.value.${m[2]}`) || w.say('bo.pr.error.value.invalid'),
  }
}

/**
 * « Corriger à la main » and the third gesture on a person's card (D3 v221 states 3 and 5), by
 * the page's address, as the register's panels.
 */
export function PersonReportPanels({
  report,
  gesture,
  fileId,
  error,
  officer,
  w,
}: {
  /** An open report on a person's card, compliance's, the file in review. */
  report: RegistryReport
  gesture: 'corriger' | 'registre'
  fileId: string
  error?: string
  officer?: Officer
  w: Words
}) {
  const { say, locale } = w
  const card = report.card
  if (!card || !report.person) return null
  const base = `/conformite/entites/${fileId}`
  const field = oneField(report)
  const sub = say('bo.pr.panel.sub', {
    name: report.person.name ?? '',
    field: field
      ? say(`bo.pr.field.${field.field}`)
      : say(`bo.pr.info.${report.person.info}`).toLocaleLowerCase(locale),
  })
  const team = say('bo.reg.quoted', { text: report.text })
  if (gesture === 'registre') {
    // An empty field says so (D3 v225 4: « Sur la fiche : Non renseigné »).
    const value = field ? (onCard(field, card, w, officer) ?? say('bo.pr.card.none')) : null
    return (
      <UrlPanel
        close={base}
        title={say(`bo.pr.gesture.${gestureOf(report)}`)}
        sub={sub}
        form="bo42-retain"
        submit={say(gestureOf(report) === 'empty' ? 'bo.pr.gesture.empty' : 'bo.pr.panel.keep')}
        needs={['answer']}
        clear
        locale={locale}
      >
        <form id="bo42-retain" action={registryReportAction} className="bo-stack bo-stack--lg">
          <input type="hidden" name="file" value={fileId} />
          <input type="hidden" name="action" value="retain_registry" />
          <input type="hidden" name="reportId" value={report.id} />
          <input type="hidden" name="person" value="1" />
          <input type="hidden" name="gesture" value={gestureOf(report)} />
          <dl className="iv-kv iv-kv--stacked">
            {value && (
              <>
                <dt>{say('bo.pr.card')}</dt>
                <dd>{value}</dd>
              </>
            )}
            <dt>{say('bo.pr.panel.team')}</dt>
            <dd>{team}</dd>
          </dl>
          <TextArea
            name="answer"
            label={say('bo.reg.report.answer')}
            help={say('bo.pr.panel.answer.help')}
            error={personErrors(error, w).answer}
            required
            maxLength={2000}
            locale={locale}
          />
        </form>
      </UrlPanel>
    )
  }
  const names = locale === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const countries = COUNTRIES.map((c) => ({ value: c.iso2, label: names?.of(c.iso2) ?? c.name }))
  const open = correctable(card)
  if (open.length === 0) return null
  const fields: CorrectField[] = open.map((f) => {
    const named = say(`bo.pr.field.${f.field}`)
    return {
      field: f.field,
      name: `${named.charAt(0).toLocaleUpperCase(locale)}${named.slice(1)}`,
      label: say(`bo.pr.kept.${f.field}`),
      card: onCard(f, card, w, officer),
      kind: DATES.includes(f.field) ? 'date' : PLACES.includes(f.field) ? 'country' : 'text',
      maxLength: f.field === 'birth_place' ? 100 : 300,
    }
  })
  const options = card.pieces.map((p) => ({
    value: p.id,
    label: p.acceptedAt
      ? say('bo.pr.panel.piece.accepted', { title: p.title, date: w.date(p.acceptedAt) })
      : p.title,
  }))
  // No piece to rest on (D3 v225 3): the reason, « Corriger » held, « Demander une pièce » beside.
  const none = options.length === 0
  return (
    <UrlPanel
      close={base}
      title={say('bo.reg.report.correct')}
      sub={sub}
      form="bo42-correct"
      submit={say('bo.reg.report.panel.correct')}
      between={
        none ? (
          <ButtonLink
            as={Link}
            variant="secondary"
            href={`/conformite/dossiers/${fileId}/demande?signalement=${report.id}`}
          >
            {say('bo.reg.report.ask')}
          </ButtonLink>
        ) : undefined
      }
      reason={none ? say('bo.pr.panel.nopiece.title') : undefined}
      needs={[...(fields.length > 1 ? ['field'] : []), 'value', 'documentId']}
      hold={none}
      clear
      locale={locale}
    >
      {none ? (
        <div className="bo-stack bo-stack--lg">
          <dl className="iv-kv iv-kv--stacked">
            {fields.length === 1 && fields[0]?.card && (
              <>
                <dt>{say('bo.pr.card')}</dt>
                <dd>{fields[0].card}</dd>
              </>
            )}
            <dt>{say('bo.pr.panel.team')}</dt>
            <dd>{team}</dd>
          </dl>
          <StatusBanner
            tone="warning"
            role="note"
            title={say('bo.pr.panel.nopiece.title')}
            locale={locale}
          >
            {' '}
            {say('bo.pr.panel.nopiece')}
          </StatusBanner>
        </div>
      ) : (
        <PersonCorrectForm
          fileId={fileId}
          reportId={report.id}
          fields={fields}
          options={options}
          countries={countries}
          words={{
            which: say('bo.pr.panel.which'),
            choose: say('bo.compose.choose'),
            card: say('bo.pr.card'),
            team: say('bo.pr.panel.team'),
            piece: say('bo.reg.report.panel.piece'),
            pieceHelp: say('bo.pr.panel.piece.help'),
            dateHelp: say('bo.pr.panel.date.help'),
          }}
          errors={personErrors(error, w)}
          team={team}
          locale={locale}
          after={
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.pr.panel.note')}</span>
            </p>
          }
        />
      )}
    </UrlPanel>
  )
}

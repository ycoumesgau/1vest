import { t } from '@1vest/i18n'
import { PageCrumb, PageTitle } from '@1vest/portal/client'
import {
  Age,
  Badge,
  ButtonLink,
  DataTable,
  EmptyState,
  KeyValue,
  List,
  ListItem,
  Note,
  ofName as ofClient,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import type { ReactNode } from 'react'
import { AidIdentity } from '../../../../components/aid-identity'
import { AidPanel } from '../../../../components/aid-panel'
import { AidResidence } from '../../../../components/aid-residence'
import { AidReview } from '../../../../components/aid-review'
import { AidSentToast } from '../../../../components/aid-toast'
import {
  CompanyReportPanel,
  companyReviews,
  reportRows,
} from '../../../../components/company-report/panel'
import { ScopeSwitch } from '../../../../components/scope'
import {
  CallClient,
  ContactClient,
  DueFilter,
  InviteClient,
  RemindButton,
  RemindFeedback,
} from '../../../../components/updates'
import {
  AID_PARAM,
  AIDED_PARAM,
  aidKindOf,
  aidsInPanel,
  FAILED_PARAM,
  identityAidOf,
  reviewCards,
  SENT_PARAM,
} from '../../../../lib/aid'
import {
  type CompanyRefusal,
  companyCards,
  companyRefusal,
  draftChanges,
  REFUSED_STEP,
} from '../../../../lib/aid-company'
import { readStateOf } from '../../../../lib/aid-identity'
import { residenceStateOf } from '../../../../lib/aid-residence'
import { companyDraftOf } from '../../../../lib/company-extract'
import {
  askedCompanies,
  listedReport,
  mineFirst,
  reportHref,
} from '../../../../lib/company-reports'
import { partner, type UpdateDue } from '../../../../lib/core'
import { SCOPE_PARAM, scopeOf } from '../../../../lib/dashboard'
import { frenchDay, parisDay } from '../../../../lib/file-blocks'
import { clock, counted, day, say } from '../../../../lib/format'
import { countryEntries } from '../../../../lib/places'
import { session } from '../../../../lib/session'
import { callTexts, contactErrors, inviteTexts, nameOf } from '../../../../lib/update-texts'
import {
  actionsOf,
  clientHref,
  DUE_FILTERS,
  DUE_PARAM,
  dueFilterOf,
  dueOf,
  dueWord,
  followedByOf,
  heldNoteId,
  helpHref,
  linesOf,
  ofName,
  remindersOf,
  stepLabel,
  stepNote,
  stepOf,
  whatOf,
} from '../../../../lib/updates'
import { sendForConfirmation } from './actions'
import './updates.css'

/** PAR-26's own address, where a report's panel opens (D2 v219 2). */
const UPDATES_PAGE = '/clients/mises-a-jour'

/** Why the sending was refused, from `echec` (`closed.1jk`); a repeated parameter is an array. */
const text = (value: unknown) => (typeof value === 'string' && value ? value : null)
const failedOf = (value: unknown) =>
  typeof value === 'string' && value ? value.split('.')[0] : undefined

/**
 * PAR-26 « Mises à jour à obtenir » (D2 v173 `PAR-26`, `PAR-26-etats`, `PAR-26-suite`; partner
 * PRD PAR-26): the clients whose file falls due within 90 days or is due, by due date; each
 * line's step, its reminders, « Relancer » at most once in 48 hours per client, « Renvoyer
 * l'invitation » for a client who never signed in, « Appeler » when nobody can be reminded. Under
 * 600 px, one card per client (`PAR-26-suite` state 7).
 */
export default async function UpdatesDuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { me, locale, firmAdmin } = await session()
  const query = await searchParams
  const scope = scopeOf(query[SCOPE_PARAM], firmAdmin)
  const filter = dueFilterOf(query[DUE_PARAM])
  const [data, reportLines] = await Promise.all([
    partner.updatesDue({ scope }),
    // « Erreurs signalées dans un dossier de société » (D2 v219 2): the scope's reports, counted
    // apart: neither in the lead nor in the deadline filter (a report has no deadline).
    partner.companyReports(scope).catch(() => []),
  ])
  const reports = await companyReviews(
    askedCompanies(
      reportLines.map((r) => r.holderId),
      query,
    ),
  )
  const panelRows = await reportRows(reports, query, me.user.id, locale)
  const reportBox =
    reportLines.length > 0 ? (
      <section className="iv-box" aria-labelledby="updates-reports">
        <div className="iv-box__head">
          <h2 id="updates-reports" className="iv-box__title">
            {t('partner.cr.updates.title', locale)}
          </h2>
          <Badge tone="warning">{reportLines.length}</Badge>
        </div>
        <List>
          {mineFirst(reportLines).map((r) => {
            const line = listedReport(r, locale)
            const owner = (
              <span className={`iv-owner${r.assignee.mine ? ' iv-owner--me' : ''}`}>
                <span className="iv-sr">{t('partner.client.expected.owner', locale)}</span>
                {line.owner}
              </span>
            )
            return (
              <ListItem
                key={r.holderId}
                href={reportHref(UPDATES_PAGE, r.holderId)}
                linkAs={NextLink}
                icon="warning"
                title={line.title}
                // At 390 px the whole line opens the panel and the chip goes under the title
                // (D2 v219 7 b, v220 2); one copy is shown at a time, so read once.
                meta={
                  <>
                    <span className="par-cr-line__narrow">{owner}</span>
                    {line.meta}
                  </>
                }
                trail={
                  <span className="par-cr-line__wide">
                    <span className="iv-button iv-button--secondary iv-button--sm">
                      {t('partner.cr.expected.open', locale)}
                    </span>
                    {owner}
                  </span>
                }
              />
            )
          })}
        </List>
      </section>
    ) : null
  const reportPanel = (
    <CompanyReportPanel
      rows={panelRows}
      reviews={reports}
      page={UPDATES_PAGE}
      asked={query}
      me={me.user.id}
      locale={locale}
    />
  )
  const title = t('partner.updates.title', locale)
  const head = (
    <>
      <PageTitle title={title} />
      <PageCrumb
        items={[{ label: t('partner.updates.crumb', locale), href: '/clients' }]}
        current={title}
      />
    </>
  )
  if (!data) {
    return (
      <>
        {head}
        {reportBox}
        <EmptyState icon="warning" title={t('partner.not_found.title', locale)} headingLevel="h2" />
        {reportPanel}
      </>
    )
  }
  const now = new Date()
  const all = data.clients
  if (all.length === 0) {
    return (
      <div className="iv-vstack par-page par-updates">
        {head}
        {reportBox}
        <EmptyState box icon="check-circle" title={t('partner.updates.empty.title', locale)}>
          {t('partner.updates.empty.text', locale)}
        </EmptyState>
        {reportPanel}
      </div>
    )
  }
  const counts = {
    all: all.length,
    overdue: data.overdue,
    within30Days: data.within30Days,
    within90Days: data.within90Days,
  }
  const options = DUE_FILTERS.map((f) => ({
    value: dueWord[f],
    label: say(
      f === 'all'
        ? 'partner.updates.filter.all'
        : f === 'overdue'
          ? 'partner.updates.filter.overdue'
          : f === 'within30Days'
            ? 'partner.updates.filter.within30'
            : 'partner.updates.filter.within90',
      locale,
      { n: counts[f] },
    ),
  }))
  const adviserFemale = data.me.civility === 'Mme'
  const rows = linesOf(all, filter).map((line) => {
    const step = stepOf(line)
    return { line, step, actions: actionsOf(line, step, now) }
  })
  type Row = (typeof rows)[number]
  // The list as it stands, its filters kept: where the drawer opens and closes (D2 v173 3).
  const listHref = (extra: Record<string, string> = {}) => {
    const params = new URLSearchParams()
    for (const name of [SCOPE_PARAM, DUE_PARAM]) {
      const value = query[name]
      if (value) params.set(name, value)
    }
    for (const [k, v] of Object.entries(extra)) params.set(k, v)
    const search = params.toString()
    return `/clients/mises-a-jour${search ? `?${search}` : ''}`
  }
  // « Aider le client » opens the drawer; « Voir l'envoi » reopens it, to correct what the client
  // has not confirmed yet (D2 v173 `PAR-26-suite` state 2's table).
  const opensAid = (r: Row) => aidsInPanel(r.line) && r.actions.help !== null
  const AID_PANEL = 'updates-aid'
  // The line's « Aider le client »: the drawer over the list, or PAR-24's step (or « Voir l'envoi »).
  const helpLink = (r: Row) =>
    opensAid(r)
      ? {
          href: listHref({ [AID_PARAM]: r.line.holderId }),
          'aria-controls': AID_PANEL,
          'aria-expanded': query[AID_PARAM] === r.line.holderId,
          scroll: false,
        }
      : { href: helpHref(r.line, r.actions.help === 'view') }
  const sentId = query[SENT_PARAM]
  // Just reminded, or the proof joined, from the residence drawer (D2 v184 19 c, 19 d).
  const aidedId = query[AIDED_PARAM]
  const female = (line: UpdateDue) => line.civility === 'Mme'

  const client = (r: Row, card = false) => (
    <div className="iv-vstack par-updates__client">
      <NextLink
        className={card ? 'iv-link iv-t-headline' : 'iv-link iv-rowlink'}
        href={clientHref(r.line)}
      >
        {nameOf(r.line)}
      </NextLink>
      {r.line.holderType === 'legal_entity' && r.line.holderName && (
        <small>{say('partner.updates.for', locale, { name: r.line.holderName })}</small>
      )}
      {r.line.status === 'restricted' && (
        <Badge tone="error">{t('partner.updates.restricted', locale)}</Badge>
      )}
      {/* Just sent for confirmation from the drawer (D2 v173 `PAR-26-suite` state 1). */}
      {((sentId === r.line.holderId && r.line.sentToHolder) ||
        (aidedId === r.line.holderId && r.line.helped?.byMe)) && (
        <Badge tone="success">{t('partner.updates.aid.just_sent', locale)}</Badge>
      )}
      {/* « Suivi par … » under the name, in the Cabinet view (D2 v177 state 12). */}
      {!card && scope === 'firm' && r.line.notInvited && followedByOf(r.line, locale) && (
        <small>{followedByOf(r.line, locale)}</small>
      )}
      {/* The card's badge of a client never invited (D2 v175 state 10, v177 state 11). */}
      {card &&
        r.line.notInvited &&
        (r.line.notInvited.email ? (
          <Badge tone="plain">
            {t(
              female(r.line)
                ? 'partner.updates.badge.notinvited.f'
                : 'partner.updates.badge.notinvited',
              locale,
            )}
          </Badge>
        ) : r.line.remind?.call?.phone ? (
          <Badge tone="warning">{t('partner.updates.badge.noemail', locale)}</Badge>
        ) : (
          <Badge tone="warning">{t('partner.updates.badge.nocontact', locale)}</Badge>
        ))}
    </div>
  )
  const what = (r: Row, card = false) => {
    const due = dueOf(r.line, r.step, locale, card)
    return (
      <>
        {whatOf(r.line, locale)}
        <br />
        {due.tone ? (
          <Age level={due.tone} locale={locale}>
            {due.text}
          </Age>
        ) : (
          <small>{due.text}</small>
        )}
      </>
    )
  }
  const stepCell = (r: Row) => {
    const note = stepNote(r.line, r.step, locale, adviserFemale)
    // « Brouillon enregistré par vous le … » (D2 v184 18 f): the drawer kept, not sent.
    const draft =
      r.line.draft && !r.line.sentToHolder
        ? say(
            r.line.draft.byMe
              ? 'partner.aid.id.draft.mine'
              : r.line.draft.name
                ? 'partner.aid.id.draft.other'
                : 'partner.aid.id.draft.anyone',
            locale,
            { date: day(r.line.draft.at, locale), name: r.line.draft.name ?? '' },
          )
        : null
    return (
      <>
        {stepLabel(r.line, r.step, locale)}
        {note && (
          <>
            <br />
            <small>{note}</small>
          </>
        )}
        {draft && (
          <>
            <br />
            <small>{draft}</small>
          </>
        )}
      </>
    )
  }
  const remindTexts = (r: Row) => {
    const name = nameOf(r.line)
    const invite = r.actions.remind === 'invite'
    return {
      label: say(invite ? 'partner.updates.invite' : 'partner.updates.remind', locale, { name }),
      heldNote: r.actions.heldUntil
        ? say('partner.updates.remind.from', locale, {
            date: day(r.actions.heldUntil, locale),
            time: clock(r.actions.heldUntil, locale),
          })
        : null,
      sent: {
        title: say('partner.updates.sent.title', locale, { name }),
        next: t('partner.updates.sent.next', locale),
      },
      resent: {
        title: say('partner.updates.resent.title', locale, { name }),
        next: t('partner.updates.resent.next', locale),
      },
      later: say(female(r.line) ? 'partner.updates.later.f' : 'partner.updates.later', locale, {
        name,
      }),
      failed: t('partner.updates.failed', locale),
      preview: {
        below: t('partner.updates.sent.email', locale),
        label: t('partner.updates.preview.label', locale),
        title: t('partner.updates.preview.title', locale),
        badge: t('partner.updates.preview.badge', locale),
        from: t('partner.updates.preview.from', locale),
        subject: t('partner.updates.preview.subject', locale),
      },
    }
  }
  const errors = (r: Row) => contactErrors(r.actions.remind === 'inviteFirst', locale)
  const contactTexts = (r: Row) => {
    const name = nameOf(r.line)
    const both = r.actions.remind === 'addContact'
    return {
      label: t(both ? 'partner.updates.nocontact.add' : 'partner.updates.noemail.add', locale),
      title: say(
        both ? 'partner.updates.contact.title.both' : 'partner.updates.contact.title.email',
        locale,
        { name, of: ofName(name) },
      ),
      intro: t(
        female(r.line) ? 'partner.updates.contact.intro.f' : 'partner.updates.contact.intro',
        locale,
      ),
      email: {
        label: t('partner.updates.contact.email', locale),
        help: t('partner.updates.contact.email.help', locale),
      },
      phone: both ? { label: t('partner.updates.contact.phone', locale) } : null,
      cancel: t('partner.updates.contact.cancel', locale),
      save: t(
        both ? 'partner.updates.contact.save.both' : 'partner.updates.contact.save.email',
        locale,
      ),
      saved: say('partner.updates.contact.saved.email', locale, { name, of: ofName(name) }),
      invite: t('partner.updates.contact.invite', locale),
      errors: errors(r),
    }
  }
  /**
   * No account, no e-mail (D2 v177 states 11, 12): « Appeler … » (with a phone), « Ajouter son
   * e-mail », « Aider le client », the phone under them; with neither e-mail nor phone, « Ajouter
   * ses coordonnées » and « Aider le client », nothing to reach the client with.
   */
  const noAccount = (r: Row, card: boolean) => {
    const name = nameOf(r.line)
    const phone = r.line.remind?.call?.phone ?? null
    const size = card ? undefined : 'sm'
    const both = r.actions.remind === 'addContact'
    return (
      <>
        <div className="par-updates__actions">
          {phone && !both && (
            <ButtonLink
              variant="primary"
              size={size}
              block={card}
              icon="call"
              className="par-nowrap"
              href={`tel:${phone.replace(/\s/g, '')}`}
            >
              {say('partner.updates.call', locale, { name })}
            </ButtonLink>
          )}
          <ContactClient
            holderId={r.line.holderId}
            texts={contactTexts(r)}
            block={card}
            primary={both}
            locale={locale}
          />
          {r.actions.help && (
            <ButtonLink
              as={NextLink}
              variant="secondary"
              size={size}
              block={card}
              className="par-nowrap"
              {...helpLink(r)}
            >
              {t('partner.updates.help', locale)}
            </ButtonLink>
          )}
        </div>
        {!card && phone && !both && <small className="par-updates__phone">{phone}</small>}
      </>
    )
  }
  const actions = (r: Row, card = false): ReactNode => {
    if (!r.actions.remind && !r.actions.help) {
      return <p className="iv-t-footnote iv-muted">{t('partner.updates.noaction', locale)}</p>
    }
    const help = r.actions.help && (
      <ButtonLink
        key="help"
        as={NextLink}
        variant="primary"
        size={card ? undefined : 'sm'}
        block={card}
        className="par-nowrap"
        {...helpLink(r)}
      >
        {t(r.actions.help === 'view' ? 'partner.updates.view' : 'partner.updates.help', locale)}
      </ButtonLink>
    )
    if (r.actions.remind === 'callNoEmail' || r.actions.remind === 'addContact') {
      return noAccount(r, card)
    }
    const remind =
      r.actions.remind === 'inviteFirst' ? (
        <InviteClient
          key="invite"
          holderId={r.line.holderId}
          texts={inviteTexts(r.line, me.user.displayName, locale)}
          block={card}
          locale={locale}
        />
      ) : r.actions.remind === 'call' ? (
        <CallClient key="call" texts={callTexts(r.line, locale)} block={card} locale={locale} />
      ) : r.actions.remind ? (
        <RemindButton
          key="remind"
          holderId={r.line.holderId}
          texts={remindTexts(r)}
          noteId={heldNoteId(r.line.holderId, card)}
          block={card}
          locale={locale}
        />
      ) : null
    // The table reads « Relancer » then « Aider le client »; a card puts the primary first.
    const held = remindTexts(r).heldNote
    // « Possible à partir du … » under the line's buttons (`PAR-26`, « w48 »).
    return (
      <>
        <div className="par-updates__actions">{card ? [help, remind] : [remind, help]}</div>
        {r.actions.remind !== 'call' && held && (
          <small id={heldNoteId(r.line.holderId, card)} className="par-updates__held">
            {held}
          </small>
        )}
      </>
    )
  }

  // « Aider le client » open on a line of the list (D2 v173 `PAR-26-suite` states 3 and 8).
  const aidIndex = rows.findIndex((r) => r.line.holderId === query[AID_PARAM] && opensAid(r))
  const aidRow = aidIndex >= 0 ? rows[aidIndex] : undefined
  // A file `core` cannot give opens the drawer all the same, saying so, with nothing to send.
  const aidKind = aidRow ? aidKindOf(aidRow.line) : null
  // The residence drawer reads nothing of the file but the line's declared change.
  const aidFile =
    aidRow && aidKind !== 'residence'
      ? await partner.file(aidRow.line.fileId).catch(() => null)
      : null
  // The identity drawer reopens as the adviser saved it (18 f); with no draft of theirs, empty. A
  // colleague's draft holds pieces only its adviser may send or withdraw: it is named on the
  // line, not reopened.
  // The line names the latest draft of any kind: the drawer's own is reopened only if it is theirs.
  const fetched =
    aidRow && aidKind !== 'review' && aidRow.line.draft?.byMe
      ? await partner.aidDraft(aidRow.line.fileId, aidKind ?? 'identity').catch(() => null)
      : null
  const draftData =
    fetched?.status === 200 && fetched.body.savedBy?.me === true ? fetched.body.data : undefined
  // A company's drawer (20 b): the new extract its adviser kept from « Modifier », unsent.
  const companyDraft =
    aidRow?.line.holderType === 'legal_entity' && aidRow.line.draft?.byMe
      ? await partner
          .aidDraft(aidRow.line.fileId, 'identity')
          .then((d) =>
            d.status === 200 && d.body.savedBy?.me === true && d.body.savedAt
              ? { draft: companyDraftOf(d.body.data), savedAt: d.body.savedAt }
              : null,
          )
          .catch(() => null)
      : null
  // What the draft's values change from the file, and a presidency still to name (D2 v216 2 b).
  const draftNote = companyDraft?.draft
    ? await partner
        .registryCheck(aidRow?.line.fileId ?? '', {
          legalName: text(companyDraft.draft.extract.legalName),
          registrationNumber: text(companyDraft.draft.extract.registrationNumber),
          president: text(companyDraft.draft.extract.president),
        })
        .then((r) => (r.status === 200 ? r.body : null))
        .catch(() => null)
    : null
  const changes = draftChanges(draftNote)
  // A company's sending `core` refused (D2 v218 `PAR-26-kbis-suite` 9): the step at fault, held
  // until the fix, from what the draft still holds and not from the refusal alone. Another
  // company's extract is a fault whether or not a sending was tried (« Envoyer » would end in the
  // same 422); a presidency not named is v216's « À mettre à jour » until a sending was refused.
  const isCompany = aidRow?.line.holderType === 'legal_entity'
  const tried = isCompany ? companyRefusal(failedOf(query[FAILED_PARAM])) : null
  const refused: CompanyRefusal | null = !isCompany
    ? null
    : draftNote?.state === 'blocked'
      ? 'other_company'
      : tried === 'presidency' && changes.presidency
        ? 'presidency'
        : // No note to tell the fix from (no draft of the adviser's): `core`'s word stands.
          tried && !draftNote
          ? tried
          : null
  // The step opened from the drawer comes back to it with the refusal, so the fault stays.
  const aidBack = (holderId: string) =>
    listHref({ [AID_PARAM]: holderId, ...(refused ? { [FAILED_PARAM]: refused } : {}) })
  // Within 48 hours of a reminder (19 d): until when, and that reminder's day, 48 hours before:
  // the one that holds may be another file's, to the same person, which the line does not count.
  const heldOf = (line: UpdateDue) => {
    const until = line.remind?.nextAt
    return until && new Date(until).getTime() > now.getTime()
      ? { until, last: new Date(new Date(until).getTime() - 48 * 3_600_000).toISOString() }
      : null
  }
  const aid = aidRow
    ? {
        row: aidRow,
        index: aidIndex,
        name: nameOf(aidRow.line),
        identity:
          aidKind === 'identity' && aidFile
            ? {
                ...identityAidOf(aidFile, locale),
                initial: draftData ? readStateOf(draftData) : null,
              }
            : null,
        residence:
          aidKind === 'residence' && aidRow.line.change
            ? {
                initial: draftData ? residenceStateOf(draftData) : null,
                // D1 asks no day of the move: the day she declared it (D2 v191).
                declared: {
                  country: aidRow.line.change.residenceCountry,
                  on: aidRow.line.change.declaredOn,
                },
                held: heldOf(aidRow.line),
              }
            : null,
        cards: !aidFile
          ? null
          : aidRow.line.holderType === 'legal_entity' && aidRow.line.client
            ? companyCards(
                aidFile,
                {
                  clientId: aidRow.line.client.personId,
                  companyId: aidRow.line.holderId,
                  representative: nameOf(aidRow.line),
                  me: me.user.id,
                  back: aidBack(aidRow.line.holderId),
                  today: parisDay(now),
                  draft: companyDraft?.draft
                    ? {
                        on: companyDraft.draft.extract.on,
                        source:
                          typeof companyDraft.draft.extract.source === 'string'
                            ? companyDraft.draft.extract.source
                            : null,
                        savedAt: companyDraft.savedAt,
                        ...changes,
                      }
                    : null,
                  refused,
                },
                locale,
              )
            : reviewCards(
                aidFile,
                { name: nameOf(aidRow.line), female: female(aidRow.line) },
                me.user.id,
                countryEntries(locale),
                listHref({ [AID_PARAM]: aidRow.line.holderId }),
                aidRow.line.holderId,
                locale,
              ),
      }
    : null
  // The nearest line before or after that opens the drawer too, named; else none.
  const neighbour = (from: number, step: -1 | 1, key: 'previous' | 'next') => {
    let i = from + step
    while (rows[i] && !opensAid(rows[i] as Row)) i += step
    const r = rows[i]
    return r
      ? {
          label: say(`partner.updates.aid.${key}.named`, locale, { name: nameOf(r.line) }),
          href: listHref({ [AID_PARAM]: r.line.holderId }),
        }
      : { label: t(`partner.updates.aid.${key}`, locale), href: null }
  }
  // A company's review (D2 v181 state 5, v184 20 b): « Santerre Participations SAS · revue du
  // dossier de la holding », its day in the banner.
  const aidSub = aid
    ? aid.row.line.holderType === 'legal_entity' &&
      aid.row.line.restriction &&
      aid.row.line.holderName
      ? say('partner.updates.aid.sub.company', locale, { company: aid.row.line.holderName })
      : say('partner.updates.aid.sub', locale, {
          what: whatOf(aid.row.line, locale),
          date: aid.row.line.dueOn ? day(aid.row.line.dueOn, locale) : '',
        })
    : ''
  const position = aid
    ? say('partner.updates.aid.position', locale, { n: aid.index + 1, total: rows.length })
    : ''
  const sent = rows.find((r) => r.line.holderId === sentId && r.line.sentToHolder)
  const aided = rows.find((r) => r.line.holderId === aidedId && r.line.helped?.byMe)
  // « Rappel envoyé à … » (19 c), « Justificatif joint au dossier de … » (19 d).
  const aidedText = (line: UpdateDue) => {
    const name = nameOf(line)
    const next = line.remind?.nextAt
    switch (line.helped?.kind) {
      case 'proof':
        // « d’Albane Ravier », « de Julien Morel ».
        return say('partner.aid.res.toast.proof', locale, { of: ofClient(name, locale) })
      case 'reminder':
        return say('partner.aid.res.toast.reminder', locale, {
          name,
          date: next ? day(next, locale) : '',
          time: next ? clock(next, locale) : '',
        })
      default:
        return say('partner.aid.res.toast.proof_reminder', locale, { name })
    }
  }
  return (
    <div className="iv-vstack par-page par-updates">
      {head}
      <p className="iv-t-body iv-muted par-updates__lead">
        {counted('partner.updates.lead', all.length, locale)}
      </p>
      <p className="iv-t-footnote iv-muted par-updates__lead--short">
        {counted('partner.updates.lead.short', all.length, locale)}
      </p>
      {/* « Mes clients », « Cabinet » for whoever reads the firm (D2 v177 state 12). */}
      {firmAdmin && (
        <div className="par-updates__scope">
          <ScopeSwitch
            value={scope}
            label={t('partner.dashboard.scope', locale)}
            mine={t('partner.dashboard.scope.mine', locale)}
            firm={t('partner.dashboard.scope.firm', locale)}
          />
        </div>
      )}
      {reportBox}
      <DueFilter
        label={t('partner.updates.filter', locale)}
        value={dueWord[filter]}
        options={options}
        param={DUE_PARAM}
        locale={locale}
      />
      <RemindFeedback locale={locale}>
        {rows.length === 0 ? (
          <EmptyState box icon="check-circle" title={t('partner.updates.empty.filter', locale)} />
        ) : (
          <>
            <DataTable
              id="updates-table"
              caption={t('partner.updates.caption', locale)}
              hideCaption
              rowLink
              className="par-updates__table"
              rows={rows}
              rowKey={(r) => r.line.fileId}
              {...(aid ? { open: aid.row.line.fileId } : {})}
              columns={[
                {
                  key: 'client',
                  header: t('partner.updates.col.client', locale),
                  cell: (r) => client(r),
                },
                {
                  key: 'what',
                  header: t('partner.updates.col.what', locale),
                  cell: (r) => what(r),
                },
                {
                  key: 'reminders',
                  header: t('partner.updates.col.reminders', locale),
                  cell: (r) => {
                    const rem = remindersOf(r.line, locale)
                    return rem.count ? (
                      <>
                        {rem.count}
                        <br />
                        <small>{rem.note}</small>
                      </>
                    ) : (
                      rem.inline
                    )
                  },
                },
                {
                  key: 'step',
                  header: t('partner.updates.col.step', locale),
                  cell: (r) => stepCell(r),
                },
                {
                  key: 'actions',
                  header: t('partner.updates.col.actions', locale),
                  cell: (r) => actions(r),
                },
              ]}
              locale={locale}
            />
            <ul className="par-updates__cards">
              {rows.map((r) => (
                <li key={r.line.fileId} className="iv-box par-updates__card">
                  {client(r, true)}
                  <KeyValue
                    className="par-updates__kv"
                    items={[
                      {
                        key: 'what',
                        label: t('partner.updates.col.what', locale),
                        value: what(r, true),
                      },
                      {
                        key: 'step',
                        label: t('partner.updates.col.step', locale),
                        value: stepCell(r),
                      },
                      {
                        key: 'reminders',
                        label: t('partner.updates.col.reminders', locale),
                        value: remindersOf(r.line, locale).inline,
                      },
                      // No account, no e-mail: the number « Appeler … » dials (D2 v175 state 11).
                      ...(r.actions.remind === 'callNoEmail' && r.line.remind?.call?.phone
                        ? [
                            {
                              key: 'phone',
                              label: t('partner.updates.cannot.phone', locale),
                              value: r.line.remind.call.phone,
                            },
                          ]
                        : []),
                    ]}
                  />
                  {(r.actions.remind || r.actions.help) && actions(r, true)}
                </li>
              ))}
            </ul>
          </>
        )}
      </RemindFeedback>
      <Note>{t('partner.updates.note', locale)}</Note>
      {aid?.identity && (
        <AidIdentity
          // A client of their own: what the drawer held for the last one goes with it.
          key={aid.row.line.holderId}
          panel={{
            id: AID_PANEL,
            row: aid.row.line.fileId,
            close: listHref(),
            title: say('partner.updates.aid.title', locale, { name: aid.name }),
            sub: aidSub,
            position,
            nav: say('partner.updates.aid.nav', locale, { sub: aidSub, position }),
            previous: neighbour(aid.index, -1, 'previous'),
            next: neighbour(aid.index, 1, 'next'),
            keysLabel: t('partner.updates.aid.keys', locale),
            submit: say('partner.updates.aid.send', locale, { name: aid.name }),
            cancel: t('partner.updates.aid.cancel', locale),
            locale,
          }}
          holderId={aid.row.line.holderId}
          fileId={aid.row.line.fileId}
          name={aid.name}
          female={female(aid.row.line)}
          initial={aid.identity.initial}
          before={aid.identity.before}
          record={aid.identity.record}
          others={aid.identity.others}
          sentHref={listHref({ [SENT_PARAM]: aid.row.line.holderId })}
          today={frenchDay(parisDay())}
        />
      )}
      {aid?.residence && (
        <AidResidence
          key={aid.row.line.holderId}
          panel={{
            id: AID_PANEL,
            row: aid.row.line.fileId,
            close: listHref(),
            title: say('partner.updates.aid.title', locale, { name: aid.name }),
            sub: aidSub,
            position,
            nav: say('partner.updates.aid.nav', locale, { sub: aidSub, position }),
            previous: neighbour(aid.index, -1, 'previous'),
            next: neighbour(aid.index, 1, 'next'),
            keysLabel: t('partner.updates.aid.keys', locale),
            cancel: t('partner.updates.aid.cancel', locale),
            locale,
          }}
          holderId={aid.row.line.holderId}
          fileId={aid.row.line.fileId}
          name={aid.name}
          female={female(aid.row.line)}
          initial={aid.residence.initial}
          declared={aid.residence.declared}
          countries={countryEntries(locale)}
          held={aid.residence.held}
          doneHref={listHref({ [AIDED_PARAM]: aid.row.line.holderId })}
        />
      )}
      {aid && !aid.identity && !aid.residence && (
        <AidPanel
          // Drawn anew at each refusal, its button no longer busy.
          key={`${aid.row.line.holderId}:${query[FAILED_PARAM] ?? ''}`}
          id={AID_PANEL}
          row={aid.row.line.fileId}
          close={listHref()}
          title={say('partner.updates.aid.title', locale, { name: aid.name })}
          sub={aidSub}
          position={position}
          nav={say('partner.updates.aid.nav', locale, { sub: aidSub, position })}
          previous={neighbour(aid.index, -1, 'previous')}
          next={neighbour(aid.index, 1, 'next')}
          keysLabel={t('partner.updates.aid.keys', locale)}
          form="updates-aid-form"
          submit={aid.cards ? say('partner.updates.aid.send', locale, { name: aid.name }) : null}
          cancel={t('partner.updates.aid.cancel', locale)}
          hold={
            refused
              ? say('partner.aid.kbis.fix.hold', locale, {
                  step: t(`partner.aid.co.card.${REFUSED_STEP[refused]}`, locale),
                })
              : changes.presidency
                ? t('partner.aid.kbis.send.hold', locale)
                : null
          }
          locale={locale}
        >
          {aid.cards ? (
            <AidReview
              name={aid.name}
              female={female(aid.row.line)}
              cards={aid.cards}
              form="updates-aid-form"
              hidden={{
                holderId: aid.row.line.holderId,
                fileId: aid.row.line.fileId,
                ...(aid.row.line.holderType === 'legal_entity' ? { company: '1' } : {}),
                back: listHref(),
                locale,
              }}
              action={sendForConfirmation}
              failed={failedOf(query[FAILED_PARAM])}
              refused={refused}
              company={aid.row.line.holderName}
              banner={
                aid.row.line.holderType === 'legal_entity' && aid.row.line.restriction ? (
                  <StatusBanner tone="warning" wide locale={locale}>
                    <b>
                      {say('partner.aid.co.lead', locale, {
                        date: day(aid.row.line.restriction.at, locale),
                      })}
                    </b>{' '}
                    {t('partner.aid.co.info', locale)}
                  </StatusBanner>
                ) : undefined
              }
              locale={locale}
            />
          ) : (
            <StatusBanner tone="error" wide locale={locale}>
              {t('partner.updates.aid.unreadable', locale)}
            </StatusBanner>
          )}
        </AidPanel>
      )}
      {sent && (
        <AidSentToast
          text={say(
            female(sent.line) ? 'partner.updates.aid.sent.f' : 'partner.updates.aid.sent',
            locale,
            {
              name: nameOf(sent.line),
            },
          )}
          param={SENT_PARAM}
          locale={locale}
        />
      )}
      {aided && <AidSentToast text={aidedText(aided.line)} param={AIDED_PARAM} locale={locale} />}
      {reportPanel}
    </div>
  )
}

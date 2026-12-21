import { Check, Icon, StatusBanner, TextArea } from '@1vest/ui'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { allSubscriptions, bo, holderName, holderOf } from '../../../../../lib/core'
import { closedOf, draftOf, notSentOf, returnedOn, reviewEnded } from '../../../../../lib/ownership'
import { registerReports } from '../../../../../lib/report-task'
import { answerOf, askOf } from '../../../../../lib/requests'
import { short, words } from '../../../../../lib/say'
import { ENDED } from '../../../../../lib/states'
import { fundWords, staff } from '../../../../../lib/subjects'
import { RecordTabs } from '../../../_parts/client'
import { Outcome, one, Page, type Query } from '../../../_parts/frame'
import { UrlPanel } from '../../../_parts/overlay'
import { fileAction } from '../../../actions'
import { Published } from '../../../documents/parts'
import { pendingHits, toDecide } from '../../dossiers/[id]/parts'
import { reviewCounts } from '../../dossiers/[id]/update-parts'
import { CategoryBlock } from './category'
import { DraftBanner, NotSentBlock, WaitingBlock } from './draft'
import { EntityHead } from './head'
import { LinkReportPanels } from './link-reports'
import { acceptedToast, graphPeople, OwnersBlock, OwnershipBlock } from './ownership'
import { OwnershipPanels } from './ownership-panels'
import { PersonReportPanels, personErrors, personToast, reportedPeople } from './person-reports'
import { PowersBlock, PowersPanels } from './powers'
import {
  addresseeLine,
  GapShown,
  outcomesFor,
  type PointRequest,
  RegistersBlock,
  registerOfficer,
} from './registers'
import { CorrectedBanner, ReportPanels } from './registry-reports'

export const dynamic = 'force-dynamic'

/**
 * BO-42 « Revue du dossier » of an entity (D3 v174 `BO-42-entite`), its tab « Détention et
 * contrôle »: the head with « Avant la décision » (#889), the tabs (the others are BO-41's), the
 * blocks `core` serves so far (the owner's card on its scope: « Page BO-42 réduite, blocs prêts
 * seuls »): « 3. Registres » with the panel « Clore le point » (v187 `BO-42-clore-point`) opened
 * by `?clore=`, and « 5. Catégorie d'investisseur » (v186). The decision stays in BO-41.
 * Compliance's alone: `core` gives the registers and the review to no one else.
 */
export default async function EntityReview({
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
  const file = await bo.file(id)
  // Compliance's alone: `core` leaves the registers out for anyone else, who finds nothing here.
  if (!file || !('registers' in file)) notFound()
  const [holder, names, subs] = await Promise.all([
    holderOf(file.holderId),
    staff(),
    allSubscriptions(),
  ])
  const name = holderName(holder)
  // Blocks 1 and 2 (#889): an entity's graph and its beneficial owners, compliance's alone; the
  // holder's documents a link added may rest on (D3 v210 state 1, « Pièce »).
  const [ownership, documents, powers] = holder?.person
    ? [null, [], null]
    : await Promise.all([
        bo.ownership(id),
        bo.holderDocuments(file.holderId),
        // Block 4 (D3 v216, #1054): the signature rule and each signatory's power.
        bo.powers(id),
      ])
  // The linked subscription, as BO-41 names it: the one in review, else the first in progress.
  const orders = (subs ?? []).filter(
    (s) => s.holderId === file.holderId && !ENDED.includes(s.status),
  )
  const order = orders.find((s) => s.status === 'under_review') ?? orders[0] ?? null
  const fund = order ? await fundWords(order, w) : null
  const meId = w.me?.user.id
  const who = (userId: string | null | undefined) => {
    const known = userId ? names.get(userId) : undefined
    if (!userId || !known) return ''
    return userId === meId ? say('bo.queue.you', { name: short(known.name) }) : short(known.name)
  }
  const review = file.review ?? null
  // « Validé par vous », « Confirmé par vous » (v174): the gesture's author, as staff read it.
  const by = (user: { id: string; name: string | null } | null) => {
    if (!user) return ''
    if (user.id === meId) return say('bo.own.you')
    return short(user.name ?? names.get(user.id)?.name ?? '')
  }
  const category = review?.category ?? null
  const reviewing = ['in_review', 'info_requested'].includes(file.status)
  const pieces = file.requirements.filter(toDecide).length
  // « Détention et contrôle n à faire »: the open items of the blocks served (#889).
  // A draft whose sections came (D3 v236, #1238): what is already decidable on this tab.
  const draft = draftOf(ownership)
  const opened = draft !== null && draft !== 'none'
  const notSent = notSentOf(draft)
  // « Équipe du client, depuis le … »: the first preparer's grant, as « Dossier préparé par ».
  const preparedSince = review?.preparedBy.map((p) => p.since).sort()[0] ?? null
  const draftHere = opened
    ? (ownership?.decidable ? ownership.open.links + ownership.open.owners : 0) +
      (powers?.decidable ? powers.open : 0)
    : 0
  const here =
    draftHere +
    (review?.open.registers ?? 0) +
    (review?.open.category ?? 0) +
    (review?.open.ownership ?? 0) +
    (review?.open.powers ?? 0)
  // « Points à vérifier et décision »: what BO-41 still counts there (screening hits, requests,
  // a screening owed, blocks to validate), so the sum never says « rien à faire » while « Valider »
  // stays locked (v174, #897).
  const counts = reviewCounts(file, {
    pending: pendingHits(file).length,
    pieces,
    requests: file.requests.filter((r) => r.status === 'open').length,
  })
  const decision =
    counts.actions - pieces - counts.points - counts.category - counts.ownership - counts.powers
  const dossier = `/conformite/dossiers/${id}`
  const base = `/conformite/entites/${id}`
  const registers = file.registers ?? null
  const closing = registers?.gaps.find((g) => g.id === one(query.clore) && g.closedAt === null)
  // The requests sent from a point (v187 state 5): to whom, the message, the answer.
  const requests: Record<string, PointRequest> = {}
  for (const gap of registers?.gaps ?? []) {
    if (!gap.requestId) continue
    const thread = await bo.request(gap.requestId)
    if (!thread) continue
    const to = thread.addressee
    requests[gap.id] = {
      // « à Paul Estève, préparateur » (v187 state 5): the entity's person and their part.
      to: to ? addresseeLine(to, say) : null,
      message: askOf(thread)?.body ?? null,
      answer: answerOf(thread)?.body ?? null,
    }
  }
  const offered = closing && registers ? outcomesFor(closing, registers) : []
  // The team's reports of an error of the register (D3 v219): compliance acts on them in review,
  // as on the points, on the report's piece or a piece of the file accepted.
  const reports = registerReports(file.registryReports)
  const corrected =
    one(query.fait) === 'file.correct_registry_report'
      ? reports.find((r) => r.id === one(query.signalement) && r.state === 'corrected')
      : undefined
  const reportsDecidable =
    ['in_review', 'info_requested'].includes(file.status) &&
    ((w.me?.staffRoles as string[] | undefined)?.includes('compliance') ?? false)
  const titles = new Map((documents ?? []).map((d) => [d.id, d.title] as const))
  const accepted = file.requirements.flatMap((r) =>
    r.status === 'accepted' && r.documentId && titles.has(r.documentId)
      ? [{ id: r.documentId, title: titles.get(r.documentId) as string }]
      : [],
  )
  // A report on a person's card (D3 v221): its panels, and the marker on the person elsewhere.
  const gesture = one(query.geste)
  const personReport =
    reportsDecidable && (gesture === 'corriger' || gesture === 'registre')
      ? reports.find((r) => r.id === one(query.signalement) && r.person && r.state === 'open')
      : undefined
  const marks = reportedPeople(reports)
  // After a gesture on a person's card, a toast says it (D3 v225 8); after « Accepter » a link
  // the team declared, the link it was (D3 v224 state 2).
  const toast =
    personToast(
      reports.find((r) => r.id === one(query.signalement)),
      one(query.toast),
      w,
    ) ?? (ownership ? acceptedToast(ownership, one(query.accepte), w) : null)
  // Out of review (D3 v210 state 14): no gesture in blocks 1 and 2, and a banner says why.
  const ended = reviewEnded(file.status)
  const closed = ownership ? closedOf(file.status, ownership.decidable) : null
  const returnedAt = returnedOn(file.requests)
  const closedWords =
    closed === 'approved'
      ? say('bo.own.closed.approved', { date: w.date(file.approvedAt) })
      : closed === 'rejected'
        ? say('bo.own.closed.rejected', { date: w.date(file.rejectedAt ?? null) })
        : closed === 'draft' && draft === null
          ? say('bo.own.closed.draft')
          : closed === 'returned'
            ? returnedAt
              ? say('bo.own.closed.returned', { date: w.date(returnedAt) })
              : say('bo.own.closed.returned.nodate')
            : null
  // A power's document opens as its piece of the file, when it is one (v216).
  const piece = new Map(
    file.requirements
      .filter((r) => r.documentId !== null)
      .map((r) => [r.documentId as string, r.id] as const),
  )
  const label = (element: string) =>
    element === 'company' ? say('bo.reg.point.company') : say(`bo.reg.el.${element}`)
  return (
    <Page title={say('bo.file.title')}>
      {/* A refusal under a field of « Corriger à la main » is said there, not atop the page. */}
      {corrected ? (
        <CorrectedBanner report={corrected} w={w} />
      ) : (
        <Outcome
          query={
            one(query.erreur)?.startsWith('invalid.corrections.') ||
            (personReport && Object.keys(personErrors(one(query.erreur), w)).length > 0)
              ? { ...query, erreur: undefined }
              : query
          }
          w={w}
        />
      )}
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href={dossier}>
          <Icon name="chevron-left" />
          {say('bo.reg.back')}
        </Link>
      </div>
      <EntityHead
        file={file}
        name={name}
        order={order}
        orderWords={
          order && fund
            ? `${fund.short}${say('bo.cat.sep')}${w.money(order.amount, order.currency)}`
            : ''
        }
        who={who}
        before={reviewing && !holder?.person ? { pieces, here, decision } : null}
        draft={
          draft !== null && !holder?.person
            ? { blocks: draft, here, since: preparedSince ?? file.createdAt }
            : null
        }
        w={w}
      />
      <RecordTabs
        label={say('bo.file.tabs')}
        locale={locale}
        tabs={[
          {
            href: `${dossier}?onglet=pieces`,
            label: say('bo.file.tab.pieces'),
            ...(pieces ? { count: pieces, todo: true } : {}),
          },
          {
            href: base,
            label: say('bo.rev.tab.control'),
            current: true,
            ...(here ? { count: here, todo: true } : {}),
          },
          {
            href: `${dossier}?onglet=decision`,
            label: say('bo.file.tab.decision'),
            ...(decision ? { count: decision, todo: true } : {}),
          },
          { href: `${dossier}?onglet=historique`, label: say('bo.file.tab.historique') },
        ]}
      />
      <div className="bo-stack">
        {holder?.person ? (
          <p className="iv-note">
            <Icon name="info" />
            <span>{say('bo.reg.person')}</span>
          </p>
        ) : (
          <>
            {ownership && closedWords && (
              <StatusBanner tone="info" wide locale={locale}>
                {closedWords}
              </StatusBanner>
            )}
            {/* A draft (D3 v236, #1238): which section came, what is decided already, what waits. */}
            {ownership && draft && <DraftBanner draft={draft} ownership={ownership} w={w} />}
            {ownership && notSent.ownership && (
              <>
                <NotSentBlock id="bo42-s1" title={say('bo.own.title')} section="ownership" w={w} />
                <WaitingBlock id="bo42-s2" title={say('bo.own.owners.title')} kind="owners" w={w} />
              </>
            )}
            {ownership && !notSent.ownership && (
              <>
                <OwnershipBlock
                  ownership={ownership}
                  name={name}
                  fileId={id}
                  ended={ended}
                  who={by}
                  marks={marks}
                  open={one(query.personne)}
                  w={w}
                />
                <OwnersBlock
                  ownership={ownership}
                  fileId={id}
                  ended={ended}
                  who={by}
                  marks={marks}
                  w={w}
                />
              </>
            )}
            {/* The read failed: said, never a silent gap where blocks 1 and 2 stand. */}
            {!ownership && (
              <StatusBanner tone="error" wide locale={locale}>
                {say('bo.own.unavailable')}
              </StatusBanner>
            )}
            <RegistersBlock
              registers={registers}
              fileId={id}
              requests={requests}
              reports={reports}
              entity={name}
              decidable={reportsDecidable}
              // Nothing of a section the team has not sent is read (D3 v236, #1238).
              graphPeople={ownership && !notSent.ownership ? graphPeople(ownership) : undefined}
              powersPeople={
                powers && !notSent.powers
                  ? new Set(powers.signatories.map((s) => s.personId))
                  : undefined
              }
              w={w}
            />
            {/* Blocks 4 and 5 side by side (v174 `bo-cols--32`), one column under 1 200 px. */}
            <div className="bo-cols bo-cols--32">
              {notSent.powers ? (
                <NotSentBlock id="bo42-s4" title={say('bo.pow.title')} section="people" w={w} />
              ) : powers ? (
                <PowersBlock
                  powers={powers}
                  fileId={id}
                  piece={piece}
                  ended={ended}
                  who={by}
                  marks={marks}
                  w={w}
                />
              ) : (
                // The read failed: said, never a silent gap where block 4 stands.
                <StatusBanner tone="error" wide locale={locale}>
                  {say('bo.pow.unavailable')}
                </StatusBanner>
              )}
              {draft !== null ? (
                <WaitingBlock id="bo42-s5" title={say('bo.cat.title')} kind="category" w={w} />
              ) : (
                category && (
                  <CategoryBlock
                    category={category}
                    open={review?.open.category ?? 0}
                    fileId={id}
                    editing={one(query.categorie) === 'modifier'}
                    editable={reviewing}
                    who={who}
                    w={w}
                  />
                )
              )}
            </div>
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.cat.note')}</span>
            </p>
          </>
        )}
      </div>
      {/* A section not sent opens no panel either (D3 v236, #1238). */}
      {ownership && !notSent.ownership && (
        <OwnershipPanels
          ownership={ownership}
          query={query}
          fileId={id}
          documents={(documents ?? []).map((d) => ({ id: d.id, title: d.title }))}
          w={w}
        />
      )}
      {ownership && !notSent.ownership && (
        <LinkReportPanels ownership={ownership} query={query} fileId={id} pieces={accepted} w={w} />
      )}
      {powers && !notSent.powers && (
        <PowersPanels powers={powers} query={query} fileId={id} name={name} w={w} />
      )}
      {toast && (
        <Published
          title={toast.title}
          text={toast.text}
          close={`/conformite/entites/${id}`}
          locale={w.locale}
        />
      )}
      {personReport && (
        <PersonReportPanels
          report={personReport}
          gesture={gesture as 'corriger' | 'registre'}
          fileId={id}
          error={one(query.erreur)}
          officer={registerOfficer(registers, personReport.person?.id)}
          w={w}
        />
      )}
      <ReportPanels
        reports={reports}
        registers={registers}
        gesture={one(query.geste)}
        reportId={one(query.signalement)}
        fileId={id}
        entity={name}
        pieces={accepted}
        decidable={reportsDecidable}
        error={one(query.erreur)}
        w={w}
      />
      {closing && (
        <UrlPanel
          close={base}
          title={say('bo.reg.close')}
          sub={say('bo.reg.panel.sub', { element: label(closing.element), name })}
          form="bo42-close"
          submit={say('bo.reg.close')}
          needs={['outcome', 'reason']}
          clear
          locale={locale}
        >
          <form id="bo42-close" action={fileAction} className="bo-stack bo-stack--lg">
            <input type="hidden" name="file" value={id} />
            <input type="hidden" name="action" value="close_register_gap" />
            <input type="hidden" name="gapId" value={closing.id} />
            <input type="hidden" name="back" value={base} />
            {registers && (
              <section className="bo-stack">
                <h3 className="iv-t-label" style={{ margin: 0 }}>
                  {say('bo.reg.panel.gap')}
                </h3>
                <GapShown gap={closing} registers={registers} w={w} />
              </section>
            )}
            <fieldset className="iv-fieldset">
              <legend className="iv-field__label">{say('bo.reg.panel.outcome')}</legend>
              {offered.map((o) => (
                <Check
                  key={o}
                  type="radio"
                  name="outcome"
                  value={o}
                  label={say(`bo.reg.outcome.${o}`)}
                  description={say(`bo.reg.panel.${o}`)}
                />
              ))}
              <p className="iv-field__help">{say('bo.reg.panel.outcome.hint')}</p>
            </fieldset>
            <TextArea
              name="reason"
              label={say('bo.reg.reason')}
              help={say('bo.reg.panel.reason.hint')}
              required
              maxLength={1000}
              locale={locale}
            />
            <p className="iv-note">
              <Icon name="info" />
              <span>{say('bo.reg.panel.note')}</span>
            </p>
          </form>
        </UrlPanel>
      )}
    </Page>
  )
}

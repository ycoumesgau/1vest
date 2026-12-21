import type { MessageKey } from '@1vest/i18n'
import { countryOf } from '@1vest/places'
import { PinnedViewsSection } from '@1vest/portal/assistant/pinned'
import { ShellAskPush } from '@1vest/portal/native/mount'
import {
  AdviserCard,
  Badge,
  ButtonLink,
  DocumentRow,
  EmptyState,
  IllustrationSlot,
  List,
  ListItem,
  NextEvents,
  Outcome,
  OwnerBadge,
  PageHero,
  StatusBanner,
  StatusLine,
  SummaryCard,
} from '@1vest/ui'
import NextLink from 'next/link'
import { Suspense } from 'react'
import { AccessEnding } from '@/components/access-ending'
import {
  AppOffer,
  appOffered,
  cardClass,
  halfSections,
  homeOffers,
  widened,
} from '@/components/app-offer'
import { companyHomeLines, companyOrderMeta } from '@/components/company-lines'
import { SentToast } from '@/components/file/sent-toast'
import { GroupContact, GroupDocuments, GroupPortfolio } from '@/components/group-home'
import { homeAsks, homeEmailed } from '@/components/home-asks'
import { homeTeamActions } from '@/components/home-votes'
import { RenewPiece } from '@/components/renew-piece'
import { TeamSubscriptions } from '@/components/team-subscriptions'
import {
  COMMITMENTS_CALENDAR,
  calendarItems,
  institutional,
  PORTFOLIO_CALENDAR,
  rowOf,
  split,
  todayOf,
} from '@/lib/calendar'
import { companyOfOrder, companyOrderHref, powersAccepted } from '@/lib/company-file'
import { readMyCompanies } from '@/lib/company-file-read'
import { api, type FundDocument, holderId, type Subscription } from '@/lib/core'
import { inCountry, theCountry } from '@/lib/country-in'
import { isFresh, titleOf, typeOf } from '@/lib/documents'
import { expiresSoon, heldByOnevest } from '@/lib/dossier'
import { editParts, homePiece, openedToEdit } from '@/lib/dossier-edits'
import { fileHome, sentBodyKey } from '@/lib/file-home'
import { refusedSaid, UNSIGNED, writeHref } from '@/lib/file-refused'
import { adviserGender, ofFirmKey, openInvitation } from '@/lib/firm-invitation'
import { endingAccess, groupId, readGroup } from '@/lib/group'
import { fundOf, IN_PROGRESS, orderLine, preparedByAdviser } from '@/lib/orders'
import { navCents } from '@/lib/positions'
import { dotsOf, stepsOf } from '@/lib/steps'
import { LP_NOT_ONGOING } from '@/lib/subscriptions-list'
import { sayer, type Texts } from '@/lib/text'
import { renewIdentity } from './profil/dossier/mise-a-jour/actions'

/**
 * INV-10, the home (D1 `Accueil`): what is expected of the client, the portfolio, the
 * subscriptions in progress, the coming dates (lot 7, #439), the latest documents, the adviser,
 * the mobile app, « À savoir pour vous » and the views pinned from the assistant (D1 v241).
 * While the holder's file is not yet approved (D1 v206): a draft opens on « Votre dossier
 * d'investisseur est à compléter » and the step to pick up (`AccueilDossierAFinir`); a file
 * sent, on its check by 1vest, with « Votre dossier est envoyé. » when the summary leads here
 * (`AccueilDossierEnvoye`).
 */
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ dossier?: string }>
}) {
  const { dossier } = await searchParams
  const x = await sayer()
  const holder = await holderId()
  const [me, subs, catalogue, positions, owner, personal, file, dated, requests] =
    await Promise.all([
      api.me(),
      api.subscriptions(),
      api.catalogue(),
      holder ? api.positions(holder) : null,
      holder ? api.holder(holder) : null,
      holder ? api.documents(holder) : [],
      holder ? api.file(holder) : null,
      // Every holder the session reads (an LP team with no holder grant too), a late call included.
      calendarItems({}),
      // « Un conseiller vous invite » (#253): her requests, with the invitation a firm sent.
      holder ? api.adviserRequests() : [],
    ])
  const invited = openInvitation(requests)
  const coming = split(dated ?? [], todayOf()).coming.filter((i) => i.status !== 'cancelled')
  const team = await institutional()
  // D1 suite v52 9 b: an access to one subscription that ends within 30 days, at the top.
  const ending = await endingAccess(me?.grants ?? [])
  // Each date names its entity once the group has several (D1 `AccueilInstit`), whichever the
  // three coming dates are.
  const groupView = team
    ? await groupId()
        .then((id) => (id ? readGroup(id) : null))
        .catch(() => null)
    : null
  const several =
    (groupView?.entities.length ?? 0) > 1 || new Set(coming.map((i) => i.holder.id)).size > 1
  const calendarBase = team ? COMMITMENTS_CALENDAR : PORTFOLIO_CALENDAR
  // The identity document that ends within three months, or has ended (D1 `Accueil`: to update):
  // the day `core` flags its block, as INV-101 says it (`expiresSoon`). Its « Mettre à jour » opens
  // the update in one click (`renew_identity`, which takes any piece).
  const idDocument = (
    file?.blocks.find((b) => b.kind === 'identity')?.data as
      | { idDocument?: { type?: string; expiresOn?: string } }
      | undefined
  )?.idDocument
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  const expiring =
    idDocument?.expiresOn &&
    (idDocument.expiresOn < today || expiresSoon(idDocument.expiresOn, today))
      ? { on: x.day(idDocument.expiresOn), passport: idDocument.type === 'passport' }
      : null
  const firstName = owner?.person?.firstNames ?? me?.user.displayName.split(' ')[0] ?? ''
  const home = fileHome(file)
  // S-E (D1 v228): an update of the file, open or sent; a file restricted until it is sent.
  const update = file?.update ?? null
  const restricted = file?.status === 'restricted'
  const changeKind = update?.change?.kind ?? 'plain'
  // The sequence of the home's card (D1 v229): `Accueil` or `AccueilMiseAJour` while it is due,
  // `AccueilRestreinte` once late, `AccueilRevue` once sent.
  const updateState = !update ? null : update.sentAt ? 'sent' : restricted ? 'late' : 'due'
  const updatePage = '/profil/dossier/mise-a-jour'
  const dueBy = update?.answerBy ?? null
  // Opened by her to change a block (#958): no date owed, so none is said; « Finir de modifier
  // votre dossier » names the parts she opened and changed (#974, D1 suite v16 `MiseAJourOuverte`).
  const ownEdit = openedToEdit(update, restricted)
  const editNames = editParts(update).map((kind) =>
    x.say(`inv.home.edit.part.${kind}` as MessageKey),
  )
  const editPartsText = editNames.join(', ').replace(/^./, (c) => c.toUpperCase())
  // 1vest holds the file (sent, in review, an item requested, or not approved): INV-101 offers
  // no new piece, so nothing here does (D1 suite v12 `DossierRevueAppels`, #963). What 1vest
  // asks has its own rows (`HomeAsks`, #934), « Remplacer » on a piece asked again.
  const fileHeld = file ? heldByOnevest(file) : null
  // Refused by 1vest (#981): her orders left unsigned wait for a signature that will not come.
  const refused = fileHeld === 'rejected'
  const g = owner?.person?.civility === 'Mme' ? 'f' : 'm'
  const ongoing = subs.filter((s) => IN_PROGRESS.includes(s.status))
  const lpOpen = subs.some((s) => s.channel === 'institutional' && !LP_NOT_ONGOING.has(s.status))
  // PRD 1.13 rule 2: no card for a user whose phone is already registered; read beside the
  // timelines.
  // PRD 1.13's table: on INV-10 only while something sent is in progress (an order, or an update
  // of the file sent and being checked).
  // D1 v236 `AccueilInstit` draws no app card on an LP team's home, a subscription in progress.
  const [offerApp, timelines] = await Promise.all([
    !team && homeOffers(subs, home, updateState) ? appOffered() : false,
    Promise.all(ongoing.map((s) => api.timeline(s.id))),
  ])
  const asked = await Promise.all(
    ongoing.map((s) => (s.status === 'info_requested' ? api.requests(s.id) : [])),
  )
  const preparedBy = (i: number) =>
    timelines[i]?.find((l) => l.action === 'subscription.created' && l.actorName)

  // The documents of the funds held, then the client's own, newest first.
  const held = [...new Set(positions?.positions.map((p) => p.fund.id) ?? [])]
  const funds = await Promise.all(held.map((id) => api.fund(id)))
  // A fund event's notice is filed for the fund and for each holder: listed once, hers, under
  // its fund's name.
  const names = new Map(funds.flatMap((f) => (f ? [[f.id, f.name] as const] : [])))
  const noticeKey = (d: FundDocument, fundId: string | null | undefined) =>
    d.category === 'event_notice' ? `${fundId ?? ''}|${d.title}` : null
  const hers = new Set(personal.flatMap((d) => noticeKey(d, d.fundId) ?? []))
  const docs: (FundDocument & { fundName?: string })[] = [
    ...personal.map((d) =>
      d.category === 'event_notice' && d.fundId ? { ...d, fundName: names.get(d.fundId) } : d,
    ),
    ...funds.flatMap((f) =>
      (f?.documents ?? [])
        .filter((d) => !hers.has(noticeKey(d, f?.id) ?? ''))
        .map((d) => ({ ...d, fundName: f?.name })),
    ),
  ]
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .slice(0, 3)

  // His companies (D1 (suite) v64): their lines, and the orders in a company's name (4 c).
  const companies = await readMyCompanies()
  const expected = ongoing.flatMap((sub, i) => {
    const { fund } = fundOf(sub, catalogue)
    const name = sub.fund?.name ?? fund?.name ?? ''
    const by = preparedBy(i)
    const meta =
      preparedByAdviser(sub, me?.user.id) && by
        ? x.say('inv.home.prepared', {
            fund: name,
            name: by.actorName ?? '',
            date: x.day(by.occurredAt),
          })
        : name
    const see = (
      <ButtonLink
        key="see"
        variant="secondary"
        size="sm"
        href={`/souscriptions/${sub.id}`}
        as={NextLink}
      >
        {x.say('inv.home.see')}
        <span className="iv-sr">{x.say('inv.home.see.sr')}</span>
      </ButtonLink>
    )
    const row = (
      key: string,
      icon: 'signature' | 'edit' | 'warning' | 'bank',
      title: string,
      rowMeta: string,
      go: { href: string; label: string },
    ) => (
      <ListItem
        key={key}
        icon={icon}
        title={title}
        meta={rowMeta}
        trail={
          <span className="iv-hstack" style={{ gap: 8 }}>
            {see}
            <ButtonLink variant="primary" size="sm" href={go.href} as={NextLink}>
              {go.label}
            </ButtonLink>
          </span>
        }
      />
    )
    // An order in a company's name (4 c): « Signer la souscription de … », once 1vest accepted
    // his powers with the company's file (`core` refuses a signature before); his own file's
    // state does not hold it. Nothing else of such an order is drawn on the home.
    const company = companyOfOrder(sub, companies)
    if (company)
      return sub.status === 'awaiting_signature' && powersAccepted(company)
        ? [
            row(
              sub.id,
              'signature',
              x.say('inv.cf.home.order', { company: company.name }),
              companyOrderMeta(company, name, by, x),
              { href: companyOrderHref(sub.id), label: x.say('inv.home.sign.go') },
            ),
          ]
        : []
    switch (sub.status) {
      case 'awaiting_signature':
        // A restricted file holds every signature (`core`): no « Signer » until the update is sent;
        // a file 1vest refused takes none (D1 suite v18 `DossierRefuseAppels`, #981).
        if (restricted || refused) return []
        return [
          row(sub.id, 'signature', x.say('inv.home.sign'), meta, {
            href: `/souscrire/${sub.id}/informations`,
            label: x.say('inv.home.sign.go'),
          }),
        ]
      case 'awaiting_investor':
        if (refused) return []
        return [
          row(sub.id, 'edit', x.say('inv.home.complete'), meta, {
            href: `/souscrire/${sub.id}/informations`,
            label: x.say('inv.home.complete.go'),
          }),
        ]
      case 'info_requested':
        return (asked[i] ?? [])
          .filter((r) => r.status === 'open' && r.addresseeRole === 'investor')
          .map((r) =>
            row(r.id, 'warning', x.say('inv.home.answer'), `${name} · ${r.subject}`, {
              href: `/souscriptions/${sub.id}/demandes/${r.id}`,
              label: x.say('inv.home.answer.go'),
            }),
          )
      case 'approved':
        return sub.paymentMethod.method === 'transfer' && !sub.payment?.receivedAt
          ? [
              row(sub.id, 'bank', x.say('inv.home.pay'), name, {
                href: `/souscriptions/${sub.id}/reglement`,
                label: x.say('inv.home.pay.go'),
              }),
            ]
          : []
      default:
        return []
    }
  })
  // An update opened by an expiring piece, with no change declared, keeps the piece's row and
  // card (D1 `Accueil`), which then open the update (`MiseAJourRevue`).
  const pieceUpdate = updateState === 'due' && !update?.change && expiring !== null
  const piece = homePiece({ expiring: expiring !== null, held: fileHeld, updateState, pieceUpdate })
  // With no update open, one click opens it in `core`, then INV-106 asks the piece; a file in
  // another state (sent, or asked for more) shows the piece in its card.
  const renewable = expiring !== null && !update && file?.status === 'approved' ? file : null
  const pieceHref = pieceUpdate ? updatePage : '/profil/dossier#c-identity'
  const pieceButton = renewable ? (
    <RenewPiece
      open={renewIdentity.bind(null, renewable.id)}
      href={updatePage}
      label={x.say('inv.info.id.update')}
      failed={x.say('inv.dossier.renew.failed')}
      locale={x.l}
    />
  ) : (
    <ButtonLink variant="secondary" size="sm" href={pieceHref} as={NextLink}>
      {x.say('inv.info.id.update')}
    </ButtonLink>
  )
  // « Mettre à jour votre dossier » (D1 v229 `AccueilMiseAJour`, v228 `AccueilRestreinte`), while
  // it is not sent: due, « à faire avant », after « Signer », as `Accueil` draws an expiring
  // piece's row; late, « attendues depuis », first, with no « Signer » left.
  if (update && (updateState === 'late' || (updateState === 'due' && !pieceUpdate))) {
    const late = updateState === 'late'
    const date = x.day(dueBy ?? update.since)
    expected[late ? 'unshift' : 'push'](
      ownEdit ? (
        // No date: nothing is owed by one, and nothing blocks subscribing (#974).
        <ListItem
          key="file-update"
          icon="edit"
          title={x.say('inv.home.edit.todo')}
          meta={x.say('inv.home.edit.meta', { parts: editPartsText, date: x.day(update.since) })}
          trail={
            <ButtonLink variant="secondary" size="sm" href={updatePage} as={NextLink}>
              {x.say('inv.home.edit.go')}
            </ButtonLink>
          }
        />
      ) : (
        <ListItem
          key="file-update"
          icon="id-card"
          title={x.say('inv.home.update.todo')}
          meta={x.say(
            (late || !dueBy
              ? `inv.home.update.todo.${changeKind}`
              : `inv.home.update.due.${changeKind}`) as MessageKey,
            { date },
          )}
          trail={
            <ButtonLink
              variant={late ? 'primary' : 'secondary'}
              size="sm"
              href={updatePage}
              as={NextLink}
            >
              {x.say('inv.home.update.todo.go')}
            </ButtonLink>
          }
        />
      ),
    )
  }
  // Once the update is sent, nothing of it is left to do (D1 v229, `AccueilRevue` corrected); nor
  // while 1vest holds the file (D1 suite v12 `DossierRevueAppels`).
  if (expiring && piece.row)
    expected.push(
      <ListItem
        key="id-document"
        icon="id-card"
        title={x.say('inv.home.id')}
        meta={x.say(expiring.passport ? 'inv.home.id.passport' : 'inv.home.id.card', {
          date: expiring.on,
        })}
        trail={pieceButton}
      />,
    )
  // What 1vest asks on her file (D1 suite v11 `DossierDemande`, #934), after the orders' lines.
  expected.push(...homeAsks(file, x, me?.user.id ?? null))
  // A firm's company whose file waits on its representative (D1 (suite) v64 1 a, 2 d, 5 a).
  expected.push(...companyHomeLines(companies, x))
  // An LP team's votes to give and calls to pay, first (D1 (suite) v57 `AccueilInstitVote` 12 a).
  if (team)
    expected.unshift(
      ...homeTeamActions({
        assemblies: await api.assemblies(),
        items: dated ?? [],
        several,
        base: calendarBase,
        today: todayOf(),
        x,
        acts: (me?.grants ?? []).some((g) => g.scope === 'client_group' && g.role !== 'viewer'),
      }),
    )
  // The card's « déménagement en Belgique » (D1 v229 `AccueilMiseAJour`).
  const movedTo = update?.change?.residenceCountry
  const movedName = movedTo
    ? ((x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(movedTo) : null) ??
      countryOf(movedTo)?.name ??
      movedTo)
    : ''
  const moved = movedTo
    ? x.l === 'fr'
      ? inCountry(movedTo, movedName, x.l)
      : theCountry(movedTo, movedName, x.l)
    : ''
  const updateCard = updateState !== null && !pieceUpdate
  // A piece she said she sent by e-mail: its card in « Votre dossier » (D1 suite v18), when the
  // section holds nothing else.
  const emailed = homeEmailed(file, x, me?.user.id ?? null)

  const navDates = (positions?.positions ?? []).map((p) => p.nav?.date).filter(Boolean) as string[]
  const sorted = [...navDates].sort()
  const firm = owner?.adviserFirm?.name
  const adviser = owner?.referent?.name
  // An order the holder completes already asks for the file: its row says it (D1 `Accueil`).
  const fileRow =
    home?.state === 'todo' && !ongoing.some((s) => s.status === 'awaiting_investor') ? home : null
  const spaceItems = [
    { icon: 'portfolio', key: 'portfolio' },
    { icon: 'clock', key: 'subscriptions' },
    { icon: 'folder', key: 'documents' },
  ] as const

  // « À savoir pour vous » (PRD INV-10, P0): up to three cards from the client's own holdings,
  // each opening its source; one per fund, newest first. Nothing is invented: a card needs its
  // date or its state from `core`.
  const recent = (date: string | null | undefined, days: number) =>
    Boolean(date) && Date.now() - Date.parse(date as string) < days * 86_400_000
  const know: {
    key: string
    kind: string
    fund: string
    body: string
    href: string
    act: string
  }[] = []
  for (const p of positions?.positions ?? []) {
    const status = p.fund.status
    if (status === 'pre_liquidation' || status === 'liquidation')
      know.push({
        key: `life-${p.id}`,
        kind: x.say('inv.home.know.life'),
        fund: p.fund.name,
        body: x.say(`inv.home.know.life.${status}`),
        href: `/portefeuille/${p.id}`,
        act: x.say('inv.home.know.position'),
      })
    else if (p.nav && recent(p.nav.date, 45))
      know.push({
        key: `nav-${p.id}`,
        kind: x.say('inv.home.know.nav'),
        fund: p.fund.name,
        body: x.say('inv.home.know.nav.body', {
          value: x.money(navCents(p.nav), p.currency),
          date: x.day(p.nav.date),
        }),
        href: `/portefeuille/${p.id}`,
        act: x.say('inv.home.know.position'),
      })
  }
  for (const f of funds) {
    const report = (f?.documents ?? []).find(
      (d) =>
        (d.category === 'annual_report' || d.category === 'periodic_report') &&
        recent(d.publishedAt, 120),
    )
    if (f && report?.publishedAt)
      know.push({
        key: `report-${report.id}`,
        kind: x.say('inv.home.know.report'),
        fund: f.name,
        body: x.say('inv.home.know.report.body', {
          title: titleOf(report, x),
          date: x.day(report.publishedAt),
        }),
        href: `/documents/${report.id}`,
        act: x.say('inv.home.know.report.open'),
      })
  }
  const seen = new Set<string>()
  const cards = know.filter((c) => !seen.has(c.fund) && seen.add(c.fund)).slice(0, 3)

  // The half-width sections after « Ce qui est attendu de vous », in their order: the app card
  // pairs with the last one or fills a row; without the card, a last one left alone fills it.
  // INV-10's card « Votre dossier » once 1vest refused the file (D1 suite v18
  // `DossierRefuseAppels`, #981): the decision, who explains the rest, what no longer happens.
  const refusal = refused
    ? refusedSaid(
        file?.rejectedAt,
        owner?.referent || owner?.adviserFirm
          ? { name: adviser ?? null, write: writeHref(owner, 'investor_file') }
          : null,
        ongoing.filter((s) => UNSIGNED.includes(s.status)).length,
        x,
      )
    : null
  const halves = halfSections({
    docs: !home,
    adviser: Boolean(adviser && firm),
    update: Boolean(refusal || (update && updateCard) || piece.card || emailed),
  })
  const half = (name: string) =>
    widened(halves, offerApp) === name ? 'inv-stack inv-wide' : 'inv-stack'

  const ongoingSection = (
    <section className="inv-stack" aria-labelledby="h-sous">
      <div className="iv-hstack inv-between inv-baseline">
        <h3 className="iv-t-title-3" id="h-sous">
          {x.say('inv.home.ongoing')}
        </h3>
        <NextLink className="iv-link iv-link--alone" href="/souscriptions">
          {x.say('inv.home.ongoing.all')}
        </NextLink>
      </div>
      {ongoing.length > 0 ? (
        ongoing.map((sub, i) => (
          <Ongoing
            key={sub.id}
            sub={sub}
            x={x}
            line={orderLine(
              sub,
              fundOf(sub, catalogue).shareClass,
              x,
              sub.status === 'draft'
                ? [x.say('inv.order.own')]
                : preparedByAdviser(sub, me?.user.id)
                  ? [x.say('inv.order.advised')]
                  : [],
            )}
            name={sub.fund?.name ?? fundOf(sub, catalogue).fund?.name ?? ''}
            steps={stepsOf(sub, timelines[i] ?? [], x, null, { tracking: false })}
            suspended={restricted && sub.status === 'awaiting_signature'}
            refused={refused && UNSIGNED.includes(sub.status)}
          />
        ))
      ) : (
        <EmptyState box icon="document" title={x.say('inv.home.ongoing.empty')} headingLevel="h3">
          {home
            ? adviser
              ? x.say(`inv.home.file.ongoing.adviser.${g}`)
              : x.say('inv.home.file.ongoing')
            : x.say('inv.home.ongoing.empty.body')}
        </EmptyState>
      )}
    </section>
  )
  // INV-10 « Prochaines échéances » (D1 v236 `Accueil`): the three coming dates, the whole width
  // (half of it on an LP team's home, `AccueilInstit`); absent with none (PRD 9.2), and not while
  // the file is not approved (D1 v206 draws none there). A cancelled date is not one to come.
  const eventsSection = !home && coming.length > 0 && (
    <div className={team ? 'inv-stack' : 'inv-wide'}>
      <NextEvents
        events={coming.slice(0, 3).map((item) => rowOf(item, x, several, calendarBase))}
        calendarHref={calendarBase}
        linkAs={NextLink}
        note={
          // « Voir les fonds ouverts » under the rows: a retail home's (D1 `Accueil`;
          // `AccueilInstit` draws none), in the kit's note (D0 v106, #470).
          !team && (
            <NextLink className="iv-link" href="/souscrire">
              {x.say('inv.cal.funds')}
            </NextLink>
          )
        }
        locale={x.l}
      />
    </div>
  )
  // Not while the file is not approved: D1 v206 draws no documents there.
  const docsSection = !home && (
    <section className={half('docs')} aria-labelledby="h-docs">
      <div className="iv-hstack inv-between">
        <h3 className="iv-t-title-3" id="h-docs">
          {x.say('inv.home.docs')}
        </h3>
        <NextLink className="iv-link iv-t-footnote" href="/documents">
          {x.say('inv.home.docs.all')}
        </NextLink>
      </div>
      {docs.length > 0 ? (
        <List>
          {docs.map((doc) => (
            <DocumentRow
              key={doc.id}
              title={titleOf(doc, x)}
              type={typeOf(doc)}
              meta={[doc.fundName, typeOf(doc)].filter(Boolean).join(' · ')}
              href={`/documents/${doc.id}`}
              linkAs={NextLink}
              fresh={isFresh(doc)}
              locale={x.l}
            />
          ))}
        </List>
      ) : (
        <EmptyState box icon="folder" title={x.say('inv.home.docs.empty')} headingLevel="h3" />
      )}
    </section>
  )

  return (
    <div className="inv-home">
      {ending && <AccessEnding ending={ending} x={x} />}
      {/* D1 `InvitationCabinetArrivee`: at the top of the home until she answers or it expires. */}
      {invited && (
        <StatusBanner
          icon="person"
          className="inv-wide"
          wide
          title={x.say(`inv.firminv.title.${adviserGender(invited.invitation)}`)}
          actions={
            <ButtonLink href="/conseiller" as={NextLink} variant="primary" size="sm">
              {x.say('inv.firminv.banner.see')}
            </ButtonLink>
          }
          locale={x.l}
        >
          {x.say('inv.firminv.banner.body', {
            adviser: invited.invitation.adviser.name ?? '',
            ofFirm: x.say(ofFirmKey(invited.invitation.firm.name ?? ''), {
              firm: invited.invitation.firm.name ?? '',
            }),
          })}
        </StatusBanner>
      )}
      {home ? (
        <section className="iv-box inv-wide inv-stack inv-gap24" aria-labelledby="h-bienvenue">
          <div className="inv-welcome">
            <IllustrationSlot state="progress" />
            <div className="iv-illuhead inv-welcome__text">
              <h2 id="h-bienvenue">
                {x.say(
                  home.state === 'todo' ? 'inv.home.file.todo.title' : 'inv.home.file.sent.title',
                  { name: firstName },
                )}
              </h2>
              <p>
                {home.state === 'todo'
                  ? x.say('inv.home.file.todo.body', {
                      step: x.say(`inv.journey.step.${home.at}` as MessageKey),
                    })
                  : x.say(sentBodyKey(expected.length, Boolean(adviser), g), {
                      adviser: adviser ?? '',
                    })}
              </p>
            </div>
          </div>
          <div className="inv-stack">
            <h3 className="iv-t-headline" id="h-contient">
              {x.say('inv.home.file.space')}
            </h3>
            <ul className="inv-space" aria-labelledby="h-contient">
              {spaceItems.map((item) => (
                <li key={item.key} className="iv-list">
                  <ListItem
                    bare
                    icon={item.icon}
                    title={x.say(`inv.home.file.space.${item.key}`)}
                    meta={x.say(`inv.home.file.space.${item.key}.body`)}
                  />
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <PageHero
          className="inv-wide"
          greeting
          heading="h2"
          title={x.say('inv.home.hello', { name: firstName })}
          sub={x.say('inv.home.hello.sub')}
          locale={x.l}
        />
      )}

      {(expected.length > 0 || home || team) && (
        <section className="inv-stack inv-wide" aria-labelledby="h-attendu">
          <h3 className="iv-t-title-3" id="h-attendu">
            {x.say('inv.home.expected')}
          </h3>
          {fileRow && (
            <div className="iv-box iv-hstack inv-file-row">
              <span className="iv-hstack inv-gap12">
                <OwnerBadge owner="me" locale={x.l} />
                <span className="iv-t-subhead">
                  {x.say(fileRow.done === 1 ? 'inv.home.file.row.one' : 'inv.home.file.row.other', {
                    n: fileRow.done,
                    total: fileRow.total,
                  })}
                </span>
              </span>
              <ButtonLink variant="primary" href={`/dossier/${fileRow.at}`} as={NextLink}>
                {x.say('inv.home.file.resume')}
              </ButtonLink>
            </div>
          )}
          {expected.length > 0 && <List className="inv-expected">{expected}</List>}
          {/* An LP team with nothing to do (D1 (suite) v57 `AccueilInstitVote` 12 c; PRD 9.2). */}
          {team && !home && !fileRow && expected.length === 0 && (
            <List className="inv-expected">
              <ListItem icon="check-circle" title={x.say('inv.home.none')} />
            </List>
          )}
          {home?.state === 'sent' && expected.length === 0 && (
            <div className="iv-box iv-hstack inv-gap12">
              <OwnerBadge owner="none" locale={x.l} />
              <span className="iv-t-subhead iv-muted">{x.say('inv.home.file.none')}</span>
            </div>
          )}
        </section>
      )}

      {/* An LP team's home follows D1 v236 `AccueilInstit` (#573): « Portefeuille du groupe »
          beside the documents, the coming dates beside « Votre contact 1vest »; its
          subscriptions in progress the whole width above. A retail home keeps
          D1 `Accueil`'s order. */}
      {team ? (
        <>
          <TeamSubscriptions
            subs={subs}
            group={
              groupView
                ? {
                    name: groupView.group.name,
                    holders: groupView.entities.map((e) => e.holderId),
                  }
                : null
            }
            x={x}
          />
          <GroupPortfolio x={x} />
          {!home && <GroupDocuments x={x} />}
          <div className="inv-team-row">
            {eventsSection}
            <div className="inv-stack">
              <GroupContact x={x} />
            </div>
          </div>
        </>
      ) : (
        <>
          <section className="inv-stack" aria-labelledby="h-pf">
            <h3 className="iv-t-title-3" id="h-pf">
              {x.say('inv.home.portfolio')}
            </h3>
            {positions && positions.positions.length > 0 ? (
              <SummaryCard
                id="pf-value"
                wide
                label={x.say('inv.home.portfolio.value')}
                value={x.money(positions.totals.value, positions.totals.currency)}
                meta={x.say(
                  sorted.length > 1 && sorted[0] !== sorted.at(-1)
                    ? 'inv.home.portfolio.meta'
                    : 'inv.home.portfolio.meta.one',
                  {
                    n: positions.totals.funds,
                    from: sorted[0] ? x.day(sorted[0]) : '',
                    to: sorted.at(-1) ? x.day(sorted.at(-1) as string) : '',
                  },
                )}
                action={
                  <NextLink className="iv-link inv-on-inverse" href="/portefeuille">
                    {x.say('inv.home.portfolio.go')}
                  </NextLink>
                }
                locale={x.l}
              />
            ) : (
              <EmptyState
                box
                icon="portfolio"
                title={x.say(home ? 'inv.home.file.portfolio.empty' : 'inv.home.portfolio.empty')}
                headingLevel="h3"
              >
                {x.say(
                  home ? 'inv.home.file.portfolio.empty.body' : 'inv.home.portfolio.empty.body',
                )}
              </EmptyState>
            )}
          </section>
          {/* A signatory outside the LP team (J7's Aurélie, by a grant on one order): the entity's
              order to sign, as an LP team's home draws it, never « Aucune souscription en cours »
              beside it (the review of 16 December 2026; INV-33 lists it already). */}
          {/* No card to show (the order waits for 1vest): the retail section, as before. */}
          {lpOpen && (
            <TeamSubscriptions
              subs={subs}
              group={null}
              x={x}
              empty={ongoing.length > 0 ? null : ongoingSection}
            />
          )}
          {(!lpOpen || ongoing.length > 0) && ongoingSection}
          {eventsSection}
          {docsSection}
        </>
      )}

      {adviser && firm && (
        <section className={half('adviser')} aria-labelledby="h-cons">
          <h3 className="iv-t-title-3" id="h-cons">
            {x.say('inv.home.adviser')}
          </h3>
          <AdviserCard
            name={adviser}
            title={
              owner?.adviserFirm?.city
                ? x.say('inv.adviser.title.city', { city: owner.adviserFirm.city })
                : x.say('inv.adviser.title')
            }
            firm={firm}
            color={
              firm === owner?.adviserFirm?.name
                ? (owner?.adviserFirm?.color ?? undefined)
                : undefined
            }
            locale={x.l}
          />
        </section>
      )}

      {/* The update's card (D1 v229 `AccueilMiseAJour`, v228 `AccueilRestreinte`, `AccueilRevue`)
          takes the place of the piece's: one card « Mise à jour de vos informations ». */}
      {refusal ? (
        <section className={half('update')} aria-labelledby="h-maj">
          <h3 className="iv-t-title-3" id="h-maj">
            {x.say('inv.home.file')}
          </h3>
          <Outcome state="idle" title={refusal.title}>
            {refusal.home}
            <span className="inv-outcome-act">
              {!refusal.direct ? (
                <>
                  <ButtonLink variant="secondary" size="sm" href="/profil/dossier" as={NextLink}>
                    {x.say('inv.profile.identity.see')}
                  </ButtonLink>
                  {/* D1 suite v66 3 (#1258): her adviser explains, she writes to them here. */}
                  {refusal.write && (
                    <ButtonLink
                      variant="tertiary"
                      size="sm"
                      href={refusal.write.href}
                      as={NextLink}
                    >
                      {refusal.write.label}
                    </ButtonLink>
                  )}
                </>
              ) : (
                <ButtonLink
                  variant="secondary"
                  size="sm"
                  href="/profil/aide?sujet=investor_file"
                  as={NextLink}
                >
                  {x.say('inv.dossier.held.write')}
                </ButtonLink>
              )}
            </span>
          </Outcome>
        </section>
      ) : update && updateCard ? (
        <section className={half('update')} aria-labelledby="h-maj">
          <h3 className="iv-t-title-3" id="h-maj">
            {x.say(ownEdit ? 'inv.home.file' : 'inv.home.update')}
          </h3>
          {ownEdit ? (
            // « Modification commencée le … » (#974): no date limit, subscribing not blocked.
            <Outcome
              state="idle"
              title={x.say('inv.home.edit.title', { date: x.day(update.since) })}
            >
              {x.say('inv.home.edit.body', { parts: editPartsText })}
              <span className="inv-outcome-act">
                <ButtonLink variant="secondary" size="sm" href={updatePage} as={NextLink}>
                  {x.say('inv.home.edit.go')}
                </ButtonLink>
              </span>
            </Outcome>
          ) : updateState === 'due' ? (
            <Outcome
              state="idle"
              title={x.say('inv.home.update.due.title', { date: x.day(dueBy ?? update.since) })}
            >
              {x.say(`inv.home.update.due.body.${changeKind}` as MessageKey, { country: moved })}
              <span className="inv-outcome-act">
                <ButtonLink variant="secondary" size="sm" href={updatePage} as={NextLink}>
                  {x.say('inv.home.update.todo.go')}
                </ButtonLink>
              </span>
            </Outcome>
          ) : update.sentAt ? (
            // Sent, the illustration reads as done (D1 v228 `AccueilRevue`).
            <Outcome state="resolved" title={x.say('inv.home.update.review.title')}>
              {x.say(`inv.home.update.review.${changeKind}` as MessageKey, {
                date: x.day(update.sentAt),
              })}
              <span className="inv-outcome-act">
                <ButtonLink variant="secondary" size="sm" href={updatePage} as={NextLink}>
                  {x.say('inv.home.update.see')}
                </ButtonLink>
              </span>
            </Outcome>
          ) : (
            <Outcome
              state="idle"
              title={x.say('inv.home.update.late.title', {
                date: x.day(update.answerBy ?? update.since),
              })}
            >
              {x.say('inv.home.update.late.body')}
              <span className="inv-outcome-act">
                <ButtonLink variant="primary" size="sm" href={updatePage} as={NextLink}>
                  {x.say('inv.home.update.late.go')}
                </ButtonLink>
              </span>
            </Outcome>
          )}
        </section>
      ) : expiring && piece.card ? (
        <section className={half('update')} aria-labelledby="h-maj">
          <h3 className="iv-t-title-3" id="h-maj">
            {x.say(piece.card === 'held' ? 'inv.home.file' : 'inv.home.update')}
          </h3>
          <Outcome
            state="idle"
            title={x.say(expiring.passport ? 'inv.home.id.passport' : 'inv.info.id.expires', {
              date: expiring.on,
            })}
          >
            {piece.card === 'held' ? (
              // In review: when the piece is renewed, and no button (`DossierRevueAppels`).
              x.say(expiring.passport ? 'inv.home.id.held.passport' : 'inv.home.id.held.card')
            ) : (
              <>
                {x.say('inv.home.update.body')}
                <span className="inv-outcome-act">{pieceButton}</span>
              </>
            )}
          </Outcome>
        </section>
      ) : emailed ? (
        <section className={half('update')} aria-labelledby="h-maj">
          <h3 className="iv-t-title-3" id="h-maj">
            {x.say('inv.home.file')}
          </h3>
          <Outcome state="idle" title={emailed.title}>
            {emailed.body}
            <span className="inv-outcome-act">
              <ButtonLink variant="secondary" size="sm" href={emailed.href} as={NextLink}>
                {emailed.go}
              </ButtonLink>
            </span>
          </Outcome>
        </section>
      ) : null}

      {offerApp && (
        <section
          // Two columns after « Ce qui est attendu de vous »: the card fills a row left alone.
          className={cardClass(halves)}
          aria-labelledby="h-apps"
        >
          <h3 className="iv-t-title-3" id="h-apps">
            {x.say('inv.home.app')}
          </h3>
          <AppOffer x={x} />
        </section>
      )}

      {cards.length > 0 && (
        <section className="inv-stack inv-wide" aria-labelledby="h-savoir">
          <h3 className="iv-t-title-3" id="h-savoir">
            {x.say('inv.home.know')}
          </h3>
          <div className="inv-know">
            {cards.map((c) => (
              <article key={c.key} className="iv-box inv-stack inv-gap8">
                <Badge tone="plain" className="inv-start">
                  {c.kind}
                </Badge>
                <p className="iv-t-headline inv-flat">{c.fund}</p>
                <p className="iv-t-subhead iv-muted inv-flat">{c.body}</p>
                <p className="inv-flat inv-push">
                  <NextLink className="iv-link iv-t-subhead" href={c.href}>
                    {c.act}
                  </NextLink>
                </p>
              </article>
            ))}
          </div>
        </section>
      )}
      {/* D1 v241 `AccueilVuesEpinglees`: the views pinned from Claire's answers, read on their own. */}
      <Suspense fallback={null}>
        <PinnedViewsSection audience="investor" locale={x.l} />
      </Suspense>
      {/* D1 v236 `AccueilInstit`: the risk line under an LP team's home. */}
      {team && (
        <p className="iv-t-caption iv-muted inv-wide">
          {x.say('inv.risk')} {x.say('ui.line.r2')}
        </p>
      )}
      {home?.state === 'sent' && dossier === 'envoye' && <ShellAskPush />}
      {home?.state === 'sent' && dossier === 'envoye' && (
        <SentToast text={x.say('inv.home.file.sent.toast')} locale={x.l} />
      )}
    </div>
  )
}

function Ongoing({
  sub,
  name,
  line,
  steps,
  suspended,
  refused,
  x,
}: {
  sub: Subscription
  name: string
  line: string
  steps: ReturnType<typeof stepsOf>
  /** A signature a restricted file holds (D1 v228 `AccueilRestreinte`). */
  suspended?: boolean
  /** Unsigned on a file 1vest refused (#981): nothing is expected of anyone online. */
  refused?: boolean
  x: Texts
}) {
  const now = steps.find((s) => s.state === 'current')
  const dots = dotsOf(steps)
  return (
    <div className="iv-box inv-ongoing">
      <div>
        <p className="iv-t-headline">{name}</p>
        <p className="iv-t-footnote iv-muted">{line}</p>
      </div>
      <StatusLine
        label={
          suspended
            ? x.say('inv.home.sign.suspended')
            : x.say(`status.investor.${sub.status}` as Parameters<Texts['say']>[0])
        }
        owner={
          <OwnerBadge
            owner={refused ? 'none' : now?.owner === 'me' ? 'me' : now ? 'other' : 'none'}
            label={
              now?.owner === 'adviser' ? x.say('inv.owner.adviser') : x.say('inv.owner.onevest')
            }
            locale={x.l}
          />
        }
        steps={dots.steps}
        current={dots.current}
      />
      <p className="inv-push">
        <NextLink className="iv-link iv-t-subhead" href={`/souscriptions/${sub.id}`}>
          {x.say('inv.home.ongoing.go')}
        </NextLink>
      </p>
    </div>
  )
}

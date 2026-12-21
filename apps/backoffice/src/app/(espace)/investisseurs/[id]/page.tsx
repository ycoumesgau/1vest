import { Badge, Icon } from '@1vest/ui'
import Link from 'next/link'
import '../records.css'
import { notFound } from 'next/navigation'
import { bo, holderName, holderOf } from '../../../../lib/core'
import {
  adviserRow,
  channelRow,
  FILE_TONE,
  ordersMark,
  type RecordBlock,
  readsAsCompliance,
  type StaffRoles,
  shownBlocks,
} from '../../../../lib/holders'
import { ordersOf, positionsOf } from '../../../../lib/records'
import { words } from '../../../../lib/say'
import { staff } from '../../../../lib/subjects'
import { RecordTabs } from '../../_parts/client'
import { Outcome, one, Page, type Query } from '../../_parts/frame'
import { HeadActions } from '../../_parts/head'
import { EntityRecordPage } from './entity-page'
import {
  Blocks,
  FileBox,
  FollowedBy,
  gateBy,
  RecordHistory,
  Screening,
  VigilanceBox,
} from './parts'
import { DocumentsTab, OrdersTab, PositionsTab, SummaryTab } from './tabs'

export const dynamic = 'force-dynamic'

/**
 * The tabs of the record that have a source in `core` (D3 v94). « Accès » waits for its read
 * (issue #215).
 */
const TABS = [
  'synthese',
  'dossier',
  'positions',
  'souscriptions',
  'documents',
  'historique',
] as const
/** The tabs drawn without the side column (D3 v94: full width, as « Historique »). */
const WIDE: readonly Tab[] = ['positions', 'souscriptions', 'documents', 'historique']
type Tab = (typeof TABS)[number]

/** What the holder read adds to the shape of `lib/core`. */
type RecordHolder = NonNullable<Awaited<ReturnType<typeof holderOf>>> & {
  referent?: { id: string; name: string | null } | null
  adviserFirm?: { id: string; name: string; city: string | null } | null
}

const country = (code: string | undefined, locale: string) => {
  if (!code) return ''
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/**
 * BO-31, the investor record (D3 v92, `BO-31-middle-office`, `BO-31-conformite`,
 * `BO-31-historique`): who the person is, the channel and the household; the blocks of the file
 * with their status, source and validity; on the side, the file's gate and who follows the client
 * for the middle office, or the vigilance and the screening for compliance. The public-function
 * block is compliance's: `core` serves every block to whoever reads the file, and this page shows
 * that one to compliance only (`shownBlocks`), on the portal's server.
 */
export default async function InvestorRecord({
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
  const holder = (await holderOf(id)) as RecordHolder | null
  if (!holder) notFound()
  // BO-33: an LP entity reads its own record (D3 v92 `BO-33-entite`).
  if (holder.type === 'legal_entity') return <EntityRecordPage id={id} query={query} w={w} />
  const roles = w.me?.staffRoles as StaffRoles
  const compliance = readsAsCompliance(roles)
  const tab: Tab = TABS.find((t) => t === one(query.onglet)) ?? 'dossier'
  const [file, names, orders, positions, docs] = await Promise.all([
    holder.file ? bo.file(holder.file.id) : null,
    staff(),
    ordersOf(id),
    tab === 'synthese' || tab === 'positions' ? positionsOf(id) : null,
    // A staff read of a personal document is traced (auth ADR): read only on its tab.
    tab === 'documents' ? bo.holderDocuments(id) : null,
  ])
  const risk = file && compliance ? await bo.risk(file.id) : null
  const name = holderName(holder)
  const she = holder.person?.civility === 'Mme'
  const blocks = shownBlocks((file?.blocks ?? []) as RecordBlock[], roles)
  const identity = (file?.blocks.find((b) => b.kind === 'identity')?.data ?? {}) as Record<
    string,
    unknown
  >
  const tax = (file?.blocks.find((b) => b.kind === 'tax_residence')?.data ?? {}) as Record<
    string,
    unknown
  >
  const birthDate = typeof identity.birthDate === 'string' ? identity.birthDate : null
  const residences = ((tax.residences ?? []) as { country?: string }[])
    .map((r) => country(r.country, locale))
    .filter(Boolean)
  const status = file?.status ?? holder.file?.status ?? null
  const reviewing = status ? ['submitted', 'in_review', 'info_requested'].includes(status) : false
  const advised = holder.channelOfOrigin === 'advised' || Boolean(holder.adviserFirmId)
  const base = `/investisseurs/${id}`
  // D3 v137 `BO-31-conseiller-etats`: a direct client's « Conseiller », her latest request under it.
  const request = adviserRow(holder, she)
  // D3 v140: once she joined a firm, « Conseillé », « Directe jusqu'au … » under it.
  const channel = channelRow(holder, she)
  const subsMark = ordersMark(orders ?? [], { userId: w.me?.user.id, roles: [...(roles ?? [])] })
  const lastName = holder.person?.lastName ?? ''
  return (
    <Page title={name}>
      <Outcome query={query} w={w} />
      <div className="bo-head">
        <Link className="iv-link iv-link--back" href="/investisseurs">
          <Icon name="chevron-left" />
          {say('bo.inv.title')}
        </Link>
        <HeadActions
          actions={
            compliance && file
              ? [
                  {
                    label: say('bo.rec.review.open'),
                    href: `/conformite/dossiers/${file.id}`,
                    primary: true,
                  },
                ]
              : []
          }
          locale={locale}
        />
      </div>
      <div className="iv-box">
        <div className="iv-box__head">
          <h2 className="iv-box__title">{name}</h2>
          {status && (
            <Badge tone={FILE_TONE[status] ?? 'neutral'}>{say(`bo.file.status.${status}`)}</Badge>
          )}
        </div>
        <div className="bo-cols bo-cols--2">
          <dl className="iv-kv">
            {birthDate && (
              <>
                <dt>{say(she ? 'bo.rec.born.f' : 'bo.rec.born')}</dt>
                <dd>{w.date(birthDate)}</dd>
              </>
            )}
            {residences.length > 0 && (
              <>
                <dt>{say('bo.rec.tax')}</dt>
                <dd>{residences.join(', ')}</dd>
              </>
            )}
            <dt>{say('bo.rec.review')}</dt>
            <dd>
              {file?.nextReviewAt ? w.date(file.nextReviewAt) : say('bo.inv.review.at_approval')}
            </dd>
          </dl>
          <dl className="iv-kv">
            <dt>{say('bo.rec.channel')}</dt>
            <dd>
              {say(`bo.channel.${channel.channel}`) || channel.channel}
              {channel.key && (
                <span className="bo-sub">
                  {say(channel.key, { date: w.date(channel.date ?? '') })}
                </span>
              )}
            </dd>
            {request && (
              <>
                <dt>{say('bo.rec.adviser')}</dt>
                <dd>
                  {request.adviser ?? say('bo.rec.adviser.none')}
                  {request.key && (
                    <span className="bo-sub">
                      {say(request.key, {
                        ...request.vars,
                        date: w.date(request.vars?.date ?? ''),
                      })}
                    </span>
                  )}
                </dd>
              </>
            )}
            {advised && lastName && (
              <>
                <dt>{say('bo.rec.household')}</dt>
                <dd>
                  {say('bo.rec.household.name', { name: lastName })}
                  <span className="bo-sub">
                    {say(she ? 'bo.rec.household.alone.f' : 'bo.rec.household.alone')}
                  </span>
                </dd>
              </>
            )}
          </dl>
        </div>
      </div>
      <RecordTabs
        label={say('bo.rec.tabs')}
        locale={locale}
        tabs={TABS.map((t) => ({
          href: `${base}?onglet=${t}`,
          label: say(`bo.rec.tab.${t}`),
          current: t === tab,
          ...(t === 'dossier' && reviewing
            ? compliance
              ? { count: 1, todo: true, said: say('bo.rec.tab.dossier.todo') }
              : // D3 v94: blue while someone else has it (`iv-apptab__count--info`).
                { points: { info: 1 }, said: say('bo.rec.tab.dossier.progress') }
            : {}),
          ...(t === 'souscriptions' && subsMark
            ? subsMark.mine
              ? {
                  count: subsMark.count,
                  todo: true,
                  said: say(
                    subsMark.count === 1 ? 'bo.rec.tab.subs.mine' : 'bo.rec.tab.subs.mine.many',
                    { n: subsMark.count },
                  ),
                }
              : {
                  points: { info: subsMark.count },
                  said: say(
                    subsMark.count === 1 ? 'bo.rec.tab.subs.other' : 'bo.rec.tab.subs.other.many',
                    { n: subsMark.count },
                  ),
                }
            : {}),
        }))}
      />
      {!WIDE.includes(tab) && (
        <div className="iv-pagecols">
          <div className="iv-pagecols__main">
            {tab === 'dossier' && <Blocks blocks={blocks} w={w} she={she} />}
            {tab === 'synthese' && (
              <SummaryTab
                orders={orders ?? []}
                read={positions}
                file={file}
                review={reviewing && file ? gateBy(file, names, w) : null}
                w={w}
                she={she}
                base={base}
              />
            )}
          </div>
          <aside
            className={`iv-pagecols__side${compliance ? '' : ' iv-pagecols__side--stay'}`}
            aria-label={say(compliance ? 'bo.rec.side.compliance' : 'bo.rec.side.office')}
          >
            {compliance && file ? (
              <VigilanceBox file={file} risk={risk} names={names} w={w} />
            ) : (
              <FileBox file={file} names={names} w={w} />
            )}
            {advised && (
              <FollowedBy
                firm={holder.adviserFirm ?? null}
                referent={holder.referent ?? null}
                w={w}
              />
            )}
            {compliance && file && <Screening lines={file.screening ?? []} w={w} />}
          </aside>
        </div>
      )}
      {tab === 'positions' && <PositionsTab read={positions} orders={orders ?? []} w={w} />}
      {tab === 'souscriptions' && (
        <OrdersTab
          orders={orders}
          w={w}
          firm={advised ? (holder.adviserFirm?.name ?? null) : null}
        />
      )}
      {tab === 'documents' && (
        <DocumentsTab
          docs={docs}
          orders={orders ?? []}
          w={w}
          q={one(query.q) ?? ''}
          base={base}
          advised={advised}
          whose={holder.person ? (she ? 'f' : 'm') : 'holder'}
        />
      )}
      {tab === 'historique' && (
        <RecordHistory id={id} w={w} names={names} compliance={compliance} she={she} />
      )}
    </Page>
  )
}

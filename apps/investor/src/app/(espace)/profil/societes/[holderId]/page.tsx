import { keys, t } from '@1vest/i18n'
import { PageHead } from '@1vest/portal/client'
import {
  Badge,
  ButtonLink,
  DocumentRow,
  Icon,
  KeyFacts,
  List,
  ListItem,
  OwnerBadge,
  StatusBanner,
} from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import { ApprovedBanner, CompanyFileScreen } from '@/components/company-file'
import { SentToast } from '@/components/file/sent-toast'
import {
  barOf,
  blocksOf,
  type CompanyReads,
  type CompanySection,
  companyHref,
  companyOrderHref,
  signerOffice,
  titleOf,
  updateChecks,
  withHim,
} from '@/lib/company-file'
import { readCompanyFile } from '@/lib/company-file-read'
import { api } from '@/lib/core'
import { nameOf } from '@/lib/entity-people'
import { sayer, type Texts } from '@/lib/text'

/**
 * #1247 « Dossier de … » (D1 (suite) v64 `SocieteDossier`, `SocieteDossierEtats`,
 * `MSocieteDossier`): the file of a firm's company, as its legal representative reads it in his
 * own space. While it is with him, the five blocks to confirm, each value with its mark, then
 * « Signer pour la société » (2 a to 2 e); an update his adviser prepared, its blocks alone and
 * their « avant » (5 b); once signed, 1vest's review and its steps (4 a); approved, the
 * company's subscriptions (4 b). `core` reads and decides; a company that is not his is a 404.
 */
export default async function CompanyFilePage({
  params,
  searchParams,
}: {
  params: Promise<{ holderId: string }>
  searchParams: Promise<{ signe?: string; confirmee?: string }>
}) {
  const { holderId } = await params
  const query = await searchParams
  const reads = await readCompanyFile(holderId)
  if (!reads) notFound()
  const x = await sayer()
  const { review } = reads
  const href = companyHref(review.holderId)
  const adviser = review.preparedBy?.name ?? ''
  const office = signerOffice(reads)
  const update = review.update !== null && review.lock !== 'status'
  const open = withHim(review.status) && (update || !review.update)
  const approved = review.status === 'approved' && !update
  const officeWord =
    office && ['president', 'chief_executive', 'manager'].includes(office)
      ? x.say(`inv.cf.office.${office}` as 'inv.cf.office.president')
      : x.say(`inv.cf.office.${review.signer.role}`)
  const reference = reads.people?.rule.reference ?? null
  const accepted = review.signer.powersAcceptedAt
  const title = x.say(update ? 'inv.cf.update.title' : 'inv.cf.title', { company: review.name })
  const head = <PageHead title={title} back={{ href: '/profil', label: x.say('inv.cf.back') }} />

  if (open) {
    const blocks = blocksOf(reads, x)
    const bar = barOf(blocks, adviser, x)
    const days: Partial<Record<CompanySection, string>> = Object.fromEntries(
      review.sections.flatMap((s) => (s.confirmedAt ? [[s.key, x.day(s.confirmedAt)]] : [])),
    )
    const texts = Object.fromEntries(
      keys.filter((k) => k.startsWith('inv.cf.')).map((k) => [k, t(k, x.l)]),
    )
    const changed = review.sections.filter((s) => s.changedAt)
    const changedAt = changed
      .map((s) => s.changedAt as string)
      .sort()
      .at(-1)
    return (
      <div className="inv-stack inv-gap24">
        {head}
        {!update && (
          <KeyFacts
            facts={[
              {
                label: x.say('inv.cf.fact.file'),
                value: x.say('inv.cf.fact.file.to_sign'),
                sub: review.sentAt
                  ? x.say('inv.cf.fact.file.prepared', { adviser, date: x.day(review.sentAt) })
                  : undefined,
              },
              {
                label: x.say('inv.cf.fact.role'),
                value: officeWord,
                sub: x.say(reference ? 'inv.cf.fact.role.rule' : 'inv.cf.fact.role.rule.bare'),
              },
              {
                label: x.say('inv.cf.fact.next'),
                value: x.say('inv.cf.fact.next.value'),
                sub: x.say('inv.cf.fact.next.sub'),
              },
            ]}
          />
        )}
        <p className="iv-confirm__by inv-flat">
          <Icon name="person" />
          <span>
            {update
              ? x.say(changed.length > 1 ? 'inv.cf.update.intro.many' : 'inv.cf.update.intro', {
                  adviser,
                  n: changed.length,
                  date: changedAt ? x.day(changedAt) : '',
                })
              : x.say('inv.cf.intro', {
                  adviser,
                  date: review.sentAt ? x.day(review.sentAt) : '',
                })}
          </span>
        </p>
        {/* « Ce qui reste, et pour qui » above the blocks, and under them on a phone (6 a). */}
        {!update && (
          <div className="inv-wide-only">
            <LeftList reads={reads} office={office} x={x} id="h-cf-left" />
          </div>
        )}
        <section
          className="inv-stack inv-gap16"
          aria-labelledby={update ? undefined : 'h-cf-blocks'}
        >
          {!update && (
            <h2 className="iv-t-title-3 inv-flat" id="h-cf-blocks">
              {x.say('inv.cf.blocks.title')}
            </h2>
          )}
          <CompanyFileScreen
            holderId={review.holderId}
            fileId={review.fileId}
            company={review.name}
            adviser={adviser}
            mode={update ? 'update' : 'review'}
            blocks={blocks}
            bar={bar}
            confirmedDays={days}
            signHref={`${href}/signer`}
            updateSigns={review.update?.signs ?? false}
            updateBox={x.say(changed.length > 1 ? 'inv.cf.update.box.many' : 'inv.cf.update.box', {
              company: review.name,
              title: titleOf(review, office, x, true),
            })}
            doneHref={`${href}?confirmee=1`}
            laterHref={update ? '/' : '/profil'}
            rest={
              update ? (
                <section className="inv-stack inv-gap12" aria-labelledby="h-cf-rest">
                  <h2 className="iv-t-headline inv-flat" id="h-cf-rest">
                    {x.say('inv.cf.rest.title')}
                  </h2>
                  <List>
                    {review.sections
                      .filter((s) => s.state === 'unchanged')
                      .map((s) => (
                        <ListItem
                          key={s.key}
                          icon="check"
                          title={blockTitle(s.key, reads, x)}
                          meta={
                            review.approvedAt
                              ? x.say('inv.cf.rest.unchanged', { date: x.day(review.approvedAt) })
                              : undefined
                          }
                        />
                      ))}
                  </List>
                </section>
              ) : (
                <>
                  <div className="inv-narrow-only">
                    <LeftList reads={reads} office={office} x={x} id="h-cf-left-m" />
                  </div>
                  <p className="iv-t-footnote iv-muted inv-flat">
                    <b>{x.say('inv.cf.privacy.title')}</b> {x.say('inv.cf.privacy')}{' '}
                    <NextLink className="iv-link iv-nowrap" href="/confidentialite">
                      {x.say('inv.cf.privacy.more')}
                    </NextLink>
                  </p>
                </>
              )
            }
            texts={texts}
            locale={x.l}
          />
        </section>
      </div>
    )
  }

  // Signed, or confirmed: 1vest's review (4 a, 5 c); approved, the company's subscriptions (4 b).
  const signed = review.signed
  const hour = (at: string) => x.hour(at)
  const category = reads.identity?.categoryDecision?.value ?? null
  const subscriptions = approved
    ? (await api.subscriptions()).filter((s) => s.holderId === review.holderId)
    : []
  const funds = await Promise.all(subscriptions.map((s) => api.fund(s.fundId)))
  // An update he confirmed, in 1vest's review (D1 (suite) v70 6 a, 6 b): its steps alone.
  const reviewing = !approved && review.update !== null
  const changedKeys = review.sections.filter((s) => s.changedAt).map((s) => s.key)
  const latest = review.sections
    .filter((s) => s.changedAt)
    .sort((a, b) => (a.changedAt as string).localeCompare(b.changedAt as string))
    .at(-1)
  const checks = updateChecks(
    changedKeys,
    changedKeys.includes('identity') && review.extract !== null,
    x,
  )
  // The approval the update started from: its sending cleared the file's (`core`).
  const startedFrom = review.update?.approvedAt ?? review.approvedAt
  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
  const closed = approved ? review.updateApproved : null
  const steps: {
    key: string
    label: string
    state: 'done' | 'current' | 'todo'
    meta: string | undefined
  }[] = reviewing
    ? [
        {
          key: 'entered',
          label: x.say('inv.cf.track.update.entered'),
          state: 'done',
          meta: latest?.changedAt
            ? x.say('inv.cf.track.prepared.meta', {
                name: latest.changedBy?.name || adviser,
                date: x.day(latest.changedAt),
              })
            : undefined,
        },
        {
          key: 'signed',
          label: x.say(
            review.update?.signs ? 'inv.cf.track.update.signed' : 'inv.cf.track.update.confirmed',
          ),
          state: 'done',
          meta: signed
            ? x.say('inv.cf.track.signed.meta', { date: x.day(signed.at), hour: hour(signed.at) })
            : undefined,
        },
        {
          key: 'checked',
          label: x.say('inv.cf.track.update.checked'),
          state: 'current',
          meta: checks ? cap(checks) : undefined,
        },
      ]
    : [
        {
          key: 'prepared',
          label: x.say('inv.cf.track.prepared'),
          state: 'done',
          meta: review.sentAt
            ? x.say('inv.cf.track.prepared.meta', { name: adviser, date: x.day(review.sentAt) })
            : undefined,
        },
        {
          key: 'signed',
          label: x.say('inv.cf.track.signed'),
          state: 'done',
          meta: signed
            ? x.say('inv.cf.track.signed.meta', { date: x.day(signed.at), hour: hour(signed.at) })
            : undefined,
        },
        {
          key: 'validated',
          label: x.say('inv.cf.track.validated'),
          state: approved ? 'done' : 'current',
          meta:
            approved && review.approvedAt
              ? x.say(
                  reference ? 'inv.cf.track.validated.done' : 'inv.cf.track.validated.done.bare',
                  { date: x.day(review.approvedAt), reference: reference ?? '' },
                )
              : x.say(
                  reference ? 'inv.cf.track.validated.meta' : 'inv.cf.track.validated.meta.bare',
                  { reference: reference ?? '' },
                ),
        },
        {
          key: 'subscriptions',
          label: x.say('inv.cf.track.subscriptions'),
          state: 'todo',
          // None prepared yet (7 a): the step says what comes next.
          meta:
            approved && subscriptions.length === 0
              ? x.say('inv.cf.track.subscriptions.none', { adviser })
              : x.say('inv.cf.track.subscriptions.meta'),
        },
      ]
  return (
    <div className="inv-stack inv-gap24">
      {head}
      {query.confirmee && !approved && (
        <StatusBanner tone="success" title={x.say('inv.cf.update.done.title')} wide locale={x.l}>
          {x.say(review.extract ? 'inv.cf.update.done.text.extract' : 'inv.cf.update.done.text', {
            date: x.day(signed?.at ?? new Date().toISOString()),
            adviser,
          })}
        </StatusBanner>
      )}
      <KeyFacts
        facts={
          approved
            ? [
                {
                  label: x.say('inv.cf.fact.file'),
                  value: x.say('inv.cf.fact.file.up_to_date'),
                  sub: review.approvedAt
                    ? x.say('inv.cf.fact.file.approved', { date: x.day(review.approvedAt) })
                    : undefined,
                },
                {
                  label: x.say('inv.cf.fact.role'),
                  value: officeWord,
                  sub: accepted
                    ? x.say('inv.cf.fact.role.accepted', { date: x.day(accepted) })
                    : undefined,
                },
                ...(category
                  ? [
                      {
                        label: x.say('inv.cf.fact.category'),
                        value: x.say(`inv.cf.category.${category}` as 'inv.cf.category.retail'),
                        sub: x.say('inv.cf.fact.category.sub'),
                      },
                    ]
                  : []),
              ]
            : reviewing
              ? [
                  {
                    label: x.say('inv.cf.fact.update'),
                    value: x.say('inv.cf.fact.file.in_review'),
                    sub: signed
                      ? x.say('inv.cf.fact.file.in_review.since', { date: x.day(signed.at) })
                      : undefined,
                  },
                  {
                    label: x.say('inv.cf.fact.changes'),
                    value: changedKeys.map((k) => blockTitle(k, reads, x)).join(', '),
                    sub:
                      changedKeys.includes('identity') && review.extract
                        ? x.say('inv.cf.fact.changes.extract', { date: x.day(review.extract.on) })
                        : undefined,
                  },
                  {
                    label: x.say('inv.cf.rest.title'),
                    value: x.say('inv.cf.fact.rest'),
                    sub: startedFrom
                      ? x.say('inv.cf.fact.file.approved', { date: x.day(startedFrom) })
                      : undefined,
                  },
                ]
              : [
                  {
                    label: x.say('inv.cf.fact.file'),
                    value: x.say('inv.cf.fact.file.in_review'),
                    sub: signed
                      ? x.say('inv.cf.fact.file.in_review.since', { date: x.day(signed.at) })
                      : undefined,
                  },
                  ...(signed
                    ? [
                        {
                          label: x.say('inv.cf.fact.signed'),
                          value: x.day(signed.at),
                          sub: x.say('inv.cf.fact.signed.sub', { hour: hour(signed.at) }),
                        },
                      ]
                    : []),
                  {
                    label: x.say('inv.cf.fact.role'),
                    value: officeWord,
                    sub: accepted
                      ? x.say('inv.cf.fact.role.accepted.bare', { date: x.day(accepted) })
                      : x.say('inv.cf.fact.role.to_accept'),
                  },
                ]
        }
      />
      {approved ? (
        query.confirmee ? null : (
          <ApprovedBanner
            id={`${review.holderId}:${review.approvedAt ?? ''}`}
            title={x.say(closed ? 'inv.cf.update.approved.title' : 'inv.cf.approved.title')}
            text={x.say(
              closed
                ? closed.sections.includes('identity') && review.extract
                  ? 'inv.cf.update.approved.text.extract'
                  : 'inv.cf.update.approved.text'
                : 'inv.cf.approved.text',
              {
                company: review.name,
                date: review.approvedAt ? x.day(review.approvedAt) : '',
              },
            )}
            locale={x.l}
          />
        )
      ) : (
        <StatusBanner
          tone="info"
          icon="hourglass"
          title={x.say(reviewing ? 'inv.cf.review.update.title' : 'inv.cf.review.title')}
          wide
          actions={
            <ButtonLink
              variant="secondary"
              size="sm"
              href="/profil/aide?sujet=investor_file"
              as={NextLink}
            >
              {x.say('inv.cf.review.write')}
            </ButtonLink>
          }
          locale={x.l}
        >
          {reviewing
            ? x.say('inv.cf.review.update.text', { what: checks })
            : x.say('inv.cf.review.text')}
        </StatusBanner>
      )}
      {/* The steps beside what was confirmed and signed (4 a), or the company's subscriptions (4 b). */}
      <div className="inv-cols">
        <List>
          {steps.map((step) => (
            <ListItem
              key={step.key}
              icon={
                step.state === 'done'
                  ? 'check-circle'
                  : step.state === 'current'
                    ? 'hourglass'
                    : 'circle'
              }
              title={step.label}
              meta={step.meta}
              trail={
                <Badge
                  tone={
                    step.state === 'done' ? 'success' : step.state === 'current' ? 'info' : 'plain'
                  }
                >
                  {x.say(
                    step.state === 'done'
                      ? 'inv.cf.track.done'
                      : step.state === 'current'
                        ? 'inv.cf.track.current'
                        : 'inv.cf.track.todo',
                  )}
                </Badge>
              }
            />
          ))}
        </List>
        <div className="inv-stack inv-gap16">
          {/* The section comes with the first subscription prepared, never empty (D1 (suite) v70 7 a). */}
          {approved && subscriptions.length > 0 ? (
            <section className="inv-stack inv-gap12" aria-labelledby="h-cf-subs">
              <h2 className="iv-t-title-3 inv-flat" id="h-cf-subs">
                {x.say('inv.cf.subs.title')}
              </h2>
              <List>
                {subscriptions.map((s, i) => (
                  <ListItem
                    key={s.id}
                    icon="signature"
                    title={funds[i]?.name ?? s.reference}
                    meta={x.say('inv.cf.subs.meta', {
                      adviser,
                      date: x.day(s.createdAt),
                      company: review.name,
                    })}
                    trail={
                      <span className="iv-hstack" style={{ gap: 8 }}>
                        <ButtonLink
                          variant="secondary"
                          size="sm"
                          href={`/souscriptions/${s.id}`}
                          as={NextLink}
                        >
                          {x.say('inv.home.see')}
                          <span className="iv-sr">{x.say('inv.home.see.sr')}</span>
                        </ButtonLink>
                        {/* Signed through INV-52 to INV-54 like his own (4 c). */}
                        {s.status === 'awaiting_signature' && (
                          <ButtonLink
                            variant="primary"
                            size="sm"
                            href={companyOrderHref(s.id)}
                            as={NextLink}
                          >
                            {x.say('inv.cf.subs.sign')}
                          </ButtonLink>
                        )}
                      </span>
                    }
                  />
                ))}
              </List>
            </section>
          ) : (
            <>
              <section className="inv-stack inv-gap12" aria-labelledby="h-cf-info">
                <h2 className="iv-t-title-3 inv-flat" id="h-cf-info">
                  {x.say('inv.cf.info.title')}
                </h2>
                <List>
                  {review.sections.map((s) =>
                    reviewing ? (
                      // In an update's review (6 a): the changed block « En revue », the others
                      // unchanged since the approval.
                      s.changedAt ? (
                        <ListItem
                          key={s.key}
                          icon="check-circle"
                          title={blockTitle(s.key, reads, x)}
                          meta={
                            signed
                              ? x.say('inv.cf.info.changed', { date: x.day(signed.at) })
                              : undefined
                          }
                          trail={<Badge tone="info">{x.say('inv.cf.info.in_review')}</Badge>}
                        />
                      ) : (
                        <ListItem
                          key={s.key}
                          icon="check"
                          title={blockTitle(s.key, reads, x)}
                          meta={
                            startedFrom
                              ? x.say('inv.cf.rest.unchanged', { date: x.day(startedFrom) })
                              : undefined
                          }
                        />
                      )
                    ) : (
                      <ListItem
                        key={s.key}
                        icon="check-circle"
                        title={blockTitle(s.key, reads, x)}
                        meta={
                          s.confirmedAt
                            ? x.say('inv.cf.confirmed.on', { date: x.day(s.confirmedAt) })
                            : undefined
                        }
                      />
                    ),
                  )}
                </List>
              </section>
              {!reviewing && signed && review.documents.length > 0 && (
                <section className="inv-stack inv-gap12" aria-labelledby="h-cf-signed">
                  <h2 className="iv-t-title-3 inv-flat" id="h-cf-signed">
                    {x.say('inv.cf.signed.title')}
                  </h2>
                  <List>
                    {review.documents.map((d) => (
                      <DocumentRow
                        key={d.key}
                        title={x.say(`inv.cf.doc.${d.key}`)}
                        type="PDF"
                        meta={x.say('inv.cf.doc.signed', {
                          date: x.day(signed.at),
                          hour: hour(signed.at),
                        })}
                        href={`${href}/documents/${d.key}`}
                        locale={x.l}
                      />
                    ))}
                  </List>
                </section>
              )}
            </>
          )}
        </div>
      </div>
      {query.signe && signed && (
        <SentToast
          text={x.say('inv.cf.sign.done', { company: review.name })}
          page={href}
          locale={x.l}
        />
      )}
    </div>
  )
}

/** « Ce qui reste, et pour qui » (2 a): confirm, sign, then 1vest. */
function LeftList({
  reads,
  office,
  x,
  id,
}: {
  reads: CompanyReads
  office: string | null
  x: Texts
  id: string
}) {
  const reference = reads.people?.rule.reference ?? null
  return (
    <section className="inv-stack inv-gap12" aria-labelledby={id}>
      <h2 className="iv-t-title-3 inv-flat" id={id}>
        {x.say('inv.cf.left.title')}
      </h2>
      <List>
        <ListItem
          icon="fact-check"
          title={x.say('inv.cf.left.confirm')}
          meta={x.say('inv.cf.left.confirm.meta')}
          trail={<OwnerBadge owner="me" locale={x.l} />}
        />
        <ListItem
          icon="signature"
          title={x.say('inv.cf.left.sign')}
          meta={x.say('inv.cf.left.sign.meta', { title: titleOf(reads.review, office, x) })}
          trail={<OwnerBadge owner="me" locale={x.l} />}
        />
        <ListItem
          icon="shield-check"
          title={x.say('inv.cf.left.validate')}
          meta={reference ? x.say('inv.cf.left.validate.meta', { reference }) : undefined}
          trail={
            <OwnerBadge
              owner="other"
              icon="shield-check"
              label={x.say('inv.cf.owner.onevest')}
              locale={x.l}
            />
          }
        />
      </List>
    </section>
  )
}

/** A block's name in a list: « Personnes : Étienne Rouvière » (4 a), as the page titles it. */
function blockTitle(key: CompanySection, reads: CompanyReads, x: Texts) {
  const people = reads.people?.persons ?? []
  return key === 'people' && people.length > 0
    ? x.say('inv.cf.block.people.named', { names: people.map(nameOf).join(', ') })
    : x.say(`inv.cf.block.${key}`)
}

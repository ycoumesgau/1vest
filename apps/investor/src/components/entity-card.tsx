import { Badge, type BadgeTone, ButtonLink, KeyValue, Link, Mark, StatusBanner } from '@1vest/ui'
import NextLink from 'next/link'
import { OpenEntityUpdate } from '@/components/entity-open'
import {
  badgeOf,
  type EntityBadge,
  type EntityFileState,
  type FileStatus,
  reviewPast,
} from '@/lib/entities'
import type { GroupEntity, GroupView } from '@/lib/group'
import type { Texts } from '@/lib/text'

const TONE: Record<EntityBadge, BadgeTone> = {
  to_complete: 'plain',
  in_review: 'info',
  to_correct: 'warning',
  rejected: 'error',
  review_due: 'warning',
  up_to_date: 'success',
}

/** An entity's card (D1 v249, v52 11 a-e and 12 e). */
export function EntityCard({
  entity,
  file,
  view,
  x,
}: {
  entity: GroupEntity
  file: EntityFileState | null
  view: Pick<GroupView, 'lines' | 'today'>
  x: Texts
}) {
  const status = file?.status ?? entity.file?.status ?? null
  const nextReviewAt = entity.file?.nextReviewAt ?? null
  const approvedAt = entity.file?.approvedAt ?? null
  const badge = status ? badgeOf(status as FileStatus, nextReviewAt, view.today) : null
  const past = reviewPast(nextReviewAt, view.today)
  const line = [
    entity.legalForm,
    entity.registration
      ? entity.registration.siren
        ? x.say('inv.entities.siren', { number: spaced(entity.registration.number) })
        : entity.registration.number
      : null,
    entity.city,
  ]
    .filter(Boolean)
    .join(' · ')

  const fileText = (): string | null => {
    switch (status) {
      case null:
        return null
      case 'draft':
        return file?.sectionsLeft
          ? file.sectionsLeft === 1
            ? x.say('inv.entities.file.draft.one')
            : x.say('inv.entities.file.draft.many', { n: file.sectionsLeft })
          : x.say('inv.entities.file.draft')
      case 'submitted':
      case 'in_review':
        return file?.sentAt
          ? x.say(file.sentAsUpdate ? 'inv.entities.file.sent_update' : 'inv.entities.file.sent', {
              date: x.day(file.sentAt),
            })
          : x.say('inv.entities.file.sent.undated')
      case 'info_requested':
        return file?.returned
          ? file.sentAt
            ? x.say('inv.entities.file.returned', {
                sent: x.day(file.sentAt),
                date: x.day(file.returned.at),
              })
            : x.say('inv.entities.file.returned.undated', { date: x.day(file.returned.at) })
          : null
      case 'rejected':
        return file?.rejectedAt
          ? x.say('inv.entities.file.rejected', { date: x.day(file.rejectedAt) })
          : x.say('inv.entities.file.rejected.undated')
      default:
        return approvedAt ? x.say('inv.entities.file.approved', { date: x.day(approvedAt) }) : null
    }
  }

  const nextText = () => {
    if (status === null || status === 'rejected') return null
    if (status === 'submitted' || status === 'in_review')
      return x.say(
        file?.sentAsUpdate ? 'inv.entities.next.after_review' : 'inv.entities.next.at_approval',
      )
    if (status === 'draft' || status === 'info_requested')
      return x.say('inv.entities.next.at_approval')
    // An approved file with no review date set says none, rather than « at the approval ».
    if (!nextReviewAt) return null
    return past ? (
      <>
        {x.say('inv.entities.next.past', { date: x.day(nextReviewAt) })}
        <Mark icon="warning" text={x.say('inv.entities.next.mark')} />
      </>
    ) : (
      x.say('inv.entities.next.before', { date: x.day(nextReviewAt) })
    )
  }

  const subscriptions = [
    ...view.lines
      .filter((l) => l.holderId === entity.holderId && l.committed > 0)
      .map((l) => ({
        key: `line-${l.fund.id}`,
        text: x.say('inv.entities.subs.confirmed', {
          fund: l.fund.name,
          amount: x.money(l.committed),
        }),
      })),
    ...entity.pending.map((p) => ({
      key: p.subscriptionId,
      text:
        p.amount === null
          ? x.say('inv.entities.subs.unset', { fund: p.fund.name })
          : x.say(`inv.entities.subs.${p.state}`, {
              fund: p.fund.name,
              amount: x.money(p.amount, p.currency),
            }),
    })),
  ]

  const fileValue = fileText()
  const next = nextText()
  const items = [
    ...(fileValue ? [{ key: 'file', label: x.say('inv.entities.file'), value: fileValue }] : []),
    ...(next ? [{ key: 'next', label: x.say('inv.entities.next'), value: next }] : []),
    {
      key: 'subscriptions',
      label: x.say('inv.entities.subscriptions'),
      value:
        subscriptions.length > 0 ? (
          <span className="inv-entity__subs">
            {subscriptions.map((s) => (
              <span key={s.key}>{s.text}</span>
            ))}
          </span>
        ) : (
          x.say(
            status === 'rejected' ? 'inv.entities.subs.none.rejected' : 'inv.entities.subs.none',
          )
        ),
    },
    {
      key: 'users',
      label: x.say('inv.entities.users'),
      value: (
        <>
          {entity.people === 1
            ? x.say('inv.entities.people.one')
            : x.say('inv.entities.people.many', { n: entity.people })}{' '}
          <Link href="/equipe" locale={x.l}>
            {x.say('inv.entities.team')}
          </Link>
        </>
      ),
    },
  ]

  // « Mettre à jour » for an approved file the session may fill (v52 11: never otherwise).
  const updatable =
    !!file?.mayAct && (status === 'approved' || status === 'update_due' || status === 'restricted')
  // Nothing to do while 1vest reviews it or once it refused it: « Écrire à 1vest » (#938, #1009).
  const write = status === 'submitted' || status === 'in_review' || status === 'rejected'
  // The entity's file outside any order (#1176, D1 (suite) v61): « Reprendre le dossier » on a
  // draft, « Corriger » once 1vest asks, for who may fill it; « Voir le dossier » otherwise.
  const dossier = `/entites/${entity.holderId}/dossier`
  const resume = !!file?.mayAct && status === 'draft'
  const correct = !!file?.mayAct && status === 'info_requested'
  const see = status !== null && status !== 'draft'
  const head = `e-${entity.holderId}`
  return (
    <section className="iv-box inv-entity" aria-labelledby={head}>
      <div className="iv-box__head">
        <h2 className="iv-box__title" id={head}>
          {entity.name}
        </h2>
        {badge && <Badge tone={TONE[badge]}>{x.say(`inv.entities.badge.${badge}`)}</Badge>}
      </div>
      {line && <p className="iv-t-footnote iv-muted inv-entity__line">{line}</p>}
      {status === 'info_requested' && file?.returned && (
        <StatusBanner tone="warning" wide title={x.say('inv.entities.returned.title')} locale={x.l}>
          {file.returned.message ?? file.returned.subject}
        </StatusBanner>
      )}
      <KeyValue items={items} stacked />
      {(updatable || write || resume || correct || see) && (
        <div className="iv-box__foot inv-entity__foot">
          {see && (
            <ButtonLink href={dossier} variant="tertiary" size="sm" as={NextLink}>
              {x.say('inv.entities.see')}
            </ButtonLink>
          )}
          {(resume || correct) && (
            <ButtonLink href={`${dossier}?section=next`} variant="primary" size="sm" as={NextLink}>
              {x.say(resume ? 'inv.entities.resume' : 'inv.entities.correct')}
            </ButtonLink>
          )}
          {write && (
            <Link href="/profil/aide?sujet=investor_file" locale={x.l}>
              <span className="iv-t-footnote">{x.say('inv.entities.write')}</span>
            </Link>
          )}
          {updatable && (
            <OpenEntityUpdate
              holderId={entity.holderId}
              label={x.say('inv.entities.update')}
              failed={x.say('inv.entities.update.failed')}
              primary={badge === 'review_due'}
            />
          )}
        </div>
      )}
    </section>
  )
}

/** « 900 000 025 »: a SIREN by threes, as the frame prints it. */
const spaced = (number: string) => number.replace(/\s/g, '').replace(/(\d{3})(?=\d)/g, '$1 ')

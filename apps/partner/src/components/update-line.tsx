import '../app/(espace)/clients/foyers/household.css'
import { type Locale, t } from '@1vest/i18n'
import { ButtonLink, ListItem, OwnerBadge } from '@1vest/ui'
import type { HouseholdFile, UpdateDue } from '../lib/core'
import { clock, day, say } from '../lib/format'
import { genderOf, of, roleOf } from '../lib/household'
import { callTexts, inviteTexts, nameOf } from '../lib/update-texts'
import { actionsOf, dueOf, type Step, stepLabel, stepNote, stepOf, whatOf } from '../lib/updates'
import { RemindButton } from './household-actions'
import { CallClient, InviteClient } from './updates'

type Subscriber = HouseholdFile['subscribers'][number]

/** « , son président », « , sa présidente »: a company's signer, after their name. */
export function roleText(
  type: 'legal_representative' | 'authorised_signatory',
  legalForm: string | null,
  civility: string | null | undefined,
  locale: Locale,
) {
  const g = genderOf(civility)
  return say(`partner.household.reminders.role.${g}`, locale, {
    role: roleOf(type, legalForm, g, locale),
  })
}

/**
 * The role of the person a line reminds, from the household's subscriber: only when that
 * subscriber's signatory is the person `core` reminds, so a role never names someone else.
 */
export function signerRole(
  subscriber: Subscriber | undefined,
  line: UpdateDue | null | undefined,
  locale: Locale,
) {
  const who = subscriber?.signatory
  if (!who || who.type === 'self' || !line?.remind) return ''
  if (who.personId !== line.remind.to.personId) return ''
  return roleText(who.type, subscriber.legalForm, who.civility, locale)
}

/** In 1vest's hands, as `actionsOf` reads it: sent, or a file in review that is not an update. */
const withOnevest = (line: UpdateDue, step: Step) =>
  step === 'sent' || line.status === 'submitted' || line.status === 'in_review'

export type LineOwner = 'me' | 'client' | 'onevest'

/**
 * Who acts on a line (D2 v193 `PAR-21-attendu`): 1vest on a file in its hands; the client while
 * a reminder can reach them (« Relancer … », « Rappeler … de signer »); else the adviser, who
 * invites, sends the invitation again, calls, or completes a file `core` reminds nobody of.
 */
export function lineOwner(line: UpdateDue, now = new Date()): LineOwner {
  const step = stepOf(line)
  if (withOnevest(line, step)) return 'onevest'
  return actionsOf(line, step, now).remind === 'remind' ? 'client' : 'me'
}

const RANK: Record<LineOwner, number> = { me: 0, client: 1, onevest: 2 }

/** « À vous d'agir », then « Votre client », then « 1vest »; at equal owner, the nearest due. */
export function byOwner(now = new Date()) {
  return (a: UpdateDue, b: UpdateDue) =>
    RANK[lineOwner(a, now)] - RANK[lineOwner(b, now)] ||
    (a.dueOn ?? '').localeCompare(b.dueOn ?? '')
}

/** « Vous avez été prévenu … » after a step's label and a colon. */
const lower = (text: string) => text.replace(/^./, (c) => c.toLowerCase())

/**
 * A subscriber's line in « Ce qui est attendu », on PAR-21-foyer and on the client's own page
 * (D2 v193 `PAR-21-attendu`), as `core` serves it to PAR-26 (`updates-due?holder=`). The title
 * says a review or an update; the small line what is to update, the due date and the step, as
 * PAR-26's « Étape » column; the trail the button PAR-26 offers and who acts.
 */
export function UpdateLine({
  line,
  name,
  role,
  self = false,
  householdId,
  clientId,
  invite = true,
  adviser,
  locale,
  now = new Date(),
}: {
  line: UpdateDue
  /** The subscriber, as the page names it; null on its own page (« Mise à jour du dossier »). */
  name: string | null
  /** « , son président » after the name of who signs for a company; empty for a person. */
  role: string
  /** The person reminded is the page's client: « 1 relance, le … », with no name. */
  self?: boolean
  /** The page the reminder is asked from, read again after it: the household's, or a client's. */
  householdId?: string
  clientId?: string
  /**
   * Whether the line invites, or sends the invitation again: not on a client's own page, whose
   * Contact block offers both under the same 48 hours and the same locks (D2 v178 15 a, v181 17).
   */
  invite?: boolean
  /** Who signs « Inviter … »'s proposed message. */
  adviser: string
  locale: Locale
  now?: Date
}) {
  const step = stepOf(line)
  const actions = actionsOf(line, step, now)
  const owner = lineOwner(line, now)
  const who = line.remind?.to.name ?? null
  const review = line.what === 'review'
  const title = review
    ? name
      ? say('partner.household.expected.review', locale, { of: of(name, locale), name })
      : t('partner.household.expected.review.own', locale)
    : name
      ? say('partner.household.expected.update', locale, { of: of(name, locale), name })
      : t('partner.household.expected.update.own', locale)
  // The review keeps PAR-21-foyer's « À revoir avant le … »; an update, PAR-26's « Échéance le … ».
  const due = review
    ? line.dueOn
      ? say(
          line.bucket === 'overdue'
            ? 'partner.household.expected.overdue'
            : 'partner.household.expected.due',
          locale,
          { date: day(line.dueOn, locale) },
        )
      : say('partner.updates.due.none', locale)
    : dueOf(line, step, locale).text
  const count = line.reminders?.count ?? 0
  const last = line.reminders?.lastAt ?? null
  const reminders =
    owner !== 'onevest' && count > 0 && last
      ? self || !who
        ? say(
            count === 1
              ? 'partner.household.reminders.own.one'
              : 'partner.household.reminders.own.many',
            locale,
            { count, date: day(last, locale) },
          )
        : say(
            count === 1 ? 'partner.household.reminders.one' : 'partner.household.reminders.many',
            locale,
            { count, name: who, role, date: day(last, locale) },
          )
      : null
  const stepText = () => {
    if (owner === 'onevest') {
      return step === 'sent' && line.update?.sentAt
        ? say(
            line.what === 'tax_residence'
              ? 'partner.household.expected.sent.certification'
              : 'partner.household.expected.sent',
            locale,
            { date: day(line.update.sentAt, locale) },
          )
        : t('partner.household.expected.onevest', locale)
    }
    const note = stepNote(line, step, locale, false, { enteredBy: false })
    // The request visible, a reminder sent: the reminders say it; a refusal, its reason.
    if (step === 'visible' || step === 'reminded') return note
    const label = stepLabel(line, step, locale)
    return note
      ? say('partner.household.expected.step', locale, { label, note: lower(note) })
      : label
  }
  const phone =
    actions.remind === 'call' || actions.remind === 'callNoEmail'
      ? (line.remind?.call?.phone ?? null)
      : null
  // Nothing can leave by e-mail (`PAR-26-etats` state 4): why, and the file's phone (1 b).
  const undelivered =
    actions.remind === 'call' && line.remind?.undeliveredAt
      ? t(
          line.invitation
            ? 'partner.household.expected.undelivered.invitation'
            : 'partner.household.expected.undelivered.reminder',
          locale,
        )
      : null
  const meta =
    actions.remind === 'call'
      ? [review ? null : whatOf(line, locale), due, undelivered ?? stepText(), phone]
      : [review ? null : whatOf(line, locale), due, stepText(), reminders, phone]
  const remind =
    who &&
    (actions.remind === 'remind' || (actions.remind === 'invite' && invite)) &&
    actions.remind
  const button = remind ? (
    <RemindButton
      holderId={line.holderId}
      {...(householdId ? { householdId } : clientId ? { clientId } : {})}
      label={say(
        remind === 'invite'
          ? 'partner.updates.invite'
          : step === 'certification'
            ? 'partner.aid.res.remind'
            : 'partner.household.remind',
        locale,
        { name: who },
      )}
      failed={t(
        remind === 'invite'
          ? 'partner.client.contact.resend.failed'
          : 'partner.household.remind.failed',
        locale,
      )}
      held={
        actions.heldUntil
          ? {
              note: say('partner.updates.remind.from', locale, {
                date: day(actions.heldUntil, locale),
                time: clock(actions.heldUntil, locale),
              }),
              id: `remind-${line.holderId}`,
            }
          : null
      }
    />
  ) : actions.remind === 'inviteFirst' && invite ? (
    <InviteClient
      holderId={line.holderId}
      texts={inviteTexts(line, adviser, locale)}
      locale={locale}
    />
  ) : actions.remind === 'call' ? (
    <CallClient texts={callTexts(line, locale)} locale={locale} />
  ) : actions.remind === 'callNoEmail' && phone ? (
    <ButtonLink
      variant="secondary"
      size="sm"
      icon="call"
      className="par-nowrap"
      href={`tel:${phone.replace(/\s/g, '')}`}
    >
      {say('partner.updates.call', locale, { name: nameOf(line) })}
    </ButtonLink>
  ) : null
  const chip =
    owner === 'onevest' ? (
      <OwnerBadge
        owner="other"
        label={t('partner.client.owner.onevest', locale)}
        icon="entity"
        locale={locale}
      />
    ) : owner === 'me' ? (
      <OwnerBadge owner="me" locale={locale} />
    ) : (
      <OwnerBadge
        owner="other"
        label={t('partner.client.owner.client', locale)}
        icon="person"
        locale={locale}
      />
    )
  return (
    <ListItem
      icon={line.holderType === 'legal_entity' ? 'entity' : 'person'}
      title={title}
      meta={meta.filter(Boolean).join(' · ')}
      trail={
        <span className="par-household__trail">
          {button}
          {chip}
        </span>
      }
    />
  )
}

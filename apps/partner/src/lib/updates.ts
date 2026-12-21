import type { Locale, MessageKey } from '@1vest/i18n'
import { FILE_STEPS, type FileStepKey, stepHref } from './client-file'
import type { UpdateDue } from './core'
import { day, say } from './format'

/**
 * PAR-26 « Mises à jour à obtenir » (D2 v173 `PAR-26`, `PAR-26-etats`, `PAR-26-suite`): what a
 * line of the list shows, from `core`'s `updates-due`. Nothing here decides a step: it reads the
 * facts `core` served and names the furthest one reached (`PAR-26-suite`, state 2).
 */

/** The filter « Échéance », in the address (`?echeance=`). */
export const DUE_FILTERS = ['all', 'overdue', 'within30Days', 'within90Days'] as const
export type DueFilter = (typeof DUE_FILTERS)[number]
export const DUE_PARAM = 'echeance'
export const dueWord: Record<DueFilter, string> = {
  all: '',
  overdue: 'depassee',
  within30Days: '30-jours',
  within90Days: '90-jours',
}
export const dueFilterOf = (word: string | undefined): DueFilter =>
  (DUE_FILTERS.find((f) => f !== 'all' && dueWord[f] === word) as DueFilter | undefined) ?? 'all'

export type Step =
  | 'visible'
  | 'reminded'
  | 'noanswer'
  | 'restricted'
  | 'review'
  | 'notinvited'
  | 'invitation'
  | 'certification'
  | 'confirm'
  | 'sent'

const female = (line: UpdateDue) => line.civility === 'Mme'

/**
 * The step of a line (`PAR-26-suite` state 2), the furthest reached in the order the state lists
 * them, « in the order a file goes through them »: sent by the client and in 1vest's hands;
 * sent to the client to confirm; a declared change to sign; an invitation never opened;
 * compliance's review; a restriction compliance decided and still standing; the adviser told; a
 * reminder sent; else the request visible to the client. A piece 1vest refused in this update
 * sends the line back to the first step, with 1vest's reason.
 */
export function stepOf(line: UpdateDue): Step {
  if (line.update?.sentAt) return 'sent'
  if (line.sentToHolder) return 'confirm'
  if (line.change) return 'certification'
  if (line.notInvited) return 'notinvited'
  if (line.invitation) return 'invitation'
  // A piece 1vest refused sends the line back to its first step, with the reason (last line).
  if (line.refused) return 'visible'
  if (line.escalationState === 'compliance_review') return 'review'
  if (line.status === 'restricted' && line.restriction) return 'restricted'
  if (line.escalationState === 'adviser_notified') return 'noanswer'
  if ((line.reminders?.count ?? 0) > 0) return 'reminded'
  return 'visible'
}

/** The small line under the step (« Vous avez été prévenu le 01/12/2026 »), or null. */
export function stepNote(
  line: UpdateDue,
  step: Step,
  locale: Locale,
  adviserFemale = false,
  /** PAR-21's line says no « Saisi par … » (D2 v193 `PAR-21-attendu`): the second half alone. */
  { enteredBy = true }: { enteredBy?: boolean } = {},
) {
  const date = (iso: string | null | undefined) => (iso ? day(iso, locale) : '')
  switch (step) {
    case 'sent':
      return say('partner.updates.step.sent.sub', locale, { date: date(line.update?.sentAt) })
    case 'confirm':
      return say(
        line.sentToHolder?.byMe
          ? 'partner.updates.step.confirm.sub.me'
          : 'partner.updates.step.confirm.sub',
        locale,
        { date: date(line.sentToHolder?.at) },
      )
    case 'review':
      return say('partner.updates.step.review.sub', locale)
    case 'restricted':
      return say('partner.updates.step.restricted.sub', locale, {
        date: date(line.restriction?.at),
      })
    case 'notinvited': {
      // « Saisi par vous ; sans compte, il ne voit pas la demande », « … ; aucune adresse e-mail,
      // il ne peut être ni invité ni relancé », « … ; ni e-mail ni téléphone dans son dossier »
      // (D2 v177 states 10 to 12, the 390 px card as the table).
      const f = female(line) ? '.f' : ''
      const by = enteredBy ? enteredByOf(line, locale) : null
      // A company's representative: « Saisi par vous ; e-mail o.santerre@exemple-demo.fr »
      // (D2 v177 state 12).
      if (line.notInvited?.for && line.notInvited.email) {
        const text = say('partner.updates.step.notinvited.rep.sub', locale, {
          by: by ?? '',
          email: line.notInvited.email,
        })
        return by ? text : text.replace(/^\s*;\s*/, '').replace(/^./, (c) => c.toUpperCase())
      }
      const rest = line.notInvited?.email
        ? `partner.updates.step.notinvited.sub${f}`
        : line.remind?.call?.phone
          ? `partner.updates.step.notinvited.noemail${f}`
          : 'partner.updates.step.notinvited.nocontact'
      const text = say(rest as MessageKey, locale, { by: by ?? '' })
      // Nobody known who entered the client: the second half alone.
      return by ? text : text.replace(/^\s*;\s*/, '').replace(/^./, (c) => c.toUpperCase())
    }
    case 'invitation':
      return say(
        female(line)
          ? 'partner.updates.step.invitation.sub.f'
          : 'partner.updates.step.invitation.sub',
        locale,
        { date: date(line.invitation?.sentAt) },
      )
    case 'certification': {
      // What an adviser did for her declared country (D2 v184 `PAR-26-aide` 19 c, 19 d): « Justificatif
      // déposé par vous le … ; rappel envoyé ». A colleague not named: the step's own words.
      const helped = line.helped
      if (helped && (helped.byMe || helped.name)) {
        return say(
          `partner.updates.step.certification.${helped.kind}.${helped.byMe ? 'me' : 'other'}`,
          locale,
          { date: date(helped.at), name: helped.name ?? '' },
        )
      }
      return say(
        female(line)
          ? 'partner.updates.step.certification.sub.f'
          : 'partner.updates.step.certification.sub',
        locale,
      )
    }
    case 'noanswer':
      return line.adviserToldAt
        ? say(
            adviserFemale
              ? 'partner.updates.step.noanswer.sub.f'
              : 'partner.updates.step.noanswer.sub',
            locale,
            { date: date(line.adviserToldAt) },
          )
        : null
    default:
      // A refused update goes back to the first step, with 1vest's reason (state 2, last line).
      return line.refused
        ? line.refused.reason
          ? say('partner.updates.step.refused.sub', locale, {
              date: date(line.refused.at),
              reason: line.refused.reason,
            })
          : say('partner.updates.step.refused.sub.noreason', locale, {
              date: date(line.refused.at),
            })
        : null
  }
}

export function stepLabel(line: UpdateDue, step: Step, locale: Locale) {
  // « Représentant légal pas encore invité » (D2 v177 state 12).
  if (step === 'notinvited' && line.notInvited?.for) {
    const role = line.notInvited.for.role === 'legal_representative' ? 'rep' : 'signatory'
    return say(
      `partner.updates.step.notinvited.${role}${female(line) ? '.f' : ''}` as MessageKey,
      locale,
    )
  }
  return say(
    (step === 'sent' || step === 'notinvited') && female(line)
      ? (`partner.updates.step.${step}.f` as MessageKey)
      : (`partner.updates.step.${step}` as MessageKey),
    locale,
  )
}

/** « de » before a name, « d’ » before a vowel (« l'e-mail d'Albane Ravier »). */
export const ofName = (name: string) => (/^[aeiouyhàâäéèêëîïôöûü]/i.test(name) ? 'd’' : 'de ')

/** « Saisi par vous », « Saisie par Nadia Ferrand »: the agreement follows the client. */
export function enteredByOf(line: UpdateDue, locale: Locale) {
  const by = line.notInvited?.enteredBy
  if (!by) return null
  const f = female(line) ? '.f' : ''
  return by.me
    ? say(`partner.updates.entered.me${f}` as MessageKey, locale)
    : say(`partner.updates.entered.other${f}` as MessageKey, locale, { name: by.name ?? '' })
}

/** « Suivi par vous », « Suivie par Nadia Ferrand » (D2 v177 state 12, the Cabinet view). */
export function followedByOf(line: UpdateDue, locale: Locale) {
  const by = line.followedBy
  if (!by) return null
  const f = female(line) ? '.f' : ''
  return by.me
    ? say(`partner.updates.followed.me${f}` as MessageKey, locale)
    : say(`partner.updates.followed.other${f}` as MessageKey, locale, { name: by.name ?? '' })
}

/** « À mettre à jour »: what falls due (a company's review names the holding). */
export function whatOf(line: UpdateDue, locale: Locale) {
  if (line.what === 'review') {
    return say(
      line.holderType === 'legal_entity'
        ? 'partner.updates.what.review.company'
        : 'partner.updates.what.review',
      locale,
    )
  }
  const key = `partner.updates.what.${line.what}`
  return ['identity', 'tax_residence', 'contact'].includes(line.what)
    ? say(key as MessageKey, locale)
    : say('partner.updates.what.other', locale)
}

/**
 * The due date and its tone (D2 v173): red once past, amber within 30 days while the client still
 * owes it; a line sent and in review, or further out, plain.
 */
export function dueOf(line: UpdateDue, step: Step, locale: Locale, short = false) {
  // Sent and in 1vest's hands: nothing more is owed by the client, the date is plain.
  const owed = step !== 'sent'
  if (!line.dueOn) {
    return { text: say('partner.updates.due.none', locale), tone: owed ? ('red' as const) : null }
  }
  const date = day(line.dueOn, locale)
  if (line.bucket === 'overdue') {
    return {
      text: say(
        short ? 'partner.updates.due.overdue.short' : 'partner.updates.due.overdue',
        locale,
        { date },
      ),
      tone: 'red' as const,
    }
  }
  return {
    text: say('partner.updates.due', locale, { date }),
    tone: line.bucket === 'within30Days' && owed ? ('amber' as const) : null,
  }
}

/** « Relances »: their count and the last one's day. */
export function remindersOf(line: UpdateDue, locale: Locale) {
  const count = line.reminders?.count ?? 0
  const last = line.reminders?.lastAt ? day(line.reminders.lastAt, locale) : null
  if (count === 0 || !last) {
    return { count: null, note: null, inline: say('partner.updates.reminders.none', locale) }
  }
  return {
    count: String(count),
    note: say(
      count === 1 ? 'partner.updates.reminders.one' : 'partner.updates.reminders.last',
      locale,
      { date: last },
    ),
    inline: say(
      count === 1
        ? 'partner.updates.reminders.inline.one'
        : 'partner.updates.reminders.inline.last',
      locale,
      { count, date: last },
    ),
  }
}

/** What the line offers (`PAR-26-suite` state 2, « Actions de la ligne »). */
export type LineActions = {
  /** « Relancer … », « Renvoyer l'invitation à … », or nobody to remind (state 4: « Appeler … »). */
  remind: 'remind' | 'invite' | 'inviteFirst' | 'call' | 'callNoEmail' | 'addContact' | null
  /** The 48 hours not passed: the button is held, « Possible à partir du … ». */
  heldUntil: string | null
  /** « Aider le client », « Voir l'envoi », or nothing (sent, in review). */
  help: 'help' | 'view' | null
}

export function actionsOf(line: UpdateDue, step: Step, now = new Date()): LineActions {
  // Sent, or a file in 1vest's hands that is not an update (a first file in review, a block
  // ending): nothing for the client to do, `core` takes no reminder.
  if (step === 'sent' || line.status === 'submitted' || line.status === 'in_review') {
    return { remind: null, heldUntil: null, help: null }
  }
  const help = step === 'confirm' ? 'view' : 'help'
  // Never invited (D2 v175): « Inviter … » with an e-mail in the file, else « Appeler … ».
  if (line.notInvited) {
    // No e-mail: « Appeler … » with a phone, else « Ajouter ses coordonnées » (D2 v177).
    const remind = line.notInvited.email
      ? 'inviteFirst'
      : line.remind?.call?.phone
        ? 'callNoEmail'
        : 'addContact'
    return { remind, heldUntil: null, help }
  }
  if (!line.remind) return { remind: null, heldUntil: null, help }
  if (!line.remind.reachable) return { remind: 'call', heldUntil: null, help }
  const next = line.remind.nextAt
  return {
    // A client with no account is reached by their invitation, whatever the step.
    remind: line.invitation ? 'invite' : 'remind',
    heldUntil: next && Date.parse(next) > now.getTime() ? next : null,
    help,
  }
}

/** The PAR-24 step a line's « Aider le client » opens: the block that falls due. */
const STEP_OF_WHAT: Record<string, FileStepKey> = {
  identity: 'identity',
  contact: 'contact',
  tax_residence: 'tax',
  wealth_and_source_of_funds: 'situation',
  bank_details: 'bank',
}

/**
 * Where « Aider le client » leads: a person's file, at the step that falls due (PAR-24); a
 * company's, from its household (« Quel dossier ? », PAR-21-foyer) or its own page.
 */
export function helpHref(line: UpdateDue, view = false) {
  if (line.holderType === 'legal_entity') {
    return line.household
      ? `/clients/foyers/${encodeURIComponent(line.household.id)}`
      : `/clients/${encodeURIComponent(line.holderId)}`
  }
  if (view) return stepHref(line.holderId, 'send')
  return stepHref(line.holderId, STEP_OF_WHAT[line.what] ?? (FILE_STEPS[0].key as FileStepKey))
}

/** The client's name links to their page; a company's client to their household (PAR-21-foyer). */
export function clientHref(line: UpdateDue) {
  if (line.holderType === 'legal_entity' && line.household) {
    return `/clients/foyers/${encodeURIComponent(line.household.id)}`
  }
  return `/clients/${encodeURIComponent(line.holderId)}`
}

/** The lines of the filter, in `core`'s order (by due date). */
export const linesOf = (lines: UpdateDue[], filter: DueFilter) =>
  filter === 'all' ? lines : lines.filter((l) => l.bucket === filter)

/** The id of a held button's note, written after the line's actions (`PAR-26`, « w48 »). */
export const heldNoteId = (holderId: string, card = false) =>
  `remind-${holderId}${card ? '-card' : ''}`

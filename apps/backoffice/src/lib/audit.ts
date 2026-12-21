import { callCore, caller } from '@1vest/portal/server'
import { type Say, short } from './formats'
import { dayAfter, parisMidnight, typedRange } from './mails'
import { rolesSaid, type StaffRole } from './staff'

/**
 * BO-91 « Journal d'audit » (D3 `BO-91-journal`, #572 step 2): `core`'s search of the timeline
 * (`GET /v1/backoffice/audit`) and how a line reads on the page: who, on whose behalf, the
 * subject, the action, what changed and why. Apart from `core.ts`, which every page loads.
 */

/** The families of the filter « Action » (D3 `BO-91-journal`), in its order. */
export const KINDS = ['decision', 'change', 'on_behalf', 'access', 'payment', 'parameter'] as const
export type Kind = (typeof KINDS)[number]
/** A line's kind: a family, or `other` for an action with no words (D3 v168 `BO-91-etats`, 7). */
export type LineKind = Kind | 'other'

export type AuditActor =
  | {
      type: 'user'
      id: string
      name: string
      audience: 'investor' | 'partner' | 'backoffice'
      civility: string | null
      firm: string | null
      roles: string[]
    }
  | { type: 'service'; service: string }
  | { type: 'system' }

export type AuditLine = {
  id: string
  occurredAt: string
  action: string
  kind: LineKind
  source: string
  actor: AuditActor
  onBehalfOf: { id: string; name: string } | null
  subject: { type: string; id: string; reference: string | null; name: string | null }
  changes: { field: string; from: string | null; to: string | null }[]
  reason: string | null
  /** A coded reason (a payment's mismatch: `payer`, `amount`; a piece's refusal: `illegible`). */
  why: string | null
  evidence: { id: string; title: string } | null
}

export type AuditPage = {
  items: AuditLine[]
  total: number
  page: number
  perPage: number
  users: { id: string; name: string; disabled: boolean }[]
}

export const PER_PAGE = 25

/** A page of the search; `null` when `core` refuses it, fails or cannot be reached. */
export async function auditPage(query: Record<string, string>): Promise<AuditPage | null> {
  const who = await caller()
  try {
    const response = await callCore('backoffice/audit', {
      ...who,
      query: { perPage: String(PER_PAGE), ...query },
    })
    return response.status === 200 ? ((await response.json()) as AuditPage) : null
  } catch {
    return null
  }
}

/** The register's workbook (BO-91 « Exporter »), as `core` writes it, in the reader's language. */
export async function registerExport(locale: string) {
  return callCore('backoffice/register/export', { ...(await caller()), query: { locale } })
}

/**
 * The periods of the filter « Période » (D3 v168 `BO-91-journal`): the last seven days by
 * default, said by their dates, or a period typed as BO-92's. No other is drawn.
 */
export const PERIODS = ['7-jours', 'autre'] as const
export type Period = (typeof PERIODS)[number]
export const periodOf = (value: string | undefined): Period =>
  (PERIODS as readonly string[]).includes(value ?? '') ? (value as Period) : '7-jours'

const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

/**
 * The first and last Paris days of the last seven days, `YYYY-MM-DD`, and the instant they
 * start: from today minus seven, as the frame's « Du 05/11/2026 au 12/11/2026 » on the 12th.
 */
export function periodDays(now: Date = new Date()) {
  const today = parisDay(now)
  const first = dayAfter(today, -7)
  return { first, last: today, since: parisMidnight(first) }
}

/** The bounds `core` is asked for, from the filter: a set period, or a typed one. */
export function bounds(period: Period, du: string, au: string, now: Date = new Date()) {
  if (period !== 'autre') {
    const days = periodDays(now)
    return { since: days.since, until: null, range: null, days }
  }
  const range = typedRange(du, au)
  return { since: range.since, until: range.until, range, days: null }
}

/**
 * Under the actor's name: their role at 1vest, « Investisseur », or the adviser and firm; a
 * service by its name and its kind (D3 v170 `BO-91-etats`, state 10: « Connecteur bancaire /
 * Simulé », « Salesforce / Connecteur », another service by its own name / « Automatique »).
 */
export function actorLines(actor: AuditActor, say: Say): { name: string; sub: string } {
  if (actor.type === 'service') {
    const name = say(`bo.audit.service.${actor.service}`) || actor.service
    const sub =
      actor.service === 'payment_bank'
        ? say('bo.audit.service.simulated')
        : actor.service === 'salesforce'
          ? say('bo.audit.service.connector')
          : say('bo.audit.system.sub')
    return { name, sub }
  }
  if (actor.type === 'system')
    return { name: say('bo.audit.system'), sub: say('bo.audit.system.sub') }
  if (actor.audience === 'investor')
    return { name: actor.name, sub: say('bo.audit.actor.investor') }
  if (actor.audience === 'partner') {
    return {
      name: actor.name,
      sub: actor.firm
        ? say('bo.audit.actor.adviser.firm', { firm: actor.firm })
        : say('bo.audit.actor.adviser'),
    }
  }
  const roles = actor.roles.map((role) => say(`bo.mails.role.${role}`)).filter(Boolean)
  return {
    // A colleague as the canvas names one: « Sarah B. ».
    name: short(actor.name),
    sub: roles.join(say('bo.audit.sep.list')) || say('bo.audit.actor.staff'),
  }
}

/** The action's words: the code's own, « Saisie pour le compte de » for a block so entered. */
export function actionText(line: AuditLine, say: Say): string {
  if (line.kind === 'on_behalf' && line.action === 'file.block_saved') {
    return say('bo.audit.action.on_behalf_block')
  }
  return say(`bo.audit.action.${line.action}`) || say('bo.audit.action.other')
}

/**
 * The refusal codes `core` writes that the refusal panel names otherwise (`REFUSAL_REASONS` of
 * `lib/requests`, D3 v123).
 */
const REFUSAL_WORDS: Record<string, string> = {
  wrong_person: 'not_the_person',
  declaration_mismatch: 'not_as_declared',
}

/**
 * « Pourquoi » for a coded reason: a payment's mismatch, a piece's refusal by the reason chosen
 * (D3 v168 `BO-91-etats`, state 8: a reason chosen from a list is said without quotes); ''
 * when it has no words.
 */
export function whyText(line: AuditLine, say: Say): string {
  if (!line.why) return ''
  if (line.subject.type === 'payment') return say(`bo.audit.why.payment.${line.why}`)
  if (line.action === 'requirement.rejected') {
    return say(`bo.req.refuse.reason.${REFUSAL_WORDS[line.why] ?? line.why}`)
  }
  return ''
}

/**
 * « Pourquoi » (D3 v168 `BO-91-etats`, state 8): a reason chosen from a list without quotes, a
 * typed one within; a refusal's chosen reason before the message it prefilled; else, muted,
 * why there is none.
 */
export function reasonText(line: AuditLine, say: Say): { text: string; muted: boolean } {
  const why = whyText(line, say)
  if (why) return { text: why, muted: false }
  if (line.reason) return { text: say('bo.audit.reason', { reason: line.reason }), muted: false }
  return { text: noReasonText(line, say), muted: true }
}

/**
 * « Pourquoi » with no reason (D3 v168 `BO-91-etats`, state 9): a vigilance the core raised from
 * a confirmed match is the level proposed, which asks for none.
 */
export const noReasonText = (line: AuditLine, say: Say) =>
  say(
    line.action === 'file.vigilance_raised'
      ? 'bo.audit.reason.none.proposed'
      : 'bo.audit.reason.none',
  )

/**
 * The subject's type, and under it its reference and the name it is known by (D3 v168
 * `BO-91-journal`): a payment by its order's reference alone, and no name when the holder acted
 * on their own order (« Signature du bulletin »: « SOUS-2026-00041 »); on their own file, the
 * name stays (« Dossier investisseur / Camille Vasseur », « Confirmation d'un bloc »).
 */
export function subjectLines(subject: AuditLine['subject'], say: Say, actor?: AuditActor) {
  // Only on an order: the frame keeps the name on a file the holder confirmed a block of.
  const own =
    subject.type === 'subscription' &&
    actor?.type === 'user' &&
    actor.audience === 'investor' &&
    actor.name === subject.name
  return {
    type: say(`bo.audit.subject.${subject.type}`) || say('bo.audit.subject.other'),
    reference: subject.reference,
    name: subject.type === 'payment' && subject.reference ? null : own ? null : subject.name,
  }
}

/** The grant roles of a team (`core`'s codes) as the rights screens name them. */
const GRANT_ROLE: Record<string, string> = {
  viewer: 'ui.role.reader',
  preparer: 'ui.role.preparer',
  signatory: 'ui.role.signatory',
  team_admin: 'ui.role.admin',
}

/** A coded value's words, or '' when the field has none for it. */
function valueText(field: string, subjectType: string, value: string, say: Say): string {
  switch (field) {
    case 'status':
      if (subjectType === 'subscription') return say(`status.backoffice.${value}`)
      if (subjectType === 'investor_file')
        return say(`bo.audit.value.file.${value}`) || say(`bo.file.status.${value}`)
      if (subjectType === 'payment')
        return say(`bo.payment.state.${value}`) || say(`bo.audit.value.payment.${value}`)
      return ''
    case 'paymentMethod':
      return say(`bo.method.${value}`)
    case 'escalation':
      return say(`bo.audit.value.escalation.${value}`)
    case 'vigilance':
      return say(`bo.vigilance.${value}`)
    case 'role':
      return GRANT_ROLE[value] ? say(GRANT_ROLE[value]) : ''
    // BO-90 « Modifier »: « middle office et commercial », and the second approval's yes or no.
    case 'roles': {
      const roles = value.split(' ') as StaffRole[]
      return roles.every((r) => say(`bo.staff.role.${r}`))
        ? rolesSaid(roles, say).toLowerCase()
        : ''
    }
    case 'secondApproval':
      return say(`bo.audit.value.${value}`)
    default:
      return ''
  }
}

/** A value inside the sentence, its first letter in lower case (D3: « à contrôler, puis … »). */
const inSentence = (text: string, locale: string) =>
  text ? `${text.charAt(0).toLocaleLowerCase(locale)}${text.slice(1)}` : text

/**
 * « Ce qui a changé » (D3 v168 `BO-91-journal`): each coded field the line changed. An order's
 * status and a change of payment method say where they came from, « Statut : à contrôler, puis
 * en attente du client »; every other field its new value alone, as the canvas draws it, « État : reçu », « Rôle : administrateur de l'équipe du
 * groupe », « Bloc « Coordonnées » ». A field whose value has no words is left out; a line with
 * none says what its action did when the canvas draws it (« Second regard demandé à la
 * conformité »), else shows the dash.
 */
export function changeText(line: AuditLine, say: Say, locale: string): string {
  if (line.changes.length === 0) return say(`bo.audit.change.${line.action}`)
  const parts = line.changes.flatMap((c) => {
    if (c.field === 'kind') {
      const block = c.to ? say(`bo.rec.block.${c.to}`) : ''
      return block ? [say('bo.audit.change.block', { block })] : []
    }
    const field =
      // A file's approval or refusal (« Validation « Dossier investisseur » : validé »); its
      // other statuses keep « Statut ».
      (c.field === 'status' &&
      (line.subject.type !== 'investor_file' || say(`bo.audit.value.file.${c.to}`))
        ? say(`bo.audit.field.status.${line.subject.type}`)
        : '') || say(`bo.audit.field.${c.field}`)
    const to = c.to ? valueText(c.field, line.subject.type, c.to, say) : ''
    if (!field || !to) return []
    const from =
      c.from &&
      ((c.field === 'status' && line.subject.type === 'subscription') ||
        c.field === 'paymentMethod')
        ? valueText(c.field, line.subject.type, c.from, say)
        : ''
    return [
      from
        ? say('bo.audit.change', {
            field,
            from: inSentence(from, locale),
            to: inSentence(to, locale),
          })
        : say('bo.audit.change.set', { field, to: inSentence(to, locale) }),
    ]
  })
  return parts.join(say('bo.audit.sep.sentence'))
}

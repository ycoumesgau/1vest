import { and, asc, desc, eq } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import {
  APP_CARD_INSTALL_PARAMETER,
  APP_CARD_RESHOW_PARAMETER,
  invalidInstall,
  invalidReshow,
} from '../account/app-card'
import { invalidAppVersion, MINIMUM_APP_VERSION_PARAMETER } from '../account/app-version'
import { APP_SESSION_IDLE_DEFAULT_DAYS, APP_SESSION_IDLE_PARAMETER } from '../auth/signIn'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { DEMO_LIMIT_KEYS } from '../demo/limits'
import {
  DICTATION_LONGEST_PARAMETER,
  DICTATION_OFFERED_PARAMETER,
  validLongest,
} from '../dictation/settings'
import { ADDRESS_PROVIDERS_PARAMETER, checkAddressProviders } from '../files/addresses'
import { FILE_CHECKS } from '../files/parameters'
import { TEXT_CHECKS } from '../files/refusal-texts'
import { invalidRules, RULES_PARAMETER } from '../files/requirements'
import { RISK_CHECKS } from '../files/risk'
import { CARRIED_PARAMETER } from '../outbox/outside'
import {
  invalidQuietHours,
  invalidReminders,
  QUIET_HOURS_PARAMETER,
  REMINDERS_PARAMETER,
} from '../outbox/push-parameters'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { DEBIT_CLEARING_PARAMETER, DEBIT_THRESHOLD_PARAMETER } from '../payments/debit'
import { PAYER_NAME_PARAMETER, PAYER_TOLERANCES } from '../payments/payer'
import { invalidStuckDays, STUCK_PARAMETER } from '../reads/steering'
import { invalidSpotCheckSettings, SPOT_CHECK_PARAMETER } from '../remuneration/spot-checks'
import { seedId } from '../seed/ids'
import {
  CONCENTRATION_PARAMETER,
  SUITABILITY_RECENT_PARAMETER,
  WEALTH_SHARE_PARAMETER,
} from '../subscriptions/checks'
import { invalidTaskDelays, TASK_DELAYS_DEFAULT, TASK_DELAYS_PARAMETER } from '../work/delays'
import { REMINDER_PARAMETER } from '../work/reminders'
import { record, type Writer } from '../write'
import { REVIEW_YEARS_MAX } from './review-years'

/**
 * The house parameters (back-office PRD, BO-94): read and changed by an administrator, and the
 * compliance family by compliance too ("They are data, editable by compliance", investor PRD
 * 10.2). Each change is logged with its author (BO-94), staff only. A key is changed only to a
 * value its check accepts; an unknown key is refused, so a typo never becomes a parameter.
 */
export type Parameter = typeof t.parameter.$inferSelect

const positive = (v: unknown) => Number.isInteger(v) && (v as number) > 0
const percentOk = (v: unknown) => positive(v) && (v as number) <= 100
/** A positive integer no higher than `max`: a cap of the demo (issue #160). */
const atMost = (max: number) => (v: unknown) =>
  positive(v) && (v as number) <= max ? null : { value: `positive_integer_up_to_${max}` }

const CHECKS: Record<string, (v: unknown) => Record<string, string> | null> = {
  [RULES_PARAMETER]: invalidRules,
  // BO-12 « Ce qui est bloqué »: the age past which an order at a status is stuck, in days.
  [STUCK_PARAMETER]: invalidStuckDays,
  'compliance.funds_origin_threshold': (v) => (positive(v) ? null : { value: 'positive_integer' }),
  // BO-84: above this amount before tax (minor units), a second person approves a statement.
  'remuneration.second_approval_threshold': (v) =>
    positive(v) ? null : { value: 'positive_integer' },
  // BO-94 « Conformité » (D3 v189): from 1 to 365 days.
  'compliance.rescreen_days': (v) =>
    positive(v) && (v as number) <= 365 ? null : { value: 'days_1_to_365' },
  // BO-94 « File de travail »: a request's default due date, in days (#969).
  'work_queue.request_due_days': (v) =>
    positive(v) && (v as number) <= 365 ? null : { value: 'days_1_to_365' },
  [REMINDER_PARAMETER]: (v) => {
    const o = v as Record<string, unknown>
    return typeof o === 'object' &&
      o !== null &&
      positive(o.remind) &&
      positive(o.escalate) &&
      (o.remind as number) < (o.escalate as number)
      ? null
      : { value: 'remind_before_escalate' }
  },
  'compliance.escalation_days': (v) => {
    const o = v as Record<string, unknown>
    const steps = ['remind', 'adviser', 'restrict', 'review'].map((k) => o?.[k])
    return steps.every(positive) &&
      steps.every((n, i) => i === 0 || (n as number) > (steps[i - 1] as number))
      ? null
      : { value: 'increasing_days' }
  },
  // BO-94 « Conformité »: the EU AML Regulation's longest gaps between two updates (Regulation
  // (EU) 2024/1624, art. 26(2): one year for a higher-risk client, five for the others;
  // foundations 8.4), a closer review never after a wider one (D3 v189).
  'compliance.review_period_years': (v) => {
    const o = v as Record<string, unknown>
    const years = ['enhanced', 'standard', 'simplified'].map((k) => o?.[k])
    const most = [REVIEW_YEARS_MAX.enhanced, REVIEW_YEARS_MAX.standard, REVIEW_YEARS_MAX.simplified]
    if (!years.every((n, i) => positive(n) && (n as number) <= (most[i] as number)))
      return { value: 'years_within_aml_regulation' }
    const [enhanced, standard, simplified] = years as number[]
    return (enhanced as number) <= (standard as number) &&
      (standard as number) <= (simplified as number)
      ? null
      : { value: 'enhanced_standard_simplified_in_order' }
  },
  'suitability.validity_years': (v) => (positive(v) ? null : { value: 'positive_integer' }),
  'suitability.max_attempts': (v) => (positive(v) ? null : { value: 'positive_integer' }),
  'suitability.eltif_refuse_below': (v) =>
    v === null || (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5)
      ? null
      : { value: 'score_1_to_5_or_null' },
  [MINIMUM_APP_VERSION_PARAMETER]: invalidAppVersion,
  // Investor PRD 1.13 and section 7: the app card's delay before it comes back, and the page
  // « Obtenir l'application » opens on a phone (#603).
  [APP_CARD_RESHOW_PARAMETER]: invalidReshow,
  [APP_CARD_INSTALL_PARAMETER]: invalidInstall,
  'auth.session_idle_minutes': (v) => (positive(v) ? null : { value: 'positive_integer' }),
  // Investor PRD 1.13: the validity of a phone's capture link (MOB-06, #443).
  'documents.capture_link_minutes': (v) => (positive(v) ? null : { value: 'positive_integer' }),
  // Issue #441: the days a session opened in the app stays open, lowered but never raised past
  // its default (a date of a few million days is out of Postgres's range).
  [APP_SESSION_IDLE_PARAMETER]: atMost(APP_SESSION_IDLE_DEFAULT_DAYS),
  [QUIET_HOURS_PARAMETER]: invalidQuietHours,
  [REMINDERS_PARAMETER]: invalidReminders,
  // The caps of the demo (issue #160, PRD 50 6.7, the live screening's) are not house parameters:
  // the back office is open to anyone through the administrator's persona, so they are set in
  // the CMS only (the owner, 8 December 2026; `demo/limit-value.ts`). No key of theirs is
  // accepted here, so BO-94 cannot read or change one (`parameters.db.test.ts`).
  // Foundations 9: the total, in minor units, up to which a retail investor may pay by direct
  // debit, and the business days before a collected debit counts as received.
  [DEBIT_THRESHOLD_PARAMETER]: (v) => (positive(v) ? null : { value: 'positive_integer' }),
  [DEBIT_CLEARING_PARAMETER]: (v) => (positive(v) ? null : { value: 'positive_integer' }),
  // BO-94 « Paiements »: the tolerance on the payer's name of a transfer (BO-80).
  [PAYER_NAME_PARAMETER]: (v) =>
    (PAYER_TOLERANCES as readonly unknown[]).includes(v) ? null : { value: 'same_words|exact' },
  // BO-21's lines 10, 11 and 13: the concentration alert's share of the financial investments
  // (INV-52, rule 7), the amount's share of the declared wealth (rule 8), in whole percent; the
  // days before an order within which a change of the suitability block is flagged (8.4, 4).
  [CONCENTRATION_PARAMETER]: (v) => (percentOk(v) ? null : { value: 'percent_1_to_100' }),
  [WEALTH_SHARE_PARAMETER]: (v) => (percentOk(v) ? null : { value: 'percent_1_to_100' }),
  [SUITABILITY_RECENT_PARAMETER]: (v) =>
    positive(v) && (v as number) <= 3650 ? null : { value: 'days_1_to_3650' },
  // Investor PRD, section 7: « Dictée proposée », and the longest dictation in seconds.
  [DICTATION_OFFERED_PARAMETER]: (v) => (typeof v === 'boolean' ? null : { value: 'boolean' }),
  [DICTATION_LONGEST_PARAMETER]: (v) => (validLongest(v) ? null : { value: 'seconds_10_to_600' }),
  // Investor PRD, section 7: INV-43's bands and sectors, « Validité des pièces » for a proof of
  // address, and the extension rule of French identity cards (`files/parameters.ts`).
  ...FILE_CHECKS,
  // Investor PRD 1.10 and section 7: « Address providers », by country (`files/addresses.ts`).
  [ADDRESS_PROVIDERS_PARAMETER]: checkAddressProviders,
  // BO-41's risk grid and the countries at risk (back-office PRD, BO-41 [V]; `files/risk.ts`).
  ...RISK_CHECKS,
  // BO-94 « Conformité » (D3 v189-v190): the texts of a piece's refusal, the shareable reasons.
  ...TEXT_CHECKS,
  // BO-94 « File de travail » (D3 v98, #253): the delay and the alert of each kind of task.
  [TASK_DELAYS_PARAMETER]: invalidTaskDelays,
  // BO-51 « Contrôler par sondage » (#850 [P] 1, 2): the draw, the date's limit and default.
  [SPOT_CHECK_PARAMETER]: invalidSpotCheckSettings,
}
/** The check BO-94 applies to a key, or none for an unknown key (refused). */
export function parameterCheck(key: string) {
  return Object.hasOwn(CHECKS, key) ? CHECKS[key] : undefined
}

/** What compliance may change: its own family and the appropriateness test's. */
const COMPLIANCE_FAMILIES = ['compliance.', 'suitability.']

function mayChange(w: Writer, key: string) {
  if (w.rights.staffRoles.includes('admin')) return true
  return (
    w.rights.staffRoles.includes('compliance') && COMPLIANCE_FAMILIES.some((f) => key.startsWith(f))
  )
}

export async function listParameters(db: Database, w: Writer): Promise<Outcome<Parameter[]>> {
  const decision = await authorize(db, w.rights, 'parameter.manage', { kind: 'house' })
  if (!decision.allowed) return notFound()
  const rows = await db.select().from(t.parameter).orderBy(asc(t.parameter.key))
  // The day's carried use (`demo/caps.ts`) is the demo's own record, and its caps are the CMS's
  // (`demo/limits.ts`): neither is a house parameter.
  return ok(
    rows
      .filter(
        (r) => r.key !== CARRIED_PARAMETER && !DEMO_LIMIT_KEYS.has(r.key) && mayChange(w, r.key),
      )
      // BO-94's table shows every kind a task takes its delay from, a kind added after the value
      // was stored included, with the default it runs on (`taskDelays`, #972).
      .map((r) =>
        r.key === TASK_DELAYS_PARAMETER && r.value && typeof r.value === 'object'
          ? { ...r, value: { ...TASK_DELAYS_DEFAULT, ...(r.value as object) } }
          : r,
      ),
  )
}

export async function updateParameter(
  db: Database,
  w: Writer,
  key: string,
  value: unknown,
): Promise<Outcome<Parameter>> {
  const decision = await authorize(db, w.rights, 'parameter.manage', { kind: 'house' })
  if (!decision.allowed) return notFound()
  const check = parameterCheck(key)
  if (!check) return invalid({ key: 'unknown' })
  if (!mayChange(w, key)) return forbidden()
  const problem = check(value)
  if (problem) return invalid(problem)
  return atomically(db, async (tx) => {
    const [before] = await tx
      .select()
      .from(t.parameter)
      .where(eq(t.parameter.key, key))
      .for('update')
    const [after] = await tx
      .insert(t.parameter)
      .values({ key, value, updatedBy: w.rights.userId, updatedAt: w.now })
      .onConflictDoUpdate({
        target: t.parameter.key,
        set: { value, updatedBy: w.rights.userId, updatedAt: w.now },
      })
      .returning()
    await record(tx, w, {
      subjectType: 'parameter',
      subjectId: seedId('parameter', key),
      action: 'parameter.changed',
      before: { key, value: before?.value ?? null },
      after: { key, value },
      staffOnly: true,
    })
    return ok(after as Parameter)
  })
}

/**
 * BO-94 « Derniers changements » (#253): a parameter's changes, newest first, from its history:
 * the value before and after, who changed it (null for the seed or a reset) and when. Read by
 * whoever may change the parameter.
 */
export async function parameterHistory(
  db: Database,
  w: Writer,
  key: string,
): Promise<
  Outcome<{ before: unknown; after: unknown; by: { id: string; name: string } | null; at: Date }[]>
> {
  const decision = await authorize(db, w.rights, 'parameter.manage', { kind: 'house' })
  if (!decision.allowed) return notFound()
  if (!parameterCheck(key)) return invalid({ key: 'unknown' })
  if (!mayChange(w, key)) return notFound()
  const rows = await db
    .select({
      before: t.timelineEvent.before,
      after: t.timelineEvent.after,
      by: t.timelineEvent.actorUserId,
      name: t.appUser.displayName,
      at: t.timelineEvent.occurredAt,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'parameter'),
        eq(t.timelineEvent.subjectId, seedId('parameter', key)),
        eq(t.timelineEvent.action, 'parameter.changed'),
      ),
    )
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
  return ok(
    rows.map((r) => ({
      before: (r.before as { value?: unknown } | null)?.value ?? null,
      after: (r.after as { value?: unknown } | null)?.value ?? null,
      by: r.by && r.name ? { id: r.by, name: r.name } : null,
      at: r.at,
    })),
  )
}

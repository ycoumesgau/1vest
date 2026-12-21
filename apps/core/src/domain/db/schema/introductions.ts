import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  check,
  date,
  index,
  integer,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import { invitation } from './auth'
import { fund, shareClass } from './funds'
import { appUser, holder, organisation } from './parties'

/**
 * « Être mis en relation » (issues #245 and #253, the owner's cards of 2026-11-30, 05:23 and
 * 07:14 UTC; D1 `FondsConseillerDirect`, D3 BO-25-relation, D2 PAR-20-relation): a direct client
 * asks, from a fund sold with an adviser, to be put in touch with one; sales proposes a partner
 * firm whose distribution agreement in force opens the share class, and one of its advisers, or
 * closes the request with a reason; the firm's adviser invites her, and she accepts or declines.
 */

/**
 * A partner firm's distribution agreement (« convention de distribution », BO-50): from its first
 * day, to its last when it has ended. In force on a day between the two, both included.
 */
export const distributionAgreement = app.table(
  'distribution_agreement',
  {
    id: id(),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    shareClassId: uuid('share_class_id')
      .notNull()
      .references(() => shareClass.id),
    startsOn: date('starts_on').notNull(),
    endsOn: date('ends_on'),
    /**
     * The firm's yearly retrocession on the class (« Votre rétrocession », D2 v138 PAR-41), in
     * basis points; null where the agreement sets none the demo knows.
     */
    retrocessionBp: integer('retrocession_bp'),
    /** The most of the entry fee the firm may take on the class (`agreement_rate`, 4.5). */
    entryFeeCapBp: integer('entry_fee_cap_bp'),
    createdAt: createdAt(),
  },
  (t) => [
    check('distribution_agreement_dates', sql`${t.endsOn} IS NULL OR ${t.endsOn} >= ${t.startsOn}`),
    check(
      'distribution_agreement_retrocession',
      sql`${t.retrocessionBp} IS NULL OR ${t.retrocessionBp} BETWEEN 0 AND 10000`,
    ),
    check(
      'distribution_agreement_entry_fee',
      sql`${t.entryFeeCapBp} IS NULL OR ${t.entryFeeCapBp} BETWEEN 0 AND 10000`,
    ),
    uniqueIndex('distribution_agreement_key').on(t.adviserFirmId, t.shareClassId, t.startsOn),
    index('distribution_agreement_class_idx').on(t.shareClassId),
  ],
)

export const introductionStatus = app.enum('introduction_status', [
  'requested',
  'proposed',
  'invited',
  'accepted',
  'declined',
  'closed',
])

/** « Clore sans suite » (D3 v98 BO-25-relation-clore): kept in her history, never shown to her. */
export const introductionClosedReason = app.enum('introduction_closed_reason', [
  'unreachable',
  'no_longer_wanted',
  'no_partner_offers_fund',
  'duplicate',
  'other',
])

/**
 * A request « Être mis en relation » and its follow-up. The proposal stays as made once the
 * client declines it (D3 v99 BO-25-relation-refusee), until another replaces it; a closed or
 * accepted request never reopens: the client's next request is a new one.
 */
export const adviserIntroduction = app.table(
  'adviser_introduction',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    /** The fund she asked from; null when she asked from « Mon conseiller » (INV-102). */
    fundId: uuid('fund_id').references(() => fund.id),
    /** The fund's class the firms are found for; null with the fund. */
    shareClassId: uuid('share_class_id').references(() => shareClass.id),
    requestedBy: uuid('requested_by')
      .notNull()
      .references(() => appUser.id),
    requestedAt: at('requested_at').notNull(),
    status: introductionStatus('status').notNull().default('requested'),
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    adviserUserId: uuid('adviser_user_id').references(() => appUser.id),
    proposedBy: uuid('proposed_by').references(() => appUser.id),
    proposedAt: at('proposed_at'),
    invitationId: uuid('invitation_id').references((): AnyPgColumn => invitation.id),
    closedReason: introductionClosedReason('closed_reason'),
    closedNote: text('closed_note'),
    closedBy: uuid('closed_by').references(() => appUser.id),
    closedAt: at('closed_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Asked from a fund, with its class; or from no fund, with none.
    check(
      'adviser_introduction_fund_whole',
      sql`(${t.fundId} IS NULL) = (${t.shareClassId} IS NULL)`,
    ),
    // A proposal is whole: the firm, its adviser, who proposed and when.
    check(
      'adviser_introduction_proposal_whole',
      sql`(${t.adviserFirmId} IS NULL) = (${t.adviserUserId} IS NULL)
        AND (${t.adviserFirmId} IS NULL) = (${t.proposedBy} IS NULL)
        AND (${t.adviserFirmId} IS NULL) = (${t.proposedAt} IS NULL)`,
    ),
    // Past the request, a proposal stands (a declined one stays); an invitation once invited.
    check(
      'adviser_introduction_status_whole',
      sql`(${t.status} IN ('requested', 'closed') OR ${t.adviserFirmId} IS NOT NULL)
        AND (${t.status} NOT IN ('invited', 'accepted') OR ${t.invitationId} IS NOT NULL)`,
    ),
    // Closed, and only closed, with its reason, its author and its time.
    check(
      'adviser_introduction_closure_whole',
      sql`(${t.status} = 'closed') = (${t.closedReason} IS NOT NULL)
        AND (${t.closedReason} IS NULL) = (${t.closedBy} IS NULL)
        AND (${t.closedReason} IS NULL) = (${t.closedAt} IS NULL)
        AND (${t.closedReason} IS NOT NULL OR ${t.closedNote} IS NULL)`,
    ),
    // One open request per client and fund: a second press finds the first (#245).
    uniqueIndex('adviser_introduction_open_key')
      .on(t.holderId, t.fundId)
      .where(sql`${t.status} NOT IN ('accepted', 'closed')`),
    // And one open request from no fund (INV-102).
    uniqueIndex('adviser_introduction_open_no_fund_key')
      .on(t.holderId)
      .where(sql`${t.fundId} IS NULL AND ${t.status} NOT IN ('accepted', 'closed')`),
    index('adviser_introduction_firm_idx').on(t.adviserFirmId),
  ],
)

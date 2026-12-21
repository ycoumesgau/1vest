import type * as t from '../db/schema'

/**
 * What each role may do (foundations 5.2), as data: every right is listed, nothing is implied.
 * An action not listed for a role is refused. Scope is checked apart (`authorize.ts`): a role
 * says what, a grant or a membership says on what.
 */
export const ACTIONS = [
  // Reads
  'holder.read',
  'subscription.read',
  'document.read',
  'file.read',
  /**
   * A file's status, approval date and next review, nothing else of it (#643): what D1 v236
   * `Groupe` prints on an entity's card. Reading the whole file includes it.
   */
  'file.status',
  /** Vigilance level, risk score and reasons, screening results (back-office PRD, BO-30). */
  'file.sensitive.read',
  'audit.read',
  /** The e-mail log (BO-92): administrator and middle office. */
  'outbox.read',
  // Creates
  'subscription.create',
  'document.upload',
  'client.create',
  'client_group.create',
  'invitation.send',
  // Updates
  'subscription.fill',
  'subscription.sign',
  'subscription.check',
  'subscription.take_over',
  'file.fill',
  'file.decide',
  'screening.decide',
  'requirement.waive',
  'request.answer',
  'suitability.attest',
  'payment.record',
  /** A payment from a payer other than the holder, accepted with a reason and evidence (BO-80). */
  'payment.accept_payer',
  /** A direct debit above the threshold, asked by the middle office (the owner, 2026-11-28). */
  'payment.ask_debit_exception',
  /** The second person's decision on it: never the one who asked. */
  'payment.decide_debit_exception',
  'centralisation.run',
  /** INV-26: a redemption asked, confirmed or cancelled by a signatory of the holder (#560). */
  'redemption.request',
  /** PAR-21 « Préparer un rachat »: prepared by the firm, confirmed by the client's code. */
  'redemption.prepare',
  /** BO-83: a fund's redemptions centralised, capped and executed; the middle office's. */
  'redemption.run',
  /** INV-28: a holder's vote in a consultation, cast by one of its signatories, by a code. */
  'consultation.vote',
  /** BO-82: a capital call, a distribution or an assembly announced, confirmed, paid or cancelled. */
  'fund_event.manage',
  /**
   * BO-84: a firm's statements read, its billing account checked, a statement approved (a second
   * person above the threshold) and paid; the middle office's (foundations 4.5).
   */
  'retrocession.run',
  /**
   * BO-51 « Rémunération » read: a firm's statements, why they wait, its attestation and its
   * billing account, with no button (D3 v180, state 8): sales and the middle office.
   */
  'retrocession.read',
  /**
   * BO-85: a holding's firm changed on the client's written instruction, a transfer given to a
   * firm or kept with none; the middle office's (back-office PRD, BO-85).
   */
  'attribution.change',
  /** BO-61: what drives a fund's journeys, its share classes, its video. */
  'fund.manage',
  /** BO-62: a NAV entered or corrected. */
  'nav.manage',
  'firm.manage',
  'team.manage',
  /**
   * BO-32 « Corriger » the client group's « Contact 1vest » (D3 v226 `BO-32-groupe-etats` 3
   * and 5): sales, the middle office and the administrator; never compliance.
   */
  'client_group.contact',
  'staff.manage',
  'parameter.manage',
  'demo.reset',
  /** The daily run of file reviews, ageing and screening (foundations 8.2, 8.4). */
  'schedule.run',
  // Deletes
  'subscription.cancel',
  'document.delete',
] as const

export type Action = (typeof ACTIONS)[number]
export type GrantRole = (typeof t.grantRole.enumValues)[number]
export type FirmRole = (typeof t.firmRole.enumValues)[number]
export type StaffRole = (typeof t.staffRoleName.enumValues)[number]

const VIEWER: Action[] = ['holder.read', 'subscription.read', 'document.read']
const PREPARER: Action[] = [
  ...VIEWER,
  'subscription.create',
  'subscription.fill',
  'file.read',
  'file.status',
  'file.fill',
  'document.upload',
  'request.answer',
]

/** Investor side, on the scope of the grant (client group, holder, or one subscription). */
export const GRANT_RIGHTS: Record<GrantRole, readonly Action[]> = {
  // #721 point 10 (b): the status of each file in its scope, as D1 v271 `VehiculeLecture` draws
  // it for a reader, not the file (as for `team_admin`, #643).
  viewer: [...VIEWER, 'file.status'],
  preparer: PREPARER,
  signatory: [
    ...PREPARER,
    'subscription.sign',
    'subscription.cancel',
    'redemption.request',
    'consultation.vote',
  ],
  // Foundations 5.2 and E4: the team admin invites colleagues and sets their scope and role.
  // #643: the status of each file in its scope, as D1 `Groupe` draws it, not the file.
  team_admin: [...VIEWER, 'file.status', 'team.manage', 'invitation.send'],
}

/**
 * Partner side, on the firm's clients. The firm reads the personal documents (foundations 10),
 * uploads on a subscription what PAR-33 names, and on the holder the documents of the file it
 * fills on the client's behalf (foundations 8.4).
 */
const ADVISER: Action[] = [
  ...VIEWER,
  'subscription.create',
  'subscription.fill',
  // PAR-33: cancel until approved (the status rule is the service's), upload a form signed on paper.
  'subscription.cancel',
  'document.upload',
  'file.read',
  'file.status',
  'file.fill',
  'request.answer',
  'suitability.attest',
  'client.create',
  'redemption.prepare',
]
export const FIRM_RIGHTS: Record<FirmRole, readonly Action[]> = {
  adviser: ADVISER,
  firm_admin: [...ADVISER, 'firm.manage'],
}

/** Back office: no tenant, everything within the role. */
export const STAFF_RIGHTS: Record<StaffRole, readonly Action[]> = {
  // `subscription.create`: an institutional subscription on a client group (`STAFF_TARGETS`).
  sales: [
    ...VIEWER,
    'client_group.create',
    'subscription.create',
    'invitation.send',
    // BO-51 « Rémunération », read with no button (D3 v180, state 8; #770).
    'retrocession.read',
    // BO-32 « Corriger » the contact 1vest (D3 v226 `BO-32-groupe-etats` 5).
    'client_group.contact',
  ],
  middle_office: [
    ...VIEWER,
    'file.read',
    'file.status',
    // Owner, issue #17: an order received by e-mail or on paper is opened on behalf (7.4,
    // rule 1, has the middle office fill it).
    'subscription.create',
    'subscription.fill',
    'file.fill',
    'subscription.check',
    'subscription.take_over',
    'payment.record',
    'payment.ask_debit_exception',
    'centralisation.run',
    // BO-83: the redemption runs are the middle office's, as the centralisation (#560).
    'redemption.run',
    // BO-82: the middle office enters a fund's events as 1vest announces them.
    'fund_event.manage',
    // BO-84: the retrocession run is the middle office's (back-office PRD, BO-84).
    'retrocession.run',
    'retrocession.read',
    // BO-85: who is entitled to which units is the middle office's, as the run (#575).
    'attribution.change',
    // Screen inventory, BO-61 and BO-62: the fund's parameters and NAVs are the middle office's.
    'fund.manage',
    'nav.manage',
    'document.upload',
    'document.delete',
    // Investor PRD 9.4: after the signature, cancellation goes through the middle office.
    'subscription.cancel',
    // Foundations 7.1: the middle office may answer a request on behalf (BO-21, « Répondre
    // pour son compte »), which the timeline shows.
    'request.answer',
    // BO-34: middle office and admin invite, change or revoke an LP's users.
    'team.manage',
    'invitation.send',
    'client_group.contact',
    // Screen inventory, BO-92: the e-mail log is the administrator's and the middle office's.
    'outbox.read',
  ],
  compliance: [
    ...VIEWER,
    'file.read',
    'file.status',
    'file.sensitive.read',
    'file.decide',
    'screening.decide',
    'requirement.waive',
    // BO-80: the middle office never matches another payer's payment alone.
    'payment.accept_payer',
    // A debit above the threshold is approved by another person than the middle office's.
    'payment.decide_debit_exception',
    // Investor PRD 10.2: the requirement rules are data compliance edits (its family only).
    'parameter.manage',
    // Screen inventory, BO-91: the audit log is the administrator's and compliance's; the
    // register's export (foundations 8.5) is read from it.
    'audit.read',
  ],
  admin: [
    'holder.read',
    'subscription.read',
    // Foundations 10: staff read the documents; the investor file stays with its own roles.
    'document.read',
    'team.manage',
    'invitation.send',
    'client_group.contact',
    'audit.read',
    'outbox.read',
    'staff.manage',
    'parameter.manage',
    // Screen inventory, BO-61: the fund detail is the middle office's and the administrator's.
    'fund.manage',
    'demo.reset',
    'schedule.run',
  ],
}

export type TargetKind =
  | 'holder'
  | 'subscription'
  | 'investor_file'
  | 'document'
  | 'client_group'
  | 'adviser_firm'
  | 'house'

/**
 * What each action applies to. An action asked on another kind of target is refused: a sign on a
 * holder or a read of the house means a caller's mistake, never a right.
 */
export const ACTION_TARGETS: Record<Action, readonly TargetKind[]> = {
  'holder.read': ['holder'],
  'subscription.read': ['subscription'],
  'document.read': ['document'],
  'file.read': ['investor_file'],
  'file.status': ['investor_file'],
  'file.sensitive.read': ['investor_file'],
  'audit.read': ['house'],
  'outbox.read': ['house'],
  'subscription.create': ['holder', 'client_group'],
  'document.upload': ['holder', 'subscription'],
  'client.create': ['adviser_firm'],
  'client_group.create': ['house'],
  'invitation.send': ['client_group'],
  'subscription.fill': ['subscription'],
  'subscription.sign': ['subscription'],
  'subscription.check': ['subscription'],
  'subscription.take_over': ['subscription'],
  'file.fill': ['investor_file'],
  'file.decide': ['investor_file'],
  'screening.decide': ['investor_file'],
  'requirement.waive': ['investor_file', 'subscription'],
  'request.answer': ['subscription', 'investor_file'],
  'suitability.attest': ['holder'],
  'payment.record': ['subscription'],
  'payment.accept_payer': ['subscription'],
  'payment.ask_debit_exception': ['subscription'],
  'payment.decide_debit_exception': ['subscription'],
  'centralisation.run': ['house'],
  'redemption.request': ['holder'],
  'redemption.prepare': ['holder'],
  'redemption.run': ['house'],
  'consultation.vote': ['holder'],
  'fund_event.manage': ['house'],
  'retrocession.run': ['house'],
  'retrocession.read': ['house'],
  'attribution.change': ['house'],
  'fund.manage': ['house'],
  'nav.manage': ['house'],
  'firm.manage': ['adviser_firm'],
  'team.manage': ['client_group', 'holder'],
  'client_group.contact': ['client_group'],
  'staff.manage': ['house'],
  'parameter.manage': ['house'],
  'demo.reset': ['house'],
  'schedule.run': ['house'],
  'subscription.cancel': ['subscription'],
  'document.delete': ['document'],
}

/**
 * Where a staff role's right is narrower than its action: sales starts an institutional
 * subscription on a client group and never a retail order (foundations 5.2); the middle office
 * opens a retail order for a holder, which it fills on behalf (7.4, rule 1), and never an
 * institutional subscription (owner, issue #17). A call that names no kind of target is not narrowed: every write of
 * `subscription.create` names one, and no list is built on that right.
 */
export const STAFF_TARGETS: Partial<
  Record<StaffRole, Partial<Record<Action, readonly TargetKind[]>>>
> = {
  sales: { 'subscription.create': ['client_group'] },
  middle_office: { 'subscription.create': ['holder'] },
}

/**
 * Fields of an investor file that only compliance sees (back-office PRD, BO-30 and BO-31): the
 * vigilance level and what tells it. A second look exists only at the enhanced level (8.1). The
 * adviser's « Note pour 1vest » too (PAR-24), written for compliance.
 */
export const SENSITIVE_FILE_FIELDS = [
  'vigilanceLevel',
  'riskScore',
  'riskReasons',
  'secondLookBy',
  'secondLookAt',
  'noteToCompliance',
] as const

/**
 * The approval of a file, read by everyone who reads the file once it is approved (and while
 * its update is due or its operations restricted). Before that, an approval already written is
 * the first of two, which exists only at the enhanced level: compliance reading.
 */
export const APPROVAL_FILE_FIELDS = ['approvedBy', 'approvedAt'] as const
export const APPROVED_FILE_STATUSES: readonly string[] = ['approved', 'update_due', 'restricted']

/** Fields that stay in the back office (foundations 7.1: internal and shared reasons). */
export const STAFF_ONLY_FILE_FIELDS = ['rejectionReasonInternal'] as const

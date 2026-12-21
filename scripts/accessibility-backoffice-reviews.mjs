/**
 * BO-45 « Revues et mises à jour » for the accessibility test (#574): what the stand-in of `core`
 * answers for `file-reviews`, a file at each step of D3 v172 `BO-45-etats`. People and ids of
 * the audit; the shapes are the domain API's (`apps/backoffice/src/lib/reviews.ts`). The audit
 * signs in as an administrator, whom BO-45 refuses (it is compliance's): it audits that refusal,
 * and these reads draw the page for a profile given the compliance role.
 */
const file = (n, over) => ({
  fileId: `5e7a0c41-2b3d-4e5f-8a6b-7c8d9e0f1a${String(n).padStart(2, '0')}`,
  holderId: `5e7a0c41-2b3d-4e5f-8a6b-7c8d9e0f1b${String(n).padStart(2, '0')}`,
  holderName: 'Gaspard Lemarié',
  holderType: 'person',
  civility: 'M.',
  channel: 'direct',
  firm: null,
  status: 'update_due',
  nextReviewAt: '2026-09-30',
  dueOn: '2026-09-30',
  vigilanceLevel: 'standard',
  escalationState: 'adviser_notified',
  bucket: 'overdue',
  update: { since: '2026-09-30T07:00:00.000Z', change: null, answerBy: null, sentAt: null },
  openedEarly: false,
  endingBlock: null,
  nextReminderAt: null,
  reminders: { count: 1, lastAt: '2026-09-30T08:00:00.000Z', dates: ['2026-09-30T08:00:00.000Z'] },
  adviserToldAt: null,
  complianceReviewAt: null,
  restrictionProposedAt: null,
  restriction: null,
  restrictionLifted: null,
  positions: [
    { fundName: '1vest Capital Europe 3', fundShortName: 'VCE 3', shareClass: 'A', lastIssuedOn: '2026-05-06' },
  ],
  ...over,
})

export const REVIEW_FILES = [
  file(1, {
    holderName: 'Clémence Aubertin',
    civility: 'Mme',
    status: 'restricted',
    nextReviewAt: '2026-08-31',
    dueOn: '2026-08-31',
    escalationState: 'operations_restricted',
    restriction: {
      at: '2026-10-20T09:00:00.000Z',
      byUserId: 'user-staff-compliance-second',
      reason: 'Aucune réponse à la relance ni à l’appel.',
    },
  }),
  file(2, { restrictionProposedAt: '2026-11-06T02:00:00.000Z' }),
  file(3, {
    holderName: 'Odile Thévenet',
    civility: 'Mme',
    channel: 'advised',
    firm: { id: 'firm-ardeval', name: 'Ardéval Patrimoine' },
    nextReviewAt: '2026-10-15',
    dueOn: '2026-10-15',
    adviserToldAt: '2026-10-29T08:00:00.000Z',
  }),
  file(4, {
    holderName: 'Aurélien Brissac',
    channel: 'advised',
    firm: { id: 'firm-ardeval', name: 'Ardéval Patrimoine' },
    nextReviewAt: '2026-12-20',
    dueOn: '2026-12-20',
    bucket: 'within30Days',
    escalationState: 'none',
    openedEarly: true,
    nextReminderAt: '2026-11-13T09:05:00.000Z',
  }),
  file(5, {
    holderName: 'Hortense Maréchal',
    civility: 'Mme',
    status: 'in_review',
    nextReviewAt: '2027-03-14',
    dueOn: '2027-03-14',
    bucket: 'later',
    escalationState: 'none',
    update: { since: '2026-11-01T07:00:00.000Z', change: null, answerBy: null, sentAt: '2026-11-11T10:00:00.000Z' },
    reminders: { count: 0, lastAt: null, dates: [] },
  }),
  file(6, {
    holderName: 'Camille Vasseur',
    civility: 'Mme',
    status: 'approved',
    nextReviewAt: '2029-03-12',
    dueOn: '2029-03-12',
    bucket: 'later',
    escalationState: 'none',
    update: null,
    reminders: { count: 0, lastAt: null, dates: [] },
  }),
]

export const REVIEW_READS = {
  'file-reviews': {
    asOf: '2026-11-12T08:40:00.000Z',
    upToDate: { count: 1, total: 6 },
    byReviewDate: { overdue: 3, within30Days: 1, within90Days: 0, later: 2 },
    byBlock: [
      { kind: 'identity', upToDate: 5, pendingValidation: 0, updateExpected: 1 },
      { kind: 'contact', upToDate: 4, pendingValidation: 1, updateExpected: 1 },
    ],
    files: REVIEW_FILES,
  },
}

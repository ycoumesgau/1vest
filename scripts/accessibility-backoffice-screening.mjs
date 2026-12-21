/**
 * BO-44 « Criblage » for the accessibility test (#574): what the stand-in of `core` answers for
 * `screening`, `screening-runs` and `screening-subjects`, the runs of D3 v172 `BO-44-criblage`
 * and the holders of `BO-44-relancer`. People and ids of the audit; the shapes are the domain
 * API's (`apps/backoffice/src/lib/screening.ts`). The runs are dated from today, so that they
 * fall in the page's default period (the last seven days). The query is not read: the page behind
 * the drawer already holds the relaunch's line, and the drawer's result keeps the lines of its
 * own run's time.
 */
const id = (n) => `6f8b1d52-3c4e-4f60-9b7c-8d9e0f1a2b${String(n).padStart(2, '0')}`
const LEMARIE = id(51)
const MONTCLAR = id(52)
export const SCREENING_HOLDER = LEMARIE
const DAY = 86_400_000
const today = new Date().toISOString().slice(0, 10)
/** `n` days before today, at `hm` (UTC). */
const ago = (n, hm) =>
  new Date(new Date(`${today}T${hm}:00.000Z`).getTime() - n * DAY).toISOString()
export const SCREENING_AT = ago(0, '08:31')

const person = (name, civility, over = {}) => ({
  kind: 'person',
  name,
  civility,
  holderId: id(60 + name.length),
  fileId: id(80 + name.length),
  fileStatus: 'approved',
  reviewOverdue: false,
  ...over,
})
const line = (n, ranAt, trigger, subject, over = {}) => ({
  id: id(n),
  ranAt,
  provider: 'opensanctions',
  trigger,
  subject,
  by: null,
  subscription: null,
  confirmedByHolder: trigger === 'file_submitted',
  sinceDays: trigger === 'scheduled' ? 30 : null,
  hitCount: 0,
  hits: [],
  ...over,
})
const hit = (n, decision, over = {}) => ({
  id: id(n),
  decision,
  reason: null,
  decidedAt: null,
  name: 'Entrée fictive',
  scoreBp: 9100,
  ...over,
})

export const SCREENING_READS = {
  screening: {
    schedule: {
      sinceDays: 30,
      lastPass: {
        id: id(1),
        startedAt: ago(0, '01:00'),
        due: 2,
        screened: 2,
        hits: 0,
        left: 0,
        interrupted: null,
        running: false,
      },
    },
    provider: {
      name: 'opensanctions',
      simulated: true,
      state: 'simulated',
      lastExchangeAt: SCREENING_AT,
      lastSuccessAt: SCREENING_AT,
      lastFailure: null,
    },
  },
  'screening-runs': {
    total: 9,
    page: 1,
    perPage: 8,
    items: [
      line(11, SCREENING_AT, 'manual', person('Gaspard Lemarié', 'M.', { holderId: LEMARIE, reviewOverdue: true }), {
        // The reader of the audit (« (vous) »).
        by: { id: 'user-staff-admin', name: 'Camille Rochebrune', isMe: true },
      }),
      line(12, ago(0, '01:00'), 'scheduled', person('Odile Thévenet', 'Mme')),
      line(13, ago(0, '01:00'), 'scheduled', person('Yanis Carpentier', 'M.')),
      line(14, ago(1, '10:18'), 'subscription', person('Mathilde Aubrac', 'Mme'), {
        subscription: { id: id(31), reference: 'SOUS-2026-00041', status: 'under_review', signed: true },
      }),
      line(15, ago(2, '13:12'), 'subscription', person('Camille Vasseur', 'Mme'), {
        subscription: { id: id(32), reference: 'SOUS-2026-00039', status: 'under_review', signed: true },
      }),
      line(16, ago(2, '01:00'), 'scheduled', person('Armand Delorme', 'M.'), {
        hitCount: 1,
        hits: [hit(41, 'cleared', { reason: 'homonyme', decidedAt: ago(1, '09:00') })],
      }),
      line(17, ago(3, '09:40'), 'file_submitted', person('Étienne Rouvière', 'M.', { fileStatus: 'in_review' }), {
        hitCount: 1,
        hits: [hit(42, 'pending')],
      }),
      line(18, ago(4, '01:00'), 'scheduled', person('Bérénice Allard', 'Mme'), {
        hitCount: 1,
        hits: [hit(43, 'cleared', { reason: 'homonyme', decidedAt: ago(3, '09:00') })],
      }),
    ],
  },
  'screening-subjects': {
    people: [
      {
        holderId: LEMARIE,
        kind: 'person',
        name: 'Gaspard Lemarié',
        civility: 'M.',
        channel: 'direct',
        firmName: null,
        file: {
          id: id(71),
          status: 'approved',
          approvedAt: '2023-09-30T10:00:00.000Z',
          vigilanceLevel: 'standard',
          nextReviewAt: '2026-09-30',
          reviewOverdue: true,
        },
        // The relaunch the page behind already holds.
        lastRun: { ranAt: SCREENING_AT, trigger: 'manual', hits: 0 },
        people: [],
      },
    ],
    entities: [
      {
        holderId: MONTCLAR,
        kind: 'organisation',
        name: 'Corbélie Participations SAS',
        civility: null,
        channel: 'advised',
        firmName: 'Cabinet Lormel Conseil',
        file: {
          id: id(72),
          status: 'approved',
          approvedAt: '2026-11-06T10:00:00.000Z',
          vigilanceLevel: 'standard',
          nextReviewAt: '2029-11-06',
          reviewOverdue: false,
        },
        lastRun: { ranAt: ago(5, '10:00'), trigger: 'file_submitted', hits: 0 },
        people: [
          { name: 'Hugues Montclar', roles: ['legal_representative', 'beneficial_owner'] },
          { name: 'Aurélie Montclar', roles: ['authorised_signatory', 'beneficial_owner'] },
        ],
      },
      // Found with « Gaspard Lemarié » by « lema »: the search's two groups (D0 v117).
      {
        holderId: id(55),
        kind: 'organisation',
        name: 'SCI Lemarié Patrimoine',
        civility: null,
        channel: 'direct',
        firmName: null,
        file: {
          id: id(56),
          status: 'approved',
          approvedAt: '2025-10-15T10:00:00.000Z',
          vigilanceLevel: 'standard',
          nextReviewAt: '2028-10-15',
          reviewOverdue: false,
        },
        lastRun: { ranAt: ago(6, '02:00'), trigger: 'scheduled', hits: 0 },
        people: [{ name: 'Gaspard Lemarié', roles: ['legal_representative'] }],
      },
    ],
  },
}

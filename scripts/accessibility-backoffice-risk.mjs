/**
 * BO-41's risk grid for the accessibility test (#574; D3 v150 `BO-41-decision`, v181
 * `BO-41-mise-a-jour-decision`): what the stand-in of `core` answers for `files/{id}/risk`, on
 * the audited file under review and on its update. On the first, nothing raised and the screening's
 * possible match still to be dealt with; on the update, as v181 draws it, her residence moved to
 * Belgium, not on the list, and her declaration was confirmed. The shapes are the domain
 * API's (`apps/backoffice/src/lib/risk.ts`).
 */
const factors = ({ country, changed, screenedOn, possible }) => [
  {
    code: 'pep',
    raised: false,
    effect: 'enhanced',
    origin: {
      kind: 'pep',
      declaredOn: '2026-11-27',
      confirmedOn: changed ? '2026-11-11' : null,
      screenedOn: changed ? null : screenedOn,
    },
  },
  {
    code: 'screening',
    raised: false,
    effect: 'enhanced_escalation',
    origin: {
      kind: 'screening',
      screenedOn,
      possible,
      pending: possible,
      cleared: 0,
      clearedOn: null,
      confirmed: 0,
      confirmedOn: null,
      confirmedBy: null,
    },
  },
  {
    code: 'country',
    raised: false,
    effect: 'enhanced',
    origin: { kind: 'country', residence: country, nationalities: ['FR'] },
    ...(changed ? { changed: country !== 'FR' } : {}),
  },
  {
    code: 'sector',
    raised: false,
    effect: 'one_up',
    origin: { kind: 'sector', sector: 'naf_k', declaredOn: '2026-11-27' },
    ...(changed ? { changed: false } : {}),
  },
  {
    code: 'payer_amount',
    raised: false,
    effect: 'one_up',
    origin: { kind: 'payer_amount', orders: 1, orderOn: '2026-11-29', paid: false, wealthDeclared: true },
    ...(changed ? { changed: false } : {}),
  },
]
const NEXT = { simplified: '2031-12-06', standard: '2029-12-06', enhanced: '2027-12-06' }

/**
 * The audited file once its match is confirmed and the review escalated (D3 v185
 * `BO-41-decision-escalade`): a copy of its reads under this id.
 */
export const ESCALATED_FILE_ID = '5e7a1c0d-2b3f-4a6e-9c8d-0f1e2d3c4b5a'
const ESCALATED_BY = 'c68a1b25-03c6-46d4-afd9-4996097348a1'

/** Adds the grid of the file under review, and of its update, to the stand-in's reads. */
export function withRiskReads(reads, { file, update }) {
  reads[`files/${file}/risk`] = {
    proposed: 'standard',
    escalation: false,
    factors: factors({ country: 'FR', changed: false, screenedOn: '2026-11-29', possible: 1 }),
    before: null,
    nextReview: NEXT,
  }
  reads[`files/${update}/risk`] = {
    proposed: 'standard',
    escalation: false,
    factors: factors({ country: 'BE', changed: true, screenedOn: '2026-11-11', possible: 0 }),
    before: {
      proposed: 'standard',
      escalation: false,
      asOf: '2024-03-14T10:00:00.000Z',
      factors: factors({ country: 'FR', changed: false, screenedOn: '2024-03-14', possible: 0 }),
    },
    nextReview: NEXT,
  }
  // Escalated: the same file, its match confirmed, the escalation the latest mark of the review.
  const copy = (v) => JSON.parse(JSON.stringify(v).replaceAll(file, ESCALATED_FILE_ID))
  for (const key of Object.keys(reads).filter((k) => k === `files/${file}` || k.startsWith(`files/${file}/`))) {
    reads[key.replace(file, ESCALATED_FILE_ID)] = copy(reads[key])
  }
  const base = `files/${ESCALATED_FILE_ID}`
  for (const hit of reads[base].screening ?? []) {
    if (hit.decision === 'pending') {
      hit.decision = 'confirmed'
      hit.reason = 'Même date de naissance et même mandat que la personne listée'
      hit.decidedAt = '2026-12-01T08:30:00.000Z'
    }
  }
  reads[`${base}/timeline`] = [
    ...reads[`${base}/timeline`],
    {
      id: 'e5ca1a7e-0000-4000-8000-000000000001',
      action: 'file.escalated',
      actorUserId: ESCALATED_BY,
      actorName: 'Sarah Benali',
      actorSide: 'staff',
      onBehalfOfHolderId: null,
      source: 'in_app',
      before: null,
      after: null,
      reason: null,
      occurredAt: '2026-12-01T08:31:00.000Z',
    },
  ]
  reads[`${base}/risk`] = {
    ...reads[`files/${file}/risk`],
    proposed: 'enhanced',
    escalation: true,
    factors: reads[`files/${file}/risk`].factors.map((f) =>
      f.code === 'screening'
        ? {
            ...f,
            raised: true,
            origin: {
              ...f.origin,
              pending: 0,
              confirmed: 1,
              confirmedOn: '2026-12-01',
              confirmedBy: ESCALATED_BY,
            },
          }
        : f,
    ),
  }
}

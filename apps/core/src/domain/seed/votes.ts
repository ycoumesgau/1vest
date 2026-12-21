import type {
  commitment,
  consultation,
  consultationVoter,
  document,
  resolution,
} from '../db/schema'
import { SEED_RESOLUTIONS, seedResolution } from '../documents/assembly-papers'
import { dayPlus, paperRow } from './events'
import { seedId } from './ids'

type Insert<T extends { $inferInsert: unknown }> = T['$inferInsert']

const EPD8 = 'onevest-direct-lending-viii'
const KEY = 'epd8-consultation'
const MIDDLE_OFFICE = seedId('user', 'staff-middle-office')

/**
 * The example total of VDL VIII's commitments the weights are taken of (D1 `Consultation`: SC
 * Montclar Patrimoine's 3 000 000,00 € weigh « 0,25 % des engagements du fonds. Valeur
 * d'exemple »): the fund is simulated, its few seeded commitments are not a fund's whole. Marked
 * on screen as the consultation is (coordinator's note of 14 December 2026: the prototype rules).
 */
export const EPD8_EXAMPLE_TOTAL = 120_000_000_000

/**
 * The other investors' votes, invented, in basis points of the commitments: with SC Montclar
 * Patrimoine's vote as D1 `ConsultationVotee` draws it (for, against, for), the result reads as
 * D1 `ConsultationResultat`: 78,4 / 9,3 / 2,1, 41,7 / 44,9 / 3,2, 86,0 / 1,5 / 2,3, 10,2 % without
 * a vote; two adopted, one rejected.
 */
const EXAMPLE_VOTES: Record<number, [number, number, number]> = {
  1: [7_815, 930, 210],
  2: [4_170, 4_465, 320],
  3: [8_575, 150, 230],
}

/**
 * INV-28's consultation (D1 `Consultation`, « Consultation des investisseurs »): a written vote
 * of VDL VIII's investors on three resolutions, outside any assembly, open from 4 days before
 * the seed runs until 17 days after it, at 18 h in Paris (D1's 23/11 to 14/12, its canvas's day
 * the 27/11). Every holder committed to the fund votes, its commitment read as the vote opened.
 * Its letter and each resolution's text are papers of the fund (`assembly-papers.ts`).
 */
export function consultationRows(input: {
  today: string
  commitments: Insert<typeof commitment>[]
}): {
  documents: Insert<typeof document>[]
  consultations: Insert<typeof consultation>[]
  resolutions: Insert<typeof resolution>[]
  voters: Insert<typeof consultationVoter>[]
} {
  const fundId = seedId('fund', EPD8)
  const id = seedId('consultation', KEY)
  const opens = dayPlus(input.today, -4)
  const closes = dayPlus(input.today, 17)
  // 18 h in Paris: 17 h UTC in winter, 16 h in summer.
  const closesAt = new Date(
    Date.parse(`${closes}T18:00:00Z`) -
      parisOffsetMinutes(new Date(`${closes}T12:00:00Z`)) * 60_000,
  )
  const openedAt = new Date(`${opens}T08:00:00.000Z`)
  const letterId = seedId('document', `${KEY}:letter`)
  const documents = [
    paperRow(
      letterId,
      fundId,
      { kind: 'letter', fund: EPD8, opens, closes },
      'consultation_letter',
      opens,
    ),
    ...SEED_RESOLUTIONS.map((n) =>
      paperRow(
        seedId('document', `${KEY}:resolution-${n}`),
        fundId,
        { kind: 'resolution', fund: EPD8, day: opens, rank: n, of: SEED_RESOLUTIONS.length },
        'resolution_text',
        opens,
      ),
    ),
  ]
  const voters = input.commitments
    .filter((c) => c.fundId === fundId)
    .map((c) => ({
      id: seedId('consultation_voter', `${KEY}:${c.holderId}`),
      consultationId: id,
      holderId: c.holderId,
      commitmentAmount: c.committedAmount,
      createdAt: openedAt,
    }))
  const voted = voters.reduce((n, v) => n + v.commitmentAmount, 0)
  if (voted > EPD8_EXAMPLE_TOTAL)
    throw new Error('seed: VDL VIII commitments above its example total')
  return {
    documents,
    consultations: [
      {
        id,
        fundId,
        fundEventId: null,
        status: 'open',
        opensOn: opens,
        closesAt,
        commitmentsTotal: EPD8_EXAMPLE_TOTAL,
        letterDocumentId: letterId,
        example: true,
        createdBy: MIDDLE_OFFICE,
        openedAt,
        openedBy: MIDDLE_OFFICE,
        createdAt: new Date(`${dayPlus(opens, -3)}T09:00:00.000Z`),
        updatedAt: openedAt,
      },
    ],
    resolutions: SEED_RESOLUTIONS.map((n) => {
      const [forBp, againstBp, abstainBp] = EXAMPLE_VOTES[n] as [number, number, number]
      return {
        id: seedId('resolution', `${KEY}:${n}`),
        consultationId: id,
        rank: n,
        ...seedResolution(n),
        textDocumentId: seedId('document', `${KEY}:resolution-${n}`),
        majority: 'simple',
        exampleForBp: forBp,
        exampleAgainstBp: againstBp,
        exampleAbstainBp: abstainBp,
        createdAt: new Date(`${dayPlus(opens, -3)}T09:00:00.000Z`),
        updatedAt: openedAt,
      }
    }),
    voters,
  }
}

/** Paris's offset from UTC at a moment, in minutes (60 in winter, 120 in summer). */
function parisOffsetMinutes(at: Date) {
  const local = new Date(at.toLocaleString('en-US', { timeZone: 'Europe/Paris' }))
  const utc = new Date(at.toLocaleString('en-US', { timeZone: 'UTC' }))
  return Math.round((local.getTime() - utc.getTime()) / 60_000)
}

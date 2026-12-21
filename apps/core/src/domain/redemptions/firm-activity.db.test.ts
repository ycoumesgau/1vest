import { eq, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { holderHistory } from '../reads/history'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, TEST_SECRET, value } from '../test-kit'
import { record } from '../write'
import {
  cancelRedemption,
  confirmRedemption,
  prepareRedemption,
  requestRedemptionCode,
  sendRedemptionDraft,
  updateRedemptionDraft,
} from './service'

/**
 * PAR-21 « Activité » (D2 v180 `PAR-25-rachats`, states 4 and 5, #739): the lines of a request
 * the firm prepared, a draft's included, without its saves; none for another firm's request, and
 * none of them for the middle office's history of the holder or for her.
 */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const at = (minute: number) => new Date(`2026-12-14T10:${String(minute).padStart(2, '0')}:00Z`)

describe('a firm’s redemption in its client’s activity (D2 v180 4)', () => {
  it('reads its drafts, sends and withdrawals, her cancellation, and no draft’s save', async () => {
    const adviser = (m: number) => kit.as(PEOPLE.adviser, 'partner', at(m))
    const units = { shareClassId: VCE3_A, kind: 'units' as const, unitsScaled: 1_000 }
    const sent = value(await prepareRedemption(kit.db, await adviser(1), CLIENT_HOLDER, units))
    value(
      await updateRedemptionDraft(kit.db, await adviser(2), sent.id, {
        ...units,
        unitsScaled: 2_000,
      }),
    )
    const reference = value(await sendRedemptionDraft(kit.db, await adviser(3), sent.id))
      .reference as string
    value(await cancelRedemption(kit.db, await kit.as(PEOPLE.client, 'investor', at(4)), sent.id))
    const withdrawn = value(await prepareRedemption(kit.db, await adviser(5), CLIENT_HOLDER, units))
    value(await cancelRedemption(kit.db, await adviser(6), withdrawn.id))
    // Another firm's request (one she made with her former firm): not this firm's to read.
    const other = value(await prepareRedemption(kit.db, await adviser(7), CLIENT_HOLDER, units))
    await kit.db
      .update(t.redemptionRequest)
      .set({ adviserFirmId: seedId('organisation', 'firm-lormel') })
      .where(eq(t.redemptionRequest.id, other.id))
    // Sent, then confirmed by her with the code she was sent.
    const confirmed = value(await prepareRedemption(kit.db, await adviser(8), CLIENT_HOLDER, units))
    value(await sendRedemptionDraft(kit.db, await adviser(9), confirmed.id))
    const client = await kit.as(PEOPLE.client, 'investor', at(10))
    const { code } = value(
      await requestRedemptionCode(
        kit.db,
        client,
        CLIENT_HOLDER,
        { requestId: confirmed.id } as never,
        TEST_SECRET,
      ),
    )
    value(await confirmRedemption(kit.db, client, confirmed.id, { code }, TEST_SECRET))
    // The fund's run, as `run.ts` writes its lines: centralised, then executed in whole, in part
    // or not at all (each request has one of these; the board's labels are read from each).
    const run = [
      ['redemption.centralised', { status: 'centralised', servedScaled: 1_000, ratioBp: 5_000 }],
      [
        'redemption.executed',
        { status: 'executed', servedScaled: 2_000, paidAmount: 31_702, navDate: '2027-01-29' },
      ],
      [
        'redemption.partly_executed',
        {
          status: 'partly_executed',
          servedScaled: 1_000,
          paidAmount: 15_851,
          navDate: '2027-01-29',
        },
      ],
      ['redemption.not_executed', { status: 'not_executed' }],
    ] as const
    for (const [n, [action, after]] of run.entries()) {
      const middle = await kit.as(PEOPLE.middle, 'backoffice', at(12 + n))
      await kit.db.transaction((tx) =>
        record(tx, middle, {
          subjectType: 'redemption_request',
          subjectId: confirmed.id,
          holderId: CLIENT_HOLDER,
          action,
          after: { ...after },
        }),
      )
    }
    // The firm's request of another of its clients: in that client's activity, not in hers.
    const elsewhere = value(
      await prepareRedemption(kit.db, await adviser(20), CLIENT_HOLDER, units),
    )
    const [another] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(ne(t.holder.id, CLIENT_HOLDER))
      .limit(1)
    await kit.db
      .update(t.redemptionRequest)
      .set({ holderId: another?.id as string })
      .where(eq(t.redemptionRequest.id, elsewhere.id))

    const ours = new Set([sent.id, withdrawn.id, other.id, confirmed.id, elsewhere.id])
    const read = async (rights: Awaited<ReturnType<typeof kit.rights>>) =>
      value(await holderHistory(kit.db, rights, CLIENT_HOLDER, { limit: 100 })).items.filter(
        (l) => l.subject?.type === 'redemption_request' && ours.has(l.subject.id),
      )
    const firm = await read(await kit.rights(PEOPLE.adviser, 'partner'))
    expect(
      firm.map((l) => [
        l.action,
        l.subject.type === 'redemption_request' ? l.subject.id : null,
        l.actorSide,
      ]),
    ).toEqual([
      ...[...run].reverse().map(([action]) => [action, confirmed.id, 'staff']),
      ['redemption.confirmed', confirmed.id, 'investor'],
      ['redemption.prepared', confirmed.id, 'partner'],
      ['redemption.drafted', confirmed.id, 'partner'],
      ['redemption.cancelled', withdrawn.id, 'partner'],
      ['redemption.drafted', withdrawn.id, 'partner'],
      ['redemption.cancelled', sent.id, 'investor'],
      ['redemption.prepared', sent.id, 'partner'],
      ['redemption.drafted', sent.id, 'partner'],
    ])
    // Its fund, class, reference and status now, for « Rachat préparé, VCE 3, part A · RACH-… ».
    expect(firm[9]?.subject).toEqual({
      type: 'redemption_request',
      id: sent.id,
      reference,
      status: 'cancelled',
      fund: {
        id: seedId('fund', 'onevest-capital-europe-3'),
        name: '1vest Capital Europe 3',
        shortName: 'VCE 3',
      },
      shareClass: { id: VCE3_A, code: 'A', unitDecimals: 3 },
      kind: 'units',
      unitsScaled: 2_000,
    })
    expect(firm[7]?.before).toEqual({ status: 'draft' })
    // How she confirmed is hers: the request's read gives the firm none of it, nor does its line.
    expect(firm[4]?.after).toEqual({ status: 'requested' })
    // The notice's units and amount on an execution; no estimate nor ratio at centralisation.
    expect(firm.slice(0, 4).map((l) => l.after)).toEqual([
      { status: 'not_executed' },
      { status: 'partly_executed', servedScaled: 1_000, paidAmount: 15_851, navDate: '2027-01-29' },
      { status: 'executed', servedScaled: 2_000, paidAmount: 31_702, navDate: '2027-01-29' },
      { status: 'centralised' },
    ])
    for (const l of firm)
      expect(
        Object.keys(l.after ?? {}).every((k) =>
          ['status', 'servedScaled', 'paidAmount', 'navDate'].includes(k),
        ),
      ).toBe(true)
    // The middle office reads the register, not these lines of the firm (BO-31 unchanged).
    expect(await read(await kit.rights(PEOPLE.middle, 'backoffice'))).toEqual([])
  })
})

import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { confirmBlock } from '../files/blocks'
import type { ScreeningProvider } from '../files/screening'
import { decideHit } from '../files/service'
import { updateParameter } from '../parameters/service'
import { toMicro } from '../payments/centralisation'
import { getScreeningRuns } from '../reads/screening'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import {
  type CheckLine,
  CONCENTRATION_PARAMETER,
  getChecks,
  SUITABILITY_RECENT_DEFAULT,
  SUITABILITY_RECENT_PARAMETER,
  seeCheck,
} from './checks'
import { basisOf } from './concentration'
import { heldOf } from './held'
import {
  acceptDeclarations,
  act,
  createDraft,
  createInstitutional,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from './service'

/**
 * BO-21 « Contrôle »: the fourteen lines of a retail order, computed from the order and the
 * holder's file; « vu » on a line to look at; « Valider la souscription » held by them.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const EPIC_A1 = shareClassId('vyc-onevest-yield-credit', 'A1')
const VCE3 = seedId('fund', 'onevest-capital-europe-3')
/** A possible match at the signature's screening, for compliance to clear. Invented. */
const NAMESAKE: ScreeningProvider = {
  name: 'opensanctions',
  match: async () => [
    { providerEntityId: 'TEST-NAMESAKE', name: 'Camille Vasseur', scoreBp: 7800, topics: [] },
  ],
}

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const linesOf = async (id: string, who = kit.middle) =>
  value(await getChecks(kit.db, (await who()).rights, id)).lines
const byN = (lines: CheckLine[], n: number) => lines.find((l) => l.n === n) as CheckLine
const shape = (lines: CheckLine[]) => lines.map((l) => [l.n, l.result, l.code])

/** The holder's current block of a kind, as a test changes it under the order. */
async function blockOf(kind: (typeof t.fileBlock.$inferSelect)['kind']) {
  const [row] = await kit.db
    .select({ block: t.fileBlock })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, CLIENT_HOLDER),
        eq(t.investorFile.isCurrent, 'yes'),
        eq(t.fileBlock.kind, kind),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return row?.block as typeof t.fileBlock.$inferSelect
}

describe('the account of line 9 and its piece', () => {
  it('are shown to whoever reads the file only, the piece the latest not refused', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 3_000_000 })
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    const piece = async (status: (typeof t.requirementStatus.enumValues)[number], ago: number) => {
      const documentId = await kit.personalDocument(CLIENT_HOLDER, 'other')
      const [row] = await kit.db
        .insert(t.requirement)
        .values({
          investorFileId: file?.id as string,
          kind: 'bank_statement_header',
          status,
          documentId,
          rejectionReason: status === 'rejected' ? 'Le titulaire du compte diffère' : null,
          createdAt: new Date(Date.now() - ago),
        })
        .returning()
      return { id: row?.id as string, documentId }
    }
    // Seen with no piece; a piece arrives: what was seen no longer says the same.
    value(await seeCheck(kit.db, await kit.middle(), signed.id, 9, null))
    const old = await piece('accepted', 3_600_000)
    const refused = await piece('rejected', 60_000)
    try {
      const line9 = byN(await linesOf(signed.id), 9)
      // The latest piece compliance did not refuse, with the account in full (fictitious).
      expect(line9.params).toMatchObject({
        documentId: old.documentId,
        iban: 'FR0000000000000000000000000',
      })
      expect(line9.seen).toBeNull()
      // Never read, the piece gives no holder nor IBAN read on it.
      expect(['ribHolder' in line9.params, 'ribIban' in line9.params]).toEqual([false, false])
      const newer = await piece('received', 0)
      // Read (#218), the piece sets what the reading read beside the file's account (D3).
      await kit.db
        .update(t.document)
        .set({ ribRead: { accountHolder: 'Camille Vasseur', iban: 'FR2900000000000000000001234' } })
        .where(eq(t.document.id, newer.documentId))
      const read9 = byN(await linesOf(signed.id), 9)
      expect(read9.params).toMatchObject({
        documentId: newer.documentId,
        ribHolder: 'Camille Vasseur',
        ribIban: 'FR2900000000000000000001234',
      })
      for (const who of [PEOPLE.sales, PEOPLE.admin]) {
        const rights = (await kit.as(who, 'backoffice')).rights
        const shown = byN(value(await getChecks(kit.db, rights, signed.id)).lines, 9).params
        expect([
          'iban' in shown,
          'documentId' in shown,
          'ribHolder' in shown,
          'ribIban' in shown,
          shown.ibanEnd,
        ]).toEqual([false, false, false, false, '0000'])
      }
      await kit.db.delete(t.requirement).where(eq(t.requirement.id, newer.id))
    } finally {
      await kit.db.delete(t.requirement).where(inArray(t.requirement.id, [old.id, refused.id]))
    }
  })
})

describe('the lines of a signed advised order', () => {
  it('are fourteen, computed from the order, the fund and the file, with their values raw', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 3_000_000,
      entryFeeBp: 200,
    })
    const lines = await linesOf(signed.id)
    expect(shape(lines)).toEqual([
      [1, 'ok', 'met'],
      [2, 'ok', 'met'],
      [3, 'ok', 'open'],
      [4, 'ok', 'read'],
      [5, 'ok', 'accepted'],
      [6, 'ok', 'electronic'],
      [7, 'ok', 'attested'],
      [8, 'ok', 'within'],
      [9, 'look', 'transfer'],
      [10, 'ok', 'under'],
      [11, 'ok', 'under'],
      [12, 'ok', 'confirmed'],
      [13, 'ok', 'unchanged'],
      [14, 'info', 'not_eltif'],
    ])
    expect(byN(lines, 1).params).toMatchObject({ amount: '3000000', minimum: '2000000' })
    expect(byN(lines, 9).params).toMatchObject({
      holderName: 'Camille Vasseur',
      accountHolder: 'Camille Vasseur',
      paymentMethod: 'transfer',
    })
    // 30,000 € against 300 k€ to 1 M€ of financial investments: 3 % of its top (the alert), and
    // 10 % of its bottom, not above the 10 % of the parameters. The values come raw, in cents.
    expect([10, 11].map((n) => [byN(lines, n).params.amount, byN(lines, n).params.base])).toEqual([
      ['3000000', '100000000'],
      ['3000000', '30000000'],
    ])
    expect(byN(lines, 4).params.orderAt).toBe(signed.createdAt.toISOString())
    // D3 writes the documents given (VCE 3 A's key information document and its regulation,
    // #586), the regulation's edition and the class of line 8; line 9 compares the account in
    // full (fictitious) with its piece.
    expect(byN(lines, 4).params).toMatchObject({
      given: 'kid,regulation',
      regulationEdition: '2026-10',
    })
    expect(byN(lines, 8).params.class).toBe('A')
    expect(byN(lines, 9).params.iban).toBe('FR0000000000000000000000000')
    // Line 12 counts the five blocks the adviser entered; Camille declared her PEP status and
    // her beneficial owner herself (D1 v171: « Déclaré par vous »).
    expect(byN(lines, 12).params.count).toBe('5')
    // Line 3: VCE 3's next dealing, a Thursday at noon, Paris time, from its regulation (9.1).
    const dealing = byN(lines, 3).params
    const paris = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(dealing.nextDealing as string))
    expect(paris).toBe('Thursday 12:00')
    expect((dealing.nextDealing as string) >= new Date(Date.now() - 60_000).toISOString()).toBe(
      true,
    )
    expect(dealing.dealingDate).toBe(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(
        new Date(dealing.nextDealing as string),
      ),
    )
    expect(byN(lines, 13).params.days).toBe(String(SUITABILITY_RECENT_DEFAULT))
    expect(lines.every((l) => l.seen === null)).toBe(true)
  })

  it('hold « Valider » until each line to look at is seen, and keep who saw it, when, and why', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 3_000_000 })
    expect(refusal(await act(kit.db, await kit.middle(), signed.id, 'check'))).toMatchObject({
      status: 409,
      error: 'gate',
      gate: 'checks',
    })
    const seen = value(
      await seeCheck(kit.db, await kit.middle(), signed.id, 9, '  RIB à son nom, même IBAN.  '),
    )
    expect(seen.seen).toMatchObject({ comment: 'RIB à son nom, même IBAN.', mine: true })
    const [middle] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.middle))
    // Compliance reads the line, seen by someone else; the line is staff-only in the timeline.
    const read = byN(await linesOf(signed.id, kit.compliance), 9)
    expect(read.seen).toMatchObject({ byName: middle?.name, mine: false })
    const [event] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, signed.id),
          eq(t.timelineEvent.action, 'subscription.check_seen'),
        ),
      )
    expect([event?.visibleToClient, event?.after?.line, event?.actorUserId]).toEqual([
      'no',
      9,
      PEOPLE.middle,
    ])
    // Seen again, the latest « vu » stands.
    value(await seeCheck(kit.db, await kit.middle(), signed.id, 9, null))
    expect(byN(await linesOf(signed.id), 9).seen?.comment).toBeNull()
    expect(value(await act(kit.db, await kit.middle(), signed.id, 'check')).status).toBe('approved')
  })

  it('are seen again once the line says something else', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 3_000_000 })
    value(await seeCheck(kit.db, await kit.middle(), signed.id, 9, null))
    const bank = await blockOf('bank_details')
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...bank.data, accountHolder: 'M. Vasseur' } })
      .where(eq(t.fileBlock.id, bank.id))
    try {
      const line = byN(await linesOf(signed.id), 9)
      expect([line.params.accountHolder, line.seen]).toEqual(['M. Vasseur', null])
      expect(refusal(await act(kit.db, await kit.middle(), signed.id, 'check'))).toMatchObject({
        gate: 'checks',
      })
    } finally {
      await kit.db.update(t.fileBlock).set({ data: bank.data }).where(eq(t.fileBlock.id, bank.id))
    }
    // The same line again is seen as it was.
    expect(byN(await linesOf(signed.id), 9).seen).not.toBeNull()
  })

  it('look at an order above the concentration alert and out of proportion with the wealth', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 15_000_000 })
    let lines = await linesOf(signed.id)
    expect([byN(lines, 10), byN(lines, 11)].map((l) => [l.result, l.code])).toEqual([
      ['look', 'accepted'],
      ['look', 'over'],
    ])
    // The holder accepted the alert before signing (INV-52, rule 7): the line says when.
    const [accepted] = await kit.db
      .select({ at: t.timelineEvent.occurredAt, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, signed.id),
          eq(t.timelineEvent.action, 'subscription.concentration_accepted'),
        ),
      )
    expect(byN(lines, 10).params.acceptedAt).toBe(accepted?.at.toISOString())
    // The history line names the amount, never the holder's band: the band's top and the
    // threshold as a hash, which a change of either no longer matches.
    expect(accepted?.after).toEqual({ amount: 15_000_000, basis: basisOf(100_000_000, 10) })
    expect(JSON.stringify(accepted?.after)).not.toContain('300k')
    // Seen, then the holder declares another band: still above, but not what was seen.
    value(await seeCheck(kit.db, await kit.middle(), signed.id, 10, null))
    const wealth = await blockOf('wealth_and_source_of_funds')
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...wealth.data, financialAssetsBand: '100k_to_300k' } })
      .where(eq(t.fileBlock.id, wealth.id))
    try {
      const again = byN(await linesOf(signed.id), 10)
      expect([again.code, again.params.base, again.seen]).toEqual(['accepted', '30000000', null])
    } finally {
      await kit.db
        .update(t.fileBlock)
        .set({ data: wealth.data })
        .where(eq(t.fileBlock.id, wealth.id))
    }
    expect(byN(await linesOf(signed.id), 10).seen).not.toBeNull()
    // The alert follows its parameter (BO-94).
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 20))
    try {
      lines = await linesOf(signed.id)
      expect([byN(lines, 10).result, byN(lines, 10).params.threshold]).toEqual(['ok', '20'])
    } finally {
      value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 10))
    }
    expect(
      refusal(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 101)),
    ).toMatchObject({ fields: { value: 'percent_1_to_100' } })
    // An order signed under the threshold, which a lower threshold later puts above it: no
    // acceptance of its amount, still to look at, since the holder can no longer accept it.
    const under = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 5_000_000 })
    expect(byN(await linesOf(under.id), 10).code).toBe('under')
    value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 4))
    try {
      expect(byN(await linesOf(under.id), 10)).toMatchObject({
        result: 'look',
        code: 'not_accepted',
      })
      expect(byN(await linesOf(under.id), 10).params.acceptedAt).toBeUndefined()
    } finally {
      value(await updateParameter(kit.db, admin, CONCENTRATION_PARAMETER, 10))
    }
  })

  it('look at both lines with no band declared, and give a band with no top no share', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 15_000_000 })
    const wealth = await blockOf('wealth_and_source_of_funds')
    const band = async (financialAssetsBand: string | undefined) => {
      await kit.db
        .update(t.fileBlock)
        .set({ data: { ...wealth.data, financialAssetsBand } })
        .where(eq(t.fileBlock.id, wealth.id))
      const lines = await linesOf(signed.id)
      return [byN(lines, 10), byN(lines, 11)].map((l) => [l.result, l.code, l.params.base])
    }
    try {
      expect(await band(undefined)).toEqual([
        ['look', 'not_declared', undefined],
        ['look', 'not_declared', undefined],
      ])
      expect(await band('over_1m')).toEqual([
        ['ok', 'no_top', undefined],
        ['look', 'over', '100000000'],
      ])
    } finally {
      await kit.db
        .update(t.fileBlock)
        .set({ data: wealth.data })
        .where(eq(t.fileBlock.id, wealth.id))
    }
  })

  it('alert above 10 % of the top of the band, not at it', async () => {
    // 100,000 € is exactly 10 % of 1 M€; one euro more is above it.
    const at = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 10_000_000 })
    const above = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 10_000_100 })
    expect(byN(await linesOf(at.id), 10).result).toBe('ok')
    expect(byN(await linesOf(above.id), 10).result).toBe('look')
    // Line 11 reads the bottom of the same band: 100,000 € is above 10 % of 300,000 €.
    expect(byN(await linesOf(at.id), 11)).toMatchObject({
      result: 'look',
      params: { base: '30000000', threshold: '10' },
    })
  })

  it('look at a change of the suitability block shortly before the order', async () => {
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    const [added] = await kit.db
      .insert(t.fileBlock)
      .values({
        investorFileId: file?.id as string,
        kind: 'suitability',
        version: 2,
        data: { objective: 'growth' },
        source: 'holder',
      })
      .returning()
    try {
      const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 3_000_000 })
      expect(byN(await linesOf(signed.id), 13)).toMatchObject({
        result: 'look',
        code: 'changed',
      })
      // A change 60 days before the order is not « shortly before », unless the house says so.
      await kit.db
        .update(t.fileBlock)
        .set({ createdAt: new Date(signed.createdAt.getTime() - 60 * 86_400_000) })
        .where(eq(t.fileBlock.id, added?.id as string))
      expect(byN(await linesOf(signed.id), 13).result).toBe('ok')
      const admin = await kit.as(PEOPLE.admin, 'backoffice')
      value(await updateParameter(kit.db, admin, SUITABILITY_RECENT_PARAMETER, 90))
      try {
        expect(byN(await linesOf(signed.id), 13).result).toBe('look')
      } finally {
        value(
          await updateParameter(
            kit.db,
            admin,
            SUITABILITY_RECENT_PARAMETER,
            SUITABILITY_RECENT_DEFAULT,
          ),
        )
      }
      expect(
        refusal(await updateParameter(kit.db, admin, SUITABILITY_RECENT_PARAMETER, 3651)),
      ).toMatchObject({ fields: { value: 'days_1_to_3650' } })
    } finally {
      await kit.db.delete(t.fileBlock).where(eq(t.fileBlock.id, added?.id as string))
    }
  })

  it('give an ELTIF its withdrawal period, as an information', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: EPIC_A1, amount: 3_000_000 })
    expect(byN(await linesOf(signed.id), 14)).toMatchObject({
      result: 'info',
      code: 'eltif',
      params: { until: signed.withdrawalEndsAt?.toISOString(), days: '14' },
    })
  })
})

describe('a « vu » and the order under it', () => {
  it('falls with another account, even one that ends the same, and the check is to do again', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 3_000_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(
      await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
    )
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    value(await openKid(kit.db, await kit.client(), draft.id, '2026-02'))
    value(await acceptDeclarations(kit.db, await kit.client(), draft.id, DECLARATION_GROUPS))
    // The screening at the signature finds a possible match: the file's gate waits for it.
    value(await kit.sign(await kit.client(), draft.id, { screening: NAMESAKE }))
    // BO-44 « Nouvelle souscription »: the run names its order, signed when it was screened.
    const screened = value(
      await getScreeningRuns(kit.db, (await kit.compliance()).rights, {
        trigger: 'subscription',
        holder: CLIENT_HOLDER,
      }),
    )
    const ours = screened.items.filter((i) => i.subscription?.id === draft.id)
    expect([ours.length > 0, ours.every((i) => i.subscription?.signed === true)]).toEqual([
      true,
      true,
    ])
    value(await seeCheck(kit.db, await kit.middle(), draft.id, 9, null))
    const checked = value(await act(kit.db, await kit.middle(), draft.id, 'check'))
    expect([checked.status, checked.middleOfficeCheckedAt !== null]).toEqual(['under_review', true])
    // Meanwhile the account changes: another IBAN, with the same last four characters.
    const bank = await blockOf('bank_details')
    const iban = String(bank.data.iban).replace(/\s+/g, '')
    const other = `${iban.slice(0, 4)}9${iban.slice(5)}`
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...bank.data, iban: other } })
      .where(eq(t.fileBlock.id, bank.id))
    try {
      const line = byN(await linesOf(draft.id), 9)
      expect([line.params.ibanEnd, line.seen]).toEqual([iban.slice(-4), null])
      const [hit] = await kit.db
        .select({ id: t.screeningHit.id })
        .from(t.screeningHit)
        .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
        .innerJoin(t.investorFile, eq(t.investorFile.id, t.screeningRun.investorFileId))
        .where(
          and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.screeningHit.decision, 'pending')),
        )
      value(
        await decideHit(kit.db, await kit.compliance(), hit?.id as string, 'cleared', 'Homonyme.'),
      )
      // Cleared, the file no longer holds the order, but the check covered another account.
      const [after] = await kit.db
        .select()
        .from(t.subscription)
        .where(eq(t.subscription.id, draft.id))
      expect([after?.status, after?.middleOfficeCheckedAt]).toEqual(['under_review', null])
      const [reopened] = await kit.db
        .select({ visible: t.timelineEvent.visibleToClient, after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, draft.id),
            eq(t.timelineEvent.action, 'subscription.check_reopened'),
          ),
        )
      expect(reopened?.visible).toBe('no')
      expect(reopened?.after).toEqual({ lines: [9], checkedBy: PEOPLE.middle })
      expect(value(await kit.check(await kit.middle(), draft.id)).status).toBe('approved')
    } finally {
      await kit.db.update(t.fileBlock).set({ data: bank.data }).where(eq(t.fileBlock.id, bank.id))
    }
  })
})

describe('a blocking line', () => {
  it('holds a takeover forward too, after a step back that kept the check', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 3_000_000 })
    expect(value(await kit.check(await kit.middle(), signed.id)).status).toBe('approved')
    const back = value(
      await act(kit.db, await kit.middle(), signed.id, 'take_over', {
        to: 'under_review',
        reason: 'Revoir le dossier',
      }),
    )
    expect(back.middleOfficeCheckedAt).not.toBeNull()
    await kit.db.update(t.fund).set({ openForSubscription: false }).where(eq(t.fund.id, VCE3))
    try {
      expect(
        refusal(
          await act(kit.db, await kit.middle(), signed.id, 'take_over', {
            to: 'approved',
            reason: 'Forcer',
          }),
        ),
      ).toMatchObject({ error: 'gate', gate: 'checks' })
    } finally {
      await kit.db.update(t.fund).set({ openForSubscription: true }).where(eq(t.fund.id, VCE3))
    }
    const forward = value(
      await act(kit.db, await kit.middle(), signed.id, 'take_over', {
        to: 'approved',
        reason: 'Fonds de nouveau ouvert',
      }),
    )
    expect(forward.status).toBe('approved')
  })

  it('is never ticked, and holds « Valider » even with every line to look at seen', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 3_000_000,
      entryFeeBp: 200,
    })
    value(await seeCheck(kit.db, await kit.middle(), signed.id, 9, null))
    const [cls] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
    const [fund] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    const cases: [number, string, () => Promise<unknown>, Record<string, string>?][] = [
      [
        1,
        'below',
        () =>
          kit.db
            .update(t.shareClass)
            // Checked on each order, not on the first one the holder already made (#616).
            .set({ minimumAmount: 5_000_000, minimumBasis: null })
            .where(eq(t.shareClass.id, VCE3_A)),
      ],
      [
        2,
        'holder_kind',
        () =>
          kit.db
            .update(t.shareClass)
            .set({ subscriberKinds: ['legal_person'] })
            .where(eq(t.shareClass.id, VCE3_A)),
      ],
      [
        2,
        'professional_only',
        () =>
          kit.db
            .update(t.shareClass)
            .set({ professionalOnly: true })
            .where(eq(t.shareClass.id, VCE3_A)),
      ],
      [
        2,
        'holder_kind',
        // #615: a class open to persons only, the order's holder a company of the same firm.
        async () => {
          await kit.db
            .update(t.shareClass)
            .set({ subscriberKinds: ['natural_person'] })
            .where(eq(t.shareClass.id, VCE3_A))
          const [company] = await kit.db
            .select({ id: t.holder.id })
            .from(t.holder)
            .where(eq(t.holder.type, 'legal_entity'))
            .limit(1)
          await kit.db
            .update(t.subscription)
            .set({ holderId: company?.id as string })
            .where(eq(t.subscription.id, signed.id))
        },
      ],
      [
        2,
        'not_eligible',
        // A class open to entities only is an LP team's (BO-23), not an adviser's order's, though
        // the holder is a company of its kind.
        async () => {
          await kit.db
            .update(t.shareClass)
            .set({ subscriberKinds: ['legal_person'] })
            .where(eq(t.shareClass.id, VCE3_A))
          await kit.db
            .update(t.subscription)
            .set({ holderId: seedId('holder', 'lp3-entity') })
            .where(eq(t.subscription.id, signed.id))
        },
      ],
      [
        2,
        'not_on_the_platform',
        () =>
          kit.db
            .update(t.shareClass)
            .set({ holdingRoutes: ['securities_account', 'pea_pme'] })
            .where(eq(t.shareClass.id, VCE3_A)),
        // The routes, for the line's words (#656, D3 v165 `BO-21-minimum-etats`, row 4).
        { routes: 'securities_account,pea_pme' },
      ],
      [
        3,
        'closed',
        () => kit.db.update(t.fund).set({ openForSubscription: false }).where(eq(t.fund.id, VCE3)),
      ],
      [
        3,
        'closed',
        () =>
          kit.db
            .update(t.fund)
            .set({ dealingCalendar: { ...fund?.dealingCalendar, subscriptionEnd: '2026-01-31' } })
            .where(eq(t.fund.id, VCE3)),
      ],
      [
        8,
        'above_cap',
        () =>
          kit.db
            .update(t.shareClass)
            .set({ entryFeeCapBp: 100 })
            .where(eq(t.shareClass.id, VCE3_A)),
      ],
      [
        7,
        'not_attested',
        () =>
          kit.db
            .update(t.suitability)
            .set({ reportDocumentId: null })
            .where(eq(t.suitability.subscriptionId, signed.id)),
      ],
    ]
    const [attestation] = await kit.db
      .select()
      .from(t.suitability)
      .where(eq(t.suitability.subscriptionId, signed.id))
    // The minimum itself is met.
    await kit.db
      .update(t.shareClass)
      .set({ minimumAmount: 3_000_000 })
      .where(eq(t.shareClass.id, VCE3_A))
    expect(byN(await linesOf(signed.id), 1).result).toBe('ok')
    // The cap itself is within it.
    await kit.db.update(t.shareClass).set({ entryFeeCapBp: 200 }).where(eq(t.shareClass.id, VCE3_A))
    expect(byN(await linesOf(signed.id), 8)).toMatchObject({ result: 'ok', code: 'within' })
    for (const [n, code, change, params] of cases) {
      await change()
      try {
        expect(byN(await linesOf(signed.id), n)).toMatchObject({
          result: 'block',
          code,
          ...(params ? { params } : {}),
        })
        expect(refusal(await act(kit.db, await kit.middle(), signed.id, 'check'))).toMatchObject({
          gate: 'checks',
        })
        expect(
          refusal(await seeCheck(kit.db, await kit.middle(), signed.id, n, null)),
        ).toMatchObject({ fields: { line: 'not_to_look_at' } })
      } finally {
        await kit.db
          .update(t.shareClass)
          .set(cls as typeof t.shareClass.$inferInsert)
          .where(eq(t.shareClass.id, VCE3_A))
        await kit.db
          .update(t.fund)
          .set(fund as typeof t.fund.$inferInsert)
          .where(eq(t.fund.id, VCE3))
        await kit.db
          .update(t.suitability)
          .set({ reportDocumentId: attestation?.reportDocumentId })
          .where(eq(t.suitability.subscriptionId, signed.id))
        await kit.db
          .update(t.subscription)
          .set({ holderId: signed.holderId })
          .where(eq(t.subscription.id, signed.id))
      }
    }
    expect(value(await act(kit.db, await kit.middle(), signed.id, 'check')).status).toBe('approved')
  })

  it('holds line 1 to the minimum on its basis, and to the fund’s floor on a first subscription (#616)', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 3_000_000,
      entryFeeBp: 200,
    })
    const [cls] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
    const [fund] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    const [holder] = await kit.db
      .select({ mifid: t.holder.mifidCategory })
      .from(t.holder)
      .where(eq(t.holder.id, signed.holderId as string))
    expect(holder?.mifid === 'professional').toBe(false)
    const held = await kit.db
      .select({ id: t.position.id, units: t.position.unitsScaled })
      .from(t.position)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
      .where(and(eq(t.position.holderId, signed.holderId as string), eq(t.shareClass.fundId, VCE3)))
    expect(held.length > 0).toBe(true)
    try {
      // The holder holds the class: its minimum for a first subscription is behind them.
      await kit.db
        .update(t.shareClass)
        .set({ minimumAmount: 5_000_000, minimumBasis: 'initial' })
        .where(eq(t.shareClass.id, VCE3_A))
      expect(byN(await linesOf(signed.id), 1)).toMatchObject({
        result: 'ok',
        code: 'met',
        params: { minimum: '5000000', basis: 'initial' },
      })
      // Its units all redeemed, and the fund an FPS: a first subscription again, under the floor
      // a client who is not professional is held to.
      await kit.db
        .update(t.fund)
        .set({ investorAccess: 'professional_fps' })
        .where(eq(t.fund.id, VCE3))
      await kit.db
        .update(t.position)
        .set({ unitsScaled: 0 })
        .where(
          inArray(
            t.position.id,
            held.map((h) => h.id),
          ),
        )
      expect(byN(await linesOf(signed.id), 1)).toMatchObject({
        result: 'block',
        code: 'below_access_floor',
        params: { minimum: '10000000' },
      })
    } finally {
      await kit.db
        .update(t.shareClass)
        .set(cls as typeof t.shareClass.$inferInsert)
        .where(eq(t.shareClass.id, VCE3_A))
      await kit.db
        .update(t.fund)
        .set(fund as typeof t.fund.$inferInsert)
        .where(eq(t.fund.id, VCE3))
      for (const h of held)
        await kit.db.update(t.position).set({ unitsScaled: h.units }).where(eq(t.position.id, h.id))
    }
  })

  it('blocks line 1 above the maximum and line 8 on a distributor’s fee where the rules forbid it, but for an AIF (#654)', async () => {
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 3_000_000,
      entryFeeBp: 200,
    })
    const [cls] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
    const entity = seedId('holder', 'lp3-entity')
    const [org] = await kit.db
      .select({
        id: t.organisation.id,
        status: t.organisation.regulatedStatus,
        declared: t.organisation.declaredRegulatedStatus,
      })
      .from(t.organisation)
      .innerJoin(t.holder, eq(t.holder.organisationId, t.organisation.id))
      .where(eq(t.holder.id, entity))
    if (!org) throw new Error('no organisation for the entity')
    try {
      // VFO 3 A's ceiling, on each order here.
      await kit.db
        .update(t.shareClass)
        .set({ maximumAmount: 2_999_999, minimumBasis: 'initial' })
        .where(eq(t.shareClass.id, VCE3_A))
      expect(byN(await linesOf(signed.id), 1)).toMatchObject({
        result: 'block',
        code: 'above_maximum',
        params: { maximum: '2999999', amount: '3000000' },
      })
      expect(byN(await linesOf(signed.id), 1)?.params).not.toHaveProperty('nextClass')
      // The class whose minimum starts one euro above this maximum, on the same basis, is named
      // (D3 v186: « À partir de 250 000 € au total, c'est la part C »).
      const VCE3_E = shareClassId('onevest-capital-europe-3', 'E')
      const [e] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_E))
      try {
        await kit.db
          .update(t.shareClass)
          .set({ minimumAmount: 3_000_099, minimumBasis: 'initial', status: 'published' })
          .where(eq(t.shareClass.id, VCE3_E))
        expect(byN(await linesOf(signed.id), 1)).toMatchObject({
          code: 'above_maximum',
          params: { nextClass: 'E', nextFrom: '3000099' },
        })
      } finally {
        await kit.db
          .update(t.shareClass)
          .set({
            minimumAmount: e?.minimumAmount ?? null,
            minimumBasis: e?.minimumBasis ?? null,
            status: e?.status ?? 'published',
          })
          .where(eq(t.shareClass.id, VCE3_E))
      }
      // On the total subscribed in the fund, the order once issued is not counted twice: its own
      // operation in the ledger is left out, its amount added.
      const own = await kit.db
        .insert(t.operation)
        .values({
          holderId: signed.holderId as string,
          shareClassId: VCE3_A,
          subscriptionId: signed.id,
          type: 'subscription',
          unitsScaled: 0,
          amount: 3_000_000,
          valueDate: '2026-11-30',
        })
        .returning({ id: t.operation.id })
      try {
        const before = await kit.db
          .select({ amount: t.operation.amount, sub: t.operation.subscriptionId })
          .from(t.operation)
          .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
          .where(
            and(
              eq(t.operation.holderId, signed.holderId as string),
              eq(t.shareClass.fundId, VCE3),
              eq(t.operation.type, 'subscription'),
            ),
          )
        const others = before.filter((o) => o.sub !== signed.id).reduce((n, o) => n + o.amount, 0)
        // The holder's other orders signed in the fund, from the tests before, count too.
        const { pendingInFund = 0 } = await heldOf(kit.db, signed.holderId, VCE3, VCE3_A, signed.id)
        await kit.db
          .update(t.shareClass)
          .set({
            minimumBasis: 'cumulated',
            maximumAmount: others + pendingInFund + 3_000_000,
          })
          .where(eq(t.shareClass.id, VCE3_A))
        // What the holder already subscribed in the fund, said with the ceiling (D3 v186, #790).
        expect(byN(await linesOf(signed.id), 1)).toMatchObject({
          result: 'ok',
          code: 'met',
          params: { held: String(others + pendingInFund) },
        })
      } finally {
        await kit.db.delete(t.operation).where(eq(t.operation.id, own[0]?.id as string))
        await kit.db
          .update(t.shareClass)
          .set({ minimumBasis: 'initial' })
          .where(eq(t.shareClass.id, VCE3_A))
      }
      // VFC 3 E's « sans distributeur ou via un réseau de distributeurs ne facturant pas de frais
      // de commercialisation »: the adviser's 2 % blocks, within the cap or not.
      await kit.db
        .update(t.shareClass)
        .set({ maximumAmount: null, noDistributionFee: true })
        .where(eq(t.shareClass.id, VCE3_A))
      expect(byN(await linesOf(signed.id), 1).code).toBe('met')
      expect(byN(await linesOf(signed.id), 8)).toMatchObject({
        result: 'block',
        code: 'no_distribution_fee',
        params: { entryFeeBp: '200', noDistributionFee: 'true' },
      })
      // « Sans distributeur »: a direct order's house fee is not a distributor's.
      await kit.db
        .update(t.shareClass)
        .set({ entryFeeDirectBp: 200 })
        .where(eq(t.shareClass.id, VCE3_A))
      await kit.db
        .update(t.subscription)
        .set({ channel: 'direct' })
        .where(eq(t.subscription.id, signed.id))
      expect(byN(await linesOf(signed.id), 8)).toMatchObject({ result: 'ok', code: 'within' })
      await kit.db
        .update(t.subscription)
        .set({ channel: 'advised' })
        .where(eq(t.subscription.id, signed.id))
      // An AIF holds the order: neither the minimum nor the condition is its. On each order, so
      // that the client's units of the class do not let her through.
      await kit.db
        .update(t.shareClass)
        .set({ conditionsWaivedFor: ['aif'], minimumAmount: 50_000_000, minimumBasis: null })
        .where(eq(t.shareClass.id, VCE3_A))
      // Declared, not yet confirmed in BO-42's block 5: the waiver does not play, and the line
      // says so with the holder's name (D3 v186 `BO-21-plafond-etats`, state 4).
      await kit.db
        .update(t.organisation)
        .set({ declaredRegulatedStatus: 'aif' })
        .where(eq(t.organisation.id, org.id))
      await kit.db
        .update(t.subscription)
        .set({ holderId: entity })
        .where(eq(t.subscription.id, signed.id))
      const declared = byN(await linesOf(signed.id), 1)
      expect(declared).toMatchObject({
        result: 'block',
        code: 'below',
        params: { aifDeclared: 'true' },
      })
      expect(declared.params?.holderName).toBeTruthy()
      await kit.db
        .update(t.subscription)
        .set({ holderId: signed.holderId })
        .where(eq(t.subscription.id, signed.id))
      await kit.db
        .update(t.organisation)
        .set({ regulatedStatus: 'aif' })
        .where(eq(t.organisation.id, org.id))
      expect(byN(await linesOf(signed.id), 1)).toMatchObject({ result: 'block', code: 'below' })
      await kit.db
        .update(t.subscription)
        .set({ holderId: entity })
        .where(eq(t.subscription.id, signed.id))
      const lines = await linesOf(signed.id)
      expect(byN(lines, 1)).toMatchObject({
        result: 'ok',
        code: 'waived',
        params: { minimum: '50000000' },
      })
      // Confirmed: the holder named; the day only once BO-42 recorded the confirmation.
      expect(byN(lines, 1).params?.holderName).toBeTruthy()
      expect('aifDeclared' in (byN(lines, 1).params ?? {})).toBe(false)
      expect(byN(lines, 8)).toMatchObject({ result: 'ok', code: 'within' })
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ holderId: signed.holderId, channel: 'advised' })
        .where(eq(t.subscription.id, signed.id))
      await kit.db
        .update(t.shareClass)
        .set(cls as typeof t.shareClass.$inferInsert)
        .where(eq(t.shareClass.id, VCE3_A))
      await kit.db
        .update(t.organisation)
        .set({ regulatedStatus: org.status, declaredRegulatedStatus: org.declared })
        .where(eq(t.organisation.id, org.id))
    }
  })

  it('reads a minimum in units at the class’s last NAV, and blocks line 1 without one (#617)', async () => {
    const AMBITION_A = shareClassId('onevest-momentum-europe-2026', 'A')
    const signed = await kit.advisedToSigned({ shareClassId: AMBITION_A, amount: 3_000_000 })
    const [cls] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, AMBITION_A))
    const navs = await kit.db
      .select()
      .from(t.nav)
      .where(eq(t.nav.shareClassId, AMBITION_A))
      .orderBy(desc(t.nav.date))
    const last = navs[0]
    if (!last) throw new Error('the class has no NAV')
    // The units 30 000 € buy, and one more: the least amount that buys them, rounded up.
    const units = Math.floor(3_000_000 / (Number(last.value) * 100)) + 1
    const least = Number((BigInt(units) * toMicro(last.value) + 9_999n) / 10_000n)
    try {
      await kit.db
        .update(t.shareClass)
        .set({ minimumAmount: null, minimumUnits: units, minimumBasis: null })
        .where(eq(t.shareClass.id, AMBITION_A))
      const below = byN(await linesOf(signed.id), 1)
      expect(below).toMatchObject({
        result: 'block',
        code: 'below',
        // The NAV it was read at, and its date (#656, D3 v165 `BO-21-minimum-etats`).
        params: {
          minimum: String(least),
          units: String(units),
          nav: last.value,
          navDate: last.date,
        },
      })
      // Without a basis (each order), no units subscribed are said: only on the total subscribed.
      expect('heldUnits' in (below.params ?? {})).toBe(false)
      await kit.db
        .update(t.shareClass)
        .set({ minimumUnits: units - 1 })
        .where(eq(t.shareClass.id, AMBITION_A))
      expect(byN(await linesOf(signed.id), 1)).toMatchObject({ result: 'ok', code: 'met' })
      // The last NAV published by today is read: a later one at twice the value doubles the
      // minimum; one dated after today is not read.
      const twice = (Number(last.value) * 2).toFixed(6)
      await kit.db.insert(t.nav).values([
        { shareClassId: AMBITION_A, date: '2026-11-30', value: twice, source: 'test' },
        { shareClassId: AMBITION_A, date: '2099-01-01', value: '1.000000', source: 'test' },
      ])
      expect(byN(await linesOf(signed.id), 1)).toMatchObject({
        result: 'block',
        code: 'below',
        params: {
          minimum: String((BigInt(units - 1) * toMicro(twice) + 9_999n) / 10_000n),
          nav: twice,
          navDate: '2026-11-30',
        },
      })
      // On the total subscribed in the fund, the units the holder subscribed there, every class
      // together, from the ledger (#656).
      await kit.db
        .update(t.shareClass)
        .set({ minimumBasis: 'cumulated' })
        .where(eq(t.shareClass.id, AMBITION_A))
      // A subscription counts; a redemption does not lower what was subscribed.
      await kit.db.insert(t.operation).values(
        (['subscription', 'redemption'] as const).map((type) => ({
          holderId: signed.holderId as string,
          shareClassId: AMBITION_A,
          type,
          unitsScaled: 1_234_567,
          amount: 100,
          valueDate: '2026-11-01',
          navValue: '0.000001',
        })),
      )
      const ledger = await kit.db
        .select({ units: t.operation.unitsScaled, decimals: t.shareClass.unitDecimals })
        .from(t.operation)
        .innerJoin(t.shareClass, eq(t.shareClass.id, t.operation.shareClassId))
        .where(
          and(
            eq(t.operation.holderId, signed.holderId as string),
            eq(t.shareClass.fundId, cls?.fundId as string),
            eq(t.operation.type, 'subscription'),
          ),
        )
      const subscribed = ledger.reduce((n, r) => n + r.units / 10 ** r.decimals, 0)
      const cumulated = byN(await linesOf(signed.id), 1)
      expect(Number(cumulated.params?.heldUnits)).toBeCloseTo(subscribed, 6)
      expect(subscribed).toBeGreaterThan(0)
      // No NAV: the minimum cannot be read, the line blocks.
      await kit.db.delete(t.nav).where(eq(t.nav.shareClassId, AMBITION_A))
      const unknown = byN(await linesOf(signed.id), 1)
      expect(unknown).toMatchObject({ result: 'block', code: 'minimum_unknown' })
      expect('nav' in (unknown.params ?? {})).toBe(false)
    } finally {
      const [still] = await kit.db
        .select({ id: t.nav.id })
        .from(t.nav)
        .where(eq(t.nav.shareClassId, AMBITION_A))
        .limit(1)
      await kit.db
        .delete(t.nav)
        .where(and(eq(t.nav.shareClassId, AMBITION_A), eq(t.nav.source, 'test')))
      if (!still) await kit.db.insert(t.nav).values(navs)
      await kit.db
        .delete(t.operation)
        .where(
          and(
            eq(t.operation.shareClassId, AMBITION_A),
            eq(t.operation.unitsScaled, 1_234_567),
            eq(t.operation.amount, 100),
          ),
        )
      await kit.db
        .update(t.shareClass)
        .set(cls as typeof t.shareClass.$inferInsert)
        .where(eq(t.shareClass.id, AMBITION_A))
    }
  })

  it('is the data entered for the holder until they confirm it, on a paper form too', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 3_000_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(
      await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
    )
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    // Client 1's blocks were entered by the adviser: none confirmed while no one signs online.
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    const ofFile = eq(t.fileBlock.investorFileId, file?.id as string)
    const before = await kit.db.select().from(t.fileBlock).where(ofFile)
    try {
      await kit.db
        .update(t.fileBlock)
        .set({ confirmedByHolderAt: null })
        .where(and(eq(t.fileBlock.source, 'adviser_on_behalf'), ofFile))
      // The PEP status and the beneficial owner entered by the back office from the paper form
      // (D1 v171, `ConfirmerPapier`: « Saisi par 1vest d'après votre bulletin »).
      // BO-21-saisir-envoye: a letter and a phone call wait on her too.
      for (const [kind, source] of [
        ['pep_status', 'backoffice_from_post'],
        ['beneficial_owners', 'backoffice_from_phone'],
      ] as const) {
        await kit.db
          .update(t.fileBlock)
          .set({ source, confirmedByHolderAt: null })
          .where(and(eq(t.fileBlock.kind, kind), ofFile))
      }
      value(
        await act(kit.db, await kit.middle(), draft.id, 'record_offline_signature', {
          documentId: await kit.personalDocument(CLIENT_HOLDER, 'subscription_form'),
          reason: 'Bulletin reçu par courrier',
        }),
      )
      const lines = await linesOf(draft.id, kit.compliance)
      expect([4, 5, 6].map((n) => [byN(lines, n).result, byN(lines, n).code])).toEqual([
        ['ok', 'paper'],
        ['ok', 'paper'],
        ['ok', 'paper'],
      ])
      expect(byN(lines, 12)).toMatchObject({
        result: 'block',
        code: 'unconfirmed',
        params: { count: '7', unconfirmed: '7' },
      })
      expect(byN(lines, 12).params.kinds?.split(',').sort()).toEqual([
        'bank_details',
        'beneficial_owners',
        'contact',
        'identity',
        'pep_status',
        'tax_residence',
        'wealth_and_source_of_funds',
      ])
      // BO-31: the middle office reads the line without the PEP block, neither counted nor named.
      const middle = byN(await linesOf(draft.id), 12)
      expect(middle).toMatchObject({ result: 'block', params: { count: '6', unconfirmed: '6' } })
      expect(middle.params.kinds?.split(',').includes('pep_status')).toBe(false)
      expect(refusal(await kit.check(await kit.middle(), draft.id))).toMatchObject({
        gate: 'checks',
      })
      // Bank details with no account are nothing the holder confirms on the card.
      const bank = before.find(
        (b) => b.kind === 'bank_details' && b.source === 'adviser_on_behalf' && !b.supersededAt,
      ) as typeof t.fileBlock.$inferSelect
      await kit.db
        .update(t.fileBlock)
        .set({ data: { accountHolder: 'Titulaire du compte' } })
        .where(eq(t.fileBlock.id, bank.id))
      expect(byN(await linesOf(draft.id, kit.compliance), 12).params).toMatchObject({
        count: '6',
        unconfirmed: '6',
      })
      await kit.db.update(t.fileBlock).set({ data: bank.data }).where(eq(t.fileBlock.id, bank.id))
      // The holder confirms outside the journey (#197, `ConfirmerPapier`), block by block, while
      // the order waits for its check: line 12 is met, and « Valider » follows the other lines.
      const open = await kit.db
        .select({ id: t.fileBlock.id })
        .from(t.fileBlock)
        .where(
          and(ofFile, isNull(t.fileBlock.confirmedByHolderAt), isNull(t.fileBlock.supersededAt)),
        )
      const pep = await blockOf('pep_status')
      for (const block of open.filter((b) => b.id !== pep.id)) {
        value(await confirmBlock(kit.db, await kit.client(), block.id))
      }
      // The PEP details still unconfirmed hold « Valider », for the middle office too.
      expect(byN(await linesOf(draft.id), 12)).toMatchObject({
        result: 'block',
        params: { count: '6', unconfirmed: '0' },
      })
      expect(refusal(await kit.check(await kit.middle(), draft.id))).toMatchObject({
        gate: 'checks',
      })
      value(await confirmBlock(kit.db, await kit.client(), pep.id))
      expect(byN(await linesOf(draft.id), 12)).toMatchObject({
        result: 'ok',
        params: { count: '6' },
      })
      expect(byN(await linesOf(draft.id, kit.compliance), 12).params.count).toBe('7')
      value(await kit.check(await kit.middle(), draft.id))
    } finally {
      for (const b of before) {
        await kit.db
          .update(t.fileBlock)
          .set({ source: b.source, confirmedByHolderAt: b.confirmedByHolderAt, data: b.data })
          .where(eq(t.fileBlock.id, b.id))
      }
    }
  })
})

describe('the lines of the signature', () => {
  it('block an order not signed yet, where nothing is ticked', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 3_000_000,
        entryFeeBp: 0,
      }),
    )
    // A draft is the adviser's until it reaches the client.
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    const lines = await linesOf(draft.id)
    expect([4, 5, 6].map((n) => [byN(lines, n).result, byN(lines, n).code])).toEqual([
      ['block', 'not_signed'],
      ['block', 'missing'],
      ['block', 'missing'],
    ])
    expect(byN(lines, 5).params).toEqual({
      count: '0',
      missing: 'risks,documents,fees,tax,source_of_funds,advice',
    })
    expect(refusal(await seeCheck(kit.db, await kit.middle(), draft.id, 9, null))).toMatchObject({
      error: 'wrong_status',
    })
  })

  it('block a KID opened after the signature', async () => {
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 3_000_000,
        entryFeeBp: 0,
      }),
    )
    value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
    value(
      await fill(kit.db, await kit.client(), draft.id, { answers: { paymentMethod: 'transfer' } }),
    )
    value(await act(kit.db, await kit.client(), draft.id, 'complete'))
    value(
      await act(kit.db, await kit.adviser(), draft.id, 'attest', {
        reportDocumentId: await kit.personalDocument(),
      }),
    )
    const earlier = await kit.as(PEOPLE.client, 'investor', new Date(Date.now() - 86_400_000))
    value(await openKid(kit.db, await kit.client(), draft.id, '2026-02'))
    value(await acceptDeclarations(kit.db, earlier, draft.id, DECLARATION_GROUPS))
    value(await kit.sign(earlier, draft.id))
    expect(byN(await linesOf(draft.id), 4)).toMatchObject({ result: 'block', code: 'not_read' })
  })

  it('block a document read only after the signature', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 3_000_000 })
    expect(byN(await linesOf(signed.id), 4).result).toBe('ok')
    await kit.db
      .update(t.documentReading)
      .set({ readAt: new Date((signed.signedAt as Date).getTime() + 3_600_000) })
      .where(
        and(
          eq(t.documentReading.subscriptionId, signed.id),
          eq(t.documentReading.category, 'regulation'),
        ),
      )
    const late = byN(await linesOf(signed.id), 4)
    expect(late).toMatchObject({ result: 'block', code: 'not_read' })
    // The regulation was given (with the class's key information document, #586), and has no
    // reading before the signature: « pas lu avant ».
    expect([late.params.given, 'regulationReadAt' in late.params]).toEqual([
      'kid,regulation',
      false,
    ])
  })
})

describe('who reads and ticks the lines', () => {
  it('reads no line of an LP team’s order before its class, and ticks none before its signatures', async () => {
    const sub = value(
      await createInstitutional(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), {
        clientGroupId: seedId('organisation', 'lp2-group'),
        fundId: seedId('fund', 'onevest-scale-up-fund-iv'),
        amount: 1_000_000_000,
      }),
    )
    // Before its entity and class are chosen, there is nothing to check (BO-22's lines are read
    // on a signed order in institutional.db.test.ts).
    expect(refusal(await getChecks(kit.db, (await kit.middle()).rights, sub.id))).toMatchObject({
      fields: { shareClass: 'not_chosen' },
    })
    // Before its signatures, nothing is ticked.
    expect(refusal(await seeCheck(kit.db, await kit.middle(), sub.id, 17, null))).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
  })

  it('is the back office: the portals get no line, and only the middle office ticks', async () => {
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 3_000_000 })
    for (const w of [await kit.client(), await kit.adviser()]) {
      expect(refusal(await getChecks(kit.db, w.rights, signed.id))).toMatchObject({ status: 404 })
      expect(refusal(await seeCheck(kit.db, w, signed.id, 9, null))).toMatchObject({ status: 404 })
    }
    expect(
      refusal(await seeCheck(kit.db, await kit.compliance(), signed.id, 9, null)),
    ).toMatchObject({ status: 404 })
    expect(refusal(await seeCheck(kit.db, await kit.middle(), signed.id, 15, null))).toMatchObject({
      fields: { line: 'unknown' },
    })
    expect(
      refusal(await seeCheck(kit.db, await kit.middle(), signed.id, 9, 'x'.repeat(1001))),
    ).toMatchObject({ fields: { comment: 'too_long' } })
    value(await seeCheck(kit.db, await kit.middle(), signed.id, 9, 'x'.repeat(1000)))
    // Once checked, nothing is left to tick.
    value(await act(kit.db, await kit.middle(), signed.id, 'check'))
    expect(refusal(await seeCheck(kit.db, await kit.middle(), signed.id, 9, null))).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
  })
})

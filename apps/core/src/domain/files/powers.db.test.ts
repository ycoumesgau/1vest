import { and, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { MONTCLAR } from '../demo/montclar'
import { getFile, getHolder, timeline } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { addLink, confirmBeneficialOwner, removeLink, setAsideLink } from './ownership'
import {
  acceptPower,
  cancelPowerDecision,
  getPowers,
  type Powers,
  refusePower,
  ruleMetBy,
} from './powers'
import { approveFile } from './service'
import { signatoryOf } from './signatory'

/**
 * BO-42 « 4. Pouvoirs » (#889 point 3, D3 v174 `BO-42-entite`), on Corbélie Participations SAS's
 * file in review (BO-94's third checkpoint): Hugues Montclar's powers accepted on the Kbis extract,
 * Aurélie Montclar's to decide on her appointment.
 */
let kit: Kit
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}
const FILE = MONTCLAR.file
const { hugues, aurelie } = MONTCLAR.persons
const HUGUES = seedId('relationship', 'montclar-hugues:legal_representative:sas')
const AURELIE = seedId('relationship', 'montclar-aurelie:legal_representative:sas')

beforeAll(async () => {
  kit = await openKit()
  value(
    await restoreCheckpoint(
      kit.db,
      await kit.as(PEOPLE.admin, 'backoffice'),
      'institutional_in_progress',
      { confirm: 'institutional_in_progress', code: env.DEMO_PRESENTER_CODE },
      env,
      kit.storage,
    ),
  )
}, 180_000)
afterAll(async () => kit?.close())

const read = async (userId: string = PEOPLE.compliance) =>
  value(await getPowers(kit.db, await kit.rights(userId, 'backoffice'), FILE, new Date()))
const of = (p: Powers, personId: string) => p.signatories.find((s) => s.personId === personId)
const status = async (id: string) =>
  (
    await kit.db
      .select({ status: t.relationship.status, by: t.relationship.validatedBy })
      .from(t.relationship)
      .where(eq(t.relationship.id, id))
  )[0]

describe('the read', () => {
  it('serves the rule and each officer’s power with its document, as D3 v174 draws them', async () => {
    const p = await read()
    expect(p.decidable).toBe(true)
    expect(p.signatories.map((s) => s.personId).sort()).toEqual([aurelie, hugues].sort())
    expect(of(p, hugues)).toMatchObject({
      role: 'legal_representative',
      decision: 'accepted',
      document: { title: expect.any(String), date: expect.any(String) },
    })
    expect(of(p, hugues)?.decidedBy).not.toBe(null)
    expect(of(p, aurelie)).toMatchObject({ decision: 'to_decide', decidedBy: null, reason: null })
    expect(p.open).toBe(1)
    // « Statuts de la SAS, article 14. Voir le document » (v216).
    expect(p.ruleSource).toMatchObject({ title: 'Statuts de la SAS', reference: 'article 14' })
  })

  it('serves the justification to staff only, never in the holder the LP team reads', async () => {
    const lp = value(
      await getHolder(kit.db, await kit.rights(MONTCLAR.preparer, 'investor'), MONTCLAR.holder),
    ) as Record<string, unknown>
    expect('signatureRuleDocumentId' in lp).toBe(false)
    expect('signatureRuleReference' in lp).toBe(false)
    // The people the rule names ((suite) v31 14): the team reads them on its own page, not here.
    expect('signatureRulePeople' in lp).toBe(false)
    const staff = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), MONTCLAR.holder),
    ) as Record<string, unknown>
    expect(staff.signatureRuleReference).toBe('article 14')
    expect('signatureRulePeople' in staff).toBe(true)
  })

  it('never names another holder’s document as the rule’s justification', async () => {
    const [own] = await kit.db
      .select({ id: t.holder.signatureRuleDocumentId })
      .from(t.holder)
      .where(eq(t.holder.id, MONTCLAR.holder))
    const [other] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(isNotNull(t.document.holderId), ne(t.document.holderId, MONTCLAR.holder)))
      .limit(1)
    await kit.db
      .update(t.holder)
      .set({ signatureRuleDocumentId: other?.id })
      .where(eq(t.holder.id, MONTCLAR.holder))
    try {
      expect((await read()).ruleSource).toBe(null)
      // Nor a document of its own once deleted.
      await kit.db
        .update(t.holder)
        .set({ signatureRuleDocumentId: own?.id ?? null })
        .where(eq(t.holder.id, MONTCLAR.holder))
      await kit.db
        .update(t.document)
        .set({ deletedAt: new Date() })
        .where(eq(t.document.id, own?.id as string))
      expect((await read()).ruleSource).toBe(null)
    } finally {
      await kit.db
        .update(t.document)
        .set({ deletedAt: null })
        .where(eq(t.document.id, own?.id as string))
      await kit.db
        .update(t.holder)
        .set({ signatureRuleDocumentId: own?.id ?? null })
        .where(eq(t.holder.id, MONTCLAR.holder))
    }
  })

  it('reads a power declared validated but never accepted by compliance as to decide', async () => {
    // As BO-34 rule 2 reads it (`signatoryOf`): validated by no one is not accepted.
    await kit.db
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: null })
      .where(eq(t.relationship.id, AURELIE))
    try {
      expect(of(await read(), aurelie)?.decision).toBe('to_decide')
    } finally {
      await kit.db
        .update(t.relationship)
        .set({ status: 'proposed' })
        .where(eq(t.relationship.id, AURELIE))
    }
  })

  it('never names a document of another holder behind a power', async () => {
    const [own] = await kit.db
      .select({ doc: t.relationship.sourceDocumentId })
      .from(t.relationship)
      .where(eq(t.relationship.id, AURELIE))
    const [other] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(isNotNull(t.document.holderId), ne(t.document.holderId, MONTCLAR.holder)))
      .limit(1)
    expect(typeof other?.id).toBe('string')
    await kit.db
      .update(t.relationship)
      .set({ sourceDocumentId: other?.id })
      .where(eq(t.relationship.id, AURELIE))
    try {
      expect(of(await read(), aurelie)?.document).toBe(null)
      // Nor is a power accepted on it: with no document of its own, a piece is asked for.
      const w = await kit.compliance()
      expect(refusal(await acceptPower(kit.db, w, FILE, { linkId: AURELIE }))).toMatchObject({
        status: 409,
        gate: 'no_document',
      })
      expect((await status(AURELIE))?.by).toBe(null)
    } finally {
      await kit.db
        .update(t.relationship)
        .set({ sourceDocumentId: own?.doc ?? null })
        .where(eq(t.relationship.id, AURELIE))
    }
    expect(of(await read(), aurelie)?.document).not.toBe(null)
  })

  it('adds block 4 to the review’s counts', async () => {
    const file = value(
      await getFile(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), FILE),
    )
    const review = (
      file as {
        review: { open: { powers: number }; signature: Record<string, unknown> | null }
      }
    ).review
    expect(review.open.powers).toBe(1)
    // BO-41's sentence before the decision (D3 v216 state 8): the rule and the powers counted.
    expect(review.signature).toEqual({ rule: 'two_of_n', accepted: 1, toDecide: 1, met: false })
  })

  it('serves compliance alone', async () => {
    for (const staff of [PEOPLE.middle, PEOPLE.sales, PEOPLE.admin]) {
      const refused = await getPowers(
        kit.db,
        await kit.rights(staff, 'backoffice'),
        FILE,
        new Date(),
      )
      expect(refused.ok, staff).toBe(false)
      expect([403, 404], staff).toContain((refused as { status: number }).status)
    }
    const preparer = await getPowers(
      kit.db,
      await kit.rights(MONTCLAR.preparer, 'investor'),
      FILE,
      new Date(),
    )
    expect(preparer.ok).toBe(false)
  })
})

describe('the decisions', () => {
  it('refuses a gesture to anyone but compliance, and a link that is no power of this entity', async () => {
    const middle = await kit.as(PEOPLE.middle, 'backoffice')
    expect(refusal(await acceptPower(kit.db, middle, FILE, { linkId: AURELIE }))).toMatchObject({
      status: 403,
    })
    const w = await kit.compliance()
    // An ownership link of the same entity is block 1's, never a power.
    const ownershipLink = seedId('relationship', 'montclar-hugues:owns_capital:sas')
    expect(refusal(await acceptPower(kit.db, w, FILE, { linkId: ownershipLink }))).toMatchObject({
      fields: { linkId: 'not_a_power' },
    })
    expect(
      refusal(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: ' ' })),
    ).toMatchObject({
      fields: { reason: 'required' },
    })
    // « 2 000 caractères au plus » (v216 state 1's panel): one more is refused.
    expect(
      refusal(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: 'x'.repeat(2001) })),
    ).toMatchObject({ fields: { reason: 'too_long' } })
    expect((await status(AURELIE))?.status).not.toBe('rejected')
  })

  it('refuses the approval while a power waits, the other blocks closed', async () => {
    const w = await kit.compliance()
    // Close block 5 (as its own test does) and blocks 1 and 2, so that block 4 speaks.
    await kit.db
      .update(t.organisation)
      .set({ regulatedStatus: null, declaredRegulatedStatus: null })
      .where(eq(t.organisation.id, MONTCLAR.entity))
    await kit.db
      .update(t.holder)
      .set({ mifidClass: 'retail', mifidCategory: 'retail' })
      .where(eq(t.holder.id, MONTCLAR.holder))
    value(await setAsideLink(kit.db, w, FILE, { linkId: MONTCLAR.proposed, reason: 'Non retenu' }))
    value(await confirmBeneficialOwner(kit.db, w, FILE, { personId: aurelie }))
    expect(refusal(await approveFile(kit.db, w, FILE))).toMatchObject({
      status: 400,
      fields: { powers: 'open' },
    })
  })

  it('refuses a power with its reason: the officer may no longer sign', async () => {
    const w = await kit.compliance()
    // A reason of 2 000 characters is taken whole (v216 state 1's panel); then the shorter one.
    const long = 'x'.repeat(2000)
    expect(
      of(value(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: long })), aurelie)
        ?.reason,
    ).toBe(long)
    value(await cancelPowerDecision(kit.db, w, FILE, { linkId: AURELIE }))
    const p = value(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: 'PV non signé' }))
    expect(of(p, aurelie)).toMatchObject({ decision: 'refused', reason: 'PV non signé' })
    expect(of(p, aurelie)?.decidedBy).not.toBe(null)
    // « Deux signataires, conjointement »: one accepted power is not enough (v216 state 8).
    expect(p.ruleMet).toBe(false)
    expect(p.open).toBe(1)
    expect(await status(AURELIE)).toEqual({ status: 'rejected', by: null })
    // Every other point closed (the registers' gaps and the items, here by hand), the rule
    // alone holds the approval: 409 `signature_rule_unmet` (core's point 3).
    await kit.db
      .update(t.registerGap)
      .set({ closedAt: w.now, closedBy: w.rights.userId, outcome: 'explained', reason: 'Test' })
      .where(and(eq(t.registerGap.investorFileId, FILE), isNull(t.registerGap.closedAt)))
    await kit.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'Test' })
      .where(
        and(
          eq(t.requirement.investorFileId, FILE),
          inArray(t.requirement.status, ['requested', 'received', 'in_review', 'rejected']),
        ),
      )
    expect(refusal(await approveFile(kit.db, w, FILE))).toMatchObject({
      status: 409,
      gate: 'signature_rule_unmet',
    })
    expect(
      refusal(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: 'x' })),
    ).toMatchObject({
      fields: { linkId: 'already_refused' },
    })
    // Nor is it accepted at once: the refusal is undone first (#1054 point 4).
    expect(refusal(await acceptPower(kit.db, w, FILE, { linkId: AURELIE }))).toMatchObject({
      fields: { linkId: 'already_refused' },
    })
  })

  it('accepts a power: the link validated by compliance, read by BO-34 as a signing one', async () => {
    const w = await kit.compliance()
    value(await cancelPowerDecision(kit.db, w, FILE, { linkId: AURELIE }))
    const p = value(await acceptPower(kit.db, w, FILE, { linkId: AURELIE }))
    expect(of(p, aurelie)).toMatchObject({ decision: 'accepted', reason: null })
    expect(await status(AURELIE)).toEqual({ status: 'validated', by: w.rights.userId })
    expect(refusal(await acceptPower(kit.db, w, FILE, { linkId: AURELIE }))).toMatchObject({
      fields: { linkId: 'already_accepted' },
    })
    // Refusing Hugues Montclar's leaves Aurélie Montclar the signatory BO-34 reads.
    value(await refusePower(kit.db, w, FILE, { linkId: HUGUES, reason: 'Mandat échu' }))
    // Refused after it was accepted: no one is left named as having accepted it.
    expect(await status(HUGUES)).toEqual({ status: 'rejected', by: null })
    const holder = (
      await kit.db
        .select({ holderId: t.investorFile.holderId })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, FILE))
    )[0]?.holderId as string
    expect((await signatoryOf(kit.db, holder, new Date()))?.personId).toBe(aurelie)
    // A refusal is undone before the power is accepted.
    expect(refusal(await acceptPower(kit.db, w, FILE, { linkId: HUGUES }))).toMatchObject({
      fields: { linkId: 'already_refused' },
    })
    value(await cancelPowerDecision(kit.db, w, FILE, { linkId: HUGUES }))
    value(await acceptPower(kit.db, w, FILE, { linkId: HUGUES }))
  })

  it('goes back on a decision, without a reason, and keeps what was cancelled', async () => {
    const w = await kit.compliance()
    const p = value(await cancelPowerDecision(kit.db, w, FILE, { linkId: AURELIE }))
    expect(of(p, aurelie)).toMatchObject({
      decision: 'to_decide',
      cancelled: { decision: 'accepted' },
    })
    expect(of(p, aurelie)?.cancelled?.by?.id).toBe(w.rights.userId)
    expect(await status(AURELIE)).toEqual({ status: 'proposed', by: null })
    expect(refusal(await cancelPowerDecision(kit.db, w, FILE, { linkId: AURELIE }))).toMatchObject({
      fields: { linkId: 'not_decided' },
    })
    value(await acceptPower(kit.db, w, FILE, { linkId: AURELIE }))
    expect(of(await read(), aurelie)?.cancelled).toBe(null)
  })

  it('accepts a power with no document only with a piece accepted on this file', async () => {
    const w = await kit.compliance()
    await kit.db
      .update(t.relationship)
      .set({ sourceDocumentId: null })
      .where(eq(t.relationship.id, AURELIE))
    value(await cancelPowerDecision(kit.db, w, FILE, { linkId: AURELIE }))
    const p = await read()
    expect(of(p, aurelie)?.document).toBe(null)
    expect(refusal(await acceptPower(kit.db, w, FILE, { linkId: AURELIE }))).toMatchObject({
      status: 409,
      gate: 'no_document',
    })
    // A document of the holder that is no accepted piece of the file is refused.
    const accepted = new Set(p.pieces.map((x) => x.documentId))
    const notAPiece = (
      await kit.db
        .select({ id: t.document.id })
        .from(t.document)
        .where(eq(t.document.holderId, MONTCLAR.holder))
    ).find((d) => !accepted.has(d.id))
    expect(typeof notAPiece?.id).toBe('string')
    expect(
      refusal(await acceptPower(kit.db, w, FILE, { linkId: AURELIE, documentId: notAPiece?.id })),
    ).toMatchObject({ fields: { documentId: 'not_an_accepted_piece' } })
    // An accepted piece of the file is attached in the same gesture.
    const [piece] = await kit.db
      .select({ id: t.requirement.id, documentId: t.requirement.documentId })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, FILE), isNotNull(t.requirement.documentId)))
    await kit.db
      .update(t.requirement)
      .set({ status: 'accepted' })
      .where(eq(t.requirement.id, piece?.id as string))
    const documentId = piece?.documentId as string
    expect((await read()).pieces.some((x) => x.documentId === documentId)).toBe(true)
    const after = value(await acceptPower(kit.db, w, FILE, { linkId: AURELIE, documentId }))
    expect(of(after, aurelie)).toMatchObject({ decision: 'accepted', document: { documentId } })
    // A power that already has its document takes no other one.
    value(await cancelPowerDecision(kit.db, w, FILE, { linkId: AURELIE }))
    expect(
      refusal(await acceptPower(kit.db, w, FILE, { linkId: AURELIE, documentId })),
    ).toMatchObject({ fields: { documentId: 'already_attached' } })
    value(await acceptPower(kit.db, w, FILE, { linkId: AURELIE }))
  })

  it('decides a representative added in block 1 with no piece here, as any power with none', async () => {
    const w = await kit.compliance()
    value(
      await addLink(kit.db, w, FILE, {
        newPerson: { firstNames: 'Léandre', lastName: 'Montclar' },
        to: MONTCLAR.entity,
        type: 'legal_representative',
      }),
    )
    const before = await read()
    const added = before.signatories.find((x) => x.name === 'Léandre Montclar')
    // v216 state 10: « Ajouté au bloc 1 sans pièce, il arrive à décider, comme l'état 4 ».
    expect(added).toMatchObject({ decision: 'to_decide', addedInBlock1: false, document: null })
    // Accepted here with a piece, it is undone here too: no longer block 1's.
    const documentId = before.pieces[0]?.documentId
    expect(typeof documentId).toBe('string')
    const accepted = value(
      await acceptPower(kit.db, w, FILE, { linkId: added?.linkId, documentId }),
    ).signatories.find((x) => x.linkId === added?.linkId)
    expect(accepted).toMatchObject({ decision: 'accepted', addedInBlock1: false })
    value(await cancelPowerDecision(kit.db, w, FILE, { linkId: added?.linkId }))
    const refused = value(
      await refusePower(kit.db, w, FILE, { linkId: added?.linkId, reason: 'Non nommé' }),
    )
    expect(refused.signatories.find((x) => x.linkId === added?.linkId)?.decision).toBe('refused')
    // Decided here, it is undone here.
    const back = value(await cancelPowerDecision(kit.db, w, FILE, { linkId: added?.linkId }))
    expect(back.signatories.find((x) => x.linkId === added?.linkId)?.decision).toBe('to_decide')
    // Back to how the file stood: block 1 removes what it added, once accepted here too.
    value(await acceptPower(kit.db, w, FILE, { linkId: added?.linkId }))
    value(await removeLink(kit.db, w, FILE, { linkId: added?.linkId, reason: 'Erreur' }))
    expect((await read()).signatories.some((x) => x.linkId === added?.linkId)).toBe(false)
    // Removed, it is no power: neither undone nor decided again here.
    for (const gesture of [cancelPowerDecision, acceptPower]) {
      expect(refusal(await gesture(kit.db, w, FILE, { linkId: added?.linkId }))).toMatchObject({
        fields: { linkId: 'not_a_power' },
      })
    }
  })

  it('leaves a representative added in block 1 with its piece to block 1, which removes it', async () => {
    const w = await kit.compliance()
    const kbis = of(await read(), hugues)?.document?.documentId
    expect(typeof kbis).toBe('string')
    value(
      await addLink(kit.db, w, FILE, {
        newPerson: { firstNames: 'Léandre', lastName: 'Montclar' },
        to: MONTCLAR.entity,
        type: 'legal_representative',
        sourceDocumentId: kbis,
      }),
    )
    const added = (await read()).signatories.find(
      (x) => x.name === 'Léandre Montclar' && x.decision !== 'refused',
    )
    expect(added).toMatchObject({ decision: 'accepted', addedInBlock1: true })
    expect(
      refusal(await cancelPowerDecision(kit.db, w, FILE, { linkId: added?.linkId })),
    ).toMatchObject({ fields: { linkId: 'added_in_block_1' } })
    expect(
      refusal(await refusePower(kit.db, w, FILE, { linkId: added?.linkId, reason: 'x' })),
    ).toMatchObject({ fields: { linkId: 'added_in_block_1' } })
    // « Corriger dans le bloc 1 »: block 1's « Retirer » takes it away, and the row follows.
    value(await removeLink(kit.db, w, FILE, { linkId: added?.linkId, reason: 'Erreur' }))
    expect((await read()).signatories.some((x) => x.linkId === added?.linkId)).toBe(false)
    // Block 1 removes no officer's power it did not add: that is block 4's.
    expect(
      refusal(await removeLink(kit.db, w, FILE, { linkId: HUGUES, reason: 'x' })),
    ).toMatchObject({ fields: { linkId: 'not_in_the_graph' } })
  })

  it('reads the rule met as core counts it', () => {
    const s = (...d: ('accepted' | 'refused' | 'to_decide')[]) =>
      d.map((decision, i) => ({ personId: `p${i}`, role: 'legal_representative', decision }))
    expect(ruleMetBy('one_of_n', s('accepted'))).toBe(true)
    expect(ruleMetBy('one_of_n', s('refused', 'to_decide'))).toBe(false)
    expect(ruleMetBy('two_of_n', s('accepted', 'refused'))).toBe(false)
    expect(ruleMetBy('two_of_n', s('accepted', 'accepted'))).toBe(true)
    expect(ruleMetBy('delegation', s('refused'))).toBe(false)
    expect(
      ruleMetBy('delegation', [
        { personId: 'p', role: 'authorised_signatory', decision: 'accepted' },
      ]),
    ).toBe(true)
    // People, never links: one officer with two accepted powers is one signatory.
    expect(
      ruleMetBy('two_of_n', [
        { personId: 'p', role: 'legal_representative', decision: 'accepted' },
        { personId: 'p', role: 'authorised_signatory', decision: 'accepted' },
      ]),
    ).toBe(false)
  })

  it('writes a staff-only line for each gesture, which the middle office never reads', async () => {
    const lines = await kit.db
      .select({ action: t.timelineEvent.action, reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, FILE), eq(t.timelineEvent.action, 'file.power_refused')),
      )
    expect(lines.some((l) => l.reason === 'PV non signé')).toBe(true)
    const subject = { kind: 'investor_file' as const, id: FILE }
    const ofCompliance = value(
      await timeline(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), subject),
    )
    expect(ofCompliance.some((l) => l.action === 'file.power_accepted')).toBe(true)
    const ofMiddle = value(
      await timeline(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), subject),
    )
    expect(ofMiddle.length > 0).toBe(true)
    expect(
      ofMiddle.filter((l) =>
        ['file.power_accepted', 'file.power_refused', 'file.power_decision_cancelled'].includes(
          l.action,
        ),
      ),
    ).toEqual([])
  })

  it('decides nothing outside the review', async () => {
    await kit.db
      .update(t.investorFile)
      .set({ status: 'info_requested' })
      .where(eq(t.investorFile.id, FILE))
    const w = await kit.compliance()
    expect(
      refusal(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: 'x' })),
    ).toMatchObject({
      status: 409,
    })
    const p = await read()
    expect(p.decidable).toBe(false)
    expect(p.open).toBe(0)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, FILE))
  })
})

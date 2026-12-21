import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { MONTCLAR } from '../demo/montclar'
import { getFile, timeline } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { record } from '../write'
import {
  acceptLink,
  confirmBeneficialOwner,
  correctLink,
  getOwnership,
  LINK_CLIENT_CORRECTED,
  REFUSAL_MAX,
  refuseLink,
  removeLink,
  setAsideLink,
  validateLink,
} from './ownership'
import { acceptPower, getPowers } from './powers'

/**
 * INV-63 in BO-42 block 1 (D3 v224, #721 of 13/12): a link the entity's team validated or added
 * is `declared`, never `validated`; compliance accepts it, or refuses it with a reason, back to
 * the team `to_correct`; corrected, it comes back to decide. On Corbélie Participations SAS's file
 * in review (BO-94's third checkpoint), Bastien Montclar's proposed link standing for the team's
 * declaration (the team's gestures are written by INV-63's screen, simulated here).
 */
let kit: Kit
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}
const FILE = MONTCLAR.file
const LINK = MONTCLAR.proposed
const { bastien } = MONTCLAR.persons
const DECLARED_AT = new Date('2026-11-06T10:20:00Z')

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
  // The team validates the proposal in its space: a declaration (INV-63).
  await kit.db
    .update(t.relationship)
    .set({ status: 'declared', declaredBy: MONTCLAR.preparer, declaredAt: DECLARED_AT })
    .where(eq(t.relationship.id, LINK))
}, 180_000)
afterAll(async () => kit?.close())

const read = async () =>
  value(
    await getOwnership(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), FILE, new Date()),
  )
const linkOf = async () => (await read()).links.find((l) => l.id === LINK)
const row = async () => {
  const [r] = await kit.db.select().from(t.relationship).where(eq(t.relationship.id, LINK))
  return r
}
const lines = async (action: string) =>
  kit.db
    .select({ reason: t.timelineEvent.reason, client: t.timelineEvent.visibleToClient })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, FILE), eq(t.timelineEvent.action, action)))

describe('a declared link, read by compliance', () => {
  it('reads « à décider », named and dated, and makes no candidate', async () => {
    const o = await read()
    expect(await linkOf()).toMatchObject({
      status: 'declared',
      declared: {
        by: { id: MONTCLAR.preparer, role: 'preparer' },
        at: DECLARED_AT.toISOString(),
        modifiedAt: null,
      },
      refused: null,
      correctedByClient: null,
    })
    expect(o.declarations).toEqual({ toDecide: 1, withClient: 0, accepted: 0 })
    // Not a proposal any more: the box « Propositions » has nothing to validate.
    expect(o.proposals.open).toBe(0)
    expect(o.beneficialOwners.some((b) => b.personId === bastien)).toBe(false)
    expect(o.pending.map((p) => p.personId)).toEqual([bastien])
    expect(o.open.links).toBe(1)
  })

  it('takes none of a proposal’s or a validated link’s gestures', async () => {
    const w = await kit.compliance()
    expect(refusal(await validateLink(kit.db, w, FILE, { linkId: LINK }))).toMatchObject({
      status: 400,
    })
    expect(
      refusal(await setAsideLink(kit.db, w, FILE, { linkId: LINK, reason: 'Non' })),
    ).toMatchObject({ status: 400 })
    expect(
      refusal(
        await correctLink(kit.db, w, FILE, { linkId: LINK, type: 'owns_capital', percentBp: 1000 }),
      ),
    ).toMatchObject({ status: 400, fields: { linkId: 'declared' } })
    expect(
      refusal(await removeLink(kit.db, w, FILE, { linkId: LINK, reason: 'Non' })),
    ).toMatchObject({ status: 400 })
    expect((await row())?.status).toBe('declared')
  })

  it('is decided by compliance alone', async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    expect(refusal(await acceptLink(kit.db, w, FILE, { linkId: LINK }))).toMatchObject({
      status: 403,
    })
    expect(
      refusal(await refuseLink(kit.db, w, FILE, { linkId: LINK, reason: 'Non' })),
    ).toMatchObject({ status: 403 })
  })
})

describe('« Refuser »', () => {
  it('asks a reason, 2 000 characters at most', async () => {
    const w = await kit.compliance()
    expect(refusal(await refuseLink(kit.db, w, FILE, { linkId: LINK, reason: ' ' }))).toMatchObject(
      { status: 400, fields: { reason: 'required' } },
    )
    expect(
      refusal(
        await refuseLink(kit.db, w, FILE, { linkId: LINK, reason: 'x'.repeat(REFUSAL_MAX + 1) }),
      ),
    ).toMatchObject({ status: 400, fields: { reason: 'too_long' } })
    expect((await row())?.status).toBe('declared')
  })

  it('sends the link back to the team to correct, never deleted, block 1 kept open', async () => {
    const reason = 'Le pacte donne 30 % des droits de vote sur la seule gestion courante.'
    const o = value(
      await refuseLink(kit.db, await kit.compliance(), FILE, { linkId: LINK, reason }),
    )
    expect(o.links.find((l) => l.id === LINK)).toMatchObject({
      status: 'to_correct',
      refused: { by: { id: PEOPLE.compliance }, reason },
    })
    expect(o.declarations).toEqual({ toDecide: 0, withClient: 1, accepted: 0 })
    expect(o.open.links).toBe(1)
    const file = value(
      await getFile(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), FILE),
    )
    expect(
      (file as { review: { open: { ownership: number } } }).review.open.ownership,
    ).toBeGreaterThan(0)
    expect(await lines('file.link_refused')).toEqual([{ reason, client: 'no' }])
    // Compliance's line: the middle office's history does not show it (audit ADR).
    const subject = { kind: 'investor_file' as const, id: FILE }
    const history = async (who: string) =>
      value(await timeline(kit.db, await kit.rights(who, 'backoffice'), subject)).map(
        (l) => l.action,
      )
    expect((await history(PEOPLE.compliance)).includes('file.link_refused')).toBe(true)
    expect((await history(PEOPLE.middle)).includes('file.link_refused')).toBe(false)
    // Nothing left for compliance to do on it.
    expect(
      refusal(await acceptLink(kit.db, await kit.compliance(), FILE, { linkId: LINK })),
    ).toMatchObject({ status: 400, fields: { linkId: 'not_declared' } })
  })
})

describe('the link the team corrected', () => {
  it('comes back to decide, with the version refused under « Avant la correction »', async () => {
    const corrected = new Date('2026-11-08T08:05:00Z')
    await kit.db.transaction(async (tx) => {
      await tx
        .update(t.relationship)
        .set({ status: 'declared', percentageBp: 1000, declaredAt: corrected })
        .where(eq(t.relationship.id, LINK))
      await record(
        tx,
        { ...(await kit.as(MONTCLAR.preparer, 'investor')), now: corrected },
        {
          subjectType: 'investor_file',
          subjectId: FILE,
          holderId: MONTCLAR.holder,
          action: LINK_CLIENT_CORRECTED,
          before: {
            linkId: LINK,
            type: 'owns_capital',
            percentBp: 4000,
            declaredAt: DECLARED_AT.toISOString(),
          },
          after: { linkId: LINK, type: 'owns_capital', percentBp: 1000 },
        },
      )
    })
    const o = await read()
    expect(o.links.find((l) => l.id === LINK)).toMatchObject({
      status: 'declared',
      percentBp: 1000,
      declared: { at: corrected.toISOString() },
      refused: { by: { id: PEOPLE.compliance } },
      correctedByClient: {
        type: 'owns_capital',
        percentBp: 4000,
        declaredAt: DECLARED_AT.toISOString(),
        by: { id: MONTCLAR.preparer },
        at: corrected.toISOString(),
      },
    })
    expect(o.declarations).toEqual({ toDecide: 1, withClient: 0, accepted: 0 })
  })

  it('reads « corrigé » only after a refusal, and not once refused again', async () => {
    const was = await row()
    await kit.db.update(t.relationship).set({ refusedAt: null }).where(eq(t.relationship.id, LINK))
    expect((await linkOf())?.correctedByClient).toBeNull()
    await kit.db
      .update(t.relationship)
      .set({ status: 'to_correct', refusedAt: was?.refusedAt })
      .where(eq(t.relationship.id, LINK))
    expect((await linkOf())?.correctedByClient).toBeNull()
    await kit.db
      .update(t.relationship)
      .set({ status: 'declared' })
      .where(eq(t.relationship.id, LINK))
    expect((await linkOf())?.correctedByClient).toMatchObject({ percentBp: 4000 })
  })
})

describe('« Accepter »', () => {
  it('validates the link: it counts for the candidates from then on', async () => {
    const o = value(await acceptLink(kit.db, await kit.compliance(), FILE, { linkId: LINK }))
    expect(o.links.find((l) => l.id === LINK)).toMatchObject({
      status: 'validated',
      validatedBy: { id: PEOPLE.compliance },
      declared: { by: { id: MONTCLAR.preparer } },
    })
    expect(o.declarations).toEqual({ toDecide: 0, withClient: 0, accepted: 1 })
    // 10 % of the SC held at 80 %: 8 %, under the threshold, so no candidate; nobody pending.
    expect(o.pending).toEqual([])
    expect(o.open.links).toBe(0)
    expect(await lines('file.link_accepted')).toEqual([{ reason: null, client: 'no' }])
    const history = value(
      await timeline(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), {
        kind: 'investor_file',
        id: FILE,
      }),
    ).map((l) => l.action)
    expect(history.includes('file.link_accepted')).toBe(false)
    expect(
      refusal(await acceptLink(kit.db, await kit.compliance(), FILE, { linkId: LINK })),
    ).toMatchObject({ status: 400, fields: { linkId: 'not_declared' } })
  })

  it('refuses a link that would take a family above 100 %', async () => {
    const piece = (await row())?.sourceDocumentId ?? null
    const [over] = await kit.db
      .insert(t.relationship)
      .values({
        fromPersonId: bastien,
        toOrganisationId: MONTCLAR.entity,
        type: 'owns_capital',
        percentageBp: 9000,
        sourceDocumentId: piece,
        sourcePage: 2,
        status: 'declared',
        proposedBy: 'client',
        declaredBy: MONTCLAR.preparer,
        declaredAt: DECLARED_AT,
      })
      .returning({ id: t.relationship.id })
    expect(
      refusal(await acceptLink(kit.db, await kit.compliance(), FILE, { linkId: over?.id })),
    ).toMatchObject({ status: 400, fields: { percentBp: 'over_total' } })
    // The page the team cited (« Pièce : …, page 2 »).
    expect((await read()).links.find((l) => l.id === over?.id)?.source).toMatchObject({ page: 2 })
    await kit.db.delete(t.relationship).where(eq(t.relationship.id, over?.id as string))
  })
})

describe('a legal representative the team declared', () => {
  it('is decided in block 4 (D3 v228), never in block 1', async () => {
    const [rep] = await kit.db
      .insert(t.relationship)
      .values({
        fromPersonId: bastien,
        toOrganisationId: MONTCLAR.entity,
        type: 'legal_representative',
        status: 'declared',
        proposedBy: 'client',
        declaredBy: MONTCLAR.preparer,
        declaredAt: DECLARED_AT,
      })
      .returning({ id: t.relationship.id })
    const id = rep?.id as string
    const powers = value(
      await getPowers(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), FILE, new Date()),
    )
    expect(powers.signatories.find((s) => s.linkId === id)).toMatchObject({
      decision: 'to_decide',
      declared: { withClient: false },
    })
    // A power rests on a piece: with none cited, compliance attaches one or asks for it.
    expect(
      refusal(await acceptPower(kit.db, await kit.compliance(), FILE, { linkId: id })),
    ).toMatchObject({ status: 409, gate: 'no_document' })
    expect(
      refusal(await acceptLink(kit.db, await kit.compliance(), FILE, { linkId: id })),
    ).toMatchObject({ status: 400, fields: { linkId: 'not_in_the_graph' } })
    const o = await read()
    expect(o.declarations.toDecide).toBe(0)
    await kit.db.delete(t.relationship).where(eq(t.relationship.id, id))
  })
})

describe('the edges', () => {
  it('takes a reason of 2 000 characters exactly; a page is 1 or more', async () => {
    const [other] = await kit.db
      .insert(t.relationship)
      .values({
        fromPersonId: bastien,
        toOrganisationId: MONTCLAR.entity,
        type: 'controls',
        status: 'declared',
        proposedBy: 'client',
        declaredBy: MONTCLAR.preparer,
        declaredAt: DECLARED_AT,
      })
      .returning({ id: t.relationship.id })
    const id = other?.id as string
    value(
      await refuseLink(kit.db, await kit.compliance(), FILE, {
        linkId: id,
        reason: 'x'.repeat(2000),
      }),
    )
    await expect(
      kit.db.update(t.relationship).set({ sourcePage: 0 }).where(eq(t.relationship.id, id)),
    ).rejects.toThrow()
    // A link back with the team keeps who refused it and why; a declared one, who and when.
    await expect(
      kit.db.update(t.relationship).set({ refusedReason: null }).where(eq(t.relationship.id, id)),
    ).rejects.toThrow()
    await expect(
      kit.db
        .update(t.relationship)
        .set({ status: 'declared', declaredAt: null })
        .where(eq(t.relationship.id, id)),
    ).rejects.toThrow()
    await kit.db.delete(t.relationship).where(eq(t.relationship.id, id))
  })
})

describe('a decision of block 2 under an accepted link', () => {
  it('re-opens when the link changes its chain, « À revoir » naming the acceptance', async () => {
    const w = await kit.compliance()
    const aurelie = MONTCLAR.persons.aurelie
    const before = await read()
    if (
      !before.beneficialOwners.some((b) => b.personId === aurelie && b.decision === 'confirmed')
    ) {
      value(await confirmBeneficialOwner(kit.db, w, FILE, { personId: aurelie }))
    }
    // The team declares SC's share in the SAS anew, 70 % (part B's gesture, written here by hand),
    // then compliance accepts it: the decision that rested on 80 % is to review.
    const id = seedId('relationship', 'montclar-sc:owns_capital:sas')
    await kit.db
      .update(t.relationship)
      .set({
        status: 'declared',
        percentageBp: 7000,
        declaredBy: MONTCLAR.preparer,
        declaredAt: new Date(),
      })
      .where(eq(t.relationship.id, id))
    const o = value(
      await acceptLink(kit.db, { ...w, now: new Date(Date.now() + 60_000) }, FILE, { linkId: id }),
    )
    const b = o.beneficialOwners.find((x) => x.personId === aurelie)
    expect(b?.reopened?.changes.some((c) => c.linkId === id && c.kind === 'added')).toBe(true)
  })
})

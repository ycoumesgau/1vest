import { and, eq, inArray, ne, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { MONTCLAR } from '../demo/montclar'
import { getFile, timeline } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { record } from '../write'
import {
  addLink,
  addOtherMeansControl,
  cancelBeneficialOwner,
  confirmBeneficialOwner,
  correctLink,
  getOwnership,
  LINK_TEAM_DISCARDED,
  LINK_VALIDATED_ANYWAY,
  type Ownership,
  removeLink,
  setAsideBeneficialOwner,
  setAsideLink,
  validateDiscarded,
  validateLink,
} from './ownership'
import { getPowers, refusePower } from './powers'
import { entityPeople } from './screening'
import { decidableFor } from './section-decidable'
import { approveFile } from './service'

/**
 * BO-42 « 1. Détention et contrôle » and « 2. Bénéficiaires effectifs » (#889, D3 v174
 * `BO-42-entite`), on Corbélie Participations SAS's file in review (BO-94's third checkpoint):
 * the graph as its preparer declared it, the ownership links validated on day -2, Hugues
 * Montclar confirmed then, Bastien Montclar's link read from the SC's statutes and proposed.
 */
let kit: Kit
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}
const FILE = MONTCLAR.file
const { hugues, aurelie, bastien } = MONTCLAR.persons
const link = (name: string) => seedId('relationship', `montclar-${name}`)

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
  value(await getOwnership(kit.db, await kit.rights(userId, 'backoffice'), FILE, new Date()))
const owner = (o: Ownership, personId: string) =>
  o.beneficialOwners.find((b) => b.personId === personId)
const lines = async (action: string) =>
  kit.db
    .select({
      reason: t.timelineEvent.reason,
      after: t.timelineEvent.after,
      client: t.timelineEvent.visibleToClient,
    })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, FILE), eq(t.timelineEvent.action, action)))
    .orderBy(t.timelineEvent.seq)

describe('the read', () => {
  it('serves the graph and its owners as v174 draws them: 68 %, 48 %, Bastien not yet a candidate', async () => {
    const o = await read()
    expect(o.decidable).toBe(true)
    expect(o.nodes.map((n) => n.name).sort()).toEqual(
      [
        'Aurélie Montclar',
        'Bastien Montclar',
        'Corbélie Participations SAS',
        'Hugues Montclar',
        'SC Montclar Patrimoine',
      ].sort(),
    )
    expect(o.nodes[0]).toMatchObject({ id: MONTCLAR.entity, subscriber: true })
    const proposed = o.links.find((l) => l.id === MONTCLAR.proposed)
    expect(proposed).toMatchObject({
      status: 'proposed',
      proposedBy: 'reading',
      percentBp: 4000,
      source: { title: 'Statuts de SC Montclar Patrimoine', page: 4 },
    })
    expect(o.links.find((l) => l.id === link('sc:owns_capital:sas'))?.validatedBy?.id).toBe(
      seedId('user', 'staff-compliance'),
    )
    // The legacy `beneficial_owner` link is not a link of the graph: it reads as a decision.
    expect(o.links.some((l) => l.id === link('hugues:beneficial_owner:sas'))).toBe(false)
    expect(
      o.beneficialOwners.map((b) => [
        b.name,
        b.sharePercentBp,
        b.basis,
        b.decision,
        b.legalRepresentative,
      ]),
    ).toEqual([
      ['Hugues Montclar', 6800, 'capital', 'confirmed', true],
      ['Aurélie Montclar', 4800, 'capital', 'candidate', false],
    ])
    expect(
      owner(o, hugues)
        ?.paths.map((p) => p.join('>'))
        .sort(),
    ).toEqual(
      [
        `${link('hugues:usufruct:sc')}>${link('sc:owns_capital:sas')}`,
        link('hugues:owns_capital:sas'),
      ].sort(),
    )
    expect(o.pending).toEqual([{ personId: bastien, name: 'Bastien Montclar' }])
    expect(o.open).toEqual({ links: 1, owners: 1 })
  })

  it('adds blocks 1 and 2 to the review’s counts', async () => {
    const file = value(
      await getFile(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), FILE),
    )
    expect((file as { review: { open: { ownership: number } } }).review.open.ownership).toBe(2)
  })

  it('serves compliance alone: 403 to the rest of the staff, nothing to the client', async () => {
    for (const staff of [PEOPLE.middle, PEOPLE.sales, PEOPLE.admin]) {
      const refused = await getOwnership(
        kit.db,
        await kit.rights(staff, 'backoffice'),
        FILE,
        new Date(),
      )
      // 403 to who reads the file, 404 to who does not: never the graph.
      expect(refused.ok, staff).toBe(false)
      expect([403, 404], staff).toContain((refused as { status: number }).status)
    }
    const preparer = await getOwnership(
      kit.db,
      await kit.rights(MONTCLAR.preparer, 'investor'),
      FILE,
      new Date(),
    )
    expect(preparer.ok).toBe(false)
    expect(
      refusal(
        await getOwnership(
          kit.db,
          await kit.rights(PEOPLE.compliance, 'backoffice'),
          'nope',
          new Date(),
        ),
      ),
    ).toMatchObject({ status: 404 })
  })
})

describe('block 1', () => {
  it('refuses a gesture to anyone but compliance, and closes nothing it refuses', async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    expect(
      refusal(await validateLink(kit.db, w, FILE, { linkId: MONTCLAR.proposed })),
    ).toMatchObject({
      status: 403,
    })
    expect((await read()).open.links).toBe(1)
  })

  it('refuses the approval while a proposal or a candidate waits', async () => {
    expect(refusal(await approveFile(kit.db, await kit.compliance(), FILE))).toMatchObject({
      status: 400,
    })
    // The category is open too in the checkpoint; once it is closed, the blocks speak.
    const w = await kit.compliance()
    const [org] = await kit.db
      .select({
        regulated: t.organisation.regulatedStatus,
        declared: t.organisation.declaredRegulatedStatus,
      })
      .from(t.organisation)
      .where(eq(t.organisation.id, MONTCLAR.entity))
    const [holder] = await kit.db
      .select({ mifidClass: t.holder.mifidClass, mifidCategory: t.holder.mifidCategory })
      .from(t.holder)
      .where(eq(t.holder.id, MONTCLAR.holder))
    await kit.db
      .update(t.organisation)
      .set({ regulatedStatus: null, declaredRegulatedStatus: null })
      .where(eq(t.organisation.id, MONTCLAR.entity))
    await kit.db
      .update(t.holder)
      .set({ mifidClass: 'retail', mifidCategory: 'retail' })
      .where(eq(t.holder.id, MONTCLAR.holder))
    try {
      expect(refusal(await approveFile(kit.db, w, FILE))).toMatchObject({
        status: 400,
        fields: { ownership: 'open' },
      })
    } finally {
      await kit.db
        .update(t.organisation)
        .set({
          regulatedStatus: org?.regulated ?? null,
          declaredRegulatedStatus: org?.declared ?? null,
        })
        .where(eq(t.organisation.id, MONTCLAR.entity))
      await kit.db
        .update(t.holder)
        .set({ mifidClass: holder?.mifidClass ?? null, mifidCategory: holder?.mifidCategory })
        .where(eq(t.holder.id, MONTCLAR.holder))
    }
  })

  it('validates the reading’s proposal: Bastien Montclar is a candidate at 32 %, the proposal accepted', async () => {
    const w = await kit.compliance()
    const o = value(await validateLink(kit.db, w, FILE, { linkId: MONTCLAR.proposed }))
    expect(owner(o, bastien)).toMatchObject({ sharePercentBp: 3200, decision: 'candidate' })
    expect(o.pending).toEqual([])
    expect(o.open).toEqual({ links: 0, owners: 2 })
    // D3 v210 state 7: the box keeps what was received and decided.
    expect(o.proposals).toEqual({ validated: 1, corrected: 0, setAside: 0, open: 0 })
    const [proposal] = await kit.db
      .select({ status: t.aiProposal.status, by: t.aiProposal.decidedBy })
      .from(t.aiProposal)
      .where(sql`${t.aiProposal.content}->>'relationshipId' = ${MONTCLAR.proposed}`)
    expect(proposal).toEqual({ status: 'accepted', by: PEOPLE.compliance })
    const [row] = await lines('file.link_validated')
    expect(row?.client).toBe('no')
    expect(
      refusal(await validateLink(kit.db, w, FILE, { linkId: MONTCLAR.proposed })),
    ).toMatchObject({
      fields: { linkId: 'already_validated' },
    })
  })

  it('refuses a link of another graph, a cycle, a duplicate, a missing percentage, another holder’s document', async () => {
    const w = await kit.compliance()
    const other = seedId('relationship', 'lp-3-contact:owns_capital')
    expect(refusal(await validateLink(kit.db, w, FILE, { linkId: other }))).toMatchObject({
      fields: { linkId: 'not_in_the_graph' },
    })
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: MONTCLAR.entity,
          to: MONTCLAR.sc,
          type: 'owns_capital',
          percentBp: 100,
        }),
      ),
    ).toMatchObject({ fields: { from: 'not_in_the_graph' } })
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: hugues,
          to: MONTCLAR.entity,
          type: 'owns_capital',
          percentBp: 100,
        }),
      ),
    ).toMatchObject({ fields: { link: 'exists' } })
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: aurelie,
          to: MONTCLAR.entity,
          type: 'owns_capital',
        }),
      ),
    ).toMatchObject({ fields: { percentBp: 'required' } })
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: aurelie,
          to: seedId('organisation', 'brisenac-fpci'),
          type: 'owns_capital',
          percentBp: 100,
        }),
      ),
    ).toMatchObject({ fields: { to: 'not_in_the_graph' } })
    const [foreign] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(
        sql`${t.document.holderId} IS NOT NULL AND ${t.document.holderId} <> ${MONTCLAR.holder}`,
      )
      .limit(1)
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: aurelie,
          to: MONTCLAR.entity,
          type: 'owns_voting_rights',
          percentBp: 100,
          sourceDocumentId: foreign?.id,
        }),
      ),
    ).toMatchObject({ fields: { sourceDocumentId: 'not_the_holders' } })
    // A link a preparer declared on another holder's document: the read names no source.
    const sc = link('sc:owns_capital:sas')
    const [before] = await kit.db
      .select({ doc: t.relationship.sourceDocumentId })
      .from(t.relationship)
      .where(eq(t.relationship.id, sc))
    await kit.db
      .update(t.relationship)
      .set({ sourceDocumentId: foreign?.id })
      .where(eq(t.relationship.id, sc))
    try {
      expect((await read()).links.find((l) => l.id === sc)?.source ?? null).toBeNull()
    } finally {
      await kit.db
        .update(t.relationship)
        .set({ sourceDocumentId: before?.doc ?? null })
        .where(eq(t.relationship.id, sc))
    }
  })

  it('adds a new entity’s link of its own, validated at once, and a new person’s', async () => {
    const w = await kit.compliance()
    const holding = value(
      await addLink(kit.db, w, FILE, {
        newOrganisation: { legalName: 'Trust Orvelin', country: 'lu' },
        to: MONTCLAR.sc,
        type: 'controls',
      }),
    )
    const trust = holding.nodes.find((n) => n.name === 'Trust Orvelin')
    expect(trust).toMatchObject({ kind: 'organisation', place: { country: 'LU' } })
    // The SAS's capital is whole (the SC's 80 %, Hugues Montclar's 20 %): a new share goes to
    // the trust, which holds nothing yet.
    const o = value(
      await addLink(kit.db, w, FILE, {
        newPerson: { firstNames: 'Inès', lastName: 'Corvalle' },
        to: trust?.id,
        type: 'owns_capital',
        percentBp: 500,
      }),
    )
    const added = o.links.find((l) => l.proposedBy === 'staff' && l.type === 'owns_capital')
    expect(added).toMatchObject({
      status: 'validated',
      percentBp: 500,
      validatedBy: { id: PEOPLE.compliance },
      // « Ajouté par vous le … » (D3 v210 state 2): added, not proposed then validated.
      added: { by: { id: PEOPLE.compliance } },
    })
    expect(o.links.filter((l) => l.added !== null).length).toBe(2)
    expect(o.nodes.some((n) => n.name === 'Inès Corvalle')).toBe(true)
    // From the trust, a link to the SAS would not close a cycle; from the SAS to the trust would.
    expect(
      refusal(
        await addLink(kit.db, w, FILE, { from: MONTCLAR.sc, to: MONTCLAR.sc, type: 'controls' }),
      ),
    ).toMatchObject({ status: 400 })
    expect((await lines('file.link_added')).length).toBe(2)
  })

  it('refuses a share that takes the entity past 100 %, and a node of another holder’s graph', async () => {
    const w = await kit.compliance()
    // The SAS's capital is whole: SC Montclar Patrimoine's 80 %, Hugues Montclar's 20 %.
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: aurelie,
          to: MONTCLAR.entity,
          type: 'owns_capital',
          percentBp: 9000,
        }),
      ),
    ).toMatchObject({ fields: { percentBp: 'over_total' } })
    expect(
      refusal(
        await correctLink(kit.db, w, FILE, {
          linkId: link('sc:owns_capital:sas'),
          type: 'owns_capital',
          percentBp: 9900,
        }),
      ),
    ).toMatchObject({ fields: { percentBp: 'over_total' } })
    // Bare ownership is counted with the capital, the votes apart.
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: aurelie,
          to: MONTCLAR.entity,
          type: 'bare_ownership',
          percentBp: 9000,
        }),
      ),
    ).toMatchObject({ fields: { percentBp: 'over_total' } })
    // A person of another holder's graph: a link of theirs to an entity outside this graph.
    const graph = new Set((await read()).nodes.map((n) => n.id))
    const stranger = (
      await kit.db
        .select({ person: t.relationship.fromPersonId, to: t.relationship.toOrganisationId })
        .from(t.relationship)
        .where(sql`${t.relationship.fromPersonId} IS NOT NULL`)
    ).find((r) => r.to !== null && !graph.has(r.to) && !graph.has(r.person as string))
      ?.person as string
    expect(typeof stranger).toBe('string')
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: stranger,
          to: MONTCLAR.entity,
          type: 'owns_capital',
          percentBp: 100,
        }),
      ),
    ).toMatchObject({ fields: { from: 'not_in_the_graph' } })
    expect(
      refusal(await addOtherMeansControl(kit.db, w, FILE, { personId: stranger, reason: 'Pacte' })),
    ).toMatchObject({ fields: { personId: 'not_in_the_graph' } })
    expect((await lines('file.link_added')).length).toBe(2)
  })
})

describe('block 2', () => {
  it('confirms a candidate on its chain, and sets one aside only with a reason', async () => {
    const w = await kit.compliance()
    const o = value(await confirmBeneficialOwner(kit.db, w, FILE, { personId: aurelie }))
    expect(owner(o, aurelie)).toMatchObject({
      decision: 'confirmed',
      decidedBy: { id: PEOPLE.compliance },
    })
    expect(
      refusal(await confirmBeneficialOwner(kit.db, w, FILE, { personId: aurelie })),
    ).toMatchObject({
      fields: { personId: 'decided' },
    })
    expect(
      refusal(await setAsideBeneficialOwner(kit.db, w, FILE, { personId: bastien, reason: ' ' })),
    ).toMatchObject({
      fields: { reason: 'required' },
    })
    const set = value(
      await setAsideBeneficialOwner(kit.db, w, FILE, {
        personId: bastien,
        reason: 'Parts sans droit de vote, statuts art. 9',
      }),
    )
    expect(owner(set, bastien)).toMatchObject({
      decision: 'set_aside',
      reason: 'Parts sans droit de vote, statuts art. 9',
    })
    expect(set.open).toEqual({ links: 0, owners: 0 })
    // A person not a candidate is not decided.
    expect(
      refusal(await confirmBeneficialOwner(kit.db, w, FILE, { personId: PEOPLE.compliance })),
    ).toMatchObject({
      fields: { personId: 'not_a_candidate' },
    })
  })

  it('screens a person compliance confirmed as owner', async () => {
    const owns = async (personId: string) =>
      (await entityPeople(kit.db, new Date(), { id: FILE }, MONTCLAR.entity))
        .find((p) => p.id === personId)
        ?.roles.includes('beneficial_owner') === true
    // Bastien Montclar, whom the preparer did not declare, set aside above: screened as owner
    // once confirmed, then set aside again as the next tests expect him.
    const w = await kit.compliance()
    expect(await owns(bastien)).toBe(false)
    const back = value(await cancelBeneficialOwner(kit.db, w, FILE, { personId: bastien }))
    // D3 v210: the row is a candidate again and keeps, in grey, what was cancelled.
    expect(owner(back, bastien)?.cancelled).toMatchObject({
      decision: 'set_aside',
      decidedBy: { id: PEOPLE.compliance },
      cancelledBy: { id: PEOPLE.compliance },
    })
    value(await confirmBeneficialOwner(kit.db, w, FILE, { personId: bastien }))
    expect(await owns(bastien)).toBe(true)
    value(await cancelBeneficialOwner(kit.db, w, FILE, { personId: bastien }))
    value(
      await setAsideBeneficialOwner(kit.db, w, FILE, {
        personId: bastien,
        reason: 'Parts sans droit de vote, statuts art. 9',
      }),
    )
    expect(await owns(bastien)).toBe(false)
  })

  it('re-opens the decisions a corrected link held: SC’s 80 % to 70 %', async () => {
    const w = await kit.compliance()
    // Before the gesture, « Retirer » names the decisions it would re-open (D3 v210 state 6).
    const sc = (await read()).links.find((l) => l.id === link('sc:owns_capital:sas'))
    expect(sc?.reopens.find((r) => r.personId === aurelie)).toMatchObject({
      decision: 'confirmed',
      shareBp: 4800,
      nextShareBp: null,
    })
    const o = value(
      await correctLink(kit.db, w, FILE, {
        linkId: link('sc:owns_capital:sas'),
        type: 'owns_capital',
        percentBp: 7000,
      }),
    )
    expect(owner(o, aurelie)).toMatchObject({
      sharePercentBp: 4200,
      decision: 'candidate',
      reopened: { decision: 'confirmed', shareBp: 4800 },
    })
    // « À revoir »: what changed under the decision, after it.
    expect(owner(o, aurelie)?.reopened?.changes).toMatchObject([
      {
        kind: 'corrected',
        linkId: link('sc:owns_capital:sas'),
        link: {
          percentBp: 7000,
          fromName: 'SC Montclar Patrimoine',
          toName: 'Corbélie Participations SAS',
        },
        was: { percentBp: 8000 },
      },
    ])
    // Hugues's legacy confirmation rested on 68 %: 62 % now, re-opened too.
    expect(owner(o, hugues)).toMatchObject({ sharePercentBp: 6200, decision: 'candidate' })
    expect(owner(o, bastien)).toMatchObject({
      sharePercentBp: 2800,
      decision: 'candidate',
      reopened: { decision: 'set_aside' },
    })
    expect(o.open.owners).toBe(3)
    expect(
      refusal(
        await correctLink(kit.db, w, FILE, {
          linkId: link('sc:owns_capital:sas'),
          type: 'owns_capital',
          percentBp: 7000,
        }),
      ),
    ).toMatchObject({
      fields: { link: 'unchanged' },
    })
    expect(
      refusal(
        await correctLink(kit.db, w, FILE, {
          linkId: link('sc:owns_capital:sas'),
          type: 'owns_capital',
          percentBp: 10_001,
        }),
      ),
    ).toMatchObject({
      fields: { percentBp: 'out_of_range' },
    })
  })

  it('removes a link with a reason, and the owner whose chain it was drops out', async () => {
    const w = await kit.compliance()
    expect(refusal(await removeLink(kit.db, w, FILE, { linkId: MONTCLAR.proposed }))).toMatchObject(
      {
        fields: { reason: 'required' },
      },
    )
    const o = value(
      await removeLink(kit.db, w, FILE, {
        linkId: MONTCLAR.proposed,
        reason: 'Parts cédées le 02/11',
      }),
    )
    expect(owner(o, bastien)).toBeUndefined()
    expect(o.links.some((l) => l.id === MONTCLAR.proposed)).toBe(false)
    const [row] = await lines('file.link_removed')
    expect(row?.reason).toBe('Parts cédées le 02/11')
  })

  it('records a control by other means for a person who is no candidate, until cancelled', async () => {
    const w = await kit.compliance()
    expect(
      refusal(await addOtherMeansControl(kit.db, w, FILE, { personId: aurelie, reason: 'Pacte' })),
    ).toMatchObject({
      fields: { personId: 'a_candidate' },
    })
    const ines = (await read()).nodes.find((n) => n.name === 'Inès Corvalle')?.id as string
    expect(refusal(await addOtherMeansControl(kit.db, w, FILE, { personId: ines }))).toMatchObject({
      fields: { reason: 'required' },
    })
    const o = value(
      await addOtherMeansControl(kit.db, w, FILE, {
        personId: ines,
        reason: 'Pacte d’associés, art. 4',
      }),
    )
    expect(owner(o, ines)).toMatchObject({
      basis: 'other_means',
      decision: 'other_means',
      sharePercentBp: null,
    })
    const cancelled = value(await cancelBeneficialOwner(kit.db, w, FILE, { personId: ines }))
    expect(owner(cancelled, ines)).toBeUndefined()
    // D3 v210: a new person enters the graph with the control alone, no link.
    const fresh = value(
      await addOtherMeansControl(kit.db, w, FILE, {
        newPerson: { firstNames: 'Gaëtan', lastName: 'Ferlac' },
        reason: 'Mandat de gestion, art. 2',
      }),
    )
    const gaetan = fresh.nodes.find((n) => n.name === 'Gaëtan Ferlac')
    expect(gaetan?.kind).toBe('person')
    expect(owner(fresh, gaetan?.id as string)).toMatchObject({ decision: 'other_means' })
    expect(fresh.links.some((l) => l.from === gaetan?.id)).toBe(false)
    expect(
      refusal(
        await addOtherMeansControl(kit.db, w, FILE, {
          personId: ines,
          newPerson: { firstNames: 'A', lastName: 'B' },
          reason: 'x',
        }),
      ),
    ).toMatchObject({ fields: { personId: 'required' } })
    value(await cancelBeneficialOwner(kit.db, w, FILE, { personId: gaetan?.id }))
    expect(refusal(await cancelBeneficialOwner(kit.db, w, FILE, { personId: ines }))).toMatchObject(
      {
        fields: { personId: 'not_decided' },
      },
    )
  })

  it('keeps every decision as a row: an edit or a delete is refused', async () => {
    const [row] = await kit.db
      .select({ id: t.beneficialOwnerDecision.id })
      .from(t.beneficialOwnerDecision)
      .limit(1)
    const id = row?.id as string
    const refused = async (run: () => Promise<unknown>) => {
      try {
        await run()
        return false
      } catch (error) {
        return /append-only/.test(String((error as { cause?: unknown }).cause ?? error))
      }
    }
    const where = eq(t.beneficialOwnerDecision.id, id)
    expect(
      await refused(() =>
        kit.db.update(t.beneficialOwnerDecision).set({ reason: 'x' }).where(where),
      ),
    ).toBe(true)
    expect(await refused(() => kit.db.delete(t.beneficialOwnerDecision).where(where))).toBe(true)
  })

  it('re-opens a confirmation when a link of its chain changes nature at the same share', async () => {
    const sc = link('sc:owns_capital:sas')
    value(await confirmBeneficialOwner(kit.db, await kit.compliance(), FILE, { personId: aurelie }))
    const before = owner(await read(), aurelie)
    expect(before?.decision).toBe('confirmed')
    // Capital to bare ownership at 70 %, in a later request: the same chain, the same 42 %,
    // another nature.
    await new Promise((done) => setTimeout(done, 5))
    const w = await kit.compliance()
    const o = value(
      await correctLink(kit.db, w, FILE, { linkId: sc, type: 'bare_ownership', percentBp: 7000 }),
    )
    expect(owner(o, aurelie)).toMatchObject({
      sharePercentBp: before?.sharePercentBp,
      decision: 'candidate',
      reopened: { decision: 'confirmed' },
    })
    value(await correctLink(kit.db, w, FILE, { linkId: sc, type: 'owns_capital', percentBp: 7000 }))
  })

  it('writes a line of the file’s history for each gesture of block 2, never shown to the client', async () => {
    for (const action of [
      'file.beneficial_owner_confirmed',
      'file.beneficial_owner_set_aside',
      'file.beneficial_owner_cancelled',
      'file.other_means_control_added',
    ]) {
      const rows = await lines(action)
      expect(rows.length > 0, action).toBe(true)
      expect(
        rows.every((r) => r.client === 'no'),
        action,
      ).toBe(true)
    }
    expect(
      (await lines('file.beneficial_owner_set_aside')).some(
        (r) => r.reason === 'Parts sans droit de vote, statuts art. 9',
      ),
    ).toBe(true)
    expect(
      (await lines('file.other_means_control_added')).some(
        (r) => r.reason === 'Pacte d’associés, art. 4',
      ),
    ).toBe(true)
    // Blocks 1 and 2's lines and their reasons are compliance's: the middle office reads none.
    const BLOCKS_1_2 = [
      'file.link_validated',
      'file.link_corrected',
      'file.link_set_aside',
      'file.link_removed',
      'file.link_added',
      'file.beneficial_owner_confirmed',
      'file.beneficial_owner_set_aside',
      'file.beneficial_owner_cancelled',
      'file.other_means_control_added',
    ]
    const subject = { kind: 'investor_file' as const, id: FILE }
    const ofCompliance = value(
      await timeline(kit.db, await kit.rights(PEOPLE.compliance, 'backoffice'), subject),
    )
    expect(ofCompliance.some((l) => l.action === 'file.beneficial_owner_set_aside')).toBe(true)
    const ofMiddle = value(
      await timeline(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), subject),
    )
    expect(ofMiddle.length > 0).toBe(true)
    expect(ofMiddle.filter((l) => BLOCKS_1_2.includes(l.action))).toEqual([])
  })

  it('sets aside a proposal with a reason, and decides nothing outside the review', async () => {
    const w = await kit.compliance()
    const proposal = value(
      await addLink(kit.db, w, FILE, {
        from: aurelie,
        to: MONTCLAR.entity,
        type: 'owns_voting_rights',
        percentBp: 900,
      }),
    ).links.find((l) => l.type === 'owns_voting_rights')
    // A staff link is validated: proposals come from the preparer or a reading. Make one.
    await kit.db
      .update(t.relationship)
      .set({ status: 'proposed', proposedBy: null })
      .where(eq(t.relationship.id, proposal?.id as string))
    const o = value(
      await setAsideLink(kit.db, w, FILE, { linkId: proposal?.id, reason: 'Doublon du capital' }),
    )
    expect(o.links.some((l) => l.id === proposal?.id)).toBe(false)
    // D3 v210 state 4: read again in « Écartées », its reason and who held what.
    expect(o.setAside[0]).toMatchObject({
      linkId: proposal?.id,
      fromName: 'Aurélie Montclar',
      toName: 'Corbélie Participations SAS',
      type: 'owns_voting_rights',
      percentBp: 900,
      reason: 'Doublon du capital',
      by: { id: PEOPLE.compliance },
    })
    expect(o.proposals.setAside).toBe(1)
    // A proposal corrected keeps what it proposed (« Proposé à 9 %, corrigé par vous »).
    const second = value(
      await addLink(kit.db, w, FILE, {
        from: hugues,
        to: MONTCLAR.entity,
        type: 'owns_voting_rights',
        percentBp: 900,
      }),
    ).links.find((l) => l.type === 'owns_voting_rights' && l.from === hugues)
    await kit.db
      .update(t.relationship)
      .set({ status: 'proposed', proposedBy: null })
      .where(eq(t.relationship.id, second?.id as string))
    const corrected = value(
      await correctLink(kit.db, w, FILE, {
        linkId: second?.id,
        type: 'owns_voting_rights',
        percentBp: 1200,
      }),
    ).links.find((l) => l.id === second?.id)
    expect(corrected).toMatchObject({
      status: 'validated',
      percentBp: 1200,
      corrected: { type: 'owns_voting_rights', percentBp: 900, by: { id: PEOPLE.compliance } },
    })
    // The entity's legal representative is added to the subscriber alone, a person, no share.
    const rep = value(
      await addLink(kit.db, w, FILE, {
        newPerson: { firstNames: 'Maëlys', lastName: 'Arvanne' },
        to: MONTCLAR.entity,
        type: 'legal_representative',
      }),
    ).links.find((l) => l.type === 'legal_representative' && l.proposedBy === 'staff')
    expect(rep?.status).toBe('validated')
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: hugues,
          to: MONTCLAR.sc,
          type: 'legal_representative',
        }),
      ),
    ).toMatchObject({ fields: { to: 'not_the_subscriber' } })
    expect(
      refusal(
        await addLink(kit.db, w, FILE, {
          from: MONTCLAR.sc,
          to: MONTCLAR.entity,
          type: 'legal_representative',
        }),
      ),
    ).toMatchObject({ fields: { from: 'not_a_person' } })
    // Approved, or returned to the team for an item (D3 v210 state 14, « Retourné »): read only.
    for (const status of ['approved', 'info_requested'] as const) {
      await kit.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, FILE))
      try {
        expect(
          refusal(await confirmBeneficialOwner(kit.db, w, FILE, { personId: aurelie })),
          status,
        ).toMatchObject({ status: 409 })
        const read = value(
          await getOwnership(
            kit.db,
            await kit.rights(PEOPLE.compliance, 'backoffice'),
            FILE,
            new Date(),
          ),
        )
        expect([read.decidable, read.open], status).toEqual([false, { links: 0, owners: 0 }])
      } finally {
        await kit.db
          .update(t.investorFile)
          .set({ status: 'in_review' })
          .where(eq(t.investorFile.id, FILE))
      }
    }
  })

  it('validates anyway a reading’s proposal the team discarded, its reason the team’s to read (D3 v232 1)', async () => {
    const w = await kit.compliance()
    const made = value(
      await addLink(kit.db, w, FILE, {
        from: aurelie,
        to: MONTCLAR.sc,
        type: 'owns_voting_rights',
        percentBp: 500,
      }),
    ).links.find((l) => l.type === 'owns_voting_rights' && l.from === aurelie)
    const id = made?.id as string
    // The reading proposed it; the team discarded it in INV-63, with its reason.
    await kit.db
      .update(t.relationship)
      .set({
        status: 'proposed',
        proposedBy: 'reading',
        validatedBy: null,
        validatedAt: null,
        removedAt: new Date(),
      })
      .where(eq(t.relationship.id, id))
    const team = await kit.as(MONTCLAR.preparer, 'investor')
    await kit.db.transaction(async (tx) => {
      await record(tx, team, {
        subjectType: 'investor_file',
        subjectId: FILE,
        holderId: MONTCLAR.holder,
        action: LINK_TEAM_DISCARDED,
        before: {
          linkId: id,
          from: aurelie,
          to: MONTCLAR.sc,
          type: 'owns_voting_rights',
          percentBp: 500,
          status: 'proposed',
        },
        after: { linkId: id, removed: true },
        reason: 'Cédées en 2025.',
      })
    })
    const before = await read()
    expect(before.links.some((l) => l.id === id)).toBe(false)
    expect(before.discardedByClient).toEqual([
      expect.objectContaining({
        linkId: id,
        fromName: 'Aurélie Montclar',
        type: 'owns_voting_rights',
        percentBp: 500,
        reason: 'Cédées en 2025.',
        by: expect.objectContaining({ id: MONTCLAR.preparer }),
      }),
    ])
    expect(refusal(await validateDiscarded(kit.db, w, FILE, { linkId: id }))).toMatchObject({
      status: 400,
      fields: { reason: 'required' },
    })
    expect(
      refusal(await validateDiscarded(kit.db, w, FILE, { linkId: MONTCLAR.proposed, reason: 'x' })),
    ).toMatchObject({ status: 400, fields: { linkId: 'not_discarded' } })
    // Not compliance: refused, the link left aside.
    expect(
      refusal(
        await validateDiscarded(kit.db, await kit.middle(), FILE, { linkId: id, reason: 'x' }),
      ),
    ).toMatchObject({ status: 403 })
    const o = value(
      await validateDiscarded(kit.db, w, FILE, { linkId: id, reason: 'L’acte de cession manque.' }),
    )
    expect(o.discardedByClient).toEqual([])
    expect(o.links.find((l) => l.id === id)).toMatchObject({
      status: 'validated',
      validatedAnyway: {
        discardReason: 'Cédées en 2025.',
        reason: 'L’acte de cession manque.',
        discardedBy: expect.objectContaining({ id: MONTCLAR.preparer }),
      },
    })
    // The line is the team's to read, with the reason.
    const [said] = await lines(LINK_VALIDATED_ANYWAY)
    expect(said).toMatchObject({ reason: 'L’acte de cession manque.', client: 'yes' })
    // Twice: no longer aside.
    expect(
      refusal(await validateDiscarded(kit.db, w, FILE, { linkId: id, reason: 'x' })),
    ).toMatchObject({
      fields: { linkId: 'not_discarded' },
    })
    // Aside proposals of the reading: a twin of a link of the graph, a share past 100 %, and one
    // this file's team never discarded (a link may sit in two graphs).
    const aside = (type: 'owns_voting_rights' | 'owns_capital', percentageBp: number) => ({
      fromPersonId: aurelie,
      toOrganisationId: MONTCLAR.sc,
      type,
      percentageBp,
      proposedBy: 'reading' as const,
      status: 'proposed' as const,
      removedAt: new Date(),
    })
    const [twin, past, foreign] = await kit.db
      .insert(t.relationship)
      .values([
        aside('owns_voting_rights', 500),
        aside('owns_capital', 9_900),
        aside('owns_capital', 100),
      ])
      .returning({ id: t.relationship.id })
    await kit.db.transaction(async (tx) => {
      for (const r of [twin, past])
        await record(tx, team, {
          subjectType: 'investor_file',
          subjectId: FILE,
          holderId: MONTCLAR.holder,
          action: LINK_TEAM_DISCARDED,
          after: { linkId: r?.id, removed: true },
        })
    })
    const anyway = async (linkId: string | undefined) =>
      refusal(await validateDiscarded(kit.db, w, FILE, { linkId, reason: 'x' }))
    expect(await anyway(twin?.id)).toMatchObject({ fields: { link: 'exists' } })
    expect(await anyway(past?.id)).toMatchObject({ fields: { percentBp: 'over_total' } })
    expect(await anyway(foreign?.id)).toMatchObject({ fields: { linkId: 'not_discarded' } })
    await kit.db.delete(t.relationship).where(
      inArray(
        t.relationship.id,
        [twin, past, foreign].map((r) => r?.id as string),
      ),
    )
    value(await removeLink(kit.db, w, FILE, { linkId: id, reason: 'Fin de l’essai' }))
  })

  it('lets the approval past blocks 1 and 2 once every proposal and candidate is decided', async () => {
    const w = await kit.compliance()
    let o = await read()
    for (const l of o.links.filter(
      (x) => x.status === 'proposed' && x.type !== 'legal_representative',
    ))
      value(await validateLink(kit.db, w, FILE, { linkId: l.id }))
    o = await read()
    for (const b of o.beneficialOwners.filter((x) => x.decision === 'candidate' || x.reopened))
      value(await confirmBeneficialOwner(kit.db, w, FILE, { personId: b.personId }))
    expect((await read()).open).toEqual({ links: 0, owners: 0 })
    const next = await approveFile(kit.db, w, FILE)
    expect(!next.ok && 'fields' in next && 'ownership' in next.fields).toBe(false)
  })
})

describe('a new entity’s draft, its sections sent before the file (#1228, J7)', () => {
  it('decides its graph once « Détention et contrôle » is sent, its powers once « Personnes » is', async () => {
    const w = await kit.compliance()
    const rights = await kit.rights(PEOPLE.compliance, 'backoffice')
    const [file] = await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, FILE))
    const holderId = file?.holderId as string
    const [order] = await kit.db
      .select({ id: t.subscription.id, status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, holderId))
    const AURELIE = seedId('relationship', 'montclar-aurelie:legal_representative:sas')
    const decidable = async () => [
      value(await getOwnership(kit.db, rights, FILE, new Date())).decidable,
      value(await getPowers(kit.db, rights, FILE, new Date()))?.decidable,
    ]
    const send = (section: string) =>
      kit.db.insert(t.timelineEvent).values({
        subjectType: 'subscription',
        subjectId: order?.id as string,
        actorUserId: seedId('user', 'montclar-hugues'),
        source: 'in_app',
        action: 'entity_file.section_sent',
        after: { section },
      })
    const repLink = () =>
      addLink(kit.db, w, FILE, {
        newPerson: { firstNames: 'Ilona', lastName: 'Verdasse' },
        to: MONTCLAR.entity,
        type: 'legal_representative',
      })
    await kit.db.update(t.investorFile).set({ status: 'draft' }).where(eq(t.investorFile.id, FILE))
    try {
      // Nothing sent: the draft is the client's, nothing to decide, no gesture taken.
      expect(await decidable()).toEqual([false, false])
      const sections = async () =>
        value(await getOwnership(kit.db, rights, FILE, new Date())).draftSections
      // Its banner reads which section came, when, and from whom (D3 v236, #1238).
      expect(await sections()).toEqual({ ownership: null, people: null })
      expect(refusal(await repLink())).toMatchObject({ status: 409 })
      expect(
        refusal(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: 'Pouvoirs échus' })),
      ).toMatchObject({ status: 409 })
      // « Détention et contrôle » sent: its graph is compliance's to decide, not yet the powers.
      await send('ownership')
      expect(await decidable()).toEqual([true, false])
      expect(await sections()).toMatchObject({
        ownership: { by: 'Hugues Montclar', at: expect.any(String) },
        people: null,
      })
      expect(value(await repLink()).links.some((l) => l.type === 'legal_representative')).toBe(true)
      expect(
        refusal(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: 'Pouvoirs échus' })),
      ).toMatchObject({ status: 409 })
      // Sent for this holder's order alone: another holder's draft stays closed.
      const [other] = await kit.db
        .select({ id: t.holder.id })
        .from(t.holder)
        .where(ne(t.holder.id, holderId))
        .limit(1)
      expect(
        await decidableFor(kit.db, { holderId: other?.id as string, status: 'draft' }, 'ownership'),
      ).toBe(false)
      // « Personnes » sent: block 4 is decided too.
      await send('people')
      expect(await decidable()).toEqual([true, true])
      expect((await sections())?.people?.by).toBe('Hugues Montclar')
      value(await refusePower(kit.db, w, FILE, { linkId: AURELIE, reason: 'Pouvoirs échus' }))
      // The order no longer prepared (cancelled), its sends open nothing.
      await kit.db
        .update(t.subscription)
        .set({ status: 'cancelled' })
        .where(eq(t.subscription.id, order?.id as string))
      try {
        expect(await decidable()).toEqual([false, false])
      } finally {
        await kit.db
          .update(t.subscription)
          .set({ status: order?.status as never })
          .where(eq(t.subscription.id, order?.id as string))
      }
      // Returned for an item (« Retourné »), the sections sent decide nothing more.
      await kit.db
        .update(t.investorFile)
        .set({ status: 'info_requested' })
        .where(eq(t.investorFile.id, FILE))
      expect(await decidable()).toEqual([false, false])
      // Out of draft, no draft banner.
      expect(await sections()).toBe(null)
    } finally {
      await kit.db
        .update(t.investorFile)
        .set({ status: 'in_review' })
        .where(eq(t.investorFile.id, FILE))
    }
  })
})

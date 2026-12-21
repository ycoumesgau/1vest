import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { memoryStorage } from '../documents/storage'
import { retainCategory } from '../files/category'
import { acceptLink, confirmBeneficialOwner, getOwnership, validateLink } from '../files/ownership'
import { acceptPower, getPowers } from '../files/powers'
import { closeRegisterGap, openGaps } from '../files/registers'
import { approveFile, decideRequirement, startReview } from '../files/service'
import { commitmentMissingOf, INSTITUTIONAL_DECLARATION_GROUPS } from '../institutional/commitment'
import { openFundDocument } from '../institutional/documents'
import { getEntityFile, sendSection } from '../institutional/entity-file'
import {
  confirmTaxStatus,
  getEntityTax,
  requestTaxCode,
  saveEntityTax,
  sendTaxForm,
  signTaxForm,
} from '../institutional/entity-tax'
import { getFund } from '../reads/funds'
import { readAndSign } from '../signing/complete'
import { getChecks, seeCheck } from '../subscriptions/checks'
import { acceptDeclarations, act, setCommitmentAmount } from '../subscriptions/service'
import { type Kit, openKit, TEST_SECRET, user, value } from '../test-kit'
import { guidedRun, moveGuidedRun } from './guided'
import { J7_LP, J7_SIGNER, prepareInstitutionalRun } from './institutional-run'
import { MONTCLAR } from './montclar'
import { READ } from './run-group'
import { startJourney } from './start'
import { J7_TAX_EXAMPLE } from './steps'

/**
 * J7 « Souscrire comme investisseur institutionnel » (S-C), played once for everyone between two
 * resets: its start opens Corbélie Participations SAS's order to Scale-up IV for the Montclar group,
 * its file filled and « Détention et contrôle » sent; each step is then validated on the order and
 * the file as the services the screens call leave them, the run ended for all its visitors.
 */
const MAILBOX = 'demo.mailbox@example.test'
const NOW = new Date()
let kit: Kit
const storage = memoryStorage()

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const subscription = async () => {
  const [sub] = await kit.db
    .select()
    .from(t.subscription)
    .where(eq(t.subscription.holderId, MONTCLAR.holder))
  if (!sub) throw new Error('no subscription')
  return sub
}
const fileStatus = async () => {
  const [file] = await kit.db
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(eq(t.investorFile.id, MONTCLAR.file))
  return file?.status
}
const start = (visitor: string, entry = 'lp') =>
  startJourney(kit.db, visitor, { journey: 'J7', entry }, { mailbox: MAILBOX, storage })
const read = async (visitor: string, run: string) =>
  (await guidedRun(kit.db, visitor, run)) as NonNullable<Awaited<ReturnType<typeof guidedRun>>>
/** The guide's « Étape suivante »: refused while the file has not reached the step. */
const next = async (visitor: string, run: string) => {
  const { run: r } = await read(visitor, run)
  return moveGuidedRun(kit.db, visitor, run, { step: r.step + 1 })
}

describe('J7, an LP team’s subscription', () => {
  const visitor = randomUUID()
  const other = randomUUID()

  it('validates each step on the order and the entity’s file, then ends for the group', async () => {
    // Rows the seed made before INV-64 gave the officers an address keep none (production's on
    // 15 December 2026): the start gives them, or « Personnes » owes them.
    await kit.db
      .update(t.person)
      .set({ address: null })
      .where(inArray(t.person.id, [MONTCLAR.persons.hugues, MONTCLAR.persons.aurelie]))
    // Nothing to read before a group has played it.
    expect(await start(randomUUID(), READ)).toMatchObject({ ok: false, current: 'not_played' })
    const run = value(await start(visitor))
    expect([run.holderId, run.step, run.joined]).toEqual([MONTCLAR.holder, 1, false])
    // Aurélie Montclar, the second signatory, signs in at the run's address.
    expect(run.clientEmail?.startsWith('demo.mailbox+parcours-')).toBe(true)
    const [aurelie] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, J7_SIGNER))
    expect(aurelie?.email).toBe(run.clientEmail)
    // A second visitor joins the group's run where it stands: nothing is prepared again.
    const joined = value(await start(other))
    expect([joined.id, joined.joined]).toEqual([run.id, true])
    const guided = await read(visitor, run.id)
    expect(guided.steps.length).toBe(9)
    expect(guided.file).toMatchObject({ name: 'Aurélie Montclar', userId: J7_SIGNER })
    expect(guided.validated).toBe(false)
    expect(await next(visitor, run.id)).toMatchObject({ ok: false, fields: { step: 'not_done' } })
    const sub = await subscription()
    expect([sub.status, sub.initiatorUserId, await fileStatus()]).toEqual([
      'kyb_in_progress',
      J7_LP,
      'draft',
    ])
    const hugues = await kit.as(J7_LP, 'investor', NOW)
    const id = sub.id
    const file = MONTCLAR.file
    const compliance = await kit.as(user('staff-compliance'), 'backoffice', NOW)
    /** What INV-61's page offers: each section's refusal, as its « Envoyer en revue » reads it. */
    const refusals = async () =>
      Object.fromEntries(
        value(await getEntityFile(kit.db, hugues.rights, id, NOW)).sections.map((s) => [
          s.key,
          s.state === 'open' ? s.sendRefusal : s.state,
        ]),
      )
    // « Détention et contrôle » went at the start (its page, INV-63, is not built). The page
    // offers three more; the tax waits on its answers, signed (INV-65).
    expect(await refusals()).toEqual({
      ownership: 'in_review',
      people: null,
      identity: null,
      tax: 'answers_missing',
      funds_and_account: null,
    })
    for (const section of ['people', 'identity', 'funds_and_account'] as const)
      value(await sendSection(kit.db, hugues, id, section))
    value(await next(visitor, run.id))
    // Step 2, BO-42: the persons the tax form names wait on compliance's graph, its links only.
    expect(await next(visitor, run.id)).toMatchObject({ ok: false, fields: { step: 'not_done' } })
    const waiting = value(await getEntityTax(kit.db, hugues.rights, id, NOW))
    expect(waiting.controlling).toEqual({ state: 'graph_pending' })
    const own = value(await getOwnership(kit.db, compliance.rights, file, NOW))
    // Block 1's links the team declared (D3 v224), a proposal left validated; the legal
    // representatives are block 4's powers.
    const graphLinks = own.links.filter((l) => l.type !== 'legal_representative')
    for (const [i, l] of graphLinks.entries()) {
      value(
        await (l.declared ? acceptLink : validateLink)(kit.db, compliance, file, { linkId: l.id }),
      )
      // One link accepted lists INV-65's persons, not the step's graph: every holding is decided
      // first (the replay after #1255 moved on after the first « Accepter »).
      if (i < graphLinks.length - 1)
        expect(await next(visitor, run.id)).toMatchObject({
          ok: false,
          fields: { step: 'not_done' },
        })
    }
    value(await next(other, run.id))
    // Step 3, INV-65: the example's three answers and signer; the persons' numbers the start gave.
    expect(await next(visitor, run.id)).toMatchObject({ ok: false, fields: { step: 'not_done' } })
    const ready = value(
      await saveEntityTax(kit.db, hugues, id, {
        ...value(await getEntityTax(kit.db, hugues.rights, id, NOW)).answers,
        ...J7_TAX_EXAMPLE,
      }),
    )
    expect(ready.missing).toEqual([{ key: 'confirm' }])
    value(await confirmTaxStatus(kit.db, hugues, id, true))
    value(await sendTaxForm(kit.db, hugues, id, true))
    const asked = value(await requestTaxCode(kit.db, hugues, id, TEST_SECRET))
    const signed = value(
      await signTaxForm(kit.db, hugues, storage, id, { code: asked.code }, TEST_SECRET),
    )
    expect(signed.form.state).toBe('signed')
    expect((await refusals()).tax).toBeNull()
    value(await sendSection(kit.db, hugues, id, 'tax'))
    expect([(await subscription()).status, await fileStatus()]).toEqual([
      'kyb_in_progress',
      'submitted',
    ])
    value(await next(visitor, run.id))
    // Step 4 waits for INV-67: the sections sent are not the commitment.
    expect(await next(visitor, run.id)).toMatchObject({ ok: false, fields: { step: 'not_done' } })
    // INV-67: the amount confirmed, the documents opened, the declarations accepted.
    value(await setCommitmentAmount(kit.db, hugues, id, sub.amount))
    // The simulated fund's rules and the class's key information document, offered to open (a
    // fund that publishes neither would leave « Documents » waiting: the replay after #1255).
    const fund = value(await getFund(kit.db, hugues.rights, MONTCLAR.growthIv))
    const offered = (category: string) =>
      fund.documents.find(
        (d) =>
          d.category === category && (category !== 'kid' || d.shareClassId === sub.shareClassId),
      )
    for (const category of ['regulation', 'kid']) {
      const doc = offered(category)
      expect(doc !== undefined).toBe(true)
      value(
        await openFundDocument(kit.db, hugues, id, {
          category,
          version: doc?.publishedAt ? new Date(doc.publishedAt).toISOString() : (doc?.id ?? ''),
        }),
      )
    }
    value(await acceptDeclarations(kit.db, hugues, id, INSTITUTIONAL_DECLARATION_GROUPS))
    expect(await commitmentMissingOf(kit.db, await subscription())).toEqual([])
    value(await next(other, run.id))
    // Step 5, BO-42 then BO-41: the register's gap, the class, the pieces, the decision.
    value(await startReview(kit.db, compliance, file))
    const owners = value(await getOwnership(kit.db, compliance.rights, file, NOW))
    for (const b of owners.beneficialOwners.filter((b) => b.decision === 'candidate'))
      value(await confirmBeneficialOwner(kit.db, compliance, file, { personId: b.personId }))
    const pow = value(await getPowers(kit.db, compliance.rights, file, NOW))
    for (const s of pow.signatories)
      value(await acceptPower(kit.db, compliance, file, { linkId: s.linkId }))
    for (const gap of await openGaps(kit.db, file))
      value(
        await closeRegisterGap(kit.db, compliance, file, {
          gapId: gap.id,
          outcome: 'explained',
          reason: 'Explained',
        }),
      )
    value(await retainCategory(kit.db, compliance, file, { value: 'retail' }))
    const reqs = await kit.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, file), eq(t.requirement.status, 'in_review')))
    for (const r of reqs) value(await decideRequirement(kit.db, compliance, r.id, 'accept'))
    value(await approveFile(kit.db, compliance, file))
    expect((await subscription()).status).toBe('compliance_approved')
    value(await next(visitor, run.id))
    // INV-68: Hugues signs, then Aurélie, from the mailbox; one signature is not the two.
    for (const signer of [J7_LP, J7_SIGNER]) {
      value(
        await readAndSign(kit.db, await kit.as(signer, 'investor', NOW), id, {
          secret: TEST_SECRET,
          storage,
          action: 'sign_institutional',
        }),
      )
      value(await next(visitor, run.id))
      if (signer === J7_LP) expect((await read(visitor, run.id)).validated).toBe(false)
    }
    expect((await subscription()).status).toBe('signed')
    // BO-22: the middle office accepts the commitment.
    const middle = await kit.as(user('staff-middle-office'), 'backoffice', NOW)
    const lines = value(await getChecks(kit.db, middle.rights, id, NOW)).lines
    // Line 17, the origin of the funds, is one to look at: seen, nothing blocks.
    expect(lines.filter((l) => l.result !== 'ok').map((l) => [l.n, l.result])).toEqual([
      [17, 'look'],
    ])
    value(await seeCheck(kit.db, middle, id, 17, null))
    value(await act(kit.db, middle, id, 'confirm_commitment'))
    expect((await subscription()).status).toBe('commitment_confirmed')
    value(await next(visitor, run.id))
    // The last step, a page: the run ends for the group, then the journey is read.
    value(await moveGuidedRun(kit.db, visitor, run.id, { state: 'ended' }))
    expect(await start(randomUUID())).toMatchObject({ ok: false, current: 'played' })
    const reading = value(await start(randomUUID(), READ))
    expect(reading.entry).toBe(READ)
    // The trail of what the start gave (INV-72): Aurélie's account and both signatory rights.
    const trail = await kit.db
      .select({ action: t.timelineEvent.action, subject: t.timelineEvent.subjectId })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.holderId, MONTCLAR.holder))
    expect(trail.filter((e) => e.action === 'team.right_changed').length).toBe(2)
    const [created] = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, J7_SIGNER),
          eq(t.timelineEvent.action, 'auth.account_created'),
        ),
      )
    expect(created === undefined).toBe(false)
  })

  it('prepares nothing once Corbélie holds an order (a checkpoint restored with it)', async () => {
    await expect(
      kit.db.transaction((tx) => prepareInstitutionalRun(tx, NOW, storage, MAILBOX)),
    ).rejects.toMatchObject({ refusal: { ok: false, current: 'played' } })
  })
})

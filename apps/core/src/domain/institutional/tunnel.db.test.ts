import { and, asc, eq, inArray, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import { seal } from '../auth/secrets'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { memoryStorage } from '../documents/storage'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { readAll, readAndSign } from '../signing/complete'
import { faceIdProof, requestChallenge } from '../signing/face-id'
import { FORM_CATEGORY } from '../signing/form'
import { requestSignatureCode } from '../signing/service'
import { seeAll } from '../subscriptions/checks'
import {
  acceptDeclarations,
  act,
  createInstitutional,
  setCommitmentAmount,
  unconfirmCommitmentAmount,
} from '../subscriptions/service'
import { startLinkTo, TEST_SECRET } from '../test-kit'
import { record, writer } from '../write'
import { INSTITUTIONAL_DECLARATION_GROUPS } from './commitment'
import { openFundDocument } from './documents'
import { getSignatories } from './signatories'
import { getTunnel } from './tunnel'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const rightsOf = (key: string, audience: Audience) =>
  loadRights(conn.db, { sessionId: 'test', userId: user(key), audience })
const as = async (key: string, audience: Audience) => writer(await rightsOf(key, audience))
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const tunnel = async (key: string, audience: Audience, id: string) =>
  value(await getTunnel(conn.db, await rightsOf(key, audience), id))
const summary = async (key: string, audience: Audience, id: string) =>
  value(await getSignatories(conn.db, await rightsOf(key, audience), id))
const GROUP = seedId('organisation', 'lp2-group')
const VIE = seedId('holder', 'lp2-vie')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // INV-03, « Je m'en occupe »: the LP contact prepares the file itself.
  await conn.db.insert(t.accessGrant).values({
    userId: user('lp2-admin'),
    scope: 'client_group',
    clientGroupId: GROUP,
    role: 'preparer',
    startsAt: new Date('2026-01-01'),
  })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

const phases = (x: Awaited<ReturnType<typeof tunnel>>) =>
  x.phases.map((p) => (p.lockedBy ? `${p.state}:${p.lockedBy}` : p.state))

describe('the tunnel of an institutional subscription (investor PRD 10.1, #66)', () => {
  it('follows the phases, asks for the commitment before the signatures, names the contact', async () => {
    const sub = value(
      await createInstitutional(conn.db, await as('staff-sales', 'backoffice'), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
        amount: 1_000_000_000,
      }),
    )
    value(
      await act(
        conn.db,
        await as('staff-sales', 'backoffice'),
        sub.id,
        'invite',
        startLinkTo('contact-institutionnel'),
      ),
    )
    const invited = await tunnel('lp2-admin', 'investor', sub.id)
    expect(phases(invited)).toEqual([
      'current',
      'locked:vehicle',
      'locked:vehicle',
      'locked:file_approval',
      'locked:signatures',
    ])
    expect(invited.entity).toBe(null)
    expect(invited.expected).toEqual({ party: 'you', phase: 'vehicle', items: { vehicle: 1 } })
    expect(invited.contact).toEqual({
      name: 'Grégoire Aubertin-Lesueur',
      role: 'investor_relations',
      position: null,
      email: 'g.aubertin-lesueur@exemple.fr',
      phone: '01 00 00 00 17',
    })

    const lp = () => as('lp2-admin', 'investor')
    value(
      await act(conn.db, await lp(), sub.id, 'select_vehicle', {
        holderId: VIE,
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      }),
    )
    // Vie's file is approved and current: the file phase is done at once.
    value(await act(conn.db, await lp(), sub.id, 'start_kyb'))
    const approved = await tunnel('lp2-admin', 'investor', sub.id)
    expect(approved.status).toBe('compliance_approved')
    expect(approved.entity?.holderId).toBe(VIE)
    expect(phases(approved)).toEqual([
      'done',
      'done',
      'current',
      'locked:commitment',
      'locked:signatures',
    ])
    expect(approved.current).toBe('commitment')
    // #721 point 20: the class, what the reader may do, the category behind the KID, and the
    // source of funds the file declares (none yet), to whoever may fill or sign.
    expect(invited.shareClass).toBe(null)
    expect(approved.shareClass).toEqual({
      id: shareClassId('onevest-scale-up-fund-iv', 'I'),
      code: 'I',
      name: null,
      professionalOnly: expect.any(Boolean),
      aifWaiver: null,
    })
    expect(approved.commitment.can).toEqual({ fill: true, sign: false, frozen: false })
    expect(approved.commitment.category).toBe('professional')
    expect(approved.commitment.sourceOfFunds).toEqual({ origins: [], enteredBy: null })
    const signer = await tunnel('lp2-signatory-1', 'investor', sub.id)
    expect(signer.commitment.can.sign).toBe(true)
    expect(signer.commitment.sourceOfFunds !== undefined).toBe(true)
    const office = await tunnel('staff-compliance', 'backoffice', sub.id)
    expect(office.commitment.can).toEqual({ fill: false, sign: false, frozen: false })
    expect(office.commitment.sourceOfFunds !== undefined).toBe(true)
    // The middle office may fill an order on the back office's side, never this commitment; the
    // sales, who do not read the entity's file, get no source of funds.
    const middle = await tunnel('staff-middle-office', 'backoffice', sub.id)
    expect(middle.commitment.can).toEqual({ fill: false, sign: false, frozen: false })
    const sales = await tunnel('staff-sales', 'backoffice', sub.id)
    expect('sourceOfFunds' in sales.commitment).toBe(false)
    // A reader of the group who may neither fill nor sign: no source of funds, no control.
    const [viewerGrant] = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: user('montclar-nadege'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date('2026-01-01'),
      })
      .returning()
    const viewer = await tunnel('montclar-nadege', 'investor', sub.id)
    expect(viewer.commitment.can).toEqual({ fill: false, sign: false, frozen: false })
    expect('sourceOfFunds' in viewer.commitment).toBe(false)
    await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, viewerGrant?.id as string))
    // INV-66 declared in the entity's current file: its codes, by whom and when.
    const [vieFile] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, VIE), eq(t.investorFile.isCurrent, 'yes')))
    const enteredAt = new Date('2026-12-02T10:00:00Z')
    await conn.db.insert(t.fileBlock).values({
      investorFileId: vieFile?.id as string,
      kind: 'wealth_and_source_of_funds',
      version: 1,
      data: { sourceOfFunds: ['subsidiary_dividends'] },
      source: 'holder',
      enteredBy: user('lp2-admin'),
      createdAt: enteredAt,
    })
    const declared = (await tunnel('lp2-admin', 'investor', sub.id)).commitment.sourceOfFunds
    expect(declared?.origins).toEqual(['subsidiary_dividends'])
    expect(declared?.enteredBy?.at.toISOString()).toBe(enteredAt.toISOString())
    expect(typeof declared?.enteredBy?.name).toBe('string')
    expect(approved.expected).toEqual({
      party: 'you',
      phase: 'commitment',
      items: {
        // Quercine Vie is a professional client: the rules alone, no KID.
        // 1vest's amount first, to confirm (D1 (suite) v11, #721 point 26.1).
        commitment: [
          'amount_confirmation',
          'opened:regulation',
          ...INSTITUTIONAL_DECLARATION_GROUPS.map((g) => `declaration:${g}`),
        ],
      },
    })

    value(
      await openFundDocument(conn.db, await lp(), sub.id, {
        category: 'regulation',
        version: 'scale-up-iv-2026',
      }),
    )
    // The amount 1vest pre-filled, kept by the preparer: the confirmation is recorded once
    // (#721 point 25.6), nothing changes and sales is not told again.
    const amountLines = async () =>
      (
        await conn.db
          .select({ action: t.timelineEvent.action, after: t.timelineEvent.after })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectId, sub.id),
              inArray(t.timelineEvent.action, [
                'subscription.amount_set',
                'subscription.amount_confirmed',
                'subscription.amount_unconfirmed',
              ]),
            ),
          )
          .orderBy(asc(t.timelineEvent.seq))
      ).map((l) => [l.action, l.after])
    // #721 point 26: 1vest's amount and who prepares the commitment, who alone confirms it.
    expect(approved.commitment.amountByOnevest).toBe(1_000_000_000)
    expect(approved.commitment.preparer).toMatchObject({ you: true })
    expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).commitment.preparer?.you).toBe(
      false,
    )
    const missingNow = async () =>
      (await tunnel('lp2-admin', 'investor', sub.id)).commitment.missing
    // The class's minimum moved above 1vest's amount (core, 8 December 2026): confirming that
    // amount skips the minimum, any other amount is still held to it.
    const classI = shareClassId('onevest-scale-up-fund-iv', 'I')
    const [was] = await conn.db.select().from(t.shareClass).where(eq(t.shareClass.id, classI))
    await conn.db
      .update(t.shareClass)
      .set({ minimumAmount: 2_000_000_000, minimumUnits: null })
      .where(eq(t.shareClass.id, classI))
    expect(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_500_000_000)).toMatchObject({
      ok: false,
      status: 400,
      fields: { amount: 'below_minimum' },
    })
    expect(
      value(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_000_000_000)).amount,
    ).toBe(1_000_000_000)
    await conn.db
      .update(t.shareClass)
      .set({ minimumAmount: was?.minimumAmount ?? null, minimumUnits: was?.minimumUnits ?? null })
      .where(eq(t.shareClass.id, classI))
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_000_000_000))
    expect(await amountLines()).toEqual([
      ['subscription.amount_confirmed', { amount: 1_000_000_000 }],
    ])
    expect((await missingNow()).includes('amount_confirmation')).toBe(false)
    const confirmedBy = async () =>
      (await summary('lp2-admin', 'investor', sub.id)).engagement.amountConfirmedBy
    expect((await confirmedBy()) !== null).toBe(true)
    // Neither the back office nor a session on behalf withdraws the team's confirmation.
    expect(
      await unconfirmCommitmentAmount(
        conn.db,
        await as('staff-middle-office', 'backoffice'),
        sub.id,
      ),
    ).toMatchObject({ ok: false, status: 403 })
    // Unticked: asked again, no one named as confirming; unticking twice writes once; a viewer
    // may not.
    value(await unconfirmCommitmentAmount(conn.db, await lp(), sub.id))
    value(await unconfirmCommitmentAmount(conn.db, await lp(), sub.id))
    expect((await missingNow()).includes('amount_confirmation')).toBe(true)
    expect(await confirmedBy()).toBe(null)
    // A viewer of the same group reads the order but may not withdraw (subscription.fill).
    const [reading] = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: user('montclar-nadege'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date('2026-01-01'),
      })
      .returning()
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_000_000_000))
    expect(
      await unconfirmCommitmentAmount(conn.db, await as('montclar-nadege', 'investor'), sub.id),
    ).toMatchObject({ ok: false, status: 403 })
    expect((await missingNow()).includes('amount_confirmation')).toBe(false)
    await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, reading?.id as string))
    value(await unconfirmCommitmentAmount(conn.db, await lp(), sub.id))
    // Changed, nothing to confirm; back to exactly 1vest's, the box comes back unticked.
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_200_000_000))
    expect((await missingNow()).includes('amount_confirmation')).toBe(false)
    expect((await tunnel('lp2-admin', 'investor', sub.id)).commitment.amountByOnevest).toBe(
      1_000_000_000,
    )
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_000_000_000))
    expect((await missingNow()).includes('amount_confirmation')).toBe(true)
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_000_000_000))
    expect((await missingNow()).includes('amount_confirmation')).toBe(false)
    expect((await amountLines()).map(([a]) => a)).toEqual([
      'subscription.amount_confirmed',
      'subscription.amount_unconfirmed',
      'subscription.amount_confirmed',
      'subscription.amount_unconfirmed',
      'subscription.amount_set',
      'subscription.amount_set',
      'subscription.amount_confirmed',
    ])
    // The preparer accepts the declarations: the commitment is complete, phase 4 opens.
    value(await acceptDeclarations(conn.db, await lp(), sub.id, INSTITUTIONAL_DECLARATION_GROUPS))
    const ready = await tunnel('lp2-signatory-1', 'investor', sub.id)
    expect(ready.commitment).toMatchObject({ complete: true, missing: [] })
    expect(phases(ready)).toEqual(['done', 'done', 'done', 'current', 'locked:signatures'])
    // INV-68: the signatory reads before signing; the declarations were accepted for the entity
    // by the preparer, and signing confirms them (D1 v248, #721 point 22): nothing to accept.
    expect(ready.expected).toMatchObject({
      party: 'you',
      phase: 'signatures',
      items: { signature: 1 },
    })
    const items = ready.expected.party === 'you' ? ready.expected.items : {}
    expect('declarations' in items).toBe(false)
    const toRead = ready.expected.party === 'you' ? ready.expected.items.toRead : undefined
    expect((toRead ?? 0) > 0).toBe(true)
    // The preparer, who does not sign, reads who is expected: the two signatories, by name.
    const preparer = await tunnel('lp2-admin', 'investor', sub.id)
    expect(preparer.expected).toMatchObject({ party: 'colleague', phase: 'signatures' })
    const names = preparer.expected.party === 'colleague' ? preparer.expected.names : []
    expect(names.length).toBe(2)

    // A restricted entity file suspends the signatures (#721 point 25.2): nobody is asked to
    // sign and the signature is not offered, though the signatory still reads the commitment.
    const [vieCurrent] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, VIE), eq(t.investorFile.isCurrent, 'yes')))
    const fileStatus = (status: 'restricted' | 'rejected' | 'approved') =>
      conn.db
        .update(t.investorFile)
        .set({ status })
        .where(eq(t.investorFile.id, vieCurrent?.id as string))
    await fileStatus('restricted')
    const suspended = await tunnel('lp2-signatory-1', 'investor', sub.id)
    expect(suspended.expected).toEqual({ party: 'none', suspended: 'file_restricted' })
    // The preparer, who does not sign, is not told to wait for signatures either.
    expect((await tunnel('lp2-admin', 'investor', sub.id)).expected).toEqual({
      party: 'none',
      suspended: 'file_restricted',
    })
    expect(suspended.commitment.can.sign).toBe(false)
    expect(suspended.commitment.sourceOfFunds?.origins).toEqual(['subsidiary_dividends'])
    // A file 1vest refused takes no signature (#981): not offered, nobody asked, refused.
    await fileStatus('rejected')
    // The decision's line (#1009): INV-68 prints its day.
    await conn.db.insert(t.timelineEvent).values({
      subjectType: 'investor_file',
      subjectId: vieCurrent?.id as string,
      holderId: VIE,
      actorUserId: user('staff-compliance'),
      source: 'in_app',
      action: 'file.rejected',
      occurredAt: new Date('2026-12-17T10:00:00Z'),
    })
    const refused = await tunnel('lp2-signatory-1', 'investor', sub.id)
    expect(refused.commitment.can.sign).toBe(false)
    // Nobody to act, and why (#1009): the refusal and the day of its line.
    expect(refused.expected).toEqual({
      party: 'none',
      suspended: 'file_rejected',
      rejectedAt: '2026-12-17T10:00:00.000Z',
    })
    expect(
      await readAndSign(conn.db, await as('lp2-signatory-1', 'investor'), sub.id, {
        secret: TEST_SECRET,
        storage: memoryStorage(),
        action: 'sign_institutional',
      }),
    ).toMatchObject({ ok: false, status: 409, current: 'file_rejected' })
    // The action itself too, by Face ID, which asks for no code.
    const key = Buffer.alloc(32, 'f').toString('base64url')
    const [phone] = await conn.db
      .insert(t.device)
      .values({
        userId: user('lp2-signatory-1'),
        platform: 'ios',
        biometricsEnabled: true,
        signingKey: seal(TEST_SECRET, { k: key }),
      })
      .returning({ id: t.device.id })
    const lpSigner = await as('lp2-signatory-1', 'investor')
    const asked = await requestChallenge(
      conn.db,
      lpSigner,
      phone?.id as string,
      { purpose: 'sign', subscriptionId: sub.id },
      TEST_SECRET,
    )
    if (!asked.ok) throw new Error(JSON.stringify(asked))
    expect(
      await act(conn.db, lpSigner, sub.id, 'sign_institutional', {
        method: 'face_id',
        deviceId: phone?.id as string,
        challenge: asked.value.challenge,
        proof: faceIdProof(key, asked.value.message),
        secret: TEST_SECRET,
      }),
    ).toMatchObject({ ok: false, status: 409, current: 'file_rejected' })
    await conn.db
      .update(t.device)
      .set({ revokedAt: new Date() })
      .where(eq(t.device.id, phone?.id as string))
    await fileStatus('approved')
    expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).commitment.can.sign).toBe(true)

    const storage = memoryStorage()
    // #721 point 26: a code sent, then the amount unticked before any signature; the code no
    // longer signs, the commitment is asked again.
    const first = await as('lp2-signatory-1', 'investor')
    value(await readAll(conn.db, first, sub.id))
    const code = value(await requestSignatureCode(conn.db, first, sub.id, 'sign', TEST_SECRET)).code
    value(await unconfirmCommitmentAmount(conn.db, await lp(), sub.id))
    expect(
      await act(conn.db, first, sub.id, 'sign_institutional', {
        method: 'email_code',
        code,
        secret: TEST_SECRET,
        storage,
      }),
    ).toMatchObject({ ok: false, status: 409, gate: 'commitment' })
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_000_000_000))
    for (const key of ['lp2-signatory-1', 'lp2-signatory-2']) {
      value(
        await readAndSign(conn.db, await as(key, 'investor'), sub.id, {
          secret: TEST_SECRET,
          storage,
          action: 'sign_institutional',
        }),
      )
      if (key === 'lp2-signatory-1') {
        // INV-68's summary (#721 point 21): the rule, each signatory with their state, how and
        // when they signed; the declarations accepted for the entity by the preparer.
        const half = await summary('lp2-signatory-2', 'investor', sub.id)
        expect(half.rule).toEqual({ needed: 2, done: 1 })
        // …and its declarations: none is accepted again once a signature is given.
        expect(await acceptDeclarations(conn.db, await lp(), sub.id, ['risks'])).toMatchObject({
          ok: false,
          status: 409,
          gate: 'signatures',
        })
        // The first signature froze the commitment, the order still `compliance_approved`.
        expect((await tunnel('lp2-admin', 'investor', sub.id)).commitment.can.frozen).toBe(true)
        expect(half.signers.map((x) => x.civility).sort()).toEqual(['M.', 'Mme'])
        // The entity file's summary, each part with its origin (Vie's file, as seeded).
        expect(half.fileSummary?.tax.kind).toBe('financial')
        expect(half.fileSummary?.account.iban?.startsWith('FR00')).toBe(true)
        expect(half.fileSummary?.identity.origin.kind).toBe('person')
        expect(half.fileSummary?.control).toMatchObject({ beneficialOwners: 0, dismembered: false })
        // A viewer of the group reads the summary, never the file's content (group-reads ADR).
        const [viewing] = await conn.db
          .insert(t.accessGrant)
          .values({
            userId: user('montclar-nadege'),
            scope: 'client_group',
            clientGroupId: GROUP,
            role: 'viewer',
            startsAt: new Date('2026-01-01'),
          })
          .returning()
        const seen = await summary('montclar-nadege', 'investor', sub.id)
        expect('fileSummary' in seen).toBe(false)
        expect(seen.rule).toEqual({ needed: 2, done: 1 })
        await conn.db.delete(t.accessGrant).where(eq(t.accessGrant.id, viewing?.id as string))
        expect(half.signers.map((x) => [x.state, x.you, x.method])).toEqual(
          expect.arrayContaining([
            ['signed', false, 'email_code'],
            ['to_sign', true, null],
          ]),
        )
        expect(half.signers.length).toBe(2)
        const [preparer] = await conn.db
          .select({ name: t.appUser.displayName })
          .from(t.appUser)
          .where(eq(t.appUser.id, user('lp2-admin')))
        expect(half.engagement.declarationsAcceptedBy).toEqual({ name: preparer?.name, you: false })
        expect(half.engagement.amountConfirmedBy?.name).toBe(preparer?.name)
        // Once a signature is given, the amount is no longer confirmed either.
        expect(await setCommitmentAmount(conn.db, await lp(), sub.id, 1_000_000_000)).toMatchObject(
          { ok: false, status: 409, gate: 'signatures' },
        )
        // Nor withdrawn (#721 point 26).
        expect(await unconfirmCommitmentAmount(conn.db, await lp(), sub.id)).toMatchObject({
          ok: false,
          status: 409,
          gate: 'signatures',
        })
        // An order signed in part before the confirmation existed (its last line not one): the
        // signature froze the commitment, nothing is asked of it and the next signatory signs.
        const team = await lp()
        await conn.db.transaction((tx) =>
          record(tx, team, {
            subjectType: 'subscription',
            subjectId: sub.id,
            holderId: VIE,
            action: 'subscription.amount_unconfirmed',
            after: { amount: 1_000_000_000 },
          }),
        )
        expect(
          (await tunnel('lp2-admin', 'investor', sub.id)).commitment.missing.includes(
            'amount_confirmation',
          ),
        ).toBe(false)
        expect(half.signedForm).toBe(null)
        expect(half.acceptance).toBe(null)
        expect(half.fileSummary?.people.joint).toBe(true)
        expect(half.fileSummary?.approvedAt instanceof Date).toBe(true)
        // Another group's member reads nothing of it.
        expect(
          (await getSignatories(conn.db, await rightsOf('montclar-hugues', 'investor'), sub.id)).ok,
        ).toBe(false)
        // One signature of two: the line names the one left, never the one who signed.
        const [second] = await conn.db
          .select({ name: t.appUser.displayName })
          .from(t.appUser)
          .where(eq(t.appUser.id, user('lp2-signatory-2')))
        expect((await tunnel('lp2-admin', 'investor', sub.id)).expected).toMatchObject({
          party: 'colleague',
          phase: 'signatures',
          names: [second?.name],
        })
      }
    }
    const signed = await tunnel('lp2-admin', 'investor', sub.id)
    // The first signature froze the commitment (#721 point 20.1).
    expect(signed.commitment.can.frozen).toBe(true)
    // Signed, the commitment is no longer open: nothing to withdraw (#721 point 26).
    expect(await unconfirmCommitmentAmount(conn.db, await lp(), sub.id)).toMatchObject({
      ok: false,
      status: 409,
      error: 'wrong_status',
    })
    expect(phases(signed)).toEqual(['done', 'done', 'done', 'done', 'waiting'])
    expect(signed.current).toBe('acceptance')
    expect(signed.expected).toMatchObject({
      party: 'onevest',
      phase: 'acceptance',
      team: 'middle_office',
    })
    const done = await summary('lp2-admin', 'investor', sub.id)
    expect(done.rule).toEqual({ needed: 2, done: 2 })
    expect(done.signers.every((x) => x.state === 'signed')).toBe(true)
    expect(done.signedForm?.documentId !== undefined).toBe(true)
    expect(done.acceptance?.confirmedAt).toBe(null)
    expect(done.acceptance?.since instanceof Date).toBe(true)
    value(await seeAll(conn.db, await as('staff-middle-office', 'backoffice'), sub.id))
    value(
      await act(
        conn.db,
        await as('staff-middle-office', 'backoffice'),
        sub.id,
        'confirm_commitment',
      ),
    )
    const confirmed = await tunnel('staff-middle-office', 'backoffice', sub.id)
    const after = await summary('staff-middle-office', 'backoffice', sub.id)
    expect(after.acceptance?.confirmedAt instanceof Date).toBe(true)
    expect([confirmed.current, confirmed.expected]).toEqual([null, { party: 'none' }])
    // The staff read the tunnel, never the contact field.
    expect('contact' in confirmed).toBe(false)
  })

  it('names who holds the file while compliance reviews it (kyb_in_progress)', async () => {
    const sales = () => as('staff-sales', 'backoffice')
    const lp = () => as('lp2-admin', 'investor')
    const sub = value(
      await createInstitutional(conn.db, await sales(), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
        amount: 500_000_000,
      }),
    )
    value(
      await act(conn.db, await sales(), sub.id, 'invite', startLinkTo('contact-institutionnel')),
    )
    value(
      await act(conn.db, await lp(), sub.id, 'select_vehicle', {
        holderId: VIE,
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      }),
    )
    value(
      await openFundDocument(conn.db, await lp(), sub.id, {
        category: 'regulation',
        version: 'v1',
      }),
    )
    value(await acceptDeclarations(conn.db, await lp(), sub.id, INSTITUTIONAL_DECLARATION_GROUPS))
    // 1vest's amount confirmed by the team (#721 point 26): the commitment is complete.
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 500_000_000))
    // The file under review, one item asked of the first signatory (a test's shortcut to the state).
    await conn.db
      .update(t.subscription)
      .set({ status: 'kyb_in_progress' })
      .where(eq(t.subscription.id, sub.id))
    const [req] = await conn.db
      .insert(t.requirement)
      .values({
        subscriptionId: sub.id,
        kind: 'proof_of_address',
        addresseeUserId: user('lp2-signatory-1'),
      })
      .returning()
    const [signatory] = await conn.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, user('lp2-signatory-1')))

    expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).expected).toEqual({
      party: 'you',
      phase: 'entity_file',
      items: { toProvide: 1 },
    })
    expect((await tunnel('lp2-admin', 'investor', sub.id)).expected).toMatchObject({
      party: 'colleague',
      phase: 'entity_file',
      names: [signatory?.name],
    })

    // A link of the graph proposed: those who prepare validate it.
    const [holder] = await conn.db
      .select({ organisationId: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, VIE))
    const [person] = await conn.db.select({ id: t.person.id }).from(t.person).limit(1)
    const before = (await tunnel('lp2-admin', 'investor', sub.id)).expected
    const [someone] = await conn.db.select({ id: t.appUser.id }).from(t.appUser).limit(1)
    // What the team set aside (INV-63) asks nothing: a proposal discarded, nor one above an
    // entity whose link the team removed.
    const [above] = await conn.db
      .insert(t.organisation)
      .values({ kind: 'legal_entity', legalName: 'Holding Retirée Démo' })
      .returning({ id: t.organisation.id })
    const aside = await conn.db
      .insert(t.relationship)
      .values([
        {
          fromPersonId: person?.id,
          toOrganisationId: holder?.organisationId,
          type: 'owns_capital',
          percentageBp: 1000,
          proposedBy: 'reading',
          removedAt: new Date(),
        },
        {
          fromOrganisationId: above?.id,
          toOrganisationId: holder?.organisationId,
          type: 'owns_capital',
          percentageBp: 2000,
          status: 'declared',
          proposedBy: 'client',
          declaredBy: someone?.id,
          declaredAt: new Date(),
          removedAt: new Date(),
        },
        {
          fromPersonId: person?.id,
          toOrganisationId: above?.id,
          type: 'owns_capital',
          percentageBp: 5000,
          proposedBy: 'reading',
        },
      ])
      .returning({ id: t.relationship.id })
    expect((await tunnel('lp2-admin', 'investor', sub.id)).expected).toEqual(before)
    await conn.db.delete(t.relationship).where(
      inArray(
        t.relationship.id,
        aside.map((r) => r.id),
      ),
    )
    await conn.db.delete(t.organisation).where(eq(t.organisation.id, above?.id as string))
    const [link] = await conn.db
      .insert(t.relationship)
      .values({
        fromPersonId: person?.id,
        toOrganisationId: holder?.organisationId,
        type: 'authorised_signatory',
      })
      .returning()
    expect((await tunnel('lp2-admin', 'investor', sub.id)).expected).toEqual({
      party: 'you',
      phase: 'entity_file',
      items: { linksToValidate: 1 },
    })
    await conn.db.delete(t.relationship).where(eq(t.relationship.id, link?.id as string))

    // The item refused: to replace.
    await conn.db
      .update(t.requirement)
      .set({ status: 'rejected', rejectionReason: 'Illisible' })
      .where(eq(t.requirement.id, req?.id as string))
    expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).expected).toEqual({
      party: 'you',
      phase: 'entity_file',
      items: { toReplace: 1 },
    })

    // Nothing left to the team: compliance reviews.
    await conn.db
      .update(t.requirement)
      .set({ status: 'received' })
      .where(eq(t.requirement.id, req?.id as string))
    expect((await tunnel('lp2-admin', 'investor', sub.id)).expected).toMatchObject({
      party: 'onevest',
      phase: 'entity_file',
      team: 'compliance',
    })
  })

  it('suspends the signatures of a restricted file and names who updates it; reads a paper form (#721 point 26)', async () => {
    const sales = () => as('staff-sales', 'backoffice')
    const lp = () => as('lp2-admin', 'investor')
    const sub = value(
      await createInstitutional(conn.db, await sales(), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
        amount: 500_000_000,
      }),
    )
    value(
      await act(conn.db, await sales(), sub.id, 'invite', startLinkTo('contact-institutionnel')),
    )
    value(
      await act(conn.db, await lp(), sub.id, 'select_vehicle', {
        holderId: VIE,
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      }),
    )
    value(
      await openFundDocument(conn.db, await lp(), sub.id, {
        category: 'regulation',
        version: 'v1',
      }),
    )
    value(await acceptDeclarations(conn.db, await lp(), sub.id, INSTITUTIONAL_DECLARATION_GROUPS))
    value(await setCommitmentAmount(conn.db, await lp(), sub.id, 500_000_000))
    // Phase 4 open (a test's shortcut to the state).
    await conn.db
      .update(t.subscription)
      .set({ status: 'compliance_approved' })
      .where(eq(t.subscription.id, sub.id))
    expect((await summary('lp2-admin', 'investor', sub.id)).suspended).toBe(null)
    const [file] = await conn.db
      .select({ id: t.investorFile.id, status: t.investorFile.status })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, VIE), eq(t.investorFile.isCurrent, 'yes')))
    try {
      await conn.db
        .update(t.investorFile)
        .set({ status: 'restricted' })
        .where(eq(t.investorFile.id, file?.id as string))
      // The preparer reads « votre mise à jour »; a signatory, the preparer's name. An
      // administrator who does not prepare it is never named (#643).
      expect((await summary('lp2-admin', 'investor', sub.id)).suspended).toEqual({
        reason: 'file_restricted',
        updateBy: { name: 'Hugo Castagné', you: true },
      })
      expect((await summary('lp2-signatory-1', 'investor', sub.id)).suspended).toEqual({
        reason: 'file_restricted',
        updateBy: { name: 'Hugo Castagné', you: false },
      })
      // A preparer on the order alone (an outside adviser) does not update the entity's file.
      await conn.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(t.accessGrant.userId, user('lp2-admin')),
            eq(t.accessGrant.role, 'preparer'),
            eq(t.accessGrant.clientGroupId, GROUP),
            isNull(t.accessGrant.revokedAt),
          ),
        )
      const [outside] = await conn.db
        .insert(t.accessGrant)
        .values({
          userId: user('lp2-signatory-2'),
          scope: 'subscription',
          subscriptionId: sub.id,
          role: 'preparer',
          startsAt: new Date(Date.now() - 60_000),
        })
        .returning({ id: t.accessGrant.id })
      try {
        expect((await summary('lp2-signatory-1', 'investor', sub.id)).suspended).toEqual({
          reason: 'file_restricted',
          updateBy: null,
        })
      } finally {
        await conn.db
          .update(t.accessGrant)
          .set({ revokedAt: new Date() })
          .where(eq(t.accessGrant.id, outside?.id as string))
        await conn.db.insert(t.accessGrant).values({
          userId: user('lp2-admin'),
          scope: 'client_group',
          clientGroupId: GROUP,
          role: 'preparer',
          startsAt: new Date('2026-01-01'),
        })
      }
    } finally {
      await conn.db
        .update(t.investorFile)
        .set({ status: file?.status })
        .where(eq(t.investorFile.id, file?.id as string))
    }
    // A form signed on paper on 15 December, received and recorded on the 17th: every signer
    // reads it as signed on paper that day, the day and the deposit apart.
    const signedAt = new Date('2026-12-15T09:00:00Z')
    const depositedAt = new Date('2026-12-17T14:00:00Z')
    await conn.db.insert(t.signature).values({
      subscriptionId: sub.id,
      subject: FORM_CATEGORY,
      signatoryUserId: null,
      method: 'offline_paper',
      documentFingerprint: 'test',
      recordedBy: user('staff-middle-office'),
      signedAt,
      createdAt: depositedAt,
    })
    const read = await summary('lp2-signatory-1', 'investor', sub.id)
    expect(read.paper).toEqual({ signedAt, signedOn: '2026-12-15', depositedAt })
    // The receipt the back office gave (`record_offline_signature` keeps it as the order's
    // `signed_at`) wins over the day it was entered.
    const receivedAt = new Date('2026-12-16T15:00:00Z')
    await conn.db
      .update(t.subscription)
      .set({ signedAt: receivedAt })
      .where(eq(t.subscription.id, sub.id))
    expect((await summary('lp2-signatory-1', 'investor', sub.id)).paper?.depositedAt).toEqual(
      receivedAt,
    )
    expect(read.signers.length > 0).toBe(true)
    expect(
      read.signers.every(
        (s) => s.state === 'signed' && s.onPaper && s.signedAt?.getTime() === signedAt.getTime(),
      ),
    ).toBe(true)
  })

  it('opens the fund documents for the team only, and holds a paper signature to the commitment', async () => {
    const sales = () => as('staff-sales', 'backoffice')
    const lp = () => as('lp2-admin', 'investor')
    const sub = value(
      await createInstitutional(conn.db, await sales(), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
        amount: 500_000_000,
      }),
    )
    value(
      await act(conn.db, await sales(), sub.id, 'invite', startLinkTo('contact-institutionnel')),
    )
    const rules = { category: 'regulation', version: 'v1' }
    // Before the vehicle, phase 3 is not open.
    expect(await openFundDocument(conn.db, await lp(), sub.id, rules)).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
    value(
      await act(conn.db, await lp(), sub.id, 'select_vehicle', {
        holderId: VIE,
        shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      }),
    )
    value(await act(conn.db, await lp(), sub.id, 'start_kyb'))
    // A person of the team only: never the staff, nor a document the fund does not have.
    // The middle office fills an order on behalf (7.4), never opens the fund's documents for the LP.
    for (const staff of ['staff-sales', 'staff-middle-office']) {
      expect(
        await openFundDocument(conn.db, await as(staff, 'backoffice'), sub.id, rules),
      ).toMatchObject({ status: 403 })
    }
    expect(
      await openFundDocument(conn.db, await lp(), sub.id, {
        category: 'prospectus',
        version: 'v1',
      }),
    ).toMatchObject({ status: 400, fields: { category: 'regulation|kid' } })
    expect(
      await openFundDocument(conn.db, await lp(), sub.id, { category: 'regulation', version: ' ' }),
    ).toMatchObject({ status: 400, fields: { version: 'required' } })
    // #66: a paper signature waits for the commitment as the online ones do.
    const [scan] = await conn.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.holderId, VIE))
      .limit(1)
    expect(
      await act(
        conn.db,
        await as('staff-middle-office', 'backoffice'),
        sub.id,
        'record_offline_signature',
        {
          documentId: scan?.id,
          reason: 'Bulletin reçu par courrier',
        },
      ),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'commitment' })
    const opened = value(await openFundDocument(conn.db, await lp(), sub.id, rules))
    expect(opened.answers.fundDocumentsOpened).toMatchObject({
      regulation: { version: 'v1', userId: user('lp2-admin') },
    })
    // The amount is 1vest's to set (Salesforce or BO-23): the team waits, it is never asked.
    value(await acceptDeclarations(conn.db, await lp(), sub.id, INSTITUTIONAL_DECLARATION_GROUPS))
    await conn.db.update(t.subscription).set({ amount: null }).where(eq(t.subscription.id, sub.id))
    const noAmount = await tunnel('lp2-admin', 'investor', sub.id)
    expect([noAmount.commitment.missing, noAmount.expected]).toMatchObject([
      ['amount'],
      { party: 'onevest', phase: 'commitment', team: 'sales' },
    ])
  })

  it("names the team's administrators to a member of the group only (#721 point 8)", async () => {
    const sub = value(
      await createInstitutional(conn.db, await as('staff-sales', 'backoffice'), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
      }),
    )
    const hugo = { name: 'Hugo Castagné', civility: 'M.' }
    // The reader is marked; another member of the group reads the same list, unmarked. Names
    // only: no address, no account id.
    expect((await tunnel('lp2-admin', 'investor', sub.id)).administrators).toEqual([
      { ...hugo, you: true },
    ])
    const viewer = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: user('lp2-signatory-1'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'viewer',
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).administrators).toEqual([
      { ...hugo, you: false },
    ])
    await conn.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.id, viewer[0]?.id as string))
    // A member by a grant on one of the group's entities, once the order is that entity's.
    await conn.db.update(t.subscription).set({ holderId: VIE }).where(eq(t.subscription.id, sub.id))
    expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).administrators).toEqual([
      { ...hugo, you: false },
    ])
    // Never in the back office's read: the key is left out.
    expect('administrators' in (await tunnel('staff-sales', 'backoffice', sub.id))).toBe(false)
    // Even a back-office session that held a grant on the group: the investor's read only.
    const staff = await rightsOf('staff-sales', 'backoffice')
    const granted = {
      ...staff,
      grants: [{ scope: 'client_group' as const, targetId: GROUP, role: 'viewer' as const }],
    }
    expect('administrators' in value(await getTunnel(conn.db, granted, sub.id))).toBe(false)
    // An outside adviser reads the order through one subscription: not a member, the key left out.
    const outside = await conn.db
      .insert(t.accessGrant)
      .values([
        {
          userId: user('client-1'),
          scope: 'subscription',
          subscriptionId: sub.id,
          role: 'preparer',
          startsAt: new Date(Date.now() - 60_000),
        },
        // A member of another group is not a member of this one.
        {
          userId: user('client-1'),
          scope: 'client_group',
          clientGroupId: seedId('organisation', 'lp3-group'),
          role: 'viewer',
          startsAt: new Date(Date.now() - 60_000),
        },
      ])
      .returning({ id: t.accessGrant.id })
    expect('administrators' in (await tunnel('client-1', 'investor', sub.id))).toBe(false)
    await conn.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(
        inArray(
          t.accessGrant.id,
          outside.map((g) => g.id),
        ),
      )
    // Revoked, ended, not yet started, and another role: left out. A second grant of the same
    // person: listed once. A later administrator: after the first.
    const past = new Date(Date.now() - 60_000)
    const added = await conn.db
      .insert(t.accessGrant)
      .values([
        {
          userId: user('lp2-signatory-2'),
          scope: 'client_group',
          clientGroupId: GROUP,
          role: 'team_admin',
          startsAt: past,
          revokedAt: new Date(),
        },
        {
          userId: user('lp2-signatory-2'),
          scope: 'client_group',
          clientGroupId: GROUP,
          role: 'team_admin',
          startsAt: new Date('2026-01-01'),
          endsAt: past,
        },
        {
          userId: user('lp2-signatory-2'),
          scope: 'client_group',
          clientGroupId: GROUP,
          role: 'team_admin',
          startsAt: new Date(Date.now() + 86_400_000),
        },
        {
          userId: user('lp2-signatory-2'),
          scope: 'client_group',
          clientGroupId: GROUP,
          role: 'viewer',
          startsAt: past,
        },
        {
          userId: user('lp2-admin'),
          scope: 'client_group',
          clientGroupId: GROUP,
          role: 'team_admin',
          startsAt: past,
        },
      ])
      .returning({ id: t.accessGrant.id })
    expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).administrators).toEqual([
      { ...hugo, you: false },
    ])
    const later = await conn.db
      .insert(t.accessGrant)
      .values({
        userId: user('lp2-signatory-1'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'team_admin',
        // Created after the seed's but starting before it: ordered by grant date (`createdAt`).
        startsAt: new Date('2025-01-01'),
      })
      .returning({ id: t.accessGrant.id })
    expect(
      (await tunnel('lp2-admin', 'investor', sub.id)).administrators?.map((a) => [a.name, a.you]),
    ).toEqual([
      ['Hugo Castagné', true],
      ['Élodie Marchetti', false],
    ])
    for (const { id } of [...added, ...later]) {
      await conn.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date() })
        .where(eq(t.accessGrant.id, id))
    }
    // A team with no administrator: an empty list, not an absent one.
    const seeded = and(
      eq(t.accessGrant.userId, user('lp2-admin')),
      eq(t.accessGrant.clientGroupId, GROUP),
      eq(t.accessGrant.role, 'team_admin'),
    )
    const [before] = await conn.db
      .select({ revokedAt: t.accessGrant.revokedAt })
      .from(t.accessGrant)
      .where(and(seeded, eq(t.accessGrant.id, seedId('access_grant', 'lp2-admin'))))
    await conn.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.id, seedId('access_grant', 'lp2-admin')))
    try {
      expect((await tunnel('lp2-signatory-1', 'investor', sub.id)).administrators).toEqual([])
    } finally {
      await conn.db
        .update(t.accessGrant)
        .set({ revokedAt: before?.revokedAt ?? null })
        .where(eq(t.accessGrant.id, seedId('access_grant', 'lp2-admin')))
    }
  })

  it('answers 404 to a retail order and to a session that does not read the subscription', async () => {
    const [retail] = await conn.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.channel, 'advised'))
      .limit(1)
    expect(
      await getTunnel(conn.db, await rightsOf('staff-sales', 'backoffice'), retail?.id as string),
    ).toMatchObject({ status: 404 })
    // Retail: no confirmation to withdraw, refused (#721 point 26).
    const [own] = await conn.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(
        and(
          eq(t.subscription.channel, 'advised'),
          eq(t.subscription.holderId, seedId('holder', 'client-1')),
        ),
      )
      .limit(1)
    expect(
      await unconfirmCommitmentAmount(conn.db, await as('client-1', 'investor'), own?.id as string),
    ).toMatchObject({ ok: false, status: 403 })
    const sub = value(
      await createInstitutional(conn.db, await as('staff-sales', 'backoffice'), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
      }),
    )
    expect(await getTunnel(conn.db, await rightsOf('client-1', 'investor'), sub.id)).toMatchObject({
      status: 404,
    })
    expect(await getTunnel(conn.db, await rightsOf('adviser', 'partner'), sub.id)).toMatchObject({
      status: 404,
    })
    // The tunnel is the investor's and the staff's: a member of the team read as another
    // audience is answered 404.
    expect(await getTunnel(conn.db, await rightsOf('lp2-admin', 'partner'), sub.id)).toMatchObject({
      status: 404,
    })
  })
})

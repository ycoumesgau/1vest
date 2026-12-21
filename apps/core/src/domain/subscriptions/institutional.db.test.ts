import { randomUUID } from 'node:crypto'
import { and, desc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import { seal } from '../auth/secrets'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { memoryStorage } from '../documents/storage'
import { SHAREABLE_REASONS_DEFAULT } from '../files/refusal-texts'
import { type ScreeningProvider, ScreeningUnavailable } from '../files/screening'
import { relaunchScreening, scheduledScreening } from '../files/screening-monitor'
import { decideHit, rejectFile } from '../files/service'
import {
  INSTITUTIONAL_DECLARATION_GROUPS,
  INSTITUTIONAL_DECLARATIONS_VERSION,
} from '../institutional/commitment'
import { openFundDocument } from '../institutional/documents'
import { getSignatories } from '../institutional/signatories'
import { getTunnel } from '../institutional/tunnel'
import type { Outcome } from '../outcome'
import { getSubscription } from '../reads'
import { getScreeningRuns } from '../reads/screening'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { readAll, readAndSign } from '../signing/complete'
import { faceIdProof, requestChallenge } from '../signing/face-id'
import {
  CODES_PER_ORDER_PER_HOUR,
  checkConfirmation,
  getReadings,
  requestSignatureCode,
} from '../signing/service'
import { startLinkTo, TEST_SECRET } from '../test-kit'
import { writer } from '../write'
import { amountLimits } from './amount-limits'
import { getChecks, seeAll, seeCheck } from './checks'
import {
  acceptDeclarations,
  act,
  availableActions,
  createInstitutional,
  DECLARATION_GROUPS,
  setCommitmentAmount,
} from './service'

const env = { DEMO_MAILBOX: 'demo.mailbox@example.test' }
let database: Awaited<ReturnType<typeof createEmptyDatabase>>
let conn: ReturnType<typeof connect>

const user = (key: string) => seedId('user', key)
const as = async (key: string, audience: Audience) =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: user(key), audience }))
const storage = memoryStorage()
/** Whether `availableActions` offers « Annuler » to this session now (#897). */
const offersCancel = async (key: string, audience: Audience, id: string) => {
  const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) throw new Error(`no order ${id}`)
  return (await availableActions(conn.db, (await as(key, audience)).rights, sub)).includes('cancel')
}
/** A signatory reads the documents and signs with the code sent (INV-54, INV-64). */
const signs = (w: Awaited<ReturnType<typeof as>>, id: string) =>
  readAndSign(conn.db, w, id, { secret: TEST_SECRET, storage, action: 'sign_institutional' })
/**
 * INV-67, the commitment completed: the fund's rules opened by the preparer (Quercine's entities
 * are professional: no KID), the six groups of declarations accepted by each signatory named
 * (INV-68: each accepts them before signing).
 */
const commits = async (
  id: string,
  signatories = ['lp2-signatory-1', 'lp2-signatory-2'],
  confirm = true,
) => {
  // #721 point 26: 1vest's amount, confirmed by the team (« Je confirme ce montant »).
  if (confirm) await confirmsAmount(id)
  value(
    await openFundDocument(conn.db, await as('lp2-admin', 'investor'), id, {
      category: 'regulation',
      version: 'scale-up-iv-2026',
    }),
  )
  for (const key of signatories) {
    value(
      await acceptDeclarations(
        conn.db,
        await as(key, 'investor'),
        id,
        INSTITUTIONAL_DECLARATION_GROUPS,
      ),
    )
  }
}
const confirmsAmount = async (id: string) => {
  const [sub] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  value(await setCommitmentAmount(conn.db, await as('lp2-admin', 'investor'), id, sub?.amount))
}
const value = <T>(outcome: Outcome<T>): T => {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
const refusal = <T>(outcome: Outcome<T>) => {
  if (outcome.ok) throw new Error('expected a refusal')
  return outcome
}
// INV-67's help on the amount (#790 point 5), as the LP's preparer reads the tunnel.
const waiver = async (id: string) =>
  value(
    await getTunnel(
      conn.db,
      await loadRights(conn.db, {
        sessionId: 'test',
        userId: user('lp2-admin'),
        audience: 'investor',
      }),
      id,
    ),
  ).shareClass?.aifWaiver
const GROUP = seedId('organisation', 'lp2-group')
const VIE = seedId('holder', 'lp2-vie')
const RETRAITE = seedId('holder', 'lp2-retraite')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const SCALE_UP_IV_I = shareClassId('onevest-scale-up-fund-iv', 'I')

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

const notices = async (subjectId: string, key: string) =>
  (
    await conn.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(
        and(eq(t.notification.subjectId, subjectId), eq(t.notification.recipientUserId, user(key))),
      )
      .orderBy(t.notification.createdAt)
  ).map((n) => n.code)

describe('an institutional subscription', () => {
  it('runs from sales to the confirmed commitment, with the entity’s joint signature', async () => {
    expect(
      (
        await createInstitutional(conn.db, await as('adviser', 'partner'), {
          clientGroupId: GROUP,
          fundId: SCALE_UP_IV,
        })
      ).ok,
    ).toBe(false)
    const sub = value(
      await createInstitutional(conn.db, await as('staff-sales', 'backoffice'), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
        amount: 1_000_000_000,
      }),
    )
    expect([sub.status, sub.ownerRole, sub.holderId]).toEqual(['initiated', 'sales', null])

    value(
      await act(
        conn.db,
        await as('staff-sales', 'backoffice'),
        sub.id,
        'invite',
        startLinkTo('contact-institutionnel'),
      ),
    )
    expect(await notices(sub.id, 'lp2-admin')).toEqual(['OWNER'])

    // The vehicle must be one of the group's entities, and the class an institutional one.
    const lp = await as('lp2-admin', 'investor')
    expect(
      await act(conn.db, lp, sub.id, 'select_vehicle', {
        holderId: seedId('holder', 'client-1'),
        shareClassId: SCALE_UP_IV_I,
      }),
    ).toMatchObject({ status: 400, fields: { holderId: 'not_in_the_group' } })
    // A draft class of BO-61 takes no order until published.
    const [draft] = await conn.db
      .insert(t.shareClass)
      .values({
        fundId: SCALE_UP_IV,
        code: 'DRAFT',
        currency: 'EUR',
        subscriberKinds: ['legal_person'],
        unitDecimals: 3,
        status: 'draft',
      })
      .returning({ id: t.shareClass.id })
    expect(
      await act(conn.db, lp, sub.id, 'select_vehicle', {
        holderId: VIE,
        shareClassId: draft?.id,
      }),
    ).toMatchObject({ status: 400, fields: { shareClassId: 'not_eligible' } })
    await conn.db.delete(t.shareClass).where(eq(t.shareClass.id, draft?.id as string))
    // #615: the entity against the class's rules. An insurers' class is not a legal person's; a
    // class for professional clients refuses an entity that is not one.
    const [vie] = await conn.db
      .select({ mifid: t.holder.mifidCategory })
      .from(t.holder)
      .where(eq(t.holder.id, VIE))
    const cases: [
      Partial<typeof t.shareClass.$inferInsert>,
      'retail' | 'professional' | undefined,
      string,
    ][] = [
      // LP_2's entities are insurers: a class for natural persons only is not theirs.
      [{ subscriberKinds: ['natural_person'] }, vie?.mifid, 'holder_kind'],
      [{ professionalOnly: true }, 'retail', 'professional_only'],
      // Held through unit-linked contracts only: the platform registers none.
      [{ holdingRoutes: ['unit_linked'] }, vie?.mifid, 'not_on_the_platform'],
    ]
    try {
      for (const [set, mifid, refused] of cases) {
        await conn.db
          .update(t.shareClass)
          .set({ ...set })
          .where(eq(t.shareClass.id, SCALE_UP_IV_I))
        await conn.db
          .update(t.holder)
          .set({ mifidCategory: mifid ?? 'professional' })
          .where(eq(t.holder.id, VIE))
        expect(
          await act(conn.db, lp, sub.id, 'select_vehicle', {
            holderId: VIE,
            shareClassId: SCALE_UP_IV_I,
          }),
          refused,
        ).toMatchObject({ status: 400, fields: { shareClassId: refused } })
        await conn.db
          .update(t.shareClass)
          .set({ subscriberKinds: ['legal_person'], professionalOnly: false, holdingRoutes: [] })
          .where(eq(t.shareClass.id, SCALE_UP_IV_I))
      }
    } finally {
      await conn.db
        .update(t.shareClass)
        .set({ subscriberKinds: ['legal_person'], professionalOnly: false, holdingRoutes: [] })
        .where(eq(t.shareClass.id, SCALE_UP_IV_I))
      await conn.db
        .update(t.holder)
        .set({ mifidCategory: vie?.mifid ?? 'professional' })
        .where(eq(t.holder.id, VIE))
    }
    // The amount against the chosen class, once its entity is known: its minimum (#615).
    const [growth] = await conn.db
      .select({ minimum: t.shareClass.minimumAmount, basis: t.shareClass.minimumBasis })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, SCALE_UP_IV_I))
    await conn.db
      .update(t.shareClass)
      .set({ minimumAmount: 1_000_000_001, minimumBasis: 'initial' })
      .where(eq(t.shareClass.id, SCALE_UP_IV_I))
    try {
      expect(
        await act(conn.db, lp, sub.id, 'select_vehicle', {
          holderId: VIE,
          shareClassId: SCALE_UP_IV_I,
        }),
      ).toMatchObject({ status: 400, fields: { amount: 'below_minimum' } })
      // A minimum in units, read at the class's last NAV (#617): none yet, the order waits; one
      // published, the amount is held to what it buys.
      await conn.db
        .update(t.shareClass)
        .set({ minimumAmount: null, minimumUnits: 2_000_000_000, minimumBasis: null })
        .where(eq(t.shareClass.id, SCALE_UP_IV_I))
      expect(
        await conn.db
          .select({ id: t.nav.id })
          .from(t.nav)
          .where(eq(t.nav.shareClassId, SCALE_UP_IV_I)),
      ).toEqual([])
      expect(
        await act(conn.db, lp, sub.id, 'select_vehicle', {
          holderId: VIE,
          shareClassId: SCALE_UP_IV_I,
        }),
      ).toMatchObject({ status: 400, fields: { amount: 'minimum_unknown' } })
      await conn.db.insert(t.nav).values({
        shareClassId: SCALE_UP_IV_I,
        date: '2026-11-02',
        value: '1.000000',
        source: 'test',
      })
      expect(
        await act(conn.db, lp, sub.id, 'select_vehicle', {
          holderId: VIE,
          shareClassId: SCALE_UP_IV_I,
        }),
      ).toMatchObject({ status: 400, fields: { amount: 'below_minimum' } })
      // A maximum (#654, VFO 3 A's kind): the commitment above it is refused.
      await conn.db
        .update(t.shareClass)
        .set({ minimumUnits: null, maximumAmount: 999_999_999 })
        .where(eq(t.shareClass.id, SCALE_UP_IV_I))
      expect(
        await act(conn.db, lp, sub.id, 'select_vehicle', {
          holderId: VIE,
          shareClassId: SCALE_UP_IV_I,
        }),
      ).toMatchObject({ status: 400, fields: { amount: 'above_maximum' } })
    } finally {
      await conn.db.delete(t.nav).where(eq(t.nav.shareClassId, SCALE_UP_IV_I))
      await conn.db
        .update(t.shareClass)
        .set({
          minimumAmount: growth?.minimum ?? null,
          minimumBasis: growth?.basis ?? null,
          minimumUnits: null,
          maximumAmount: null,
        })
        .where(eq(t.shareClass.id, SCALE_UP_IV_I))
    }
    // Vie as an AIF on a class whose rules waive their minimum for one (VFC 3 E's kind, #654):
    // the commitment under it is taken.
    const [vieOrg] = await conn.db
      .select({
        id: t.organisation.id,
        status: t.organisation.regulatedStatus,
        declared: t.organisation.declaredRegulatedStatus,
      })
      .from(t.organisation)
      .innerJoin(t.holder, eq(t.holder.organisationId, t.organisation.id))
      .where(eq(t.holder.id, VIE))
    if (!vieOrg) throw new Error('no organisation for Vie')
    await conn.db
      .update(t.shareClass)
      .set({ minimumAmount: 1_000_000_001, conditionsWaivedFor: ['aif'] })
      .where(eq(t.shareClass.id, SCALE_UP_IV_I))
    // #790 point 5: declared by the entity, before compliance's review, the journey takes it
    // as well (INV-67 says so; BO-21's line 1 holds the approval until compliance confirms).
    await conn.db
      .update(t.organisation)
      .set({ regulatedStatus: null, declaredRegulatedStatus: 'aif' })
      .where(eq(t.organisation.id, vieOrg.id))
    try {
      const lp2 = await as('lp2-admin', 'investor')
      value(
        await act(conn.db, lp2, sub.id, 'select_vehicle', {
          holderId: VIE,
          shareClassId: SCALE_UP_IV_I,
        }),
      )
      expect((await waiver(sub.id)) ?? 'none').toBe('declared')
      // The amount step's limits say it before the entry (#897 point 3).
      expect(
        value(
          await amountLimits(
            conn.db,
            await loadRights(conn.db, {
              sessionId: 'test',
              userId: user('lp2-admin'),
              audience: 'investor',
            }),
            sub.id,
          ),
        )?.waived,
      ).toBe(true)
      await conn.db
        .update(t.organisation)
        .set({ regulatedStatus: 'aif' })
        .where(eq(t.organisation.id, vieOrg.id))
      // Confirmed by compliance (BO-42's block 5): still waived.
      expect((await waiver(sub.id)) ?? 'none').toBe('confirmed')
    } finally {
      await conn.db
        .update(t.shareClass)
        .set({ minimumAmount: growth?.minimum ?? null, conditionsWaivedFor: [] })
        .where(eq(t.shareClass.id, SCALE_UP_IV_I))
      await conn.db
        .update(t.organisation)
        .set({ regulatedStatus: vieOrg.status, declaredRegulatedStatus: vieOrg.declared })
        .where(eq(t.organisation.id, vieOrg.id))
    }
    // The class no longer waives its minimum: nothing to say on the amount.
    expect((await waiver(sub.id)) ?? 'none').toBe('none')

    // Vie's file is approved and current: a new screening, then the second gate is passed.
    const kyb = value(await act(conn.db, await as('lp2-admin', 'investor'), sub.id, 'start_kyb'))
    expect(kyb.status).toBe('compliance_approved')
    // #897, the owner's choice: the LP's signatory cancels up to the signature; the preparer
    // holds no `subscription.cancel` and is not offered it.
    expect(await offersCancel('lp2-signatory-1', 'investor', sub.id)).toBe(true)
    expect(await offersCancel('lp2-admin', 'investor', sub.id)).toBe(false)
    const runs = await conn.db
      .select({ trigger: t.screeningRun.trigger, subscriptionId: t.screeningRun.subscriptionId })
      .from(t.screeningRun)
      .where(eq(t.screeningRun.investorFileId, seedId('investor_file', 'lp2-vie')))
    expect(runs.map((r) => r.trigger)).toContain('subscription')
    // BO-44 « Nouvelle souscription »: the run names its order.
    expect(
      runs.filter((r) => r.trigger === 'subscription').every((r) => r.subscriptionId === sub.id),
    ).toBe(true)
    // Screened at its KYB, before its signature (a day later here): its line does not say
    // « signée ».
    await conn.db
      .update(t.subscription)
      .set({ signedAt: sql`now() + interval '1 day'` })
      .where(eq(t.subscription.id, sub.id))
    const lines = value(
      await getScreeningRuns(conn.db, (await as('staff-compliance', 'backoffice')).rights, {
        trigger: 'subscription',
        perPage: 100,
      }),
    ).items.filter((i) => i.subscription?.id === sub.id)
    expect([lines.length > 0, lines.every((i) => i.subscription?.signed === false)]).toEqual([
      true,
      true,
    ])
    await conn.db
      .update(t.subscription)
      .set({ signedAt: null })
      .where(eq(t.subscription.id, sub.id))
    expect(await notices(sub.id, 'lp2-signatory-1')).toContain('N14')

    // #66, investor PRD 10.1: the file approved, the signatures stay closed while the commitment
    // (INV-67) is incomplete; no code is sent.
    expect(
      await requestSignatureCode(
        conn.db,
        await as('lp2-signatory-1', 'investor'),
        sub.id,
        'sign',
        TEST_SECRET,
      ),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'commitment' })
    // INV-67's groups, not INV-53's: a retail group is unknown here.
    expect(
      await acceptDeclarations(
        conn.db,
        await as('lp2-signatory-1', 'investor'),
        sub.id,
        DECLARATION_GROUPS,
      ),
    ).toMatchObject({ status: 400, fields: { groups: 'unknown' } })
    // « Documents » asks the fund's documents opened first.
    expect(
      await acceptDeclarations(conn.db, await as('lp2-signatory-1', 'investor'), sub.id, [
        'documents',
      ]),
    ).toMatchObject({ status: 400, fields: { documents: 'not_opened' } })
    await commits(sub.id, ['lp2-signatory-1'], false)
    // #721 point 26: all done but 1vest's amount, which nobody confirmed: no code.
    expect(
      await requestSignatureCode(
        conn.db,
        await as('lp2-signatory-2', 'investor'),
        sub.id,
        'sign',
        TEST_SECRET,
      ),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'commitment' })
    await confirmsAmount(sub.id)
    const [accepted] = await conn.db
      .select({ d: t.subscription.declarationsAccepted })
      .from(t.subscription)
      .where(eq(t.subscription.id, sub.id))
    expect(accepted?.d.map((d) => [d.key, d.version])).toEqual(
      INSTITUTIONAL_DECLARATION_GROUPS.map((g) => [g, INSTITUTIONAL_DECLARATIONS_VERSION]),
    )
    // INV-68, D1 v248 (#721 point 22): the declarations were accepted once, for the entity, by
    // whoever prepared the commitment; a co-signatory who never accepted them is held only by
    // the documents left to read, and signs below without accepting anything.
    expect(
      await requestSignatureCode(
        conn.db,
        await as('lp2-signatory-2', 'investor'),
        sub.id,
        'sign',
        TEST_SECRET,
      ),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'documents_read' })

    // The fund's rules, as a published document of Scale-up IV (the seed holds none for it), and a
    // newer version of them published after the first signature (below).
    const [template] = await conn.db
      .select()
      .from(t.document)
      .where(and(eq(t.document.class, 'generic'), eq(t.document.category, 'regulation')))
      .limit(1)
    if (!template) throw new Error('no fund rules in the seed')
    const rulesOf = (version: string, publishedAt: Date) => ({
      ...template,
      id: randomUUID(),
      fundId: SCALE_UP_IV,
      shareClassId: null,
      storageKey: `test/scale-up-iv-rules-${version}.pdf`,
      sha256: version.repeat(64).slice(0, 64),
      publishedAt,
    })
    await conn.db.insert(t.document).values(rulesOf('a', new Date(Date.now() - 86_400_000)))
    // Rules published after the first signatory read them and asked for the code: unread again,
    // the code does not sign (foundations 10).
    const signatory1 = await as('lp2-signatory-1', 'investor')
    value(await readAll(conn.db, signatory1, sub.id))
    value(await readAll(conn.db, await as('lp2-signatory-2', 'investor'), sub.id))
    // Each signatory's codes are their own: one's asks count only for them (here five, an hour
    // and a half ago, the hour of that time full for them alone)…
    const past = new Date(Date.now() - 90 * 60_000)
    const at = async (key: string, now: Date) =>
      writer(
        await loadRights(conn.db, { sessionId: 'test', userId: user(key), audience: 'investor' }),
        { now },
      )
    for (let i = 0; i < CODES_PER_ORDER_PER_HOUR; i++) {
      value(
        await requestSignatureCode(
          conn.db,
          await at('lp2-signatory-2', past),
          sub.id,
          'sign',
          TEST_SECRET,
        ),
      )
    }
    const minuteLater = new Date(past.getTime() + 60_000)
    expect(
      (
        await requestSignatureCode(
          conn.db,
          await at('lp2-signatory-1', minuteLater),
          sub.id,
          'sign',
          TEST_SECRET,
        )
      ).ok,
    ).toBe(true)
    // …another's code never confirms theirs, and another's new code does not end theirs.
    const sent = value(
      await requestSignatureCode(
        conn.db,
        await as('lp2-signatory-1', 'investor'),
        sub.id,
        'sign',
        TEST_SECRET,
      ),
    )
    const theirs = value(
      await requestSignatureCode(
        conn.db,
        await as('lp2-signatory-2', 'investor'),
        sub.id,
        'sign',
        TEST_SECRET,
      ),
    )
    if (theirs.code !== sent.code) {
      expect(
        await checkConfirmation(
          conn.db,
          await as('lp2-signatory-2', 'investor'),
          sub.id,
          'sign',
          { method: 'email_code', code: sent.code },
          TEST_SECRET,
        ),
      ).toMatchObject({ ok: false, fields: { code: 'invalid' } })
    }
    expect(
      (
        await checkConfirmation(
          conn.db,
          await as('lp2-signatory-1', 'investor'),
          sub.id,
          'sign',
          { method: 'email_code', code: sent.code },
          TEST_SECRET,
        )
      ).ok,
    ).toBe(true)
    // Signed by Investor Relations (brand guide 6.2).
    const [mail] = await conn.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.template, 'signature-code'),
          eq(t.outboxMessage.recipientUserId, user('lp2-signatory-1')),
        ),
      )
    expect(mail?.params.mode).toBe('institutional')
    // The act holds the same condition, a code in hand: a declaration whose text changed (an
    // older version) leaves the commitment incomplete, and the signature is refused.
    const [kept] = await conn.db
      .select({ d: t.subscription.declarationsAccepted })
      .from(t.subscription)
      .where(eq(t.subscription.id, sub.id))
    await conn.db
      .update(t.subscription)
      .set({
        declarationsAccepted: (kept?.d ?? []).map((d) =>
          d.key === 'tax' ? { ...d, version: '2026-11' } : d,
        ),
      })
      .where(eq(t.subscription.id, sub.id))
    expect(
      await act(conn.db, signatory1, sub.id, 'sign_institutional', {
        code: sent.code,
        secret: TEST_SECRET,
        storage,
      }),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'commitment' })
    await conn.db
      .update(t.subscription)
      .set({ declarationsAccepted: kept?.d ?? [] })
      .where(eq(t.subscription.id, sub.id))
    const rulesC = rulesOf('c', new Date(Date.now() - 3_600_000))
    await conn.db.insert(t.document).values(rulesC)
    expect(
      await act(conn.db, signatory1, sub.id, 'sign_institutional', {
        code: sent.code,
        secret: TEST_SECRET,
        storage,
      }),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'documents_read' })

    // Two jointly (INV-64): the first signature keeps the status, the second moves it.
    const first = value(await signs(await as('lp2-signatory-1', 'investor'), sub.id))
    expect(first.status).toBe('compliance_approved')
    // One signature given: the LP no longer cancels, though the status waits for the second.
    expect(await offersCancel('lp2-signatory-1', 'investor', sub.id)).toBe(false)
    expect(await offersCancel('lp2-signatory-2', 'investor', sub.id)).toBe(false)
    expect(
      await act(conn.db, await as('lp2-signatory-2', 'investor'), sub.id, 'cancel', {
        reason: 'Plus d’actualité',
      }),
    ).toEqual({ ok: false, status: 403, error: 'forbidden' })
    // The second signatory's readings are their own: rules c, unread by them, hold their code.
    expect(
      await requestSignatureCode(
        conn.db,
        await as('lp2-signatory-2', 'investor'),
        sub.id,
        'sign',
        TEST_SECRET,
      ),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'documents_read' })
    expect(
      (await getReadings(conn.db, await as('lp2-signatory-2', 'investor'), sub.id)).ok &&
        value(
          await getReadings(conn.db, await as('lp2-signatory-2', 'investor'), sub.id),
        ).documents.find((d) => d.category === 'regulation')?.readAt,
    ).toBe(null)
    expect((await signs(await as('lp2-signatory-1', 'investor'), sub.id)).ok).toBe(false)
    // A version published after the first signature does not change what the order signs: the
    // second signatory reads the versions the first read and signed (foundations 10).
    const read = async (key: string) =>
      value(await getReadings(conn.db, await as(key, 'investor'), sub.id))
    const signedOn = (await read('lp2-signatory-1')).documents
    // The simulated fund's demonstration KID of the class too (`simulated-fund-terms.ts`).
    expect(signedOn.map((d) => d.category)).toEqual(['kid', 'regulation', 'subscription_form'])
    await conn.db.insert(t.document).values(rulesOf('b', new Date(Date.now() + 86_400_000)))
    const second = await read('lp2-signatory-2')
    expect(second.frozen).toBe(true)
    expect(second.documents.map((d) => [d.category, d.version])).toEqual(
      signedOn.map((d) => [d.category, d.version]),
    )
    // The version signed is the one read last before the signature (c), not the one read before.
    expect(second.documents.find((d) => d.category === 'regulation')?.version).toBe(rulesC.id)
    // The second signs with Face ID on their phone (#393): the challenge is used by the signature.
    const signatory2 = await as('lp2-signatory-2', 'investor')
    value(await readAll(conn.db, signatory2, sub.id))
    const key = Buffer.alloc(32, 7).toString('base64url')
    const [phone] = await conn.db
      .insert(t.device)
      .values({
        userId: user('lp2-signatory-2'),
        platform: 'android',
        biometricsEnabled: true,
        signingKey: seal(TEST_SECRET, { k: key }),
      })
      .returning({ id: t.device.id })
    // BO-22: one signature of two, line 16 blocks and names who remains.
    const half = value(
      await getChecks(conn.db, (await as('staff-middle-office', 'backoffice')).rights, sub.id),
    ).lines.find((l) => l.n === 16)
    expect([half?.result, half?.code, half?.params.done, half?.params.needed]).toEqual([
      'block',
      'remaining',
      '1',
      '2',
    ])
    const asked = value(
      await requestChallenge(
        conn.db,
        signatory2,
        phone?.id as string,
        { purpose: 'sign', subscriptionId: sub.id },
        TEST_SECRET,
      ),
    )
    const signed = value(
      await act(conn.db, signatory2, sub.id, 'sign_institutional', {
        method: 'face_id',
        deviceId: phone?.id,
        challenge: asked.challenge,
        proof: faceIdProof(key, asked.message),
        secret: TEST_SECRET,
        storage,
      }),
    )
    expect(signed.status).toBe('signed')
    // Nobody cancels a signed institutional order: 1vest refuses it or takes it over.
    expect(await offersCancel('lp2-signatory-1', 'investor', sub.id)).toBe(false)
    expect(await offersCancel('staff-middle-office', 'backoffice', sub.id)).toBe(false)
    // The signed line says how the last signatory signed, and on which phone (#494).
    const [line] = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, sub.id),
          eq(t.timelineEvent.action, 'subscription.signed'),
        ),
      )
    expect(line?.after).toMatchObject({ method: 'face_id', platform: 'android' })
    const [challenge] = await conn.db
      .select({ usedAt: t.signingChallenge.usedAt })
      .from(t.signingChallenge)
      .where(eq(t.signingChallenge.subscriptionId, sub.id))
    expect(challenge?.usedAt instanceof Date).toBe(true)
    // The signed form is filed once, and the team hears of a new document (N10), not the signer.
    const [form] = await conn.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(
        and(eq(t.document.subscriptionId, sub.id), eq(t.document.category, 'subscription_form')),
      )
    expect(await notices(form?.id as string, 'lp2-admin')).toEqual(['N10'])
    expect(await notices(form?.id as string, 'lp2-signatory-2')).toEqual([])
    // The first signature used its code up.
    const codes = await conn.db
      .select({ usedAt: t.signatureCode.usedAt })
      .from(t.signatureCode)
      .where(eq(t.signatureCode.subscriptionId, sub.id))
      .orderBy(desc(t.signatureCode.createdAt))
      .limit(1)
    expect(codes.map((c) => c.usedAt !== null)).toEqual([true])

    // BO-22 (#721 point 29): the source of funds is looked at before the commitment is accepted.
    const mo = await as('staff-middle-office', 'backoffice')
    expect(refusal(await act(conn.db, mo, sub.id, 'confirm_commitment'))).toMatchObject({
      status: 409,
      gate: 'checks',
    })
    const checks = value(await getChecks(conn.db, mo.rights, sub.id)).lines
    expect(checks.map((l) => [l.n, l.result, l.code])).toEqual([
      [1, 'ok', 'met'],
      [2, 'ok', 'met'],
      [3, 'ok', 'open_no_rule'],
      [8, 'ok', 'within'],
      // An insurer: professional per se, its confirmed status the evidence.
      [15, 'ok', 'per_se'],
      [16, 'ok', 'met'],
      [17, 'look', 'no_origin'],
    ])
    expect(checks.find((l) => l.n === 16)?.params).toMatchObject({
      rule: 'two_of_n',
      needed: '2',
      done: '2',
      signed: 'Élodie Marchetti|Pierre-Yves Lannuzel',
    })
    expect(checks.find((l) => l.n === 17)?.params).toMatchObject({ payer: 'Quercine Vie' })
    // Sales do not read the entity's file: line 17's payer and origins are left out for them.
    const salesView = value(
      await getChecks(conn.db, (await as('staff-sales', 'backoffice')).rights, sub.id),
    ).lines
    const fileKeys = [
      'pieces',
      'category',
      'status',
      'decidedAt',
      'decidedBy',
      'rule',
      'needed',
      'done',
      'signed',
      'left',
      'origins',
      'payer',
    ]
    expect([
      salesView
        .filter((l) => l.n >= 15)
        .flatMap((l) => fileKeys.filter((k) => k in l.params).map((k) => `${l.n}.${k}`)),
      salesView.length,
      // Nor the category by line 15's code (#1287): its result only.
      salesView.find((l) => l.n === 15)?.code,
    ]).toEqual([[], 7, 'recorded'])
    // « Documents lus avant de signer » (D3 v174): each signer's readings, to the back office only.
    const boSigners = value(await getSignatories(conn.db, mo.rights, sub.id)).signers
    expect(boSigners.every((x) => (x.readings ?? []).length > 0)).toBe(true)
    const lpSigners = value(
      await getSignatories(conn.db, (await as('lp2-admin', 'investor')).rights, sub.id),
    ).signers
    expect(lpSigners.some((x) => 'readings' in x)).toBe(false)
    // BO-22's head names the client group, to the back office only.
    expect(
      (value(await getSubscription(conn.db, mo.rights, sub.id)) as { clientGroup?: unknown })
        .clientGroup,
    ).toEqual({ id: GROUP, name: expect.any(String) })
    expect(
      'clientGroup' in
        (value(
          await getSubscription(conn.db, (await as('lp2-admin', 'investor')).rights, sub.id),
        ) as object),
    ).toBe(false)
    // Only a line to look at is « seen »: one that passes is refused (400).
    expect(refusal(await seeCheck(conn.db, mo, sub.id, 15, null))).toMatchObject({
      status: 400,
      fields: { line: 'not_to_look_at' },
    })
    value(await seeCheck(conn.db, mo, sub.id, 17, null))
    const seen17 = async () =>
      (value(await getChecks(conn.db, mo.rights, sub.id)).lines.find((l) => l.n === 17)?.seen ??
        null) !== null
    expect(await seen17()).toBe(true)
    // A changed amount, or a changed class, voids the « vu ».
    const [order] = await conn.db
      .select({
        amount: t.subscription.amount,
        cls: t.subscription.shareClassId,
        fund: t.subscription.fundId,
      })
      .from(t.subscription)
      .where(eq(t.subscription.id, sub.id))
    await conn.db
      .update(t.subscription)
      .set({ amount: (order?.amount ?? 0) + 100_000 })
      .where(eq(t.subscription.id, sub.id))
    expect(await seen17()).toBe(false)
    // A second class of the same fund, a copy of the order's under another code, for this check.
    const other = randomUUID()
    await conn.db.execute(sql`
      insert into app.share_class
      select (jsonb_populate_record(null::app.share_class,
        to_jsonb(c) || jsonb_build_object('id', ${other}::uuid, 'code', c.code || '-T'))).*
      from app.share_class c where c.id = ${order?.cls}`)
    await conn.db
      .update(t.subscription)
      .set({ amount: order?.amount, shareClassId: other })
      .where(eq(t.subscription.id, sub.id))
    expect(await seen17()).toBe(false)
    await conn.db
      .update(t.subscription)
      .set({ shareClassId: order?.cls })
      .where(eq(t.subscription.id, sub.id))
    await conn.db.delete(t.shareClass).where(eq(t.shareClass.id, other))
    expect(await seen17()).toBe(true)
    // An entity with no current file has no category retained: line 15 blocks, and the gate holds.
    const [fileOfVie] = await conn.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, VIE), eq(t.investorFile.isCurrent, 'yes')))
    await conn.db
      .update(t.investorFile)
      .set({ isCurrent: null })
      .where(and(eq(t.investorFile.holderId, VIE), eq(t.investorFile.isCurrent, 'yes')))
    const blocked = value(await getChecks(conn.db, mo.rights, sub.id)).lines.find((l) => l.n === 15)
    expect([blocked?.result, blocked?.code]).toEqual(['block', 'not_retained'])
    // With no file, the role decides (#1287): sales and an administrator still read results only.
    for (const who of ['staff-sales', 'staff-admin']) {
      const lines = value(
        await getChecks(conn.db, (await as(who, 'backoffice')).rights, sub.id),
      ).lines.filter((l) => l.n >= 15)
      expect([
        who,
        lines.flatMap((l) => fileKeys.filter((k) => k in l.params).map((k) => `${l.n}.${k}`)),
        lines.find((l) => l.n === 15)?.code,
      ]).toEqual([who, [], 'pending'])
    }
    expect(refusal(await act(conn.db, mo, sub.id, 'confirm_commitment'))).toMatchObject({
      status: 409,
      gate: 'checks',
    })
    await conn.db
      .update(t.investorFile)
      .set({ isCurrent: 'yes' })
      .where(and(eq(t.investorFile.holderId, VIE), eq(t.investorFile.id, fileOfVie?.id as string)))
    // An entity with no account declares no payer: line 17 blocks, and the gate holds.
    const accounts = await conn.db
      .select({ id: t.fileBlock.id })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(
        and(
          eq(t.investorFile.holderId, VIE),
          eq(t.investorFile.isCurrent, 'yes'),
          eq(t.fileBlock.kind, 'bank_details'),
          sql`${t.fileBlock.supersededAt} is null`,
        ),
      )
    for (const a of accounts) {
      await conn.db
        .update(t.fileBlock)
        .set({ supersededAt: new Date() })
        .where(eq(t.fileBlock.id, a.id))
    }
    const unpaid = value(await getChecks(conn.db, mo.rights, sub.id)).lines.find((l) => l.n === 17)
    expect([unpaid?.result, unpaid?.code]).toEqual(['block', 'no_payer'])
    expect(refusal(await act(conn.db, mo, sub.id, 'confirm_commitment'))).toMatchObject({
      status: 409,
      gate: 'checks',
    })
    for (const a of accounts) {
      await conn.db.update(t.fileBlock).set({ supersededAt: null }).where(eq(t.fileBlock.id, a.id))
    }
    // Whoever may not check the order cannot accept the commitment, once nothing else holds it.
    const bySales = refusal(
      await act(conn.db, await as('staff-sales', 'backoffice'), sub.id, 'confirm_commitment'),
    )
    expect([403, 404].includes(bySales.status)).toBe(true)
    value(await seeAll(conn.db, mo, sub.id))
    const confirmed = value(
      await act(
        conn.db,
        await as('staff-middle-office', 'backoffice'),
        sub.id,
        'confirm_commitment',
      ),
    )
    expect(confirmed.status).toBe('commitment_confirmed')
    const [commitment] = await conn.db
      .select()
      .from(t.commitment)
      .where(eq(t.commitment.subscriptionId, sub.id))
    expect([commitment?.holderId, commitment?.committedAmount]).toEqual([VIE, 1_000_000_000])
    // A signatory of Vie prepares too: owner at the vehicle and the file, then N14 three times
    // (to sign, all signed, commitment confirmed). Before the vehicle, the group's contact only.
    expect(await notices(sub.id, 'lp2-signatory-1')).toEqual([
      'OWNER',
      'OWNER',
      'N14',
      'N14',
      'N14',
    ])
  })

  it('waits on a possible match, then moves on when compliance clears it', async () => {
    const sub = value(
      await createInstitutional(conn.db, await as('staff-sales', 'backoffice'), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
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
    value(
      await act(conn.db, await as('lp2-admin', 'investor'), sub.id, 'select_vehicle', {
        holderId: RETRAITE,
        shareClassId: SCALE_UP_IV_I,
      }),
    )
    // A match found by the subscription's run, as the live provider would return it.
    const fileId = seedId('investor_file', 'lp2-retraite')
    const [run] = await conn.db
      .insert(t.screeningRun)
      .values({
        investorFileId: fileId,
        provider: 'test',
        trigger: 'subscription',
        ranAt: new Date(),
        hitCount: 1,
        organisationId: seedId('organisation', 'lp2-retraite'),
      })
      .returning()
    const [hit] = await conn.db
      .insert(t.screeningHit)
      .values({
        runId: run?.id as string,
        providerEntityId: 'Q-test',
        name: 'Quercine',
        scoreBp: 7000,
      })
      .returning()
    await conn.db
      .update(t.subscription)
      .set({ status: 'kyb_in_progress', ownerRole: 'compliance' })
      .where(eq(t.subscription.id, sub.id))

    value(
      await decideHit(
        conn.db,
        await as('staff-compliance', 'backoffice'),
        hit?.id as string,
        'cleared',
        'Homonyme sans lien',
      ),
    )
    const [after] = await conn.db.select().from(t.subscription).where(eq(t.subscription.id, sub.id))
    expect(after?.status).toBe('compliance_approved')
  })

  it('reopens an approved file’s review on a confirmed match, without telling the holder', async () => {
    const fileId = seedId('investor_file', 'lp2-retraite')
    const [run] = await conn.db
      .insert(t.screeningRun)
      .values({
        investorFileId: fileId,
        provider: 'test',
        trigger: 'schedule',
        ranAt: new Date(),
        hitCount: 1,
        organisationId: seedId('organisation', 'lp2-retraite'),
      })
      .returning()
    const [hit] = await conn.db
      .insert(t.screeningHit)
      .values({
        runId: run?.id as string,
        providerEntityId: 'Q-test-2',
        name: 'Quercine Retraite',
        scoreBp: 9000,
      })
      .returning()
    value(
      await decideHit(
        conn.db,
        await as('staff-compliance', 'backoffice'),
        hit?.id as string,
        'confirmed',
        'Sanction confirmée',
      ),
    )
    const [file] = await conn.db.select().from(t.investorFile).where(eq(t.investorFile.id, fileId))
    expect([file?.status, file?.vigilanceLevel]).toEqual(['in_review', 'enhanced'])
    const lines = await conn.db
      .select({ action: t.timelineEvent.action, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, fileId))
    const reopened = lines.find((l) => l.action === 'file.review_reopened')
    expect(reopened?.visible).toBe('no')
  })

  /**
   * An order of Vie started while the provider fails: Vie's file is approved (its update due or
   * not), but the screening owed at the order did not run, so it waits at its KYB. Each call is
   * later than the one before, so that its failure comes after the earlier runs.
   */
  let step = 0
  async function heldAtKyb() {
    step += 1
    const at = (s: number) => new Date(Date.now() + step * 600_000 + s * 1000)
    const sub = value(
      await createInstitutional(conn.db, await as('staff-sales', 'backoffice'), {
        clientGroupId: GROUP,
        fundId: SCALE_UP_IV,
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
    value(
      await act(conn.db, await as('lp2-admin', 'investor'), sub.id, 'select_vehicle', {
        holderId: VIE,
        shareClassId: SCALE_UP_IV_I,
      }),
    )
    const down: ScreeningProvider = {
      name: 'opensanctions',
      match: async () => {
        throw new ScreeningUnavailable('timeout')
      },
    }
    const kyb = value(
      await act(
        conn.db,
        { ...(await as('lp2-admin', 'investor')), now: at(0) },
        sub.id,
        'start_kyb',
        { screening: down },
      ),
    )
    expect(kyb.status).toBe('kyb_in_progress')
    const compliance = { ...(await as('staff-compliance', 'backoffice')), now: at(60) }
    const statusOf = async () =>
      (await conn.db.select().from(t.subscription).where(eq(t.subscription.id, sub.id)))[0]?.status
    return { compliance, statusOf }
  }
  const VIE_FILE = seedId('investor_file', 'lp2-vie')
  const fileStatus = (status: 'approved' | 'update_due') =>
    conn.db.update(t.investorFile).set({ status }).where(eq(t.investorFile.id, VIE_FILE))

  it('waits at its KYB while the provider fails, then moves on when a screening clears it', async () => {
    const { compliance, statusOf } = await heldAtKyb()
    // « Relancer un criblage » finds nothing: the order it held moves on.
    value(await relaunchScreening(conn.db, compliance, VIE))
    expect(await statusOf()).toBe('compliance_approved')
  })

  it('moves on as well when the file’s update is due, as its gate lets it', async () => {
    await fileStatus('update_due')
    try {
      const { compliance, statusOf } = await heldAtKyb()
      value(await relaunchScreening(conn.db, compliance, VIE))
      expect(await statusOf()).toBe('compliance_approved')
    } finally {
      await fileStatus('approved')
    }
  })

  it('moves on when the night’s pass runs the owed screening', async () => {
    const { compliance, statusOf } = await heldAtKyb()
    // A pass of 100 years: only the files owed a screening are due.
    const pass = await scheduledScreening(conn.db, compliance, 36_500)
    expect(pass.screened).toBe(1)
    expect(await statusOf()).toBe('compliance_approved')
  })

  it('is left, signed or confirmed, when its entity’s file is refused: asked of the owner', async () => {
    const signedOrder = async () => {
      const sub = value(
        await createInstitutional(conn.db, await as('staff-sales', 'backoffice'), {
          clientGroupId: GROUP,
          fundId: SCALE_UP_IV,
          amount: 1_000_000_000,
        }),
      )
      const lp = () => as('lp2-admin', 'investor')
      value(
        await act(
          conn.db,
          await as('staff-sales', 'backoffice'),
          sub.id,
          'invite',
          startLinkTo('contact-institutionnel'),
        ),
      )
      value(
        await act(conn.db, await lp(), sub.id, 'select_vehicle', {
          holderId: VIE,
          shareClassId: SCALE_UP_IV_I,
        }),
      )
      value(await act(conn.db, await lp(), sub.id, 'start_kyb'))
      await commits(sub.id)
      for (const key of ['lp2-signatory-1', 'lp2-signatory-2']) {
        value(await signs(await as(key, 'investor'), sub.id))
      }
      return sub.id
    }
    const signed = await signedOrder()
    const confirmed = await signedOrder()
    value(await seeAll(conn.db, await as('staff-middle-office', 'backoffice'), confirmed))
    value(
      await act(
        conn.db,
        await as('staff-middle-office', 'backoffice'),
        confirmed,
        'confirm_commitment',
      ),
    )
    const fileId = seedId('investor_file', 'lp2-vie')
    await conn.db
      .update(t.investorFile)
      .set({ status: 'in_review' })
      .where(eq(t.investorFile.id, fileId))
    value(
      await rejectFile(conn.db, await as('staff-compliance', 'backoffice'), fileId, {
        reason: 'Bénéficiaires effectifs non justifiés',
        sharedReason: SHAREABLE_REASONS_DEFAULT[0]?.fr as string,
      }),
    )
    const statusOf = async (id: string) =>
      (await conn.db.select().from(t.subscription).where(eq(t.subscription.id, id)))[0]?.status
    expect(await statusOf(signed)).toBe('signed')
    expect(await statusOf(confirmed)).toBe('commitment_confirmed')
  })
})

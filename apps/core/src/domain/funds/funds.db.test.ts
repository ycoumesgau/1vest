import { and, desc, eq, ne, or } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { parisDay } from '../documents/received'
import { atomically } from '../outcome'
import { askDebitException } from '../payments/exception'
import { getFund, listFunds, listNavs } from '../reads/funds'
import { getSubscription } from '../reads/index'
import { dayPlus } from '../seed/events'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { computeLines, getChecks } from '../subscriptions/checks'
import { createDraft, createInstitutional, fill, openInstitutional } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { fundAt } from './as-of'
import {
  addNav,
  addShareClass,
  publishShareClass,
  updateFund,
  updateNav,
  updateShareClass,
} from './service'

/**
 * BO-61 « Fiche fonds » and BO-62 « Valeurs liquidatives »: what drives the journeys, changed by
 * the middle office and logged; a class added as a draft no portal sees; a NAV added, locked once
 * a centralisation used it.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
let VCE3: string

beforeAll(async () => {
  kit = await openKit()
  const [cls] = await kit.db
    .select({ fundId: t.shareClass.fundId })
    .from(t.shareClass)
    .where(eq(t.shareClass.id, VCE3_A))
  VCE3 = cls?.fundId as string
}, 180_000)
afterAll(async () => kit?.close())

const sales = () => kit.as(PEOPLE.sales, 'backoffice')
/** The middle office's second profile: the second look before « Publier » (#584). */
const second = () => kit.as(seedId('user', 'staff-middle-office-second'), 'backoffice')
/** A KID filed for a draft class (#583's upload, its row as it files it): the staff's until published. */
async function fileKid(fundId: string, classId: string) {
  const [doc] = await kit.db
    .insert(t.document)
    .values({
      class: 'generic',
      category: 'kid',
      title: 'DIC de la part',
      fundId,
      shareClassId: classId,
      visibility: 'staff_only',
      storageKey: `funds/${fundId}/kid-${classId}`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'in_app',
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}
const admin = () => kit.as(PEOPLE.admin, 'backoffice')

const lastLine = async (subjectId: string) => {
  const [line] = await kit.db
    .select()
    .from(t.timelineEvent)
    .where(eq(t.timelineEvent.subjectId, subjectId))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return line
}

describe('the parameters of a share class (BO-61)', () => {
  it('are changed by the middle office, logged with what they were, refused to sales', async () => {
    const w = await kit.middle()
    const saved = value(
      await updateShareClass(kit.db, w, VCE3_A, { deliveryDays: 10, unitDecimals: 3 }),
    )
    expect(saved.deliveryDays).toBe(10)
    // Answered as the fund read shows a class, not as its row.
    expect(Object.hasOwn(saved, 'redemptionRounding')).toBe(true)
    expect(Object.hasOwn(saved, 'createdAt')).toBe(false)
    const line = await lastLine(VCE3_A)
    expect(line).toMatchObject({
      action: 'share_class.updated',
      before: { deliveryDays: null },
      after: { deliveryDays: 10 },
      visibleToClient: 'no',
    })
    expect(
      refusal(
        await updateShareClass(kit.db, await kit.as(PEOPLE.sales, 'backoffice'), VCE3_A, {
          deliveryDays: 5,
        }),
      ),
    ).toEqual({ ok: false, status: 404 })
    expect(
      refusal(await updateShareClass(kit.db, await kit.adviser(), VCE3_A, { deliveryDays: 5 })),
    ).toEqual({ ok: false, status: 404 })
    expect(
      refusal(
        await updateShareClass(kit.db, w, VCE3_A, {
          channels: [],
          paymentMethods: ['cheque'],
          unitDecimals: 7,
          redemptionRounding: 'sideways',
          colour: 'navy',
        }),
      ),
    ).toMatchObject({
      status: 400,
      fields: {
        channels: 'invalid',
        paymentMethods: 'invalid',
        unitDecimals: 'invalid',
        redemptionRounding: 'invalid',
        colour: 'unknown',
      },
    })
    // Above the debit threshold the transfer is the only method: a class always offers it.
    expect(
      refusal(await updateShareClass(kit.db, w, VCE3_A, { paymentMethods: ['direct_debit'] })),
    ).toMatchObject({ status: 400, fields: { paymentMethods: 'transfer_required' } })
    // VCE 3's rules round a redemption by amount down (foundations 6.6), as seeded.
    const [rounding] = await kit.db
      .select({ r: t.shareClass.redemptionRounding })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, VCE3_A))
    expect(rounding?.r).toBe('down')
    // Its units are held at three decimals: the divisibility no longer changes.
    expect(refusal(await updateShareClass(kit.db, w, VCE3_A, { unitDecimals: 0 }))).toMatchObject({
      status: 409,
      current: 'units_held',
    })
    // A published class keeps its ISIN.
    expect(refusal(await updateShareClass(kit.db, w, VCE3_A, { isin: null }))).toMatchObject({
      status: 400,
      fields: { isin: 'required' },
    })
    expect(refusal(await updateShareClass(kit.db, w, VCE3_A, {}))).toMatchObject({ status: 400 })
    expect(
      refusal(
        await updateShareClass(kit.db, w, VCE3_A, { entryFeeCapBp: 100, entryFeeDirectBp: 200 }),
      ),
    ).toMatchObject({ status: 400, fields: { entryFeeDirectBp: 'above_cap' } })
    // BO-61's maximum, never below the minimum, the one saved or the one sent (#790, D3 v186).
    expect(
      refusal(
        await updateShareClass(kit.db, w, VCE3_A, {
          minimumAmount: 1_000_000,
          maximumAmount: 999_999,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { maximumAmount: 'below_minimum' } })
    expect(
      refusal(await updateShareClass(kit.db, w, VCE3_A, { conditionsWaivedFor: ['other'] })),
    ).toMatchObject({ status: 400 })
    expect(
      refusal(await updateShareClass(kit.db, w, VCE3_A, { noDistributionFee: 'yes' })),
    ).toMatchObject({ status: 400 })
  })

  it('apply to the orders opened after a change, never to one opened before', async () => {
    const w = await kit.middle()
    value(await updateShareClass(kit.db, w, VCE3_A, { channels: ['direct'] }))
    expect(
      refusal(
        await createDraft(kit.db, await kit.adviser(), {
          holderId: CLIENT_HOLDER,
          shareClassId: VCE3_A,
          amount: 2_500_000,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { shareClassId: 'channel_closed' } })
    value(await updateShareClass(kit.db, w, VCE3_A, { channels: ['advised', 'direct'] }))
    const draft = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 2_500_000,
      }),
    )
    const [was] = await kit.db
      .select({ minimum: t.shareClass.minimumAmount, basis: t.shareClass.minimumBasis })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, VCE3_A))
    // A writer's instant is fixed when it is made: a new one, for a change after the draft.
    value(
      await updateShareClass(kit.db, await kit.middle(), VCE3_A, {
        paymentMethods: ['transfer'],
        minimumAmount: 5_000_000,
        // On each order: the client already holds the class (#616).
        minimumBasis: null,
      }),
    )
    // Opened before: the debit it was offered, and the minimum it was opened with.
    value(
      await fill(kit.db, await kit.adviser(), draft.id, {
        amount: 2_000_000,
        answers: { paymentMethod: 'direct_debit' },
      }),
    )
    // Opened after: neither.
    const later = value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: VCE3_A,
        amount: 5_000_000,
      }),
    )
    expect(
      refusal(
        await fill(kit.db, await kit.adviser(), later.id, {
          answers: { paymentMethod: 'direct_debit' },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { paymentMethod: 'not_offered' } })
    expect(
      refusal(await fill(kit.db, await kit.adviser(), later.id, { amount: 2_000_000 })),
    ).toMatchObject({ status: 400, fields: { amount: 'below_minimum' } })
    // With no method chosen the signature takes the debit where offered: here, the transfer.
    value(
      await updateShareClass(kit.db, await kit.middle(), VCE3_A, {
        minimumAmount: was?.minimum ?? null,
        minimumBasis: (was?.basis ?? null) as 'initial' | 'cumulated' | null,
      }),
    )
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      answers: {},
    })
    expect(signed.answers.paymentMethod).toBe('transfer')
    value(
      await updateShareClass(kit.db, await kit.middle(), VCE3_A, {
        paymentMethods: ['transfer', 'direct_debit'],
      }),
    )
  })
})

describe('who may subscribe a class (BO-61 « Qui peut souscrire », #616, D3 v163)', () => {
  it('takes the basis, the retrocession, the holding routes and the source, and refuses others', async () => {
    const w = await kit.middle()
    const [before] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
    try {
      for (const [field, wrong] of [
        ['minimumBasis', 'per_order'],
        ['minimumUnits', 0],
        ['minimumUnits', 1.5],
        // The column is an `integer`: one more than its largest is refused, not a 500.
        ['minimumUnits', 2_147_483_648],
        ['retrocessionKind', 'some'],
        ['holdingRoutes', ['bearer']],
        ['holdingRoutes', ['unit_linked', 'unit_linked']],
        ['eligibilitySource', '  '],
        ['subscriberKinds', []],
        ['professionalOnly', 'yes'],
      ] as const) {
        expect(
          refusal(await updateShareClass(kit.db, w, VCE3_A, { [field]: wrong })),
          field,
        ).toMatchObject({ status: 400, fields: { [field]: 'invalid' } })
      }
      const written = value(
        await updateShareClass(kit.db, w, VCE3_A, {
          minimumBasis: 'cumulated',
          minimumUnits: 658,
          retrocessionKind: 'none',
          holdingRoutes: ['pure_registered', 'pea_pme'],
          eligibilitySource: 'Règlement, art. 6.3',
        }),
      )
      // The write answers with the read's fields (BO-61), the basis and the units among them.
      expect(written).toMatchObject({ minimumBasis: 'cumulated', minimumUnits: 658 })
      const [after] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
      expect([
        after?.minimumBasis,
        after?.retrocessionKind,
        after?.holdingRoutes,
        after?.eligibilitySource,
      ]).toEqual(['cumulated', 'none', ['pure_registered', 'pea_pme'], 'Règlement, art. 6.3'])
      // None of the routes is none; a basis unread is each order.
      value(
        await updateShareClass(kit.db, w, VCE3_A, {
          holdingRoutes: [],
          minimumBasis: null,
          minimumUnits: null,
          retrocessionKind: null,
        }),
      )
      expect((await lastLine(VCE3_A))?.action).toBe('share_class.updated')
      // The fund's access is read, from its legal form (D3 v163 shows it, read only).
      const shown = value(await getFund(kit.db, await kit.rights(PEOPLE.client, 'investor'), VCE3))
      expect(shown.investorAccess).toBe('retail')
    } finally {
      await kit.db
        .update(t.shareClass)
        .set(before as typeof t.shareClass.$inferInsert)
        .where(eq(t.shareClass.id, VCE3_A))
    }
  })
  it('cites one of the fund’s rules or KIDs, and reads the rules’ words it does not write', async () => {
    const w = await kit.middle()
    const [before] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
    // The seed's words, from the rules of 1 January 2026 (article 6.3).
    expect(before?.eligibilityNotes?.subscriberKinds).toBe('« Tout investisseur », article 6.3.')
    expect(before?.holdingRoutes).toEqual(['pure_registered', 'securities_account', 'pea_pme'])
    const docs = await kit.db
      .select({ id: t.document.id, fundId: t.document.fundId, category: t.document.category })
      .from(t.document)
      .where(or(eq(t.document.category, 'regulation'), eq(t.document.category, 'kid')))
    const own = docs.find((d) => d.fundId === VCE3 && d.category === 'regulation')
    const notOwn = docs.find((d) => d.fundId && d.fundId !== VCE3)
    const [report] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(
        and(
          eq(t.document.fundId, VCE3),
          eq(t.document.class, 'generic'),
          // A document of the fund that is neither its rules nor a KID.
          eq(t.document.category, 'periodic_report'),
        ),
      )
      .limit(1)
    expect(own && notOwn).toBeTruthy()
    try {
      for (const wrong of [notOwn?.id, report?.id].filter(Boolean)) {
        expect(
          refusal(await updateShareClass(kit.db, w, VCE3_A, { eligibilityDocumentId: wrong })),
        ).toMatchObject({ status: 400, fields: { eligibilityDocumentId: 'not_the_funds' } })
      }
      expect(
        refusal(
          await updateShareClass(kit.db, w, VCE3_A, { eligibilityDocumentId: 'a regulation' }),
        ),
      ).toMatchObject({ status: 400, fields: { eligibilityDocumentId: 'invalid' } })
      // The rules' words are the seed's and the migration's: no screen writes them (D3 v163).
      expect(
        refusal(await updateShareClass(kit.db, w, VCE3_A, { eligibilityNotes: { minimum: 'x' } })),
      ).toMatchObject({ status: 400, fields: { eligibilityNotes: 'unknown' } })
      const written = value(
        await updateShareClass(kit.db, w, VCE3_A, { eligibilityDocumentId: own?.id }),
      )
      // The read carries the document and the words, the words unchanged by the write.
      expect(written).toMatchObject({
        eligibilityDocumentId: own?.id,
        eligibilityNotes: before?.eligibilityNotes,
      })
      // Another audience reads the class, not where its conditions are read nor their words.
      const partner = value(
        await getFund(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), VCE3),
      ).shareClasses.find((c) => c.id === VCE3_A)
      expect(partner?.code).toBe('A')
      expect(partner !== undefined && 'eligibilityDocumentId' in partner).toBe(false)
      expect(partner !== undefined && 'eligibilityNotes' in partner).toBe(false)
      const staff = value(
        await getFund(kit.db, await kit.rights(PEOPLE.sales, 'backoffice'), VCE3),
      ).shareClasses.find((c) => c.id === VCE3_A)
      expect(staff?.eligibilityDocumentId).toBe(own?.id)
      // One of the fund's KIDs is taken; deleted, it is no longer the fund's.
      const kid = await fileKid(VCE3, VCE3_A)
      value(await updateShareClass(kit.db, w, VCE3_A, { eligibilityDocumentId: kid }))
      await kit.db.update(t.document).set({ deletedAt: new Date() }).where(eq(t.document.id, kid))
      expect(
        refusal(await updateShareClass(kit.db, w, VCE3_A, { eligibilityDocumentId: kid })),
      ).toMatchObject({ status: 400, fields: { eligibilityDocumentId: 'not_the_funds' } })
      value(await updateShareClass(kit.db, w, VCE3_A, { eligibilityDocumentId: null }))
      const [after] = await kit.db.select().from(t.shareClass).where(eq(t.shareClass.id, VCE3_A))
      expect(after?.eligibilityDocumentId).toBe(null)
    } finally {
      await kit.db
        .update(t.shareClass)
        .set(before as typeof t.shareClass.$inferInsert)
        .where(eq(t.shareClass.id, VCE3_A))
    }
  })
})

describe('a share class added (BO-61 « Ajouter une part »)', () => {
  it('is a draft no portal sees nor takes an order on, until published with its ISIN', async () => {
    const w = await kit.middle()
    expect(
      refusal(
        await addShareClass(kit.db, await sales(), VCE3, {
          code: 'G',
          subscriberKinds: ['natural_person', 'legal_person'],
          unitDecimals: 3,
          channels: ['advised'],
        }),
      ),
    ).toEqual({ ok: false, status: 404 })
    expect(
      refusal(
        await addShareClass(kit.db, w, VCE3, { code: 'a', subscriberKinds: ['natural_person'] }),
      ),
    ).toMatchObject({
      status: 400,
      fields: { code: 'invalid', unitDecimals: 'required', channels: 'required' },
    })
    expect(
      refusal(
        await addShareClass(kit.db, w, VCE3, {
          code: 'A',
          subscriberKinds: ['natural_person', 'legal_person'],
          unitDecimals: 3,
          channels: ['advised'],
        }),
      ),
    ).toMatchObject({ status: 409, current: 'code_taken' })
    // A new class cites one of the fund's own documents, not deleted, as an update does.
    const [elsewhere] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.category, 'regulation'), ne(t.document.fundId, VCE3)))
      .limit(1)
    const gone = await fileKid(VCE3, VCE3_A)
    await kit.db.update(t.document).set({ deletedAt: new Date() }).where(eq(t.document.id, gone))
    for (const wrong of [elsewhere?.id, gone]) {
      expect(wrong).toBeTruthy()
      expect(
        refusal(
          await addShareClass(kit.db, w, VCE3, {
            code: 'G',
            subscriberKinds: ['natural_person'],
            unitDecimals: 3,
            channels: ['advised'],
            eligibilityDocumentId: wrong,
          }),
        ),
      ).toMatchObject({ status: 400, fields: { eligibilityDocumentId: 'not_the_funds' } })
    }
    const draft = value(
      await addShareClass(kit.db, w, VCE3, {
        code: 'F',
        nominal: 10_000,
        minimumAmount: 1_000_000,
        subscriberKinds: ['natural_person', 'legal_person'],
        unitDecimals: 0,
        channels: ['advised'],
      }),
    )
    expect(draft).toMatchObject({ status: 'draft', code: 'F', currency: 'EUR' })
    expect((await lastLine(draft.id))?.action).toBe('share_class.created')
    const codes = async (userId: string, audience: 'partner' | 'backoffice') =>
      value(await getFund(kit.db, await kit.rights(userId, audience), VCE3)).shareClasses.map(
        (c) => c.code,
      )
    expect((await codes(PEOPLE.adviser, 'partner')).includes('F')).toBe(false)
    expect((await codes(PEOPLE.middle, 'backoffice')).includes('F')).toBe(true)
    // The gate the sheet reads before the click (#897), the write's own, for each person.
    const gateOf = async (userId: string) =>
      value(await getFund(kit.db, await kit.rights(userId, 'backoffice'), VCE3)).shareClasses.find(
        (c) => c.id === draft.id,
      )?.publishGate
    expect(await gateOf(PEOPLE.middle)).toBe('isin_missing')
    expect(
      refusal(
        await createDraft(kit.db, await kit.adviser(), {
          holderId: CLIENT_HOLDER,
          shareClassId: draft.id,
          amount: 1_000_000,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { shareClassId: 'not_open' } })
    expect(refusal(await publishShareClass(kit.db, w, draft.id))).toMatchObject({
      status: 400,
      fields: { isin: 'required' },
    })
    expect(
      refusal(await updateShareClass(kit.db, w, draft.id, { isin: 'FR1V63091634' })),
    ).toMatchObject({ status: 409, current: 'isin_taken' })
    value(await updateShareClass(kit.db, w, draft.id, { isin: 'FR0000000001' }))
    expect(await gateOf(PEOPLE.middle)).toBe('kid_missing')
    expect(refusal(await publishShareClass(kit.db, await sales(), draft.id))).toEqual({
      ok: false,
      status: 404,
    })
    // #584: no KID, no publication; and a second look, not the draft's creator's.
    expect(refusal(await publishShareClass(kit.db, await second(), draft.id))).toMatchObject({
      status: 409,
      gate: 'kid_missing',
    })
    const kid = await fileKid(VCE3, draft.id)
    expect(await gateOf(PEOPLE.middle)).toBe('same_person')
    expect(await gateOf(seedId('user', 'staff-middle-office-second'))).toBeNull()
    expect(refusal(await publishShareClass(kit.db, w, draft.id))).toMatchObject({
      status: 409,
      gate: 'same_person',
    })
    expect(value(await publishShareClass(kit.db, await second(), draft.id)).status).toBe(
      'published',
    )
    // Its KID, the staff's while a draft, is now the catalogue's (#583).
    const [filed] = await kit.db.select().from(t.document).where(eq(t.document.id, kid))
    expect(filed?.visibility).toBe('catalogue')
    expect(filed?.publishedAt instanceof Date).toBe(true)
    // Published: no gate to read.
    expect(await gateOf(PEOPLE.middle)).toBeUndefined()
    expect((await codes(PEOPLE.adviser, 'partner')).includes('F')).toBe(true)
    expect(refusal(await publishShareClass(kit.db, w, draft.id))).toMatchObject({
      status: 409,
      current: 'published',
    })
  })
})

describe('an institutional order and a draft class', () => {
  it('is not started on a fund whose only class an entity may take is a draft', async () => {
    // #615: an LP team takes any published class an entity may subscribe. VCE 3's published
    // classes closed to legal persons and insurers for the test, then given back.
    const published = await kit.db
      .select({ id: t.shareClass.id, kinds: t.shareClass.subscriberKinds })
      .from(t.shareClass)
      .where(and(eq(t.shareClass.fundId, VCE3), eq(t.shareClass.status, 'published')))
    const start = async () =>
      createInstitutional(kit.db, await sales(), {
        clientGroupId: seedId('organisation', 'lp2-group'),
        fundId: VCE3,
      })
    try {
      for (const c of published) {
        await kit.db
          .update(t.shareClass)
          .set({
            subscriberKinds: c.kinds
              .filter((k) => k !== 'legal_person' && k !== 'insurer')
              .concat('financial_institution'),
          })
          .where(eq(t.shareClass.id, c.id))
      }
      value(
        await addShareClass(kit.db, await kit.middle(), VCE3, {
          code: 'INST',
          subscriberKinds: ['legal_person'],
          unitDecimals: 3,
          channels: ['direct'],
        }),
      )
      expect(refusal(await start())).toMatchObject({
        status: 400,
        fields: { fundId: 'not_institutional' },
      })
    } finally {
      for (const c of published) {
        await kit.db
          .update(t.shareClass)
          .set({ subscriberKinds: c.kinds })
          .where(eq(t.shareClass.id, c.id))
      }
    }
    // VCE 3's A, « tout investisseur » (art. 6.3), opens it to the team.
    expect((await start()).ok).toBe(true)
    // A class chosen at the start (Salesforce's opportunity, #390): C is held through
    // unit-linked contracts only; each refusal says why.
    const w = await sales()
    const chosen = (code: string) =>
      atomically(kit.db, (tx) =>
        openInstitutional(tx, w, {
          clientGroupId: seedId('organisation', 'lp2-group'),
          fundId: VCE3,
          shareClassId: shareClassId('onevest-capital-europe-3', code),
        }),
      )
    expect(refusal(await chosen('C'))).toMatchObject({
      status: 400,
      fields: { shareClassId: 'not_on_the_platform' },
    })
    // A class for insurers alone is an entity's, LP_2's entities being insurers (#615); one for
    // persons alone is no entity's.
    const E = shareClassId('onevest-capital-europe-3', 'E')
    const [e] = await kit.db
      .select({ kinds: t.shareClass.subscriberKinds })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, E))
    await kit.db
      .update(t.shareClass)
      .set({ subscriberKinds: ['insurer'] })
      .where(eq(t.shareClass.id, E))
    const onE = value(await chosen('E'))
    // Line 2 of BO-21 before the entity is chosen: one of the order's group's entities may take E.
    const line2 = async () =>
      (
        await computeLines(
          kit.db,
          (
            await kit.db.select().from(t.subscription).where(eq(t.subscription.id, onE.id))
          )[0] as typeof onE,
          new Date(),
        )
      ).find((l) => l.n === 2)
    expect((await line2())?.code).toBe('met')
    await kit.db
      .update(t.subscription)
      .set({ clientGroupId: seedId('organisation', 'lp3-group') })
      .where(eq(t.subscription.id, onE.id))
    try {
      expect(await line2()).toMatchObject({ result: 'block', code: 'not_eligible' })
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ clientGroupId: seedId('organisation', 'lp2-group') })
        .where(eq(t.subscription.id, onE.id))
    }
    // Not LP_3's, whose entities are no insurers: the offer is what one of the group's entities
    // may take (« Toute part dont l'entité est éligible »).
    expect(
      refusal(
        await atomically(kit.db, (tx) =>
          openInstitutional(tx, w, {
            clientGroupId: seedId('organisation', 'lp3-group'),
            fundId: VCE3,
            shareClassId: E,
          }),
        ),
      ),
    ).toMatchObject({ status: 400, fields: { shareClassId: 'not_eligible' } })
    // Their catalogues say the same: LP_2's team sees E, LP_3's does not.
    const seesE = async (key: string) =>
      value(await getFund(kit.db, await kit.rights(user(key), 'investor'), VCE3)).shareClasses.some(
        (c) => c.id === E,
      )
    expect([await seesE('lp2-admin'), await seesE('lp3-contact')]).toEqual([true, false])
    await kit.db
      .update(t.shareClass)
      .set({ subscriberKinds: ['natural_person'] })
      .where(eq(t.shareClass.id, E))
    try {
      expect(refusal(await chosen('E'))).toMatchObject({
        status: 400,
        fields: { shareClassId: 'not_eligible' },
      })
      // A person of the group is no entity: a professional client among its persons does not
      // open a class reserved to professional clients when none of its entities is one.
      const LP2 = seedId('organisation', 'lp2-group')
      const before = await kit.db
        .select({ id: t.holder.id, group: t.holder.clientGroupId, mifid: t.holder.mifidCategory })
        .from(t.holder)
        .where(or(eq(t.holder.clientGroupId, LP2), eq(t.holder.id, CLIENT_HOLDER)))
      try {
        await kit.db
          .update(t.shareClass)
          .set({ subscriberKinds: ['natural_person', 'legal_person'], professionalOnly: true })
          .where(eq(t.shareClass.id, E))
        await kit.db
          .update(t.holder)
          .set({ mifidCategory: 'retail' })
          .where(eq(t.holder.clientGroupId, LP2))
        await kit.db
          .update(t.holder)
          .set({ clientGroupId: LP2, mifidCategory: 'professional' })
          .where(eq(t.holder.id, CLIENT_HOLDER))
        expect(refusal(await chosen('E'))).toMatchObject({
          status: 400,
          fields: { shareClassId: 'not_eligible' },
        })
      } finally {
        for (const h of before) {
          await kit.db
            .update(t.holder)
            .set({ clientGroupId: h.group, mifidCategory: h.mifid })
            .where(eq(t.holder.id, h.id))
        }
      }
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ subscriberKinds: e?.kinds ?? [], professionalOnly: false })
        .where(eq(t.shareClass.id, E))
    }
    expect((await chosen('A')).ok).toBe(true)
  })
})

describe('the fund (BO-61): liquidity profile, regime, video', () => {
  it('sets and removes the video with its title; changes a published fund’s facts too', async () => {
    const w = await kit.middle()
    for (const who of [await sales(), await kit.adviser()]) {
      expect(refusal(await updateFund(kit.db, who, VCE3, { taxOption: 'x' }))).toEqual({
        ok: false,
        status: 404,
      })
    }
    expect(
      refusal(await updateFund(kit.db, w, VCE3, { videoUrl: 'https://youtube.com/x' })),
    ).toMatchObject({ status: 400, fields: { videoUrl: 'invalid' } })
    value(
      await updateFund(kit.db, w, VCE3, {
        videoUrl: 'https://vimeo.com/123456',
        videoTitle: 'Présentation du fonds',
      }),
    )
    const shown = value(await getFund(kit.db, await kit.rights(PEOPLE.client, 'investor'), VCE3))
    expect(shown.video).toMatchObject({ id: '123456', title: 'Présentation du fonds' })
    // Another video does not keep the title of the one it replaces.
    const replaced = value(await updateFund(kit.db, w, VCE3, { videoUrl: 'https://vimeo.com/7' }))
    // Answered as `GET funds/{id}` reads it.
    expect(replaced.video).toMatchObject({ id: '7', title: null })
    value(await updateFund(kit.db, w, VCE3, { videoUrl: null }))
    const [fund] = await kit.db
      .select({ url: t.fund.videoUrl, title: t.fund.videoTitle, type: t.fund.fundType })
      .from(t.fund)
      .where(eq(t.fund.id, VCE3))
    expect(fund).toMatchObject({ url: null, title: null })
    expect(refusal(await updateFund(kit.db, w, VCE3, { videoTitle: 'Seul' }))).toMatchObject({
      status: 400,
      fields: { videoTitle: 'no_video' },
    })
    // A published fund's facts change during a demonstration too (the owner, 30 November 2026);
    // BO-94's reset gives back the published values.
    const other = fund?.type === 'evergreen' ? 'closed_ended' : 'evergreen'
    const changed = value(await updateFund(kit.db, w, VCE3, { fundType: other, isEltif: true }))
    expect([changed.fundType, changed.isEltif]).toEqual([other, true])
    expect((await lastLine(VCE3))?.action).toBe('fund.updated')
    value(await updateFund(kit.db, w, VCE3, { fundType: fund?.type, isEltif: false }))
  })

  it('sets the dealing calendar the journeys read, refusing one that does not hold', async () => {
    const w = await kit.middle()
    const [was] = await kit.db
      .select({ c: t.fund.dealingCalendar })
      .from(t.fund)
      .where(eq(t.fund.id, VCE3))
    for (const dealingCalendar of [
      { subscriptionStart: '2026-12-31', subscriptionEnd: '2026-01-01' },
      { rule: { weekday: 9, time: '12:00', timeZone: 'Europe/Paris' } },
      { subscriptionEnd: '2026-02-30' },
      { colour: 'navy' },
    ]) {
      expect(
        refusal(await updateFund(kit.db, w, VCE3, { dealingCalendar })),
        JSON.stringify(dealingCalendar),
      ).toMatchObject({ status: 400, fields: { dealingCalendar: 'invalid' } })
    }
    const calendar = {
      subscriptionEnd: '2027-06-30',
      rule: { weekday: 3, time: '17:00', timeZone: 'Europe/Paris' },
    }
    const saved = value(await updateFund(kit.db, w, VCE3, { dealingCalendar: calendar }))
    expect(saved.dealing?.rule).toEqual(calendar.rule)
    value(await updateFund(kit.db, w, VCE3, { dealingCalendar: was?.c ?? null }))
  })
})

describe('the net asset values (BO-62)', () => {
  it('adds a value with its source, refuses a second for the day, and locks one a run used', async () => {
    const w = await kit.middle()
    expect(
      refusal(
        await addNav(kit.db, w, {
          shareClassId: VCE3_A,
          date: '2999-01-01',
          value: '-1',
          sourceText: '',
        }),
      ),
    ).toMatchObject({
      status: 400,
      fields: { date: 'future', value: 'invalid', sourceText: 'required' },
    })
    expect(
      refusal(
        await addNav(kit.db, w, {
          shareClassId: VCE3_A,
          date: '2026-02-30',
          value: '1',
          sourceText: 'x',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { date: 'invalid' } })
    const nav = value(
      await addNav(kit.db, w, {
        shareClassId: VCE3_A,
        date: '2026-11-27',
        value: '158.51',
        sourceText: 'Publication du fonds',
      }),
    )
    // Answered as BO-62's history lists it.
    expect(nav).toMatchObject({
      value: '158.510000',
      enteredBy: { userId: PEOPLE.middle },
      usedBy: null,
    })
    expect(
      refusal(
        await addNav(kit.db, w, {
          shareClassId: VCE3_A,
          date: '2026-11-27',
          value: '159',
          sourceText: 'Publication du fonds',
        }),
      ),
    ).toMatchObject({ status: 409, current: 'nav_exists' })
    expect(
      refusal(
        await addNav(kit.db, await kit.as(PEOPLE.compliance, 'backoffice'), {
          shareClassId: VCE3_A,
          date: '2026-11-26',
          value: '159',
          sourceText: 'x',
        }),
      ),
    ).toEqual({ ok: false, status: 404 })
    // BO-62 is the middle office's alone: not the administrator's, who sets the fund (BO-61).
    expect(
      refusal(
        await addNav(kit.db, await admin(), {
          shareClassId: VCE3_A,
          date: '2026-11-26',
          value: '159',
          sourceText: 'x',
        }),
      ),
    ).toEqual({ ok: false, status: 404 })
    expect(refusal(await updateNav(kit.db, await admin(), nav.id, { value: '1' }))).toEqual({
      ok: false,
      status: 404,
    })
    expect(
      refusal(await updateNav(kit.db, w, nav.id, { date: '2026-11-26', value: null })),
    ).toMatchObject({ status: 400, fields: { date: 'unknown' } })
    expect(refusal(await updateNav(kit.db, w, nav.id, { value: null }))).toMatchObject({
      status: 400,
      fields: { value: 'invalid' },
    })
    // The same value written otherwise is no correction.
    const lines = async () =>
      (
        await kit.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(eq(t.timelineEvent.action, 'nav.corrected'))
      ).length
    const before = await lines()
    value(await updateNav(kit.db, w, nav.id, { value: '158.5100' }))
    expect(await lines()).toBe(before)
    value(await updateNav(kit.db, w, nav.id, { value: '158.52' }))
    expect((await lastLine(VCE3_A))?.action).toBe('nav.corrected')

    const history = value(
      await listNavs(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), VCE3_A),
    )
    const entry = history.items.find((n) => n.id === nav.id)
    expect(entry).toMatchObject({
      value: '158.520000',
      source: 'Publication du fonds',
      enteredBy: { userId: PEOPLE.middle },
      usedBy: null,
    })
    await kit.db.insert(t.centralisation).values({
      shareClassId: VCE3_A,
      cutOffDate: '2026-11-27',
      navId: nav.id,
      runBy: PEOPLE.middle,
      subscriptionIds: [],
    })
    expect(refusal(await updateNav(kit.db, w, nav.id, { value: '1' }))).toMatchObject({
      status: 409,
      current: 'nav_used',
    })
    const after = value(
      await listNavs(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), VCE3_A),
    )
    expect(after.items.find((n) => n.id === nav.id)?.usedBy).toMatchObject({
      cutOffDate: '2026-11-27',
    })
    expect(
      refusal(await listNavs(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), VCE3_A)),
    ).toEqual({ ok: false, status: 404 })
  })

  it('lists them newest first, a page at a time', async () => {
    const rights = await kit.rights(PEOPLE.middle, 'backoffice')
    const all = value(await listNavs(kit.db, rights, VCE3_A, { limit: 100 })).items
    expect(all.length > 2).toBe(true)
    const dates = all.map((n) => n.date)
    expect(dates).toEqual([...dates].sort().reverse())
    const first = value(await listNavs(kit.db, rights, VCE3_A, { limit: 2 }))
    expect(first.items.map((n) => n.id)).toEqual(all.slice(0, 2).map((n) => n.id))
    const second = value(await listNavs(kit.db, rights, VCE3_A, { limit: 2, cursor: first.next }))
    expect(second.items.map((n) => n.id)).toEqual(all.slice(2, 4).map((n) => n.id))
  })

  it('takes a document of the fund as its source, never another fund’s', async () => {
    const w = await kit.middle()
    const [own] = await kit.db
      .select({ id: t.document.id, title: t.document.title })
      .from(t.document)
      .where(and(eq(t.document.fundId, VCE3), eq(t.document.class, 'generic')))
      .limit(1)
    const notOwn = (
      await kit.db.select({ id: t.document.id, fundId: t.document.fundId }).from(t.document)
    ).find((d) => d.fundId && d.fundId !== VCE3)
    expect(
      refusal(
        await addNav(kit.db, w, {
          shareClassId: VCE3_A,
          date: '2026-11-20',
          value: '157',
          sourceDocumentId: notOwn?.id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { sourceDocumentId: 'unknown' } })
    const nav = value(
      await addNav(kit.db, w, {
        shareClassId: VCE3_A,
        date: '2026-11-20',
        value: '157',
        sourceDocumentId: own?.id,
      }),
    )
    expect(nav).toMatchObject({ sourceDocumentId: own?.id, source: own?.title })
  })
})

describe('an order opened before a change (BO-61, new subscriptions only)', () => {
  it('is checked by BO-21 against its class and its fund as they stood when it was opened', async () => {
    const [was] = await kit.db
      .select({ minimum: t.shareClass.minimumAmount, fee: t.shareClass.entryFeeDirectBp })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, VCE3_A))
    const signed = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    const lineOne = async () =>
      value(await getChecks(kit.db, middle, signed.id)).lines.find((l) => l.n === 1)
    expect(await lineOne()).toMatchObject({
      result: 'ok',
      params: { minimum: String(was?.minimum) },
    })
    // Two changes after the opening: the first one's « before » is what the order was opened with.
    value(await updateShareClass(kit.db, await kit.middle(), VCE3_A, { minimumAmount: 5_000_000 }))
    value(await updateShareClass(kit.db, await kit.middle(), VCE3_A, { minimumAmount: 3_000_000 }))
    expect(await lineOne()).toMatchObject({
      result: 'ok',
      params: { minimum: String(was?.minimum) },
    })
    // The fund's regime, changed after the opening, is not the order's either.
    const [fundRow] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    value(await updateFund(kit.db, await kit.middle(), VCE3, { isEltif: !fundRow?.isEltif }))
    const [now] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    expect(now?.isEltif).toBe(!fundRow?.isEltif)
    expect(
      (await fundAt(kit.db, now as typeof t.fund.$inferSelect, signed.createdAt)).isEltif,
    ).toBe(fundRow?.isEltif)
    value(await updateFund(kit.db, await kit.middle(), VCE3, { isEltif: fundRow?.isEltif }))
    value(
      await updateShareClass(kit.db, await kit.middle(), VCE3_A, {
        minimumAmount: was?.minimum ?? null,
      }),
    )
  })

  it('is signed under the regime its fund had when it was opened', async () => {
    const [fundRow] = await kit.db.select().from(t.fund).where(eq(t.fund.id, VCE3))
    expect(fundRow?.isEltif).toBe(false)
    // Made an ELTIF once the order is opened: no withdrawal period for this order.
    const signed = await kit.advisedToSigned({
      shareClassId: VCE3_A,
      amount: 2_500_000,
      opened: async () => {
        value(
          await updateFund(kit.db, await kit.middle(), VCE3, {
            isEltif: true,
            withdrawalPeriodDays: 14,
          }),
        )
      },
    })
    expect(signed.withdrawalEndsAt).toBe(null)
    const middle = await kit.rights(PEOPLE.middle, 'backoffice')
    const lines = value(await getChecks(kit.db, middle, signed.id)).lines
    expect(lines.find((l) => l.n === 14)?.code).toBe('not_eltif')
    value(
      await updateFund(kit.db, await kit.middle(), VCE3, {
        isEltif: false,
        withdrawalPeriodDays: fundRow?.withdrawalPeriodDays ?? null,
      }),
    )
  })

  it('reads no debit, and asks no exception, on a class that did not offer it', async () => {
    value(
      await updateShareClass(kit.db, await kit.middle(), VCE3_A, { paymentMethods: ['transfer'] }),
    )
    // Signed after the class stopped offering it: by transfer, and no debit offered since.
    const draft = await kit.advisedToSigned({ shareClassId: VCE3_A, amount: 2_500_000 })
    const read = value(
      await getSubscription(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), draft.id),
    )
    expect(read.paymentMethod).toMatchObject({ method: 'transfer', directDebitOffered: false })
    expect(
      refusal(await askDebitException(kit.db, await kit.middle(), draft.id, 'Accord du client')),
    ).toMatchObject({ status: 400, fields: { paymentMethod: 'transfer_only' } })
    value(
      await updateShareClass(kit.db, await kit.middle(), VCE3_A, {
        paymentMethods: ['transfer', 'direct_debit'],
      }),
    )
  })

  it('keeps the divisibility of a class while an order on it is in progress', async () => {
    const w = await kit.middle()
    const cls = value(
      await addShareClass(kit.db, w, VCE3, {
        code: 'K',
        isin: 'FR0000000002',
        subscriberKinds: ['natural_person', 'legal_person'],
        unitDecimals: 2,
        channels: ['advised'],
      }),
    )
    await fileKid(VCE3, cls.id)
    value(await publishShareClass(kit.db, await second(), cls.id))
    // The client's firm distributes it, as it does class A.
    const [agreement] = await kit.db
      .select()
      .from(t.distributionAgreement)
      .where(eq(t.distributionAgreement.shareClassId, VCE3_A))
      .limit(1)
    const { id: _, ...copy } = agreement as typeof t.distributionAgreement.$inferSelect
    await kit.db.insert(t.distributionAgreement).values({ ...copy, shareClassId: cls.id })
    value(
      await createDraft(kit.db, await kit.adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: cls.id,
        amount: 2_500_000,
      }),
    )
    expect(refusal(await updateShareClass(kit.db, w, cls.id, { unitDecimals: 0 }))).toMatchObject({
      status: 409,
      current: 'orders_in_progress',
    })
  })
})

describe('what a body may name', () => {
  it('is a field of the table, never a key every object inherits', async () => {
    const w = await kit.middle()
    for (const key of ['toString', 'hasOwnProperty', 'constructor']) {
      expect(refusal(await updateShareClass(kit.db, w, VCE3_A, { [key]: 1 })), key).toMatchObject({
        status: 400,
        fields: { [key]: 'unknown' },
      })
      expect(refusal(await updateFund(kit.db, w, VCE3, { [key]: 1 })), key).toMatchObject({
        status: 400,
        fields: { [key]: 'unknown' },
      })
    }
  })

  it('takes no deleted document as the source of a value', async () => {
    const [doc] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.fundId, VCE3), eq(t.document.class, 'generic')))
      .limit(1)
    await kit.db
      .update(t.document)
      .set({ deletedAt: new Date() })
      .where(eq(t.document.id, doc?.id as string))
    expect(
      refusal(
        await addNav(kit.db, await kit.middle(), {
          shareClassId: VCE3_A,
          date: '2026-11-19',
          value: '156',
          sourceDocumentId: doc?.id,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { sourceDocumentId: 'unknown' } })
    await kit.db
      .update(t.document)
      .set({ deletedAt: null })
      .where(eq(t.document.id, doc?.id as string))
  })
})

/** BO-60 « Fonds » (D3 v160): the staff's group and next date of each fund, and what they open. */
describe('listFunds for the back office (BO-60)', () => {
  // The seed dates its examples from the day it runs: the list is read that day too.
  const NOW = new Date()
  const all = async (userId: string, audience: 'backoffice' | 'partner' | 'investor') =>
    value(
      await listFunds(kit.db, await kit.rights(userId, audience), { open: false, limit: 100 }, NOW),
    )
  it('says a fund’s next centralisation, else its next event to come, and which are LP examples', async () => {
    const page = await all(PEOPLE.middle, 'backoffice')
    const of = (name: string) => page.items.find((f) => f.name === name)
    expect(of('1vest Capital Europe 3')).toMatchObject({
      institutional: false,
      subscribing: true,
      nextDate: { kind: 'centralisation', time: '12:00' },
    })
    expect(of('Cap Innovation Patrimoine N°10')).toMatchObject({ subscribing: false })
    // The seed dates its examples from the Paris day it runs (foundations 14): CIP 10's
    // distribution falls 22 days after it, whatever day the suite runs.
    expect(of('Cap Innovation Patrimoine N°10')?.nextDate).toEqual({
      kind: 'distribution',
      day: dayPlus(parisDay(new Date()), 22),
      example: true,
    })
    // An LP example: none of its classes opens to a person; its events before today are past.
    expect(of('1vest Direct Lending VIII')).toMatchObject({
      institutional: true,
      nextDate: { kind: 'capital_call', day: dayPlus(parisDay(new Date()), 2) },
    })
    expect(of('1vest Scale-up Fund IV')).toMatchObject({ institutional: true, nextDate: null })
    expect(of('1vest Yield Credit')?.institutional).toBe(false)
    expect(page.may).toEqual({ fund: true, nav: true, events: true })
    // Sales read the list and open none of its pages (#897).
    expect((await all(PEOPLE.sales, 'backoffice')).may).toEqual({
      fund: false,
      nav: false,
      events: false,
    })
  })

  it('closes a fund past its published end, by the day an order is checked', async () => {
    const [before] = await kit.db
      .select({ calendar: t.fund.dealingCalendar })
      .from(t.fund)
      .where(eq(t.fund.id, VCE3))
    await kit.db
      .update(t.fund)
      .set({ dealingCalendar: { ...(before?.calendar ?? {}), subscriptionEnd: '2026-12-06' } })
      .where(eq(t.fund.id, VCE3))
    try {
      const page = await all(PEOPLE.middle, 'backoffice')
      const vce3 = page.items.find((f) => f.id === VCE3)
      expect(vce3?.subscribing).toBe(false)
      expect(vce3?.nextDate?.kind === 'centralisation').toBe(false)
    } finally {
      await kit.db
        .update(t.fund)
        .set({ dealingCalendar: before?.calendar ?? null })
        .where(eq(t.fund.id, VCE3))
    }
  })

  it('serves none of it to a partner or an investor', async () => {
    for (const [who, audience] of [
      [PEOPLE.adviser, 'partner'],
      [PEOPLE.client, 'investor'],
    ] as const) {
      const page = await all(who, audience)
      expect(page.items.length).toBeGreaterThan(0)
      const extra = (f: object) => ['institutional', 'subscribing', 'nextDate'].some((k) => k in f)
      expect(page.items.some(extra)).toBe(false)
      expect('may' in page).toBe(false)
    }
  })
})

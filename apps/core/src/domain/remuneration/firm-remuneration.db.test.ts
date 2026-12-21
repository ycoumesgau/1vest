import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { attestationContent, getAttestation } from '../households/attestation'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { getFirmRemuneration, markAttestationRead, staffAttestationPdf } from './firm-remuneration'

/**
 * BO-51 « Rémunération » (D3 v145 `BO-51-remuneration`, `BO-51-compte`): the firm's statements
 * as BO-84 reads them, the paid of the year, its attestation with its counts and joined list, the
 * year before, its billing account; « Marquer comme lue ». The retrocession staff only.
 */
let kit: Kit
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const LORMEL = seedId('organisation', 'firm-lormel')
const NADIA = seedId('user', 'adviser-admin')
const LORMEL_2026 = seedId('quality_attestation', 'firm-lormel:2026:1')
const NOW = new Date('2026-12-06T10:00:00Z')

const middle = () => kit.as(PEOPLE.middle, 'backoffice', NOW)
const read = async (
  firm = HELIANTHE,
  key = PEOPLE.middle,
  audience: 'backoffice' | 'partner' = 'backoffice',
) => {
  const w = await kit.as(key, audience, NOW)
  return getFirmRemuneration(kit.db, w.rights, firm, NOW)
}
const attestation = async (id: string) =>
  (await kit.db.select().from(t.qualityAttestation).where(eq(t.qualityAttestation.id, id)))[0]

/** Nadia's 2026 attestation as she sends it: the draft's content, computed from her reviews. */
async function helianthSends() {
  const nadia = await kit.as(NADIA, 'partner', NOW)
  const facts = value(await attestationContent(kit.db, nadia, 2026))
  await kit.db
    .update(t.qualityAttestation)
    .set({
      status: 'sent',
      step: 3,
      signedBy: NADIA,
      signedAt: new Date('2026-11-28T15:00:00Z'),
      content: facts.content,
      services: { statement: true, range: true, other: null },
    })
    .where(
      and(eq(t.qualityAttestation.adviserFirmId, HELIANTHE), eq(t.qualityAttestation.year, 2026)),
    )
  return facts.content
}

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 as BO-84 launches it: the seed leaves it to the demo (#438).
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

describe('getFirmRemuneration (BO-51 « Rémunération »)', () => {
  it('serves the middle office, and sales with no button; anyone else reads « introuvable »', async () => {
    const mo = value(await read())
    expect(mo.acts).toBe(true)
    // Sales reads the tab, acts on nothing, and never sees an account whole (D3 v180, state 8).
    const sales = value(await read(HELIANTHE, PEOPLE.sales))
    expect(sales.acts).toBe(false)
    expect(sales.statements.map((s) => s.id)).toEqual(mo.statements.map((s) => s.id))
    expect(sales.billing.iban).toBeNull()
    expect(value(await read(LORMEL, PEOPLE.sales)).firm.id).toBe(LORMEL)
    // On a firm with statements and on one with none, whose read lists no statement to refuse.
    for (const key of [PEOPLE.compliance, PEOPLE.admin])
      for (const firm of [HELIANTHE, LORMEL])
        expect(refusal(await read(firm, key))).toMatchObject({ status: 404 })
    expect(refusal(await read(HELIANTHE, NADIA, 'partner'))).toMatchObject({ status: 404 })
    // Not a firm: a client group, an unknown id.
    expect(refusal(await read(seedId('organisation', 'lp2-vie')))).toMatchObject({ status: 404 })
    expect(refusal(await read('00000000-0000-4000-8000-000000000000'))).toMatchObject({
      status: 404,
    })
  })

  it("gives the firm's statements, the most recent first, by their ends, and the paid of the year", async () => {
    const v = value(await read())
    expect(v.firm).toEqual({ id: HELIANTHE, name: 'Hélianthe Patrimoine', vatRegime: 'standard' })
    expect(v.statements.length).toBeGreaterThan(0)
    const starts = v.statements.map((s) => s.period.start)
    expect(starts).toEqual([...starts].sort().reverse())
    expect(v.statements.every((s) => s.firm.id === HELIANTHE)).toBe(true)
    expect(v.statements.every((s) => s.billing.iban === null)).toBe(true)
    expect(v.statements.every((s) => !('groups' in s))).toBe(true)
    // D3 v145: 2 623,02 € (T2) and 2 174,10 € (T1), before tax.
    expect(v.paid).toEqual({ year: 2026, amount: 479712 })
    // A statement paid in another year is left out of « Payé en 2026 ».
    const t1 = v.statements.find((s) => s.status === 'paid' && s.amountBeforeTax === 217410)
    if (!t1?.paidOn) throw new Error('no T1')
    const one = eq(t.retroStatement.id, t1.id)
    await kit.db.update(t.retroStatement).set({ paidOn: '2025-12-20' }).where(one)
    const other = value(await read()).paid
    await kit.db.update(t.retroStatement).set({ paidOn: t1.paidOn }).where(one)
    expect(other).toEqual({ year: 2026, amount: 262302 })
    expect(v.billing.state).toBe('verified')
    // The whole account only while it waits to be checked: withheld once verified, served
    // to « Vérifier le compte » while to check, never on a statement.
    expect(v.billing.iban).toBeNull()
    const firm = eq(t.organisation.id, HELIANTHE)
    const [was] = await kit.db
      .select({
        iban: t.organisation.billingIban,
        on: t.organisation.billingIbanVerifiedOn,
        by: t.organisation.billingIbanVerifiedBy,
      })
      .from(t.organisation)
      .where(firm)
    if (!was?.iban) throw new Error('no account')
    await kit.db
      .update(t.organisation)
      .set({ billingIbanVerifiedOn: null, billingIbanVerifiedBy: null })
      .where(firm)
    const checking = value(await read())
    // Sales reads it to check with no button, and never whole (D3 v180, state 8).
    const salesChecking = value(await read(HELIANTHE, PEOPLE.sales))
    await kit.db
      .update(t.organisation)
      .set({ billingIbanVerifiedOn: was.on, billingIbanVerifiedBy: was.by })
      .where(firm)
    expect(checking.billing.state).toBe('to_check')
    expect(checking.billing.iban).toBe(was.iban.replace(/\s/g, '').toUpperCase())
    expect(checking.statements.every((s) => s.billing.iban === null)).toBe(true)
    expect(salesChecking.billing.state).toBe('to_check')
    expect(salesChecking.billing.iban).toBeNull()
    // Hélianthe's 2026 attestation is a draft: nothing received, nothing the year before; the
    // box is the 2026 one, « Non reçue », its Q3 statement waiting for it (D3 v180, state 1).
    expect(v.year).toBe(2026)
    expect(v.attestation).toBeNull()
    expect(v.previous).toBeNull()
  })

  it('gives a sent attestation with its counts, its signer and its joined list', async () => {
    const v = value(await read(LORMEL))
    const a = v.attestation
    if (!a) throw new Error('no attestation')
    expect(a).toMatchObject({ id: LORMEL_2026, year: 2026, version: 1, status: 'sent', read: null })
    expect(a.signer.name).toBeTruthy()
    expect(a.counts.households).toBe(a.list.length)
    expect(a.list.every((h) => h.holderId !== null && h.people.length === h.clients.length)).toBe(
      true,
    )
    expect(a.list.every((h) => h.reportId === null)).toBe(true)
  })

  it("links a household to its first client's file and to the report of its review", async () => {
    const content = await helianthSends()
    const a = value(await read()).attestation
    if (!a) throw new Error('no attestation')
    expect(a.signer).toEqual({ name: 'Nadia Ferrand', civility: 'Mme' })
    expect(a.counts).toMatchObject({ households: content.households, done: content.done })
    const joined = a.list.filter((h) => h.lines.some((l) => l.report))
    expect(joined.length).toBeGreaterThan(0)
    expect(joined.every((h) => h.reportId !== null)).toBe(true)
    expect(a.list.filter((h) => h.reportId !== null)).toEqual(joined)
    for (const h of a.list) {
      const first = h.clients[0]?.personId
      const [holder] = await kit.db
        .select({ id: t.holder.id })
        .from(t.holder)
        .where(and(eq(t.holder.personId, first ?? ''), eq(t.holder.type, 'person')))
      expect(h.holderId).toBe(holder?.id)
    }
    const santerre = a.list.find((h) => h.grouped && h.people.length > 1)
    expect(santerre?.people.every((p) => p.firstNames && p.lastName)).toBe(true)
    // A report deleted since is linked no more: the household keeps its line, without the file.
    const [one] = joined
    if (!one?.reportId) throw new Error('no report')
    const gone = eq(t.document.id, one.reportId)
    await kit.db.update(t.document).set({ deletedAt: NOW }).where(gone)
    const after = value(await read()).attestation?.list
    await kit.db.update(t.document).set({ deletedAt: null }).where(gone)
    expect(after?.find((h) => h.householdId === one.householdId)?.reportId).toBeNull()
    // A later report of the same client for another year, or filed by another firm, is not the
    // one the year's review joined.
    const person = one.clients[0]?.personId
    if (!person) throw new Error('no client')
    const [elsewhere] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: LORMEL, name: 'Foyer ailleurs' })
      .returning({ id: t.household.id })
    if (!elsewhere) throw new Error('no household')
    await kit.db.insert(t.householdMember).values({
      householdId: elsewhere.id,
      adviserFirmId: LORMEL,
      personId: person,
      startedOn: '2026-01-01',
      endedOn: '2026-12-01',
    })
    // Lormel's own report: a review's report is a file of the review's firm.
    const [file] = await kit.db.select().from(t.document).where(eq(t.document.id, one.reportId))
    if (!file) throw new Error('no report file')
    const { id: _id, ...copy } = file
    const [theirs] = await kit.db
      .insert(t.document)
      .values({ ...copy, adviserFirmId: LORMEL, storageKey: `${file.storageKey}-lormel` })
      .returning({ id: t.document.id })
    const [theirsToo] = await kit.db
      .insert(t.document)
      .values({ ...copy, storageKey: `${file.storageKey}-2027` })
      .returning({ id: t.document.id })
    if (!theirs || !theirsToo) throw new Error('no copy')
    const review = (
      adviserFirmId: string,
      householdId: string,
      year: number,
      on: string,
      reportDocumentId: string,
    ) => ({
      adviserFirmId,
      householdId,
      personId: person,
      year,
      reviewedOn: on,
      outcome: 'done' as const,
      channel: 'video' as const,
      reportDocumentId,
      recordedBy: PEOPLE.middle,
      recordedAt: NOW,
    })
    const added = await kit.db
      .insert(t.clientReview)
      .values([
        review(HELIANTHE, one.householdId, 2027, '2027-01-10', theirsToo.id),
        review(LORMEL, elsewhere.id, 2026, '2026-12-05', theirs.id),
      ])
      .returning({ id: t.clientReview.id })
    const crossed = value(await read()).attestation?.list
    await kit.db.delete(t.clientReview).where(
      inArray(
        t.clientReview.id,
        added.map((r) => r.id),
      ),
    )
    await kit.db.delete(t.householdMember).where(eq(t.householdMember.householdId, elsewhere.id))
    await kit.db.delete(t.household).where(eq(t.household.id, elsewhere.id))
    await kit.db.delete(t.document).where(inArray(t.document.id, [theirs.id, theirsToo.id]))
    expect(crossed?.find((h) => h.householdId === one.householdId)?.reportId).toBe(one.reportId)
  })

  it('gives the year before, its version in force, read or not', async () => {
    const signedAt = new Date('2026-01-22T10:00:00Z')
    const readAt = new Date('2026-01-23T10:00:00Z')
    const sent = await attestation(LORMEL_2026)
    if (!sent?.signedBy || !sent.content) throw new Error('no attestation 2026')
    const base = {
      adviserFirmId: LORMEL,
      year: 2025,
      services: { statement: true, range: true, other: null },
      startedBy: sent.signedBy,
      signedBy: sent.signedBy,
      content: sent.content,
    }
    // A year missing between them: the year before is not one sent two years earlier.
    await kit.db.insert(t.qualityAttestation).values({
      ...base,
      year: 2024,
      version: 1,
      status: 'sent',
      signedAt: new Date('2025-01-15T10:00:00Z'),
    })
    expect(value(await read(LORMEL)).previous).toBeNull()
    await kit.db.insert(t.qualityAttestation).values([
      { ...base, version: 1, status: 'replaced', signedAt: new Date('2026-01-10T10:00:00Z') },
      {
        ...base,
        version: 2,
        status: 'read',
        signedAt,
        correctionReason: 'Une revue oubliée.',
        reviewedBy: PEOPLE.middle,
        reviewedAt: readAt,
      },
    ])
    const v = value(await read(LORMEL))
    expect(v.attestation?.year).toBe(2026)
    expect(v.previous).toEqual({
      year: 2025,
      version: 2,
      signedAt,
      read: { at: readAt, name: expect.any(String) },
    })
    const pdf = value(
      await staffAttestationPdf(kit.db, (await middle()).rights, LORMEL, 2025, 'fr'),
    )
    expect(Buffer.from(pdf.bytes).subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.fileName).toMatch(/2025/)
    // The version in force, never the one it replaced; that one by its number (« Ouvrir la
    // version 1 », D3 v180, state 3), and no version that does not exist.
    expect(pdf.version).toBe(2)
    const middleRights = (await middle()).rights
    expect(
      value(await staffAttestationPdf(kit.db, middleRights, LORMEL, 2025, 'fr', 1)).version,
    ).toBe(1)
    for (const version of [3, 0, 1.5])
      expect(
        refusal(await staffAttestationPdf(kit.db, middleRights, LORMEL, 2025, 'fr', version)),
      ).toMatchObject({ status: 404 })
    // Sales opens it too (« Ouvrir l'attestation 2025 », D3 v180, state 8); compliance does not.
    const sales = await kit.as(PEOPLE.sales, 'backoffice', NOW)
    expect(value(await staffAttestationPdf(kit.db, sales.rights, LORMEL, 2025, 'fr')).version).toBe(
      2,
    )
    const compliance = await kit.as(PEOPLE.compliance, 'backoffice', NOW)
    expect(
      refusal(await staffAttestationPdf(kit.db, compliance.rights, LORMEL, 2025, 'fr')),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await staffAttestationPdf(kit.db, (await middle()).rights, LORMEL, 2023, 'fr')),
    ).toMatchObject({ status: 404 })
  })
})

describe('a corrected attestation (D3 v180, state 3)', () => {
  it('says the version it replaces, when that one was received and read', async () => {
    class Rollback extends Error {}
    let v: Awaited<ReturnType<typeof getFirmRemuneration>> | undefined
    const first = await attestation(LORMEL_2026)
    if (!first?.signedAt || !first.content) throw new Error('no attestation 2026')
    const readAt = new Date('2026-11-30T08:12:00Z')
    await kit.db
      .transaction(async (tx) => {
        await tx
          .update(t.qualityAttestation)
          .set({ status: 'replaced', reviewedBy: PEOPLE.middle, reviewedAt: readAt })
          .where(eq(t.qualityAttestation.id, LORMEL_2026))
        const { id: _id, ...rest } = first
        await tx.insert(t.qualityAttestation).values({
          ...rest,
          version: 2,
          status: 'sent',
          signedAt: new Date('2026-12-01T10:00:00Z'),
          correctionReason: 'Revue enregistrée au mauvais foyer',
          reviewedBy: null,
          reviewedAt: null,
        })
        const w = await kit.as(PEOPLE.middle, 'backoffice', NOW)
        v = await getFirmRemuneration(tx as unknown as typeof kit.db, w.rights, LORMEL, NOW)
        throw new Rollback()
      })
      .catch((e: unknown) => {
        if (!(e instanceof Rollback)) throw e
      })
    const a = value(v as NonNullable<typeof v>).attestation
    expect(a).toMatchObject({
      version: 2,
      status: 'sent',
      correctionReason: 'Revue enregistrée au mauvais foyer',
      replaced: {
        version: 1,
        signedAt: first.signedAt,
        read: { at: readAt, name: expect.any(String) },
      },
    })
    // A first version replaces none.
    expect(value(await read(LORMEL)).attestation?.replaced).toBeNull()
  })
})

describe('markAttestationRead (« Marquer comme lue »)', () => {
  it('records who read the version in force and when, on the timeline, and nothing else', async () => {
    const before = await kit.db.select().from(t.retroStatement)
    const w = await middle()
    expect(refusal(await markAttestationRead(kit.db, w, LORMEL, 2026, {}))).toMatchObject({
      status: 400,
    })
    // The version read was corrected since: read it again.
    expect(
      refusal(await markAttestationRead(kit.db, w, LORMEL, 2026, { version: 2 })),
    ).toMatchObject({ status: 409, current: 'corrected' })
    expect(value(await markAttestationRead(kit.db, w, LORMEL, 2026, { version: 1 }))).toEqual({
      readAt: NOW,
    })
    expect(await attestation(LORMEL_2026)).toMatchObject({
      status: 'read',
      reviewedBy: PEOPLE.middle,
      reviewedAt: NOW,
    })
    const [line] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, LORMEL),
          eq(t.timelineEvent.action, 'quality_attestation.read'),
        ),
      )
    expect(line).toMatchObject({
      actorUserId: PEOPLE.middle,
      after: { version: 1, year: 2026 },
      visibleToClient: 'no',
    })
    // The firm head sees the reading on PAR-60, « Lue par 1vest le 06/12/2026 » (D2).
    const signer = (await attestation(LORMEL_2026))?.signedBy
    if (!signer) throw new Error('no signer')
    const firm = value(await getAttestation(kit.db, await kit.as(signer, 'partner', NOW), 2026))
    expect(firm.versions.find((v) => v.version === 1)?.readOn).toBe('2026-12-06')
    // The statements were lifted at the attestation's receipt: the reading changes none.
    expect(await kit.db.select().from(t.retroStatement)).toEqual(before)
    expect(
      refusal(await markAttestationRead(kit.db, w, LORMEL, 2026, { version: 1 })),
    ).toMatchObject({ status: 409, current: 'read' })
    expect(value(await read(LORMEL)).attestation?.read).toEqual({
      at: NOW,
      name: expect.any(String),
    })
  })

  it('refuses anyone but the middle office, a year with nothing sent, another firm', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice', NOW)
    expect(
      refusal(await markAttestationRead(kit.db, sales, HELIANTHE, 2026, { version: 1 })),
    ).toMatchObject({ status: 404 })
    const nadia = await kit.as(NADIA, 'partner', NOW)
    expect(
      refusal(await markAttestationRead(kit.db, nadia, HELIANTHE, 2026, { version: 1 })),
    ).toMatchObject({ status: 404 })
    const w = await middle()
    expect(
      refusal(await markAttestationRead(kit.db, w, LORMEL, 2023, { version: 1 })),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(
        await markAttestationRead(kit.db, w, seedId('organisation', 'lp2-vie'), 2026, {
          version: 1,
        }),
      ),
    ).toMatchObject({ status: 404 })
  })
})

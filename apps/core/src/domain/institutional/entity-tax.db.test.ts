import { createHash } from 'node:crypto'
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import { unseal } from '../auth/secrets'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { memoryStorage } from '../documents/storage'
import { saveBlock } from '../files/blocks'
import { accept, type InvitationConfig, landing, manage, taxFormPage } from '../invitations/service'
import { demoAlias } from '../outbox/mailbox'
import type { Outcome } from '../outcome'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { writer } from '../write'
import { getEntityFile } from './entity-file'
import {
  confirmTaxStatus,
  getEntityTax,
  requestTaxCallback,
  requestTaxCode,
  resendTaxInvitation,
  saveEntityTax,
  sendTaxForm,
  signTaxForm,
  taxFormPdf,
} from './entity-tax'
import { taxPending } from './tax-pending'
import { chooseVehicle } from './vehicle'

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
const GROUP = seedId('organisation', 'montclar-group')
const SAS = seedId('holder', 'montclar-sas')
const SAS_FILE = seedId('investor_file', 'montclar-sas')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const HUGUES = 'montclar-hugues'
/** A viewer of the entity: reads it, fills nothing (#721 point 28.1). */
const VIEWER = '00000000-0000-4000-8000-0000000000ae'
/** An outside adviser with a grant on the subscription alone. */
const ADVISER = '00000000-0000-4000-8000-0000000000ad'

let subId = ''
const SECRET = 'test-secret-of-thirty-two-characters!'
const HUGUES_P = seedId('person', 'montclar-hugues')
const AURELIE_P = seedId('person', 'montclar-aurelie')
let sasOrg = ''

/** « Détention et contrôle » validated: Hugues 68 %, Aurélie 32 %, as BO-42 leaves it. */
const validateGraph = async (
  links = [
    { from: HUGUES_P, bp: 6800 },
    { from: AURELIE_P, bp: 3200 },
  ],
) => {
  await conn.db.delete(t.relationship).where(eq(t.relationship.toOrganisationId, sasOrg))
  await conn.db.insert(t.relationship).values(
    links.map((l) => ({
      fromPersonId: l.from,
      toOrganisationId: sasOrg,
      type: 'owns_capital' as const,
      percentageBp: l.bp,
      status: 'validated' as const,
      startsOn: '2014-05-14',
    })),
  )
}

const hugues = () => as(HUGUES, 'investor')
const tax = async (key = HUGUES, mailbox = '') =>
  value(await getEntityTax(conn.db, await rightsOf(key, 'investor'), subId, undefined, mailbox))
/** The invitation's settings, as `invitationConfig()` gives them in production. */
const INVITE: InvitationConfig = {
  secret: SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: env.DEMO_MAILBOX,
}
const invitationsTo = (email: string) =>
  conn.db
    .select({ id: t.invitation.id, revokedAt: t.invitation.revokedAt })
    .from(t.invitation)
    .where(eq(t.invitation.email, email))
/** The token of the latest invitation e-mail to an address, as its link carries it. */
async function tokenSentTo(email: string): Promise<string> {
  const [row] = await conn.db
    .select({ params: t.outboxMessage.params })
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientAddress, email),
        sql`${t.outboxMessage.template} like 'invitation.%'`,
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  const { link } = unseal(SECRET, row?.params.sealed as string) as { link: string }
  return new URL(link).searchParams.get('token') as string
}
const viewer = async () =>
  writer(await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }))

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
  // INV-64's cards of the officers complete (their pieces written), so that the sends here meet
  // only the gates they test (`peoplePending`, `entity-people.db.test.ts`).
  await conn.db
    .update(t.filePerson)
    .set({
      idDocument: {
        type: 'passport',
        number: 'DEMO00100',
        expiresOn: '2031-01-01',
        documentId: '00000000-0000-4000-8000-00000000d0c1',
      },
    })
    .where(
      inArray(t.filePerson.personId, [
        seedId('person', 'montclar-hugues'),
        seedId('person', 'montclar-aurelie'),
      ]),
    )
  const sales = await as('staff-sales', 'backoffice')
  const sub = value(
    await createInstitutional(conn.db, sales, {
      clientGroupId: GROUP,
      fundId: SCALE_UP_IV,
      shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
      amount: 500_000_000,
    }),
  )
  subId = sub.id
  value(await act(conn.db, sales, sub.id, 'invite', startLinkTo('contact-montclar')))
  for (const [id, email, name] of [
    [VIEWER, 'demo.mailbox+lecteur-sas@example.test', 'Inès Varnier'],
    [ADVISER, 'demo.mailbox+conseil-externe@example.test', 'Lionel Faverolle'],
  ] as const) {
    await conn.db
      .insert(t.appUser)
      .values({ id, email, displayName: name, audience: 'investor', locale: 'fr' })
  }
  await conn.db.insert(t.accessGrant).values([
    {
      userId: VIEWER,
      scope: 'holder',
      holderId: SAS,
      role: 'viewer',
      startsAt: new Date('2026-01-01'),
    },
    {
      userId: ADVISER,
      scope: 'subscription',
      subscriptionId: sub.id,
      role: 'preparer',
      startsAt: new Date('2026-01-01'),
      endsAt: new Date('2027-03-31T22:00:00Z'),
    },
  ])
  value(
    await chooseVehicle(conn.db, await hugues(), subId, { holderId: SAS, entityKind: 'holding' }),
  )
  const [h] = await conn.db
    .select({ org: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, SAS))
  sasOrg = h?.org as string
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

const save = async (answers: unknown, w?: Awaited<ReturnType<typeof hugues>>) =>
  saveEntityTax(conn.db, w ?? (await hugues()), subId, answers)
const item = async () => {
  const [row] = await conn.db
    .select()
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.investorFileId, SAS_FILE),
        eq(t.requirement.kind, 'tax_self_certification'),
      ),
    )
  return row
}
const sectionOf = async () => {
  const file = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
  return file.sections.find((s) => s.key === 'tax')
}
/** Everything answered for a passive entity, the graph validated, Hugues to sign. */
const PASSIVE = {
  controlling: [
    { personId: HUGUES_P, tin: '1 23 45 678 901 23' },
    { personId: AURELIE_P, noTin: { reason: 'not_required' } },
  ],
  signerId: HUGUES_P,
}

describe('INV-65 « Auto-certification fiscale »', () => {
  it('proposes the status from the activity and the accounts, the SIREN as the number', async () => {
    const read = await tax()
    expect(read.register).toEqual({ country: 'FR', tin: '900000017' })
    expect(read.residences).toEqual([{ country: 'FR', tin: '900000017', tinFrom: 'register' }])
    expect(read.proposal).toEqual({
      answers: { financialInstitution: 'no', investmentIncome: 'yes', investmentAssets: 'yes' },
      activityCode: '64.20Z',
      year: 2025,
    })
    expect(read.taxStatus).toBe('passive_nfe')
    expect(read.confirmed).toBeNull()
    // The seed's links are not validated: the persons wait for « Détention et contrôle ».
    expect(read.controlling).toEqual({ state: 'graph_pending' })
    expect(read.missing).toEqual([{ key: 'confirm' }, { key: 'persons_waiting' }])
    // Two legal representatives: the portal never picks one; Aurélie has no account.
    expect(read.form.representatives.map((r) => [r.name, r.reachable, r.you])).toEqual([
      ['Aurélie Montclar', false, false],
      ['Hugues Montclar', true, true],
    ])
    expect(read.form.signer).toBeNull()
    expect(read.can).toMatchObject({ fill: true, confirm: true, send: false, callback: false })
    // The form is the section's item, not a piece: an answer owed says so.
    expect((await sectionOf())?.sendRefusal).toBe('answers_missing')
  })

  it('refuses what it does not know, keeps the register’s country, drops a GIIN on « Non »', async () => {
    const refused = await save({ residences: [{ country: 'XX' }], colour: 'blue' })
    expect(refused).toMatchObject({
      ok: false,
      status: 400,
      fields: { 'residences.0.country': 'unknown_country', colour: 'unknown' },
    })
    expect(
      await save({ residences: [{ country: 'FR' }, { country: 'BE' }, { country: 'BE' }] }),
    ).toMatchObject({ ok: false, fields: { residences: 'duplicate_country' } })
    expect(
      await save({ residences: [{}, { country: 'BE', noTin: { reason: 'lost' } }] }),
    ).toMatchObject({ ok: false, fields: { 'residences.1.noTin.reason': 'unknown_choice' } })
    expect(await save({ residences: Array.from({ length: 6 }, () => ({})) })).toMatchObject({
      ok: false,
      fields: { residences: 'too_many' },
    })
    const read = value(
      await save({
        residences: [{ country: 'DE' }, { country: 'BE', noTin: { reason: 'cannot_obtain' } }],
        financialInstitution: 'no',
        giin: 'ABCDEF.12345.SL.123',
      }),
    )
    // Row one stays the register's, its number the SIREN; the GIIN went with « Non ».
    expect(read.residences[0]).toEqual({ country: 'FR', tin: '900000017', tinFrom: 'register' })
    expect(read.answers.giin).toBeUndefined()
    // « L'entité ne peut pas en obtenir un » owes its explanation.
    expect(read.missing[0]).toEqual({ key: 'residence_number', index: 1, country: 'BE' })
    expect(read.answeredBy).toEqual({ name: 'Hugues Montclar', you: true })
    expect(read.savedAt).not.toBeNull()
    const explained = value(
      await save({
        residences: [{}, { country: 'BE', noTin: { reason: 'cannot_obtain', text: 'En cours.' } }],
      }),
    )
    expect(explained.missing.some((m) => m.key === 'residence_number')).toBe(false)
    value(await save({}))
  })

  it('lets a viewer read the section and change nothing', async () => {
    const read = value(
      await getEntityTax(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }),
        subId,
      ),
    )
    expect(read.can).toEqual({
      fill: false,
      edit: false,
      confirm: false,
      send: false,
      cancel: false,
      resend: false,
      sign: false,
      callback: false,
    })
    expect(await save({ us: 'no' }, await viewer())).toMatchObject({ ok: false, status: 403 })
    expect(await confirmTaxStatus(conn.db, await viewer(), subId, true)).toMatchObject({
      ok: false,
      status: 403,
    })
  })

  it('stops an American entity, and asks the contact to call back', async () => {
    const read = value(await save({ us: 'yes' }))
    expect(read.missing).toEqual([{ key: 'us_entity' }])
    expect(read.can).toMatchObject({ confirm: false, send: false, callback: true })
    expect(await confirmTaxStatus(conn.db, await hugues(), subId, true)).toMatchObject({
      ok: false,
      fields: { us: 'us_entity' },
    })
    const called = value(await requestTaxCallback(conn.db, await hugues(), subId))
    expect(called.callback?.at).toBeInstanceOf(Date)
    expect(called.can.callback).toBe(false)
    const [request] = await conn.db
      .select()
      .from(t.contactRequest)
      .where(eq(t.contactRequest.holderId, SAS))
    expect(request).toMatchObject({ subject: 'entity_file' })
    // Asked twice: still one request (the button is gone, the server holds it too).
    value(await requestTaxCallback(conn.db, await hugues(), subId))
    const requests = await conn.db
      .select({ id: t.contactRequest.id })
      .from(t.contactRequest)
      .where(eq(t.contactRequest.holderId, SAS))
    expect(requests).toHaveLength(1)
    // Back to « Non »: the section reopens, nothing erased.
    const back = value(await save({ us: 'no' }))
    expect(back.missing).toEqual([{ key: 'confirm' }, { key: 'persons_waiting' }])
    expect(await requestTaxCallback(conn.db, await hugues(), subId)).toMatchObject({
      ok: false,
      fields: { us: 'not_us_entity' },
    })
  })

  it('asks a financial institution its GIIN in the right format before confirming', async () => {
    const bad = value(await save({ financialInstitution: 'yes', giin: 'ABC123' }))
    expect(bad.taxStatus).toBe('financial_institution')
    expect(bad.missing).toEqual([{ key: 'giin_invalid' }, { key: 'confirm' }])
    expect(bad.can.confirm).toBe(false)
    expect(await confirmTaxStatus(conn.db, await hugues(), subId, true)).toMatchObject({
      ok: false,
      fields: { giin: 'invalid' },
    })
    value(await save({ financialInstitution: 'yes', giin: 'a1b2c3.d4e5f.sl.123' }))
    const confirmed = value(await confirmTaxStatus(conn.db, await hugues(), subId, true))
    expect(confirmed.answers.giin).toBe('A1B2C3.D4E5F.SL.123')
    // A financial institution declares no controlling person.
    expect(confirmed.missing).toEqual([])
    expect(confirmed.confirmed?.by).toEqual({ name: 'Hugues Montclar', you: true })
    const [block] = await conn.db
      .select({ data: t.fileBlock.data })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, SAS_FILE),
          eq(t.fileBlock.kind, 'tax_residence'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    // INV-68's summary reads the status confirmed.
    expect(block?.data).toMatchObject({ country: 'FR', crs: 'financial_institution' })
    // Another GIIN: the status is proposed again.
    const changed = value(await save({ financialInstitution: 'yes', giin: 'A1B2C3.D4E5F.SL.124' }))
    expect(changed.confirmed).toBeNull()
    expect(changed.missing).toEqual([{ key: 'confirm' }])
  })

  it('makes an entity active on two « Non », and « Modifier les réponses » unconfirms', async () => {
    value(await save({ investmentIncome: 'no', investmentAssets: 'no' }))
    const read = value(await confirmTaxStatus(conn.db, await hugues(), subId, true))
    expect(read.taxStatus).toBe('active_nfe')
    expect(read.missing).toEqual([])
    const reopened = value(await confirmTaxStatus(conn.db, await hugues(), subId, false))
    expect(reopened.confirmed).toBeNull()
    expect(reopened.missing).toEqual([{ key: 'confirm' }])
  })

  it('lists the persons who control a passive entity once the graph is validated', async () => {
    value(await save({}))
    value(await confirmTaxStatus(conn.db, await hugues(), subId, true))
    // A link from an entity whose holders are not declared: the calculation is incomplete.
    const [other] = await conn.db
      .insert(t.organisation)
      .values({ kind: 'legal_entity', legalName: 'SC Branche Sans Détenteurs' })
      .returning({ id: t.organisation.id })
    await validateGraph()
    await conn.db.insert(t.relationship).values({
      fromOrganisationId: other?.id as string,
      toOrganisationId: sasOrg,
      type: 'owns_capital',
      percentageBp: 1000,
      status: 'validated',
      startsOn: '2014-05-14',
    })
    expect((await tax()).controlling).toEqual({ state: 'calculation_incomplete' })
    await validateGraph()
    const read = await tax()
    expect(read.controlling).toMatchObject({
      state: 'list',
      persons: [
        { personId: HUGUES_P, name: 'Hugues Montclar', shareBp: 6800, basis: 'capital' },
        { personId: AURELIE_P, name: 'Aurélie Montclar', shareBp: 3200, basis: 'capital' },
      ],
    })
    expect(read.missing.map((m) => m.key)).toEqual(
      read.controlling.state === 'list'
        ? read.controlling.persons.flatMap((p) =>
            p.country ? ['person_number'] : ['person_residence', 'person_number'],
          )
        : [],
    )
    const done = value(await save(PASSIVE))
    expect(done.missing).toEqual(
      done.controlling.state === 'list'
        ? done.controlling.persons
            .filter((p) => !p.country)
            .flatMap((p) => [
              { key: 'person_residence', personId: p.personId, name: p.name },
              { key: 'person_number', personId: p.personId, name: p.name },
            ])
        : [],
    )
  })

  it('keeps the legal representative when nobody holds more than 25 %', async () => {
    await validateGraph([
      { from: HUGUES_P, bp: 2500 },
      { from: AURELIE_P, bp: 2500 },
    ])
    await conn.db.insert(t.relationship).values({
      fromPersonId: HUGUES_P,
      toOrganisationId: sasOrg,
      type: 'legal_representative',
      status: 'validated',
      startsOn: '2014-05-14',
    })
    const read = await tax()
    expect(read.controlling).toMatchObject({
      state: 'list',
      persons: [{ personId: HUGUES_P, shareBp: null, basis: 'legal_representative' }],
    })
    await validateGraph()
  })

  it('sends the form to the legal representative chosen, who signs it by code', async () => {
    const address = {
      line1: '12 quai Saint-Antoine',
      postalCode: '69002',
      city: 'Lyon',
      country: 'FR',
    }
    await conn.db
      .update(t.person)
      .set({ address })
      .where(inArray(t.person.id, [HUGUES_P, AURELIE_P]))
    // Two legal representatives: nothing is sent until one is chosen.
    const unchosen = value(await save({ ...PASSIVE, signerId: undefined }))
    expect(unchosen.missing).toEqual([])
    expect(unchosen.form.signer).toBeNull()
    expect(await sendTaxForm(conn.db, await hugues(), subId, true)).toMatchObject({
      ok: false,
      fields: { signer: 'choose' },
    })
    // Aurélie has no account to receive it, and her powers wait on 1vest (#1152, v51 1 a).
    const aurelie = value(await save({ ...PASSIVE, signerId: AURELIE_P }))
    expect(aurelie.form.signer).toMatchObject({ reachable: false, powers: 'in_review' })
    expect(aurelie.can.send).toBe(false)
    expect(
      await sendTaxForm(conn.db, await hugues(), subId, true, {
        email: 'demo.mailbox+aurelie@example.test',
        config: INVITE,
      }),
    ).toMatchObject({ ok: false, status: 409, gate: 'powers_not_validated' })
    const ready = value(await save(PASSIVE))
    expect(ready.can.send).toBe(true)
    expect(ready.form.state).toBe('to_sign')
    const sent = value(await sendTaxForm(conn.db, await hugues(), subId, true))
    expect(sent.form.state).toBe('sent')
    expect(sent.form.sent?.by).toEqual({ name: 'Hugues Montclar', you: true })
    expect(sent.can).toMatchObject({ send: false, cancel: true, sign: true })
    // « Annuler l'envoi », then sent again.
    expect(value(await sendTaxForm(conn.db, await hugues(), subId, false)).form.state).toBe(
      'to_sign',
    )
    value(await sendTaxForm(conn.db, await hugues(), subId, true))
    // An answer changed cancels the send; changed back, it stays cancelled (« à renvoyer »).
    const changed = {
      ...PASSIVE,
      controlling: [{ personId: HUGUES_P, tin: '9 99 99 999 999 99' }, PASSIVE.controlling[1]],
    }
    expect(value(await save(changed)).form.state).toBe('to_sign')
    expect(value(await save(PASSIVE)).form.state).toBe('to_sign')
    const cancelled = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, SAS_FILE),
          eq(t.timelineEvent.action, 'entity_file.tax_form_cancelled'),
        ),
      )
    expect(
      cancelled.some((e) => (e.after as { reason?: string }).reason === 'answers_changed'),
    ).toBe(true)
    value(await sendTaxForm(conn.db, await hugues(), subId, true))
    // A viewer neither asks a code nor signs.
    expect(await requestTaxCode(conn.db, await viewer(), subId, SECRET)).toMatchObject({
      ok: false,
    })
    const pdf = value(await taxFormPdf(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    expect(Buffer.from(pdf.bytes).subarray(0, 4).toString()).toBe('%PDF')
    const asked = value(await requestTaxCode(conn.db, await hugues(), subId, SECRET))
    const storage = memoryStorage()
    expect(
      await signTaxForm(conn.db, await hugues(), storage, subId, { code: '000000' }, SECRET),
    ).toMatchObject({ ok: false, fields: { code: 'invalid' } })
    const signed = value(
      await signTaxForm(conn.db, await hugues(), storage, subId, { code: asked.code }, SECRET),
    )
    expect(signed.form.state).toBe('signed')
    expect(signed.form.signed).toMatchObject({ name: 'Hugues Montclar', method: 'email_code' })
    const filed = await item()
    expect(filed?.status).toBe('received')
    expect(filed?.documentId).toBe(signed.form.signed?.documentId)
    // « Ouvrir »: the stored piece as signed, never a new rendering of the form.
    const [doc] = await conn.db
      .select({ sha256: t.document.sha256, storageKey: t.document.storageKey })
      .from(t.document)
      .where(eq(t.document.id, signed.form.signed?.documentId as string))
    const stored = (await storage.read(doc?.storageKey as string)) as Buffer
    expect(createHash('sha256').update(stored).digest('hex')).toBe(doc?.sha256)
    const marked = Buffer.concat([stored, Buffer.from('%% stored piece')])
    await storage.write(doc?.storageKey as string, marked, 'application/pdf', true)
    const opened = value(
      await taxFormPdf(conn.db, await rightsOf(HUGUES, 'investor'), subId, new Date(), storage),
    )
    expect(Buffer.from(opened.bytes).equals(marked)).toBe(true)
    // The form signed, the section goes (« Envoyer pour revue »).
    expect((await sectionOf())?.sendRefusal).toBeNull()
  })

  it('reopens the form when an answer changes after the signature', async () => {
    const read = value(
      await save({
        ...PASSIVE,
        controlling: [{ personId: HUGUES_P, tin: '9 99 99 999 999 99' }, PASSIVE.controlling[1]],
      }),
    )
    expect(read.form).toMatchObject({ state: 'to_sign', signed: null, resign: true })
    // When the answer changed, not the last save ((suite) v50 3 b).
    expect(read.form.previous?.changedAt).toBeInstanceOf(Date)
    expect((await item())?.status).toBe('requested')
    expect((await sectionOf())?.sendRefusal).toBe('answers_missing')
    // The same answers again: the form is still to sign again, its item asked.
    const back = value(await save(PASSIVE))
    expect(back.form).toMatchObject({ state: 'to_sign', resign: true })
  })

  it('invites a legal representative with no access once her powers are validated (#1152)', async () => {
    const address = 'demo.mailbox+aurelie@example.test'
    // Her powers refused, nothing else pending: « pouvoirs à corriger » (v51 1 b).
    await conn.db.insert(t.relationship).values({
      fromPersonId: AURELIE_P,
      toOrganisationId: sasOrg,
      type: 'legal_representative',
      status: 'rejected',
      startsOn: '2014-05-14',
    })
    const refused = value(await save({ ...PASSIVE, signerId: AURELIE_P }))
    expect(refused.form.signer).toMatchObject({ reachable: false, powers: 'to_correct' })
    expect(refused.can.send).toBe(false)
    // Validated by compliance (v51 2): the form goes with her invitation, to the address typed.
    await conn.db.insert(t.relationship).values({
      fromPersonId: AURELIE_P,
      toOrganisationId: sasOrg,
      type: 'legal_representative',
      status: 'validated',
      validatedBy: seedId('user', 'staff-compliance'),
      validatedAt: new Date('2026-12-01'),
      startsOn: '2014-05-14',
    })
    const ready = await tax()
    expect(ready.form.signer).toMatchObject({
      reachable: false,
      powers: 'validated',
      email: expect.any(String),
    })
    expect(ready.can.send).toBe(true)
    // An address on file: no alias offered (v54 2, the read-only line).
    expect((await tax(HUGUES, INVITE.mailbox)).form.demoAddress).toBeNull()
    const send = (email?: unknown) =>
      hugues().then((w) => sendTaxForm(conn.db, w, subId, true, { email, config: INVITE }))
    const emailOf = async () =>
      (
        await conn.db
          .select({ email: t.person.email })
          .from(t.person)
          .where(eq(t.person.id, AURELIE_P))
      )[0]?.email ?? null
    const before = await emailOf()
    // BO-34 rule 2: at her own address. One on file is the only one the invitation goes to.
    expect(before).not.toBeNull()
    expect(await send(address)).toMatchObject({ ok: false, fields: { email: 'not_this_person' } })
    expect(await emailOf()).toBe(before)
    // None on file (Personnes keeps none for her): the address typed becomes hers, once checked.
    await conn.db.update(t.person).set({ email: null }).where(eq(t.person.id, AURELIE_P))
    expect((await tax()).form.signer?.email).toBeNull()
    // Her alias in the demo mailbox, for « Utiliser … » once an outside address is refused (v54 1 b).
    expect((await tax(HUGUES, INVITE.mailbox)).form.demoAddress).toBe(
      demoAlias('Aurélie Montclar', INVITE.mailbox),
    )
    expect((await tax(HUGUES, INVITE.mailbox)).form.demoAddress).toMatch(/\+a\.montclar@/)
    // Checked on « Inviter … et envoyer »: no address, then one outside the demo (rule 9).
    expect(await send('')).toMatchObject({ ok: false, fields: { email: 'required' } })
    expect(await sendTaxForm(conn.db, await hugues(), subId, true)).toMatchObject({
      ok: false,
      fields: { signer: 'no_account' },
    })
    expect(await send('aurelie@montclar.example')).toMatchObject({
      ok: false,
      status: 400,
      fields: { email: 'outside_demo_mailbox' },
    })
    expect(await invitationsTo(address)).toHaveLength(0)
    // One address, one person: never an account's, so whoever sends cannot take her link with an
    // address of their own (an account with no person, as a preparer's), nor Hugues's.
    await conn.db.insert(t.appUser).values({
      id: '00000000-0000-4000-8000-0000000000b1',
      email: 'demo.mailbox+preparatrice@example.test',
      displayName: 'Préparatrice',
      audience: 'investor',
      locale: 'fr',
    })
    // 409, saying nothing of whose it is (D1 (suite) v54 1 a).
    expect(await send('demo.mailbox+preparatrice@example.test')).toMatchObject({
      ok: false,
      status: 409,
      fields: { email: 'address_in_use' },
    })
    const [huguesAccount] = await conn.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, user(HUGUES)))
    expect(await send(huguesAccount?.email)).toMatchObject({
      ok: false,
      status: 409,
      fields: { email: 'address_in_use' },
    })
    // Refused, the address never becomes hers.
    expect(await emailOf()).toBeNull()
    const sent = value(await send(` ${address.toUpperCase()} `))
    expect(sent.form.state).toBe('sent')
    expect(sent.form.invitation).toMatchObject({ email: address, openedAt: null, expired: false })
    expect(sent.can).toMatchObject({ send: false, cancel: true, resend: false, sign: false })
    // The address is hers from now on; E4's signatory variant leaves, the entity named.
    const [person] = await conn.db
      .select({ email: t.person.email })
      .from(t.person)
      .where(eq(t.person.id, AURELIE_P))
    expect(person?.email).toBe(address)
    const [mail] = await conn.db
      .select({ template: t.outboxMessage.template, params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, address))
      .orderBy(desc(t.outboxMessage.createdAt))
      .limit(1)
    expect(mail?.template).toBe('invitation.E4.signatory')
    // « Annuler l'envoi » withdraws the invitation with the form (v51 3 a).
    value(await sendTaxForm(conn.db, await hugues(), subId, false))
    expect((await invitationsTo(address)).map((i) => i.revokedAt !== null)).toEqual([true])
    value(await send(address))
    // An answer changed cancels the send, and its link with it.
    value(
      await save({
        ...PASSIVE,
        signerId: AURELIE_P,
        controlling: [{ personId: HUGUES_P, tin: '9 99 99 999 999 99' }, PASSIVE.controlling[1]],
      }),
    )
    expect((await invitationsTo(address)).filter((i) => !i.revokedAt)).toHaveLength(0)
    value(await save({ ...PASSIVE, signerId: AURELIE_P }))
    value(await send(address))
    // A send made stale from outside the section: its link no longer opens; the next send
    // withdraws it.
    const staleToken = await tokenSentTo(address)
    expect(value(await landing(conn.db, INVITE, staleToken)).state).toBe('open')
    const fileId = (await tax()).fileId
    await conn.db
      .update(t.fileBlock)
      .set({ data: sql`jsonb_set(${t.fileBlock.data}, '{form,fingerprint}', '"stale"')` })
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'tax_residence'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    expect((await tax()).form.state).toBe('to_sign')
    expect(value(await landing(conn.db, INVITE, staleToken)).state).toBe('revoked')
    value(await send(address))
    expect((await invitationsTo(address)).filter((i) => !i.revokedAt)).toHaveLength(1)
    const first = await tokenSentTo(address)
    // The team's « Renvoyer » and « Révoquer » leave it to the form.
    const [link] = (await invitationsTo(address)).filter((i) => !i.revokedAt)
    expect(
      await manage(
        conn.db,
        await as('staff-middle-office', 'backoffice'),
        INVITE,
        link?.id ?? '',
        'resend',
      ),
    ).toMatchObject({ ok: false, status: 409 })
    // Past its 14 days, never opened: « Renvoyer l'invitation » (v51 3 b).
    await conn.db
      .update(t.invitation)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(and(eq(t.invitation.email, address), isNull(t.invitation.revokedAt)))
    const expired = await tax()
    expect(expired.form.invitation?.expired).toBe(true)
    expect(expired.can.resend).toBe(true)
    // Spent, the link names no one: neither the address nor who sent it (v51 4 d).
    expect(value(await landing(conn.db, INVITE, first))).toMatchObject({
      state: 'expired',
      email: '',
      invitedBy: null,
    })
    const resent = value(await resendTaxInvitation(conn.db, await hugues(), subId, INVITE))
    expect(resent.form.invitation).toMatchObject({ email: address, expired: false })
    expect(resent.can.resend).toBe(false)
    // Asked again before it expires, the resend is refused.
    expect(await resendTaxInvitation(conn.db, await hugues(), subId, INVITE)).toMatchObject({
      ok: false,
      status: 409,
    })
    const live = (await invitationsTo(address)).filter((i) => !i.revokedAt)
    expect(live).toHaveLength(1)
    let token = await tokenSentTo(address)
    // INV-03 (v51 4 a): who asks, the entity, the address masked; nothing of the form.
    const page = value(await landing(conn.db, INVITE, token))
    expect(page).toMatchObject({
      state: 'open',
      invitedBy: 'Hugues Montclar',
      signature: { entity: expect.any(String), signed: null },
    })
    expect(page.email).not.toContain('aurelie')
    // Her powers withdrawn meanwhile, the link no longer opens anything; validated again, it does.
    const powers = (status: 'validated' | 'rejected') =>
      conn.db
        .update(t.relationship)
        .set({ status })
        .where(
          and(eq(t.relationship.fromPersonId, AURELIE_P), isNotNull(t.relationship.validatedAt)),
        )
    await powers('rejected')
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('revoked')
    await powers('validated')
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('open')
    // Its sender no longer able to fill the file, the link closes; the right back, it opens.
    const grants = await conn.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(and(eq(t.accessGrant.userId, user(HUGUES)), isNull(t.accessGrant.revokedAt)))
      .returning({ id: t.accessGrant.id })
    expect(grants.length).toBeGreaterThan(0)
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('revoked')
    await conn.db
      .update(t.accessGrant)
      .set({ revokedAt: null })
      .where(
        inArray(
          t.accessGrant.id,
          grants.map((g) => g.id),
        ),
      )
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('open')
    // Its order cancelled, the link closes too; the order back, it opens again.
    const [order] = await conn.db
      .select({ status: t.subscription.status })
      .from(t.subscription)
      .where(eq(t.subscription.id, subId))
    await conn.db
      .update(t.subscription)
      .set({ status: 'cancelled' })
      .where(eq(t.subscription.id, subId))
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('revoked')
    await conn.db
      .update(t.subscription)
      .set({ status: order?.status ?? 'draft' })
      .where(eq(t.subscription.id, subId))
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('open')
    // Sent outside any order (#1176, `subscriptionId: null`): no order ends it, and it leads to
    // the form under the entity.
    const [row] = await conn.db
      .select({
        id: t.invitation.id,
        payload: t.invitation.payload,
        holderId: t.invitation.holderId,
      })
      .from(t.invitation)
      .where(eq(t.invitation.id, live[0]?.id as string))
    const payloadWith = (subscriptionId: string | null) =>
      conn.db
        .update(t.invitation)
        .set({ payload: { ...(row?.payload as object), subscriptionId } })
        .where(eq(t.invitation.id, row?.id as string))
    await payloadWith(null)
    await conn.db
      .update(t.subscription)
      .set({ status: 'cancelled' })
      .where(eq(t.subscription.id, subId))
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('open')
    expect(
      taxFormPage({
        payload: { ...(row?.payload as object), subscriptionId: null },
        holderId: row?.holderId ?? null,
      }),
    ).toBe(`/entites/${row?.holderId}/dossier/fiscalite/signer`)
    // A payload with no order named at all is not one sent outside an order: nothing to sign.
    const { subscriptionId: _none, ...bare } = (row?.payload ?? {}) as Record<string, unknown>
    await conn.db
      .update(t.invitation)
      .set({ payload: bare })
      .where(eq(t.invitation.id, row?.id as string))
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('revoked')
    expect(taxFormPage({ payload: bare, holderId: row?.holderId ?? null })).toBeNull()
    await payloadWith(subId)
    await conn.db
      .update(t.subscription)
      .set({ status: order?.status ?? 'draft' })
      .where(eq(t.subscription.id, subId))
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('open')
    // The form sent by the entity itself, outside any order (#1176): its invitation names no
    // order, stands with the order cancelled, and leads to the form under the entity.
    value(await sendTaxForm(conn.db, await hugues(), subId, false))
    const byHolder = (go: boolean) =>
      hugues().then((w) =>
        sendTaxForm(conn.db, w, { holder: SAS }, go, { email: address, config: INVITE }),
      )
    expect(value(await byHolder(true)).subscriptionId).toBeNull()
    const own = await tokenSentTo(address)
    const [ownLink] = await conn.db
      .select({ payload: t.invitation.payload, holderId: t.invitation.holderId })
      .from(t.invitation)
      .where(and(eq(t.invitation.email, address), isNull(t.invitation.revokedAt)))
    expect(ownLink?.payload.subscriptionId).toBeNull()
    expect(ownLink && taxFormPage(ownLink)).toBe(`/entites/${SAS}/dossier/fiscalite/signer`)
    await conn.db
      .update(t.subscription)
      .set({ status: 'cancelled' })
      .where(eq(t.subscription.id, subId))
    expect(value(await landing(conn.db, INVITE, own)).state).toBe('open')
    await conn.db
      .update(t.subscription)
      .set({ status: order?.status ?? 'draft' })
      .where(eq(t.subscription.id, subId))
    // Back to the order's send for what follows.
    value(await byHolder(false))
    value(await send(address))
    token = await tokenSentTo(address)
    expect(value(await landing(conn.db, INVITE, token)).state).toBe('open')
    // Her account, signed in at that address, takes it: signatory of the entity, led to the form.
    const AURELIE_U = '00000000-0000-4000-8000-0000000000af'
    await conn.db.insert(t.appUser).values({
      id: AURELIE_U,
      email: address,
      displayName: 'Aurélie Montclar',
      audience: 'investor',
      locale: 'fr',
    })
    const her = async () =>
      writer(
        await loadRights(conn.db, { sessionId: 'test', userId: AURELIE_U, audience: 'investor' }),
      )
    const taken = value(await accept(conn.db, await her(), INVITE, { token }))
    expect(taken.roles).toEqual(['signatory'])
    expect(taken.next).toBe(`/engagement/${subId}/dossier/fiscalite/signer`)
    expect(value(await landing(conn.db, INVITE, token))).toMatchObject({
      email: '',
      invitedBy: null,
    })
    expect(value(await landing(conn.db, INVITE, token)).signature).toEqual({
      entity: null,
      signed: false,
    })
    const mine = value(
      await getEntityTax(
        conn.db,
        await loadRights(conn.db, { sessionId: 'test', userId: AURELIE_U, audience: 'investor' }),
        subId,
      ),
    )
    expect(mine.form.signer).toMatchObject({ you: true, reachable: true })
    expect(mine.can.sign).toBe(true)
    const asked = value(await requestTaxCode(conn.db, await her(), subId, SECRET))
    const signed = value(
      await signTaxForm(conn.db, await her(), memoryStorage(), subId, { code: asked.code }, SECRET),
    )
    expect(signed.form.signed).toMatchObject({ name: 'Aurélie Montclar' })
    expect((await item())?.status).toBe('received')
    expect(value(await landing(conn.db, INVITE, token)).signature?.signed).toBe(true)
  })

  it('lets « Modifier » change the section in review, which an answer changed suspends', async () => {
    const id = (await item())?.id as string
    await conn.db.update(t.requirement).set({ status: 'in_review' }).where(eq(t.requirement.id, id))
    const signedAs = { ...PASSIVE, signerId: AURELIE_P }
    // « Modifier » is offered in review ((suite) v50 3 a); the form's own actions are not.
    expect((await tax()).can).toMatchObject({ fill: true, edit: true, send: false, cancel: false })
    // No answer changed: the section stays in review.
    value(await save(signedAs))
    expect((await item())?.status).toBe('in_review')
    expect(await sendTaxForm(conn.db, await hugues(), subId, false)).toMatchObject({
      ok: false,
      status: 409,
    })
    expect(await resendTaxInvitation(conn.db, await hugues(), subId, INVITE)).toMatchObject({
      ok: false,
      status: 409,
    })
    // The generic block route never writes an entity's answers: only the section does, with its
    // checks (second review pass, finding 1).
    expect(
      await saveBlock(conn.db, await hugues(), SAS_FILE, {
        kind: 'tax_residence',
        data: { answers: { ...PASSIVE, signerId: HUGUES_P } },
      }),
    ).toMatchObject({ ok: false, status: 400, fields: { kind: 'section_only' } })
    const [file] = await conn.db
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, SAS_FILE))
    // A change from elsewhere (here written underneath) no longer matches the signed form: the
    // section in review does not hold the file it may not reopen.
    const [current] = await conn.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, SAS_FILE),
          eq(t.fileBlock.kind, 'tax_residence'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    const data = current?.data as { answers: { controlling: { tin: string }[] } }
    const moved = structuredClone(data)
    ;(moved.answers.controlling[0] as { tin: string }).tin = '1 11 11 111 111 11'
    await conn.db
      .update(t.fileBlock)
      .set({ data: moved })
      .where(eq(t.fileBlock.id, current?.id as string))
    expect(
      await taxPending(conn.db, file as typeof t.investorFile.$inferSelect, new Date()),
    ).toEqual({ owed: false, unsent: false })
    await conn.db
      .update(t.fileBlock)
      .set({ data })
      .where(eq(t.fileBlock.id, current?.id as string))
    // An answer changed in review suspends it: the form is to sign again ((suite) v50 3 b).
    const changed = value(
      await save({
        ...signedAs,
        controlling: [{ personId: HUGUES_P, tin: '9 99 99 999 999 99' }, PASSIVE.controlling[1]],
      }),
    )
    expect(changed.form).toMatchObject({ state: 'to_sign', resign: true })
    expect((await item())?.status).toBe('requested')
    // Accepted by 1vest, nothing changes any more.
    await conn.db.update(t.requirement).set({ status: 'accepted' }).where(eq(t.requirement.id, id))
    expect(await save(signedAs)).toMatchObject({ ok: false, status: 409 })
    expect(await confirmTaxStatus(conn.db, await hugues(), subId, false)).toMatchObject({
      ok: false,
      status: 409,
    })
    expect((await tax()).can).toMatchObject({ edit: false, send: false })
    await conn.db
      .update(t.requirement)
      .set({ status: 'waived', waivedReason: 'Non applicable' })
      .where(eq(t.requirement.id, id))
    expect(
      await taxPending(conn.db, file as typeof t.investorFile.$inferSelect, new Date()),
    ).toEqual({
      owed: false,
      unsent: false,
    })
  })
})

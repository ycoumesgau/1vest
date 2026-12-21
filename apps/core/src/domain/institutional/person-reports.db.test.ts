import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import type { Audience } from '../auth/signIn'
import { connect } from '../db/client'
import * as t from '../db/schema'
import { createEmptyDatabase, runMigrations } from '../db/testing'
import { requestFileInfo } from '../files/service'
import type { Outcome } from '../outcome'
import { getFile } from '../reads'
import { seed } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import { startLinkTo } from '../test-kit'
import { record, writer } from '../write'
import { getEntityFile } from './entity-file'
import { getEntityPeople, savePersonIdentity } from './entity-people'
import { SECTION_SENT } from './identity-pending'
import { reportCards } from './person-report-card'
import { correctPersonReport, personReportsOf, reportPersonError } from './person-reports'
import {
  correctRegistryReport,
  REGISTRY_CORRECTED,
  REGISTRY_RETAINED,
  REGISTRY_TASK,
  registryReportsOf,
  retainRegistry,
} from './registry-reports'
import { chooseVehicle } from './vehicle'

/**
 * #1095: « Signaler une erreur » on a person's card ((suite) v31 10 c), BO-42's gestures on it
 * (D3 v221) and what the card reads of them ((suite) v33).
 */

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
const P = {
  hugues: seedId('person', 'montclar-hugues'),
  aurelie: seedId('person', 'montclar-aurelie'),
  /** Paul Estève, the group's contact: no person of the entity. */
  paul: seedId('person', 'lp1-contact'),
}
const VIEWER = '00000000-0000-4000-8000-0000000000bf'

let subId = ''
let idCard = ''

const hugues = () => as(HUGUES, 'investor')
const compliance = () => as('staff-compliance', 'backoffice')
const card = async (personId: string) =>
  value(await getEntityPeople(conn.db, await rightsOf(HUGUES, 'investor'), subId)).persons.find(
    (p) => p.id === personId,
  )
const status = (s: 'in_review' | 'info_requested' | 'draft') =>
  conn.db.update(t.investorFile).set({ status: s }).where(eq(t.investorFile.id, SAS_FILE))
const tasks = () =>
  conn.db
    .select({ status: t.task.status })
    .from(t.task)
    .where(and(eq(t.task.kind, REGISTRY_TASK), eq(t.task.investorFileId, SAS_FILE)))

beforeAll(async () => {
  database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  conn = connect(database.url)
  await seed(conn.db, env)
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
  await conn.db.insert(t.appUser).values({
    id: VIEWER,
    email: 'demo.mailbox+lecteur-1095@example.test',
    displayName: 'Inès Varnier',
    audience: 'investor',
    locale: 'fr',
  })
  await conn.db.insert(t.accessGrant).values({
    userId: VIEWER,
    scope: 'holder',
    holderId: SAS,
    role: 'viewer',
    startsAt: new Date('2026-01-01'),
  })
  value(
    await chooseVehicle(conn.db, await hugues(), subId, { holderId: SAS, entityKind: 'holding' }),
  )
  // Hugues's identity card, read and written on his card on this file (`savePersonIdentity`).
  const [doc] = await conn.db
    .insert(t.document)
    .values({
      class: 'kyc',
      category: 'identity_document',
      title: 'Carte d’identité de Hugues Montclar',
      storageKey: `test/1095-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      holderId: SAS,
      investorFileId: SAS_FILE,
      personId: P.hugues,
      visibility: 'holder',
    })
    .returning({ id: t.document.id })
  idCard = doc?.id as string
  const idDocument = {
    type: 'identity_card',
    number: 'DEMO00101',
    expiresOn: '2027-02-02',
    documentId: idCard,
  }
  const [own] = await conn.db
    .select({ id: t.filePerson.id })
    .from(t.filePerson)
    .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.hugues)))
  if (own)
    await conn.db
      .update(t.filePerson)
      .set({ idDocument, sources: { identity: 'document', idDocument: 'document' } })
      .where(eq(t.filePerson.id, own.id))
  else
    await conn.db.insert(t.filePerson).values({
      investorFileId: SAS_FILE,
      personId: P.hugues,
      idDocument,
      identity: { birthDate: '1958-03-12' },
      sources: { identity: 'document', idDocument: 'document' },
    })
  // Aurélie's birth typed by the team on this file: her card is corrected by « Modifier ».
  await conn.db
    .insert(t.filePerson)
    .values({
      investorFileId: SAS_FILE,
      personId: P.aurelie,
      identity: { birthDate: '1984-05-02', birthPlace: 'Lyon (69)', nationalities: ['FR'] },
      sources: { identity: 'team', birth: 'team' },
    })
    .onConflictDoUpdate({
      target: [t.filePerson.investorFileId, t.filePerson.personId],
      set: { idDocument: null, sources: { identity: 'team', birth: 'team' } },
    })
}, 180_000)

afterAll(async () => {
  await conn?.pool.end()
  await database?.drop()
})

describe('« Signaler une erreur » on a person’s card (#1095)', () => {
  let birth = ''
  let office = ''

  it('is offered on a card read on a piece, to who fills, and refuses what is not a report', async () => {
    const before = await card(P.hugues)
    expect(before?.identity.readOnly).toBe(true)
    expect(before?.can.report).toBe(true)
    expect(before?.reports).toEqual([])
    // A card the team may still type on is corrected there, not reported (D1 decision, point 10).
    const persons = value(
      await getEntityPeople(conn.db, await rightsOf(HUGUES, 'investor'), subId),
    ).persons
    const typed = persons.filter((p) => !p.identity.readOnly)
    expect(typed.length > 0).toBe(true)
    expect(typed.some((p) => p.can.report)).toBe(false)
    // Nor by a direct call: the server holds it as the button does.
    expect(
      await reportPersonError(conn.db, await hugues(), subId, P.aurelie, {
        info: 'other',
        text: 'Son lieu de naissance est Lyon.',
      }),
    ).toMatchObject({ ok: false, fields: { personId: 'typed_card' } })
    const viewer = writer(
      await loadRights(conn.db, { sessionId: 'test', userId: VIEWER, audience: 'investor' }),
    )
    const text = 'La date de naissance de Hugues Montclar est le 14/03/1962.'
    expect(
      await reportPersonError(conn.db, viewer, subId, P.hugues, { info: 'identity', text }),
    ).toMatchObject({ ok: false, status: 403 })
    const w = await hugues()
    // Paul Estève is the group's contact, none of the entity's people.
    expect(
      await reportPersonError(conn.db, w, subId, P.paul, { info: 'identity', text }),
    ).toMatchObject({ ok: false, status: 404 })
    expect(await reportPersonError(conn.db, w, subId, P.hugues, { text })).toMatchObject({
      ok: false,
      fields: { info: 'required' },
    })
    expect(
      await reportPersonError(conn.db, w, subId, P.hugues, { info: 'address', text }),
    ).toMatchObject({ ok: false, fields: { info: 'unknown_choice' } })
    // A field outside the information chosen.
    expect(
      await reportPersonError(conn.db, w, subId, P.hugues, {
        info: 'function',
        field: 'birth_date',
        text,
      }),
    ).toMatchObject({ ok: false, fields: { field: 'unknown_choice' } })
    // « Fonction » and « Autre » ask no second question (v47), even their own field.
    expect(
      await reportPersonError(conn.db, w, subId, P.hugues, {
        info: 'function',
        field: 'entity_function',
        text,
      }),
    ).toMatchObject({ ok: false, fields: { field: 'unknown_choice' } })
    // « Identité » offers five data (v47): not the country of birth.
    expect(
      await reportPersonError(conn.db, w, subId, P.hugues, {
        info: 'identity',
        field: 'birth_country',
        text,
      }),
    ).toMatchObject({ ok: false, fields: { field: 'unknown_choice' } })
    // « Identité » and « Pièce d'identité » name the data (D1 (suite) v47); « Fonction » not.
    expect(
      await reportPersonError(conn.db, w, subId, P.hugues, { info: 'identity', text: ' ' }),
    ).toMatchObject({ ok: false, fields: { field: 'required', text: 'required' } })
    expect(
      await reportPersonError(conn.db, w, subId, P.hugues, { info: 'document', text }),
    ).toMatchObject({ ok: false, fields: { field: 'required' } })
    expect(
      await reportPersonError(conn.db, w, subId, P.hugues, {
        info: 'identity',
        text: 'x'.repeat(2001),
      }),
    ).toMatchObject({ ok: false, fields: { text: 'too_long' } })
    expect(await tasks()).toEqual([])
  })

  it('files the report on the file’s one task; the card keeps its value', async () => {
    const w = await hugues()
    value(
      await reportPersonError(conn.db, w, subId, P.hugues, {
        info: 'identity',
        field: 'birth_date',
        text: 'La date de naissance de Hugues Montclar est le 14/03/1962, pas le 14/03/1961.',
      }),
    )
    value(
      await reportPersonError(conn.db, w, subId, P.hugues, {
        info: 'function',
        text: 'Hugues Montclar a quitté la présidence le 30/11/2026.',
      }),
    )
    expect(await tasks()).toEqual([{ status: 'open' }])
    const seen = await card(P.hugues)
    expect(seen?.identity.birthDate).toBe('1958-03-12')
    expect(
      seen?.reports.map((r) => [r.state, r.info, r.field, r.by, r.shown, r.answeredAt]),
    ).toEqual([
      ['reported', 'identity', 'birth_date', 'Hugues Montclar', true, null],
      ['reported', 'function', null, 'Hugues Montclar', true, null],
    ])
    // Compliance reads them with the register's, naming the person.
    const all = await registryReportsOf(conn.db, SAS_FILE)
    expect(all.map((r) => [r.lines, r.person?.name, r.person?.info])).toEqual([
      [[], 'Hugues Montclar', 'identity'],
      [[], 'Hugues Montclar', 'function'],
    ])
    birth = all[0]?.id as string
    office = all[1]?.id as string
    // Aurélie's card was not touched.
    expect((await card(P.aurelie))?.reports).toEqual([])
  })

  it('serves BO-42 the card beside an open report: the value, where it comes from, the pieces', async () => {
    const read = value(
      await getFile(conn.db, await rightsOf('staff-compliance', 'backoffice'), SAS_FILE),
    )
    const reports = (
      read as {
        registryReports: (Awaited<ReturnType<typeof registryReportsOf>>[number] & {
          card?: unknown
        })[]
      }
    ).registryReports
    const [onBirth, onOffice] = reports
    // « Sur la fiche » (D3 v221): the birth date read on his identity card; the function, the
    // register's office; the card's piece offered first under « Sur quelle pièce ».
    expect(onBirth?.card).toEqual({
      fields: [{ field: 'birth_date', value: '1958-03-12', source: 'document' }],
      piece: { type: 'identity_card', acceptedAt: null },
      identity: 'document',
      pieces: [{ id: idCard, title: 'Carte d’identité de Hugues Montclar', acceptedAt: null }],
    })
    expect(onOffice?.card).toMatchObject({
      fields: [{ field: 'entity_function', value: 'president', source: 'register' }],
    })
    // A card with no piece, where it came from as the file says it (Aurélie's, typed by the team
    // here): « Déclaré par l'équipe », « Garder la valeur »; no piece written.
    const onAurelie = await reportCards(
      conn.db,
      { id: SAS_FILE, holderId: SAS },
      [
        {
          ...(onBirth as Awaited<ReturnType<typeof registryReportsOf>>[number]),
          id: 'aurelie',
          person: { id: P.aurelie, name: 'Aurélie Montclar', info: 'identity', field: null },
        },
      ],
      new Date(),
    )
    expect(onAurelie.get('aurelie')?.fields.slice(0, 3)).toEqual([
      { field: 'last_name', value: 'Montclar', source: 'team' },
      { field: 'first_names', value: 'Aurélie', source: 'team' },
      { field: 'birth_date', value: '1986-06-27', source: 'team' },
    ])
    expect(onAurelie.get('aurelie')?.piece).toBeNull()
    expect(onAurelie.get('aurelie')?.identity).toBe('team')
    // A reader who is not compliance reads no report at all.
    const sales = await getFile(conn.db, await rightsOf('staff-sales', 'backoffice'), SAS_FILE)
    expect(sales.ok && 'registryReports' in (sales.value as object)).toBe(false)
  })

  it('corrects one field of the information, on the person’s piece, and nothing else', async () => {
    await status('in_review')
    // In 1vest's hands, the file takes no report: the card no longer offers it.
    expect(
      await reportPersonError(conn.db, await hugues(), subId, P.hugues, {
        info: 'other',
        text: 'Son adresse a changé.',
      }),
    ).toMatchObject({ ok: false, status: 409 })
    expect((await card(P.hugues))?.can.report).toBe(false)
    const w = await compliance()
    const go = (input: Record<string, unknown>) =>
      correctPersonReport(conn.db, w, SAS_FILE, { reportId: birth, ...input })
    // A report on a person is not corrected line by line.
    expect(
      await correctRegistryReport(conn.db, w, SAS_FILE, {
        reportId: birth,
        corrections: [{ line: 'officers', value: 'x', documentId: idCard }],
      }),
    ).toMatchObject({ ok: false, fields: { reportId: 'person_report' } })
    // The team named the birth date: no other field.
    expect(await go({ field: 'last_name', value: 'Montclar', documentId: idCard })).toMatchObject({
      ok: false,
      fields: { field: 'unknown_choice' },
    })
    expect(
      await go({ field: 'birth_date', value: '14/03/1962', documentId: idCard }),
    ).toMatchObject({ ok: false, fields: { value: 'invalid' } })
    expect(
      await go({ field: 'birth_date', value: '2999-03-14', documentId: idCard }),
    ).toMatchObject({ ok: false, fields: { value: 'future' } })
    // Today is no birth date either, as a reading of the piece refuses it.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
    expect(await go({ field: 'birth_date', value: today, documentId: idCard })).toMatchObject({
      ok: false,
      fields: { value: 'future' },
    })
    expect(await go({ field: 'birth_date', value: '1959-03-12' })).toMatchObject({
      ok: false,
      fields: { documentId: 'required' },
    })
    // A piece of another person, or of nobody accepted, is no ground.
    const [other] = await conn.db
      .insert(t.document)
      .values({
        class: 'personal',
        category: 'identity_document',
        title: 'Une autre pièce',
        storageKey: `test/1095-other-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: SAS,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    expect(
      await go({ field: 'birth_date', value: '1959-03-12', documentId: other?.id }),
    ).toMatchObject({ ok: false, fields: { documentId: 'unknown' } })
    // Middle office decides nothing; the team neither.
    expect(
      await correctPersonReport(conn.db, await as('staff-middle-office', 'backoffice'), SAS_FILE, {
        reportId: birth,
        field: 'birth_date',
        value: '1959-03-12',
        documentId: idCard,
      }),
    ).toMatchObject({ ok: false, status: 403 })
    const done = value(await go({ field: 'birth_date', value: '1959-03-12', documentId: idCard }))
    expect(done.state).toBe('corrected')
    expect(done.personCorrection).toMatchObject({
      field: 'birth_date',
      value: '1959-03-12',
      before: '1958-03-12',
      documentTitle: 'Carte d’identité de Hugues Montclar',
    })
    // BO-42's closed point names the piece by its kind, his identity card (D3 v221 state 3).
    const after = value(
      await getFile(conn.db, await rightsOf('staff-compliance', 'backoffice'), SAS_FILE),
    ) as { registryReports: { id: string; keptPiece?: unknown }[] }
    expect(after.registryReports.find((r) => r.id === birth)?.keptPiece).toEqual({
      type: 'identity_card',
      acceptedAt: null,
    })
    // The timeline names the field and the piece, never the values (erased with the card).
    const rows = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, SAS_FILE),
          eq(t.timelineEvent.action, REGISTRY_CORRECTED),
        ),
      )
    expect(rows.map((r) => r.after)).toEqual([
      { reportId: birth, person: { field: 'birth_date', documentId: idCard } },
    ])
    // Closed once: a second correction is refused.
    expect(
      await go({ field: 'birth_date', value: '1959-03-13', documentId: idCard }),
    ).toMatchObject({ ok: false, fields: { report: 'closed' } })
    // The other report still open, the task stays.
    expect(await tasks()).toEqual([{ status: 'open' }])
  })

  it('« La pièce fait foi » keeps the value with the answer, and closes the task with the last', async () => {
    value(
      await retainRegistry(conn.db, await compliance(), SAS_FILE, {
        reportId: office,
        answer: 'Le registre indique toujours la présidence de Hugues Montclar.',
      }),
    )
    expect(await tasks()).toEqual([{ status: 'done' }])
    await status('info_requested')
    const seen = await card(P.hugues)
    expect(seen?.identity.birthDate).toBe('1959-03-12')
    expect(seen?.reports.map((r) => [r.state, r.shown, r.correction?.value ?? r.answer])).toEqual([
      ['corrected', true, '1959-03-12'],
      ['kept', true, 'Le registre indique toujours la présidence de Hugues Montclar.'],
    ])
    // On the identity document written on the card: the line names it by its number (v33 1).
    expect(seen?.reports[0]?.correction?.document).toEqual({
      title: 'Carte d’identité de Hugues Montclar',
      onCard: true,
    })
    expect(seen?.reports[0]?.answeredAt).toBeInstanceOf(Date)
  })

  it('« Demander une pièce » shows on the card, linked to its request', async () => {
    value(
      await reportPersonError(conn.db, await hugues(), subId, P.hugues, {
        info: 'document',
        field: 'id_expires_on',
        text: 'Sa carte d’identité a été renouvelée en octobre.',
      }),
    )
    await status('in_review')
    const reportId = (await registryReportsOf(conn.db, SAS_FILE)).at(-1)?.id as string
    value(
      await requestFileInfo(conn.db, await compliance(), SAS_FILE, {
        subject: 'Pièce d’identité en cours de validité de Hugues Montclar',
        registryReportId: reportId,
        requirementKind: 'people_identity_documents',
      }),
    )
    const [request] = await conn.db
      .select({ id: t.request.id })
      .from(t.request)
      .where(eq(t.request.investorFileId, SAS_FILE))
    const asked = (await card(P.hugues))?.reports.at(-1)
    expect(asked).toMatchObject({
      state: 'piece_requested',
      request: { id: request?.id, kind: 'people_identity_documents', given: false },
      shown: true,
    })
    // His card has its piece written: « Fournir » is there for the piece asked (v33 2 a).
    expect((await card(P.hugues))?.can.provide).toBe(true)
    // INV-61 lists it in his name, why, and when it was asked (v33 2 b); one person's piece.
    const file = value(await getEntityFile(conn.db, await rightsOf(HUGUES, 'investor'), subId))
    const line = file.sections
      .flatMap((s) => s.items)
      .find((i) => i.askedFor !== null && i.askedFor !== undefined)
    expect(line).toMatchObject({
      kind: 'people_identity_documents',
      status: 'requested',
      partial: null,
      askedFor: {
        personId: P.hugues,
        name: 'Hugues Montclar',
        info: 'document',
        field: 'id_expires_on',
      },
    })
    expect(line?.askedFor?.reportedAt).toBeInstanceOf(Date)
  })

  it('drops an answered line once « Personnes » is sent again; a correction keeps its mark', async () => {
    await conn.db.transaction(async (tx) =>
      record(
        tx,
        { ...(await hugues()), now: new Date(Date.now() + 60_000) },
        {
          subjectType: 'subscription',
          subjectId: subId,
          holderId: SAS,
          action: SECTION_SENT,
          after: { section: 'people', items: 0, first: false },
        },
      ),
    )
    const seen = await card(P.hugues)
    expect(seen?.reports.map((r) => [r.state, r.shown])).toEqual([
      ['corrected', false],
      ['piece_requested', true],
    ])
  })

  it('a newer piece answers the request: a corrected name stays, the read birth date gives way', async () => {
    // A name corrected by 1vest meanwhile (the file is the team's to report on).
    value(
      await reportPersonError(conn.db, await hugues(), subId, P.hugues, {
        info: 'identity',
        field: 'last_name',
        text: 'Son nom d’usage est Montclar-Varenne.',
      }),
    )
    await status('in_review')
    const named = (await registryReportsOf(conn.db, SAS_FILE)).at(-1)?.id as string
    value(
      await correctPersonReport(conn.db, await compliance(), SAS_FILE, {
        reportId: named,
        field: 'last_name',
        value: 'Montclar-Varenne',
        documentId: idCard,
      }),
    )
    await status('info_requested')
    expect((await card(P.hugues))?.lastName).toBe('Montclar-Varenne')
    // The piece given on the item asked: the card no longer asks it (11 b to 11 d follow).
    const [asked] = await conn.db
      .select({ id: t.request.requirementId })
      .from(t.request)
      .where(eq(t.request.investorFileId, SAS_FILE))
    await conn.db
      .update(t.requirement)
      .set({ status: 'received', documentId: idCard })
      .where(eq(t.requirement.id, asked?.id as string))
    const givenNow = async () =>
      (await card(P.hugues))?.reports.find((r) => r.state === 'piece_requested')?.request?.given
    // The shared item received on another person's piece does not answer his request.
    expect(await givenNow()).toBe(false)
    // Given back to the team, a card 1vest asked nothing of takes no reading nor piece.
    const [hers] = await conn.db
      .insert(t.document)
      .values({
        class: 'kyc',
        category: 'identity_document',
        title: 'Carte d’identité d’Aurélie Montclar',
        storageKey: `test/1095-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId: SAS,
        investorFileId: SAS_FILE,
        personId: P.aurelie,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    expect(
      await savePersonIdentity(conn.db, await hugues(), subId, P.aurelie, {
        documentId: hers?.id,
        type: 'identity_card',
        number: 'DEMO00404',
        expiresOn: '2036-10-01',
        birthDate: '1990-01-01',
        birthPlace: 'Paris (75)',
        nationality: 'FR',
      }),
    ).toMatchObject({ ok: false, status: 409 })
    expect((await card(P.aurelie))?.can.provide).toBe(false)
    expect((await card(P.hugues))?.can.provide).toBe(true)
    // His own piece, given after the request, answers it.
    await conn.db.insert(t.document).values({
      class: 'kyc',
      category: 'identity_document',
      title: 'Carte d’identité renouvelée de Hugues Montclar',
      storageKey: `test/1095-${Math.random()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      holderId: SAS,
      investorFileId: SAS_FILE,
      personId: P.hugues,
      visibility: 'holder',
    })
    expect(await givenNow()).toBe(true)
    // Its reading written on the card, on an `info_requested` file (the item takes it).
    value(
      await savePersonIdentity(conn.db, await hugues(), subId, P.hugues, {
        documentId: idCard,
        type: 'identity_card',
        number: 'DEMO00202',
        expiresOn: '2036-10-01',
        birthDate: '1959-03-12',
        birthPlace: 'Paris (75)',
        nationality: 'FR',
      }),
    )
    const seen = await card(P.hugues)
    expect(seen?.lastName).toBe('Montclar-Varenne')
    expect(seen?.identity.birthPlace).toBe('Paris (75)')
    // The birth date retained gave way to the reading: its correction is no longer read; the
    // name's is.
    expect(
      seen?.reports.filter((r) => r.state === 'corrected').map((r) => r.correction?.field),
    ).toEqual(['last_name'])
  })

  it('leaves a reviewed card as it is when 1vest asked another item', async () => {
    const [latest] = await conn.db
      .select({ id: t.requirement.id })
      .from(t.requirement)
      .where(
        and(
          eq(t.requirement.investorFileId, SAS_FILE),
          eq(t.requirement.kind, 'people_identity_documents'),
          eq(t.requirement.status, 'received'),
        ),
      )
    await conn.db
      .update(t.requirement)
      .set({ status: 'in_review' })
      .where(eq(t.requirement.id, latest?.id as string))
    expect(
      await savePersonIdentity(conn.db, await hugues(), subId, P.hugues, {
        documentId: idCard,
        type: 'identity_card',
        number: 'DEMO00303',
        expiresOn: '2036-10-01',
        birthDate: '1959-03-12',
        birthPlace: 'Paris (75)',
        nationality: 'FR',
      }),
    ).toMatchObject({ ok: false, status: 409 })
  })

  it('corrects on a piece of the file or of the person, never another person’s, and keeps the rest', async () => {
    await status('draft')
    // Aurélie's identity taken from the register, two nationalities.
    await conn.db
      .update(t.filePerson)
      .set({
        identity: { birthDate: '1984-05-02', birthPlace: 'Lyon (69)', nationalities: ['BE', 'US'] },
        sources: { identity: 'register' },
      })
      .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.aurelie)))
    value(
      await reportPersonError(conn.db, await hugues(), subId, P.aurelie, {
        info: 'other',
        text: 'Aurélie Montclar est aussi de nationalité française.',
      }),
    )
    value(
      await reportPersonError(conn.db, await hugues(), subId, P.hugues, {
        info: 'function',
        text: 'Hugues Montclar dirige la société, il n’en est plus le président.',
      }),
    )
    await status('in_review')
    const [aurelie, fn] = (await registryReportsOf(conn.db, SAS_FILE)).slice(-2)
    // A piece of the file accepted, no one's; and Hugues's own piece on an accepted item.
    const piece = async (title: string, personId: string | null) => {
      const [doc] = await conn.db
        .insert(t.document)
        .values({
          class: 'kyc',
          category: personId ? 'identity_document' : 'other',
          title,
          storageKey: `test/1095-${Math.random()}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: 1,
          sha256: '0'.repeat(64),
          source: 'test',
          holderId: SAS,
          investorFileId: SAS_FILE,
          personId,
          visibility: 'holder',
        })
        .returning({ id: t.document.id })
      await conn.db.insert(t.requirement).values({
        investorFileId: SAS_FILE,
        kind: 'other_document',
        status: 'accepted',
        documentId: doc?.id as string,
      })
      return doc?.id as string
    }
    const minutes = await piece('Procès-verbal du 30/11/2026', null)
    const his = await piece('Passeport de Hugues Montclar', P.hugues)
    const w = await compliance()
    const go = (input: Record<string, unknown>) =>
      correctPersonReport(conn.db, w, SAS_FILE, { reportId: aurelie?.id, ...input })
    expect(await go({ field: 'nationality', value: 'ZZ', documentId: minutes })).toMatchObject({
      ok: false,
      fields: { value: 'invalid' },
    })
    expect(
      await go({ field: 'birth_place', value: 'x'.repeat(101), documentId: minutes }),
    ).toMatchObject({ ok: false, fields: { value: 'too_long' } })
    // No piece written on her card: its number has nothing to correct.
    expect(await go({ field: 'id_number', value: 'DEMO1', documentId: minutes })).toMatchObject({
      ok: false,
      fields: { field: 'no_piece' },
    })
    // Hugues's piece, accepted, is no ground for Aurélie's card.
    expect(await go({ field: 'nationality', value: 'FR', documentId: his })).toMatchObject({
      ok: false,
      fields: { documentId: 'unknown' },
    })
    value(await go({ field: 'nationality', value: 'fr', documentId: minutes }))
    const [own] = await conn.db
      .select({ identity: t.filePerson.identity })
      .from(t.filePerson)
      .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.aurelie)))
    // The nationality corrected first, her others kept.
    expect(own?.identity?.nationalities).toEqual(['FR', 'BE', 'US'])
    expect(own?.identity?.retained?.nationality).toEqual({ value: 'FR', before: 'BE, US' })
    // On a piece that is not the one written on her card: the line names it by its title.
    expect(
      (await card(P.aurelie))?.reports.find((r) => r.state === 'corrected')?.correction?.document,
    ).toEqual({ title: 'Procès-verbal du 30/11/2026', onCard: false })
    // The function as the card showed it before: the register's office.
    value(
      await correctPersonReport(conn.db, w, SAS_FILE, {
        reportId: fn?.id,
        field: 'entity_function',
        value: 'Direction générale',
        documentId: minutes,
      }),
    )
    const [his2] = await conn.db
      .select({ identity: t.filePerson.identity, fn: t.filePerson.entityFunction })
      .from(t.filePerson)
      .where(and(eq(t.filePerson.investorFileId, SAS_FILE), eq(t.filePerson.personId, P.hugues)))
    expect(his2?.fn).toBe('Direction générale')
    expect(his2?.identity?.retained?.entity_function).toEqual({
      value: 'Direction générale',
      before: 'president',
    })
  })

  it('reads neither an older file’s open reports nor its corrections', async () => {
    await status('draft')
    value(
      await reportPersonError(conn.db, await hugues(), subId, P.hugues, {
        info: 'other',
        text: 'Son adresse a changé.',
      }),
    )
    const now = await personReportsOf(conn.db, SAS, SAS_FILE, null)
    expect(now.get(P.hugues)?.some((r) => r.state === 'reported')).toBe(true)
    // Read from a newer file: the old file's open report is not its own.
    const later = await personReportsOf(conn.db, SAS, VIEWER, null)
    expect(later.get(P.hugues)?.some((r) => r.state === 'reported')).toBe(false)
    // Nor its corrections, written on the old file's cards.
    expect(later.get(P.hugues)?.some((r) => r.state === 'corrected')).toBe(false)
  })

  it('« Laisser non renseigné » on a card that holds nothing of it (D3 v225 4)', async () => {
    // His birth place read nowhere: neither the person nor the file's card holds it.
    await conn.db.update(t.person).set({ birthPlace: null }).where(eq(t.person.id, P.hugues))
    await conn.db
      .update(t.filePerson)
      .set({
        identity: sql`coalesce(${t.filePerson.identity}, '{}'::jsonb) || '{"birthPlace": null}'::jsonb`,
      })
      .where(eq(t.filePerson.personId, P.hugues))
    await status('draft')
    value(
      await reportPersonError(conn.db, await hugues(), subId, P.hugues, {
        info: 'identity',
        field: 'birth_place',
        text: 'Il est né à Annecy (Haute-Savoie).',
      }),
    )
    await status('in_review')
    const open = (await registryReportsOf(conn.db, SAS_FILE)).find(
      (r) => r.person?.field === 'birth_place' && r.state === 'open',
    ) as Awaited<ReturnType<typeof registryReportsOf>>[number]
    const cards = await reportCards(conn.db, { id: SAS_FILE, holderId: SAS }, [open], new Date())
    expect(cards.get(open.id)?.fields).toEqual([
      { field: 'birth_place', value: null, source: null },
    ])
    const left = value(
      await retainRegistry(conn.db, await compliance(), SAS_FILE, {
        reportId: open.id,
        answer: 'Sa carte d’identité ne porte pas de lieu lisible.',
      }),
    )
    expect(left.leftEmpty).toBe(true)
    // `core` read the card itself: the timeline row says it, and only it.
    const rows = await conn.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, SAS_FILE), eq(t.timelineEvent.action, REGISTRY_RETAINED)),
      )
    expect(rows.map((r) => r.after)).toContainEqual({ reportId: open.id, empty: true })
    expect(rows.map((r) => r.after)).toContainEqual({ reportId: office })
    // The team reads « Laissé non renseigné par 1vest »; a value kept is not.
    const seen = (await personReportsOf(conn.db, SAS, SAS_FILE, null)).get(P.hugues) ?? []
    expect(seen.find((r) => r.id === open.id)?.leftEmpty).toBe(true)
    expect(seen.find((r) => r.id === office)?.leftEmpty).toBe(false)
  })

  it('never reads another entity’s reports on a shared person', async () => {
    // Read for an entity with no file of its own: SAS's answered reports stay SAS's.
    const elsewhere = await personReportsOf(
      conn.db,
      '00000000-0000-4000-8000-0000000000c1',
      '00000000-0000-4000-8000-0000000000c2',
      null,
    )
    expect(elsewhere.size).toBe(0)
    expect((await personReportsOf(conn.db, SAS, SAS_FILE, null)).size > 0).toBe(true)
  })
})

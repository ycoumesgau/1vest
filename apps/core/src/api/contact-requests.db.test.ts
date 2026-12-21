import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { memoryStorage } from '../domain/documents/storage'
import { provisionServiceAccount } from '../domain/machine/accounts'
import { SIGN_UP_ORIGIN } from '../domain/outbox/outside'
import { seedId } from '../domain/seed/ids'
import { useStorage } from './domain'
import { type Json, openRoutes, type RouteKit } from './route-kit'

/**
 * INV-105 through the routes (#721, point 11): the investor's request, its read and its
 * attachment's upload; the Salesforce connector's list of the requests no case holds yet, and the
 * case written back by `PUT /links`. Rule 9: never a request of an account born of the sign-up.
 */
const SECRET = 's'.repeat(40)
const MONTCLAR = seedId('organisation', 'montclar-group')
const SC = seedId('holder', 'montclar-sc')
const SC_ORG = seedId('organisation', 'montclar-sc')
const caseId = (n: number) => `500${String(n).padStart(12, '0')}AAA`
const storage = memoryStorage()

let kit: RouteKit
let key: string
let camille: string
let hugues: string
let nadege: string

const investor = (method: string, route: string, token: string, body?: unknown, id?: string) =>
  kit.call(
    method,
    `[audience]/contact-requests${route}`,
    { audience: 'investor', ...(id ? { id } : {}) },
    { token, body },
  )
const machine = (method: string, route: string, body?: unknown, k: string | null = key) =>
  kit.call(
    method,
    `machine/salesforce/${route}`,
    {},
    {
      body,
      headers: k === null ? {} : { authorization: `Bearer ${k}` },
    },
  )
const listed = async () =>
  ((await machine('GET', 'contact-requests')).body.items as Json[]).map((i) => i.id)

beforeAll(async () => {
  kit = await openRoutes()
  useStorage(storage)
  key = randomBytes(32).toString('base64url')
  expect(await provisionServiceAccount(kit.db, SECRET, 'salesforce', key)).toBe('created')
  camille = await kit.signIn('client1', 'investor')
  hugues = await kit.signIn('lp-montclar-hugues', 'investor')
  nadege = await kit.signIn('lp-montclar-comptable', 'investor')
}, 180_000)

afterAll(async () => {
  useStorage(undefined)
  await kit?.close()
})

describe('the investor’s routes', () => {
  it('writes a request (201) and reads it back; 404 to another investor', async () => {
    const made = await investor('POST', '', camille, {
      subject: 'space_access',
      message: 'Je ne reçois plus mes codes.',
    })
    expect(made.status).toBe(201)
    expect(Object.keys(made.body).sort()).toEqual(
      [
        'attachment',
        'createdAt',
        'id',
        'message',
        'mine',
        'onBehalfOf',
        'reference',
        'subject',
      ].sort(),
    )
    const id = made.body.id as string
    expect((await investor('GET', '/[id]', camille, undefined, id)).body.reference).toBe(
      made.body.reference,
    )
    expect((await investor('GET', '/[id]', hugues, undefined, id)).status).toBe(404)
    expect((await investor('GET', '/[id]', camille, undefined, 'not-a-uuid')).status).toBe(400)
    expect((await investor('POST', '', camille, { subject: 'nope', message: 'x' })).status).toBe(
      400,
    )
  })

  it('signs an attachment’s upload and files it with the request', async () => {
    const pdf = Buffer.from('%PDF-1.7\n%releve\n')
    const signed = await investor('POST', '/uploads', camille, {
      mimeType: 'application/pdf',
      sizeBytes: pdf.length,
    })
    expect(signed.status).toBe(201)
    storage.objects.set(signed.body.key as string, pdf)
    const made = await investor('POST', '', camille, {
      subject: 'portfolio_documents',
      message: 'Ci-joint',
      attachment: { key: signed.body.key, name: 'releve-titres.pdf', mimeType: 'application/pdf' },
    })
    expect(made.status).toBe(201)
    expect(made.body.attachment).toEqual({
      name: 'releve-titres.pdf',
      mimeType: 'application/pdf',
      sizeBytes: pdf.length,
    })
  })

  it('opens to an adviser, whose request Salesforce reads with its firm (D2 PAR-80-aide)', async () => {
    const adviser = await kit.signIn('cgp-conseillere', 'partner')
    const made = await kit.call(
      'POST',
      '[audience]/contact-requests',
      { audience: 'partner' },
      { token: adviser, body: { subject: 'agreement_and_remuneration', message: 'Relevé de T4' } },
    )
    expect(made.status).toBe(201)
    const channel = await kit.call(
      'GET',
      '[audience]/contact-requests/channel',
      { audience: 'partner' },
      { token: adviser },
    )
    expect(channel.status).toBe(200)
    expect((channel.body.contact as Json).role).toBe('partner_relations')
    const item = ((await machine('GET', 'contact-requests')).body.items as Json[]).find(
      (i) => i.id === made.body.id,
    )
    expect(item).toMatchObject({
      adviserFirmId: seedId('organisation', 'firm-helianthe'),
      subscriptionId: null,
      subjectLabel: 'Convention et rémunération',
    })
    // Its own read stays the investor's.
    const read = await kit.call(
      'GET',
      '[audience]/contact-requests/[id]',
      { audience: 'partner', id: made.body.id as string },
      { token: adviser },
    )
    expect(read.status).toBe(404)
  })

  it('stays closed to the back office', async () => {
    const staff = await kit.signIn('bo-middle', 'backoffice')
    const r = await kit.call(
      'POST',
      '[audience]/contact-requests',
      { audience: 'backoffice' },
      { token: staff, body: { subject: 'other', message: 'x' } },
    )
    expect(r.status).toBe(404)
    const channel = await kit.call(
      'GET',
      '[audience]/contact-requests/channel',
      { audience: 'backoffice' },
      { token: staff },
    )
    expect(channel.status).toBe(404)
  })
})

describe('the connector’s list and the case written back', () => {
  it('lists the requests without a case, oldest first, each as the connector reads it', async () => {
    const made = await investor('POST', '', hugues, {
      subject: 'entity_file',
      message: 'Nouveaux statuts',
      onBehalfOf: SC,
    })
    expect(made.status).toBe(201)
    const r = await machine('GET', 'contact-requests')
    expect(r.status).toBe(200)
    const items = r.body.items as Json[]
    const times = items.map((i) => i.createdAt as string)
    expect([...times].sort()).toEqual(times)
    const item = items.find((i) => i.id === made.body.id)
    expect(item).toEqual({
      id: made.body.id,
      reference: made.body.reference,
      subject: 'entity_file',
      subjectLabel: 'Le dossier d’une entité',
      message: 'Nouveaux statuts',
      documentName: null,
      createdAt: made.body.createdAt,
      personId: seedId('person', 'montclar-hugues'),
      clientGroupId: MONTCLAR,
      holderOrganisationId: SC_ORG,
      adviserFirmId: null,
      subscriptionId: null,
    })
    // A retail request names neither group nor organisation.
    const retail = items.find((i) => i.subject === 'space_access')
    expect(retail?.clientGroupId).toBe(null)
    expect(retail?.holderOrganisationId).toBe(null)
    expect(items.some((i) => i.documentName === 'releve-titres.pdf')).toBe(true)
    // Each call writes the machine's row, staff only.
    const rows = await kit.db
      .select({ kind: t.timelineEvent.actorServiceKind, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'salesforce.contact_requests_read'))
    expect(rows.length > 0).toBe(true)
    expect(rows.every((row) => row.kind === 'salesforce' && row.visible === 'no')).toBe(true)
  })

  it('needs the machine’s key', async () => {
    expect((await machine('GET', 'contact-requests', undefined, null)).status).toBe(401)
    expect((await machine('GET', 'contact-requests', undefined, camille)).status).toBe(401)
  })

  it('takes a request off the list once its case is written back; idempotent; one case each', async () => {
    const a = (
      await investor('POST', '', nadege, { subject: 'other', message: 'A', onBehalfOf: SC })
    ).body.id as string
    const b = (
      await investor('POST', '', nadege, { subject: 'other', message: 'B', onBehalfOf: SC })
    ).body.id as string
    expect((await listed()).includes(a)).toBe(true)
    const link = (coreId: string, n: number) => ({
      links: [{ type: 'contact_request', coreId, salesforceId: caseId(n) }],
    })
    const written = await machine('PUT', 'links', link(a, 1))
    expect(written.status).toBe(200)
    expect(written.body.written).toBe(1)
    expect((await listed()).includes(a)).toBe(false)
    expect((await listed()).includes(b)).toBe(true)
    expect((await machine('PUT', 'links', link(a, 1))).body.written).toBe(0)
    expect((await machine('PUT', 'links', link(a, 2))).body).toEqual({
      error: 'taken',
      fields: { 'links.0.coreId': 'holds_another' },
    })
    expect((await machine('PUT', 'links', link(b, 1))).body).toEqual({
      error: 'taken',
      fields: { 'links.0.salesforceId': 'held' },
    })
    // Not a case's id; not a request.
    expect(
      (
        await machine('PUT', 'links', {
          links: [{ type: 'contact_request', coreId: b, salesforceId: `001${'0'.repeat(12)}AAA` }],
        })
      ).status,
    ).toBe(400)
    expect((await machine('PUT', 'links', link(SC, 3))).body).toEqual({
      error: 'invalid',
      fields: { 'links.0.coreId': 'unknown' },
    })
    const [row] = await kit.db
      .select({ sf: t.contactRequest.salesforceCaseId })
      .from(t.contactRequest)
      .where(eq(t.contactRequest.id, a))
    expect(row?.sf).toBe(caseId(1))
  })

  it('carries and links a request of an account born of an invitation (rule 9 is the sign-up only)', async () => {
    const made = (
      await investor('POST', '', hugues, {
        subject: 'team_rights',
        message: 'Invité',
        onBehalfOf: MONTCLAR,
      })
    ).body.id as string
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'user',
      subjectId: seedId('user', 'montclar-hugues'),
      actorUserId: seedId('user', 'montclar-hugues'),
      source: 'in_app',
      action: 'auth.account_created',
      after: { by: 'invitation' },
      visibleToClient: 'no',
    })
    expect((await listed()).includes(made)).toBe(true)
    // Its page says the request reaches 1vest (D1 v281, #803 point 9).
    expect((await investor('GET', '/channel', hugues)).body).toEqual({ forwarded: true })
    expect(
      (
        await machine('PUT', 'links', {
          links: [{ type: 'contact_request', coreId: made, salesforceId: caseId(7) }],
        })
      ).body.written,
    ).toBe(1)
  })

  it('never carries a request of an account born of the sign-up, nor links one (rule 9)', async () => {
    // Camille's account, marked as born of the direct sign-up, as `requestCode` writes it.
    const [camilleUser] = await kit.db
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(eq(t.appUser.id, seedId('user', 'client-1')))
    const userId = camilleUser?.id as string
    const before = await listed()
    const mine = (
      await kit.db
        .select({ id: t.contactRequest.id })
        .from(t.contactRequest)
        .where(eq(t.contactRequest.userId, userId))
    ).map((r) => r.id)
    expect(mine.length > 0).toBe(true)
    expect(mine.every((id) => before.includes(id))).toBe(true)
    expect((await investor('GET', '/channel', camille)).body).toEqual({ forwarded: true })
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'user',
      subjectId: userId,
      actorUserId: userId,
      source: 'in_app',
      action: 'auth.account_created',
      after: { by: SIGN_UP_ORIGIN },
      visibleToClient: 'no',
    })
    const after = await listed()
    expect(mine.some((id) => after.includes(id))).toBe(false)
    // Its page says so before and after sending (D1 v281, #803 point 9).
    const channel = await investor('GET', '/channel', camille)
    expect([channel.status, channel.body]).toEqual([200, { forwarded: false }])
    expect(
      (
        await machine('PUT', 'links', {
          links: [{ type: 'contact_request', coreId: mine[0], salesforceId: caseId(9) }],
        })
      ).body,
    ).toEqual({ error: 'invalid', fields: { 'links.0.coreId': 'unknown' } })
  })
})

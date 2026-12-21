import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { createDraft, deleteDraft } from '../subscriptions/service'
import { type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import {
  CONTACT_REQUEST_CREATED,
  contactChannel,
  createContactRequest,
  prepareAttachment,
  readContactRequest,
} from './service'

/**
 * INV-105 « Écrire à 1vest » (D1 v239; the contract of #721, point 11): the request and its
 * reference, the LP's « Au nom de », who reads it, the day's cap and the attachment.
 */
let kit: Kit
const HUGUES = user('montclar-hugues')
const NADEGE = user('montclar-nadege')
const OTHER_LP = user('lp2-admin')
const MONTCLAR = seedId('organisation', 'montclar-group')
const SC = seedId('holder', 'montclar-sc')
const QUERCINE = seedId('organisation', 'lp2-group')
const QUERCINE_VIE = seedId('holder', 'lp2-vie')
const CAMILLE_HOLDER = seedId('holder', 'client-1')
const PDF = Buffer.from('%PDF-1.7\n%demo\n')

const investor = (id: string, now?: Date) => kit.as(id, 'investor', now)
const ask = async (id: string, input: Record<string, unknown>, now?: Date) =>
  createContactRequest(kit.db, await investor(id, now), kit.storage, input)

beforeAll(async () => {
  kit = await openKit()
}, 180_000)

afterAll(async () => {
  await kit?.close()
})

describe('a retail request', () => {
  it('is kept with its reference, its timeline line, and no message out', async () => {
    const outbox = await kit.db.select({ id: t.outboxMessage.id }).from(t.outboxMessage)
    const made = value(
      await ask(PEOPLE.client, {
        subject: 'portfolio_documents',
        message: '  Bonjour, quand la valeur de la part au 31/12 sera-t-elle publiée ?  ',
      }),
    )
    expect(made.reference).toMatch(/^DEM-\d{4}-\d{5}$/)
    expect(made.message).toBe('Bonjour, quand la valeur de la part au 31/12 sera-t-elle publiée ?')
    expect(made.onBehalfOf).toBe(null)
    expect(made.attachment).toBe(null)
    expect(made.mine).toBe(true)
    const [row] = await kit.db
      .select()
      .from(t.contactRequest)
      .where(eq(t.contactRequest.id, made.id))
    const [client] = await kit.db
      .select({ personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    expect(row?.personId).toBe(client?.personId)
    expect(row?.holderId).toBe(null)
    expect(row?.clientGroupId).toBe(null)
    expect(row?.salesforceCaseId).toBe(null)
    const lines = await kit.db
      .select({ visible: t.timelineEvent.visibleToClient, actor: t.timelineEvent.actorUserId })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, made.id),
          eq(t.timelineEvent.action, CONTACT_REQUEST_CREATED),
        ),
      )
    expect(lines).toEqual([{ visible: 'no', actor: PEOPLE.client }])
    expect(await kit.db.select({ id: t.outboxMessage.id }).from(t.outboxMessage)).toHaveLength(
      outbox.length,
    )
  })

  it('numbers the references in order within a Paris year, and again from 1 the next', async () => {
    const a = value(await ask(PEOPLE.client, { subject: 'other', message: 'Un' }))
    const b = value(await ask(PEOPLE.client, { subject: 'other', message: 'Deux' }))
    const n = (r: string) => Number(r.slice(9))
    expect(n(b.reference)).toBe(n(a.reference) + 1)
    // 31/12/2027 at 23:30 UTC is already 2028 in Paris.
    const next = value(
      await ask(
        PEOPLE.client,
        { subject: 'other', message: 'Trois' },
        new Date('2027-12-31T23:30:00Z'),
      ),
    )
    expect(next.reference).toBe('DEM-2028-00001')
  })

  it('refuses a missing or unknown subject, an LP subject, an empty or too long message', async () => {
    expect(refusal(await ask(PEOPLE.client, { message: 'x' }))).toMatchObject({
      status: 400,
      fields: { subject: 'required' },
    })
    expect(
      refusal(await ask(PEOPLE.client, { subject: 'meeting_or_vote', message: 'x' })),
    ).toMatchObject({ status: 400, fields: { subject: 'invalid' } })
    expect(refusal(await ask(PEOPLE.client, { subject: 'other', message: '   ' }))).toMatchObject({
      status: 400,
      fields: { message: 'required' },
    })
    expect(
      refusal(await ask(PEOPLE.client, { subject: 'other', message: 'x'.repeat(2001) })),
    ).toMatchObject({ status: 400, fields: { message: 'too_long' } })
    expect(
      refusal(await ask(PEOPLE.client, { subject: 'other', message: 'Bon\u0000jour' })),
    ).toMatchObject({ status: 400, fields: { message: 'invalid' } })
    expect((await ask(PEOPLE.client, { subject: 'other', message: 'x'.repeat(2000) })).ok).toBe(
      true,
    )
  })

  it('is the investor’s only', async () => {
    const w = await kit.as(PEOPLE.middle, 'backoffice')
    expect(
      refusal(
        await createContactRequest(kit.db, w, kit.storage, { subject: 'other', message: 'x' }),
      ),
    ).toMatchObject({ status: 403 })
  })
})

describe('an LP’s request « Au nom de »', () => {
  it('is made for the group, or for an entity with its group', async () => {
    const group = value(
      await ask(HUGUES, {
        subject: 'team_rights',
        message: 'Ajouter un membre',
        onBehalfOf: MONTCLAR,
      }),
    )
    expect(group.onBehalfOf).toEqual({
      kind: 'client_group',
      id: MONTCLAR,
      name: 'Groupe Montclar',
    })
    const entity = value(
      await ask(HUGUES, { subject: 'entity_file', message: 'Statuts à jour', onBehalfOf: SC }),
    )
    expect(entity.onBehalfOf).toEqual({ kind: 'holder', id: SC, name: 'SC Montclar Patrimoine' })
    const [row] = await kit.db
      .select({ holderId: t.contactRequest.holderId, group: t.contactRequest.clientGroupId })
      .from(t.contactRequest)
      .where(eq(t.contactRequest.id, entity.id))
    expect(row).toEqual({ holderId: SC, group: MONTCLAR })
  })

  it('takes the LP’s subjects only', async () => {
    expect(
      refusal(await ask(HUGUES, { subject: 'investor_file', message: 'x', onBehalfOf: MONTCLAR })),
    ).toMatchObject({ status: 400, fields: { subject: 'invalid' } })
  })

  it('answers the same 400 for another tenant’s group or entity, a person, or nothing', async () => {
    const same = { status: 400, fields: { onBehalfOf: 'unknown' } }
    for (const onBehalfOf of [
      QUERCINE,
      QUERCINE_VIE,
      CAMILLE_HOLDER,
      seedId('holder', 'nobody'),
      'not-a-uuid',
    ]) {
      expect(refusal(await ask(HUGUES, { subject: 'other', message: 'x', onBehalfOf }))).toEqual({
        ok: false,
        ...same,
        error: 'invalid',
      })
    }
    // A reader of the SC alone reaches the SC, not the group.
    expect(
      refusal(await ask(NADEGE, { subject: 'other', message: 'x', onBehalfOf: MONTCLAR })),
    ).toMatchObject(same)
    expect((await ask(NADEGE, { subject: 'other', message: 'x', onBehalfOf: SC })).ok).toBe(true)
  })
})

describe('who reads a request', () => {
  it('its author; the colleagues who reach what it was made for; nobody else', async () => {
    const read = async (who: string, id: string) =>
      readContactRequest(kit.db, await investor(who), id)
    const retail = value(await ask(PEOPLE.client, { subject: 'other', message: 'Retail' }))
    const group = value(
      await ask(HUGUES, { subject: 'other', message: 'Groupe', onBehalfOf: MONTCLAR }),
    )
    const entity = value(await ask(HUGUES, { subject: 'other', message: 'SC', onBehalfOf: SC }))

    expect(value(await read(PEOPLE.client, retail.id)).mine).toBe(true)
    expect(refusal(await read(HUGUES, retail.id))).toEqual({ ok: false, status: 404 })
    // Nadège reads the SC: its request, read as a colleague's; not the group's.
    const seen = value(await read(NADEGE, entity.id))
    expect(seen.mine).toBe(false)
    expect(seen.onBehalfOf?.name).toBe('SC Montclar Patrimoine')
    expect(refusal(await read(NADEGE, group.id))).toEqual({ ok: false, status: 404 })
    // Another LP and the retail client read neither.
    for (const who of [OTHER_LP, PEOPLE.client]) {
      expect(refusal(await read(who, group.id))).toEqual({ ok: false, status: 404 })
      expect(refusal(await read(who, entity.id))).toEqual({ ok: false, status: 404 })
    }
    // Staff do not read it here.
    const staff = await kit.as(PEOPLE.middle, 'backoffice')
    expect(refusal(await readContactRequest(kit.db, staff, retail.id))).toEqual({
      ok: false,
      status: 404,
    })
  })
})

describe('the day’s cap', () => {
  it('refuses past the house parameter, with 429 daily_cap', async () => {
    const lp2 = OTHER_LP
    await setLimit(kit.db, 'demo.contact_requests_per_day', 1)
    try {
      expect((await ask(lp2, { subject: 'other', message: 'Un', onBehalfOf: QUERCINE })).ok).toBe(
        true,
      )
      expect(
        refusal(await ask(lp2, { subject: 'other', message: 'Deux', onBehalfOf: QUERCINE })),
      ).toEqual({ ok: false, status: 429, error: 'daily_cap', feature: 'contact_requests' })
      // Capped, an attachment is refused before its bytes are read: an object never uploaded
      // answers the cap, not « nothing_uploaded ».
      const never = `contact-requests/${lp2}/${seedId('document', 'never-uploaded')}`
      expect(
        refusal(
          await ask(lp2, {
            subject: 'other',
            message: 'Trois',
            onBehalfOf: QUERCINE,
            attachment: { key: never, name: 'x.pdf', mimeType: 'application/pdf' },
          }),
        ),
      ).toEqual({ ok: false, status: 429, error: 'daily_cap', feature: 'contact_requests' })
    } finally {
      await setLimit(kit.db, 'demo.contact_requests_per_day', null)
    }
  })
})

describe('the attachment', () => {
  async function upload(who: string, bytes = PDF, mimeType = 'application/pdf') {
    const signed = value(
      await prepareAttachment(kit.db, await investor(who), kit.storage, {
        mimeType,
        sizeBytes: bytes.length,
      }),
    )
    kit.storage.objects.set(signed.key, bytes)
    return signed.key
  }

  it('signs a key of the account, with a document’s types and size', async () => {
    const w = await investor(PEOPLE.client)
    const key = await upload(PEOPLE.client)
    expect(key.startsWith(`contact-requests/${PEOPLE.client}/`)).toBe(true)
    expect(
      refusal(
        await prepareAttachment(kit.db, w, kit.storage, { mimeType: 'text/html', sizeBytes: 3 }),
      ),
    ).toMatchObject({ status: 400, fields: { mimeType: 'not_accepted' } })
    expect(
      refusal(
        await prepareAttachment(kit.db, w, kit.storage, {
          mimeType: 'application/pdf',
          sizeBytes: 20 * 1024 * 1024 + 1,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { sizeBytes: 'too_large' } })
    expect(
      refusal(
        await prepareAttachment(kit.db, w, kit.storage, { mimeType: 'image/png', sizeBytes: 0 }),
      ),
    ).toMatchObject({ status: 400, fields: { sizeBytes: 'too_large' } })
    // A name every object inherits is no type.
    expect(
      refusal(
        await prepareAttachment(kit.db, w, kit.storage, { mimeType: 'toString', sizeBytes: 3 }),
      ),
    ).toMatchObject({ status: 400, fields: { mimeType: 'not_accepted' } })
  })

  it('counts against the day’s uploads (#160), with 429 daily_cap', async () => {
    await setLimit(kit.db, 'demo.uploads_per_day', 0)
    try {
      expect(
        refusal(
          await prepareAttachment(kit.db, await investor(OTHER_LP), kit.storage, {
            mimeType: 'application/pdf',
            sizeBytes: 3,
          }),
        ),
      ).toEqual({ ok: false, status: 429, error: 'daily_cap', feature: 'uploads' })
    } finally {
      await setLimit(kit.db, 'demo.uploads_per_day', null)
    }
  })

  it('is read, checked and fingerprinted, then named on the request', async () => {
    const key = await upload(PEOPLE.client)
    const made = value(
      await ask(PEOPLE.client, {
        subject: 'portfolio_documents',
        message: 'Ci-joint mon relevé',
        attachment: { key, name: 'releve-titres.pdf', mimeType: 'application/pdf' },
      }),
    )
    expect(made.attachment).toEqual({
      name: 'releve-titres.pdf',
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    })
    const [row] = await kit.db
      .select({ sha: t.contactRequest.attachmentSha256, key: t.contactRequest.attachmentKey })
      .from(t.contactRequest)
      .where(eq(t.contactRequest.id, made.id))
    expect(row?.key).toBe(key)
    expect(row?.sha).toMatch(/^[0-9a-f]{64}$/)
    // The same object is one request's only.
    expect(
      refusal(
        await ask(PEOPLE.client, {
          subject: 'other',
          message: 'Encore',
          attachment: { key, name: 'releve-titres.pdf', mimeType: 'application/pdf' },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { 'attachment.key': 'used' } })
  })

  it('refuses another account’s key, nothing uploaded, and bytes that are not their type', async () => {
    const theirs = await upload(HUGUES)
    const att = (key: string, mimeType = 'application/pdf') => ({
      subject: 'other',
      message: 'x',
      attachment: { key, name: 'piece.pdf', mimeType },
    })
    expect(refusal(await ask(PEOPLE.client, att(theirs)))).toMatchObject({
      status: 400,
      fields: { 'attachment.key': 'not_this_accounts' },
    })
    // Under the account's prefix, but no object of its own: a path out of it, a name not core's.
    const uuid = seedId('document', 'nothing')
    for (const key of [
      `contact-requests/${PEOPLE.client}/../../contact-requests/${HUGUES}/${uuid}`,
      `contact-requests/${PEOPLE.client}/not-a-uuid`,
      `contact-requests/${PEOPLE.client}/${uuid}/x`,
    ])
      expect(refusal(await ask(PEOPLE.client, att(key)))).toMatchObject({
        status: 400,
        fields: { 'attachment.key': 'not_this_accounts' },
      })
    // A name empty, too long, or holding a NUL.
    const mineKey = `contact-requests/${PEOPLE.client}/${uuid}`
    for (const name of ['  ', 'n'.repeat(201), 'a\u0000.pdf'])
      expect(
        refusal(
          await ask(PEOPLE.client, {
            subject: 'other',
            message: 'x',
            attachment: { key: mineKey, name, mimeType: 'application/pdf' },
          }),
        ),
      ).toMatchObject({ status: 400, fields: { 'attachment.name': 'invalid' } })
    const empty = `contact-requests/${PEOPLE.client}/${uuid}`
    expect(refusal(await ask(PEOPLE.client, att(empty)))).toMatchObject({
      status: 400,
      fields: { 'attachment.key': 'nothing_uploaded' },
    })
    const fake = await upload(PEOPLE.client, Buffer.from('<html>not a pdf</html>'))
    expect(refusal(await ask(PEOPLE.client, att(fake)))).toMatchObject({
      status: 400,
      fields: { attachment: 'content' },
    })
    expect(refusal(await ask(PEOPLE.client, att(fake, 'text/html')))).toMatchObject({
      status: 400,
      fields: { 'attachment.mimeType': 'not_accepted' },
    })
  })
})

describe('an adviser’s request (D2 PAR-80-aide)', () => {
  const HELIANTHE = seedId('organisation', 'firm-helianthe')
  const LORMEL = seedId('organisation', 'firm-lormel')
  const OTHER = user('other-adviser')
  const partner = (id: string) => kit.as(id, 'partner')
  const write = async (id: string, input: Record<string, unknown>) =>
    createContactRequest(kit.db, await partner(id), kit.storage, input)
  const orderOf = async (holderId: string) => {
    const [row] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, holderId))
    return row?.id as string
  }

  it('keeps its firm, and the subscription it names with that subscription’s client', async () => {
    const order = await orderOf(CAMILLE_HOLDER)
    const made = value(
      await write(PEOPLE.adviser, {
        subject: 'subscription',
        message: 'La vérification peut-elle reprendre avant le 03/12 ?',
        subscriptionId: order,
      }),
    )
    expect(made.about).toEqual({ kind: 'subscription', id: order })
    expect(made.onBehalfOf).toBe(null)
    const [row] = await kit.db
      .select()
      .from(t.contactRequest)
      .where(eq(t.contactRequest.id, made.id))
    expect(row).toMatchObject({
      adviserFirmId: HELIANTHE,
      subscriptionId: order,
      holderId: CAMILLE_HOLDER,
      clientGroupId: null,
    })
    // « Client concerné », and a subject that names nothing.
    const client = value(
      await write(PEOPLE.adviser, { subject: 'client', message: 'x', clientId: CAMILLE_HOLDER }),
    )
    expect(client.about).toEqual({ kind: 'holder', id: CAMILLE_HOLDER })
    expect(value(await write(PEOPLE.adviser, { subject: 'fund', message: 'x' })).about).toBe(null)
  })

  it('outlives the draft it names: deleting the draft keeps the request, naming nothing', async () => {
    const w = await partner(PEOPLE.adviser)
    const draft = value(
      await createDraft(kit.db, w, {
        holderId: CAMILLE_HOLDER,
        shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
        amount: 2_500_000,
        entryFeeBp: 0,
      }),
    )
    const made = value(
      await write(PEOPLE.adviser, {
        subject: 'subscription',
        message: 'x',
        subscriptionId: draft.id,
      }),
    )
    value(await deleteDraft(kit.db, await partner(PEOPLE.adviser), draft.id))
    const [row] = await kit.db
      .select()
      .from(t.contactRequest)
      .where(eq(t.contactRequest.id, made.id))
    expect(row).toMatchObject({ subscriptionId: null, adviserFirmId: HELIANTHE })
  })

  it('takes the partner’s subjects only, and names nothing for anyone else', async () => {
    expect(
      refusal(await write(PEOPLE.adviser, { subject: 'investor_file', message: 'x' })),
    ).toMatchObject({ status: 400, fields: { subject: 'invalid' } })
    // An investor never writes a partner’s subject.
    expect(refusal(await ask(PEOPLE.client, { subject: 'fund', message: 'x' }))).toMatchObject({
      status: 400,
      fields: { subject: 'invalid' },
    })
    expect(
      refusal(await write(PEOPLE.adviser, { subject: 'other', message: 'x', onBehalfOf: SC })),
    ).toMatchObject({ status: 400, fields: { onBehalfOf: 'not_accepted' } })
    // What a subject does not bring.
    expect(
      refusal(
        await write(PEOPLE.adviser, { subject: 'fund', message: 'x', clientId: CAMILLE_HOLDER }),
      ),
    ).toMatchObject({ status: 400, fields: { clientId: 'not_this_subject' } })
    // Another firm's client, or its order, is the same refusal as an unknown one: no oracle.
    const order = await orderOf(CAMILLE_HOLDER)
    for (const [who, input, field] of [
      [OTHER, { subject: 'subscription', subscriptionId: order }, 'subscriptionId'],
      [OTHER, { subject: 'client', clientId: CAMILLE_HOLDER }, 'clientId'],
      [PEOPLE.adviser, { subject: 'client', clientId: QUERCINE_VIE }, 'clientId'],
      [PEOPLE.adviser, { subject: 'subscription', subscriptionId: SC }, 'subscriptionId'],
      [PEOPLE.adviser, { subject: 'client', clientId: 'not-a-uuid' }, 'clientId'],
    ] as const)
      expect(refusal(await write(who, { ...input, message: 'x' }))).toMatchObject({
        status: 400,
        fields: { [field]: 'unknown' },
      })
  })

  it('is never read by an investor, not even the client it is about', async () => {
    const made = value(
      await write(PEOPLE.adviser, { subject: 'client', message: 'x', clientId: CAMILLE_HOLDER }),
    )
    expect(
      refusal(await readContactRequest(kit.db, await investor(PEOPLE.client), made.id)),
    ).toMatchObject({ status: 404 })
  })

  it('names the firm’s 1vest contact, else none', async () => {
    const mine = value(await contactChannel(kit.db, await partner(PEOPLE.adviser)))
    expect(mine).toEqual({
      forwarded: true,
      contact: {
        name: 'Grégoire Aubertin-Lesueur',
        role: 'partner_relations',
        email: 'g.aubertin-lesueur@exemple.fr',
        phone: '01 00 00 00 17',
      },
    })
    await kit.db
      .update(t.organisation)
      .set({ ownerUserId: null })
      .where(eq(t.organisation.id, LORMEL))
    expect(value(await contactChannel(kit.db, await partner(OTHER)))).toEqual({
      forwarded: true,
      contact: null,
    })
    // The investor's channel says nothing of a contact.
    expect(value(await contactChannel(kit.db, await investor(PEOPLE.client)))).toEqual({
      forwarded: true,
    })
  })
})

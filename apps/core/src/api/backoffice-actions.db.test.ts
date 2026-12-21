import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { loadRights } from '../domain/access/authorize'
import * as t from '../domain/db/schema'
import { parisDay } from '../domain/documents/received'
import { memoryStorage } from '../domain/documents/storage'
import { shareClassId } from '../domain/seed/funds'
import { act, createDraft } from '../domain/subscriptions/service'
import { CLIENT_HOLDER, PEOPLE, value } from '../domain/test-kit'
import { writer } from '../domain/write'
import { useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * BO-21's « Autres actions » through the routes (D3 v114): the fields of the body reach the
 * service, `GET expected-people` answers, and the reason of an entry is never the client's.
 */
let kit: RouteKit
let middle: string
let client: string

beforeAll(async () => {
  kit = await openRoutes()
  middle = await kit.signIn('bo-middle', 'backoffice')
  client = await kit.signIn('client1', 'investor')
}, 240_000)
afterAll(async () => kit?.close())

async function sent() {
  const w = writer(
    await loadRights(kit.db, { sessionId: 'test', userId: PEOPLE.adviser, audience: 'partner' }),
  )
  const draft = value(
    await createDraft(kit.db, w, {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
      entryFeeBp: 0,
    }),
  )
  value(await act(kit.db, w, draft.id, 'send_to_client'))
  return draft.id
}

it('lists whom the order may wait on, and hands it to one of them, its status kept', async () => {
  const id = await sent()
  const listed = await kit.call(
    'GET',
    '[audience]/subscriptions/[id]/expected-people',
    { audience: 'backoffice', id },
    { token: middle },
  )
  expect(listed.status).toBe(200)
  const people = listed.body.people as { role: string; current: boolean }[]
  expect(people.map((p) => p.role)).toEqual(['middle_office', 'adviser', 'investor'])
  const handed = await kit.call(
    'POST',
    '[audience]/subscriptions/[id]/actions/[action]',
    { audience: 'backoffice', id, action: 'take_over' },
    { token: middle, body: { owner: 'middle_office', reason: 'La cliente nous a appelés.' } },
  )
  expect([handed.status, handed.body.status]).toEqual([200, 'awaiting_investor'])
  const [row] = await kit.db
    .select({ ownerRole: t.subscription.ownerRole })
    .from(t.subscription)
    .where(eq(t.subscription.id, id))
  expect(row?.ownerRole).toBe('middle_office')
})

it('saves an entry with how, when and why it came; the client never reads why', async () => {
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  const id = file?.id as string
  const put = (body: Record<string, unknown>) =>
    kit.call(
      'PUT',
      '[audience]/files/[id]/blocks/[kind]',
      { audience: 'backoffice', id, kind: 'contact' },
      { token: middle, body: { data: { phone: '+33 1 00 00 00 03' }, ...body } },
    )
  expect((await put({ source: 'post', reason: 'Lettre reçue.' })).body).toMatchObject({
    fields: { receivedAt: 'required' },
  })
  // D3 v127: whom it called and when are said of a phone call only.
  expect(
    (
      await put({
        source: 'post',
        receivedAt: parisDay(new Date()),
        reason: 'Lettre reçue.',
        callee: 'client',
        calledAt: '00:00',
      })
    ).body,
  ).toMatchObject({ fields: { callee: 'phone_only', calledAt: 'phone_only' } })
  const reason = 'Lettre de la cliente : nouveau numéro.'
  const saved = await put({ source: 'post', receivedAt: parisDay(new Date()), reason })
  expect([saved.status, saved.body.source]).toEqual([200, 'backoffice_from_post'])
  const line = async (token: string, audience: string) => {
    const read = await kit.call(
      'GET',
      '[audience]/files/[id]/timeline',
      { audience, id },
      { token },
    )
    const items = (Array.isArray(read.body) ? read.body : read.body.items) as {
      action: string
      reason: string | null
    }[]
    return items.filter((l) => l.action === 'file.block_saved').at(-1)
  }
  expect((await line(middle, 'backoffice'))?.reason).toBe(reason)
  const own = await line(client, 'investor')
  expect([own?.action, own?.reason]).toEqual(['file.block_saved', null])
})

it('takes the back office’s reason for a piece it files, through the route (D3 v127)', async () => {
  const storage = memoryStorage()
  useStorage(storage)
  try {
    const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
    const id = await sent()
    const file = async (reason: string) => {
      const prepared = await kit.call(
        'POST',
        '[audience]/documents/uploads',
        { audience: 'backoffice' },
        {
          token: middle,
          body: {
            holderId: CLIENT_HOLDER,
            subscriptionId: id,
            mimeType: 'application/pdf',
            sizeBytes: PDF.length,
          },
        },
      )
      const key = (prepared.body as { key: string }).key
      await storage.write(key, PDF)
      return kit.call(
        'POST',
        '[audience]/documents',
        { audience: 'backoffice' },
        {
          token: middle,
          body: {
            holderId: CLIENT_HOLDER,
            subscriptionId: id,
            key,
            category: 'source_of_funds',
            title: 'Justificatif',
            mimeType: 'application/pdf',
            source: 'post',
            receivedAt: parisDay(new Date()),
            reason,
          },
        },
      )
    }
    expect((await file('x'.repeat(1001))).body).toMatchObject({ fields: { reason: 'too_long' } })
    const filed = await file('Courrier reçu.')
    expect(filed.status).toBe(201)
    const [line] = await kit.db
      .select({ reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, (filed.body as { id: string }).id))
    expect(line?.reason).toBe('Courrier reçu.')
  } finally {
    useStorage(undefined)
  }
})

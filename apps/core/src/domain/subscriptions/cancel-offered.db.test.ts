import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { shareClassId } from '../seed/funds'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { act, availableActions, createDraft } from './service'

/**
 * #897: a cancellation is offered (`availableActions`, what the screens show as « Annuler ») only
 * where `act('cancel')` takes it. The order is moved by hand to each status: what is under test
 * is the offer against the refusal, not the path that leads there.
 */
let kit: Kit
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const DAY = 86_400_000

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

async function advisedDraft() {
  return value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: VCE3_A,
      amount: 2_000_000,
      entryFeeBp: 0,
    }),
  )
}

const at = (
  id: string,
  status: 'awaiting_signature' | 'under_review' | 'funded',
  withdrawalEndsAt: Date | null = null,
) =>
  kit.db.update(t.subscription).set({ status, withdrawalEndsAt }).where(eq(t.subscription.id, id))

async function offered(
  id: string,
  userId: string,
  audience: 'investor' | 'partner' | 'backoffice',
) {
  const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, id))
  if (!sub) throw new Error('no subscription')
  return (await availableActions(kit.db, await kit.rights(userId, audience), sub)).includes(
    'cancel',
  )
}

describe('a cancellation is offered only where the service takes it (#897)', () => {
  it('to the adviser and the client up to the signature, then to the middle office alone', async () => {
    const { id } = await advisedDraft()
    expect(await offered(id, PEOPLE.adviser, 'partner')).toBe(true)
    await at(id, 'awaiting_signature')
    expect(await offered(id, PEOPLE.adviser, 'partner')).toBe(true)
    expect(await offered(id, PEOPLE.client, 'investor')).toBe(true)
    await at(id, 'under_review')
    expect(await offered(id, PEOPLE.adviser, 'partner')).toBe(false)
    expect(await offered(id, PEOPLE.client, 'investor')).toBe(false)
    expect(await offered(id, PEOPLE.middle, 'backoffice')).toBe(true)
    // What the screens no longer offer, the service refuses.
    expect(
      refusal(await act(kit.db, await kit.adviser(), id, 'cancel', { reason: 'Doublon.' })),
    ).toMatchObject({ status: 403 })
  })

  it('a funded order: to nobody once its withdrawal period is over, to everyone within it', async () => {
    const { id } = await advisedDraft()
    const now = Date.now()
    await at(id, 'funded', new Date(now - DAY))
    expect(await offered(id, PEOPLE.middle, 'backoffice')).toBe(false)
    expect(await offered(id, PEOPLE.adviser, 'partner')).toBe(false)
    expect(
      refusal(
        await act(kit.db, await kit.middle(), id, 'cancel', {
          reason: 'Doublon.',
          sharedReason: 'Une autre souscription identique est déjà en cours.',
        }),
      ),
    ).toMatchObject({ status: 409 })
    await at(id, 'funded', new Date(now + DAY))
    expect(await offered(id, PEOPLE.middle, 'backoffice')).toBe(true)
    expect(await offered(id, PEOPLE.adviser, 'partner')).toBe(true)
  })
})

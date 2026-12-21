import { and, eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { getFile } from '../reads'
import { CLIENT_HOLDER, type Kit, openKit, value } from '../test-kit'

/**
 * D1 v225 DossierDirect: a direct client's file shows the appropriateness test that stands for
 * each type of fund, the types with none yet, and its end as the next update when it comes first.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
})
afterAll(async () => kit?.close())

const day = (offset: number) => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

describe('a direct client’s suitability', () => {
  it('lists the test that stands for each type of fund, and the types not yet tested', async () => {
    const [file] = await kit.db
      .select()
      .from(t.investorFile)
      .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    const fileId = file?.id as string
    const client = await kit.client()
    const later = (seconds: number) => new Date(Date.now() + seconds * 1000)
    const rows = await kit.db
      .insert(t.suitability)
      .values([
        {
          holderId: CLIENT_HOLDER,
          type: 'appropriateness_test',
          liquidityProfile: 'evergreen',
          result: 'appropriate',
          doneAt: later(60),
          validUntil: day(20),
        },
        // An older evergreen test, blocked: the latest decides.
        {
          holderId: CLIENT_HOLDER,
          type: 'appropriateness_test',
          liquidityProfile: 'evergreen',
          result: 'blocked',
          doneAt: later(30),
          validUntil: day(700),
        },
      ])
      .returning({ id: t.suitability.id })
    try {
      const read = value(await getFile(kit.db, client.rights, fileId))
      expect(read.suitability).toMatchObject({
        type: 'appropriateness',
        validUntil: day(20),
        by: null,
        profiles: [{ liquidityProfile: 'evergreen', result: 'appropriate', validUntil: day(20) }],
        untested: ['closed_ended'],
      })
      expect(read.nextUpdate).toEqual({ dueOn: day(20), reason: 'appropriateness' })

      // A closed-ended test passed, then blocked on a later attempt: no test stands for the type.
      const blocked = await kit.db
        .insert(t.suitability)
        .values([
          {
            holderId: CLIENT_HOLDER,
            type: 'appropriateness_test',
            liquidityProfile: 'closed_ended',
            result: 'appropriate',
            doneAt: later(45),
            validUntil: day(700),
          },
          {
            holderId: CLIENT_HOLDER,
            type: 'appropriateness_test',
            liquidityProfile: 'closed_ended',
            result: 'blocked',
            doneAt: later(90),
            validUntil: day(700),
          },
        ])
        .returning({ id: t.suitability.id })
      rows.push(...blocked)
      const again = value(await getFile(kit.db, client.rights, fileId))
      expect(again.suitability?.untested).toEqual(['closed_ended'])
      expect(again.suitability?.profiles?.length).toBe(1)
    } finally {
      await kit.db.delete(t.suitability).where(
        inArray(
          t.suitability.id,
          rows.map((r) => r.id),
        ),
      )
    }
    // An adviser's attestation names no profiles.
    const attested = value(await getFile(kit.db, client.rights, fileId)).suitability
    expect([attested?.type, attested?.profiles, attested?.untested]).toEqual([
      'adviser_attestation',
      null,
      null,
    ])
  })
})

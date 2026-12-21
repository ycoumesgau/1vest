import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER as CLIENT, type Kit, openKit, PEOPLE } from '../test-kit'
import { getHolder } from './index'

/**
 * #1287: the holder's read (BO-31) serves the signature rule and the investor category, which
 * are the file's (BO-42 blocks 4 and 5), to the staff roles that read files alone, as BO-33's
 * record does (`docs/adr/2026-12-15-entity-record-reads.md`).
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const SAS = seedId('holder', 'montclar-sas')
const FACTS = [
  'signatureRule',
  'signatureLimit',
  'mifidCategory',
  'mifidClass',
  'signatureRulePeople',
  'signatureRuleDocumentId',
  'signatureRuleReference',
] as const

const holder = async (userId: string) => {
  const r = await getHolder(kit.db, (await kit.as(userId, 'backoffice')).rights, SAS)
  if (!r.ok) throw new Error(`refused: ${r.status}`)
  return r.value as Record<string, unknown>
}

describe('the holder’s read: the file’s facts to the roles that read files (#1287)', () => {
  it('serves none of them to sales or an administrator', async () => {
    for (const who of [PEOPLE.sales, PEOPLE.admin]) {
      const read = await holder(who)
      expect(FACTS.filter((key) => key in read)).toEqual([])
    }
  })

  it('serves them to the middle office and compliance', async () => {
    for (const who of [PEOPLE.middle, PEOPLE.compliance]) {
      const read = await holder(who)
      expect(FACTS.filter((key) => !(key in read))).toEqual([])
    }
  })
})

describe('the holder’s read: the investor and the adviser keep the file’s facts (#1287)', () => {
  it('serves them to the entity’s own member and to the client and adviser of a retail file', async () => {
    const reads = [
      await getHolder(kit.db, await kit.rights(seedId('user', 'montclar-hugues'), 'investor'), SAS),
      await getHolder(kit.db, await kit.rights(PEOPLE.client, 'investor'), CLIENT),
      await getHolder(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), CLIENT),
    ]
    for (const r of reads) {
      if (!r.ok) throw new Error(`refused: ${r.status}`)
      const read = r.value as Record<string, unknown>
      expect(['signatureRule', 'mifidCategory'].filter((key) => !(key in read))).toEqual([])
    }
  })
})

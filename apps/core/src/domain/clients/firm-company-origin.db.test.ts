import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { saveBlock } from '../files/blocks'
import { openEntityFile } from '../institutional/entity-file-adviser'
import { fundsPending } from '../institutional/funds-pending'
import { seedId } from '../seed/ids'
import { type Kit, openKit, refusal, value } from '../test-kit'
import { addFirmCompany } from './firm-companies'

/**
 * PAR-22-societe step 5 « Origine des fonds et compte » (D2 v198 `PAR-22-societe-etats` 4,
 * #1245): the adviser states a firm's company's origin of funds on its file, in the entity's
 * `wealth_and_source_of_funds` block that the adviser's order form and compliance already read
 * (`entityOrigins`); it holds nothing of the file's sending (INV-66 outside an order stays the
 * account alone, #1176).
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const user = (key: string) => seedId('user', key)
const LESCURE = seedId('holder', 'client-lescure')
const julien = () => kit.as(user('adviser'), 'partner')
const outsider = () => kit.as(user('other-adviser'), 'partner')

let company: { holderId: string; fileId: string }

beforeAll(async () => {
  company = value(
    await addFirmCompany(kit.db, await julien(), LESCURE, {
      company: { registration: '900000074' },
      entityKind: 'holding',
    }),
  )
  value(await openEntityFile(kit.db, await julien(), company.holderId))
})

const origin = {
  sourceOfFunds: ['asset_sale'],
  sourceOfFundsDetail: 'Vente le 18/03/2026 de locaux professionnels détenus par la société.',
}

describe('#1245: a firm’s company’s origin of funds, on its file', () => {
  it('is written by the firm’s adviser on the company’s behalf, as the order form reads it', async () => {
    value(
      await saveBlock(kit.db, await julien(), company.fileId, {
        kind: 'wealth_and_source_of_funds',
        data: origin,
      }),
    )
    const [block] = await kit.db
      .select()
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, company.fileId),
          eq(t.fileBlock.kind, 'wealth_and_source_of_funds'),
        ),
      )
      .orderBy(desc(t.fileBlock.version))
      .limit(1)
    expect([block?.source, block?.data]).toEqual(['adviser_on_behalf', origin])
  })

  it('refuses a code the file does not know, and another firm', async () => {
    expect(
      refusal(
        await saveBlock(kit.db, await julien(), company.fileId, {
          kind: 'wealth_and_source_of_funds',
          data: { sourceOfFunds: ['loan'] },
        }),
      ),
    ).toMatchObject({ status: 400 })
    expect(
      refusal(
        await saveBlock(kit.db, await outsider(), company.fileId, {
          kind: 'wealth_and_source_of_funds',
          data: origin,
        }),
      ),
    ).toMatchObject({ status: 404 })
  })

  it('owes nothing of INV-66 outside an order, so the representative can still send', async () => {
    const pending = await fundsPending(
      kit.db,
      { id: company.fileId, holderId: company.holderId, status: 'draft' },
      null,
      new Date(),
    )
    expect(pending.owed).toBe(false)
  })
})

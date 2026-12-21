import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as t from '../db/schema'
import { registerUpload } from '../documents/service'
import { wrongStatus } from '../outcome'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, TEST_SECRET, value } from '../test-kit'
import { joinResidenceProof } from './residence-proof'
import { RESIDENCE_CATEGORY } from './residence-reading'
import { declareChange } from './update'

// The reminder refused once the proof is published (`no_signatory`: a company with no validated
// representative, which the seed does not hold): `remindInTx` is made to refuse here.
vi.mock('./remind', async (original) => ({
  ...(await original<typeof import('./remind')>()),
  remindInTx: vi.fn(async () => wrongStatus('no_signatory')),
}))

/**
 * « Rappeler à … de signer » (D2 v184 `PAR-26-aide` 19 c) is one transaction: a reminder refused
 * after the proof was published leaves the proof kept from her, and writes no line.
 */
let kit: Kit
let fileId: string
const at = new Date('2026-12-02T13:05:00Z')
const CONFIG = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
  value(
    await declareChange(
      kit.db,
      await kit.as(PEOPLE.client, 'investor', new Date('2026-11-19T09:00:00Z')),
      fileId,
      { residenceCountry: 'BE' },
    ),
  )
}, 180_000)
afterAll(async () => kit?.close())

describe('a reminder refused after the proof is published', () => {
  it('rolls the proof back: still kept from her, no line written', async () => {
    const adviser = await kit.as(PEOPLE.adviser, 'partner', at)
    const key = `holders/${CLIENT_HOLDER}/${randomUUID()}`
    await kit.storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const id = value(
      await registerUpload(kit.db, adviser, kit.storage, {
        holderId: CLIENT_HOLDER,
        investorFileId: fileId,
        key,
        category: RESIDENCE_CATEGORY,
        title: 'attestation-residence-ravier.pdf',
        mimeType: 'application/pdf',
        unsent: true,
      }),
    ).id
    const fields = {
      type: 'residence_certificate',
      country: 'BE',
      name: 'Albane Ravier',
      date: '2026-11-14',
    }
    expect(
      refusal(
        await joinResidenceProof(
          kit.db,
          adviser,
          CLIENT_HOLDER,
          { documentId: id, source: 'meeting', receivedOn: '2026-12-02', fields },
          CONFIG,
        ),
      ),
    ).toMatchObject({ status: 409, current: 'no_signatory' })
    const [doc] = await kit.db.select().from(t.document).where(eq(t.document.id, id))
    expect([doc?.visibility, doc?.publishedAt]).toEqual(['staff_only', null])
    const joined = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, 'file.residence_proof_joined'),
        ),
      )
    expect(joined.length).toBe(0)
  })
})

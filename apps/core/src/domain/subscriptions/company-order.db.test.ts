import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { signatoryOf } from '../files/signatory'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { type Kit, openKit, value } from '../test-kit'
import { holderCases } from './holder-case'
import { act, createDraft } from './service'
import { startOptions } from './start-options'

/**
 * A company's order from the adviser's side (D2 v215 `PAR-22-societe-cas` 13, 14 and 16): the
 * adviser who follows its signatory is told when another adviser of the firm sends it, and an
 * American entity, or one with an American signatory or beneficial owner, is a United States
 * person whose order is not taken online.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const user = (key: string) => seedId('user', key)
const ALCYON = seedId('holder', 'company-alcyon-invest')
const VCE3_A = shareClassId('onevest-capital-europe-3', 'A')
const julien = () => kit.as(user('adviser'), 'partner')
const nadia = () => kit.as(user('adviser-admin'), 'partner')

/**
 * The signatory's own record in the company's firm: Anne Santerre, whom the seed's household
 * names without one of her own, followed here by Julien Abadie.
 */
async function signatoryRecord() {
  const signer = await signatoryOf(kit.db, ALCYON, new Date())
  const [company] = await kit.db
    .select({ firmId: t.holder.adviserFirmId })
    .from(t.holder)
    .where(eq(t.holder.id, ALCYON))
  const [own] = await kit.db
    .select({ id: t.holder.id, personId: t.holder.personId })
    .from(t.holder)
    .where(
      and(
        eq(t.holder.personId, signer?.personId as string),
        eq(t.holder.adviserFirmId, company?.firmId as string),
      ),
    )
  if (own) return own as { id: string; personId: string }
  const [made] = await kit.db
    .insert(t.holder)
    .values({
      type: 'person',
      personId: signer?.personId as string,
      channelOfOrigin: 'advised',
      adviserFirmId: company?.firmId as string,
      referentAdviserId: user('adviser'),
    })
    .returning({ id: t.holder.id, personId: t.holder.personId })
  return made as { id: string; personId: string }
}

const told = async (userId: string, subscriptionId: string) =>
  kit.db
    .select({ code: t.notification.code })
    .from(t.notification)
    .where(
      and(eq(t.notification.recipientUserId, userId), eq(t.notification.subjectId, subscriptionId)),
    )

const draftBy = async (as: Awaited<ReturnType<typeof nadia>>) =>
  value(await createDraft(kit.db, as, { holderId: ALCYON, shareClassId: VCE3_A }))

describe("D2 v215 16: the signatory's adviser is told", () => {
  it('when another adviser of the firm sends the company’s order (N1)', async () => {
    await signatoryRecord()
    const draft = await draftBy(await nadia())
    value(await act(kit.db, await nadia(), draft.id, 'send_to_client'))
    expect(await told(user('adviser'), draft.id)).toEqual([{ code: 'N1' }])
  })

  it('never when the adviser who sends it is the one who follows the signatory', async () => {
    const draft = await draftBy(await julien())
    value(await act(kit.db, await julien(), draft.id, 'send_to_client'))
    expect((await told(user('adviser'), draft.id)).some((n) => n.code === 'N1')).toBe(false)
  })
})

describe('D2 v215 13 and 14: an American company is held online', () => {
  it('from an American signatory, and the adviser reads it before the click', async () => {
    expect(await holderCases(kit.db, ALCYON, new Date())).toEqual([])
    const own = await signatoryRecord()
    await kit.db
      .update(t.person)
      .set({ nationalities: ['FR', 'US'] })
      .where(eq(t.person.id, own.personId))
    expect(await holderCases(kit.db, ALCYON, new Date())).toEqual(['us_person'])
    const options = value(await startOptions(kit.db, (await julien()).rights, ALCYON))
    expect(options.holderCases).toEqual(['us_person'])
    await kit.db
      .update(t.person)
      .set({ nationalities: ['FR'] })
      .where(eq(t.person.id, own.personId))
  })

  it('from its own tax answer, « Entité américaine ? Oui »', async () => {
    const [block] = await kit.db
      .select({ id: t.fileBlock.id, data: t.fileBlock.data })
      .from(t.fileBlock)
      .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
      .where(
        and(
          eq(t.investorFile.holderId, ALCYON),
          eq(t.investorFile.isCurrent, 'yes'),
          eq(t.fileBlock.kind, 'tax_residence'),
        ),
      )
    expect(block).toBeDefined()
    const data = (block?.data ?? {}) as Record<string, unknown>
    const answers = (data.answers ?? {}) as Record<string, unknown>
    await kit.db
      .update(t.fileBlock)
      .set({ data: { ...data, answers: { ...answers, us: 'yes' } } })
      .where(eq(t.fileBlock.id, block?.id as string))
    expect(await holderCases(kit.db, ALCYON, new Date())).toEqual(['us_person'])
  })
})

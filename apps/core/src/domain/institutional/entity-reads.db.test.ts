import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { restoreCheckpoint } from '../demo/checkpoints'
import { MONTCLAR } from '../demo/montclar'
import { saveBlock } from '../files/blocks'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, TEST_SECRET, value } from '../test-kit'
import { getSignatories } from './signatories'
import { getTunnel } from './tunnel'

/**
 * #721 points 25.1 and 25.3, on Corbélie Participations SAS's file of the checkpoint « dossier
 * institutionnel en cours »: INV-66's origins of an entity are codes core checks, and INV-68's
 * summary says where the entity's people came from.
 */
let kit: Kit
let subscriptionId: string
const env = {
  DEMO_MAILBOX: 'demo.mailbox@example.test',
  AUTH_SECRET: TEST_SECRET,
  DEMO_PRESENTER_CODE: 'presenter-code-of-the-test',
}

beforeAll(async () => {
  kit = await openKit()
  value(
    await restoreCheckpoint(
      kit.db,
      await kit.as(PEOPLE.admin, 'backoffice'),
      'institutional_in_progress',
      { confirm: 'institutional_in_progress', code: env.DEMO_PRESENTER_CODE },
      env,
      kit.storage,
    ),
  )
  const [sub] = await kit.db
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, MONTCLAR.holder))
  subscriptionId = sub?.id as string
}, 180_000)
afterAll(async () => kit?.close())

describe('an entity’s source of funds (INV-66, #721 point 25.1)', () => {
  it('takes the six codes of the PRD only, each once, and the tunnel reads them', async () => {
    // The preparer fills the file while it is open to the holder.
    await kit.db
      .update(t.investorFile)
      .set({ status: 'draft' })
      .where(eq(t.investorFile.id, MONTCLAR.file))
    const preparer = await kit.as(MONTCLAR.preparer, 'investor')
    const save = (sourceOfFunds: unknown, detail?: unknown) =>
      saveBlock(kit.db, preparer, MONTCLAR.file, {
        kind: 'wealth_and_source_of_funds',
        data: { sourceOfFunds, ...(detail !== undefined ? { sourceOfFundsDetail: detail } : {}) },
      })
    // A person's code is not an entity's.
    expect(await save(['savings'])).toMatchObject({
      ok: false,
      status: 400,
      fields: { sourceOfFunds: 'unknown_choice' },
    })
    expect(await save('subsidiary_dividends')).toMatchObject({
      ok: false,
      fields: { sourceOfFunds: 'invalid' },
    })
    // A code given twice is kept once, as a person's choices are.
    expect(value(await save(['borrowing', 'borrowing'])).data).toMatchObject({
      sourceOfFunds: ['borrowing'],
    })
    expect(await save(['other'], 'x'.repeat(501))).toMatchObject({
      ok: false,
      fields: { sourceOfFundsDetail: 'invalid' },
    })
    expect(await save(['other'], 42)).toMatchObject({
      ok: false,
      fields: { sourceOfFundsDetail: 'invalid' },
    })
    expect((await save(['other'], 'x'.repeat(500))).ok).toBe(true)
    expect((await save(['subsidiary_dividends', 'other'], 'Compte courant')).ok).toBe(true)
    const tunnel = value(
      await getTunnel(kit.db, await kit.rights(MONTCLAR.preparer, 'investor'), subscriptionId),
    )
    expect(tunnel.commitment.sourceOfFunds?.origins).toEqual(['subsidiary_dividends', 'other'])
    // A value core does not know, written past the check, is never read out.
    await kit.db
      .update(t.fileBlock)
      .set({ data: { sourceOfFunds: ['savings', 'borrowing'] } })
      .where(
        and(
          eq(t.fileBlock.investorFileId, MONTCLAR.file),
          eq(t.fileBlock.kind, 'wealth_and_source_of_funds'),
        ),
      )
    const again = value(
      await getTunnel(kit.db, await kit.rights(MONTCLAR.preparer, 'investor'), subscriptionId),
    )
    expect(again.commitment.sourceOfFunds?.origins).toEqual(['borrowing'])
  })
})

describe('where the entity’s people came from (INV-68, #721 point 25.3)', () => {
  const origin = async () =>
    value(
      await getSignatories(
        kit.db,
        await kit.rights(PEOPLE.compliance, 'backoffice'),
        subscriptionId,
      ),
    ).fileSummary?.people.origin
  const nameOf = async (id: string) =>
    (
      await kit.db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, id))
    )[0]?.name

  it('names who dropped the documents its links to persons were read from, oldest first', async () => {
    const preparer = await nameOf(MONTCLAR.preparer)
    expect(await origin()).toEqual({ kind: 'document', names: [preparer] })
    // One link read from a document Hugues Montclar dropped, earlier than the others.
    const [link] = await kit.db
      .select({ id: t.relationship.id })
      .from(t.relationship)
      .where(
        and(
          eq(t.relationship.toOrganisationId, MONTCLAR.entity),
          isNotNull(t.relationship.fromPersonId),
        ),
      )
      // The link read last in any order but the date's: the order must come from the date.
      .orderBy(desc(t.relationship.id))
      .limit(1)
    const hugues = seedId('user', 'montclar-hugues')
    const [dropped] = await kit.db
      .insert(t.document)
      .values({
        class: 'kyc',
        holderId: MONTCLAR.holder,
        investorFileId: MONTCLAR.file,
        category: 'articles_of_association',
        title: 'Statuts',
        storageKey: 'test/statuts.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        visibility: 'holder',
        source: 'demo',
        uploadedBy: hugues,
        createdAt: new Date('2020-01-01'),
      })
      .returning({ id: t.document.id })
    await kit.db
      .update(t.relationship)
      .set({ sourceDocumentId: dropped?.id, createdAt: new Date('2020-01-01') })
      .where(eq(t.relationship.id, link?.id as string))
    expect(await origin()).toEqual({ kind: 'document', names: [await nameOf(hugues), preparer] })
  })

  it('says `person` for links read from no document, `register` for the officers alone', async () => {
    await kit.db
      .update(t.relationship)
      .set({ sourceDocumentId: null })
      .where(eq(t.relationship.toOrganisationId, MONTCLAR.entity))
    // Corbélie's identity block came from the register and the preparer completed it: the
    // officers name him, as « Repris du registre public, complété par … » does.
    const preparer = await nameOf(MONTCLAR.preparer)
    expect(await origin()).toEqual({ kind: 'person', names: [preparer] })
    await kit.db
      .update(t.relationship)
      .set({ status: 'rejected' })
      .where(eq(t.relationship.toOrganisationId, MONTCLAR.entity))
    expect(await origin()).toEqual({ kind: 'register', names: [preparer] })
  })
})

import { and, desc, eq, isNull } from 'drizzle-orm'
import { loadRights, type Rights } from './access/authorize'
import { seal } from './auth/secrets'
import type { Audience } from './auth/signIn'
import type { Database } from './db/client'
import { connect } from './db/client'
import * as t from './db/schema'
import { createEmptyDatabase, runMigrations } from './db/testing'
import { withDemoStandIns } from './documents/demo-store'
import { memoryStorage } from './documents/storage'
import { confirmFile, requestFileCode } from './files/confirmation'
import { wholePersonBlocks } from './files/fixtures'
import type { ScreeningProvider } from './files/screening'
import type { Outcome } from './outcome'
import { payByDebit as payByDebitWith } from './payments/service'
import { seed } from './seed'
import { seedId } from './seed/ids'
import { readAndSign } from './signing/complete'
import { type FaceIdPurpose, faceIdProof, requestChallenge } from './signing/face-id'
import { requestSignatureCode } from './signing/service'
import { seeAll } from './subscriptions/checks'
import {
  type ActInput,
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from './subscriptions/service'
import { type Writer, writer } from './write'

/**
 * What the database tests of the domain share: a seeded database of their own, the seeded
 * people, a writer per call, and the steps of a retail order up to the signature. Imported by
 * tests only.
 */
export type Kit = Awaited<ReturnType<typeof openKit>>

export const user = (key: string) => seedId('user', key)
export const PEOPLE = {
  client: user('client-1'),
  adviser: user('adviser'),
  middle: user('staff-middle-office'),
  compliance: user('staff-compliance'),
  compliance2: user('staff-compliance-second'),
  sales: user('staff-sales'),
  admin: user('staff-admin'),
}
export const CLIENT_HOLDER = seedId('holder', 'client-1')
/** The auth secret of the domain's tests: it seals and checks the codes. */
export const TEST_SECRET = 'a-test-secret-of-at-least-thirty-two-characters'

/**
 * The `invite` action's body for a test: BO-23's contact, at an alias of the test mailbox, and
 * the invitation's environment.
 */
export const startLinkTo = (alias: string) => ({
  invitee: {
    email: `demo.mailbox+${alias}@example.test`,
    name: 'Contact de démonstration',
    position: 'Directeur financier',
  },
  invitation: {
    secret: TEST_SECRET,
    investorUrl: 'https://investor.example.test',
    mailbox: 'demo.mailbox@example.test',
  },
})

export function value<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Error(`refused: ${JSON.stringify(outcome)}`)
  return outcome.value
}
export const refusal = <T>(outcome: Outcome<T>) => (outcome.ok ? 'ok' : outcome)

export async function openKit() {
  const database = await createEmptyDatabase()
  const migrated = runMigrations(database.url)
  if (migrated.status !== 0) throw new Error(`migration failed:\n${migrated.output}`)
  const conn = connect(database.url)
  await seed(conn.db, { DEMO_MAILBOX: 'demo.mailbox@example.test' })
  const db = conn.db
  const rights = (userId: string, audience: Audience): Promise<Rights> =>
    loadRights(db, { sessionId: 'test', userId, audience })
  const as = async (userId: string, audience: Audience, now?: Date) =>
    writer(await rights(userId, audience), { now })
  const client = () => as(PEOPLE.client, 'investor')
  const adviser = () => as(PEOPLE.adviser, 'partner')
  const middle = () => as(PEOPLE.middle, 'backoffice')
  const compliance = () => as(PEOPLE.compliance, 'backoffice')
  /** The bucket the signed forms are filed in. */
  const storage = withDemoStandIns(memoryStorage())
  /**
   * The signatory reads every document to its end and signs with the code sent (INV-54), as the
   * portal does; `action` for an institutional signatory.
   */
  const sign = (
    w: Writer,
    id: string,
    input: ActInput = {},
    action: 'sign' | 'sign_institutional' = 'sign',
  ) => readAndSign(db, w, id, { secret: TEST_SECRET, storage, action, input })
  /**
   * A phone of the user with Face ID on and its secret (#393), as the shell activates it; its
   * other columns as given (revoked, Face ID off).
   */
  async function faceIdDevice(
    userId: string,
    values: { biometricsEnabled?: boolean; revokedAt?: Date | null; platform?: string } = {},
  ) {
    const key = Buffer.alloc(32, userId.slice(0, 2)).toString('base64url')
    const [made] = await db
      .insert(t.device)
      .values({
        userId,
        platform: 'ios',
        biometricsEnabled: true,
        signingKey: seal(TEST_SECRET, { k: key }),
        ...values,
      })
      .returning({ id: t.device.id })
    return { id: made?.id as string, key }
  }

  /** Face ID's answer for one act, as the shell gives it: the device's challenge and its proof. */
  async function faceId(
    w: Writer,
    device: { id: string; key: string },
    purpose: FaceIdPurpose,
    subjectId: string,
  ) {
    const asked = await requestChallenge(
      db,
      w,
      device.id,
      purpose === 'file'
        ? { purpose, investorFileId: subjectId }
        : { purpose, subscriptionId: subjectId },
      TEST_SECRET,
    )
    if (!asked.ok) throw new Error(`faceId: ${JSON.stringify(asked)}`)
    return {
      method: 'face_id' as const,
      deviceId: device.id,
      challenge: asked.value.challenge,
      proof: faceIdProof(device.key, asked.value.message),
      secret: TEST_SECRET,
    }
  }

  /**
   * « Régler par prélèvement » (INV-57): the signatory asks for the mandate's code and types it;
   * Face ID needs none. A refused request answers as the debit would.
   */
  async function payByDebit(
    w: Writer,
    id: string,
    how:
      | { method: 'email_code'; deviceId: null }
      | { method: 'face_id'; deviceId: string; challenge: string; proof: string },
  ) {
    if (how.method === 'face_id') {
      return payByDebitWith(db, w, id, { ...how, secret: TEST_SECRET })
    }
    const sent = await requestSignatureCode(db, w, id, 'mandate', TEST_SECRET)
    if (!sent.ok) return sent
    return payByDebitWith(db, w, id, { ...how, code: sent.value.code, secret: TEST_SECRET })
  }

  /**
   * « Valider la souscription » (BO-21) as the middle office gives it: every line to look at
   * marked seen, then `check`. A line that blocks still refuses it.
   */
  async function check(w: Writer, id: string) {
    const seen = await seeAll(db, w, id)
    if (!seen.ok) return seen
    return act(db, w, id, 'check')
  }

  /** A personal document of the holder, as the adviser's suitability report or a scan. */
  async function personalDocument(holderId = CLIENT_HOLDER, category = 'suitability_report') {
    const [doc] = await db
      .insert(t.document)
      .values({
        class: 'personal',
        category,
        title: 'Document de démonstration',
        storageKey: `test/${category}-${Math.random()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        holderId,
        visibility: 'holder',
      })
      .returning({ id: t.document.id })
    return doc?.id as string
  }

  /**
   * An advised order of client 1, taken by the adviser and the client up to the signature. Paid
   * by transfer unless `answers` says otherwise: `{}` leaves the method to the order's default.
   */
  async function advisedToSigned(input: {
    shareClassId: string
    amount: number
    entryFeeBp?: number
    answers?: Record<string, unknown>
    /** What happens once the order is opened, before it goes on (a change of its fund). */
    opened?: () => Promise<void>
  }) {
    const draft = value(
      await createDraft(db, await adviser(), {
        holderId: CLIENT_HOLDER,
        shareClassId: input.shareClassId,
        amount: input.amount,
        entryFeeBp: input.entryFeeBp ?? 0,
      }),
    )
    await input.opened?.()
    value(await act(db, await adviser(), draft.id, 'send_to_client'))
    value(
      await fill(db, await client(), draft.id, {
        answers: input.answers ?? { paymentMethod: 'transfer' },
      }),
    )
    value(await act(db, await client(), draft.id, 'complete'))
    value(
      await act(db, await adviser(), draft.id, 'attest', {
        reportDocumentId: await personalDocument(),
      }),
    )
    value(await openKid(db, await client(), draft.id, '2026-02'))
    value(await acceptDeclarations(db, await client(), draft.id, DECLARATION_GROUPS))
    return value(await sign(await client(), draft.id))
  }

  return {
    db,
    close: async () => {
      await conn.pool.end()
      await database.drop()
    },
    rights,
    as,
    client,
    adviser,
    middle,
    compliance,
    personalDocument,
    advisedToSigned,
    sign,
    check,
    payByDebit,
    faceIdDevice,
    faceId,
    storage,
  }
}

/**
 * Fills a person's file with its six blocks, as the holder entered them, and the document they
 * name, so that it can be submitted. Written directly, as a fixture: the save path has its own
 * tests (`fields.test.ts`, `files.db.test.ts`).
 */
export async function fillPersonFile(
  db: Kit['db'],
  file: { id: string; holderId: string },
): Promise<void> {
  const [doc] = await db
    .insert(t.document)
    .values({
      class: 'kyc',
      category: 'evidence',
      title: 'Justificatif',
      holderId: file.holderId,
      investorFileId: file.id,
      visibility: 'holder',
      storageKey: `test/${file.id}`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'upload',
    })
    .returning({ id: t.document.id })
  const blocks = wholePersonBlocks(doc?.id as string)
  await db.insert(t.fileBlock).values(
    Object.entries(blocks).map(([kind, data]) => ({
      investorFileId: file.id,
      kind: kind as (typeof t.fileBlockKind.enumValues)[number],
      version: 1,
      data,
      validUntil: kind === 'identity' ? '2034-02-14' : null,
      source: 'holder' as const,
      confirmedByHolderAt: new Date(),
    })),
  )
}

/**
 * A person's file submitted as its holder does it (INV-48): a code asked, then the confirmation.
 * A refusal of either is the answer, as the submission's own would be.
 */
export async function submitByHolder(
  db: Kit['db'],
  w: Writer,
  fileId: string,
  provider?: ScreeningProvider,
) {
  const asked = await requestFileCode(db, w, fileId, TEST_SECRET)
  if (!asked.ok) return asked
  return confirmFile(db, w, fileId, { code: asked.value.code }, TEST_SECRET, provider)
}

/**
 * INV-66's answers of an LP's commitment, and the entity's account, given as its page would leave
 * them: written directly, as a fixture, so that a test of another gate meets only its own
 * (`entity-funds.db.test.ts` tests the save path).
 */
export async function answerFunds(db: Kit['db'], subscriptionId: string) {
  const [row] = await db
    .select({
      answers: t.subscription.answers,
      holderId: t.subscription.holderId,
      legalName: t.organisation.legalName,
      fileId: t.investorFile.id,
    })
    .from(t.subscription)
    .innerJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .innerJoin(
      t.investorFile,
      and(eq(t.investorFile.holderId, t.holder.id), eq(t.investorFile.isCurrent, 'yes')),
    )
    .where(eq(t.subscription.id, subscriptionId))
  if (!row) throw new Error('no LP order with a file')
  const at = new Date().toISOString()
  await db
    .update(t.subscription)
    .set({
      answers: {
        ...(row.answers as Record<string, unknown>),
        funds: { origin: 'operating_cash', explanation: 'Trésorerie de l’exercice.', at },
      },
    })
    .where(eq(t.subscription.id, subscriptionId))
  await db
    .update(t.fileBlock)
    .set({ supersededAt: new Date() })
    .where(
      and(
        eq(t.fileBlock.investorFileId, row.fileId),
        eq(t.fileBlock.kind, 'bank_details'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const [last] = await db
    .select({ version: t.fileBlock.version })
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.investorFileId, row.fileId), eq(t.fileBlock.kind, 'bank_details')))
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  await db.insert(t.fileBlock).values({
    investorFileId: row.fileId,
    kind: 'bank_details',
    version: (last?.version ?? 0) + 1,
    data: { iban: 'FR0000000000000000000000000', accountHolder: row.legalName },
    source: 'holder',
  })
}

/**
 * Four partners at 25 % each, validated: an entity's ownership known to the end, nobody above
 * 25 % (INV-63: a branch with nobody above it holds the ownership section, `ownershipPending`).
 */
export async function completeOwnership(db: Database, organisationId: string) {
  const partners = await db
    .insert(t.person)
    .values([1, 2, 3, 4].map((n) => ({ firstNames: 'Associé', lastName: `Quart ${n}` })))
    .returning({ id: t.person.id })
  await db.insert(t.relationship).values(
    partners.map((p) => ({
      fromPersonId: p.id,
      toOrganisationId: organisationId,
      type: 'owns_capital' as const,
      percentageBp: 2500,
      status: 'validated' as const,
    })),
  )
}

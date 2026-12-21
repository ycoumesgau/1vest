import { and, eq, isNull, notInArray, or } from 'drizzle-orm'
import { authorize, loadRights } from '../access/authorize'
import { prefillKeysToRemove, removePrefillKeys } from '../clients/prefill'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import type { ScreeningProvider } from '../files/screening'
import { decideHit } from '../files/service'
import { forbidden, invalid, notFound, type Outcome, ok, Refused, refusable } from '../outcome'
import { simulateIncoming } from '../payments/service'
import { reset, seedPlan } from '../seed'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { readAndSign } from '../signing/complete'
import { seeAll } from '../subscriptions/checks'
import {
  acceptDeclarations,
  act,
  createDraft,
  DECLARATION_GROUPS,
  fill,
  openKid,
} from '../subscriptions/service'
import { record, type Tx, type Writer, writer } from '../write'
import { checkpointFile } from './documents'
import { prepareMontclar } from './montclar'
import { renderedSeedKeys } from './service'

/**
 * The three checkpoints of BO-94 (back-office PRD, section 10): each restores the seed, then a
 * prepared state, so that a demonstration does not replay everything live. The retail ones are
 * S-A's order of client 1; the institutional one is BO-42's file (`montclar.ts`). Each is built
 * by the domain's own services in the reset's transaction: a refusal on the way rolls everything
 * back and the demo is left as it was.
 */
export const CHECKPOINTS = [
  'retail_to_check',
  'retail_funded',
  'institutional_in_progress',
] as const
export type Checkpoint = (typeof CHECKPOINTS)[number]

/** The i18n key of each checkpoint's name in BO-94. */
export const CHECKPOINT_LABELS: Record<Checkpoint, string> = {
  retail_to_check: 'demo.checkpoint.retail_to_check',
  retail_funded: 'demo.checkpoint.retail_funded',
  institutional_in_progress: 'demo.checkpoint.institutional_in_progress',
}

const user = (key: string) => seedId('user', key)
const CLIENT_HOLDER = seedId('holder', 'client-1')
/**
 * S-A: VCE 3, class A, 20,000 € (passes D1 to D3), with the 2 % entry fee of D1 (INV-57:
 * « Sur 20 400,00 € à régler »); D2's PAR-31 draws 3 %, which the adviser may set as well.
 */
/** The signed form of the checkpoints' order: one object, written again at each restore. */
const CHECKPOINT_FORM_KEY = 'demo/checkpoints/client-1-subscription-form.pdf'

const ORDER = {
  holderId: CLIENT_HOLDER,
  shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
  amount: 2_000_000,
  entryFeeBp: 200,
}

/**
 * The screening of the new subscription (INV-50) finds a possible match on S-A's client (pass D3,
 * question 26): a namesake, which keeps the file's gate to do until compliance decides it.
 * Invented, as every person of the demo: no list holds this entry (OpenSanctions, 2026-11-29:
 * no « Camille Vasseur »; the nearest were namesakes by surname only).
 */
const NAMESAKE: ScreeningProvider = {
  name: 'simulated',
  simulated: true,
  match: async () => [
    {
      providerEntityId: 'DEMO-NAMESAKE-1',
      name: 'Camille Vasseur',
      scoreBp: 7800,
      topics: ['role.pep'],
    },
  ],
}

/** Throws the refusal, which rolls the whole checkpoint back. */
function need<T>(outcome: Outcome<T>): T {
  if (!outcome.ok) throw new Refused(outcome)
  return outcome.value
}

/**
 * « Restaurer » a checkpoint: an administrator's, confirmed by its key. It rests on the soft reset
 * (owner, 15 December 2026): no presenter's code, and the accounts real people created are kept
 * with what is theirs (`keep.ts`); `countdown.ts` announces it first.
 */
export async function restoreCheckpoint(
  db: Database,
  w: Writer,
  key: string,
  /** `code` is no longer asked (owner, 15 December 2026); a caller that still sends it is heard. */
  input: { confirm?: unknown; code?: unknown; runAt?: Date },
  env: Record<string, string | undefined> = process.env,
  storage: Storage | null = null,
): Promise<Outcome<{ checkpoint: Checkpoint; subscriptionId: string }>> {
  const decision = await authorize(db, w.rights, 'demo.reset', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const checkpoint = CHECKPOINTS.find((c) => c === key)
  if (!checkpoint) return notFound()
  if (input.confirm !== checkpoint) return invalid({ confirm: 'required' })
  // The prepared states are the personas': without them (production before the demo mailbox,
  // issue #3) there is nothing to prepare.
  if (!seedPlan(env).people) return invalid({ checkpoint: 'needs_demo_mailbox' })
  let subscriptionId = ''
  // The documents dropped to pre-fill a client that may still be stored: the timeline that finds
  // them is emptied (PAR-23, `clients/prefill.ts`).
  const prefill = await prefillKeysToRemove(db, w.now)
  const rendered = await renderedSeedKeys(db)
  const keep: { mailbox: string | undefined; accounts: readonly string[] } = {
    mailbox: env.DEMO_MAILBOX,
    accounts: [],
  }
  const done = await refusable(async () => {
    await reset(
      db,
      env,
      async (executor) => {
        const tx = executor as Tx
        subscriptionId =
          checkpoint === 'institutional_in_progress'
            ? await prepareMontclar(tx, w.now, env, storage)
            : await prepare(tx, checkpoint, w.now, { secret: env.AUTH_SECRET ?? '', storage })
        await record(tx, w, {
          subjectType: 'demo',
          subjectId: w.rights.userId,
          action: 'demo.checkpoint',
          // The reset announced that it ends, if any: its notice reads « done » (issue #1229).
          after: input.runAt ? { checkpoint, runAt: input.runAt.toISOString() } : { checkpoint },
          staffOnly: true,
        })
        await tx.insert(t.demoCheckpoint).values({
          key: checkpoint,
          label: CHECKPOINT_LABELS[checkpoint],
          restoredAt: w.now,
          restoredBy: w.rights.userId,
        })
        // A checkpoint is a state, not a replay: the e-mails of its steps are not sent; their
        // in-app notifications stay, as the parties would have read them. The kept accounts' own
        // e-mails stay.
        await tx
          .delete(t.outboxMessage)
          .where(
            keep.accounts.length > 0
              ? or(
                  isNull(t.outboxMessage.recipientUserId),
                  notInArray(t.outboxMessage.recipientUserId, [...keep.accounts]),
                )
              : undefined,
          )
      },
      keep,
    )
    return ok(null)
  })
  if (!done.ok) return done
  await removePrefillKeys(storage, [...prefill, ...rendered])
  return ok({ checkpoint, subscriptionId })
}

/** Builds a retail checkpoint's state on the fresh seed; answers the subscription it prepared. */
async function prepare(
  tx: Tx,
  checkpoint: Exclude<Checkpoint, 'institutional_in_progress'>,
  now: Date,
  signing: { secret: string; storage: Storage | null },
): Promise<string> {
  // The services open their own transactions: inside this one they are savepoints.
  const db = tx as unknown as Database
  const as = async (key: string, audience: 'investor' | 'partner' | 'backoffice') =>
    writer(await loadRights(tx, { sessionId: 'demo', userId: user(key), audience }), { now })
  const adviser = await as('adviser', 'partner')
  const client = await as('client-1', 'investor')

  // S-A, steps 1 to 4: the adviser opens the order, the client completes it, the adviser files
  // the suitability report and attests, the client reads the KID, accepts, reads the documents to
  // their end and signs with the code sent (its e-mail is left out with the others, below).
  const draft = need(await createDraft(db, adviser, ORDER))
  need(await act(db, adviser, draft.id, 'send_to_client'))
  need(await fill(db, client, draft.id, { answers: { paymentMethod: 'transfer' } }))
  need(await act(db, client, draft.id, 'complete'))
  need(
    await act(db, adviser, draft.id, 'attest', {
      reportDocumentId: await suitabilityReport(tx, now, signing.storage),
    }),
  )
  need(await openKid(db, client, draft.id, '2026-02'))
  need(await acceptDeclarations(db, client, draft.id, DECLARATION_GROUPS))
  const signed = need(
    await readAndSign(db, client, draft.id, {
      ...signing,
      input: { screening: NAMESAKE, formKey: CHECKPOINT_FORM_KEY },
    }),
  )
  if (checkpoint === 'retail_to_check') return signed.id

  // S-A, steps 5 and 6: the middle office checks, compliance clears the namesake, and the
  // simulated transfer is matched: the order waits for centralisation.
  // BO-21: the middle office looks at each line to look at, then validates.
  const middle = await as('staff-middle-office', 'backoffice')
  need(await seeAll(db, middle, signed.id))
  need(await act(db, middle, signed.id, 'check'))
  const [hit] = await tx
    .select({ id: t.screeningHit.id })
    .from(t.screeningHit)
    .innerJoin(t.screeningRun, eq(t.screeningRun.id, t.screeningHit.runId))
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.screeningRun.investorFileId))
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.screeningHit.decision, 'pending')))
  need(
    await decideHit(
      db,
      await as('staff-compliance', 'backoffice'),
      hit?.id as string,
      'cleared',
      'Homonyme : date et lieu de naissance différents.',
    ),
  )
  need(
    await simulateIncoming(db, await as('staff-middle-office', 'backoffice'), signed.id, 'exact'),
  )
  return signed.id
}

/**
 * The adviser's suitability report on client 1 (S-A, step 3), as the partner portal would have
 * registered it: an invented paper (`documents.ts`, issue #28), its bytes written at restore.
 */
async function suitabilityReport(tx: Tx, now: Date, storage: Storage | null): Promise<string> {
  const [doc] = await tx
    .insert(t.document)
    .values({
      class: 'personal',
      category: 'suitability_report',
      title: 'Rapport d’adéquation',
      ...(await checkpointFile('demo/checkpoints/client-1-suitability-report.pdf', now, storage)),
      source: 'demo',
      holderId: CLIENT_HOLDER,
      visibility: 'holder',
    })
    .returning({ id: t.document.id })
  return doc?.id as string
}

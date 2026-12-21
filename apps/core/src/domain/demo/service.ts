import { like, or } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { prefillKeysToRemove, removePrefillKeys } from '../clients/prefill'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { isSeedDocumentKey } from '../documents/seed-documents'
import type { Storage } from '../documents/storage'
import { forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { REGISTER_ID } from '../register/chain'
import { reset } from '../seed'
import { record, type Tx, type Writer } from '../write'
import { checkPresenter, type PresenterCaller } from './presenter'

/** Who restores the demo: a staff user in BO-94, or a visitor's browser from a journey's card. */
export type Restorer = { w: Writer } | { visitor: string | null; now: Date }

/** The reset's own timeline row, the first line of the new state, with its author. */
export async function recordRestore(
  tx: Tx,
  by: Restorer,
  action:
    | 'demo.reset'
    | 'demo.checkpoint'
    | 'demo.reset_announced'
    | 'demo.reset_cancelled'
    | 'demo.reset_failed',
  after: Record<string, unknown>,
) {
  if ('w' in by) {
    await record(tx, by.w, {
      subjectType: 'demo',
      subjectId: by.w.rights.userId,
      action,
      after,
      staffOnly: true,
    })
    return
  }
  // A visitor from a journey's card (D0 v159): no user, the system writes it.
  await tx.insert(t.timelineEvent).values({
    subjectType: 'demo',
    subjectId: REGISTER_ID,
    source: 'system',
    action,
    after,
    visibleToClient: 'no',
    occurredAt: by.now,
  })
}

/**
 * Restores the demo, with no check of who asks: `countdown.ts` checked it when the reset was
 * announced. The soft reset (`soft`, « Remise à zéro de la démo », owner, 15 December 2026) keeps
 * the accounts real people created and what is theirs (`keep.ts`); the full one keeps none.
 * Either replaces the rest of schema `app`, sessions included; the visitors' progress is kept
 * (PRD 50, 4.4).
 */
export async function restoreDemo(
  db: Database,
  by: Restorer,
  soft: boolean,
  env: Record<string, string | undefined> = process.env,
  storage: Storage | null = null,
  /** The time of the reset announced that this run ends: its notice reads « done » (issue #1229). */
  runAt: Date | null = null,
): Promise<{ rows: number; kept: number; dropped: number }> {
  const now = 'w' in by ? by.w.now : by.now
  // The documents dropped to pre-fill a client that may still be stored: the timeline that finds
  // them is emptied (PAR-23, `clients/prefill.ts`).
  const prefill = await prefillKeysToRemove(db, now)
  const rendered = await renderedSeedKeys(db)
  const keep:
    | {
        mailbox: string | undefined
        accounts: readonly string[]
        stats?: { kept: number; dropped: number }
      }
    | undefined = soft ? { mailbox: env.DEMO_MAILBOX, accounts: [] } : undefined
  const before = soft ? await uploadedKeys(db) : []
  const rows = await reset(
    db,
    env,
    async (tx) => {
      await recordRestore(tx as Tx, by, 'demo.reset', {
        ...(soft ? { soft: true } : {}),
        ...(runAt ? { runAt: runAt.toISOString() } : {}),
      })
    },
    keep,
  )
  // The pieces the demo's own files uploaded, gone with their rows; a kept account's stay.
  const after = new Set(soft ? await uploadedKeys(db) : [])
  await removePrefillKeys(storage, [
    ...prefill,
    ...rendered,
    ...before.filter((k) => !after.has(k) && !isSeedDocumentKey(k)),
  ])
  return { rows, kept: keep?.stats?.kept ?? 0, dropped: keep?.stats?.dropped ?? 0 }
}

/** The keys of the pieces uploaded for a holder (`holders/{id}/…`), which no seed row names. */
async function uploadedKeys(db: Database): Promise<string[]> {
  return (
    await db
      .selectDistinct({ key: t.document.storageKey })
      .from(t.document)
      .where(like(t.document.storageKey, 'holders/%'))
  ).map((d) => d.key)
}

/**
 * « Tout remettre à zéro » (back-office PRD, BO-94), at once: an administrator restores the
 * seed, after the presenter's code (DL-15, `presenter.ts`) and a confirmation. Every account goes,
 * the created ones too.
 */
export async function resetDemo(
  db: Database,
  w: Writer,
  input: { confirm?: unknown; code?: unknown },
  env: Record<string, string | undefined> = process.env,
  storage: Storage | null = null,
  caller: PresenterCaller = { visitor: null, ip: 'unknown' },
): Promise<Outcome<{ rows: number }>> {
  const decision = await authorize(db, w.rights, 'demo.reset', { kind: 'house' })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const presenter = await checkPresenter(db, caller, input.code, env, w.now)
  if (!presenter.ok) return presenter
  if (input.confirm !== 'reset') return invalid({ confirm: 'required' })
  const { rows } = await restoreDemo(db, { w }, false, env, storage)
  return ok({ rows })
}

/**
 * The keys of the seed's forms and statements, rendered at their first read: they print the state
 * of their first reader's day (a NAV BO-62 entered, an address typed, a firm changed). A reset or
 * a checkpoint removes them, so that they are rendered again from the restored seed (rule 9,
 * `seed-documents.ts`).
 */
export async function renderedSeedKeys(db: Database): Promise<string[]> {
  return (
    await db
      .select({ key: t.document.storageKey })
      .from(t.document)
      .where(
        or(
          like(t.document.storageKey, 'holders/%'),
          like(t.document.storageKey, 'funds/%/simulated-report/%'),
          like(t.document.storageKey, 'funds/%/simulated-terms/%'),
        ),
      )
  )
    .map((d) => d.key)
    .filter(isSeedDocumentKey)
}

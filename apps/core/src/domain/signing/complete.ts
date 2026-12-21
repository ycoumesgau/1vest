import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { awaitsCode } from '../files/awaits-code'
import { confirmBlock } from '../files/blocks'
import { type Outcome, ok } from '../outcome'
import { CONFIRMED_ON_THE_CARD } from '../subscriptions/checks'
import { acceptConcentration, concentrationOf } from '../subscriptions/concentration'
import { type ActInput, act, type Subscription } from '../subscriptions/service'
import type { Writer } from '../write'
import { getReadings, recordReading, requestSignatureCode } from './service'

/**
 * The signatory's whole path to a signature (INV-50, INV-52, INV-54), as the portal walks it: the
 * details entered for them confirmed, the concentration alert accepted, every document read to its last page, a code asked for and typed. For the demo's checkpoints and the tests, which
 * prepare a signed order through the same services as the portal.
 */
export async function readAll(db: Database, w: Writer, subscriptionId: string) {
  const readings = await getReadings(db, w, subscriptionId)
  if (!readings.ok) return readings
  for (const doc of readings.value.documents) {
    if (doc.readAt) continue
    const read = await recordReading(db, w, subscriptionId, {
      category: doc.category,
      version: doc.version,
      page: doc.pages,
      done: true,
    })
    if (!read.ok) return read
  }
  return getReadings(db, w, subscriptionId)
}

/**
 * INV-50 « Tout est exact », as the portal says it before the signature: every block its card
 * shows, entered for the holder and not confirmed yet, confirmed one by one. A block confirmed
 * meanwhile is no failure.
 */
export async function confirmInformation(db: Database, w: Writer, subscriptionId: string) {
  const blocks = await db
    .select({
      id: t.fileBlock.id,
      kind: t.fileBlock.kind,
      source: t.fileBlock.source,
      data: t.fileBlock.data,
      awaits: sql<boolean>`coalesce((${awaitsCode()}), false)`,
    })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .innerJoin(t.subscription, eq(t.subscription.holderId, t.investorFile.holderId))
    .where(
      and(
        eq(t.subscription.id, subscriptionId),
        eq(t.investorFile.isCurrent, 'yes'),
        isNull(t.fileBlock.supersededAt),
        isNull(t.fileBlock.confirmedByHolderAt),
      ),
    )
  for (const b of blocks) {
    if (b.source === 'holder') continue
    if (!(CONFIRMED_ON_THE_CARD as readonly string[]).includes(b.kind)) continue
    if (b.kind === 'bank_details' && !b.data.iban) continue
    // An account the back office entered on an approved file asks its own code (D3 v133).
    if (b.awaits) continue
    const done = await confirmBlock(db, w, b.id)
    if (!done.ok && !(done.status === 409 && done.error === 'wrong_status')) return done
  }
  return ok(null)
}

/**
 * INV-52, rule 7, as the portal says it on the amount: the concentration alert accepted for the
 * order's amount, when the amount raises it and it is not accepted yet.
 */
export async function acceptAlert(db: Database, w: Writer, subscriptionId: string) {
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, subscriptionId))
  if (!sub) return ok(null)
  const alert = await concentrationOf(db, sub)
  if (!alert?.over || alert.accepted) return ok(null)
  const done = await acceptConcentration(db, w, subscriptionId, sub.amount)
  return done.ok ? ok(null) : done
}

export async function readAndSign(
  db: Database,
  w: Writer,
  subscriptionId: string,
  options: {
    secret: string
    storage: Storage | null
    action?: 'sign' | 'sign_institutional'
    input?: ActInput
  },
): Promise<Outcome<Subscription>> {
  if ((options.action ?? 'sign') === 'sign') {
    const confirmed = await confirmInformation(db, w, subscriptionId)
    if (!confirmed.ok) return confirmed
    const accepted = await acceptAlert(db, w, subscriptionId)
    if (!accepted.ok) return accepted
  }
  const read = await readAll(db, w, subscriptionId)
  if (!read.ok) return read
  const sent = await requestSignatureCode(db, w, subscriptionId, 'sign', options.secret)
  if (!sent.ok) return sent
  return act(db, w, subscriptionId, options.action ?? 'sign', {
    method: 'email_code',
    ...options.input,
    code: sent.value.code,
    secret: options.secret,
    storage: options.storage,
  })
}

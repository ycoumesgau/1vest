import { and, eq, isNull } from 'drizzle-orm'
import * as t from '../db/schema'
import { ibanValid } from '../files/fields'
import { notFound, Refused } from '../outcome'
import type { Tx, Writer } from '../write'
import { debitCollected, expectRemainder, paymentsOf } from './funds'
import { type Account, compactIban, endMandate } from './mandate'

/**
 * A change of the bank account of a holder's file (INV-45, rule 5; the owner, 2026-11-28: « si
 * jamais tu changes de compte bancaire […] tu vas resigner un nouveau mandat de prélèvement
 * après »), once the holder made or confirmed it: an account someone entered on their behalf
 * suspends nothing before they confirm it (foundations 9). A mandate names one account: each
 * mandate in force of the holder on another account ends, and its order, which still pays by
 * debit, waits for a new one. The debit expected loses its mandate and its day, so nothing can
 * be collected; the investor signs the new mandate once the account is reviewed, or chooses
 * the transfer (INV-57). A debit already collected was collected on the mandate it had: that
 * order is left as it is. An account not whole (typed halfway, with a typo, or emptied: saved
 * as typed, PRD 1.3) names no other account: it ends nothing, by whichever path it comes.
 */
export async function accountChanged(
  tx: Tx,
  w: Writer,
  holderId: string,
  account: Account | null,
): Promise<number> {
  if (!account || !ibanValid(account.iban)) return 0
  const kept = compactIban(account.iban)
  return endInForce(tx, w, holderId, (iban) => iban !== kept)
}

/**
 * An account refused by the middle office (D3 v119 BO-41-compte): each mandate in force of the
 * holder signed on it ends, as after a change, so that its order waits for an account and the
 * refusal turns it to the transfer. A first mandate can be signed on an account under review.
 */
export async function accountRefused(
  tx: Tx,
  w: Writer,
  holderId: string,
  refusedIban: string,
): Promise<number> {
  const refused = compactIban(refusedIban)
  return endInForce(tx, w, holderId, (iban) => iban === refused)
}

/** Ends the holder's mandates in force whose account `ends` names, but a debit collected. */
async function endInForce(
  tx: Tx,
  w: Writer,
  holderId: string,
  ends: (compactIban: string) => boolean,
): Promise<number> {
  const inForce = await tx
    .select({ subscriptionId: t.mandate.subscriptionId, accountIban: t.mandate.accountIban })
    .from(t.mandate)
    .where(and(eq(t.mandate.holderId, holderId), isNull(t.mandate.endedAt)))
    .orderBy(t.mandate.signedAt)
  let ended = 0
  for (const mandate of inForce) {
    if (!ends(compactIban(mandate.accountIban))) continue
    // The order first, then its payments: the order every writer locks them in.
    const [sub] = await tx
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, mandate.subscriptionId))
      .for('update')
    if (!sub) throw new Refused(notFound())
    if (await debitCollected(tx, sub.id)) continue
    if (!(await endMandate(tx, w, sub, 'account_changed'))) continue
    ended += 1
    const expected = (await paymentsOf(tx, sub.id)).some(
      (p) => p.direction === 'incoming' && p.status === 'expected',
    )
    if (expected) await expectRemainder(tx, w, sub)
  }
  return ended
}

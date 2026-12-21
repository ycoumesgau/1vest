import { eq } from 'drizzle-orm'
import * as t from '../domain/db/schema'
import { database } from './context'

/**
 * The holder a change is made for, for the timeline's "on behalf of" (foundations 7.4, rule 6).
 * Metadata only: the service decides the right, and refuses before anything is written.
 */
export async function forHolderOf(
  kind: 'subscription' | 'investor_file' | 'request',
  id: string,
): Promise<string | null> {
  const db = database()
  if (kind === 'subscription') {
    const [row] = await db
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, id))
    return row?.holderId ?? null
  }
  if (kind === 'investor_file') {
    const [row] = await db
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, id))
    return row?.holderId ?? null
  }
  const [row] = await db
    .select({ sub: t.subscription.holderId, file: t.investorFile.holderId })
    .from(t.request)
    .leftJoin(t.subscription, eq(t.subscription.id, t.request.subscriptionId))
    .leftJoin(t.investorFile, eq(t.investorFile.id, t.request.investorFileId))
    .where(eq(t.request.id, id))
  return row?.sub ?? row?.file ?? null
}

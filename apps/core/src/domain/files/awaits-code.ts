import { and, eq, isNull, sql } from 'drizzle-orm'
import * as t from '../db/schema'
import type { Tx } from '../write'

/**
 * An account the back office entered on the holder's approved file, not confirmed yet (D3 v133
 * BO-21-saisir-banque): its save's line says so (`byCode`), so that an update opened since, or a
 * restriction, changes nothing. Until her code, no confirmation of hers takes it (`confirmBlock`,
 * « Tout est exact », INV-101), and no mandate names it (`payments/mandate.ts`).
 */
export const awaitsCode = () =>
  and(
    eq(t.fileBlock.kind, 'bank_details'),
    sql`${t.fileBlock.source}::text like 'backoffice\\_%'`,
    isNull(t.fileBlock.confirmedByHolderAt),
    sql`exists (select 1 from ${t.timelineEvent} where ${t.timelineEvent.subjectType} = 'investor_file'
      and ${t.timelineEvent.subjectId} = ${t.fileBlock.investorFileId}
      and ${t.timelineEvent.action} = 'file.block_saved'
      and ${t.timelineEvent.after}->>'kind' = 'bank_details'
      and ${t.timelineEvent.after}->>'version' = ${t.fileBlock.version}::text
      and ${t.timelineEvent.after}->>'byCode' = 'true')`,
  )

/** Whether this block is an account awaiting the holder's code (`awaitsCode`). */
export async function awaitingCode(db: Pick<Tx, 'select'>, blockId: string) {
  const [row] = await db
    .select({ id: t.fileBlock.id })
    .from(t.fileBlock)
    .where(and(eq(t.fileBlock.id, blockId), awaitsCode()))
  return Boolean(row)
}

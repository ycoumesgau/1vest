import { and, eq, inArray, type SQL, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { lockRegister } from '../register/lock'
import { LISTED_CATEGORIES } from './library-categories'

/** Who reads the library, and what it lists, apart from `library.ts` for `service.ts`. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Who reads the library and drops a file in it: a staff session with `fund.manage` on the house,
 * the menu's middle office and administrator. A holder's document also needs `document.upload`
 * on the holder (`checkTarget`), which the administrator does not hold.
 */
export async function mayDrop(db: Database, rights: Rights): Promise<boolean> {
  if (rights.audience !== 'backoffice') return false
  return (await authorize(db, rights, 'fund.manage', { kind: 'house' })).allowed
}

/** A document the library lists: published to its readers, of a library category. */
export const listedHere = (): SQL[] => [
  inArray(t.document.class, ['generic', 'personal']),
  inArray(t.document.category, [...LISTED_CATEGORIES]),
  sql`${t.document.publishedAt} IS NOT NULL`,
  sql`${t.document.visibility} <> 'staff_only'`,
]

/**
 * A withdrawn document of the library, which its readers still open from « État : Retirés »
 * (D3 v202 #865, state 6); `downloadUrl` asks it before its own rule, which finds no withdrawn
 * document.
 */
export async function withdrawnFromLibrary(
  db: Database,
  rights: Rights,
  documentId: string,
): Promise<boolean> {
  if (rights.audience !== 'backoffice' || !UUID.test(documentId)) return false
  const [doc] = await db
    .select({ class: t.document.class, holderId: t.document.holderId })
    .from(t.document)
    .where(
      and(eq(t.document.id, documentId), sql`${t.document.deletedAt} IS NOT NULL`, ...listedHere()),
    )
  if (!doc || !(await mayDrop(db, rights))) return false
  // Every staff read of a personal document writes its line, as `authorize` does for one still
  // published (auth-and-access ADR): the chain's lock first, in a transaction of its own.
  if (doc.class !== 'generic') {
    await db.transaction(async (tx) => {
      await lockRegister(tx)
      await tx.insert(t.timelineEvent).values({
        subjectType: 'document',
        subjectId: documentId,
        holderId: doc.holderId,
        actorUserId: rights.userId,
        source: 'in_app',
        action: 'staff.read',
        visibleToClient: 'no',
      })
    })
  }
  return true
}

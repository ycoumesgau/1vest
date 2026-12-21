import { and, desc, eq, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invitationState } from '../invitations/state'
import type { Tx } from '../write'

/**
 * The adviser's invitation of a client who never took it (PAR-26 « Invitation jamais ouverte »):
 * the latest one of the holder, neither taken nor revoked. An expired one is sent again too; a
 * closed one is none (a company's, once its signatory's powers no longer stand: `invitationState`),
 * so that nothing sends it again and the line offers what still can be done.
 */
export async function openInvitation(
  db: Pick<Database, 'select'> | Tx,
  holderId: string,
  now: Date,
  lock = false,
) {
  const query = db
    .select()
    .from(t.invitation)
    .where(
      and(
        eq(t.invitation.holderId, holderId),
        eq(t.invitation.kind, 'client_by_adviser'),
        isNull(t.invitation.acceptedAt),
        isNull(t.invitation.revokedAt),
      ),
    )
    .orderBy(desc(t.invitation.createdAt))
    .limit(1)
  const [row] = lock ? await query.for('update') : await query
  if (!row || (await invitationState(db as Tx, row, now)) === 'closed') return null
  return { ...row, kind: 'client_by_adviser' as const }
}

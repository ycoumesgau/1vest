import type { Rights } from '../domain/access/authorize'
import type { Database } from '../domain/db/client'
import { type LogLine, logLine, outboxRow } from '../domain/outbox/log'
import { shownAddress } from '../domain/outbox/mailbox'
import { type Outcome, ok } from '../domain/outcome'
import { type ComposeDeps, ComposeError, composeEmail, type Mail } from './compose'

/**
 * One message of the back office's log with its preview, as the reader would see it (brand
 * guide 6: shown in an outbox view), for those who may read the log only. A sign-in's code and
 * link are always masked, because a code opens a session; a push has no preview yet, nor a row
 * that cannot be rendered. The recipient outside the demo mailbox is masked, in the line and in
 * the preview's « To » (issue #160).
 */
export async function messageWithPreview(
  db: Database,
  rights: Rights,
  id: string,
  deps: ComposeDeps & { mailbox?: string },
): Promise<Outcome<{ message: LogLine; preview: Mail | null }>> {
  const found = await outboxRow(db, rights, id)
  if (!found.ok) return found
  const row = found.value
  let preview: Mail | null = null
  if (row.channel === 'email') {
    try {
      const mail = await composeEmail(row, { ...deps, masked: true })
      preview = { ...mail, to: shownAddress(mail.to, deps.mailbox) }
    } catch (error) {
      if (!(error instanceof ComposeError)) throw error
    }
  }
  return ok({ message: logLine(row, deps.mailbox), preview })
}

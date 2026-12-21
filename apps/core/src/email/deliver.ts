import type { Deliver, Delivery, OutboxRow } from '../domain/outbox/delivery'
import type { OutsideVerdict } from '../domain/outbox/outside'
import {
  type ComposeDeps,
  ComposeError,
  composeEmail,
  insideDemoMailbox,
  type Mail,
} from './compose'

/** A rendered message and the outbox row it comes from, whose id makes its message id. */
export type Outgoing = Mail & { outboxId: string }

/** Sends one rendered message: the sending service over SMTP (`smtp.ts`), or the stub. */
export type Transport = (mail: Outgoing) => Promise<Delivery>

/**
 * The transport while the demo cannot send (no `RESEND_API_KEY`, or not production): the message is
 * rendered, so a template that cannot be sent fails now, and kept as `held`.
 */
export const stubTransport: Transport = async () => ({ status: 'held', reason: 'no_transport' })

export type DeliverConfig = ComposeDeps & {
  /** `DEMO_MAILBOX`: every address must be it or one of its aliases, but a created account's. */
  mailbox: string
  transport: Transport
  /**
   * Whether a row may leave for an address outside the mailbox (`domain/outbox/outside.ts`):
   * a created account's own e-mails, under the daily cap. Without it, none may.
   */
  outside?: (row: OutboxRow) => Promise<OutsideVerdict>
  /**
   * Whether one more e-mail may leave today, whatever its address (`totalVerdict`, issue #234).
   * Without it, no cap in all.
   */
  total?: () => Promise<'allowed' | 'daily_cap'>
  /** A push of the app (`domain/outbox/push.ts`); without it, pushes are held. */
  push?: Deliver
}

/**
 * One outbox row to its transport. The row is rendered first, so a template that cannot be
 * rendered fails for good even while the mailbox is missing. Then an address outside the demo
 * mailbox is refused for good, unless it is a created account's own e-mail under the day's cap
 * (issue #160), and without the mailbox everything is held. A push goes to Expo's push service
 * (`push`), held without it.
 */
export function makeDeliver(config: DeliverConfig): Deliver {
  return async (row, batch) => {
    if (row.channel === 'push') {
      return config.push ? config.push(row, batch) : { status: 'held', reason: 'no_push_service' }
    }
    if (row.channel !== 'email') return { status: 'failed', error: 'channel', retry: false }
    let mail: Mail
    try {
      mail = await composeEmail(row, config)
    } catch (error) {
      if (error instanceof ComposeError) {
        return { status: 'failed', error: error.message, retry: false }
      }
      throw error
    }
    // A mailbox that is not a plain address (an alias, a typo) counts as missing: held, not failed.
    if (!insideDemoMailbox(config.mailbox, config.mailbox)) {
      return { status: 'held', reason: 'no_demo_mailbox' }
    }
    if (!insideDemoMailbox(row.recipientAddress, config.mailbox)) {
      const verdict = config.outside ? await config.outside(row) : 'not_a_created_account'
      if (verdict === 'daily_cap') return { status: 'failed', error: 'daily_cap', retry: false }
      if (verdict !== 'allowed') {
        return { status: 'failed', error: 'outside_demo_mailbox', retry: false }
      }
    }
    if (config.total && (await config.total()) === 'daily_cap') {
      return { status: 'failed', error: 'daily_cap', retry: false }
    }
    return config.transport({ ...mail, outboxId: row.id })
  }
}

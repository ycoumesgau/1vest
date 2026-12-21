import { after } from 'next/server'
import { authConfig, database } from '../api/context'
import { loadEmailTemplate } from '../cms/email/ensureTemplates'
import type { EmailTemplate, Locale } from '../cms/email/templates'
import { freshTexts } from '../cms/texts/load'
import type { Database } from '../domain/db/client'
import { type Deliver, type DeliveryReport, deliverPending } from '../domain/outbox/delivery'
import { outsideVerdict, totalVerdict } from '../domain/outbox/outside'
import { makePushDeliver, readPushReceipts } from '../domain/outbox/push'
import { pushServiceFrom } from '../push/expo'
import type { ComposeDeps } from './compose'
import { type DeliverConfig, makeDeliver, stubTransport } from './deliver'
import { invalidSettingsTransport, smtpSettings, smtpTransport } from './smtp'

/** The template of the CMS, read through Payload's local API, loaded only when a message needs it. */
async function cmsTemplate(key: string, locale: Locale): Promise<EmailTemplate | null> {
  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('../payload.config'),
  ])
  const doc = await loadEmailTemplate(await getPayload({ config }), key, locale)
  if (!doc) return null
  return {
    key: doc.key as EmailTemplate['key'],
    subject: doc.subject,
    body: doc.body,
    action: doc.action,
    footer: doc.footer,
  }
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * The PNG of the logo `core` serves from `public/email` (#99); none without `CORE_URL`. Over
 * HTTPS only, but a local `core`'s; never with a name or a password in the address.
 */
export function logoUrlOf(coreUrl: string | undefined): string | undefined {
  if (!coreUrl) return undefined
  try {
    const url = new URL('/email/onevest-logo.png', coreUrl)
    const local = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname)
    if (url.protocol !== 'https:' && !local) return undefined
    url.username = ''
    url.password = ''
    return url.toString()
  } catch {
    return undefined
  }
}

/**
 * The delivery as the environment sets it: the demo mailbox, the portals, and the sending
 * service in production once `RESEND_API_KEY` is set (issue #3), held without `MAIL_FROM`;
 * until then, the stub.
 */
export function deliveryConfig(
  env: Record<string, string | undefined> = process.env,
  template: ComposeDeps['template'] = cmsTemplate,
): DeliverConfig {
  const auth = authConfig(env)
  const mailbox = env.DEMO_MAILBOX ?? ''
  const smtp = smtpSettings(env)
  return {
    secret: auth.secret,
    portalUrls: auth.portalUrls,
    template,
    logoUrl: logoUrlOf(env.CORE_URL),
    mailbox,
    transport:
      smtp === null
        ? stubTransport
        : smtp === 'invalid'
          ? invalidSettingsTransport
          : smtpTransport(smtp),
    outside: (row) => outsideVerdict(database(), row, mailbox),
    total: () => totalVerdict(database()),
    push: makePushDeliver(database(), pushServiceFrom(env)),
  }
}

/**
 * Each message is written in the texts the builders replaced, read within the minute (foundations
 * 2), whichever run delivers it: after a write, or the back office's.
 */
export const deliver = (config: DeliverConfig = deliveryConfig()): Deliver => {
  const send = makeDeliver(config)
  return async (row, batch) => {
    await freshTexts()
    return send(row, batch)
  }
}

/**
 * One run of the outbox, then the receipts of the pushes sent a quarter of an hour to a day ago
 * (`readPushReceipts`): a token Apple no longer knows is dropped.
 */
export async function deliverOutbox(db: Database = database()): Promise<DeliveryReport> {
  const report = await deliverPending(db, deliver())
  try {
    await readPushReceipts(db, pushServiceFrom())
  } catch (error) {
    // Expo unreachable: the receipts are asked again at the next run, within the day.
    console.error('push receipts run failed', error instanceof Error ? error.name : 'unknown')
  }
  return report
}

/**
 * After the response of a write, the messages it put in the outbox are delivered, so that an
 * e-mail leaves within the request that caused it. Outside a request (a test, a script) there is
 * nothing to wait for: the outbox keeps them for the next run.
 */
export function deliverAfterResponse(): void {
  try {
    after(async () => {
      try {
        await deliverOutbox()
      } catch (error) {
        // A failed run leaves the rows pending; the next write or run takes them. The server's
        // log says why, so a run that always fails does not go unseen.
        console.error('outbox delivery run failed', error)
      }
    })
  } catch {
    // Not inside a request.
  }
}

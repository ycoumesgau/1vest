import { createTransport } from 'nodemailer'
import type { Delivery } from '../domain/outbox/delivery'
import type { Outgoing, Transport } from './deliver'

/**
 * The sending service's SMTP account (issue #3): Resend's, from a domain the owner verified on
 * it (DKIM, SPF). The demo mailbox (`DEMO_MAILBOX`) only receives: a personal Outlook.com
 * mailbox has no SMTP by password, and a free mail domain as the sender ends in spam.
 */
export type SmtpSettings = {
  host: string
  port: number
  /** The service's login, which is not an address of the demo. */
  user: string
  /** `RESEND_API_KEY`, which Resend's Vercel integration sets on `core`. */
  password: string
  /** `MAIL_FROM`, an address of the domain verified on Resend: the only sender's address. */
  from: string
}

/** Resend's SMTP relay: implicit TLS on 465, its login the word `resend`, its password the key. */
export const RESEND_SMTP = { host: 'smtp.resend.com', port: 465, user: 'resend' } as const

/**
 * The settings as the environment gives them. Null while `RESEND_API_KEY` is not set: the stub
 * stays, without an error, so a deployment without the key still renders and holds every
 * message. `invalid` when the key is set but `MAIL_FROM` is missing or not a plain address, so
 * that the log tells a missing sender from a key not yet set. The sender is a setting, not a
 * default: which domain the demo sends from is the owner's (foundations 12). Only production
 * sends (`VERCEL_ENV`): Resend's integration sets the key on preview and development too, and a
 * pulled environment must not reach real inboxes, nor share production's quota under caps
 * each database counts apart. The former SMTP variables (`MAIL_SMTP_*`,
 * Brevo's) are not read: a value left behind on a deployment cannot send through them.
 */
export function smtpSettings(
  env: Record<string, string | undefined>,
): SmtpSettings | 'invalid' | null {
  const password = env.RESEND_API_KEY?.trim() ?? ''
  if (!password || env.VERCEL_ENV !== 'production') return null
  const from = env.MAIL_FROM?.trim() ?? ''
  if (!/^[a-z0-9._+-]+@[a-z0-9.-]+$/i.test(from)) return 'invalid'
  return { ...RESEND_SMTP, password, from }
}

/** The transport of a key set with settings that cannot send: held, with a code of its own. */
export const invalidSettingsTransport: Transport = async () => {
  console.error('smtp settings invalid: MAIL_FROM')
  return { status: 'held', reason: 'smtp_settings_invalid' }
}

/** What the SMTP client needs to send one message, and what it answers. */
export type SmtpMessage = {
  from: { name: string; address: string }
  to: string
  subject: string
  text: string
  html: string
  messageId: string
  headers: Record<string, string>
}
export type SmtpSend = (
  message: SmtpMessage,
) => Promise<{ messageId?: string; accepted: unknown[]; rejected: unknown[] }>

/**
 * The SMTP client's options: implicit TLS on 465, STARTTLS required on any other port, so
 * neither the key nor a message ever crosses in clear. The timeouts stay well inside a
 * function's time. `requireTLS` is false only for the test's local server.
 */
export function transportOptions(settings: SmtpSettings, options = { requireTLS: true }) {
  const secure = settings.port === 465
  return {
    host: settings.host,
    port: settings.port,
    secure,
    requireTLS: !secure && options.requireTLS,
    auth: { user: settings.user, pass: settings.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  }
}

/** Nodemailer over SMTP, with those options. */
export function nodemailerSend(settings: SmtpSettings, options = { requireTLS: true }): SmtpSend {
  const transporter = createTransport(transportOptions(settings, options))
  return async (message) => {
    const info = await transporter.sendMail(message)
    return { messageId: info.messageId, accepted: info.accepted, rejected: info.rejected }
  }
}

/**
 * The transport of the demo's e-mails. The guards are already passed (`makeDeliver`): it only
 * sends. The message id comes from the outbox row, so a message sent again after a lost record
 * (the delivery is at least once) carries the same id, which a mailbox may keep once. The
 * labels travel in a header; the mailbox's own rules set them, by the alias the message is
 * addressed to and by the sender's name.
 */
export function smtpTransport(
  settings: SmtpSettings,
  send: SmtpSend = nodemailerSend(settings),
): Transport {
  const domain = settings.from.slice(settings.from.lastIndexOf('@') + 1)
  return async (mail: Outgoing): Promise<Delivery> => {
    try {
      const info = await send({
        from: { name: mail.fromName, address: settings.from },
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        messageId: `<outbox.${mail.outboxId}@${domain}>`,
        headers: { 'X-Demo-Labels': mail.labels.join(', ') },
      })
      if (info.rejected.length > 0 || info.accepted.length === 0) {
        return { status: 'failed', error: 'smtp_rejected', retry: false }
      }
      return { status: 'sent', providerMessageId: info.messageId ?? `outbox.${mail.outboxId}` }
    } catch (error) {
      // The error names the recipient (its text, `rejected`, `recipient`): the server's log keeps
      // its kind only, never an address, and the outbox's log a code.
      const { code, responseCode, command } = (error ?? {}) as Record<string, unknown>
      console.error('smtp delivery failed', mail.outboxId, {
        code: typeof code === 'string' ? code : undefined,
        responseCode: typeof responseCode === 'number' ? responseCode : undefined,
        command: typeof command === 'string' ? command.split(' ')[0] : undefined,
      })
      return smtpFailure(error)
    }
  }
}

/**
 * An SMTP error as a delivery: a 5xx answer is final, for this message (a refused recipient, a
 * day's sending limit) or for every one (a refused password); a 4xx answer, a timeout or a lost
 * connection is tried again, three tries in all. The code names the kind, never the text.
 */
export function smtpFailure(error: unknown): Delivery {
  const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown }
  const status = typeof responseCode === 'number' ? responseCode : 0
  if (code === 'EAUTH' || code === 'ENOAUTH') {
    return { status: 'failed', error: 'smtp_auth', retry: status < 500 }
  }
  if (code === 'ETLS' || code === 'EREQUIRETLS') {
    return { status: 'failed', error: 'smtp_tls', retry: true }
  }
  if (status >= 500) return { status: 'failed', error: 'smtp_rejected', retry: false }
  if (status >= 400) return { status: 'failed', error: 'smtp_deferred', retry: true }
  if (code === 'EENVELOPE' || code === 'EMESSAGE') {
    return { status: 'failed', error: 'smtp_message', retry: false }
  }
  return { status: 'failed', error: 'smtp_connection', retry: true }
}

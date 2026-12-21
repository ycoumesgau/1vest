import { once } from 'node:events'
import { createServer, type Server, type Socket } from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { OutboxRow } from '../domain/outbox/delivery'
import { makeDeliver, stubTransport } from './deliver'
import { deliveryConfig } from './index'
import {
  invalidSettingsTransport,
  nodemailerSend,
  type SmtpMessage,
  type SmtpSend,
  smtpFailure,
  smtpSettings,
  smtpTransport,
  transportOptions,
} from './smtp'

const MAILBOX = 'demo.mailbox@example.test'
const PASSWORD = 'abcdefghijklmnop'
const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'

describe('the SMTP settings', () => {
  const service = {
    RESEND_API_KEY: PASSWORD,
    MAIL_FROM: 'demo@mail.example.test',
    VERCEL_ENV: 'production',
  }

  it('keep the stub, without an error, while the key is missing', () => {
    expect(smtpSettings({ DEMO_MAILBOX: MAILBOX })).toBeNull()
    expect(smtpSettings({ DEMO_MAILBOX: MAILBOX, RESEND_API_KEY: '  ' })).toBeNull()
    const env = { DEMO_MAILBOX: MAILBOX, AUTH_SECRET: SECRET }
    expect(deliveryConfig(env).transport).toBe(stubTransport)
    // The cap on every e-mail (#234) is wired into the delivery.
    expect(typeof deliveryConfig(env).total).toBe('function')
    expect(deliveryConfig({ ...env, ...service }).transport).not.toBe(stubTransport)
    expect(deliveryConfig({ ...env, ...service }).transport).not.toBe(invalidSettingsTransport)
  })

  it("use Resend's relay with its key, and MAIL_FROM as the sender", () => {
    const env = {
      ...service,
      RESEND_API_KEY: ` ${PASSWORD} `,
      MAIL_FROM: ' demo@mail.example.test ',
    }
    expect(smtpSettings({ ...env, DEMO_MAILBOX: MAILBOX })).toEqual({
      host: 'smtp.resend.com',
      port: 465,
      user: 'resend',
      password: PASSWORD,
      from: 'demo@mail.example.test',
    })
  })

  it('send from production only: a preview or a pulled environment keeps the stub', () => {
    for (const VERCEL_ENV of ['preview', 'development', '', undefined]) {
      expect(smtpSettings({ ...service, DEMO_MAILBOX: MAILBOX, VERCEL_ENV }), VERCEL_ENV).toBeNull()
      const env = { ...service, DEMO_MAILBOX: MAILBOX, AUTH_SECRET: SECRET, VERCEL_ENV }
      expect(deliveryConfig(env).transport).toBe(stubTransport)
    }
  })

  it("read none of the former service's variables, whatever is left of them", () => {
    const brevo = {
      MAIL_SMTP_USER: 'login@smtp-brevo.test',
      MAIL_SMTP_PASSWORD: PASSWORD,
      MAIL_SMTP_HOST: 'smtp-relay.brevo.com',
      MAIL_SMTP_PORT: '587',
      DEMO_MAILBOX: MAILBOX,
    }
    expect(smtpSettings(brevo)).toBeNull()
    expect(smtpSettings({ ...brevo, ...service, RESEND_API_KEY: 'other-key' })).toEqual({
      host: 'smtp.resend.com',
      port: 465,
      user: 'resend',
      password: 'other-key',
      from: 'demo@mail.example.test',
    })
  })

  it('tell a key set without a sender, or with one that cannot send, from a key not set', async () => {
    const env = { ...service, DEMO_MAILBOX: MAILBOX, AUTH_SECRET: SECRET, MAIL_FROM: 'nobody' }
    expect(deliveryConfig(env).transport).toBe(invalidSettingsTransport)
    // No sender by default: the demo's sending domain is the owner's to name (foundations 12).
    expect(smtpSettings({ ...service, DEMO_MAILBOX: MAILBOX, MAIL_FROM: undefined })).toBe(
      'invalid',
    )
    expect(smtpSettings({ ...service, MAIL_FROM: '  ' })).toBe('invalid')
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const deliver = makeDeliver({ ...deps, mailbox: MAILBOX, transport: invalidSettingsTransport })
    expect(await deliver(row())).toEqual({ status: 'held', reason: 'smtp_settings_invalid' })
    quiet.mockRestore()
  })

  it('require TLS: implicit on 465, STARTTLS on any other port', () => {
    const at = (port: number) => transportOptions({ ...settings, port })
    // The whole object: no `tls` key may loosen the certificate's check, no timeout may go.
    const base = {
      host: 'smtp.example.test',
      auth: { user: 'resend', pass: PASSWORD },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    }
    expect(at(587)).toEqual({ ...base, port: 587, secure: false, requireTLS: true })
    expect(at(2525)).toEqual({ ...base, port: 2525, secure: false, requireTLS: true })
    expect(at(465)).toEqual({ ...base, port: 465, secure: true, requireTLS: false })
  })

  it('refuse a sender that is not a plain address', () => {
    for (const from of ['Demo <a@b.test>', 'a@b.test, c@d.test', 'nobody']) {
      expect(smtpSettings({ ...service, MAIL_FROM: from }), from).toBe('invalid')
    }
  })
})

const settings = {
  host: 'smtp.example.test',
  port: 587,
  user: 'resend',
  password: PASSWORD,
  from: MAILBOX,
}

const row = (over: Partial<OutboxRow> = {}): OutboxRow => ({
  id: '00000000-0000-4000-8000-000000000042',
  channel: 'email',
  recipientUserId: null,
  recipientAddress: 'demo.mailbox+client1@example.test',
  template: 'notice.E6',
  persona: 'client1',
  sendingApp: 'investor',
  params: { locale: 'fr', code: 'N7', target: '/subscriptions/abc' },
  notificationId: null,
  status: 'pending',
  attempts: 0,
  lastError: null,
  providerMessageId: null,
  sentAt: null,
  notBefore: null,
  visitorId: null,
  journeyRunId: null,
  createdAt: new Date('2026-11-26T08:00:00Z'),
  ...over,
})

const deps = {
  secret: SECRET,
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  template: async () => null,
}

describe('the SMTP transport', () => {
  it('sends from the mailbox, with the message id of the outbox row and the labels', async () => {
    const seen: SmtpMessage[] = []
    const send: SmtpSend = async (message) => {
      seen.push(message)
      return { messageId: message.messageId, accepted: [message.to], rejected: [] }
    }
    const deliver = makeDeliver({
      ...deps,
      mailbox: MAILBOX,
      transport: smtpTransport(settings, send),
    })
    expect(await deliver(row())).toEqual({
      status: 'sent',
      providerMessageId: '<outbox.00000000-0000-4000-8000-000000000042@example.test>',
    })
    const [message] = seen
    expect(message?.from).toEqual({
      name: '1vest · Espace investisseurs · Démo',
      address: MAILBOX,
    })
    expect(message?.to).toBe('demo.mailbox+client1@example.test')
    expect(message?.headers).toEqual({ 'X-Demo-Labels': 'Persona / client1, App / investisseur' })
    expect(message?.subject.length).toBeGreaterThan(0)
    expect(message?.text.length).toBeGreaterThan(0)
    // The same row sent again is the same message.
    await deliver(row())
    expect(seen[1]?.messageId).toBe(message?.messageId)
  })

  it('fails a message the server did not accept', async () => {
    for (const answer of [
      async (message: SmtpMessage) => ({ accepted: [], rejected: [message.to] }),
      async () => ({ accepted: [], rejected: [] }),
    ]) {
      const deliver = makeDeliver({
        ...deps,
        mailbox: MAILBOX,
        transport: smtpTransport(settings, answer),
      })
      expect(await deliver(row())).toEqual({
        status: 'failed',
        error: 'smtp_rejected',
        retry: false,
      })
    }
  })

  it("keeps a code of the server's error, never its text", async () => {
    const error = Object.assign(new Error('550 5.1.1 demo.mailbox+client1@example.test unknown'), {
      code: 'EENVELOPE',
      responseCode: 550,
    })
    Object.assign(error, {
      rejected: ['real.person@example.org'],
      recipient: 'real.person@example.org',
    })
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
    const transport = smtpTransport(settings, async () => {
      throw error
    })
    const deliver = makeDeliver({ ...deps, mailbox: MAILBOX, transport })
    expect(await deliver(row())).toEqual({ status: 'failed', error: 'smtp_rejected', retry: false })
    // The server's log gets the kind of the error, never an address.
    const logged = JSON.stringify(quiet.mock.calls)
    expect(logged.includes('@')).toBe(false)
    expect(logged.includes('EENVELOPE')).toBe(true)
    quiet.mockRestore()
  })

  it('tries again what may pass later, and not what never will', () => {
    const err = (code: string | undefined, responseCode?: number) => ({ code, responseCode })
    expect(smtpFailure(err('EAUTH', 535))).toEqual({
      status: 'failed',
      error: 'smtp_auth',
      retry: false,
    })
    expect(smtpFailure(err('EAUTH', 454))).toMatchObject({ error: 'smtp_auth', retry: true })
    expect(smtpFailure(err('EENVELOPE', 550))).toMatchObject({
      error: 'smtp_rejected',
      retry: false,
    })
    // A day's sending limit is a 5xx answer at DATA.
    expect(smtpFailure(err('EMESSAGE', 550))).toMatchObject({ retry: false })
    expect(smtpFailure(err('EENVELOPE', 451))).toMatchObject({
      error: 'smtp_deferred',
      retry: true,
    })
    expect(smtpFailure(err('ETIMEDOUT'))).toMatchObject({ error: 'smtp_connection', retry: true })
    expect(smtpFailure(err('ECONNECTION'))).toMatchObject({ retry: true })
    expect(smtpFailure(err('ETLS'))).toMatchObject({ error: 'smtp_tls', retry: true })
    expect(smtpFailure(err('ETLS', 502))).toMatchObject({ error: 'smtp_tls', retry: true })
    expect(smtpFailure(err('EMESSAGE'))).toMatchObject({ error: 'smtp_message', retry: false })
    expect(smtpFailure(new TypeError('x'))).toMatchObject({ error: 'smtp_connection', retry: true })
  })
})

/**
 * A local SMTP server that speaks just enough of the protocol: it records what it was told,
 * and refuses the password or a recipient when the test asks it to.
 */
type Session = { lines: string[]; data: string }
function fakeServer(refuse: { password?: boolean; recipient?: boolean } = {}) {
  const sessions: Session[] = []
  const server: Server = createServer((socket: Socket) => {
    const session: Session = { lines: [], data: '' }
    sessions.push(session)
    let buffer = ''
    let inData = false
    let authLogin = 0
    socket.write('220 fake ESMTP\r\n')
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n')
          if (end < 0) return
          session.data += buffer.slice(0, end)
          buffer = buffer.slice(end + 5)
          inData = false
          socket.write('250 2.0.0 OK queued\r\n')
          continue
        }
        const nl = buffer.indexOf('\r\n')
        if (nl < 0) return
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 2)
        session.lines.push(line)
        const verb = line.split(' ')[0]?.toUpperCase()
        if (authLogin === 1) {
          authLogin = 2
          socket.write('334 UGFzc3dvcmQ6\r\n')
        } else if (authLogin === 2) {
          authLogin = 0
          socket.write(refuse.password ? '535 5.7.8 Bad credentials\r\n' : '235 2.7.0 Accepted\r\n')
        } else if (verb === 'EHLO') {
          socket.write('250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n')
        } else if (verb === 'AUTH' && line.toUpperCase().startsWith('AUTH PLAIN')) {
          socket.write(refuse.password ? '535 5.7.8 Bad credentials\r\n' : '235 2.7.0 Accepted\r\n')
        } else if (verb === 'AUTH') {
          authLogin = 1
          socket.write('334 VXNlcm5hbWU6\r\n')
        } else if (verb === 'MAIL') {
          socket.write('250 2.1.0 OK\r\n')
        } else if (verb === 'RCPT') {
          socket.write(
            refuse.recipient ? `550 5.1.1 ${line.slice(8)} No such user\r\n` : '250 2.1.5 OK\r\n',
          )
        } else if (verb === 'DATA') {
          inData = true
          socket.write('354 Go ahead\r\n')
        } else if (verb === 'STARTTLS') {
          socket.write('454 4.7.0 TLS not available\r\n')
        } else if (verb === 'QUIT') {
          socket.end('221 2.0.0 Bye\r\n')
        } else {
          socket.write('250 OK\r\n')
        }
      }
    })
  })
  return { server, sessions }
}

describe('the SMTP transport, over the wire', () => {
  const servers: Server[] = []
  const start = async (refuse?: { password?: boolean; recipient?: boolean }) => {
    const fake = fakeServer(refuse)
    fake.server.listen(0, '127.0.0.1')
    await once(fake.server, 'listening')
    servers.push(fake.server)
    const address = fake.server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const local = { ...settings, host: '127.0.0.1', port }
    // The test's server speaks no TLS: only here is STARTTLS not required.
    const transport = smtpTransport(local, nodemailerSend(local, { requireTLS: false }))
    return {
      sessions: fake.sessions,
      deliver: makeDeliver({ ...deps, mailbox: MAILBOX, transport }),
    }
  }
  let quiet: ReturnType<typeof vi.spyOn>
  beforeAll(() => {
    quiet = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterAll(() => {
    quiet.mockRestore()
    for (const server of servers) server.close()
  })

  it("signs in with the service's login and sends from the mailbox to the alias", async () => {
    const { sessions, deliver } = await start()
    expect(await deliver(row())).toEqual({
      status: 'sent',
      providerMessageId: '<outbox.00000000-0000-4000-8000-000000000042@example.test>',
    })
    const [session] = sessions
    const auth = session?.lines.find((line) => line.toUpperCase().startsWith('AUTH')) ?? ''
    const credentials = Buffer.from(auth.split(' ')[2] ?? '', 'base64').toString('utf8')
    expect(credentials).toBe(`\u0000resend\u0000${PASSWORD}`)
    expect(session?.lines).toContain(`MAIL FROM:<${MAILBOX}>`)
    expect(session?.lines).toContain('RCPT TO:<demo.mailbox+client1@example.test>')
    const data = session?.data ?? ''
    expect(data).toMatch(
      /^Message-ID: <outbox\.00000000-0000-4000-8000-000000000042@example\.test>$/m,
    )
    expect(data).toMatch(/^To: demo\.mailbox\+client1@example\.test$/m)
    expect(data).toMatch(/^X-Demo-Labels: Persona \/ client1, App \/ investisseur$/m)
    // The sender's name is encoded and folded; the address is the mailbox's.
    expect(data).toMatch(/^From: =\?UTF-8\?Q\?1vest_[\s\S]*?\?= <demo\.mailbox@example\.test>$/m)
  })

  it('never signs in over a connection that STARTTLS did not secure', async () => {
    const fake = fakeServer()
    fake.server.listen(0, '127.0.0.1')
    await once(fake.server, 'listening')
    servers.push(fake.server)
    const address = fake.server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const local = { ...settings, host: '127.0.0.1', port }
    // The production options: the server offers no STARTTLS, so nothing is sent.
    const transport = smtpTransport(local, nodemailerSend(local))
    const deliver = makeDeliver({ ...deps, mailbox: MAILBOX, transport })
    expect(await deliver(row())).toMatchObject({ status: 'failed', retry: true })
    const lines = fake.sessions.flatMap((session) => session.lines)
    expect(lines.some((line) => line.toUpperCase().startsWith('AUTH'))).toBe(false)
    expect(lines.some((line) => line.toUpperCase().startsWith('MAIL'))).toBe(false)
  })

  it('fails for good a refused password and a refused recipient', async () => {
    const password = await start({ password: true })
    expect(await password.deliver(row())).toEqual({
      status: 'failed',
      error: 'smtp_auth',
      retry: false,
    })
    const recipient = await start({ recipient: true })
    expect(await recipient.deliver(row())).toEqual({
      status: 'failed',
      error: 'smtp_rejected',
      retry: false,
    })
    // The server's answer quotes the recipient; the server's log never does.
    const logged = JSON.stringify(quiet.mock.calls)
    expect(logged.includes('smtp delivery failed')).toBe(true)
    expect(logged.includes('@')).toBe(false)
  })
})

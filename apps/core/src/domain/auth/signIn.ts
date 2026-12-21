import { randomUUID } from 'node:crypto'
import { and, desc, eq, gt, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import { currentVisitor } from '../db/context'
import * as t from '../db/schema'
import { invitationState } from '../invitations/state'
import { inboxOf, insideDemoMailbox, plainAddress } from '../outbox/mailbox'
import { outsideCapReached, SIGN_UP_ORIGIN } from '../outbox/outside'
import { lockRegister } from '../register/lock'
import type { Tx } from '../write'
import { digest, newCode, newToken, sameDigest, seal, unseal } from './secrets'

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
export type Executor = Database | Transaction

export type Audience = (typeof t.audience.enumValues)[number]
export const AUDIENCES = t.audience.enumValues

/** Investor PRD 9.1 and the auth ADR. */
export const CODE_VALID_MINUTES = 10
export const CODE_ATTEMPTS = 3
export const CODES_PER_EMAIL_PER_HOUR = 5
export const CODES_PER_IP_PER_HOUR = 20
/**
 * With a visitor's mark (guided journeys ADR, point D, accepted 7 December 2026): 20 codes an
 * hour per visitor, and the IP's limit ten times higher, so that a meeting room behind one
 * address is not stopped by its neighbours. A script that drops its cookie gets a new mark from
 * the proxy, so it meets the IP's raised limit: the ADR's limits say so.
 */
export const CODES_PER_VISITOR_PER_HOUR = 20
export const IP_FACTOR_WITH_VISITOR = 10
/** The absolute end of a session; inactivity ends it sooner. Not a parameter yet. */
export const SESSION_MAX_HOURS = 12
/** Investor PRD 9.1: thirty minutes without activity on the web, a house parameter. */
export const SESSION_IDLE_PARAMETER = 'auth.session_idle_minutes'
export const SESSION_IDLE_DEFAULT_MINUTES = 30
/**
 * Investor PRD 9.1, « on mobile the app lock replaces it » (#441): a session the app registered
 * its device on ends this many days after its opening, whatever its activity (an idle limit of
 * the same days would add nothing), instead of the web's minutes and hours; revoking the device
 * ends it at once.
 */
export const APP_SESSION_IDLE_PARAMETER = 'auth.app_session_idle_days'
export const APP_SESSION_IDLE_DEFAULT_DAYS = 30
/** How stale `last_seen_at` may get before a request writes it again. */
const TOUCH_AFTER_MS = 60_000

/** The portal's own path that receives the e-mail's link (built by the portal lot). */
export const LINK_PATH = '/auth/link'

export type AuthConfig = {
  /** `AUTH_SECRET`: at least 32 characters. */
  secret: string
  /** Where each audience's portal answers: the base of the e-mail's link. */
  portalUrls: Record<Audience, string>
  /**
   * `DEMO_MAILBOX`: without it the direct sign-up is closed. With it, an outside address may
   * sign up too, and its code alone may leave the mailbox (issue #160, rule 9).
   */
  mailbox?: string
  now?: () => Date
}

const nowOf = (config: AuthConfig) => config.now?.() ?? new Date()
const minutes = (n: number) => n * 60_000

export const normaliseEmail = (email: string) => email.trim().toLowerCase()

/**
 * The key of an address's hourly count and of its request's lock (issue #160): for a plain
 * address outside the demo mailbox, its inbox, so that the variants of one inbox share them;
 * otherwise the address itself, so that each alias of the mailbox, a persona of its own, keeps
 * its count and one visitor cannot lock them all. A digest of its own: a code stays tied to the
 * exact address (`emailKey`). Without a mailbox nothing is sent, and every address is its own.
 */
export const inboxKey = (config: Pick<AuthConfig, 'secret' | 'mailbox'>, email: string) =>
  digest(
    config.secret,
    'inbox',
    config.mailbox && !insideDemoMailbox(email, config.mailbox) && plainAddress(email)
      ? inboxOf(email)
      : email,
  )

/** The key a code is checked and consumed by: the exact address typed. */
const emailKey = (config: AuthConfig, email: string) => digest(config.secret, 'email', email)

/** Deliberately loose: the code proves the address, the format only stops typing mistakes. */
export const isEmail = (email: string) =>
  email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)

/** The product name of the device, for the e-mail's "from what device" (brand guide 6.1). */
export function deviceOf(userAgent: string | null | undefined): string {
  const ua = userAgent ?? ''
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua)) return 'iPad'
  if (/Android/.test(ua)) return 'Android'
  if (/Macintosh|Mac OS X/.test(ua)) return 'Mac'
  if (/Windows/.test(ua)) return 'Windows'
  if (/Linux|X11/.test(ua)) return 'Linux'
  return ''
}

/**
 * The persona label of the demo mailbox: the part after "+" (foundations 12). None for an
 * address outside the mailbox, whose `+tag` must not label the log or the mailbox (issue #160).
 */
export const personaOf = (
  address: string,
  mailbox: string | undefined = process.env.DEMO_MAILBOX,
) =>
  mailbox && !insideDemoMailbox(address, mailbox)
    ? null
    : (/^[^@+]+\+([^@]+)@/.exec(address)?.[1] ?? null)

export type CodeRequest = {
  audience: Audience
  email: string
  ip: string
  userAgent?: string | null
  /** An invitation's token (INV-03): the invited address gets its account and a code. */
  invitation?: string | null
  /**
   * The direct sign-up of the investor portal, the one open door (auth ADR), with the fields of
   * INV 9.1: first and last name, a mobile phone in international format, and the consent.
   */
  signUp?: SignUp | null
}

export type SignUp = { firstNames: string; lastName: string; phone: string; consent: true }

export type CodeRequestResult =
  | { status: 'sent' }
  | { status: 'limited' }
  /** A sign-up to an outside address while the day's outside e-mails are spent (D1 v182). */
  | { status: 'daily_cap' }

/**
 * Asks for a sign-in code (E1). The answer is `sent` whether the address is known or not; only a
 * known, active user of this audience, or a complete direct sign-up, gets an e-mail, written to
 * the outbox in the same transaction as the code. Limits count every request, successful
 * sign-ins included.
 *
 * An account is born in two cases only (auth ADR). The address an open invitation names, asked
 * with its token (the route reads the address from the token alone, INV-03): here, with no
 * grant, which comes when the invitation is taken. The direct sign-up of the investor portal:
 * only when its code or link is used (issue #160, point 9), so that a code never used leaves no
 * account and no person; until then the request is kept sealed on the code. It is born with its
 * holder, a signatory grant and a draft file (INV-05, `bornAtUse`). A sign-up to an outside
 * address at the day's cap is refused at once (`daily_cap`).
 */
export async function requestCode(
  db: Database,
  config: AuthConfig,
  request: CodeRequest,
): Promise<CodeRequestResult> {
  const now = nowOf(config)
  const email = normaliseEmail(request.email)
  const emailHash = emailKey(config, email)
  const inboxHash = inboxKey(config, email)
  const ipHash = digest(config.secret, 'ip', request.ip)
  const hourAgo = new Date(now.getTime() - minutes(60))

  return db.transaction(async (tx) => {
    // Serialise the requests of one address, then of one IP, so a burst cannot pass the count.
    // Always in this order: no two requests wait on each other's lock. The chain's lock comes
    // after the count, before any write: a burst refused here never holds every writer.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(1, hashtext(${inboxHash}))`)
    await tx.execute(sql`SELECT pg_advisory_xact_lock(2, hashtext(${ipHash}))`)
    const [byEmail] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signInCode)
      .where(and(eq(t.signInCode.inboxHash, inboxHash), gt(t.signInCode.createdAt, hourAgo)))
    const [byIp] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(t.signInCode)
      .where(and(eq(t.signInCode.ipHash, ipHash), gt(t.signInCode.createdAt, hourAgo)))
    const visitor = currentVisitor()?.visitor ?? null
    const [byVisitor] = visitor
      ? await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(t.signInCode)
          .where(and(eq(t.signInCode.visitorId, visitor), gt(t.signInCode.createdAt, hourAgo)))
      : [{ n: 0 }]
    const ipLimit = CODES_PER_IP_PER_HOUR * (visitor ? IP_FACTOR_WITH_VISITOR : 1)
    if (
      (byEmail?.n ?? 0) >= CODES_PER_EMAIL_PER_HOUR ||
      (byIp?.n ?? 0) >= ipLimit ||
      (byVisitor?.n ?? 0) >= CODES_PER_VISITOR_PER_HOUR
    ) {
      return { status: 'limited' } as const
    }
    // A sign-up's code to an outside address would wait for tomorrow: refused now, whether the
    // address has an account or not, so that the answer says nothing of it (D1 v182).
    if (
      request.audience === 'investor' &&
      request.signUp &&
      config.mailbox &&
      plainAddress(email) &&
      !insideDemoMailbox(email, config.mailbox) &&
      (await outsideCapReached(tx, config.mailbox, now))
    ) {
      return { status: 'daily_cap' } as const
    }
    await lockRegister(tx)
    // A sign-up is kept until its code is used or expires: an expired one is erased here.
    await tx
      .update(t.signInCode)
      .set({ signUp: null })
      .where(and(isNotNull(t.signInCode.signUp), lte(t.signInCode.expiresAt, now)))

    const known = async () =>
      (
        await tx
          .select({ id: t.appUser.id, email: t.appUser.email, locale: t.appUser.locale })
          .from(t.appUser)
          .where(
            and(
              sql`lower(${t.appUser.email}) = ${email}`,
              eq(t.appUser.audience, request.audience),
              isNull(t.appUser.disabledAt),
            ),
          )
          .limit(1)
      )[0]
    let user = await known()
    let signUp: string | null = null
    if (
      !user &&
      (request.audience === 'investor' || request.audience === 'partner') &&
      request.invitation
    ) {
      const account = await invitedAccount(
        tx,
        config,
        email,
        request.invitation,
        request.audience,
        now,
      )
      const created = account
        ? await insertInvestorAccount(tx, { email, ...account, audience: request.audience, now })
        : undefined
      user = await known()
      if (user && created) await recordAccountCreated(tx, user.id, now, 'invitation')
    } else if (!user && request.audience === 'investor') {
      signUp = await pendingSignUp(tx, config, email, emailHash, request.signUp, now)
    }

    const id = randomUUID()
    const code = newCode()
    const linkToken = newToken()
    await tx.insert(t.signInCode).values({
      id,
      audience: request.audience,
      emailHash,
      inboxHash,
      userId: user?.id ?? null,
      signUp,
      codeHash: digest(config.secret, 'code', `${id}:${code}`),
      linkTokenHash: digest(config.secret, 'link', linkToken),
      ipHash,
      expiresAt: new Date(now.getTime() + minutes(CODE_VALID_MINUTES)),
      createdAt: now,
    })
    if (!user && !signUp) return { status: 'sent' } as const

    const link = new URL(LINK_PATH, config.portalUrls[request.audience])
    link.searchParams.set('token', linkToken)
    const to = user?.email ?? email
    await tx.insert(t.outboxMessage).values({
      channel: 'email',
      recipientUserId: user?.id ?? null,
      recipientAddress: to,
      template: `sign-in.${request.audience}`,
      persona: personaOf(to, config.mailbox),
      sendingApp: request.audience,
      params: {
        locale: user?.locale ?? 'fr',
        requestedAt: now.toISOString(),
        device: deviceOf(request.userAgent),
        validMinutes: String(CODE_VALID_MINUTES),
        // The code and the link open a session: never in clear outside the sender.
        sealed: seal(config.secret, { code, link: link.toString() }),
        // The one mark that lets this code leave the demo mailbox (`outbox/outside.ts`).
        ...(user ? {} : { origin: SIGN_UP_ORIGIN }),
      },
      createdAt: now,
    })
    // A sign-up's request has no account yet to write on: its trace is the account's birth.
    if (!user) return { status: 'sent' } as const
    await tx.insert(t.timelineEvent).values({
      subjectType: 'user',
      subjectId: user.id,
      source: 'system',
      action: 'auth.code_requested',
      after: { audience: request.audience, device: deviceOf(request.userAgent) },
      visibleToClient: 'no',
      occurredAt: now,
    })
    return { status: 'sent' } as const
  })
}

/**
 * INV-03, « C'est bien moi, recevoir mon code »: the address an invitation was sent to, from its
 * token alone, so that the landing never shows it (owner's choice, 2026-11-30: the token is
 * enough). Null for a token no open invitation holds (taken, revoked, expired, replaced): the
 * routes then answer as for any address, and an old link sends nothing.
 */
export async function invitedAddress(
  db: Database,
  config: AuthConfig,
  audience: Audience,
  token: string,
): Promise<string | null> {
  // The landing's code is the investor portal's: an adviser's invitation (PAR-60) is taken from
  // the partner sign-in, with the address typed. A token is no door to another portal.
  if (audience !== 'investor') return null
  const [row] = await db
    .select()
    .from(t.invitation)
    .where(eq(t.invitation.tokenHash, digest(config.secret, 'invitation', token)))
  if (!row || row.kind === 'adviser_by_firm_head') return null
  if ((await invitationState(db, row, nowOf(config))) !== 'open') return null
  return normaliseEmail(row.email)
}

/**
 * The account an open invitation to this very address creates, or null: in the partner portal
 * for an adviser's invitation (PAR-60), in the investor portal for every other kind.
 */
async function invitedAccount(
  tx: Transaction,
  config: AuthConfig,
  email: string,
  token: string,
  audience: 'investor' | 'partner',
  now: Date,
): Promise<{ name: string; locale: 'fr' | 'en' } | null> {
  const [row] = await tx
    .select()
    .from(t.invitation)
    .where(eq(t.invitation.tokenHash, digest(config.secret, 'invitation', token)))
  if (!row || normaliseEmail(row.email) !== email) return null
  if ((row.kind === 'adviser_by_firm_head') !== (audience === 'partner')) return null
  if ((await invitationState(tx, row, now)) !== 'open') return null
  const name = typeof row.payload.name === 'string' ? row.payload.name.trim() : ''
  return { name: name || email, locale: row.payload.locale === 'en' ? 'en' : 'fr' }
}

/** What a direct sign-up keeps, sealed, until its code is used. */
type PendingSignUp = {
  email: string
  firstNames: string
  lastName: string
  phone: string
  consentAt: string
}

/**
 * The sealed sign-up a request keeps on its code, or null when it creates nothing: a complete
 * form (INV 9.1), for an address of the demo mailbox or a plain outside one, that no account of
 * the investor portal holds yet, even a disabled one. A request without the form carries the
 * live sign-up of this very address forward, so that a code asked again still creates it.
 */
async function pendingSignUp(
  tx: Transaction,
  config: AuthConfig,
  email: string,
  emailHash: string,
  s: SignUp | null | undefined,
  now: Date,
): Promise<string | null> {
  if (!config.mailbox) return null
  if (!insideDemoMailbox(email, config.mailbox) && !plainAddress(email)) return null
  const [taken] = await tx
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(and(sql`lower(${t.appUser.email}) = ${email}`, eq(t.appUser.audience, 'investor')))
  if (taken) return null
  if (!s) {
    const [live] = await tx
      .select({ signUp: t.signInCode.signUp })
      .from(t.signInCode)
      .where(
        and(
          eq(t.signInCode.emailHash, emailHash),
          eq(t.signInCode.audience, 'investor'),
          isNull(t.signInCode.consumedAt),
          gt(t.signInCode.expiresAt, now),
        ),
      )
      .orderBy(desc(t.signInCode.sequence))
      .limit(1)
    const sealed = live?.signUp
    return sealed && openSignUp(config, sealed).email === email ? sealed : null
  }
  if (s.consent !== true) return null
  const firstNames = s.firstNames?.trim().slice(0, 120)
  const lastName = s.lastName?.trim().slice(0, 120)
  if (!firstNames || !lastName || !/^\+\d{6,15}$/.test(s.phone ?? '')) return null
  const pending: PendingSignUp = {
    email,
    firstNames,
    lastName,
    phone: s.phone,
    consentAt: now.toISOString(),
  }
  return seal(config.secret, pending)
}

const openSignUp = (config: AuthConfig, sealed: string) =>
  unseal(config.secret, sealed) as PendingSignUp

/**
 * The account of a direct sign-up, born as its code or link is used, with its person and the
 * consent on the timeline, and with what it fills: its holder (the direct channel), a signatory
 * grant on it and a draft file (INV-05, which leads to INV-40; the owner, 2026-11-30). An account
 * the address got meanwhile is the one opened, if active.
 */
async function bornAtUse(
  tx: Transaction,
  config: AuthConfig,
  sealed: string,
  now: Date,
): Promise<string | null> {
  return bornDirect(tx, openSignUp(config, sealed), now)
}

/**
 * A direct sign-up's account (INV-05), as `bornAtUse` makes it from the sealed sign-up, and as a
 * guided journey's start makes its direct client (J4, `demo/prepare.ts`): the account, its
 * person, the consent on the timeline, its holder (the direct channel), a signatory grant on it
 * and a draft file. The account's id, or that of an active one the address already has (null if
 * none), with no holder of its own.
 */
export async function bornDirect(
  tx: Transaction,
  p: Pick<PendingSignUp, 'email' | 'firstNames' | 'lastName' | 'phone' | 'consentAt'>,
  now: Date,
): Promise<string | null> {
  const created = await insertInvestorAccount(tx, {
    email: p.email,
    name: `${p.firstNames} ${p.lastName}`.slice(0, 120),
    locale: 'fr',
    now,
  })
  if (!created) {
    const [active] = await tx
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(
        and(
          sql`lower(${t.appUser.email}) = ${p.email}`,
          eq(t.appUser.audience, 'investor'),
          isNull(t.appUser.disabledAt),
        ),
      )
    return active?.id ?? null
  }
  const personId = randomUUID()
  await tx.insert(t.person).values({
    id: personId,
    firstNames: p.firstNames,
    lastName: p.lastName,
    phone: p.phone,
    email: p.email,
    createdAt: now,
    updatedAt: now,
  })
  await tx.update(t.appUser).set({ personId }).where(eq(t.appUser.id, created.id))
  await recordAccountCreated(tx, created.id, now, 'sign_up', new Date(p.consentAt))
  // Principle 5: a person 1vest already knows at this address (an adviser's client, a
  // signatory) is never given a second holder; the account is born with no grant, as before.
  // Serialised with the creation of clients, which takes the same lock.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(3, 0)`)
  const [known] = await tx
    .select({ id: t.person.id })
    .from(t.person)
    .where(and(sql`lower(${t.person.email}) = ${p.email}`, ne(t.person.id, personId)))
    .limit(1)
  if (known) return created.id
  const holderId = randomUUID()
  await tx.insert(t.holder).values({
    id: holderId,
    type: 'person',
    personId,
    channelOfOrigin: 'direct',
    createdAt: now,
    updatedAt: now,
  })
  await tx.insert(t.holderParty).values({ holderId, personId, role: 'sole' })
  await tx.insert(t.accessGrant).values({
    userId: created.id,
    scope: 'holder',
    holderId,
    role: 'signatory',
    startsAt: now,
    createdAt: now,
  })
  const fileId = randomUUID()
  await tx.insert(t.investorFile).values({
    id: fileId,
    holderId,
    version: 1,
    isCurrent: 'yes',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  })
  await tx.insert(t.timelineEvent).values({
    subjectType: 'holder',
    subjectId: holderId,
    holderId,
    source: 'system',
    action: 'holder.created',
    after: { channel: 'direct', fileId },
    occurredAt: now,
  })
  return created.id
}

export type Opened = { status: 'opened'; token: string; userId: string; expiresAt: Date }
export type CodeCheckResult =
  | Opened
  | { status: 'invalid_code'; attemptsLeft: number }
  | { status: 'code_expired' }

/**
 * Checks a code against the latest one sent to this address for this audience: a new request
 * replaces the previous code. Three attempts, then a new code is needed. An unknown address has
 * a code too, never sent, and answers exactly as a wrong code does.
 */
export async function verifyCode(
  db: Database,
  config: AuthConfig,
  input: { audience: Audience; email: string; code: string; userAgent?: string | null },
): Promise<CodeCheckResult> {
  const now = nowOf(config)
  const emailHash = emailKey(config, normaliseEmail(input.email))
  const typed = input.code.replace(/\s/g, '')

  return db.transaction(async (tx) => {
    await lockRegister(tx)
    const [latest] = await tx
      .select()
      .from(t.signInCode)
      .where(and(eq(t.signInCode.emailHash, emailHash), eq(t.signInCode.audience, input.audience)))
      .orderBy(desc(t.signInCode.sequence))
      .limit(1)
      .for('update')
    if (
      !latest ||
      latest.consumedAt ||
      latest.expiresAt <= now ||
      latest.attempts >= CODE_ATTEMPTS
    ) {
      return { status: 'code_expired' } as const
    }
    const matches =
      /^\d{6}$/.test(typed) &&
      sameDigest(digest(config.secret, 'code', `${latest.id}:${typed}`), latest.codeHash)
    if (!matches || !(latest.userId || latest.signUp)) {
      const attempts = latest.attempts + 1
      await tx.update(t.signInCode).set({ attempts }).where(eq(t.signInCode.id, latest.id))
      return { status: 'invalid_code', attemptsLeft: CODE_ATTEMPTS - attempts } as const
    }
    const userId = latest.userId ?? (await bornAtUse(tx, config, latest.signUp as string, now))
    // A user disabled since the request gets no session, and no trace of one.
    if (!userId || !(await isActive(tx, userId))) return { status: 'code_expired' } as const
    return consume(tx, config, { ...latest, userId }, now, 'code', input.userAgent)
  })
}

async function isActive(tx: Transaction, userId: string): Promise<boolean> {
  const [user] = await tx
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(and(eq(t.appUser.id, userId), isNull(t.appUser.disabledAt)))
  return Boolean(user)
}

/** Opens a session from the e-mail's link: once, within the code's ten minutes. */
export async function verifyLink(
  db: Database,
  config: AuthConfig,
  input: { audience: Audience; token: string; userAgent?: string | null },
): Promise<Opened | { status: 'link_invalid' }> {
  const now = nowOf(config)
  const linkTokenHash = digest(config.secret, 'link', input.token)
  return db.transaction(async (tx) => {
    await lockRegister(tx)
    const [row] = await tx
      .select()
      .from(t.signInCode)
      .where(eq(t.signInCode.linkTokenHash, linkTokenHash))
      .for('update')
    if (
      !(row?.userId || row?.signUp) ||
      row.audience !== input.audience ||
      row.consumedAt ||
      row.expiresAt <= now ||
      row.attempts >= CODE_ATTEMPTS
    ) {
      return { status: 'link_invalid' } as const
    }
    // Only the latest request holds a live code and link: a newer one ends this link.
    const [latest] = await tx
      .select({ id: t.signInCode.id })
      .from(t.signInCode)
      .where(
        and(eq(t.signInCode.emailHash, row.emailHash), eq(t.signInCode.audience, row.audience)),
      )
      .orderBy(desc(t.signInCode.sequence))
      .limit(1)
    if (latest?.id !== row.id) return { status: 'link_invalid' } as const
    const userId = row.userId ?? (await bornAtUse(tx, config, row.signUp as string, now))
    if (!userId || !(await isActive(tx, userId))) return { status: 'link_invalid' } as const
    return consume(tx, config, { ...row, userId }, now, 'link', input.userAgent)
  })
}

async function consume(
  tx: Transaction,
  config: AuthConfig,
  row: typeof t.signInCode.$inferSelect,
  now: Date,
  method: 'code' | 'link',
  userAgent: string | null | undefined,
): Promise<Opened> {
  // Every pending code of this address and audience dies with the one used, and with it the
  // sealed sign-up it kept (issue #160: kept until its use only).
  await tx
    .update(t.signInCode)
    .set({ consumedAt: now, signUp: null })
    .where(
      and(
        eq(t.signInCode.emailHash, row.emailHash),
        eq(t.signInCode.audience, row.audience),
        isNull(t.signInCode.consumedAt),
      ),
    )
  return openSession(tx, config, {
    userId: row.userId as string,
    audience: row.audience,
    now,
    method,
    userAgent,
  })
}

/** How a session was opened, as its timeline row says. */
export type SignInMethod = 'code' | 'link' | 'demo_profile'

/**
 * Opens a session of one audience for a user, and writes it on the timeline: the one place a
 * session is born, whether from a code, a link or a demo profile.
 */
export async function openSession(
  tx: Transaction,
  config: AuthConfig,
  input: {
    userId: string
    audience: Audience
    now: Date
    method: SignInMethod
    userAgent: string | null | undefined
    /** A demo profile's: the keyed digest of the visitor's IP, which its limit counts. */
    ipHash?: string
  },
): Promise<Opened> {
  const { userId, audience, now, method } = input
  const token = newToken()
  const expiresAt = new Date(now.getTime() + minutes(SESSION_MAX_HOURS * 60))
  const [opened] = await tx
    .insert(t.session)
    .values({
      userId,
      audience,
      tokenHash: digest(config.secret, 'session', token),
      userAgent: input.userAgent ?? null,
      lastSeenAt: now,
      expiresAt,
      createdAt: now,
    })
    .returning({ id: t.session.id })
  await tx
    .update(t.appUser)
    .set({ lastSignInAt: now, updatedAt: now })
    .where(eq(t.appUser.id, userId))
  await tx.insert(t.timelineEvent).values({
    subjectType: 'user',
    subjectId: userId,
    actorUserId: userId,
    source: 'in_app',
    action: 'auth.session_opened',
    after: {
      audience,
      method,
      sessionId: opened?.id ?? null,
      ...(input.ipHash ? { ipHash: input.ipHash } : {}),
    },
    visibleToClient: 'no',
    occurredAt: now,
  })
  return { status: 'opened', token, userId, expiresAt }
}

export type Session = { sessionId: string; userId: string; audience: Audience }

/**
 * Whether a session is still open at `now`, revocation and the user aside: a web session within
 * its absolute end and the idle minutes; a session the app registered its device on within the
 * app's days from its opening (which bounds its idleness too), and only while its device is not
 * revoked: revoking it (INV-103 « Retirer cet appareil », the shell's sign-out) ends it at once
 * (#441).
 */
export function sessionLive(now: Date) {
  const idle = sql<number>`coalesce((SELECT (value #>> '{}')::int FROM app.parameter WHERE key = ${SESSION_IDLE_PARAMETER}), ${SESSION_IDLE_DEFAULT_MINUTES})`
  const appDays = sql<number>`coalesce((SELECT (value #>> '{}')::int FROM app.parameter WHERE key = ${APP_SESSION_IDLE_PARAMETER}), ${APP_SESSION_IDLE_DEFAULT_DAYS})`
  const at = sql`${now.toISOString()}::timestamptz`
  const deviceLive = sql`EXISTS (SELECT 1 FROM app.device d WHERE d.id = ${t.session.deviceId}
    AND d.revoked_at IS NULL)`
  return sql`CASE WHEN ${t.session.deviceId} IS NULL
    THEN ${t.session.expiresAt} > ${at}
      AND ${t.session.lastSeenAt} > ${at} - make_interval(mins => ${idle})
    ELSE ${deviceLive}
      AND ${t.session.createdAt} > ${at} - make_interval(days => ${appDays}) END`
}

/**
 * When a session the app registered its device on ends at the latest: its opening and the app's
 * days (#441). The investor portal keeps its cookie until then, once the device is registered.
 */
export async function appSessionEnd(db: Database | Tx, sessionId: string): Promise<Date | null> {
  const appDays = sql<number>`coalesce((SELECT (value #>> '{}')::int FROM app.parameter WHERE key = ${APP_SESSION_IDLE_PARAMETER}), ${APP_SESSION_IDLE_DEFAULT_DAYS})`
  const [row] = await db
    .select({ end: sql<string>`${t.session.createdAt} + make_interval(days => ${appDays})` })
    .from(t.session)
    .where(eq(t.session.id, sessionId))
  return row ? new Date(row.end) : null
}

/**
 * The identity behind a bearer token, for one audience. Null for a missing, unknown, revoked,
 * expired or idle session, a disabled user, or a session of another audience: the caller answers
 * all of them the same way.
 */
export async function authenticate(
  db: Executor,
  config: AuthConfig,
  input: { token: string | null | undefined; audience: Audience },
): Promise<Session | null> {
  if (!input.token) return null
  const now = nowOf(config)
  const tokenHash = digest(config.secret, 'session', input.token)
  const [row] = await db
    .select({
      sessionId: t.session.id,
      userId: t.session.userId,
      audience: t.session.audience,
      lastSeenAt: t.session.lastSeenAt,
      deviceId: t.session.deviceId,
    })
    .from(t.session)
    .innerJoin(t.appUser, eq(t.appUser.id, t.session.userId))
    .where(
      and(
        eq(t.session.tokenHash, tokenHash),
        eq(t.session.audience, input.audience),
        isNull(t.session.revokedAt),
        isNull(t.appUser.disabledAt),
        sessionLive(now),
      ),
    )
  if (!row) return null
  if (now.getTime() - row.lastSeenAt.getTime() > TOUCH_AFTER_MS) {
    await db.update(t.session).set({ lastSeenAt: now }).where(eq(t.session.id, row.sessionId))
    // The app's device is seen when its session is (MOB-02, INV-103).
    if (row.deviceId) {
      await db
        .update(t.device)
        .set({ lastSeenAt: now })
        .where(and(eq(t.device.id, row.deviceId), eq(t.device.userId, row.userId)))
    }
  }
  return { sessionId: row.sessionId, userId: row.userId, audience: row.audience }
}

/** Signs out: the session ends now, whatever its audience. */
export async function revokeSession(
  db: Database,
  config: AuthConfig,
  session: Session,
): Promise<void> {
  const now = nowOf(config)
  await db.transaction(async (tx) => {
    await lockRegister(tx)
    const [ended] = await tx
      .update(t.session)
      .set({ revokedAt: now })
      .where(and(eq(t.session.id, session.sessionId), isNull(t.session.revokedAt)))
      .returning({ deviceId: t.session.deviceId })
    await tx.insert(t.timelineEvent).values({
      subjectType: 'user',
      subjectId: session.userId,
      actorUserId: session.userId,
      source: 'in_app',
      action: 'auth.session_closed',
      after: { audience: session.audience, sessionId: session.sessionId },
      visibleToClient: 'no',
      occurredAt: now,
    })
    // The app's device goes with its session (`account/sessions.ts`, `endDevicesOf`).
    if (ended?.deviceId) {
      const [device] = await tx
        .update(t.device)
        .set({ revokedAt: now, pushToken: null, biometricsEnabled: false, signingKey: null })
        .where(
          and(
            eq(t.device.id, ended.deviceId),
            eq(t.device.userId, session.userId),
            isNull(t.device.revokedAt),
          ),
        )
        .returning({ id: t.device.id })
      if (device) {
        await tx.insert(t.timelineEvent).values({
          subjectType: 'user',
          subjectId: session.userId,
          actorUserId: session.userId,
          source: 'in_app',
          action: 'device.revoked',
          after: { deviceId: device.id, by: 'session_closed' },
          visibleToClient: 'no',
          occurredAt: now,
        })
      }
    }
  })
}

/**
 * An account born at its first code request (auth ADR, invitations ADR): an investor's by an
 * invitation or by the direct sign-up, an adviser's by a firm head's invitation (PAR-60). None
 * when the address already has one in that portal.
 */
export async function insertInvestorAccount(
  tx: Transaction,
  input: {
    id?: string
    email: string
    name: string
    locale: 'fr' | 'en'
    audience?: 'investor' | 'partner'
    now: Date
  },
): Promise<{ id: string } | undefined> {
  const [created] = await tx
    .insert(t.appUser)
    .values({
      ...(input.id ? { id: input.id } : {}),
      email: input.email,
      audience: input.audience ?? 'investor',
      displayName: input.name,
      // An invitation's account speaks the invitation's language from its first code.
      locale: input.locale,
      createdAt: input.now,
      updatedAt: input.now,
    })
    .onConflictDoNothing()
    .returning({ id: t.appUser.id })
  return created
}

/** The account's birth on the timeline; the direct sign-up's carries its consent (INV 9.1). */
export async function recordAccountCreated(
  tx: Transaction,
  userId: string,
  now: Date,
  by: 'invitation' | 'sign_up',
  consentAt: Date = now,
): Promise<void> {
  await tx.insert(t.timelineEvent).values({
    subjectType: 'user',
    subjectId: userId,
    source: 'system',
    action: 'auth.account_created',
    // INV 9.1: the consent to the terms and the data policy, with its time.
    after: by === 'invitation' ? { by } : { by, consentAt: consentAt.toISOString() },
    visibleToClient: 'no',
    occurredAt: now,
  })
}

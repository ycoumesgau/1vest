import { randomUUID } from 'node:crypto'
import { and, asc, eq, gt, isNull, lte, ne, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import { digest, newToken, seal } from '../auth/secrets'
import { normaliseEmail, personaOf } from '../auth/signIn'
import { prefillReadBy } from '../clients/prefill-read'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { signatoryOf } from '../files/signatory'
import { householdOfOne, joinHousehold, memberReplaced } from '../households/one'
import { manageIntroductionInvitation } from '../introductions/service'
import { insideDemoMailbox } from '../outbox/mailbox'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { notify, record, type Tx, type Writer } from '../write'
import { type InvitationState, invitationState, placeOf, signatoryRefusal } from './state'

export type { InvitationState }

export type Invitation = typeof t.invitation.$inferSelect
export type InvitationKind = Invitation['kind']

/** An invitation's link works this many days, then a new one is sent (BO-23: sent again). */
export const INVITATION_VALID_DAYS = 14
/** The page of the investor portal that opens an invitation (INV-03). */
export const INVITATION_PATH = '/invitation'
/**
 * The page of the partner portal an adviser's invitation opens (PAR-60): it keeps the token and
 * leads to the sign-in PAR-01, where the invited adviser asks for a code to their address.
 */
export const PARTNER_INVITATION_PATH = '/auth/invitation'

/**
 * The e-mail of each kind (foundations 12): the client, the LP contact, a colleague. A firm head
 * inviting an adviser is a team's administrator inviting a colleague: E4, sent by the partner
 * portal.
 */
export const INVITATION_EMAIL: Record<
  Exclude<InvitationKind, 'client_by_introduction'>,
  'E2' | 'E3' | 'E4'
> = {
  client_by_adviser: 'E2',
  lp_by_sales: 'E3',
  colleague_by_team_admin: 'E4',
  adviser_by_firm_head: 'E4',
}

/** What an invitation needs from its environment: the key of its token, the portal, the mailbox. */
export type InvitationConfig = {
  secret: string
  investorUrl: string
  /** `PARTNER_URL`: an adviser's invitation opens the partner portal, and no other (PAR-60). */
  partnerUrl?: string
  /** `DEMO_MAILBOX`: an invitation goes to it or one of its aliases only (rule 9). */
  mailbox: string
}

const days = (n: number) => n * 86_400_000
const tokenHash = (config: InvitationConfig, token: string) =>
  digest(config.secret, 'invitation', token)

const isEmail = (email: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)

/** Refuses an address no invitation may go to: malformed, or outside the demo mailbox. */
export function addressRefusal(config: InvitationConfig, email: string): Outcome<never> | null {
  if (!isEmail(email)) return invalid({ email: 'invalid' })
  if (!config.mailbox || !insideDemoMailbox(email, config.mailbox)) {
    return invalid({ email: 'outside_demo_mailbox' })
  }
  return null
}

/**
 * Writes an invitation and its e-mail in one transaction. The link's token is random, kept as a
 * keyed digest, and travels sealed in the outbox: it lets its holder ask for a code to the
 * invited address, nothing more (auth ADR).
 */
async function issue(
  tx: Tx,
  w: Writer,
  config: InvitationConfig,
  spec: {
    /** An invitation of a request « Être mis en relation » is the request's (`introductions`). */
    kind: Exclude<InvitationKind, 'client_by_introduction'>
    email: string
    locale?: 'fr' | 'en'
    holderId?: string | null
    clientGroupId?: string | null
    subscriptionId?: string | null
    grantRole?: Invitation['grantRole']
    /** PAR-60: the firm and the role an adviser's invitation gives. */
    adviserFirmId?: string | null
    firmRole?: Invitation['firmRole']
    payload?: Record<string, unknown>
    institutional?: boolean
    /** A resend keeps the inviter: an E4 still rests on whoever manages the team. */
    invitedBy?: string
    /** Words the e-mail names (PAR-60: the invited adviser, the firm head, the firm). */
    params?: Record<string, string>
    /** A variant of the kind's e-mail (`invitation.E4.signatory`, #1152). */
    template?: string
  },
): Promise<Invitation> {
  const token = newToken()
  const [row] = await tx
    .insert(t.invitation)
    .values({
      kind: spec.kind,
      email: spec.email,
      tokenHash: tokenHash(config, token),
      invitedBy: spec.invitedBy ?? w.rights.userId,
      holderId: spec.holderId ?? null,
      clientGroupId: spec.clientGroupId ?? null,
      subscriptionId: spec.subscriptionId ?? null,
      grantRole: spec.grantRole ?? null,
      adviserFirmId: spec.adviserFirmId ?? null,
      firmRole: spec.firmRole ?? null,
      // The language travels with the invitation: a resend or a hand-over keeps it.
      payload: { ...(spec.payload ?? {}), locale: spec.locale ?? 'fr' },
      expiresAt: new Date(w.now.getTime() + days(INVITATION_VALID_DAYS)),
      createdAt: w.now,
    })
    .returning()
  const invitation = row as Invitation
  // An adviser joins the partner portal; every other invitation opens the investor portal.
  const partner = spec.kind === 'adviser_by_firm_head'
  const link = partner
    ? new URL(PARTNER_INVITATION_PATH, config.partnerUrl ?? '')
    : new URL(INVITATION_PATH, config.investorUrl)
  link.searchParams.set('token', token)
  const params: Record<string, string> = {
    locale: spec.locale ?? 'fr',
    validDays: String(INVITATION_VALID_DAYS),
    // Brand guide 6.1 rule 2: when it was sent.
    sentAt: w.now.toISOString(),
    // The link lets its holder ask for a code: never in clear outside the sender.
    sealed: seal(config.secret, { link: link.toString() }),
  }
  if (spec.institutional) params.mode = 'institutional'
  if (spec.kind === 'client_by_adviser' && spec.holderId) {
    Object.assign(params, await clientMailParams(tx, spec.holderId))
  }
  Object.assign(params, spec.params ?? {})
  await tx.insert(t.outboxMessage).values({
    channel: 'email',
    recipientAddress: spec.email,
    template: spec.template ?? `invitation.${INVITATION_EMAIL[spec.kind]}`,
    persona: personaOf(spec.email),
    // The invitee reads it as a message of the space it opens, whoever sent it.
    sendingApp: partner ? 'partner' : 'investor',
    params,
    createdAt: w.now,
  })
  await record(tx, w, {
    subjectType: 'invitation',
    subjectId: invitation.id,
    holderId: spec.holderId ?? null,
    action: 'invitation.sent',
    after: {
      kind: spec.kind,
      holderId: spec.holderId ?? null,
      subscriptionId: spec.subscriptionId ?? null,
    },
  })
  return invitation
}

export type NewClient = {
  /** PAR-22 `client.entry_mode`: upload a document, type, or invite the client to fill. */
  entryMode: 'upload' | 'type' | 'invite'
  civility: string
  firstNames: string
  lastName: string
  /** Optional here; with it, the same name and date of birth in the firm is a duplicate. */
  birthDate?: string | null
  email: string
  mobilePhone: string
  referentAdviserId?: string | null
  /** The firm, when the adviser belongs to more than one. */
  adviserFirmId?: string | null
  locale?: 'fr' | 'en'
  /** PAR-22 `client.invitation_message`, with the invitation. */
  message?: string | null
  /**
   * « Ajouter une personne au foyer » (D2 v148 PAR-21-foyer): the firm's household the client
   * joins, in place of a household of their own.
   */
  householdId?: string | null
  /**
   * PAR-23: with « Déposer un document existant », the prefill reading the adviser checked
   * (`clients/prefill.ts`): the creation's line is then the reading's proposal accepted
   * (foundations 11.1, rule 3).
   */
  readingOf?: string | null
}

const ENTRY_MODES: readonly NewClient['entryMode'][] = ['upload', 'type', 'invite']
/** A day as `YYYY-MM-DD` that exists in the calendar. */
export const isDay = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v)
}
/** International format: a plus sign, then 6 to 15 digits (PAR-22, INV 9.1). */
export const INTERNATIONAL_PHONE = /^\+\d{6,15}$/

/**
 * PAR-22: an adviser creates a client of their firm, a person holder with its referent adviser;
 * « inviter le client à remplir » sends E2. A client of the firm with the same e-mail, or the
 * same name and date of birth, is answered instead of a second one (rule 3).
 */
export async function createClient(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  input: NewClient,
): Promise<Outcome<{ holderId: string; fileId: string; invitationId: string | null }>> {
  if (w.rights.audience !== 'partner' || w.rights.firms.length === 0) return forbidden()
  // An adviser of two firms names the one; never an arbitrary first row.
  const firm = input.adviserFirmId
    ? w.rights.firms.find((f) => f.adviserFirmId === input.adviserFirmId)
    : w.rights.firms.length === 1
      ? w.rights.firms[0]
      : undefined
  if (!firm) {
    return input.adviserFirmId ? notFound() : invalid({ adviserFirmId: 'required' })
  }
  const decision = await authorize(db, w.rights, 'client.create', {
    kind: 'adviser_firm',
    id: firm.adviserFirmId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const email = normaliseEmail(input.email ?? '')
  const fields: Record<string, string> = {}
  if (!ENTRY_MODES.includes(input.entryMode)) fields.entryMode = 'required'
  if (!input.civility?.trim()) fields.civility = 'required'
  if (!input.firstNames?.trim()) fields.firstNames = 'required'
  if (!input.lastName?.trim()) fields.lastName = 'required'
  if (input.birthDate && !isDay(input.birthDate)) fields.birthDate = 'invalid'
  // PAR-22 `client.invitation_message`, required with the invitation (the screen proposes one).
  if (input.entryMode === 'invite' && !input.message?.trim()) fields.message = 'required'
  // PAR-23 · États, state 3 (D2 v153): a mobile the document did not give may be left empty,
  // and stays « À compléter » in the file (PAR-24); typed or invited, it is required (PAR-22).
  const noMobile = input.entryMode === 'upload' && !input.mobilePhone?.trim()
  if (!noMobile && !INTERNATIONAL_PHONE.test(input.mobilePhone ?? ''))
    fields.mobilePhone = 'international_format'
  if (input.readingOf && input.entryMode !== 'upload') fields.readingOf = 'not_this_mode'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const accepted = input.readingOf
    ? await prefillReadBy(db, w.rights.userId, input.readingOf.toLowerCase(), firm.adviserFirmId)
    : false
  if (input.readingOf && !accepted) return invalid({ readingOf: 'unknown' })
  const refused = addressRefusal(config, email)
  if (refused) return refused
  const firstNames = input.firstNames.trim()
  const lastName = input.lastName.trim()
  const invite = input.entryMode === 'invite'
  type Created = { holderId: string; fileId: string; invitationId: string | null }
  return atomically(db, async (tx): Promise<Outcome<Created>> => {
    // Every creation of a client waits on the one before, so rule 3 and principle 5 hold under
    // a race, by e-mail and by name alike (a demo creates few clients).
    await tx.execute(sql`SELECT pg_advisory_xact_lock(3, 0)`)
    const referent = input.referentAdviserId ?? w.rights.userId
    const [member] = await tx
      .select({ id: t.firmMembership.id })
      .from(t.firmMembership)
      .where(
        and(
          eq(t.firmMembership.userId, referent),
          eq(t.firmMembership.adviserFirmId, firm.adviserFirmId),
          isNull(t.firmMembership.revokedAt),
        ),
      )
    if (!member) return invalid({ referentAdviserId: 'not_of_firm' })
    const sameName = input.birthDate
      ? and(
          sql`lower(${t.person.lastName}) = lower(${lastName})`,
          sql`lower(${t.person.firstNames}) = lower(${firstNames})`,
          eq(t.person.birthDate, input.birthDate),
        )
      : undefined
    // A person with no holder is known too: the direct sign-up's, a contact, a signatory.
    const found = await tx
      .select({ holderId: t.holder.id, firmId: t.holder.adviserFirmId })
      .from(t.person)
      .leftJoin(t.holder, eq(t.holder.personId, t.person.id))
      .where(
        sameName
          ? or(sql`lower(${t.person.email}) = ${email}`, sameName)
          : sql`lower(${t.person.email}) = ${email}`,
      )
    const mine = found.find((h) => h.firmId === firm.adviserFirmId)
    if (mine?.holderId) return invalid({ email: 'client_exists', holderId: mine.holderId })
    // Principle 5 [D]: a person 1vest already knows through another firm, or directly, is
    // never named; the screen says the client cannot be created here and gives a contact.
    if (found.length > 0) return invalid({ client: 'cannot_create_here' })
    const personId = randomUUID()
    await tx.insert(t.person).values({
      id: personId,
      civility: input.civility.trim(),
      firstNames,
      lastName,
      birthDate: input.birthDate ?? null,
      email,
      phone: noMobile ? null : input.mobilePhone,
      createdAt: w.now,
      updatedAt: w.now,
    })
    const holderId = randomUUID()
    await tx.insert(t.holder).values({
      id: holderId,
      type: 'person',
      personId,
      channelOfOrigin: 'advised',
      adviserFirmId: firm.adviserFirmId,
      referentAdviserId: referent,
      createdAt: w.now,
      updatedAt: w.now,
    })
    await tx.insert(t.holderParty).values({ holderId, personId, role: 'sole' })
    // A client of the firm is in a household, of one by default (foundations 4.5), or the one
    // of the firm the adviser adds them to.
    // Joining one, the holder takes the household's referent (D2 v150): the line says it.
    let referentNow = referent
    if (input.householdId) {
      const joined = await joinHousehold(tx, w, firm.adviserFirmId, input.householdId, {
        holderId,
        personId,
      })
      if (!joined) return invalid({ householdId: 'not_of_firm' })
      referentNow = joined.referent ?? referent
    } else await householdOfOne(tx, w, firm.adviserFirmId, holderId)
    // The file is born with the client, as a draft (S-B): the adviser fills it at once
    // (PAR-24), or the client from the invitation.
    const fileId = randomUUID()
    await tx.insert(t.investorFile).values({
      id: fileId,
      holderId,
      version: 1,
      isCurrent: 'yes',
      status: 'draft',
      createdAt: w.now,
      updatedAt: w.now,
    })
    await record(tx, accepted ? { ...w, source: 'ai_proposal_accepted' } : w, {
      subjectType: 'holder',
      subjectId: holderId,
      action: 'holder.created',
      after: { referentAdviserId: referentNow, entryMode: input.entryMode, fileId },
    })
    if (!invite) return ok({ holderId, fileId, invitationId: null })
    const invitation = await issue(tx, w, config, {
      kind: 'client_by_adviser',
      email,
      locale: input.locale,
      holderId,
      grantRole: 'signatory',
      payload: { name: `${firstNames} ${lastName}`, message: input.message ?? null },
    })
    return ok({ holderId, fileId, invitationId: invitation.id })
  })
}

/**
 * Whether a holder has a signatory, whatever their account's state: a grant not revoked, even
 * one not started, ended or of a disabled account. The adviser's first invitation (E2) goes only
 * to a holder with none (`inviteHolderIfNone`), and PAR-26 offers « Inviter … » by this rule.
 */
export async function signatoryGranted(db: Pick<Tx, 'select'>, holderId: string) {
  const [signatory] = await db
    .select({ id: t.accessGrant.id })
    .from(t.accessGrant)
    .where(
      and(
        eq(t.accessGrant.holderId, holderId),
        eq(t.accessGrant.role, 'signatory'),
        isNull(t.accessGrant.revokedAt),
      ),
    )
    .limit(1)
  return !!signatory
}

/**
 * « Envoyer au client » to a client with no account yet (PAR-22's « Saisir » or « Déposer »,
 * PAR-24 rule 4): the invitation of E2 goes with it, to the address the adviser typed, so that
 * the client reaches INV-48; foundations 12.1 gives N1 the e-mails E2 and E5. None while the
 * holder has a signatory or an open invitation. Called in the sending's transaction.
 *
 * A company is invited through the person who signs for it, its legal representative first
 * (D2 v177 `PAR-26-suite` state 14): the same E2, to their address, naming the company and their
 * role; taking it, their account signs for the company, and is theirs (`accept`).
 */
export async function inviteHolderIfNone(
  tx: Tx,
  w: Writer,
  config: InvitationConfig,
  holderId: string,
  input: { message: string | null; locale: 'fr' | 'en' },
): Promise<string | null> {
  if (await signatoryGranted(tx, holderId)) return null
  const pending = await tx
    .select()
    .from(t.invitation)
    .where(
      and(
        eq(t.invitation.holderId, holderId),
        eq(t.invitation.kind, 'client_by_adviser'),
        isNull(t.invitation.acceptedAt),
        isNull(t.invitation.revokedAt),
        gt(t.invitation.expiresAt, w.now),
      ),
    )
  // One that still stands is never doubled; a closed one (a company's whose signatory's powers no
  // longer stand) is none.
  for (const row of pending) {
    if ((await invitationState(tx, row, w.now)) === 'open') return null
  }
  const signer = await signatoryOf(tx, holderId, w.now)
  const [person] = signer
    ? await tx
        .select({
          email: t.person.email,
          firstNames: t.person.firstNames,
          lastName: t.person.lastName,
        })
        .from(t.person)
        .where(eq(t.person.id, signer.personId))
    : []
  if (!signer || !person?.email) return null
  const [company] =
    signer.role === 'self'
      ? []
      : await tx
          .select({ name: t.organisation.legalName, firm: t.holder.adviserFirmId })
          .from(t.holder)
          .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
          .where(eq(t.holder.id, holderId))
  // A company's: an adviser's client only (an institutional entity's team is BO-34's), and a
  // person whose powers still stand, at their own address and of no other account (BO-34 rule 2).
  if (
    signer.role !== 'self' &&
    (!company?.firm ||
      (await signatoryRefusal(tx, signer.personId, holderId, person.email, w.now)) !== null)
  ) {
    return null
  }
  const invitation = await issue(tx, w, config, {
    kind: 'client_by_adviser',
    email: person.email,
    locale: input.locale,
    holderId,
    grantRole: 'signatory',
    payload: {
      name: `${person.firstNames} ${person.lastName}`,
      message: input.message,
      // Who signs for a company: whose account taking the link becomes, and in which right.
      ...(signer.role === 'self'
        ? {}
        : { personId: signer.personId, role: signer.role, company: company?.name ?? null }),
    },
  })
  return invitation.id
}

/**
 * E3 (BO-23, « Envoyer l'invitation »): the start link of an institutional subscription, to the
 * LP contact (`inst.contact`: name, e-mail, position). Called by the subscription's `invite`
 * action, in its transaction.
 */
export async function sendStartLink(
  tx: Tx,
  w: Writer,
  config: InvitationConfig,
  sub: { id: string; clientGroupId: string | null },
  input: {
    email?: string
    name?: string
    position?: string
    message?: string | null
    locale?: 'fr' | 'en'
  },
): Promise<Outcome<Invitation>> {
  const email = normaliseEmail(input.email ?? '')
  const fields: Record<string, string> = {}
  if (!input.name?.trim()) fields.name = 'required'
  if (!input.position?.trim()) fields.position = 'required'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const refused = addressRefusal(config, email)
  if (refused) return refused
  if (!sub.clientGroupId) return invalid({ clientGroupId: 'required' })
  return ok(
    await issue(tx, w, config, {
      kind: 'lp_by_sales',
      email,
      locale: input.locale,
      clientGroupId: sub.clientGroupId,
      subscriptionId: sub.id,
      grantRole: 'preparer',
      payload: {
        name: input.name?.trim(),
        position: input.position?.trim(),
        message: input.message ?? null,
      },
      institutional: true,
    }),
  )
}

export type NewMember = {
  email: string
  name: string
  role: NonNullable<Invitation['grantRole']>
  clientGroupId?: string | null
  holderId?: string | null
  subscriptionId?: string | null
  /** INV-72 `grant.external`: an outside adviser, on one subscription, until `endsOn`. */
  outside?: boolean
  /** The last day of an outside adviser's right (INV-72, BO-34 rule 4). */
  endsOn?: string | null
  /** A signatory: the person whose powers compliance accepted on the entity (BO-34 rule 2). */
  personId?: string | null
  /** BO-34 rule 3, a change by 1vest: why, and the LP's written request. */
  reason?: string | null
  evidenceDocumentId?: string | null
  message?: string | null
  /** What the person does (BO-34 « Fonction »), shown beside their name once they join. */
  position?: string | null
  locale?: 'fr' | 'en'
}

/** The roles each scope takes (BO-34 rules 1 and 2): one subscription is read or prepared only. */
export const ROLES_ON: Record<'client_group' | 'holder' | 'subscription', readonly string[]> = {
  client_group: ['viewer', 'preparer', 'team_admin'],
  holder: ['viewer', 'preparer', 'signatory', 'team_admin'],
  subscription: ['viewer', 'preparer'],
}

/** The day after `endsOn`, at midnight UTC: the right holds through its last day. */
export const endOfDay = (endsOn: string) =>
  new Date(new Date(`${endsOn}T00:00:00Z`).getTime() + days(1))

/**
 * E4 (INV-72, BO-34): a team administrator, or the middle office and the administrators,
 * invite a colleague on the group or one entity, or an outside adviser on one subscription.
 */
export async function inviteMember(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  input: NewMember,
): Promise<Outcome<InvitationView>> {
  const scopes = [input.clientGroupId, input.holderId, input.subscriptionId].filter(Boolean)
  if (scopes.length !== 1) return invalid({ scope: 'one_of_group_entity_subscription' })
  const scope = input.subscriptionId ? 'subscription' : input.holderId ? 'holder' : 'client_group'
  if (!(t.grantRole.enumValues as readonly string[]).includes(input.role)) {
    return invalid({ role: 'unknown' })
  }
  if (!ROLES_ON[scope].includes(input.role)) return invalid({ role: `not_on_${scope}` })
  if (!input.name?.trim()) return invalid({ name: 'required' })
  // Rule 1 [D]: one subscription is the scope of an outside adviser, and theirs only, until a
  // date (INV-72).
  if (input.outside && scope !== 'subscription') {
    return invalid({ scope: 'outside_on_one_subscription' })
  }
  if (!input.outside && scope === 'subscription') {
    return invalid({ scope: 'one_subscription_for_outside' })
  }
  if (input.outside) {
    if (!input.endsOn || !isDay(input.endsOn)) return invalid({ endsOn: 'required' })
    if (endOfDay(input.endsOn) <= w.now) return invalid({ endsOn: 'in_the_past' })
  }
  if (input.role === 'signatory' && !input.personId) return invalid({ personId: 'required' })
  const byHouse = w.rights.audience === 'backoffice'
  if (byHouse) {
    if (!input.reason?.trim()) return invalid({ reason: 'required' })
    if (!input.evidenceDocumentId) return invalid({ evidenceDocumentId: 'required' })
  }
  const email = normaliseEmail(input.email ?? '')
  const refused = addressRefusal(config, email)
  if (refused) return refused
  const [me] = await db
    .select({ email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  if (me && normaliseEmail(me.email) === email) return invalid({ email: 'yourself' })
  const place = await placeOf(db, input)
  if (!place) return notFound()
  const decision = await authorize(
    db,
    w.rights,
    'team.manage',
    place.holderId
      ? { kind: 'holder', id: place.holderId }
      : { kind: 'client_group', id: place.groupId },
  )
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  // Only once the caller manages this team: the powers of another LP's people are not theirs to
  // probe.
  if (input.role === 'signatory') {
    const refusal = await signatoryRefusal(
      db,
      input.personId as string,
      input.holderId as string,
      email,
      w.now,
    )
    if (refusal) return invalid({ personId: refusal })
  }
  if (byHouse && !(await evidenceOf(db, input.evidenceDocumentId as string, place.groupId))) {
    return invalid({ evidenceDocumentId: 'not_of_this_client' })
  }
  return atomically(db, async (tx) => {
    const invitation = await issue(tx, w, config, {
      kind: 'colleague_by_team_admin',
      email,
      locale: input.locale,
      clientGroupId: input.clientGroupId ?? null,
      holderId: input.holderId ?? null,
      subscriptionId: input.subscriptionId ?? null,
      grantRole: input.role,
      payload: {
        name: input.name.trim(),
        outside: Boolean(input.outside),
        endsOn: input.outside ? input.endsOn : null,
        personId: input.role === 'signatory' ? input.personId : null,
        message: input.message ?? null,
        position: input.position?.trim().slice(0, ANSWER_LIMITS.position) || null,
      },
      institutional: true,
    })
    if (byHouse) {
      // Rule 3: the reason and the evidence on the timeline; the LP's team administrators told.
      await record(tx, w, {
        subjectType: 'invitation',
        subjectId: invitation.id,
        action: 'team.changed_by_house',
        after: { role: input.role, scope, evidenceDocumentId: input.evidenceDocumentId },
        reason: input.reason?.trim(),
      })
      await notify(tx, w, await teamAdminsOf(tx, place.groupId), {
        code: 'N15',
        subjectType: 'invitation',
        subjectId: invitation.id,
        target: '/team',
      })
    }
    return ok(viewOf(invitation, 'open'))
  })
}

/** What a signatory's E4 sent with the tax form is for (#1152): its payload's `purpose`. */
export const TAX_FORM_PURPOSE = 'tax_form'

/**
 * The tax form a signatory's E4 leads to once taken (D1 (suite) v51 4 b), or null: under its
 * order, or under the entity when it was sent outside any order (#1176).
 */
export function taxFormPage(row: Pick<Invitation, 'payload' | 'holderId'>): string | null {
  if (row.payload.purpose !== TAX_FORM_PURPOSE) return null
  const uuid = (v: string | null) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null)
  const id = uuid(text(row.payload.subscriptionId))
  if (id) return `/engagement/${id}/dossier/fiscalite/signer`
  const holder = row.payload.subscriptionId === null ? uuid(row.holderId) : null
  return holder ? `/entites/${holder}/dossier/fiscalite/signer` : null
}

/**
 * #1152 (D1 (suite) v51 `FiscaliteInvitation`): the legal representative chosen to sign the
 * entity's tax form, with no access yet, is invited with the send, as a signatory of that one
 * entity (BO-34 rule 2). Called in the send's transaction by `entity-tax.ts`, which checked the
 * file's right to fill and the powers 1vest validated; the address is refused here as any
 * invitation's (rule 9), and the person's own (`signatoryRefusal`) once the caller set it.
 */
export async function inviteTaxSigner(
  tx: Tx,
  w: Writer,
  config: InvitationConfig,
  input: {
    holderId: string
    /** The order the form was sent with; null outside any order (#1176). */
    subscriptionId: string | null
    personId: string
    name: string
    email: string
    entity: string
    locale?: 'fr' | 'en'
  },
): Promise<Outcome<Invitation>> {
  const email = normaliseEmail(input.email)
  const refused = addressRefusal(config, email)
  if (refused) return refused
  const refusal = await signatoryRefusal(tx, input.personId, input.holderId, email, w.now)
  if (refusal) return invalid({ email: refusal })
  const invitation = await issue(tx, w, config, {
    kind: 'colleague_by_team_admin',
    email,
    locale: input.locale,
    holderId: input.holderId,
    grantRole: 'signatory',
    payload: {
      name: input.name,
      personId: input.personId,
      purpose: TAX_FORM_PURPOSE,
      subscriptionId: input.subscriptionId,
    },
    institutional: true,
    template: 'invitation.E4.signatory',
    params: { entity: input.entity },
  })
  return ok(invitation)
}

/** Withdraws an invitation not yet taken (« Annuler l'envoi », an answer changed, a resend). */
export async function withdrawInvitation(tx: Tx, w: Writer, id: string, reason: string) {
  const [row] = await tx
    .update(t.invitation)
    .set({ revokedAt: w.now })
    .where(
      and(eq(t.invitation.id, id), isNull(t.invitation.revokedAt), isNull(t.invitation.acceptedAt)),
    )
    .returning({ id: t.invitation.id, holderId: t.invitation.holderId })
  if (!row) return
  await record(tx, w, {
    subjectType: 'invitation',
    subjectId: row.id,
    holderId: row.holderId,
    action: 'invitation.revoked',
    after: { reason },
  })
}

export type NewAdviser = {
  /** The firm, when the firm head heads more than one. */
  adviserFirmId?: string | null
  name: string
  email: string
  /** PAR-60 « Rôle »: « Conseiller » or « Dirigeant du cabinet ». */
  role: 'adviser' | 'firm_admin'
  locale?: 'fr' | 'en'
}

/**
 * PAR-60 « Inviter un conseiller »: a firm head invites an adviser, or another firm head, to the
 * firm, with the rules of every invitation (invitations ADR): an address of the demo mailbox,
 * never their own, 14 days, sent again or revoked. The e-mail (E4) opens the partner portal; the
 * account is born at the code its address asks with the token, and the membership comes when
 * the invitation is taken. A member of the firm already there is answered `already_member`.
 */
export async function inviteAdviser(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  input: NewAdviser,
): Promise<Outcome<InvitationView>> {
  if (w.rights.audience !== 'partner' || w.rights.firms.length === 0) return forbidden()
  const firm = input.adviserFirmId
    ? w.rights.firms.find((f) => f.adviserFirmId === input.adviserFirmId)
    : w.rights.firms.length === 1
      ? w.rights.firms[0]
      : undefined
  if (!firm) return input.adviserFirmId ? notFound() : invalid({ adviserFirmId: 'required' })
  const decision = await authorize(db, w.rights, 'firm.manage', {
    kind: 'adviser_firm',
    id: firm.adviserFirmId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const fields: Record<string, string> = {}
  if (!input.name?.trim()) fields.name = 'required'
  if (input.role !== 'adviser' && input.role !== 'firm_admin') fields.role = 'required'
  if (Object.keys(fields).length > 0) return invalid(fields)
  const email = normaliseEmail(input.email ?? '')
  const refused = addressRefusal(config, email)
  if (refused) return refused
  if (!config.partnerUrl) throw new Error('PARTNER_URL is not set')
  const [me] = await db
    .select({ email: t.appUser.email })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  if (me && normaliseEmail(me.email) === email) return invalid({ email: 'yourself' })
  return atomically(db, async (tx) => {
    // An address already a partner account: a member of this firm, a closed account (its codes
    // are no longer sent) or an adviser of another firm (the portal shows one firm per adviser)
    // cannot be invited. The last two share one answer that names no firm (partner PRD,
    // principle 5).
    const [account] = await tx
      .select({ id: t.appUser.id, disabledAt: t.appUser.disabledAt })
      .from(t.appUser)
      .where(and(eq(t.appUser.audience, 'partner'), sql`lower(${t.appUser.email}) = ${email}`))
      .limit(1)
    if (account) {
      if (account.disabledAt) return invalid({ email: 'unavailable' })
      const firms = await tx
        .select({ firmId: t.firmMembership.adviserFirmId })
        .from(t.firmMembership)
        .where(and(eq(t.firmMembership.userId, account.id), isNull(t.firmMembership.revokedAt)))
      if (firms.some((m) => m.firmId === firm.adviserFirmId))
        return invalid({ email: 'already_member' })
      if (firms.length > 0) return invalid({ email: 'unavailable' })
    }
    // One open invitation per address and firm: « Renvoyer » sends it again, so that two never
    // stand for one person (and the second's role is never taken silently).
    const [pending] = await tx
      .select({ id: t.invitation.id })
      .from(t.invitation)
      .where(
        and(
          eq(t.invitation.kind, 'adviser_by_firm_head'),
          eq(t.invitation.adviserFirmId, firm.adviserFirmId),
          sql`lower(${t.invitation.email}) = ${email}`,
          isNull(t.invitation.acceptedAt),
          isNull(t.invitation.revokedAt),
          sql`${t.invitation.expiresAt} > ${w.now}`,
        ),
      )
      .limit(1)
    if (pending) return invalid({ email: 'already_invited' })
    const name = input.name.trim().slice(0, 120)
    const invitation = await issue(tx, w, config, {
      kind: 'adviser_by_firm_head',
      email,
      locale: input.locale,
      adviserFirmId: firm.adviserFirmId,
      firmRole: input.role,
      payload: { name },
      params: await adviserMailParams(tx, w.rights.userId, firm.adviserFirmId, name, input.role),
    })
    return ok(viewOf(invitation, 'open'))
  })
}

/**
 * What E4 of the partner portal names (D2 v145, PAR-60 state 2 c): the invited adviser, who
 * invites them and the firm, and the role; never an amount or a client.
 */
async function adviserMailParams(
  tx: Tx,
  inviterId: string,
  firmId: string,
  name: string,
  role: 'adviser' | 'firm_admin',
): Promise<Record<string, string>> {
  const [inviter] = await tx
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, inviterId))
  const [firm] = await tx
    .select({ name: t.organisation.legalName })
    .from(t.organisation)
    .where(eq(t.organisation.id, firmId))
  return { invitee: name, inviter: inviter?.name ?? '', firm: firm?.name ?? '', firmRole: role }
}

/**
 * E2 names, under its button, the client's adviser and their firm (D0 v53); the gender of
 * « Votre conseiller » is the seed's, as BO-26 reads it (#176 holds what is owed). Nothing when
 * the client has no referent yet.
 */
async function clientMailParams(tx: Tx, holderId: string): Promise<Record<string, string>> {
  const [found] = await tx
    .select({ id: t.appUser.id, adviser: t.appUser.displayName, firm: t.organisation.legalName })
    .from(t.holder)
    .innerJoin(t.appUser, eq(t.appUser.id, t.holder.referentAdviserId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.adviserFirmId))
    .where(eq(t.holder.id, holderId))
  if (!found?.adviser) return {}
  const civility = ADVISER_CIVILITY.get(found.id)
  return {
    adviser: found.adviser,
    ...(found.firm ? { firm: found.firm } : {}),
    ...(civility ? { adviserCivility: civility } : {}),
  }
}

/**
 * An invitation as its sender reads it: never its token's digest, nor the payload, which holds
 * the person a signatory names and the message.
 */
export type InvitationView = {
  id: string
  kind: InvitationKind
  email: string
  state: InvitationState
  grantRole: Invitation['grantRole']
  adviserFirmId: string | null
  firmRole: Invitation['firmRole']
  clientGroupId: string | null
  holderId: string | null
  subscriptionId: string | null
  expiresAt: Date
  createdAt: Date
}

const viewOf = (row: Invitation, state: InvitationState): InvitationView => ({
  id: row.id,
  kind: row.kind,
  email: row.email,
  state,
  grantRole: row.grantRole,
  adviserFirmId: row.adviserFirmId,
  firmRole: row.firmRole,
  clientGroupId: row.clientGroupId,
  holderId: row.holderId,
  subscriptionId: row.subscriptionId,
  expiresAt: row.expiresAt,
  createdAt: row.createdAt,
})

/**
 * Whether a team_admin grant is in force on the client group itself (#611). The group's row is
 * locked first, then its grants: two people taking the file at once are served in turn, even
 * while the group holds no grant to lock, so only the first becomes administrator. Every domain
 * write already takes the register's lock first (`atomically`); this one holds without it. `NO
 * KEY UPDATE`, as a grant's foreign key takes `KEY SHARE` on the row and must not wait on it.
 */
async function groupHasAdmin(tx: Tx, groupId: string, now: Date): Promise<boolean> {
  await tx
    .select({ id: t.organisation.id })
    .from(t.organisation)
    .where(eq(t.organisation.id, groupId))
    .for('no key update')
  const rows = await tx
    .select({ id: t.accessGrant.id, role: t.accessGrant.role })
    .from(t.accessGrant)
    .where(
      and(
        eq(t.accessGrant.clientGroupId, groupId),
        isNull(t.accessGrant.revokedAt),
        // Started by now, by the request's clock or the database's: a taker served after
        // another, whose request was stamped a moment later, still sees that one's grant.
        lte(t.accessGrant.startsAt, sql`greatest(${now}::timestamptz, statement_timestamp())`),
        or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
      ),
    )
    .for('update')
  return rows.some((r) => r.role === 'team_admin')
}

/** The LP's team administrators: a team_admin grant on the group or on one of its entities. */
export async function teamAdminsOf(tx: Tx, groupId: string): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ userId: t.accessGrant.userId })
    .from(t.accessGrant)
    .leftJoin(t.holder, eq(t.holder.id, t.accessGrant.holderId))
    .where(
      and(
        eq(t.accessGrant.role, 'team_admin'),
        isNull(t.accessGrant.revokedAt),
        or(eq(t.accessGrant.clientGroupId, groupId), eq(t.holder.clientGroupId, groupId)),
      ),
    )
  return rows.map((r) => r.userId)
}

/** The evidence of a change by 1vest: a document of this client, not deleted. */
export async function evidenceOf(
  db: Database,
  documentId: string,
  groupId: string,
): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) return false
  const [d] = await db
    .select({ id: t.document.id })
    .from(t.document)
    .leftJoin(t.holder, eq(t.holder.id, t.document.holderId))
    .leftJoin(t.subscription, eq(t.subscription.id, t.document.subscriptionId))
    .where(
      and(
        eq(t.document.id, documentId),
        isNull(t.document.deletedAt),
        or(eq(t.holder.clientGroupId, groupId), eq(t.subscription.clientGroupId, groupId)),
      ),
    )
  return Boolean(d)
}

/** The invitation a link names, whatever its state; null for a token no invitation has. */
export async function byToken(
  db: Database | Tx,
  config: Pick<InvitationConfig, 'secret'>,
  token: string,
): Promise<Invitation | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null
  const [row] = await db
    .select()
    .from(t.invitation)
    .where(eq(t.invitation.tokenHash, digest(config.secret, 'invitation', token)))
  return row ?? null
}

/** An address shown on the landing so the person recognises it, never in full (« c•••@… »). */
const masked = (email: string) => {
  const [local = '', domain = ''] = email.split('@')
  return `${local.slice(0, 1)}•••@${domain}`
}

/**
 * INV-03's read, anonymous: who invites, to what, the state of the link, the address it was sent
 * to, masked, and the inviter's message. The token is the only key; a token no invitation has
 * answers 404. `invitedBy` is null when the house invites: the portal says « 1vest » in the
 * reader's language. An adviser's client also reads their civility and the firm with its city
 * (INV-03).
 */
export async function landing(
  db: Database,
  config: Pick<InvitationConfig, 'secret'>,
  token: string,
  now = new Date(),
): Promise<
  Outcome<{
    kind: InvitationKind
    state: InvitationState
    email: string
    name: string | null
    message: string | null
    invitedBy: string | null
    byHouse: boolean
    expiresAt: Date
    civility: string | null
    firm: { name: string; city: string | null } | null
    /** An LP's start link (E3), while open: the position BO-23 gave the contact. */
    position: string | null
    /** An LP's start link, while open: the group's and the fund's names, nothing else. */
    subscription: { group: string; fund: string } | null
    /**
     * An LP's start link, while open: the group's team administrators in force, oldest grant
     * first, by display name; `you` for the invited address's own account (#721 point 6).
     */
    administrators: { name: string; civility: string | null; you: boolean }[] | null
    /**
     * A legal representative invited with the entity's tax form (#1152, D1 (suite) v51 4): the
     * entity, while the link is open; once taken, whether she has signed the form since. A link
     * spent names no entity, no document and no person.
     */
    signature: { entity: string | null; signed: boolean | null } | null
  }>
> {
  const row = await byToken(db, config, token)
  if (!row) return notFound()
  if (row.payload.purpose === TAX_FORM_PURPOSE) return taxSignerLanding(db, row, now)
  const client = row.kind === 'client_by_adviser' && row.holderId
  const [about] = client
    ? await db
        .select({
          civility: t.person.civility,
          firm: t.organisation.legalName,
          address: t.organisation.address,
        })
        .from(t.holder)
        .leftJoin(t.person, eq(t.person.id, t.holder.personId))
        .leftJoin(t.organisation, eq(t.organisation.id, t.holder.adviserFirmId))
        .where(eq(t.holder.id, row.holderId as string))
    : []
  const state = await invitationState(db, row, now)
  const [inviter] = await db
    .select({ name: t.appUser.displayName, audience: t.appUser.audience })
    .from(t.appUser)
    .where(eq(t.appUser.id, row.invitedBy))
  const byHouse = inviter?.audience === 'backoffice'
  // INV-03 names the group and the fund to the LP contact (D1 v252 `Invitation`), and only on a
  // link still open: no name before a valid token, nor after it is spent.
  const lp = row.kind === 'lp_by_sales' && state === 'open' && row.subscriptionId
  const [names] = lp
    ? await db
        .select({ group: t.organisation.legalName, fund: t.fund.name })
        .from(t.subscription)
        .innerJoin(t.organisation, eq(t.organisation.id, t.subscription.clientGroupId))
        .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
        .where(eq(t.subscription.id, row.subscriptionId as string))
    : []
  // INV-03's texts depend on who administers the team (D1 v271 `InvitationAdministrateur`): the
  // group's `team_admin` grants in force, as #611's rule (`groupHasAdmin`) filters them, read at the
  // landing's clock; by grant date (`createdAt`), oldest first. Names only, never an address or an
  // account id.
  const admins =
    lp && row.clientGroupId
      ? await db
          .select({
            userId: t.appUser.id,
            name: t.appUser.displayName,
            email: t.appUser.email,
            civility: t.person.civility,
          })
          .from(t.accessGrant)
          .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
          .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
          .where(
            and(
              eq(t.accessGrant.clientGroupId, row.clientGroupId as string),
              eq(t.accessGrant.role, 'team_admin'),
              isNull(t.accessGrant.revokedAt),
              lte(t.accessGrant.startsAt, now),
              or(isNull(t.accessGrant.endsAt), gt(t.accessGrant.endsAt, now)),
            ),
          )
          .orderBy(asc(t.accessGrant.createdAt), asc(t.accessGrant.id))
      : null
  const invited = normaliseEmail(row.email)
  return ok({
    kind: row.kind,
    state,
    email: masked(row.email),
    name: text(row.payload.name),
    message: text(row.payload.message),
    // The firm's adviser or the LP's colleague by name; 1vest's staff as the house.
    invitedBy: byHouse ? null : (inviter?.name ?? null),
    byHouse,
    expiresAt: row.expiresAt,
    civility: about?.civility ?? null,
    firm: about?.firm ? { name: about.firm, city: about.address?.city ?? null } : null,
    position: lp ? text(row.payload.position) : null,
    subscription: names ? { group: names.group, fund: names.fund } : null,
    // One entry per person, at their oldest grant in force: a person may hold two.
    administrators:
      admins
        ?.filter((a, i) => admins.findIndex((b) => b.userId === a.userId) === i)
        .map((a) => ({
          name: a.name,
          civility: a.civility ?? null,
          you: normaliseEmail(a.email) === invited,
        })) ?? null,
    signature: null,
  })
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null)

/**
 * INV-03 for the legal representative invited with the tax form (D1 (suite) v51 4 a-d): open, who
 * asks (the inviter's name), the entity, the address masked and the end of the link; taken, only
 * whether her signature of the form came since; expired, withdrawn or closed, nothing at all.
 */
async function taxSignerLanding(db: Database, row: Invitation, now: Date) {
  const state = await invitationState(db, row, now)
  const open = state === 'open'
  const [inviter] = open
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, row.invitedBy))
    : []
  const [entity] =
    open && row.holderId
      ? await db
          .select({ name: t.organisation.legalName })
          .from(t.holder)
          .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
          .where(eq(t.holder.id, row.holderId))
      : []
  const personId = text(row.payload.personId)
  const [signed] =
    state === 'taken' && personId && row.holderId
      ? await db
          .select({ id: t.signature.id })
          .from(t.signature)
          .innerJoin(t.investorFile, eq(t.investorFile.id, t.signature.investorFileId))
          .where(
            and(
              eq(t.investorFile.holderId, row.holderId),
              eq(t.signature.subject, 'tax_self_certification'),
              eq(t.signature.signatoryPersonId, personId),
              gt(t.signature.signedAt, row.createdAt),
            ),
          )
          .limit(1)
      : []
  return ok({
    kind: row.kind,
    // One page for a link that no longer works, whatever ended it (v51 4 d).
    state: state === 'closed' ? ('revoked' as const) : state,
    email: open ? masked(row.email) : '',
    name: null,
    message: null,
    invitedBy: open ? (inviter?.name ?? null) : null,
    byHouse: false,
    expiresAt: row.expiresAt,
    civility: null,
    firm: null,
    position: null,
    subscription: null,
    administrators: null,
    signature: {
      entity: open ? (entity?.name ?? null) : null,
      signed: state === 'taken' ? Boolean(signed) : null,
    },
  })
}
const localeOf = (row: Invitation): 'fr' | 'en' => (row.payload.locale === 'en' ? 'en' : 'fr')

export type Acceptance = {
  token: string
  /** INV-03 for an LP link: « Je m'en occupe » or « Je passe la main ». */
  choice?: 'take' | 'hand_over'
  name?: string
  position?: string
  handover?: {
    email: string
    name: string
    outside?: boolean
    /** An outside adviser's last day (INV-72, BO-34 rule 4). */
    endsOn?: string | null
    message?: string | null
  }
}

/** What taking an invitation answers: the roles granted, the link handed over, the order. */
export type Accepted = {
  invitationId: string
  handedOverTo: string | null
  roles: NonNullable<Invitation['grantRole']>[]
  /** An LP's start link: the subscription it was issued for (#721 point 5); null otherwise. */
  subscriptionId?: string | null
  /** The page the invitation leads to once taken: the tax form to sign (#1152); else none. */
  next?: string | null
}

/** The longest answer an LP's start link takes, in characters (INV-03, #721 condition 2). */
export const ANSWER_LIMITS = { name: 120, position: 120, message: 1000 } as const

/**
 * The invited person, signed in with a code sent to the invited address, takes the invitation.
 * E2 gives the client a signatory grant on their holder; E4 the grant it names, while its
 * inviter still manages the team. An LP's start link (E3) makes whoever takes the file preparer
 * of the group, and its team administrator when the team has none (#611); handing over leaves the first recipient a viewer and sends
 * the start link to the person named. An outside adviser who takes it prepares that one
 * subscription until its end date, and the first recipient keeps the team, as its administrator
 * only when it has none (invitations ADR; #611). The
 * link stops working once taken, or once its subscription no longer awaits it.
 */
export async function accept(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  input: Acceptance,
): Promise<Outcome<Accepted>> {
  if (w.rights.audience !== 'investor' && w.rights.audience !== 'partner') return forbidden()
  return atomically<Accepted>(db, async (tx) => {
    const found = await byToken(tx, config, input.token ?? '')
    if (!found) return notFound()
    // An adviser's invitation is taken in the partner portal, every other in the investor one.
    if ((found.kind === 'adviser_by_firm_head') !== (w.rights.audience === 'partner')) {
      return notFound()
    }
    const [row] = await tx
      .select()
      .from(t.invitation)
      .where(eq(t.invitation.id, found.id))
      .for('update')
    if (!row) return notFound()
    const state = await invitationState(tx, row, w.now)
    if (state !== 'open') return wrongStatus(state)
    const [me] = await tx
      .select({ email: t.appUser.email, personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    // Only the invited address takes it: the link alone proves nothing (auth ADR).
    if (!me || normaliseEmail(me.email) !== normaliseEmail(row.email)) return notFound()
    if (row.kind === 'adviser_by_firm_head') return joinFirm(tx, w, row)
    let relink = false
    const outside = row.payload.outside === true
    const endsOn = typeof row.payload.endsOn === 'string' ? row.payload.endsOn : null
    // The scope the invitation names: the group for an LP's start link (its subscription for an
    // outside adviser), the holder for a client, and for a colleague the group, the entity or
    // the one subscription.
    const scope =
      row.kind === 'lp_by_sales' && !outside
        ? ({ scope: 'client_group', clientGroupId: row.clientGroupId } as const)
        : row.subscriptionId
          ? ({ scope: 'subscription', subscriptionId: row.subscriptionId } as const)
          : row.holderId
            ? ({ scope: 'holder', holderId: row.holderId } as const)
            : ({ scope: 'client_group', clientGroupId: row.clientGroupId } as const)
    // The roles granted, as the answer and the timeline name them (#611).
    const roles: NonNullable<Invitation['grantRole']>[] = []
    const grant = (role: NonNullable<Invitation['grantRole']>) => {
      roles.push(role)
      return tx.insert(t.accessGrant).values({
        userId: w.rights.userId,
        ...scope,
        role,
        startsAt: w.now,
        endsAt: outside && endsOn ? endOfDay(endsOn) : null,
        grantedBy: row.invitedBy,
        createdAt: w.now,
      })
    }
    let handedOverTo: string | null = null
    if (row.kind === 'lp_by_sales') {
      const fields: Record<string, string> = {}
      if (!input.name?.trim()) fields.name = 'required'
      if (!input.position?.trim()) fields.position = 'required'
      if (input.choice !== 'take' && input.choice !== 'hand_over') fields.choice = 'required'
      // Each field's length is judged here, never cut (#721 condition 2): the form's own checks
      // are for the form only.
      const long = (value: unknown, max: number) => typeof value === 'string' && value.length > max
      if (long(input.name, ANSWER_LIMITS.name)) fields.name = 'too_long'
      if (long(input.position, ANSWER_LIMITS.position)) fields.position = 'too_long'
      if (input.choice === 'hand_over') {
        if (long(input.handover?.name, ANSWER_LIMITS.name)) fields['handover.name'] = 'too_long'
        if (long(input.handover?.message, ANSWER_LIMITS.message)) {
          fields['handover.message'] = 'too_long'
        }
      }
      if (Object.keys(fields).length > 0) return invalid(fields)
      if (input.choice === 'take' && outside) {
        await grant('preparer')
      } else if (input.choice === 'take') {
        // A team that has an administrator keeps it: whoever takes the file prepares it only
        // (D1 v252 `Invitation`, « Vous restez administrateur de l'équipe »; #611). Read before
        // any grant is written, so the group's row is locked before a grant's key refers to it.
        const admin = !(await groupHasAdmin(tx, row.clientGroupId as string, w.now))
        await grant('preparer')
        if (admin) await grant('team_admin')
      } else {
        if (outside) return invalid({ choice: 'outside_takes' })
        const to = input.handover
        if (!to?.name?.trim()) return invalid({ 'handover.name': 'required' })
        const email = normaliseEmail(to.email ?? '')
        const refused = addressRefusal(config, email)
        if (refused) return invalid({ 'handover.email': 'outside_demo_mailbox' })
        if (email === normaliseEmail(row.email)) return invalid({ 'handover.email': 'same_person' })
        if (to.outside) {
          if (!to.endsOn || !isDay(to.endsOn)) {
            return invalid({ 'handover.endsOn': 'required' })
          }
          if (endOfDay(to.endsOn) <= w.now) return invalid({ 'handover.endsOn': 'in_the_past' })
        }
        // An outside adviser never manages the LP's team: the first recipient keeps it, when the
        // team has no administrator yet (#611), under the same lock as a taker's.
        const admin = to.outside && !(await groupHasAdmin(tx, row.clientGroupId as string, w.now))
        await grant('viewer')
        if (admin) await grant('team_admin')
        const next = await issue(tx, w, config, {
          kind: 'lp_by_sales',
          email,
          locale: localeOf(row),
          clientGroupId: row.clientGroupId,
          subscriptionId: row.subscriptionId,
          grantRole: 'preparer',
          payload: {
            name: to.name.trim(),
            outside: Boolean(to.outside),
            endsOn: to.outside ? to.endsOn : null,
            message: to.message ?? null,
            handedOverBy: w.rights.userId,
          },
          institutional: true,
        })
        handedOverTo = next.id
      }
      // INV-03: the name and the position the person gave.
      await tx
        .update(t.appUser)
        .set({ displayName: (input.name as string).trim(), updatedAt: w.now })
        .where(eq(t.appUser.id, w.rights.userId))
    } else {
      // The inviter's rights and the signatory's powers are in the state, read above; the
      // account must also be the person's, if it already has one.
      if (
        row.kind === 'colleague_by_team_admin' &&
        row.grantRole === 'signatory' &&
        me.personId &&
        me.personId !== text(row.payload.personId)
      ) {
        // The person of the account's own sign-up, at this address, gives way to the person whose
        // powers compliance accepted; a person a holder or a relationship rests on never does,
        // but for the holder its sign-up gave it (INV-05) while its file is a draft and it holds
        // no order: that holder follows the account to the accepted person.
        const own = await signUpHolder(tx, me.personId)
        if (await personInUse(tx, me.personId, own)) return notFound()
        if (own) {
          const to = text(row.payload.personId) as string
          // The accepted person never gets a second holder (principle 5).
          const [held] = await tx
            .select({ id: t.holder.id })
            .from(t.holder)
            .where(eq(t.holder.personId, to))
            .limit(1)
          if (held) return notFound()
          await tx
            .update(t.holder)
            .set({ personId: to, updatedAt: w.now })
            .where(eq(t.holder.id, own))
          await tx
            .update(t.holderParty)
            .set({ personId: to })
            .where(eq(t.holderParty.holderId, own))
          await memberReplaced(tx, w, me.personId, to)
          await record(tx, w, {
            subjectType: 'holder',
            subjectId: own,
            holderId: own,
            action: 'holder.person_replaced',
            after: { personId: to },
            staffOnly: true,
          })
        }
        relink = true
      }
      // E2 taken by the account of a sign-up at the client's address (its person bears nothing,
      // `bornAtUse`): that person gives way to the client's, so that the holder in person, or
      // the company's signatory, confirms the file (INV-48). A person a holder or a relationship rests on never does.
      if (row.kind === 'client_by_adviser' && row.holderId && me.personId) {
        const [client] = await tx
          .select({ personId: t.holder.personId })
          .from(t.holder)
          .where(eq(t.holder.id, row.holderId))
        // A company's: the person who signs for it (D2 v177 state 14).
        const signer = client?.personId ?? text(row.payload.personId)
        if (signer && signer !== me.personId) {
          if (await personInUse(tx, me.personId)) return notFound()
          relink = true
        }
      }
      await grant(row.grantRole ?? 'viewer')
    }
    // The account is the client's in person, or for a company the person who signs for it
    // (D2 v177 state 14): the person E2 named.
    const personId =
      row.kind === 'client_by_adviser' && row.holderId
        ? ((
            await tx
              .select({ personId: t.holder.personId })
              .from(t.holder)
              .where(eq(t.holder.id, row.holderId))
          )[0]?.personId ?? text(row.payload.personId))
        : row.grantRole === 'signatory'
          ? text(row.payload.personId)
          : null
    if (personId) {
      await tx
        .update(t.appUser)
        .set({ personId, updatedAt: w.now })
        .where(
          relink
            ? eq(t.appUser.id, w.rights.userId)
            : and(eq(t.appUser.id, w.rights.userId), isNull(t.appUser.personId)),
        )
    }
    await tx
      .update(t.invitation)
      .set({ acceptedAt: w.now, acceptedBy: w.rights.userId })
      .where(eq(t.invitation.id, row.id))
    await record(tx, w, {
      subjectType: 'invitation',
      subjectId: row.id,
      action: 'invitation.accepted',
      after: {
        kind: row.kind,
        choice: input.choice ?? null,
        name: input.name?.trim() ?? null,
        position: input.position?.trim() ?? null,
        handedOverTo,
        roles,
      },
    })
    return ok({
      invitationId: row.id,
      handedOverTo,
      roles,
      // Never a lookup by the person or the group: the subscription the token was issued for.
      subscriptionId: row.kind === 'lp_by_sales' ? row.subscriptionId : null,
      next: taxFormPage(row),
    })
  })
}

/**
 * PAR-60: the invited adviser joins the firm in the role the invitation names; a membership that
 * ended (an adviser who left and comes back) starts again.
 */
async function joinFirm(
  tx: Tx,
  w: Writer,
  row: Invitation,
): Promise<Outcome<{ invitationId: string; handedOverTo: null; roles: [] }>> {
  const firmId = row.adviserFirmId as string
  const role = row.firmRole as 'adviser' | 'firm_admin'
  const [held] = await tx
    .select({ id: t.firmMembership.id, revokedAt: t.firmMembership.revokedAt })
    .from(t.firmMembership)
    .where(
      and(eq(t.firmMembership.userId, w.rights.userId), eq(t.firmMembership.adviserFirmId, firmId)),
    )
    .for('update')
  if (held && !held.revokedAt) return wrongStatus('already_member')
  if (held) {
    await tx
      .update(t.firmMembership)
      .set({ role, revokedAt: null })
      .where(eq(t.firmMembership.id, held.id))
  } else {
    await tx.insert(t.firmMembership).values({
      userId: w.rights.userId,
      adviserFirmId: firmId,
      role,
      createdAt: w.now,
    })
  }
  await tx
    .update(t.invitation)
    .set({ acceptedAt: w.now, acceptedBy: w.rights.userId })
    .where(eq(t.invitation.id, row.id))
  await record(tx, w, {
    subjectType: 'invitation',
    subjectId: row.id,
    action: 'invitation.accepted',
    after: { kind: row.kind, adviserFirmId: firmId, role },
  })
  // A firm's membership, not a grant: no role of a client's (`firmRole` names it).
  return ok({ invitationId: row.id, handedOverTo: null, roles: [] })
}

/**
 * BO-23: an invitation sent again (a new token, the old one ended) or revoked, by whoever may
 * send it: the group's sales and team managers, or for a client the advisers of the firm.
 */
export async function manage(
  db: Database,
  w: Writer,
  config: InvitationConfig,
  invitationId: string,
  action: 'resend' | 'revoke',
  reason?: string | null,
): Promise<Outcome<InvitationView>> {
  return atomically(db, async (tx) => {
    const [row] = await tx
      .select()
      .from(t.invitation)
      .where(eq(t.invitation.id, invitationId))
      .for('update')
    if (!row) return notFound()
    // A request's invitation (#253): its firm resends or revokes it, and the request follows.
    if (row.kind === 'client_by_introduction') {
      const managed = await manageIntroductionInvitation(tx, w, config, row, action)
      return managed.ok
        ? ok(viewOf(managed.value, await invitationState(tx, managed.value, w.now)))
        : managed
    }
    if (!(await mayManage(tx, w, row))) return notFound()
    // A signer's link sent with the tax form is the form's: resent or withdrawn from it alone.
    if (row.payload.purpose === TAX_FORM_PURPOSE) return wrongStatus('tax_form')
    const state = await invitationState(tx, row, w.now)
    if (state === 'taken' || state === 'revoked' || state === 'closed') return wrongStatus(state)
    // An outside adviser's right that has already ended is not sent again as it was.
    const endsOn = typeof row.payload.endsOn === 'string' ? row.payload.endsOn : null
    if (action === 'resend' && endsOn && endOfDay(endsOn) <= w.now) {
      return invalid({ endsOn: 'in_the_past' })
    }
    // BO-34 « Révoquer l'invitation »: 1vest changes an LP's team only with its reason (rule 3).
    const why = reason?.trim() || null
    const houseOnTeam = w.rights.audience === 'backoffice' && row.kind === 'colleague_by_team_admin'
    if (action === 'revoke' && houseOnTeam && !why) return invalid({ reason: 'required' })
    if (action === 'revoke') {
      await tx.update(t.invitation).set({ revokedAt: w.now }).where(eq(t.invitation.id, row.id))
      await record(tx, w, {
        subjectType: 'invitation',
        subjectId: row.id,
        action: 'invitation.revoked',
        reason: why,
      })
      // BO-34 rule 3: a change of the team by 1vest is told to its administrators (N15).
      const place = houseOnTeam ? await placeOf(tx, row) : null
      if (place)
        await notify(tx, w, await teamAdminsOf(tx, place.groupId), {
          code: 'N15',
          subjectType: 'invitation',
          subjectId: row.id,
          target: '/team',
        })
      // BO-23: the back office's « Révoquer » ends the start link's subscription with it (D3
      // v226, frame 6). An LP team's own revocation (INV-72) leaves the order as it was. Loaded
      // at the call: lp-invitations reaches this module through the subscriptions' service.
      if (row.kind === 'lp_by_sales' && row.subscriptionId && w.rights.audience === 'backoffice') {
        const { startLinkRevoked } = await import('../institutional/lp-invitations')
        await startLinkRevoked(tx, w, row.subscriptionId)
      }
      return ok(viewOf(row, 'revoked'))
    }
    const next = await resendInvitation(tx, w, config, { ...row, kind: row.kind })
    return ok(viewOf(next, await invitationState(tx, next, w.now)))
  })
}

/**
 * An open invitation sent again: the old link revoked, a new one issued with the same terms and
 * inviter (BO-23, PAR-26 « Renvoyer l'invitation à … »). The caller checks who may.
 */
export async function resendInvitation(
  tx: Tx,
  w: Writer,
  config: InvitationConfig,
  row: Invitation & { kind: Exclude<InvitationKind, 'client_by_introduction'> },
): Promise<Invitation> {
  await tx.update(t.invitation).set({ revokedAt: w.now }).where(eq(t.invitation.id, row.id))
  await record(tx, w, {
    subjectType: 'invitation',
    subjectId: row.id,
    action: 'invitation.resent',
  })
  return issue(tx, w, config, {
    kind: row.kind,
    email: row.email,
    locale: localeOf(row),
    holderId: row.holderId,
    clientGroupId: row.clientGroupId,
    subscriptionId: row.subscriptionId,
    grantRole: row.grantRole,
    adviserFirmId: row.adviserFirmId,
    firmRole: row.firmRole,
    payload: row.payload,
    params:
      row.kind === 'adviser_by_firm_head' && row.adviserFirmId && row.firmRole
        ? await adviserMailParams(
            tx,
            row.invitedBy,
            row.adviserFirmId,
            text(row.payload.name) ?? '',
            row.firmRole,
          )
        : undefined,
    institutional: row.kind !== 'client_by_adviser' && row.kind !== 'adviser_by_firm_head',
    invitedBy: row.invitedBy,
  })
}

/**
 * The holder a direct sign-up gave its person (INV-05), while nothing rests on it yet: the
 * person's only holder, of the direct channel, its file a draft, no order. Null otherwise.
 */
async function signUpHolder(tx: Tx, personId: string): Promise<string | null> {
  const holders = await tx
    .select({ id: t.holder.id, channel: t.holder.channelOfOrigin })
    .from(t.holder)
    .where(eq(t.holder.personId, personId))
  const [only] = holders
  if (holders.length !== 1 || only?.channel !== 'direct') return null
  const files = await tx
    .select({ status: t.investorFile.status })
    .from(t.investorFile)
    .where(eq(t.investorFile.holderId, only.id))
  if (files.length !== 1 || files[0]?.status !== 'draft') return null
  const [order] = await tx
    .select({ id: t.subscription.id })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, only.id))
    .limit(1)
  return order ? null : only.id
}

/** A person a holder or a relationship rests on: never replaced on an account. */
async function personInUse(tx: Tx, personId: string, but: string | null = null): Promise<boolean> {
  const [holder] = await tx
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(
      but
        ? and(eq(t.holder.personId, personId), ne(t.holder.id, but))
        : eq(t.holder.personId, personId),
    )
    .limit(1)
  if (holder) return true
  const [link] = await tx
    .select({ id: t.relationship.id })
    .from(t.relationship)
    .where(eq(t.relationship.fromPersonId, personId))
    .limit(1)
  return Boolean(link)
}

async function mayManage(tx: Tx, w: Writer, row: Invitation): Promise<boolean> {
  // An adviser's invitation: the firm's heads, its sender too while they head it (PAR-60).
  if (row.kind === 'adviser_by_firm_head') {
    if (!row.adviserFirmId) return false
    return (
      await authorize(tx, w.rights, 'firm.manage', { kind: 'adviser_firm', id: row.adviserFirmId })
    ).allowed
  }
  if (row.kind === 'client_by_adviser') {
    // The firm's advisers, its sender too while they are of the firm.
    if (!row.holderId) return false
    const [h] = await tx
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, row.holderId))
    if (!h?.firm) return false
    return (await authorize(tx, w.rights, 'client.create', { kind: 'adviser_firm', id: h.firm }))
      .allowed
  }
  const place = await placeOf(tx, row)
  if (!place) return false
  // E3 is the house's start link; E4 changes the LP's team, so only whoever manages it (BO-34).
  const sends =
    row.kind === 'lp_by_sales' &&
    (await authorize(tx, w.rights, 'invitation.send', { kind: 'client_group', id: place.groupId }))
      .allowed
  return (
    sends ||
    (
      await authorize(
        tx,
        w.rights,
        'team.manage',
        place.holderId
          ? { kind: 'holder', id: place.holderId }
          : { kind: 'client_group', id: place.groupId },
      )
    ).allowed
  )
}

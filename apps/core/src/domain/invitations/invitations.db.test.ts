import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import { digest, unseal } from '../auth/secrets'
import { type AuthConfig, requestCode, verifyCode, verifyLink } from '../auth/signIn'
import * as t from '../db/schema'
import { openInvitation } from '../files/remind'
import { sendToHolder } from '../files/sending'
import { signatoryOf } from '../files/signatory'
import { getTunnel } from '../institutional/tunnel'
import { atomically, ok } from '../outcome'
import { shareClassId } from '../seed/funds'
import { seedId } from '../seed/ids'
import { act, createInstitutional } from '../subscriptions/service'
import {
  fillPersonFile,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  submitByHolder,
  user,
  value,
} from '../test-kit'
import { writer } from '../write'
import {
  ANSWER_LIMITS,
  accept,
  createClient,
  type InvitationConfig,
  inviteHolderIfNone,
  inviteMember,
  landing,
  manage,
} from './service'
import { invitationState } from './state'

/**
 * Accounts are born by invitation (auth ADR): E2 from an adviser's new client, E3 the start
 * link of an institutional subscription, E4 a team's colleague. The link reads the landing and
 * lets the invited address ask for a code; the code proves the address; taking the invitation
 * gives the grants it names, once. The direct sign-up's account is born when its code is used.
 */
let kit: Kit
const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'
const MAILBOX = 'demo.mailbox@example.test'
const INVESTOR = 'https://investor.example.test'
const config: InvitationConfig = { secret: SECRET, investorUrl: INVESTOR, mailbox: MAILBOX }
const auth: AuthConfig = {
  secret: SECRET,
  portalUrls: {
    investor: INVESTOR,
    partner: 'https://partner.example.test',
    backoffice: 'https://backoffice.example.test',
  },
  mailbox: MAILBOX,
}
const GROUP = seedId('organisation', 'lp2-group')
const LP2_VIE = seedId('holder', 'lp2-vie')
const SCALE_UP_IV = seedId('fund', 'onevest-scale-up-fund-iv')
const alias = (name: string) => `demo.mailbox+${name}@example.test`
let ip = 0
const nextIp = () => `198.51.100.${++ip}`

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

/** The token of the latest invitation e-mail to an address, as the reader's link carries it. */
async function tokenSentTo(email: string): Promise<string> {
  const [row] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientAddress, email),
        sql`${t.outboxMessage.template} like 'invitation.%'`,
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  const { link } = unseal(SECRET, row?.params.sealed as string) as { link: string }
  return new URL(link).searchParams.get('token') as string
}

/** Signs in an investor address with a code, as INV-03 does after the link. */
async function signInInvited(email: string, invitation?: string) {
  expect(
    await requestCode(kit.db, auth, { audience: 'investor', email, ip: nextIp(), invitation }),
  ).toEqual({ status: 'sent' })
  const [row] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientAddress, email),
        eq(t.outboxMessage.template, 'sign-in.investor'),
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  if (!row) return null
  const { code } = unseal(SECRET, row.params.sealed as string) as { code: string }
  const opened = await verifyCode(kit.db, auth, { audience: 'investor', email, code })
  if (opened.status !== 'opened') throw new Error(opened.status)
  return writer(
    await loadRights(kit.db, { sessionId: 'test', userId: opened.userId, audience: 'investor' }),
  )
}

/** The latest sign-in e-mail to an address, as its reader would use it: by the code or the link. */
async function openSent(email: string, by: 'code' | 'link' = 'code') {
  const [row] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientAddress, email),
        eq(t.outboxMessage.template, 'sign-in.investor'),
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  if (!row) throw new Error(`nothing sent to ${email}`)
  const { code, link } = unseal(SECRET, row.params.sealed as string) as {
    code: string
    link: string
  }
  const opened =
    by === 'code'
      ? await verifyCode(kit.db, auth, { audience: 'investor', email, code })
      : await verifyLink(kit.db, auth, {
          audience: 'investor',
          token: new URL(link).searchParams.get('token') as string,
        })
  if (opened.status !== 'opened') throw new Error(opened.status)
  return { row, userId: opened.userId }
}

/** A team administrator of the LP's group of its own, whatever earlier tests changed. */
async function newTeamAdmin(name: string) {
  const [named] = await kit.db
    .insert(t.appUser)
    .values({ email: alias(name), audience: 'investor', displayName: name })
    .returning({ id: t.appUser.id })
  const [grant] = await kit.db
    .insert(t.accessGrant)
    .values({
      userId: named?.id as string,
      scope: 'client_group',
      clientGroupId: GROUP,
      role: 'team_admin',
      // Set from this clock: the database's default carries microseconds the rights' clock has not.
      startsAt: new Date(Date.now() - 60_000),
    })
    .returning({ id: t.accessGrant.id })
  return { userId: named?.id as string, grantId: grant?.id as string }
}

const userOf = async (email: string) =>
  (
    await kit.db
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(and(sql`lower(${t.appUser.email}) = ${email}`, eq(t.appUser.audience, 'investor')))
  )[0]?.id ?? null

/** A client group of the sales person's, with no one in it yet. */
const newGroup = async (legalName: string) => {
  const id = randomUUID()
  await kit.db
    .insert(t.organisation)
    .values({ id, kind: 'client_group', legalName, ownerUserId: PEOPLE.sales })
  return id
}
const grantsOf = async (userId: string) =>
  (
    await kit.db
      .select({
        scope: t.accessGrant.scope,
        role: t.accessGrant.role,
        holderId: t.accessGrant.holderId,
        groupId: t.accessGrant.clientGroupId,
      })
      .from(t.accessGrant)
      .where(and(eq(t.accessGrant.userId, userId), isNull(t.accessGrant.revokedAt)))
  ).sort((a, b) => a.role.localeCompare(b.role))

describe('an adviser’s new client (PAR-22, E2)', () => {
  const email = alias('nouveau-client')
  const input = {
    entryMode: 'invite' as const,
    civility: 'Mme',
    firstNames: 'Inès',
    lastName: 'Démonstration',
    birthDate: '1980-04-02',
    email,
    mobilePhone: '+33600000001',
    message: 'Bonjour, voici votre espace.',
  }

  it('is created in the firm with its referent, and invited by E2 to the investor portal', async () => {
    const created = value(await createClient(kit.db, await kit.adviser(), config, input))
    const [holder] = await kit.db.select().from(t.holder).where(eq(t.holder.id, created.holderId))
    expect([holder?.referentAdviserId, holder?.channelOfOrigin]).toEqual([
      PEOPLE.adviser,
      'advised',
    ])
    // A client of the firm is in a household, of one by default (foundations 4.5).
    const [household] = await kit.db
      .select()
      .from(t.household)
      .where(eq(t.household.id, holder?.householdId ?? ''))
    expect(household).toMatchObject({
      adviserFirmId: holder?.adviserFirmId,
      referentAdviserId: PEOPLE.adviser,
      mainContactPersonId: holder?.personId,
    })
    // Its file is born with it, a draft the adviser or the client fills (S-B).
    const files = await kit.db
      .select({
        id: t.investorFile.id,
        status: t.investorFile.status,
        current: t.investorFile.isCurrent,
      })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, created.holderId))
    expect(files).toEqual([{ id: created.fileId, status: 'draft', current: 'yes' }])
    const [mail] = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientAddress, email),
          eq(t.outboxMessage.template, 'invitation.E2'),
        ),
      )
    const { link } = unseal(SECRET, mail?.params.sealed as string) as { link: string }
    expect([mail?.sendingApp, new URL(link).origin, 'sealed' in (mail?.params ?? {})]).toEqual([
      'investor',
      INVESTOR,
      true,
    ])
    // E2 names, under its button, the client's adviser and their firm (D0 v53).
    expect([mail?.params.adviser, mail?.params.firm, mail?.params.adviserCivility]).toEqual([
      'Julien Abadie',
      'Hélianthe Patrimoine',
      'M.',
    ])
    // The firm already has this client: it is answered, not created twice, by its e-mail or by
    // its name and date of birth (rule 3).
    expect(refusal(await createClient(kit.db, await kit.adviser(), config, input))).toMatchObject({
      status: 400,
      fields: { email: 'client_exists' },
    })
    const sameName = await createClient(kit.db, await kit.adviser(), config, {
      ...input,
      email: alias('meme-nom'),
    })
    expect(refusal(sameName)).toMatchObject({ fields: { email: 'client_exists' } })
    // Typed in, the client is created with no invitation.
    const typed = value(
      await createClient(kit.db, await kit.adviser(), config, {
        ...input,
        entryMode: 'type',
        email: alias('saisi'),
        birthDate: null,
      }),
    )
    expect(typed.invitationId).toBe(null)
  })

  it('joins the firm’s household it is added to, never another firm’s (D2 v148 PAR-21-foyer)', async () => {
    const firm = seedId('organisation', 'firm-helianthe')
    const santerre = seedId('household', `${firm}:santerre`)
    const created = value(
      await createClient(kit.db, await kit.adviser(), config, {
        ...input,
        entryMode: 'type',
        firstNames: 'Léa',
        email: alias('foyer-ajout'),
        birthDate: null,
        householdId: santerre,
      }),
    )
    const [holder] = await kit.db.select().from(t.holder).where(eq(t.holder.id, created.holderId))
    expect(holder?.householdId).toBe(santerre)
    // Its referent becomes the household's (D2 v150), whoever the form named.
    const [h] = await kit.db
      .select({ referent: t.household.referentAdviserId })
      .from(t.household)
      .where(eq(t.household.id, santerre))
    expect(h?.referent).toBeTruthy()
    expect(holder?.referentAdviserId).toBe(h?.referent)
    const [born] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, created.holderId),
          eq(t.timelineEvent.action, 'holder.created'),
        ),
      )
    expect((born?.after as { referentAdviserId?: string } | undefined)?.referentAdviserId).toBe(
      h?.referent,
    )
    // Olivier stays the main contact; a household with none takes the one who joins.
    const [santerreNow] = await kit.db
      .select({ main: t.household.mainContactPersonId })
      .from(t.household)
      .where(eq(t.household.id, santerre))
    expect(santerreNow?.main).toBe(seedId('person', 'client-olivier-santerre'))
    const [empty] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: firm })
      .returning({ id: t.household.id })
    const alone = value(
      await createClient(kit.db, await kit.adviser(), config, {
        ...input,
        entryMode: 'type',
        firstNames: 'Maud',
        email: alias('foyer-vide'),
        birthDate: null,
        householdId: empty?.id ?? '',
      }),
    )
    const [aloneHolder] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, alone.holderId))
    const [emptyNow] = await kit.db
      .select({ main: t.household.mainContactPersonId })
      .from(t.household)
      .where(eq(t.household.id, empty?.id ?? ''))
    expect(emptyNow?.main).toBe(aloneHolder?.personId)
    const members = await kit.db
      .select({ personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(and(eq(t.householdMember.householdId, santerre), isNull(t.householdMember.endedOn)))
    expect(members.some((m) => m.personId === holder?.personId)).toBe(true)
    // Another firm's household is refused, and nothing is created.
    const [lormel] = await kit.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(and(eq(t.organisation.kind, 'adviser_firm'), sql`${t.organisation.id} <> ${firm}`))
      .limit(1)
    const [other] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: lormel?.id ?? '' })
      .returning({ id: t.household.id })
    const refused = await createClient(kit.db, await kit.adviser(), config, {
      ...input,
      entryMode: 'type',
      firstNames: 'Hugo',
      email: alias('foyer-autre'),
      birthDate: null,
      householdId: other?.id ?? '',
    })
    expect(refusal(refused)).toMatchObject({ status: 400, fields: { householdId: 'not_of_firm' } })
    const malformed = await createClient(kit.db, await kit.adviser(), config, {
      ...input,
      entryMode: 'type',
      firstNames: 'Inès',
      email: alias('foyer-mal'),
      birthDate: null,
      householdId: 'not-a-uuid',
    })
    expect(refusal(malformed)).toMatchObject({
      status: 400,
      fields: { householdId: 'not_of_firm' },
    })
    const [none] = await kit.db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.person)
      .where(eq(t.person.email, alias('foyer-autre')))
    expect(none?.n).toBe(0)
  })

  it('names in E2 the client’s referent and firm, not the adviser who creates it (D0 v53)', async () => {
    // The firm's head is the referent; the adviser creates the client.
    const created = value(
      await createClient(kit.db, await kit.adviser(), config, {
        ...input,
        firstNames: 'Anaëlle',
        lastName: 'Référente',
        birthDate: '1975-06-12',
        email: alias('referente'),
        referentAdviserId: seedId('user', 'adviser-admin'),
      }),
    )
    const [mail] = await kit.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientAddress, alias('referente')),
          eq(t.outboxMessage.template, 'invitation.E2'),
        ),
      )
    expect([
      created.invitationId !== null,
      mail?.params.adviser,
      mail?.params.firm,
      mail?.params.adviserCivility,
    ]).toEqual([true, 'Nadia Ferrand', 'Hélianthe Patrimoine', 'Mme'])
  })

  it('is refused outside the demo mailbox, without a mobile number, and to anyone but an adviser', async () => {
    const outside = await createClient(kit.db, await kit.adviser(), config, {
      ...input,
      email: 'someone@example.org',
    })
    expect(refusal(outside)).toMatchObject({ fields: { email: 'outside_demo_mailbox' } })
    const noPhone = await createClient(kit.db, await kit.adviser(), config, {
      ...input,
      email: alias('sans-telephone'),
      mobilePhone: '0600',
    })
    expect(refusal(noPhone)).toMatchObject({ fields: { mobilePhone: 'international_format' } })
    const noCivility = await createClient(kit.db, await kit.adviser(), config, {
      ...input,
      email: alias('sans-civilite'),
      civility: ' ',
      entryMode: '' as 'type',
    })
    expect(refusal(noCivility)).toMatchObject({
      fields: { civility: 'required', entryMode: 'required' },
    })
    for (const who of [kit.client, kit.middle]) {
      const refused = refusal(
        await createClient(kit.db, await who(), config, { ...input, email: alias('x') }),
      )
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
  })

  it('is sent again by the firm’s advisers, not by its sender once they left the firm', async () => {
    const leaving = alias('client-conseiller-parti')
    const created = value(
      await createClient(kit.db, await kit.adviser(), config, {
        ...input,
        email: leaving,
        lastName: 'Départ',
      }),
    )
    const invitationId = created.invitationId as string
    const left = and(
      eq(t.firmMembership.userId, PEOPLE.adviser),
      isNull(t.firmMembership.revokedAt),
    )
    const memberships = await kit.db
      .update(t.firmMembership)
      .set({ revokedAt: new Date() })
      .where(left)
      .returning({ id: t.firmMembership.id })
    try {
      const refused = refusal(
        await manage(kit.db, await kit.adviser(), config, invitationId, 'resend'),
      )
      expect(refused !== 'ok' && refused.status === 404).toBe(true)
    } finally {
      await kit.db
        .update(t.firmMembership)
        .set({ revokedAt: null })
        .where(
          inArray(
            t.firmMembership.id,
            memberships.map((m) => m.id),
          ),
        )
    }
    value(await manage(kit.db, await kit.adviser(), config, invitationId, 'resend'))
  })

  it('needs its message with the invitation, and a date of birth that exists', async () => {
    const noMessage = await createClient(kit.db, await kit.adviser(), config, {
      ...input,
      email: alias('sans-message'),
      message: ' ',
      birthDate: '2020-13-45',
    })
    expect(refusal(noMessage)).toMatchObject({
      fields: { message: 'required', birthDate: 'invalid' },
    })
  })

  it('is not created here when 1vest knows the person through another firm, without saying which (principle 5)', async () => {
    const [firm] = await kit.db
      .insert(t.organisation)
      .values({ kind: 'adviser_firm', legalName: 'Cabinet Autre Démonstration' })
      .returning({ id: t.organisation.id })
    const [other] = await kit.db
      .insert(t.appUser)
      .values({ email: alias('cgp-autre-cabinet'), audience: 'partner', displayName: 'Autre' })
      .returning({ id: t.appUser.id })
    await kit.db.insert(t.firmMembership).values({
      userId: other?.id as string,
      adviserFirmId: firm?.id as string,
      role: 'adviser',
    })
    const elsewhere = await kit.as(other?.id as string, 'partner')
    for (const ask of [input, { ...input, email: alias('meme-personne-autre-adresse') }]) {
      expect(refusal(await createClient(kit.db, elsewhere, config, ask))).toEqual({
        ok: false,
        status: 400,
        error: 'invalid',
        fields: { client: 'cannot_create_here' },
      })
    }
  })

  it('is created once when the same client is asked twice at the same time', async () => {
    const adviser = await kit.adviser()
    const same = { ...input, entryMode: 'type' as const, birthDate: '1975-01-01' }
    const byEmail = await Promise.all(
      [1, 2, 3, 4].map(() =>
        createClient(kit.db, adviser, config, {
          ...same,
          email: alias('course'),
          lastName: 'Course',
        }),
      ),
    )
    const byName = await Promise.all(
      [1, 2, 3, 4].map((i) =>
        createClient(kit.db, adviser, config, {
          ...same,
          email: alias(`course-nom-${i}`),
          lastName: 'Course-Nom',
        }),
      ),
    )
    expect([byEmail, byName].map((all) => all.filter((o) => o.ok).length)).toEqual([1, 1])
  })

  it('shows its landing without an account, the address masked; an unknown token is a 404', async () => {
    const token = await tokenSentTo(email)
    const page = value(await landing(kit.db, config, token))
    expect([page.kind, page.state, page.email, page.name, page.message, page.byHouse]).toEqual([
      'client_by_adviser',
      'open',
      'd•••@example.test',
      'Inès Démonstration',
      'Bonjour, voici votre espace.',
      false,
    ])
    // INV-03: the client's civility, and the firm with its city.
    const [firm] = await kit.db
      .select({ name: t.organisation.legalName, address: t.organisation.address })
      .from(t.organisation)
      .where(
        eq(
          t.organisation.id,
          (await kit.rights(PEOPLE.adviser, 'partner')).firms[0]?.adviserFirmId as string,
        ),
      )
    expect([page.civility, page.firm]).toEqual([
      input.civility,
      { name: firm?.name, city: firm?.address?.city ?? null },
    ])
    // Another kind of link never carries an order's names.
    expect([page.position, page.subscription, page.administrators]).toEqual([null, null, null])
    expect(refusal(await landing(kit.db, config, 'x'.repeat(43)))).toMatchObject({ status: 404 })
  })

  it('gives the invited address its account and a code, and no one else', async () => {
    const token = await tokenSentTo(email)
    // Another address with the same token gets nothing, and the same answer.
    const other = alias('autre-personne')
    expect(await signInInvited(other, token)).toBe(null)
    expect(await userOf(other)).toBe(null)
    // Without the token, the invited address has no account yet.
    expect(
      await requestCode(kit.db, auth, {
        audience: 'investor',
        email: alias('jamais-invite'),
        ip: nextIp(),
      }),
    ).toEqual({ status: 'sent' })
    expect(await userOf(alias('jamais-invite'))).toBe(null)
    const w = await signInInvited(email, token)
    expect([w !== null, w ? (await grantsOf(w.rights.userId)).length : -1]).toEqual([true, 0])
  })

  it('is taken once by the invited person, who becomes the holder’s signatory', async () => {
    const token = await tokenSentTo(email)
    // A signed-in investor who is not the invited address cannot take it.
    expect(refusal(await accept(kit.db, await kit.client(), config, { token }))).toMatchObject({
      status: 404,
    })
    const w = (await signInInvited(email)) as Awaited<ReturnType<typeof signInInvited>>
    if (!w) throw new Error('no session')
    // A client's invitation names no subscription (#721 point 5).
    expect(value(await accept(kit.db, w, config, { token })).subscriptionId).toBe(null)
    const [holder] = await kit.db
      .select({ id: t.holder.id, personId: t.holder.personId })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.person.email, email))
    expect(await grantsOf(w.rights.userId)).toEqual([
      { scope: 'holder', role: 'signatory', holderId: holder?.id, groupId: null },
    ])
    expect(refusal(await accept(kit.db, w, config, { token }))).toMatchObject({ status: 409 })
    expect(value(await landing(kit.db, config, token)).state).toBe('taken')
    // A taken invitation is neither sent again nor revoked: its grants stay given once.
    const [row] = await kit.db
      .select({ id: t.invitation.id })
      .from(t.invitation)
      .where(eq(t.invitation.email, email))
    for (const action of ['resend', 'revoke'] as const) {
      expect(
        refusal(await manage(kit.db, await kit.adviser(), config, row?.id as string, action)),
      ).toMatchObject({ status: 409, current: 'taken' })
    }
    expect(value(await landing(kit.db, config, token)).state).toBe('taken')
  })

  it('stops at its end: an expired link shows expired, creates no account, and is not taken', async () => {
    const late = alias('client-en-retard')
    value(
      await createClient(kit.db, await kit.adviser(), config, {
        ...input,
        email: late,
        firstNames: 'Tardif',
        birthDate: null,
      }),
    )
    const token = await tokenSentTo(late)
    const after = new Date(Date.now() + 15 * 86_400_000)
    expect(value(await landing(kit.db, config, token, after)).state).toBe('expired')
    await requestCode(
      kit.db,
      { ...auth, now: () => after },
      {
        audience: 'investor',
        email: late,
        ip: nextIp(),
        invitation: token,
      },
    )
    expect(await userOf(late)).toBe(null)
    const w = await signInInvited(late, token)
    if (!w) throw new Error('no session')
    expect(refusal(await accept(kit.db, { ...w, now: after }, config, { token }))).toMatchObject({
      status: 409,
      current: 'expired',
    })
  })
})

describe('a company’s legal representative (PAR-26, D2 v177 state 14)', () => {
  it('is invited for the company by E2, and taking it, signs for the company as himself', async () => {
    const SP = seedId('holder', 'company-santerre-participations')
    const OLIVIER = seedId('person', 'client-olivier-santerre')
    const email = alias('olivier-pour-la-societe')
    const [before] = await kit.db
      .select({ email: t.person.email })
      .from(t.person)
      .where(eq(t.person.id, OLIVIER))
    const grants = await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(and(eq(t.accessGrant.holderId, SP), isNull(t.accessGrant.revokedAt)))
      .returning({ id: t.accessGrant.id })
    try {
      await kit.db.update(t.person).set({ email }).where(eq(t.person.id, OLIVIER))
      const adviser = await kit.adviser()
      const id = value(
        await atomically(kit.db, async (tx) =>
          ok(await inviteHolderIfNone(tx, adviser, config, SP, { message: null, locale: 'fr' })),
        ),
      )
      const [row] = await kit.db
        .select()
        .from(t.invitation)
        .where(eq(t.invitation.id, id as string))
      expect(row).toMatchObject({ email, holderId: SP, grantRole: 'signatory' })
      expect(row?.payload).toMatchObject({ personId: OLIVIER, role: 'legal_representative' })
      const token = await tokenSentTo(email)
      const w = await signInInvited(email, token)
      if (!w) throw new Error('no session')
      value(await accept(kit.db, w, config, { token }))
      expect(await grantsOf(w.rights.userId)).toEqual([
        { scope: 'holder', role: 'signatory', holderId: SP, groupId: null },
      ])
      const [account] = await kit.db
        .select({ personId: t.appUser.personId })
        .from(t.appUser)
        .where(eq(t.appUser.id, w.rights.userId))
      expect(account?.personId).toBe(OLIVIER)
    } finally {
      await kit.db
        .update(t.person)
        .set({ email: before?.email ?? null })
        .where(eq(t.person.id, OLIVIER))
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
    }
  })

  const SP = seedId('holder', 'company-santerre-participations')
  const OLIVIER = seedId('person', 'client-olivier-santerre')

  /**
   * Olivier Santerre at an address of his own, the company with nobody to sign in for it, no
   * account of his; everything put back after.
   */
  async function asRepresentative(email: string, run: () => Promise<void>) {
    const [before] = await kit.db
      .select({ email: t.person.email })
      .from(t.person)
      .where(eq(t.person.id, OLIVIER))
    const grants = await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(and(eq(t.accessGrant.holderId, SP), isNull(t.accessGrant.revokedAt)))
      .returning({ id: t.accessGrant.id })
    const accounts = await kit.db
      .update(t.appUser)
      .set({ disabledAt: new Date() })
      .where(and(eq(t.appUser.personId, OLIVIER), isNull(t.appUser.disabledAt)))
      .returning({ id: t.appUser.id })
    try {
      await kit.db.update(t.person).set({ email }).where(eq(t.person.id, OLIVIER))
      await run()
    } finally {
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: new Date() })
        .where(and(eq(t.invitation.holderId, SP), isNull(t.invitation.revokedAt)))
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: new Date() })
        .where(and(eq(t.appUser.email, email), isNull(t.appUser.disabledAt)))
      await kit.db
        .update(t.person)
        .set({ email: before?.email ?? null })
        .where(eq(t.person.id, OLIVIER))
      for (const a of accounts) {
        await kit.db.update(t.appUser).set({ disabledAt: null }).where(eq(t.appUser.id, a.id))
      }
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
    }
  }

  const inviteSP = async () => {
    const adviser = await kit.adviser()
    return value(
      await atomically(kit.db, async (tx) =>
        ok(await inviteHolderIfNone(tx, adviser, config, SP, { message: null, locale: 'fr' })),
      ),
    )
  }

  it('closes the company’s E2 once his address or his powers no longer stand, and sends none then', async () => {
    const email = alias('olivier-pouvoirs')
    await asRepresentative(email, async () => {
      const id = (await inviteSP()) as string
      const state = async () => {
        const [row] = await kit.db.select().from(t.invitation).where(eq(t.invitation.id, id))
        if (!row) throw new Error('no invitation')
        return invitationState(kit.db, row, new Date())
      }
      expect(await state()).toBe('open')
      // His address changed since (in his own space): the link to the old one no longer gives
      // the company, nor a second account for his person. Nothing sends it again, and it is
      // no longer one that stops a new one, to his address now.
      const moved = alias('olivier-ailleurs')
      await kit.db.update(t.person).set({ email: moved }).where(eq(t.person.id, OLIVIER))
      expect(await state()).toBe('closed')
      expect(await openInvitation(kit.db, SP, new Date())).toBe(null)
      const again = (await inviteSP()) as string
      const [second] = await kit.db
        .select({ email: t.invitation.email })
        .from(t.invitation)
        .where(eq(t.invitation.id, again))
      expect(second?.email).toBe(moved)
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: new Date() })
        .where(eq(t.invitation.id, again))
      await kit.db.update(t.person).set({ email }).where(eq(t.person.id, OLIVIER))
      expect(await state()).toBe('open')
      // His powers ended: the link closes, he no longer signs for it, and no new one goes.
      const [company] = await kit.db
        .select({ organisationId: t.holder.organisationId })
        .from(t.holder)
        .where(eq(t.holder.id, SP))
      const powers = and(
        eq(t.relationship.fromPersonId, OLIVIER),
        eq(t.relationship.toOrganisationId, company?.organisationId as string),
      )
      const links = await kit.db
        .select({ id: t.relationship.id, endsOn: t.relationship.endsOn })
        .from(t.relationship)
        .where(powers)
      try {
        await kit.db.update(t.relationship).set({ endsOn: '2020-01-01' }).where(powers)
        expect(await state()).toBe('closed')
        expect(await openInvitation(kit.db, SP, new Date())).toBe(null)
        expect(await signatoryOf(kit.db, SP, new Date())).toBe(null)
        expect(await inviteSP()).toBe(null)
      } finally {
        for (const l of links) {
          await kit.db
            .update(t.relationship)
            .set({ endsOn: l.endsOn })
            .where(eq(t.relationship.id, l.id))
        }
      }
    })
  })

  it('sends none while an account of his at another address holds his person', async () => {
    const email = alias('olivier-deux-comptes')
    await asRepresentative(email, async () => {
      const [other] = await kit.db
        .insert(t.appUser)
        .values({
          email: alias('olivier-son-compte'),
          personId: OLIVIER,
          audience: 'investor',
          displayName: 'Olivier Santerre',
        })
        .returning({ id: t.appUser.id })
      try {
        expect(await inviteSP()).toBe(null)
      } finally {
        await kit.db.delete(t.appUser).where(eq(t.appUser.id, other?.id as string))
      }
    })
  })

  it('goes to no institutional entity’s signatory: its team is the back office’s (BO-34)', async () => {
    const signer = await signatoryOf(kit.db, LP2_VIE, new Date())
    const [person] = await kit.db
      .select({ email: t.person.email })
      .from(t.person)
      .where(eq(t.person.id, signer?.personId as string))
    expect(person?.email).toBeTruthy()
    // Nobody signs in for it, as for a company of an adviser with no account.
    const grants = await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(and(eq(t.accessGrant.holderId, LP2_VIE), isNull(t.accessGrant.revokedAt)))
      .returning({ id: t.accessGrant.id })
    try {
      const adviser = await kit.adviser()
      const sent = value(
        await atomically(kit.db, async (tx) =>
          ok(
            await inviteHolderIfNone(tx, adviser, config, LP2_VIE, { message: null, locale: 'fr' }),
          ),
        ),
      )
      expect(sent).toBe(null)
    } finally {
      await kit.db
        .update(t.invitation)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(t.invitation.holderId, LP2_VIE),
            eq(t.invitation.kind, 'client_by_adviser'),
            isNull(t.invitation.revokedAt),
          ),
        )
      for (const g of grants) {
        await kit.db
          .update(t.accessGrant)
          .set({ revokedAt: null })
          .where(eq(t.accessGrant.id, g.id))
      }
    }
  })

  it('is refused by an account whose own person a holder rests on', async () => {
    const email = alias('olivier-en-usage')
    await asRepresentative(email, async () => {
      await inviteSP()
      const token = await tokenSentTo(email)
      const w = await signInInvited(email, token)
      if (!w) throw new Error('no session')
      // That account's person is another client's (a holder rests on it): it never gives way.
      const ANNE = seedId('person', 'client-anne-santerre')
      await kit.db
        .update(t.appUser)
        .set({ personId: ANNE })
        .where(eq(t.appUser.id, w.rights.userId))
      expect(await accept(kit.db, w, config, { token })).toMatchObject({ ok: false, status: 404 })
      const [account] = await kit.db
        .select({ personId: t.appUser.personId })
        .from(t.appUser)
        .where(eq(t.appUser.id, w.rights.userId))
      expect(account?.personId).toBe(ANNE)
      expect(await grantsOf(w.rights.userId)).toEqual([])
    })
  })
})

describe('an institutional start link (E3)', () => {
  it('lets the LP contact take the file: preparer and team administrator of a group without one', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    // A group with no administrator yet: whoever takes the file manages its team (#611).
    const group = await newGroup('Groupe Sans Administrateur')
    // An administrator whose right ended, and one whose right was withdrawn, are none.
    const gone = new Date(Date.now() - 86_400_000)
    await kit.db.insert(t.accessGrant).values([
      {
        userId: PEOPLE.sales,
        scope: 'client_group',
        clientGroupId: group,
        role: 'team_admin',
        startsAt: new Date('2025-01-01T00:00:00Z'),
        endsAt: gone,
      },
      {
        userId: PEOPLE.sales,
        scope: 'client_group',
        clientGroupId: group,
        role: 'team_admin',
        startsAt: new Date('2025-01-01T00:00:00Z'),
        revokedAt: gone,
      },
      // Nor one whose right starts tomorrow.
      {
        userId: PEOPLE.sales,
        scope: 'client_group',
        clientGroupId: group,
        role: 'team_admin',
        startsAt: new Date(Date.now() + 86_400_000),
      },
    ])
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
    )
    const contact = alias('contact-lp')
    // Without a contact, or without a name and a position (BO-23 `inst.contact`), no link and
    // no status change.
    expect(refusal(await act(kit.db, sales, sub.id, 'invite', {}))).toMatchObject({
      fields: { invitee: 'required' },
    })
    expect(
      refusal(
        await act(kit.db, sales, sub.id, 'invite', {
          invitee: { email: contact, name: '', position: '' },
          invitation: config,
        }),
      ),
    ).toMatchObject({ fields: { name: 'required', position: 'required' } })
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: {
          email: contact,
          name: 'Contact LP',
          position: 'Directeur financier',
          locale: 'en',
        },
        invitation: config,
      }),
    )
    const open = value(await landing(kit.db, config, await tokenSentTo(contact)))
    expect(open.byHouse).toBe(true)
    // INV-03 names the position, the group and the fund, and nothing else of the order.
    const [fund] = await kit.db
      .select({ name: t.fund.name })
      .from(t.fund)
      .where(eq(t.fund.id, SCALE_UP_IV))
    expect([open.position, open.subscription]).toEqual([
      'Directeur financier',
      { group: 'Groupe Sans Administrateur', fund: fund?.name },
    ])
    // No administrator in force: the grant that starts tomorrow is not one yet (#721 point 6).
    expect(open.administrators).toEqual([])
    const token = await tokenSentTo(contact)
    const w = await signInInvited(contact, token)
    if (!w) throw new Error('no session')
    expect(refusal(await accept(kit.db, w, config, { token, choice: 'take' }))).toMatchObject({
      fields: { name: 'required', position: 'required' },
    })
    // Each field's length is judged by `core`, never cut (#721 condition 2).
    expect(
      refusal(
        await accept(kit.db, w, config, {
          token,
          choice: 'take',
          name: 'N'.repeat(ANSWER_LIMITS.name + 1),
          position: 'P'.repeat(ANSWER_LIMITS.position + 1),
        }),
      ),
    ).toMatchObject({ status: 400, fields: { name: 'too_long', position: 'too_long' } })
    const taken = value(
      await accept(kit.db, w, config, {
        token,
        choice: 'take',
        name: 'Camille Contact',
        position: 'Directeur financier',
      }),
    )
    expect((await grantsOf(w.rights.userId)).map((g) => [g.scope, g.role, g.groupId])).toEqual([
      ['client_group', 'preparer', group],
      ['client_group', 'team_admin', group],
    ])
    expect(taken.roles).toEqual(['preparer', 'team_admin'])
    // The subscription the link was issued for (#721 point 5).
    expect(taken.subscriptionId).toBe(sub.id)
    // A spent link names nothing any more.
    const spent = value(await landing(kit.db, config, token))
    expect([spent.state, spent.position, spent.subscription, spent.administrators]).toEqual([
      'taken',
      null,
      null,
      null,
    ])
    // INV-03: the name the person gave is the account's, the position is on the timeline.
    const [me] = await kit.db
      .select({ name: t.appUser.displayName, locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    // The account speaks the invitation's language.
    expect(me?.locale).toBe('en')
    const [event] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'invitation.accepted'),
          eq(t.timelineEvent.actorUserId, w.rights.userId),
        ),
      )
    expect([me?.name, (event?.after as { position?: string })?.position]).toEqual([
      'Camille Contact',
      'Directeur financier',
    ])
    expect((event?.after as { roles?: string[] })?.roles).toEqual(['preparer', 'team_admin'])
  })

  it('names neither the position nor the order on a start link expired or revoked (#721)', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const ended: string[] = []
    for (const who of ['lien-expire', 'lien-retire']) {
      const sub = value(
        await createInstitutional(kit.db, sales, { clientGroupId: GROUP, fundId: SCALE_UP_IV }),
      )
      value(
        await act(kit.db, sales, sub.id, 'invite', {
          invitee: { email: alias(who), name: 'Contact', position: 'Directeur financier' },
          invitation: config,
        }),
      )
      ended.push(await tokenSentTo(alias(who)))
    }
    const [expiring, revoked] = ended as [string, string]
    // Open, it names them; past its days, it names nothing.
    expect(value(await landing(kit.db, config, expiring)).position).toBe('Directeur financier')
    const later = new Date(Date.now() + 40 * 86_400_000)
    const expired = value(await landing(kit.db, config, expiring, later))
    expect([expired.state, expired.position, expired.subscription, expired.administrators]).toEqual(
      ['expired', null, null, null],
    )
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: new Date() })
      .where(eq(t.invitation.tokenHash, digest(config.secret, 'invitation', revoked)))
    const gone = value(await landing(kit.db, config, revoked))
    expect([gone.state, gone.position, gone.subscription, gone.administrators]).toEqual([
      'revoked',
      null,
      null,
      null,
    ])
  })

  it("names the team's administrators on an open start link, oldest first (#721 point 6)", async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    // LP 2's group has one administrator in force (the seed's).
    const [seeded] = await kit.db
      .select({
        userId: t.appUser.id,
        email: t.appUser.email,
        name: t.appUser.displayName,
        civility: t.person.civility,
      })
      .from(t.accessGrant)
      .innerJoin(t.appUser, eq(t.appUser.id, t.accessGrant.userId))
      .leftJoin(t.person, eq(t.person.id, t.appUser.personId))
      .where(
        and(
          eq(t.accessGrant.clientGroupId, GROUP),
          eq(t.accessGrant.role, 'team_admin'),
          isNull(t.accessGrant.revokedAt),
        ),
      )
    if (!seeded) throw new Error('no administrator in the seed')
    const linkTo = async (email: string) => {
      const sub = value(
        await createInstitutional(kit.db, sales, { clientGroupId: GROUP, fundId: SCALE_UP_IV }),
      )
      value(
        await act(kit.db, sales, sub.id, 'invite', {
          invitee: { email, name: 'Contact', position: 'Trésorier' },
          invitation: config,
        }),
      )
      return tokenSentTo(email)
    }
    const other = await linkTo(alias('contact-autre-administrateur'))
    const one = { name: seeded.name, civility: seeded.civility ?? null }
    // Another person administers: named, never their address or account.
    expect(value(await landing(kit.db, config, other)).administrators).toEqual([
      { ...one, you: false },
    ])
    // The invited person administers: `you`, read from the token's address.
    const own = await linkTo(seeded.email)
    expect(value(await landing(kit.db, config, own)).administrators).toEqual([
      { ...one, you: true },
    ])
    // Two: the later grant after the first.
    const second = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: PEOPLE.client,
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'team_admin',
        // In the past, as the read compares it with the clock in milliseconds.
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    const [viewer] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    const two = value(await landing(kit.db, config, other)).administrators
    expect(two?.map((a) => [a.name, a.you])).toEqual([
      [seeded.name, false],
      [viewer?.name, false],
    ])
    // A revoked grant is not listed.
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.id, second[0]?.id as string))
    expect(value(await landing(kit.db, config, other)).administrators).toEqual([
      { ...one, you: false },
    ])
    // Another role on the group, in force, is not an administrator: never named.
    const preparer = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: PEOPLE.client,
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'preparer',
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    expect(value(await landing(kit.db, config, other)).administrators).toEqual([
      { ...one, you: false },
    ])
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.id, preparer[0]?.id as string))
    // One person with two grants in force is one administrator.
    const twice = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: seeded.userId,
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'team_admin',
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    expect(value(await landing(kit.db, config, other)).administrators).toEqual([
      { ...one, you: false },
    ])
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.id, twice[0]?.id as string))
    // A colleague's link on the group (E4) names nobody: start links only.
    const colleague = alias('collegue-sans-administrateurs')
    value(
      await inviteMember(kit.db, await kit.as(user('lp2-admin'), 'investor'), config, {
        email: colleague,
        name: 'Collègue',
        role: 'preparer',
        clientGroupId: GROUP,
      }),
    )
    const e4 = value(await landing(kit.db, config, await tokenSentTo(colleague)))
    expect([e4.kind, e4.state, e4.administrators]).toEqual([
      'colleague_by_team_admin',
      'open',
      null,
    ])
  })

  it('makes whoever takes the file of a team that has an administrator its preparer only (#611)', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    // LP 2's group has its administrator since 02/06/2025 (the seed's).
    const admins = async () =>
      (
        await kit.db
          .select({ userId: t.accessGrant.userId })
          .from(t.accessGrant)
          .where(
            and(
              eq(t.accessGrant.clientGroupId, GROUP),
              eq(t.accessGrant.role, 'team_admin'),
              isNull(t.accessGrant.revokedAt),
            ),
          )
      ).map((g) => g.userId)
    const before = await admins()
    expect(before).toHaveLength(1)
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: GROUP, fundId: SCALE_UP_IV }),
    )
    const contact = alias('contact-equipe-administree')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: contact, name: 'Contact', position: 'Trésorier' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(contact)
    const w = await signInInvited(contact, token)
    if (!w) throw new Error('no session')
    const taken = value(
      await accept(kit.db, w, config, { token, choice: 'take', name: 'C', position: 'Trésorier' }),
    )
    expect(taken.roles).toEqual(['preparer'])
    expect((await grantsOf(w.rights.userId)).map((g) => g.role)).toEqual(['preparer'])
    expect(await admins()).toEqual(before)
    const [event] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'invitation.accepted'),
          eq(t.timelineEvent.actorUserId, w.rights.userId),
        ),
      )
    expect((event?.after as { roles?: string[] })?.roles).toEqual(['preparer'])
  })

  it('waits on the group: an administrator named while the file is being taken stays the only one', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const group = await newGroup('Groupe Nommé Pendant')
    const email = alias('preneur-attendu')
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
    )
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email, name: 'Preneur', position: 'DAF' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(email)
    const w = await signInInvited(email, token)
    if (!w) throw new Error('no session')
    // Another connection holds the group's row, as a taker that has not yet written its grant.
    const other = await kit.db.$client.connect()
    let taken: Awaited<ReturnType<typeof accept>> | null = null
    try {
      await other.query('BEGIN')
      await other.query('SELECT id FROM app.organisation WHERE id = $1 FOR NO KEY UPDATE', [group])
      const pending = accept(kit.db, w, config, {
        token,
        choice: 'take',
        name: 'P',
        position: 'DAF',
      }).then((a) => {
        taken = a
        return a
      })
      // Until the taker waits on that row, or is done without waiting.
      for (let i = 0; i < 200 && !taken; i++) {
        const { rows } = await other.query(
          "SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()",
        )
        if ((rows[0] as { n: number }).n > 0) break
        await new Promise((r) => setTimeout(r, 25))
      }
      // That other taker becomes administrator, then lets go.
      await other.query(
        "INSERT INTO app.access_grant (user_id, scope, client_group_id, role, starts_at) VALUES ($1, 'client_group', $2, 'team_admin', '2025-01-01')",
        [PEOPLE.sales, group],
      )
      await other.query('COMMIT')
      await pending
    } finally {
      other.release()
    }
    expect(value(taken as unknown as Awaited<ReturnType<typeof accept>>).roles).toEqual([
      'preparer',
    ])
  })

  it('makes the colleague a file was handed to administrator of a team without one; a viewer is none', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const group = await newGroup('Groupe Passé Dedans')
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
    )
    const first = alias('premier-dedans')
    const colleague = alias('collegue-dedans')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: first, name: 'Premier', position: 'Assistant' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(first)
    const w = await signInInvited(first, token)
    if (!w) throw new Error('no session')
    const handed = value(
      await accept(kit.db, w, config, {
        token,
        choice: 'hand_over',
        name: 'Premier',
        position: 'Assistant',
        handover: { email: colleague, name: 'Collègue' },
      }),
    )
    // The first recipient keeps a viewer grant on the group: no administrator.
    expect(handed.roles).toEqual(['viewer'])
    const next = await tokenSentTo(colleague)
    const c = await signInInvited(colleague, next)
    if (!c) throw new Error('no session')
    expect(
      value(
        await accept(kit.db, c, config, {
          token: next,
          choice: 'take',
          name: 'C',
          position: 'DAF',
        }),
      ).roles,
    ).toEqual(['preparer', 'team_admin'])
  })

  it('names the person the start link was handed to, to the group only, until taken (#721 point 17)', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const group = await newGroup('Groupe Passé En Attente')
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
    )
    const first = alias('premier-attente')
    const colleague = alias('collegue-attente')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: first, name: 'Premier', position: 'Assistant' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(first)
    const w = await signInInvited(first, token)
    if (!w) throw new Error('no session')
    value(
      await accept(kit.db, w, config, {
        token,
        choice: 'hand_over',
        name: 'Premier',
        position: 'Assistant',
        handover: { email: colleague, name: '  Camille Collègue ' },
      }),
    )
    const expectedBy = async (userId: string) =>
      value(
        await getTunnel(
          kit.db,
          await loadRights(kit.db, { sessionId: 't', userId, audience: 'investor' }),
          sub.id,
        ),
      ).expected
    const namesFor = async (userId: string) => {
      const e = await expectedBy(userId)
      return e.party === 'colleague' && e.phase === 'vehicle' ? e.names : null
    }
    // Before acceptance: the typed name, trimmed, and nothing else of the invitation.
    expect(await namesFor(w.rights.userId)).toEqual(['Camille Collègue'])
    expect(JSON.stringify(await expectedBy(w.rights.userId)).includes(colleague)).toBe(false)
    // An outside adviser on this subscription is no member of the group: nobody named.
    const outsider = user('client-1')
    const [outside] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: outsider,
        scope: 'subscription',
        subscriptionId: sub.id,
        role: 'viewer',
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    expect(await namesFor(outsider)).toEqual([])
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.id, outside?.id as string))
    // Withdrawn, then expired: nobody, and the card hides again.
    const [handover] = await kit.db
      .select()
      .from(t.invitation)
      .where(and(eq(t.invitation.subscriptionId, sub.id), isNull(t.invitation.acceptedAt)))
    if (!handover) throw new Error('no hand-over')
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: new Date() })
      .where(eq(t.invitation.id, handover.id))
    expect(await namesFor(w.rights.userId)).toEqual([])
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: null, expiresAt: new Date(Date.now() - 1000) })
      .where(eq(t.invitation.id, handover.id))
    expect(await namesFor(w.rights.userId)).toEqual([])
    await kit.db
      .update(t.invitation)
      .set({ expiresAt: handover.expiresAt })
      .where(eq(t.invitation.id, handover.id))
    expect(await namesFor(w.rights.userId)).toEqual(['Camille Collègue'])
    // A newer open start link of sales's own (no `handedOverBy`) names nobody; a newer hand-over
    // wins over the older one.
    const later = (name: string, payload: Record<string, unknown>) => ({
      kind: 'lp_by_sales' as const,
      email: alias(`plus-tard-${randomUUID()}`),
      tokenHash: randomUUID(),
      invitedBy: w.rights.userId,
      clientGroupId: group,
      subscriptionId: sub.id,
      payload: { name, ...payload },
      expiresAt: handover.expiresAt,
      createdAt: new Date(Date.now() + 1000),
    })
    const [own] = await kit.db
      .insert(t.invitation)
      .values(later('Contact Commercial', {}))
      .returning({ id: t.invitation.id })
    expect(await namesFor(w.rights.userId)).toEqual(['Camille Collègue'])
    const [newer] = await kit.db
      .insert(t.invitation)
      .values(later('Dominique Récente', { handedOverBy: w.rights.userId }))
      .returning({ id: t.invitation.id })
    expect(await namesFor(w.rights.userId)).toEqual(['Dominique Récente'])
    await kit.db
      .delete(t.invitation)
      .where(inArray(t.invitation.id, [own?.id as string, newer?.id as string]))
    // After acceptance: the account's name from the team, once.
    const next = await tokenSentTo(colleague)
    const c = await signInInvited(colleague, next)
    if (!c) throw new Error('no session')
    value(
      await accept(kit.db, c, config, {
        token: next,
        choice: 'take',
        name: 'Camille C.',
        position: 'DAF',
      }),
    )
    expect(await namesFor(w.rights.userId)).toEqual(['Camille C.'])
  })

  it('counts an administrator whose request was stamped a moment after the next taker’s', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const group = await newGroup('Groupe Horodaté')
    const sessions = []
    for (const email of ['taker-tot', 'taker-tard'].map(alias)) {
      const sub = value(
        await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
      )
      value(
        await act(kit.db, sales, sub.id, 'invite', {
          invitee: { email, name: 'Preneur', position: 'DAF' },
          invitation: config,
        }),
      )
      const token = await tokenSentTo(email)
      const w = await signInInvited(email, token)
      if (!w) throw new Error('no session')
      sessions.push({ w, token })
    }
    const [early, late] = sessions as [(typeof sessions)[0], (typeof sessions)[0]]
    // Two requests of a moment ago, a minute apart.
    const at = new Date(Date.now() - 120_000)
    const take = (s: typeof early, now: Date) =>
      accept(kit.db, { ...s.w, now }, config, {
        token: s.token,
        choice: 'take',
        name: 'P',
        position: 'DAF',
      })
    // The later request is served first (it got the locks first), then the earlier one.
    expect(value(await take(late, new Date(at.getTime() + 60_000))).roles).toEqual([
      'preparer',
      'team_admin',
    ])
    expect(value(await take(early, at)).roles).toEqual(['preparer'])
  })

  it('makes one administrator only when several people take the files of a team without one at once', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const group = await newGroup('Groupe Pris Deux Fois')
    const people = ['premier', 'deuxieme', 'troisieme', 'quatrieme', 'cinquieme'].map((p) =>
      alias(`${p}-preneur`),
    )
    const sessions = []
    for (const email of people) {
      const sub = value(
        await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
      )
      value(
        await act(kit.db, sales, sub.id, 'invite', {
          invitee: { email, name: 'Preneur', position: 'DAF' },
          invitation: config,
        }),
      )
      const token = await tokenSentTo(email)
      const w = await signInInvited(email, token)
      if (!w) throw new Error('no session')
      sessions.push({ w, token })
    }
    const answers = await Promise.all(
      sessions.map(({ w, token }) =>
        accept(kit.db, w, config, { token, choice: 'take', name: 'P', position: 'DAF' }),
      ),
    )
    const roles = answers.map((a) => value(a).roles)
    expect(roles.filter((r) => r.includes('team_admin'))).toEqual([['preparer', 'team_admin']])
    expect(roles.filter((r) => r.length === 1)).toHaveLength(people.length - 1)
  })

  it('stops once its subscription moved on: the team chose the vehicle, the start link is closed', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: GROUP, fundId: SCALE_UP_IV }),
    )
    const contact = alias('contact-devance')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: contact, name: 'Devancé', position: 'DAF' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(contact)
    // A preparer of the group already at work chooses the vehicle before the contact came.
    const [preparer] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: user('lp2-admin'),
        scope: 'client_group',
        clientGroupId: GROUP,
        role: 'preparer',
        startsAt: new Date(),
      })
      .returning({ id: t.accessGrant.id })
    try {
      value(
        await act(kit.db, await kit.as(user('lp2-admin'), 'investor'), sub.id, 'select_vehicle', {
          holderId: LP2_VIE,
          shareClassId: shareClassId('onevest-scale-up-fund-iv', 'I'),
        }),
      )
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, preparer?.id as string))
    }
    expect(value(await landing(kit.db, config, token)).state).toBe('closed')
    expect(await signInInvited(contact, token)).toBe(null)
    expect(await userOf(contact)).toBe(null)
  })

  it('stops once its subscription no longer awaits it: cancelled, the link is closed', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: GROUP, fundId: SCALE_UP_IV }),
    )
    const contact = alias('contact-annule')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: contact, name: 'Annulé', position: 'DAF' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(contact)
    // An outside adviser invited on it, too, closes with it.
    const adviserOf = alias('conseil-annule')
    value(
      await inviteMember(kit.db, await kit.as(user('lp2-admin'), 'investor'), config, {
        email: adviserOf,
        name: 'Conseil',
        role: 'preparer',
        subscriptionId: sub.id,
        outside: true,
        endsOn: '2099-12-31',
      }),
    )
    value(
      await act(kit.db, await kit.middle(), sub.id, 'cancel', {
        reason: 'Test',
        sharedReason: 'Annulée à sa demande.',
      }),
    )
    expect(value(await landing(kit.db, config, token)).state).toBe('closed')
    expect(value(await landing(kit.db, config, await tokenSentTo(adviserOf))).state).toBe('closed')
    expect(await signInInvited(contact, token)).toBe(null)
    expect(await userOf(contact)).toBe(null)
  })

  it('hands over to a colleague: the first recipient keeps a viewer grant, the colleague takes the file', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: GROUP, fundId: SCALE_UP_IV }),
    )
    const first = alias('premier-destinataire')
    const colleague = alias('collegue-interne')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: first, name: 'Premier', position: 'Assistant', locale: 'en' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(first)
    const w = await signInInvited(first, token)
    if (!w) throw new Error('no session')
    const base = { token, choice: 'hand_over' as const, name: 'Premier', position: 'Assistant' }
    // A hand-over outside the demo mailbox writes nothing: no invitation, no e-mail.
    expect(
      refusal(
        await accept(kit.db, w, config, {
          ...base,
          handover: { email: 'avocat@example.org', name: 'Avocat' },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { 'handover.email': 'outside_demo_mailbox' } })
    const [stray] = await kit.db
      .select({ id: t.invitation.id })
      .from(t.invitation)
      .where(eq(t.invitation.email, 'avocat@example.org'))
    expect(stray).toBe(undefined)
    // A message or a name too long for the answer is refused, the field named, never cut.
    expect(
      refusal(
        await accept(kit.db, w, config, {
          ...base,
          handover: {
            email: colleague,
            name: 'C'.repeat(ANSWER_LIMITS.name + 1),
            message: 'm'.repeat(ANSWER_LIMITS.message + 1),
          },
        }),
      ),
    ).toMatchObject({
      status: 400,
      fields: { 'handover.name': 'too_long', 'handover.message': 'too_long' },
    })
    const handed = value(
      await accept(kit.db, w, config, {
        ...base,
        handover: {
          email: colleague,
          name: 'Collègue',
          message: 'm'.repeat(ANSWER_LIMITS.message),
        },
      }),
    )
    expect(handed.subscriptionId).toBe(sub.id)
    expect([
      handed.handedOverTo !== null,
      (await grantsOf(w.rights.userId)).map((g) => g.role),
    ]).toEqual([true, ['viewer']])
    // The link handed over keeps the language of the first.
    const [mail] = await kit.db
      .select({ params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, colleague))
    expect(mail?.params.locale).toBe('en')
    const next = await tokenSentTo(colleague)
    const c = await signInInvited(colleague, next)
    if (!c) throw new Error('no session')
    value(
      await accept(kit.db, c, config, { token: next, choice: 'take', name: 'C', position: 'DAF' }),
    )
    // LP 2's team has its administrator: the colleague prepares (#611).
    expect((await grantsOf(c.rights.userId)).map((g) => g.role)).toEqual(['preparer'])
    expect(value(await landing(kit.db, config, token)).state).toBe('taken')
  })

  it('hands over to an outside adviser: one subscription, preparer until a date; the first recipient keeps the team', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    // A team with no administrator yet: the first recipient becomes it (#611).
    const group = await newGroup('Groupe Passé Dehors')
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
    )
    const first = alias('premier-externe')
    const lawyer = alias('avocat-externe')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: first, name: 'Premier', position: 'Assistant' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(first)
    const w = await signInInvited(first, token)
    if (!w) throw new Error('no session')
    const base = { token, choice: 'hand_over' as const, name: 'Premier', position: 'Assistant' }
    // An outside adviser's right has an end date (INV-72).
    expect(
      refusal(
        await accept(kit.db, w, config, {
          ...base,
          handover: { email: lawyer, name: 'Avocat', outside: true },
        }),
      ),
    ).toMatchObject({ fields: { 'handover.endsOn': 'required' } })
    // A date that does not exist is no end.
    for (const endsOn of ['2099-13-01', '2099-02-31']) {
      expect(
        refusal(
          await accept(kit.db, w, config, {
            ...base,
            handover: { email: lawyer, name: 'Avocat', outside: true, endsOn },
          }),
        ),
      ).toMatchObject({ fields: { 'handover.endsOn': 'required' } })
    }
    value(
      await accept(kit.db, w, config, {
        ...base,
        handover: { email: lawyer, name: 'Avocat', outside: true, endsOn: '2099-12-31' },
      }),
    )
    expect((await grantsOf(w.rights.userId)).map((g) => [g.scope, g.role])).toEqual([
      ['client_group', 'team_admin'],
      ['client_group', 'viewer'],
    ])
    const next = await tokenSentTo(lawyer)
    const l = await signInInvited(lawyer, next)
    if (!l) throw new Error('no session')
    const take = { token: next, name: 'Avocat', position: 'Conseil' }
    // An outside adviser takes the file; they never pass it on.
    expect(
      refusal(
        await accept(kit.db, l, config, {
          ...take,
          choice: 'hand_over',
          handover: { email: alias('tiers'), name: 'Tiers' },
        }),
      ),
    ).toMatchObject({ fields: { choice: 'outside_takes' } })
    value(await accept(kit.db, l, config, { ...take, choice: 'take' }))
    const grants = await kit.db
      .select()
      .from(t.accessGrant)
      .where(eq(t.accessGrant.userId, l.rights.userId))
    expect(grants.map((g) => [g.scope, g.role, g.subscriptionId, g.endsAt?.toISOString()])).toEqual(
      [['subscription', 'preparer', sub.id, '2100-01-01T00:00:00.000Z']],
    )
    // So the lawyer manages no team: inviting someone else on the group is refused.
    const rights = await loadRights(kit.db, {
      sessionId: 'test',
      userId: l.rights.userId,
      audience: 'investor',
    })
    const refused = refusal(
      await inviteMember(kit.db, writer(rights), config, {
        email: alias('ami-de-l-avocat'),
        name: 'Ami',
        role: 'viewer',
        clientGroupId: group,
      }),
    )
    expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
  })

  it('makes no second administrator when the first recipient hands over to an outside adviser (#611)', async () => {
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    // Groupe Montclar's team has Hugues Montclar as administrator since 12/06/2025 (D1 v252).
    const group = seedId('organisation', 'montclar-group')
    const admins = async () =>
      (
        await kit.db
          .select({ userId: t.accessGrant.userId })
          .from(t.accessGrant)
          .where(
            and(
              eq(t.accessGrant.clientGroupId, group),
              eq(t.accessGrant.role, 'team_admin'),
              isNull(t.accessGrant.revokedAt),
            ),
          )
      ).map((g) => g.userId)
    expect(await admins()).toEqual([seedId('user', 'montclar-hugues')])
    const sub = value(
      await createInstitutional(kit.db, sales, { clientGroupId: group, fundId: SCALE_UP_IV }),
    )
    const first = alias('preparateur-montclar')
    value(
      await act(kit.db, sales, sub.id, 'invite', {
        invitee: { email: first, name: 'Paul Estève', position: 'Directeur administratif' },
        invitation: config,
      }),
    )
    const token = await tokenSentTo(first)
    const w = await signInInvited(first, token)
    if (!w) throw new Error('no session')
    const handed = value(
      await accept(kit.db, w, config, {
        token,
        choice: 'hand_over',
        name: 'Paul Estève',
        position: 'Directeur administratif',
        handover: {
          email: alias('conseil-montclar'),
          name: 'Conseil',
          outside: true,
          endsOn: '2099-12-31',
        },
      }),
    )
    expect(handed.roles).toEqual(['viewer'])
    expect((await grantsOf(w.rights.userId)).map((g) => g.role)).toEqual(['viewer'])
    expect(await admins()).toEqual([seedId('user', 'montclar-hugues')])
  })
})

describe('a team’s colleague (E4)', () => {
  it('is invited by the LP’s team administrator, on the group, an entity or one subscription', async () => {
    const admin = await kit.as(user('lp2-admin'), 'investor')
    const email = alias('collegue-lp')
    const sent = value(
      await inviteMember(kit.db, admin, config, {
        email,
        name: 'Collègue',
        role: 'preparer',
        clientGroupId: GROUP,
      }),
    )
    // The sender reads the invitation without its token's digest or its payload.
    expect([sent.kind, 'tokenHash' in sent, 'payload' in sent]).toEqual([
      'colleague_by_team_admin',
      false,
      false,
    ])
    // One subscription is read or prepared, never signed.
    const [sub] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.clientGroupId, GROUP))
      .limit(1)
    expect(
      refusal(
        await inviteMember(kit.db, admin, config, {
          email: alias('signataire-externe'),
          name: 'X',
          role: 'signatory',
          subscriptionId: sub?.id,
        }),
      ),
    ).toMatchObject({ fields: { role: 'not_on_subscription' } })
    // An outside adviser: one subscription, until a date (BO-34 rule 1, INV-72).
    const outside = { email: alias('externe'), name: 'E', role: 'preparer' as const, outside: true }
    expect(
      refusal(await inviteMember(kit.db, admin, config, { ...outside, clientGroupId: GROUP })),
    ).toMatchObject({ fields: { scope: 'outside_on_one_subscription' } })
    expect(
      refusal(await inviteMember(kit.db, admin, config, { ...outside, subscriptionId: sub?.id })),
    ).toMatchObject({ fields: { endsOn: 'required' } })
    value(
      await inviteMember(kit.db, admin, config, {
        ...outside,
        subscriptionId: sub?.id,
        endsOn: '2027-06-30',
      }),
    )
    // A colleague's link on one subscription never names the order: an LP start link alone does.
    const onOneToken = await tokenSentTo(outside.email)
    const onOne = value(await landing(kit.db, config, onOneToken))
    expect([onOne.state, onOne.position, onOne.subscription]).toEqual(['open', null, null])
    // Taken, it names no subscription either (#721 point 5: an LP start link alone does).
    const adviserSession = await signInInvited(outside.email, onOneToken)
    if (!adviserSession) throw new Error('no session')
    expect(
      value(await accept(kit.db, adviserSession, config, { token: onOneToken })).subscriptionId,
    ).toBe(null)
    expect(
      refusal(
        await inviteMember(kit.db, admin, config, {
          ...outside,
          outside: false,
          subscriptionId: sub?.id,
        }),
      ),
    ).toMatchObject({ fields: { scope: 'one_subscription_for_outside' } })
    // Nobody invites themselves into a wider right.
    const [me] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, user('lp2-admin')))
    expect(
      refusal(
        await inviteMember(kit.db, admin, config, {
          email: me?.email as string,
          name: 'Moi',
          role: 'preparer',
          clientGroupId: GROUP,
        }),
      ),
    ).toMatchObject({ fields: { email: 'yourself' } })
    // A retail client and an adviser manage no LP team.
    for (const who of [kit.client, kit.adviser]) {
      const refused = refusal(
        await inviteMember(kit.db, await who(), config, {
          email: alias('y'),
          name: 'Y',
          role: 'viewer',
          clientGroupId: GROUP,
        }),
      )
      expect(refused !== 'ok' && [403, 404].includes(refused.status)).toBe(true)
    }
    const token = await tokenSentTo(email)
    const w = await signInInvited(email, token)
    if (!w) throw new Error('no session')
    value(await accept(kit.db, w, config, { token }))
    expect((await grantsOf(w.rights.userId)).map((g) => [g.scope, g.role])).toEqual([
      ['client_group', 'preparer'],
    ])
  })

  it('is sent again with a new link, which ends the old one, or revoked, by whoever may send it', async () => {
    const admin = await kit.as(user('lp2-admin'), 'investor')
    const email = alias('collegue-relance')
    const first = value(
      await inviteMember(kit.db, admin, config, {
        email,
        name: 'R',
        role: 'viewer',
        clientGroupId: GROUP,
        locale: 'en',
      }),
    )
    const oldToken = await tokenSentTo(email)
    const refused = refusal(await manage(kit.db, await kit.client(), config, first.id, 'revoke'))
    expect(refused !== 'ok' && refused.status === 404).toBe(true)
    const again = value(await manage(kit.db, await kit.middle(), config, first.id, 'resend'))
    const newToken = await tokenSentTo(email)
    expect([
      again.id !== first.id,
      newToken !== oldToken,
      value(await landing(kit.db, config, oldToken)).state,
    ]).toEqual([true, true, 'revoked'])
    // Sent again in the language it was first sent in.
    const locales = await kit.db
      .select({ locale: sql<string>`${t.outboxMessage.params}->>'locale'` })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, email))
    expect(locales.map((l) => l.locale)).toEqual(['en', 'en'])
    value(await manage(kit.db, admin, config, again.id, 'revoke'))
    // A revoked link creates no account.
    expect(await signInInvited(email, newToken)).toBe(null)
    expect(await userOf(email)).toBe(null)
  })
})

describe('a signatory and a change by 1vest (BO-34 rules 2 and 3)', () => {
  /** A person of the entity, with or without powers compliance accepted. */
  async function personOfLp2(powers: 'validated' | 'proposed' | null, email: string) {
    const [p] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Signataire', lastName: 'Démonstration', email })
      .returning({ id: t.person.id })
    if (powers) {
      await kit.db.insert(t.relationship).values({
        fromPersonId: p?.id,
        toOrganisationId: seedId('organisation', 'lp2-vie'),
        type: 'authorised_signatory',
        status: powers,
        validatedBy: PEOPLE.compliance,
        validatedAt: new Date(),
      })
    }
    return p?.id as string
  }

  it('grants the signatory role on an entity only, to a person whose powers were accepted', async () => {
    const admin = await kit.as(user('lp2-admin'), 'investor')
    const ask = { email: alias('signataire'), name: 'S', role: 'signatory' as const }
    expect(
      refusal(await inviteMember(kit.db, admin, config, { ...ask, clientGroupId: GROUP })),
    ).toMatchObject({ fields: { role: 'not_on_client_group' } })
    expect(
      refusal(await inviteMember(kit.db, admin, config, { ...ask, holderId: LP2_VIE })),
    ).toMatchObject({ fields: { personId: 'required' } })
    // No powers, or powers compliance has not accepted yet.
    for (const powers of [null, 'proposed'] as const) {
      const personId = await personOfLp2(powers, ask.email)
      expect(
        refusal(await inviteMember(kit.db, admin, config, { ...ask, holderId: LP2_VIE, personId })),
      ).toMatchObject({ fields: { personId: 'powers_not_accepted' } })
    }
    // Powers that ended are no powers.
    const ended = await personOfLp2('validated', alias('pouvoirs-echus'))
    await kit.db
      .update(t.relationship)
      .set({ endsOn: '2020-01-01' })
      .where(eq(t.relationship.fromPersonId, ended))
    expect(
      refusal(
        await inviteMember(kit.db, admin, config, {
          ...ask,
          email: alias('pouvoirs-echus'),
          holderId: LP2_VIE,
          personId: ended,
        }),
      ),
    ).toMatchObject({ fields: { personId: 'powers_not_accepted' } })
    // Powers are the person's own: not lent to another address, nor to a second account.
    const elsewhere = await personOfLp2('validated', alias('autre-adresse'))
    const seeded = seedId('person', 'lp2-signatory-1')
    // A person whose powers stand, at this address, but already held by another account.
    const twice = await personOfLp2('validated', alias('deux-comptes'))
    await kit.db.insert(t.appUser).values({
      email: alias('deux-comptes-autre'),
      audience: 'investor',
      displayName: 'Autre compte',
      personId: twice,
    })
    expect(
      refusal(
        await inviteMember(kit.db, admin, config, {
          ...ask,
          email: alias('deux-comptes'),
          holderId: LP2_VIE,
          personId: twice,
        }),
      ),
    ).toMatchObject({ fields: { personId: 'not_this_person' } })
    for (const personId of [elsewhere, seeded]) {
      expect(
        refusal(await inviteMember(kit.db, admin, config, { ...ask, holderId: LP2_VIE, personId })),
      ).toMatchObject({ fields: { personId: 'not_this_person' } })
    }
    // Another LP's entity answers the same whatever the person: its powers are not probed.
    const lp3 = seedId('holder', 'lp3-entity')
    const answers = []
    const noPowersAt3 = await personOfLp2(null, alias('sans-pouvoir-lp3'))
    for (const personId of [seedId('person', 'lp3-contact'), noPowersAt3]) {
      answers.push(
        refusal(await inviteMember(kit.db, admin, config, { ...ask, holderId: lp3, personId })),
      )
    }
    expect([answers[0], answers[1]]).toEqual([
      { ok: false, status: 404 },
      { ok: false, status: 404 },
    ])
    const withPowers = await personOfLp2('validated', ask.email)
    value(
      await inviteMember(kit.db, admin, config, {
        ...ask,
        holderId: LP2_VIE,
        personId: withPowers,
      }),
    )
    const token = await tokenSentTo(ask.email)
    const w = await signInInvited(ask.email, token)
    if (!w) throw new Error('no session')
    // Powers that end before the take close the invitation; once current again, it is taken.
    const powers = eq(t.relationship.fromPersonId, withPowers)
    await kit.db.update(t.relationship).set({ endsOn: '2020-01-01' }).where(powers)
    expect(refusal(await accept(kit.db, w, config, { token }))).toMatchObject({
      status: 409,
      current: 'closed',
    })
    await kit.db.update(t.relationship).set({ endsOn: null }).where(powers)
    value(await accept(kit.db, w, config, { token }))
    const [me] = await kit.db
      .select({ personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    expect([me?.personId, (await grantsOf(w.rights.userId)).map((g) => [g.scope, g.role])]).toEqual(
      [withPowers, [['holder', 'signatory']]],
    )
  })

  it('needs, from 1vest, a reason and the LP’s written request, and tells the LP’s team administrators', async () => {
    const middle = await kit.middle()
    const ask = {
      email: alias('admin-par-onevest'),
      name: 'A',
      role: 'team_admin' as const,
      clientGroupId: GROUP,
    }
    expect(refusal(await inviteMember(kit.db, middle, config, ask))).toMatchObject({
      fields: { reason: 'required' },
    })
    expect(
      refusal(await inviteMember(kit.db, middle, config, { ...ask, reason: 'Départ' })),
    ).toMatchObject({ fields: { evidenceDocumentId: 'required' } })
    const elsewhere = await kit.personalDocument()
    expect(
      refusal(
        await inviteMember(kit.db, middle, config, {
          ...ask,
          reason: 'Départ',
          evidenceDocumentId: elsewhere,
        }),
      ),
    ).toMatchObject({ fields: { evidenceDocumentId: 'not_of_this_client' } })
    const request = await kit.personalDocument(LP2_VIE, 'access_request')
    const sent = value(
      await inviteMember(kit.db, middle, config, {
        ...ask,
        reason: 'Départ de l’administrateur',
        evidenceDocumentId: request,
      }),
    )
    const [event] = await kit.db
      .select({ reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, sent.id),
          eq(t.timelineEvent.action, 'team.changed_by_house'),
        ),
      )
    const told = await kit.db
      .select({ to: t.notification.recipientUserId })
      .from(t.notification)
      .where(and(eq(t.notification.subjectId, sent.id), eq(t.notification.code, 'N15')))
    expect([event?.reason, told.map((n) => n.to).includes(user('lp2-admin'))]).toEqual([
      'Départ de l’administrateur',
      true,
    ])
    // The administrator 1vest named invites a colleague, then loses the team: the pending
    // invitation no longer gives anything.
    const token = await tokenSentTo(ask.email)
    const named = await signInInvited(ask.email, token)
    if (!named) throw new Error('no session')
    value(await accept(kit.db, named, config, { token }))
    const colleague = alias('collegue-orphelin')
    value(
      await inviteMember(kit.db, await kit.as(named.rights.userId, 'investor'), config, {
        email: colleague,
        name: 'O',
        role: 'viewer',
        clientGroupId: GROUP,
      }),
    )
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.userId, named.rights.userId))
    const next = await tokenSentTo(colleague)
    // The landing, the account and the taking agree: closed.
    expect(value(await landing(kit.db, config, next)).state).toBe('closed')
    expect(await signInInvited(colleague, next)).toBe(null)
    expect(await userOf(colleague)).toBe(null)
  })
})

describe('a colleague’s invitation sent again (BO-34)', () => {
  it('stays the inviter’s when 1vest sends it again, and is not managed by sales', async () => {
    const named = await newTeamAdmin('admin-temporaire')
    const email = alias('collegue-relance-maison')
    const sent = value(
      await inviteMember(kit.db, await kit.as(named.userId, 'investor'), config, {
        email,
        name: 'M',
        role: 'team_admin',
        clientGroupId: GROUP,
      }),
    )
    // Sales sends the start link, not the LP's team: neither resend nor revoke.
    const sales = await kit.as(PEOPLE.sales, 'backoffice')
    for (const action of ['resend', 'revoke'] as const) {
      const refused = refusal(await manage(kit.db, sales, config, sent.id, action))
      expect(refused !== 'ok' && refused.status === 404).toBe(true)
    }
    const again = value(await manage(kit.db, await kit.middle(), config, sent.id, 'resend'))
    const [row] = await kit.db
      .select({ by: t.invitation.invitedBy })
      .from(t.invitation)
      .where(eq(t.invitation.id, again.id))
    expect([again.state, row?.by]).toEqual(['open', named.userId])
    // Its inviter no longer manages the team: the link sent again gives nothing either.
    await kit.db
      .update(t.accessGrant)
      .set({ revokedAt: new Date() })
      .where(eq(t.accessGrant.id, named.grantId))
    expect(value(await landing(kit.db, config, await tokenSentTo(email))).state).toBe('closed')
  })
})

describe('the direct sign-up', () => {
  const form = {
    firstNames: 'Nouvel',
    lastName: 'Investisseur',
    phone: '+33600000002',
    consent: true as const,
  }

  it('creates an account once its code is used, with its holder, its grant and its draft file, at the demo mailbox or outside it', async () => {
    const inside = alias('inscription-directe')
    expect(
      await requestCode(kit.db, auth, {
        audience: 'investor',
        email: inside,
        ip: nextIp(),
        signUp: form,
      }),
    ).toEqual({ status: 'sent' })
    // Issue #160, point 9: nothing is born before the code is used.
    const people = async (email: string) =>
      (
        await kit.db
          .select({ id: t.person.id })
          .from(t.person)
          .where(sql`lower(${t.person.email}) = ${email}`)
      ).length
    expect([await userOf(inside), await people(inside)]).toEqual([null, 0])
    // The sealed sign-up is kept on its code until its use, then erased (the owner's card).
    const kept = async (email: string) =>
      (
        await kit.db
          .select({ signUp: t.signInCode.signUp })
          .from(t.signInCode)
          .where(eq(t.signInCode.emailHash, digest(SECRET, 'email', email)))
      ).filter((r) => r.signUp !== null).length
    expect(await kept(inside)).toBe(1)
    const id = (await openSent(inside)).userId
    expect(await kept(inside)).toBe(0)
    // INV-05 (the owner, 2026-11-30): its holder in the direct channel, a signatory grant on it,
    // and a draft file, born with the account; nothing for an account the address already had.
    const grants = await grantsOf(id)
    expect([await userOf(inside), grants.map((g) => g.role)]).toEqual([id, ['signatory']])
    const [holder] = await kit.db
      .select({ channel: t.holder.channelOfOrigin, firm: t.holder.adviserFirmId })
      .from(t.holder)
      .innerJoin(t.appUser, eq(t.appUser.personId, t.holder.personId))
      .where(eq(t.appUser.id, id))
    expect(holder).toEqual({ channel: 'direct', firm: null })
    const files = await kit.db
      .select({ status: t.investorFile.status, current: t.investorFile.isCurrent })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, grants[0]?.holderId as string))
    expect(files).toEqual([{ status: 'draft', current: 'yes' }])
    // INV 9.1: the person behind it, with the mobile phone, and the consent on the timeline.
    const [person] = await kit.db
      .select({ name: t.appUser.displayName, phone: t.person.phone })
      .from(t.appUser)
      .innerJoin(t.person, eq(t.person.id, t.appUser.personId))
      .where(eq(t.appUser.id, id))
    const [born] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, 'auth.account_created')),
      )
    expect([person, born?.after?.by, typeof born?.after?.consentAt]).toEqual([
      { name: 'Nouvel Investisseur', phone: '+33600000002' },
      'sign_up',
      'string',
    ])
    // An outside address: its code is the one e-mail marked to leave the mailbox, to no account.
    const outside = 'real.person@example.org'
    expect(
      await requestCode(kit.db, auth, {
        audience: 'investor',
        email: outside,
        ip: nextIp(),
        signUp: form,
      }),
    ).toEqual({ status: 'sent' })
    expect([await userOf(outside), await people(outside)]).toEqual([null, 0])
    // Asked again without the form, the code still carries the sign-up; the link uses it.
    await requestCode(kit.db, auth, { audience: 'investor', email: outside, ip: nextIp() })
    const used = await openSent(outside, 'link')
    expect([used.row.recipientUserId, used.row.params.origin]).toEqual([null, 'sign_up'])
    expect([await userOf(outside), await people(outside)]).toEqual([used.userId, 1])
    // A sign-up whose code expired unused is erased at the next request, whoever makes it.
    const lapsed = alias('inscription-expiree')
    await requestCode(kit.db, auth, {
      audience: 'investor',
      email: lapsed,
      ip: nextIp(),
      signUp: form,
    })
    await kit.db
      .update(t.signInCode)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(t.signInCode.emailHash, digest(SECRET, 'email', lapsed)))
    await requestCode(kit.db, auth, { audience: 'investor', email: alias('autre'), ip: nextIp() })
    expect(await kept(lapsed)).toBe(0)
    // An address a header could read twice signs nothing up.
    const forged = 'x>,<y@example.org'
    await requestCode(kit.db, auth, {
      audience: 'investor',
      email: forged,
      ip: nextIp(),
      signUp: form,
    })
    const [sentToForged] = await kit.db
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, forged))
    expect(sentToForged).toBe(undefined)
    // Without a demo mailbox nothing is sent, so the sign-up is closed.
    const closed = 'closed.door@example.org'
    await requestCode(
      kit.db,
      { ...auth, mailbox: undefined },
      {
        audience: 'investor',
        email: closed,
        ip: nextIp(),
        signUp: form,
      },
    )
    const [sentToClosed] = await kit.db
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, closed))
    expect([sentToClosed, await kept(closed)]).toEqual([undefined, 0])
    // The partner and back-office portals have no open door.
    expect(
      await requestCode(kit.db, auth, {
        audience: 'partner',
        email: alias('cgp-inscrit'),
        ip: nextIp(),
        signUp: form,
      }),
    ).toEqual({ status: 'sent' })
    const [partner] = await kit.db
      .select({ id: t.appUser.id })
      .from(t.appUser)
      .where(sql`lower(${t.appUser.email}) = ${alias('cgp-inscrit')}`)
    expect(partner).toBe(undefined)
  })

  it('gives a disabled address nothing: no person, the same one account', async () => {
    const email = alias('compte-desactive')
    await kit.db.insert(t.appUser).values({
      email,
      audience: 'investor',
      displayName: 'Désactivé',
      disabledAt: new Date(),
    })
    expect(
      await requestCode(kit.db, auth, { audience: 'investor', email, ip: nextIp(), signUp: form }),
    ).toEqual({ status: 'sent' })
    const users = await kit.db
      .select({ id: t.appUser.id, personId: t.appUser.personId })
      .from(t.appUser)
      .where(sql`lower(${t.appUser.email}) = ${email}`)
    const people = await kit.db
      .select({ id: t.person.id })
      .from(t.person)
      .where(sql`lower(${t.person.email}) = ${email}`)
    const [sent] = await kit.db
      .select({ id: t.outboxMessage.id })
      .from(t.outboxMessage)
      .where(eq(t.outboxMessage.recipientAddress, email))
    expect([users.length, users[0]?.personId, people.length, sent]).toEqual([1, null, 0, undefined])
  })

  it('keeps the person of a sign-up whose file went to review: the signatory role is then refused', async () => {
    const email = alias('inscrit-dossier-envoye')
    await requestCode(kit.db, auth, { audience: 'investor', email, ip: nextIp(), signUp: form })
    const { userId } = await openSent(email)
    const [mine] = await grantsOf(userId)
    await kit.db
      .update(t.investorFile)
      .set({ status: 'submitted' })
      .where(eq(t.investorFile.holderId, mine?.holderId as string))
    const admin = await kit.as((await newTeamAdmin('admin-dossier-envoye')).userId, 'investor')
    const [signatory] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Nouvel', lastName: 'Investisseur', email })
      .returning({ id: t.person.id })
    await kit.db.insert(t.relationship).values({
      fromPersonId: signatory?.id,
      toOrganisationId: seedId('organisation', 'lp2-vie'),
      type: 'authorised_signatory',
      status: 'validated',
      validatedBy: PEOPLE.compliance,
      validatedAt: new Date(),
    })
    value(
      await inviteMember(kit.db, admin, config, {
        email,
        name: 'N',
        role: 'signatory',
        holderId: LP2_VIE,
        personId: signatory?.id as string,
      }),
    )
    const token = await tokenSentTo(email)
    const w = await signInInvited(email, token)
    if (!w) throw new Error('no session')
    expect(refusal(await accept(kit.db, w, config, { token }))).toMatchObject({ status: 404 })
  })

  it('keeps the person of a sign-up that holds an order, its file still a draft', async () => {
    const email = alias('inscrit-avec-ordre')
    await requestCode(kit.db, auth, { audience: 'investor', email, ip: nextIp(), signUp: form })
    const { userId } = await openSent(email)
    const [mine] = await grantsOf(userId)
    const holderId = mine?.holderId as string
    const [own] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    // An order of the seed lent to the sign-up's holder for the test, then given back.
    const [order] = await kit.db
      .select({ id: t.subscription.id, holderId: t.subscription.holderId })
      .from(t.subscription)
      .limit(1)
    await kit.db
      .update(t.subscription)
      .set({ holderId })
      .where(eq(t.subscription.id, order?.id as string))
    try {
      const admin = await kit.as((await newTeamAdmin('admin-avec-ordre')).userId, 'investor')
      const [signatory] = await kit.db
        .insert(t.person)
        .values({ firstNames: 'Nouvel', lastName: 'Investisseur', email })
        .returning({ id: t.person.id })
      await kit.db.insert(t.relationship).values({
        fromPersonId: signatory?.id,
        toOrganisationId: seedId('organisation', 'lp2-vie'),
        type: 'authorised_signatory',
        status: 'validated',
        validatedBy: PEOPLE.compliance,
        validatedAt: new Date(),
      })
      value(
        await inviteMember(kit.db, admin, config, {
          email,
          name: 'N',
          role: 'signatory',
          holderId: LP2_VIE,
          personId: signatory?.id as string,
        }),
      )
      const token = await tokenSentTo(email)
      const w = await signInInvited(email, token)
      if (!w) throw new Error('no session')
      expect(refusal(await accept(kit.db, w, config, { token }))).toMatchObject({ status: 404 })
      const [after] = await kit.db
        .select({ personId: t.holder.personId })
        .from(t.holder)
        .where(eq(t.holder.id, holderId))
      expect(after?.personId).toBe(own?.personId)
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ holderId: order?.holderId as string })
        .where(eq(t.subscription.id, order?.id as string))
    }
  })

  it('gives no second holder to an address an adviser’s client already has', async () => {
    const email = alias('client-puis-inscrit')
    const created = value(
      await createClient(kit.db, await kit.adviser(), config, {
        entryMode: 'type',
        civility: 'M.',
        firstNames: 'Déjà',
        lastName: 'Client',
        email,
        mobilePhone: '+33600000005',
      }),
    )
    expect(
      await requestCode(kit.db, auth, { audience: 'investor', email, ip: nextIp(), signUp: form }),
    ).toEqual({ status: 'sent' })
    const { userId } = await openSent(email)
    expect(await grantsOf(userId)).toEqual([])
    const holders = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(sql`lower(${t.person.email}) = ${email}`)
    expect(holders).toEqual([{ id: created.holderId }])
    // The adviser sends the file: E2 reaches the account, whose sign-up person gives way to the
    // client's on taking it, so that the holder in person confirms the file (INV-48).
    await fillPersonFile(
      kit.db,
      (
        await kit.db.select().from(t.investorFile).where(eq(t.investorFile.id, created.fileId))
      )[0] as typeof t.investorFile.$inferSelect,
    )
    value(await sendToHolder(kit.db, await kit.adviser(), created.fileId, {}, config))
    const token = await tokenSentTo(email)
    const w = await kit.as(userId, 'investor')
    value(await accept(kit.db, w, config, { token }))
    const [me] = await kit.db
      .select({ personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, userId))
    const [client] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, created.holderId))
    expect(me?.personId).toBe(client?.personId)
    // The client's holder is the adviser's, not a sign-up's: it never follows the account to
    // another person, though its file is still a draft (INV-05 concerns the direct channel).
    const admin = await kit.as((await newTeamAdmin('admin-client-inscrit')).userId, 'investor')
    const [signatory] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Déjà', lastName: 'Client', email })
      .returning({ id: t.person.id })
    await kit.db.insert(t.relationship).values({
      fromPersonId: signatory?.id,
      toOrganisationId: seedId('organisation', 'lp2-vie'),
      type: 'authorised_signatory',
      status: 'validated',
      validatedBy: PEOPLE.compliance,
      validatedAt: new Date(),
    })
    value(
      await inviteMember(kit.db, admin, config, {
        email,
        name: 'D',
        role: 'signatory',
        holderId: LP2_VIE,
        personId: signatory?.id as string,
      }),
    )
    const e4 = await tokenSentTo(email)
    expect(
      refusal(await accept(kit.db, await kit.as(userId, 'investor'), config, { token: e4 })),
    ).toMatchObject({ status: 404 })
    const [still] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, created.holderId))
    expect(still?.personId).toBe(client?.personId)
    const holder = await kit.as(userId, 'investor')
    expect(value(await submitByHolder(kit.db, holder, created.fileId)).status).toBe('submitted')
  })

  it('is a person 1vest knows directly: no adviser creates it, and it takes a signatory role at its address', async () => {
    const email = alias('inscrit-puis-signataire')
    expect(
      await requestCode(kit.db, auth, { audience: 'investor', email, ip: nextIp(), signUp: form }),
    ).toEqual({ status: 'sent' })
    await openSent(email)
    const created = await createClient(kit.db, await kit.adviser(), config, {
      entryMode: 'type',
      civility: 'M.',
      firstNames: 'Nouvel',
      lastName: 'Investisseur',
      email,
      mobilePhone: '+33600000002',
    })
    expect(refusal(created)).toMatchObject({ fields: { client: 'cannot_create_here' } })
    const admin = await kit.as((await newTeamAdmin('admin-signataire')).userId, 'investor')
    // Compliance accepted the powers of a person at this address on the LP's entity.
    const [signatory] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Nouvel', lastName: 'Investisseur', email })
      .returning({ id: t.person.id })
    await kit.db.insert(t.relationship).values({
      fromPersonId: signatory?.id,
      toOrganisationId: seedId('organisation', 'lp2-vie'),
      type: 'authorised_signatory',
      status: 'validated',
      validatedBy: PEOPLE.compliance,
      validatedAt: new Date(),
    })
    value(
      await inviteMember(kit.db, admin, config, {
        email,
        name: 'N',
        role: 'signatory',
        holderId: LP2_VIE,
        personId: signatory?.id as string,
      }),
    )
    // The sign-up's holder was introduced to a firm meanwhile: its household names its person.
    const [mine] = await kit.db
      .select({ holderId: t.holder.id, personId: t.holder.personId })
      .from(t.appUser)
      .innerJoin(t.holder, eq(t.holder.personId, t.appUser.personId))
      .where(eq(sql`lower(${t.appUser.email})`, email.toLowerCase()))
    const firmId = seedId('organisation', 'firm-helianthe')
    const [home] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: firmId, mainContactPersonId: mine?.personId })
      .returning({ id: t.household.id })
    await kit.db.insert(t.householdMember).values({
      householdId: home?.id as string,
      adviserFirmId: firmId,
      personId: mine?.personId as string,
      startedOn: '2026-11-30',
    })
    await kit.db
      .update(t.holder)
      .set({ adviserFirmId: firmId, householdId: home?.id })
      .where(eq(t.holder.id, mine?.holderId as string))
    await kit.db.insert(t.clientReview).values({
      adviserFirmId: firmId,
      householdId: home?.id as string,
      personId: mine?.personId as string,
      year: 2026,
      reviewedOn: '2026-11-30',
      outcome: 'done',
      channel: 'phone',
      recordedBy: PEOPLE.adviser,
      recordedAt: new Date(),
    })
    const token = await tokenSentTo(email)
    const w = await signInInvited(email, token)
    if (!w) throw new Error('no session')
    value(await accept(kit.db, w, config, { token }))
    // Its place in the household, its review and its being the main contact go with it.
    const members = await kit.db
      .select({ personId: t.householdMember.personId })
      .from(t.householdMember)
      .where(eq(t.householdMember.householdId, home?.id as string))
    expect(members).toEqual([{ personId: signatory?.id }])
    const [review] = await kit.db
      .select({ personId: t.clientReview.personId })
      .from(t.clientReview)
      .where(eq(t.clientReview.householdId, home?.id as string))
    expect(review?.personId).toBe(signatory?.id)
    const [house] = await kit.db
      .select({ main: t.household.mainContactPersonId })
      .from(t.household)
      .where(eq(t.household.id, home?.id as string))
    expect(house?.main).toBe(signatory?.id)
    const [me] = await kit.db
      .select({ personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, w.rights.userId))
    expect(me?.personId).toBe(signatory?.id)
    // The holder its sign-up gave it, a draft with no order, follows the account (INV-05).
    const [own] = await kit.db
      .select({ personId: t.holder.personId })
      .from(t.accessGrant)
      .innerJoin(t.holder, eq(t.holder.id, t.accessGrant.holderId))
      .where(and(eq(t.accessGrant.userId, w.rights.userId), eq(t.holder.channelOfOrigin, 'direct')))
    expect(own?.personId).toBe(signatory?.id)
    // An account whose person is a client's never becomes another person: the take is a 404.
    const [client] = await kit.db
      .select({ email: t.appUser.email, personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    const clientEmail = (client?.email ?? '').toLowerCase()
    const [other] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Homonyme', lastName: 'Démonstration', email: clientEmail })
      .returning({ id: t.person.id })
    await kit.db.insert(t.relationship).values({
      fromPersonId: other?.id,
      toOrganisationId: seedId('organisation', 'lp2-vie'),
      type: 'authorised_signatory',
      status: 'validated',
      validatedBy: PEOPLE.compliance,
      validatedAt: new Date(),
    })
    value(
      await inviteMember(kit.db, admin, config, {
        email: clientEmail,
        name: 'H',
        role: 'signatory',
        holderId: LP2_VIE,
        personId: other?.id as string,
      }),
    )
    const clientToken = await tokenSentTo(clientEmail)
    expect(
      refusal(await accept(kit.db, await kit.client(), config, { token: clientToken })),
    ).toMatchObject({ status: 404 })
    const [still] = await kit.db
      .select({ personId: t.appUser.personId })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    expect(still?.personId).toBe(client?.personId)
  })

  it('creates nothing without the consent, a name or an international phone', async () => {
    const cases = [
      { ...form, consent: false as unknown as true },
      { ...form, lastName: ' ' },
      { ...form, phone: '0600000000' },
    ]
    for (const [i, signUp] of cases.entries()) {
      const email = alias(`inscription-incomplete-${i}`)
      await requestCode(kit.db, auth, { audience: 'investor', email, ip: nextIp(), signUp })
      await expect(openSent(email)).rejects.toThrow('nothing sent')
      expect(await userOf(email)).toBe(null)
    }
  })
})

describe('the adviser an invitation names', () => {
  it('is E2’s only: no other invitation of this file carries one', async () => {
    const rows = await kit.db
      .select({ template: t.outboxMessage.template, params: t.outboxMessage.params })
      .from(t.outboxMessage)
      .where(sql`${t.outboxMessage.template} like 'invitation.%'`)
    const others = rows.filter((r) => r.template !== 'invitation.E2')
    expect([
      others.length > 0,
      others.filter((r) => 'adviser' in r.params || 'adviserCivility' in r.params).length,
    ]).toEqual([true, 0])
  })
})

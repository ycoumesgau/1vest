import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadRights } from '../access/authorize'
import { unseal } from '../auth/secrets'
import { type AuthConfig, requestCode, verifyCode } from '../auth/signIn'
import * as t from '../db/schema'
import {
  accept,
  createClient,
  type InvitationConfig,
  inviteAdviser,
  manage,
} from '../invitations/service'
import { insertLaunchedQuarter } from '../seed'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { writer } from '../write'
import { assignReferents, getFirm, membersHouseholds, removeMember, updateFirm } from './service'

/**
 * PAR-60 « Cabinet » (D2 v144, v145) in `core`: the firm as its members read it, the fields its
 * head edits, an adviser invited by the firm head (E4 of the partner portal), born at their code
 * and a member once they take it, and an adviser who leaves, their clients reassigned first.
 */
let kit: Kit
const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'
const MAILBOX = 'demo.mailbox@example.test'
const PARTNER = 'https://partner.example.test'
const config: InvitationConfig = {
  secret: SECRET,
  investorUrl: 'https://investor.example.test',
  partnerUrl: PARTNER,
  mailbox: MAILBOX,
}
const auth: AuthConfig = {
  secret: SECRET,
  portalUrls: {
    investor: 'https://investor.example.test',
    partner: PARTNER,
    backoffice: 'https://backoffice.example.test',
  },
  mailbox: MAILBOX,
}
const FIRM = seedId('organisation', 'firm-helianthe')
const ADMIN = seedId('user', 'adviser-admin')
const OTHER = seedId('user', 'other-adviser')
const alias = (name: string) => `demo.mailbox+${name}@example.test`
let ip = 0
const nextIp = () => `198.51.100.${++ip}`

beforeAll(async () => {
  kit = await openKit()
  // 2026 Q3 as BO-84 launches it: the seed leaves it to the demo (#438).
  await insertLaunchedQuarter(kit.db)
}, 180_000)
afterAll(async () => kit?.close())

const nadia = () => kit.as(ADMIN, 'partner')

/** The token of the latest invitation e-mail to an address, and the row. */
async function sentTo(email: string) {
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
  if (!row) throw new Error(`nothing sent to ${email}`)
  const { link } = unseal(SECRET, row.params.sealed as string) as { link: string }
  return { row, link: new URL(link), token: new URL(link).searchParams.get('token') as string }
}

/** The account of an address in a portal, if any. */
const accountOf = async (email: string, audience: 'investor' | 'partner') =>
  (
    await kit.db
      .select()
      .from(t.appUser)
      .where(and(sql`lower(${t.appUser.email}) = ${email}`, eq(t.appUser.audience, audience)))
  )[0]

/** Signs in a partner address with its code, the invitation's token in hand, as PAR-01 does. */
async function signInPartner(email: string, invitation?: string) {
  expect(
    await requestCode(kit.db, auth, { audience: 'partner', email, ip: nextIp(), invitation }),
  ).toEqual({ status: 'sent' })
  const [row] = await kit.db
    .select()
    .from(t.outboxMessage)
    .where(
      and(
        eq(t.outboxMessage.recipientAddress, email),
        eq(t.outboxMessage.template, 'sign-in.partner'),
      ),
    )
    .orderBy(desc(t.outboxMessage.createdAt))
    .limit(1)
  if (!row) return null
  const { code } = unseal(SECRET, row.params.sealed as string) as { code: string }
  const opened = await verifyCode(kit.db, auth, { audience: 'partner', email, code })
  if (opened.status !== 'opened') throw new Error(opened.status)
  return writer(
    await loadRights(kit.db, { sessionId: 'test', userId: opened.userId, audience: 'partner' }),
  )
}

/** Invites an adviser, who signs in with the link's token and takes it: their user id. */
async function joined(name: string, role: 'adviser' | 'firm_admin' = 'adviser') {
  const email = alias(name.toLowerCase().replace(/[^a-z]+/g, '-'))
  value(await inviteAdviser(kit.db, await nadia(), config, { name, email, role }))
  const { token } = await sentTo(email)
  const w = await signInPartner(email, token)
  if (!w) throw new Error('no account')
  value(await accept(kit.db, w, config, { token }))
  return w.rights.userId
}

describe('PAR-60: the firm as its members read it', () => {
  it('reads the register, the agreement, the mentions, the contact and the team (D2 v144)', async () => {
    const firm = value(
      await getFirm(
        kit.db,
        await kit.rights(ADMIN, 'partner'),
        null,
        new Date('2026-12-01T09:00:00Z'),
      ),
    )
    expect(firm).toMatchObject({
      id: FIRM,
      legalName: 'Hélianthe Patrimoine',
      registrationNumber: '999 000 001',
      role: 'firm_admin',
      agreement: {
        signedOn: '2026-01-15',
        validUntil: '2029-01-14',
        inForce: true,
        startsOn: null,
        next: null,
      },
      regulatory: {
        status: 'Conseiller en investissements financiers (CIF)',
        number: '00 000 000',
        association: null,
      },
      // The register's address until the head writes one.
      contact: {
        address: '8 quai de la Démonstration, 69002 Lyon',
        phone: '+33 4 00 00 00 00',
        website: 'https://helianthe-patrimoine.example',
      },
      invitations: [],
      // The seed's client with no referent since an adviser left (D2 v145, state 4).
      unassigned: [
        {
          holderId: seedId('holder', 'client-marqueze'),
          name: 'Solène Marquèze',
          since: '2026-11-18T10:00:00.000Z',
        },
      ],
    })
    // « Foyers suivis »: Nadia 5, Julien 8, as D2 counts them; both demo profiles.
    expect(firm.team.map((m) => [m.name, m.role, m.households, m.me, m.demoProfile])).toEqual([
      ['Julien Abadie', 'adviser', 8, false, true],
      ['Nadia Ferrand', 'firm_admin', 5, true, true],
    ])
  })

  it('an adviser reads it too, with no invitation; another firm, an investor and staff do not', async () => {
    // An invitation open, and a client with no referent: the head's to see, not the adviser's.
    value(
      await inviteAdviser(kit.db, await nadia(), config, {
        name: 'Ombeline Ferry',
        email: alias('ferry'),
        role: 'adviser',
      }),
    )
    const castagnet = seedId('holder', 'client-castagnet')
    await kit.db.update(t.holder).set({ referentAdviserId: null }).where(eq(t.holder.id, castagnet))
    const head = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner')))
    expect([head.invitations.length > 0, head.unassigned.length > 0]).toEqual([true, true])
    const firm = value(await getFirm(kit.db, await kit.rights(PEOPLE.adviser, 'partner')))
    await kit.db
      .update(t.holder)
      .set({ referentAdviserId: ADMIN })
      .where(eq(t.holder.id, castagnet))
    expect(firm.role).toBe('adviser')
    expect(head.billing).toMatchObject({ ibanEnd: '0042', vatRegime: 'standard' })
    // « Facturation » is the head's, as the remuneration (foundations 4.5).
    expect(firm.billing).toBe(null)
    expect(firm.invitations).toEqual([])
    expect(firm.unassigned).toEqual([])
    expect(refusal(await getFirm(kit.db, await kit.rights(OTHER, 'partner'), FIRM))).toMatchObject({
      status: 404,
    })
    expect(
      refusal(await getFirm(kit.db, await kit.rights(PEOPLE.client, 'investor'))),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await getFirm(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), FIRM)),
    ).toMatchObject({ status: 404 })
  })
})

describe('PAR-60: the firm head edits the mentions and the contact', () => {
  it('writes, clears, keeps the change on the timeline; the legal name stays the register’s', async () => {
    const w = await nadia()
    const after = value(
      await updateFirm(kit.db, w, {
        professionalAssociation: 'Association de démonstration',
        phone: '+33 4 11 11 11 11',
        website: '',
        address: '1 rue de la Démonstration, 69000 Lyon',
      }),
    )
    expect(after.regulatory.association).toBe('Association de démonstration')
    expect(after.contact).toEqual({
      address: '1 rue de la Démonstration, 69000 Lyon',
      phone: '+33 4 11 11 11 11',
      website: null,
    })
    const [event] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, FIRM), eq(t.timelineEvent.action, 'firm.updated')))
      .orderBy(desc(t.timelineEvent.occurredAt))
    expect(event?.before).toEqual({
      professionalAssociation: null,
      phone: '+33 4 00 00 00 00',
      website: 'https://helianthe-patrimoine.example',
      contactAddress: null,
    })
    expect(event?.visibleToClient).toBe('no')
    // What is not a field of the head is not changed.
    expect(refusal(await updateFirm(kit.db, w, { legalName: 'Autre' } as never))).toMatchObject({
      status: 400,
      fields: { body: 'nothing_to_change' },
    })
  })

  it('refuses an adviser, a malformed phone or site, and a text too long', async () => {
    expect(
      refusal(await updateFirm(kit.db, await kit.adviser(), { phone: '+33 4 22 22 22 22' })),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(
        await updateFirm(kit.db, await nadia(), {
          phone: 'appelez-nous',
          website: 'helianthe',
          regulatoryNumber: 'x'.repeat(201),
        }),
      ),
    ).toMatchObject({
      status: 400,
      fields: { phone: 'invalid', website: 'invalid', regulatoryNumber: 'too_long' },
    })
  })
})

describe('PAR-60 « Facturation »: the VAT regime (D2 v147)', () => {
  it('the head chooses it; an open self-billed invoice follows, a validated one does not', async () => {
    const w = await nadia()
    const q3 = seedId('retro_statement', 'firm-helianthe:2026-T3')
    const q1 = seedId('retro_statement', 'firm-helianthe:2026-T1')
    const vatOf = async (id: string) =>
      (
        await kit.db
          .select({
            vatBp: t.retroStatement.vatBp,
            vat: t.retroStatement.vat,
            total: t.retroStatement.amountWithTax,
            net: t.retroStatement.amountBeforeTax,
          })
          .from(t.retroStatement)
          .where(eq(t.retroStatement.id, id))
      )[0]
    const paid = await vatOf(q1)
    try {
      const after = value(await updateFirm(kit.db, w, { vatRegime: 'franchise' }))
      expect(after.billing?.vatRegime).toBe('franchise')
      const open = await vatOf(q3)
      expect([open?.vatBp, open?.vat, open?.total]).toEqual([0, 0, open?.net])
      // A paid statement keeps the invoice it was paid on.
      expect(await vatOf(q1)).toEqual(paid)
      const [event] = await kit.db
        .select()
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectId, q3),
            eq(t.timelineEvent.action, 'retro_statement.repriced'),
          ),
        )
      expect(event?.after).toEqual({ vatBp: 0, vat: 0 })
      value(await updateFirm(kit.db, w, { vatRegime: 'standard' }))
      const back = await vatOf(q3)
      expect([back?.vatBp, back?.vat]).toEqual([2000, 54_386])
      // An invoice the firm deposited keeps what it says.
      const [doc] = await kit.db.select({ id: t.document.id }).from(t.document).limit(1)
      await kit.db
        .update(t.retroStatement)
        .set({ invoiceIssuer: 'firm', invoiceDocumentId: doc?.id })
        .where(eq(t.retroStatement.id, q3))
      try {
        value(await updateFirm(kit.db, w, { vatRegime: 'franchise' }))
        expect(await vatOf(q3)).toEqual(back)
      } finally {
        await kit.db
          .update(t.retroStatement)
          .set({ invoiceIssuer: 'onevest', invoiceDocumentId: null })
          .where(eq(t.retroStatement.id, q3))
      }
    } finally {
      await kit.db
        .update(t.organisation)
        .set({ vatRegime: 'standard' })
        .where(eq(t.organisation.id, FIRM))
    }
  })

  it('refuses an adviser and a regime that is not one', async () => {
    expect(
      refusal(await updateFirm(kit.db, await kit.adviser(), { vatRegime: 'franchise' })),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(await updateFirm(kit.db, await nadia(), { vatRegime: 'reduced' as never })),
    ).toMatchObject({ status: 400, fields: { vatRegime: 'invalid' } })
    // Not a key an object inherits either.
    expect(
      refusal(await updateFirm(kit.db, await nadia(), { vatRegime: 'constructor' as never })),
    ).toMatchObject({ status: 400, fields: { vatRegime: 'invalid' } })
  })
})

describe('PAR-60 « Inviter un conseiller »: E4 of the partner portal', () => {
  it('sends E4 by the partner portal, to its sign-in, with the names and the role', async () => {
    const email = alias('vintrac')
    const view = value(
      await inviteAdviser(kit.db, await nadia(), config, {
        name: 'Aurèle Vintrac',
        email,
        role: 'adviser',
      }),
    )
    expect(view).toMatchObject({
      kind: 'adviser_by_firm_head',
      adviserFirmId: FIRM,
      firmRole: 'adviser',
      state: 'open',
    })
    const { row, link } = await sentTo(email)
    expect(row.template).toBe('invitation.E4')
    expect(row.sendingApp).toBe('partner')
    expect(`${link.origin}${link.pathname}`).toBe(`${PARTNER}/auth/invitation`)
    expect(row.params).toMatchObject({
      invitee: 'Aurèle Vintrac',
      inviter: 'Nadia Ferrand',
      firm: 'Hélianthe Patrimoine',
      firmRole: 'adviser',
    })
    // The head reads it waiting in « Équipe » (D2 v145 state 2); its token never.
    const firm = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner')))
    expect(firm.invitations.filter((i) => i.id === view.id)).toEqual([
      expect.objectContaining({ id: view.id, name: 'Aurèle Vintrac', email, role: 'adviser' }),
    ])
    expect(JSON.stringify(firm).includes(row.params.sealed as string)).toBe(false)
  })

  it('refuses an adviser, an outside address, their own, a member, no name, no role', async () => {
    const input = { name: 'Personne', email: alias('personne'), role: 'adviser' as const }
    expect(refusal(await inviteAdviser(kit.db, await kit.adviser(), config, input))).toMatchObject({
      status: 403,
    })
    const w = await nadia()
    expect(
      refusal(await inviteAdviser(kit.db, w, config, { ...input, email: 'someone@example.org' })),
    ).toMatchObject({ status: 400, fields: { email: 'outside_demo_mailbox' } })
    const [me] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, ADMIN))
    expect(
      refusal(await inviteAdviser(kit.db, w, config, { ...input, email: me?.email as string })),
    ).toMatchObject({ status: 400, fields: { email: 'yourself' } })
    const [julien] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, PEOPLE.adviser))
    expect(
      refusal(await inviteAdviser(kit.db, w, config, { ...input, email: julien?.email as string })),
    ).toMatchObject({ status: 400, fields: { email: 'already_member' } })
    expect(
      refusal(await inviteAdviser(kit.db, w, config, { ...input, name: ' ', role: 'x' as never })),
    ).toMatchObject({ status: 400, fields: { name: 'required', role: 'required' } })
  })

  it('the partner account is born at the code asked with the token, never in the investor portal', async () => {
    const email = alias('rouviere')
    value(
      await inviteAdviser(kit.db, await nadia(), config, {
        name: 'Étienne Rouvière',
        email,
        role: 'adviser',
      }),
    )
    const { token } = await sentTo(email)
    // The investor portal is no door for it, nor the partner portal without the token.
    await requestCode(kit.db, auth, {
      audience: 'investor',
      email,
      ip: nextIp(),
      invitation: token,
    })
    expect(await accountOf(email, 'investor')).toBeUndefined()
    await requestCode(kit.db, auth, { audience: 'partner', email, ip: nextIp() })
    expect(await accountOf(email, 'partner')).toBeUndefined()
    // Another address with the token gets nothing.
    await requestCode(kit.db, auth, {
      audience: 'partner',
      email: alias('intrus'),
      ip: nextIp(),
      invitation: token,
    })
    expect(await accountOf(alias('intrus'), 'partner')).toBeUndefined()
    const w = await signInPartner(email, token)
    expect(w?.rights.firms).toEqual([])
    const account = await accountOf(email, 'partner')
    expect(account?.displayName).toBe('Étienne Rouvière')
    // Taken in the investor portal: no.
    const investor = writer({ ...(w?.rights as object), audience: 'investor' } as never)
    expect(refusal(await accept(kit.db, investor, config, { token }))).toMatchObject({
      status: 404,
    })
    value(await accept(kit.db, w as never, config, { token }))
    const [member] = await kit.db
      .select()
      .from(t.firmMembership)
      .where(eq(t.firmMembership.userId, account?.id as string))
    expect(member).toMatchObject({ adviserFirmId: FIRM, role: 'adviser', revokedAt: null })
    // Taken once.
    expect(refusal(await accept(kit.db, w as never, config, { token }))).toMatchObject({
      status: 409,
    })
    const firm = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner')))
    expect(firm.team.find((m) => m.userId === account?.id)).toMatchObject({
      households: 0,
      demoProfile: false,
    })
    expect(firm.invitations.some((i) => i.email === email)).toBe(false)
  })

  it('an invitation taken by another adviser’s address is not theirs; a client’s is not taken here', async () => {
    const email = alias('lafargue')
    value(
      await inviteAdviser(kit.db, await nadia(), config, {
        name: 'Iris Lafargue',
        email,
        role: 'adviser',
      }),
    )
    const { token } = await sentTo(email)
    // Julien, signed in, holds the token: it names another address.
    expect(refusal(await accept(kit.db, await kit.adviser(), config, { token }))).toMatchObject({
      status: 404,
    })
    // A client's invitation (E2) creates no account in the partner portal.
    const client = alias('client-e2')
    value(
      await createClient(kit.db, await kit.adviser(), config, {
        entryMode: 'invite',
        civility: 'Mme',
        firstNames: 'Inès',
        lastName: 'Sondage',
        birthDate: '1980-04-02',
        email: client,
        mobilePhone: '+33600000001',
        message: 'Bonjour.',
      }),
    )
    const e2 = await sentTo(client)
    await requestCode(kit.db, auth, {
      audience: 'partner',
      email: client,
      ip: nextIp(),
      invitation: e2.token,
    })
    expect(await accountOf(client, 'partner')).toBeUndefined()
  })

  it('the head resends and revokes; an adviser may not; a revoked link creates no account', async () => {
    const email = alias('marsan')
    const sent = value(
      await inviteAdviser(kit.db, await nadia(), config, {
        name: 'Lou Marsan',
        email,
        role: 'firm_admin',
        locale: 'en',
      }),
    )
    expect(
      refusal(await manage(kit.db, await kit.adviser(), config, sent.id, 'resend')),
    ).toMatchObject({
      status: 404,
    })
    const again = value(await manage(kit.db, await nadia(), config, sent.id, 'resend'))
    expect(again).toMatchObject({ firmRole: 'firm_admin', adviserFirmId: FIRM, state: 'open' })
    const resent = await sentTo(email)
    expect(resent.row.params).toMatchObject({ invitee: 'Lou Marsan', locale: 'en' })
    value(await manage(kit.db, await nadia(), config, again.id, 'revoke'))
    await requestCode(kit.db, auth, {
      audience: 'partner',
      email,
      ip: nextIp(),
      invitation: resent.token,
    })
    expect(await accountOf(email, 'partner')).toBeUndefined()
  })
})

describe('PAR-60: an adviser who leaves, their clients reassigned first', () => {
  it('refuses a demo profile and the last firm head', async () => {
    const w = await nadia()
    expect(
      refusal(await removeMember(kit.db, w, { userId: PEOPLE.adviser, referents: {} })),
    ).toMatchObject({ status: 409, current: 'demo_profile' })
    expect(refusal(await removeMember(kit.db, w, { userId: ADMIN, referents: {} }))).toMatchObject({
      status: 409,
      current: 'last_firm_head',
    })
    expect(
      refusal(await removeMember(kit.db, await kit.adviser(), { userId: ADMIN, referents: {} })),
    ).toMatchObject({ status: 403 })
  })

  it('reassigns every client, moves their open orders, ends the membership and closes the account', async () => {
    const leaving = await joined('Basile Ternant')
    const julienHolders = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(eq(t.holder.referentAdviserId, PEOPLE.adviser))
    const two = julienHolders.slice(0, 2).map((h) => h.id)
    for (const id of two) {
      await kit.db.update(t.holder).set({ referentAdviserId: leaving }).where(eq(t.holder.id, id))
    }
    // The seed's orders are settled: one of each client's is put back under review, the leaving
    // adviser's, for the test.
    const orderOf = async (holder: ReturnType<typeof sql> | string) =>
      (
        await kit.db
          .select({ id: t.subscription.id })
          .from(t.subscription)
          .where(typeof holder === 'string' ? eq(t.subscription.holderId, holder) : holder)
          .limit(1)
      )[0]
    const own = await orderOf(two[0] as string)
    // An order the leaving adviser started for a client another member refers: it goes to them.
    const [other] = await kit.db
      .select({ id: t.holder.id, referent: t.holder.referentAdviserId })
      .from(t.holder)
      .innerJoin(t.subscription, eq(t.subscription.holderId, t.holder.id))
      .where(
        and(
          eq(t.holder.adviserFirmId, FIRM),
          sql`${t.holder.referentAdviserId} is not null`,
          sql`${t.holder.id} not in (${sql.join(
            two.map((id) => sql`${id}`),
            sql`, `,
          )})`,
        ),
      )
      .limit(1)
    const elsewhere = other ? await orderOf(other.id) : undefined
    if (!own || !other || !elsewhere) throw new Error('no order to put back under review')
    // #347: an order for the seed's client with no referent (an order of another client, lent).
    const marqueze = seedId('holder', 'client-marqueze')
    const lent = await orderOf(seedId('holder', 'client-delorme'))
    if (!lent) throw new Error('no order to lend')
    const [lentFrom] = await kit.db
      .select({ holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.id, lent.id))
    await kit.db
      .update(t.subscription)
      .set({ holderId: marqueze })
      .where(eq(t.subscription.id, lent.id))
    for (const id of [own.id, elsewhere.id, lent.id])
      await kit.db
        .update(t.subscription)
        .set({
          status: 'under_review',
          adviserUserId: leaving,
          ownerUserId: leaving,
          initiatorUserId: leaving,
        })
        .where(eq(t.subscription.id, id))
    const read = value(
      await membersHouseholds(kit.db, await kit.rights(ADMIN, 'partner'), { userId: leaving }),
    )
    expect(read.member).toMatchObject({ name: 'Basile Ternant', demoProfile: false })
    expect(read.households.map((h) => h.holderId).sort()).toEqual([...two].sort())
    expect(read.candidates.map((c) => c.userId)).not.toContain(leaving)
    const w = await nadia()
    // Every client first.
    expect(
      refusal(
        await removeMember(kit.db, w, {
          userId: leaving,
          referents: { [two[0] as string]: ADMIN },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { referents: 'every_household' } })
    // To a member of the firm, never the one who leaves nor another firm's adviser.
    expect(
      refusal(
        await removeMember(kit.db, w, {
          userId: leaving,
          referents: { [two[0] as string]: ADMIN, [two[1] as string]: OTHER },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { [`referents.${two[1]}`]: 'not_a_member' } })
    expect(
      refusal(
        await removeMember(kit.db, w, {
          userId: leaving,
          referents: { [two[0] as string]: ADMIN, [two[1] as string]: leaving },
        }),
      ),
    ).toMatchObject({ status: 400 })
    await kit.db.insert(t.session).values({
      userId: leaving,
      audience: 'partner',
      tokenHash: `test-${leaving}`,
      expiresAt: new Date(Date.now() + 3_600_000),
    })
    const after = value(
      await removeMember(kit.db, w, {
        userId: leaving,
        referents: { [two[0] as string]: ADMIN, [two[1] as string]: PEOPLE.adviser },
      }),
    )
    expect(after.team.some((m) => m.userId === leaving)).toBe(false)
    const holders = await kit.db
      .select({ id: t.holder.id, referent: t.holder.referentAdviserId })
      .from(t.holder)
      .where(
        sql`${t.holder.id} in (${sql.join(
          two.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      )
    expect(Object.fromEntries(holders.map((h) => [h.id, h.referent]))).toEqual({
      [two[0] as string]: ADMIN,
      [two[1] as string]: PEOPLE.adviser,
    })
    const moved = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(
        sql`${leaving} in (${t.subscription.adviserUserId}, ${t.subscription.ownerUserId}, ${t.subscription.initiatorUserId})`,
      )
    expect(moved).toEqual([])
    const [followed] = await kit.db
      .select()
      .from(t.subscription)
      .where(eq(t.subscription.id, elsewhere.id))
    expect([followed?.adviserUserId, followed?.ownerUserId, followed?.initiatorUserId]).toEqual([
      other.referent,
      other.referent,
      other.referent,
    ])
    const [mine] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, own.id))
    expect([mine?.adviserUserId, mine?.ownerUserId, mine?.initiatorUserId]).toEqual([
      ADMIN,
      ADMIN,
      ADMIN,
    ])
    const [account] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, leaving))
    expect(account?.disabledAt).not.toBeNull()
    const open = await kit.db
      .select()
      .from(t.session)
      .where(and(eq(t.session.userId, leaving), isNull(t.session.revokedAt)))
    expect(open).toEqual([])
    const events = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.actorUserId, ADMIN))
    const actions = events.map((e) => e.action)
    expect(actions.includes('firm.member_removed')).toBe(true)
    expect(actions.includes('auth.account_closed')).toBe(true)
    expect(actions.filter((a) => a === 'holder.referent_changed').length >= 2).toBe(true)
    // Each moved order keeps its trail: who advised, held and started it, before and after.
    const trail = await kit.db
      .select({
        subjectId: t.timelineEvent.subjectId,
        before: t.timelineEvent.before,
        after: t.timelineEvent.after,
      })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'subscription.adviser_changed'))
    expect(
      Object.fromEntries(
        trail
          .filter((e) => e.subjectId === own.id || e.subjectId === elsewhere.id)
          .map((e) => [e.subjectId, [e.before?.adviserUserId, e.after?.initiatorUserId]]),
      ),
    ).toEqual({ [own.id]: [leaving, ADMIN], [elsewhere.id]: [leaving, other.referent] })
    // The client with no referent: her order goes to the head who removed the member (#347)…
    const lentNow = async () =>
      (await kit.db.select().from(t.subscription).where(eq(t.subscription.id, lent.id)))[0]
    const toHead = await lentNow()
    expect([toHead?.adviserUserId, toHead?.ownerUserId, toHead?.initiatorUserId]).toEqual([
      ADMIN,
      ADMIN,
      ADMIN,
    ])
    // …then follows the adviser « Choisir son conseiller » gives her, with its trail; a step
    // held by staff, and another member's part, stay theirs.
    const staff = seedId('user', 'staff-middle-office')
    const keeper = await joined('Lison Aubrac')
    await kit.db
      .update(t.subscription)
      .set({ ownerUserId: staff, initiatorUserId: keeper })
      .where(eq(t.subscription.id, lent.id))
    value(await assignReferents(kit.db, w, { referents: { [marqueze]: PEOPLE.adviser } }))
    const followed2 = await lentNow()
    expect([followed2?.adviserUserId, followed2?.ownerUserId, followed2?.initiatorUserId]).toEqual([
      PEOPLE.adviser,
      staff,
      keeper,
    ])
    const lentTrail = await kit.db
      .select({ before: t.timelineEvent.before, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'subscription.adviser_changed'),
          eq(t.timelineEvent.subjectId, lent.id),
        ),
      )
      .orderBy(t.timelineEvent.seq)
    expect(lentTrail.map((e) => [e.before?.adviserUserId, e.after?.adviserUserId])).toEqual([
      [leaving, ADMIN],
      [ADMIN, PEOPLE.adviser],
    ])
    // The seed as it was, for the tests after.
    await kit.db.update(t.holder).set({ referentAdviserId: null }).where(eq(t.holder.id, marqueze))
    await kit.db
      .update(t.subscription)
      .set({ holderId: lentFrom?.holderId })
      .where(eq(t.subscription.id, lent.id))
  })

  it('an adviser with no client leaves at once; a second head lets the first one go', async () => {
    const quiet = await joined('Noé Sarrazin')
    value(await removeMember(kit.db, await nadia(), { userId: quiet, referents: {} }))
    const head = await joined('Maud Lestienne', 'firm_admin')
    // An invitation of the second head closes once she no longer heads the firm.
    const hw = await kit.as(head, 'partner')
    const pending = value(
      await inviteAdviser(kit.db, hw, config, {
        name: 'Gaspard Orlin',
        email: alias('orlin'),
        role: 'adviser',
      }),
    )
    value(await removeMember(kit.db, await nadia(), { userId: head, referents: {} }))
    const { token } = await sentTo(alias('orlin'))
    await requestCode(kit.db, auth, {
      audience: 'partner',
      email: alias('orlin'),
      ip: nextIp(),
      invitation: token,
    })
    expect(await accountOf(alias('orlin'), 'partner')).toBeUndefined()
    const after = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner')))
    expect(after.invitations.some((i) => i.id === pending.id)).toBe(false)
    // A removed adviser's account is closed: invited again, they could never get a code.
    const [left] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, quiet))
    expect(
      refusal(
        await inviteAdviser(kit.db, await nadia(), config, {
          name: 'Noé Sarrazin',
          email: left?.email as string,
          role: 'adviser',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { email: 'unavailable' } })
  })

  it('refuses an adviser of another firm and a second open invitation, naming no firm', async () => {
    const other = await joined('Ilan Ferrière')
    const [firm] = await kit.db
      .insert(t.organisation)
      .values({ kind: 'adviser_firm', legalName: 'Autre Cabinet' })
      .returning({ id: t.organisation.id })
    await kit.db
      .update(t.firmMembership)
      .set({ adviserFirmId: firm?.id as string })
      .where(eq(t.firmMembership.userId, other))
    const [account] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, other))
    const invite = async (email: string, role: 'adviser' | 'firm_admin' = 'adviser') =>
      inviteAdviser(kit.db, await nadia(), config, { name: 'Ilan Ferrière', email, role })
    // The same answer as a closed account's: the other firm is never named (principle 5).
    expect(refusal(await invite(account?.email as string))).toMatchObject({
      status: 400,
      fields: { email: 'unavailable' },
    })
    // One open invitation per address: « Renvoyer » sends it again.
    value(await invite(alias('roussel')))
    expect(refusal(await invite(alias('roussel'), 'firm_admin'))).toMatchObject({
      status: 400,
      fields: { email: 'already_invited' },
    })
  })

  it('leaves another firm untouched when a member of two firms leaves one', async () => {
    const both = await joined('Pascal Orsini')
    const lormel = seedId('organisation', 'firm-lormel')
    await kit.db
      .insert(t.firmMembership)
      .values({ userId: both, adviserFirmId: lormel, role: 'adviser' })
    // A client of the other firm, with an open order this adviser holds there.
    const lescure = seedId('holder', 'client-lescure')
    const [before] = await kit.db.select().from(t.holder).where(eq(t.holder.id, lescure))
    await kit.db
      .update(t.holder)
      // With no referent there: neither sweep of this firm may take it. Its household is its
      // first firm's (foundations 4.6): it leaves it.
      .set({ adviserFirmId: lormel, referentAdviserId: null, householdId: null })
      .where(eq(t.holder.id, lescure))
    const [order] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, lescure))
      .limit(1)
    if (!order) throw new Error('no order')
    await kit.db
      .update(t.subscription)
      .set({
        status: 'under_review',
        adviserUserId: both,
        ownerUserId: both,
        initiatorUserId: both,
      })
      .where(eq(t.subscription.id, order.id))
    await kit.db.insert(t.session).values({
      userId: both,
      audience: 'partner',
      tokenHash: `test-${both}`,
      expiresAt: new Date(Date.now() + 3_600_000),
    })
    value(await removeMember(kit.db, await nadia(), { userId: both, referents: {} }))
    const [kept] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, order.id))
    expect([kept?.adviserUserId, kept?.ownerUserId, kept?.initiatorUserId]).toEqual([
      both,
      both,
      both,
    ])
    const [account] = await kit.db.select().from(t.appUser).where(eq(t.appUser.id, both))
    expect(account?.disabledAt).toBeNull()
    const sessions = await kit.db
      .select()
      .from(t.session)
      .where(and(eq(t.session.userId, both), isNull(t.session.revokedAt)))
    expect(sessions.length > 0).toBe(true)
    const memberships = await kit.db
      .select({ firm: t.firmMembership.adviserFirmId })
      .from(t.firmMembership)
      .where(and(eq(t.firmMembership.userId, both), isNull(t.firmMembership.revokedAt)))
    expect(memberships.map((m) => m.firm)).toEqual([lormel])
    await kit.db
      .update(t.holder)
      .set({
        adviserFirmId: before?.adviserFirmId,
        referentAdviserId: before?.referentAdviserId,
        householdId: before?.householdId,
      })
      .where(eq(t.holder.id, lescure))
  })

  it('gives a referent-less client’s order to another head when a head removes herself', async () => {
    const second = await joined('Héloïse Varin', 'firm_admin')
    const marqueze = seedId('holder', 'client-marqueze')
    const [lent] = await kit.db
      .select({ id: t.subscription.id, holderId: t.subscription.holderId })
      .from(t.subscription)
      .where(eq(t.subscription.holderId, seedId('holder', 'client-ravier')))
      .limit(1)
    if (!lent) throw new Error('no order to lend')
    await kit.db
      .update(t.subscription)
      .set({
        holderId: marqueze,
        status: 'under_review',
        adviserUserId: second,
        ownerUserId: second,
        initiatorUserId: second,
      })
      .where(eq(t.subscription.id, lent.id))
    try {
      value(
        await removeMember(kit.db, await kit.as(second, 'partner'), {
          userId: second,
          referents: {},
        }),
      )
      const [after] = await kit.db
        .select()
        .from(t.subscription)
        .where(eq(t.subscription.id, lent.id))
      expect([after?.adviserUserId, after?.ownerUserId, after?.initiatorUserId]).toEqual([
        ADMIN,
        ADMIN,
        ADMIN,
      ])
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ holderId: lent.holderId })
        .where(eq(t.subscription.id, lent.id))
    }
  })

  it('reads a member’s clients and the unassigned ones for the head only', async () => {
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    for (const userId of [ADMIN, null])
      expect(refusal(await membersHouseholds(kit.db, adviser, { userId }))).toMatchObject({
        status: 403,
      })
  })

  it('holds an invitation’s firm and role together (both or neither)', async () => {
    const row = (key: string) => ({
      kind: 'adviser_by_firm_head' as const,
      email: alias('check'),
      tokenHash: `check-${key}`,
      invitedBy: ADMIN,
      expiresAt: new Date(Date.now() + 3_600_000),
    })
    const halves = { firm: { adviserFirmId: FIRM }, role: { firmRole: 'adviser' as const } }
    for (const [key, half] of Object.entries(halves))
      await expect(
        kit.db.insert(t.invitation).values({ ...row(key), ...half }),
      ).rejects.toMatchObject({ cause: { constraint: 'invitation_firm_role' } })
    // Both together pass: the refusals above are the check's.
    const [whole] = await kit.db
      .insert(t.invitation)
      .values({ ...row('whole'), ...halves.firm, ...halves.role })
      .returning({ id: t.invitation.id })
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: new Date() })
      .where(eq(t.invitation.id, whole?.id as string))
  })
})

describe('PAR-60 « Choisir son conseiller »', () => {
  it('gives a referent to a client with none, only to such a client, only a member', async () => {
    const castagnet = seedId('holder', 'client-castagnet')
    await kit.db.update(t.holder).set({ referentAdviserId: null }).where(eq(t.holder.id, castagnet))
    const firm = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner')))
    // The seed's (dated by its timeline line) and one with no such line (no date).
    const marqueze = {
      holderId: seedId('holder', 'client-marqueze'),
      name: 'Solène Marquèze',
      since: '2026-11-18T10:00:00.000Z',
    }
    expect(firm.unassigned).toEqual([
      { holderId: castagnet, name: 'Rémi Castagnet', since: null },
      marqueze,
    ])
    // The day it lost its referent, from its timeline (D2 v145 « Sans référent depuis »).
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'holder',
      subjectId: castagnet,
      holderId: castagnet,
      source: 'system',
      action: 'holder.referent_changed',
      before: { referentAdviserId: OTHER },
      after: { referentAdviserId: null },
      visibleToClient: 'no',
      occurredAt: new Date('2026-11-18T10:00:00Z'),
    })
    const dated = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner')))
    expect(dated.unassigned[0]?.since).toBe('2026-11-18T10:00:00.000Z')
    const read = value(
      await membersHouseholds(kit.db, await kit.rights(ADMIN, 'partner'), { userId: null }),
    )
    expect(read.households.map((h) => [h.holderId, h.since])).toEqual([
      [castagnet, '2026-11-18T10:00:00.000Z'],
      [marqueze.holderId, marqueze.since],
    ])
    const w = await nadia()
    const barthes = seedId('holder', 'client-barthes')
    expect(
      refusal(await assignReferents(kit.db, w, { referents: { [barthes]: ADMIN } })),
    ).toMatchObject({ status: 400, fields: { [`referents.${barthes}`]: 'not_in_scope' } })
    expect(
      refusal(await assignReferents(kit.db, w, { referents: { [castagnet]: OTHER } })),
    ).toMatchObject({ status: 400 })
    expect(
      refusal(
        await assignReferents(kit.db, await kit.adviser(), { referents: { [castagnet]: ADMIN } }),
      ),
    ).toMatchObject({ status: 403 })
    const after = value(await assignReferents(kit.db, w, { referents: { [castagnet]: ADMIN } }))
    expect(after.unassigned).toEqual([marqueze])
  })
})

import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { authorize } from '../access/authorize'
import { firmDirectUnits, firmUnits } from '../access/firm-units'
import { setPreferences } from '../account/preferences'
import { recordAccountCreated } from '../auth/signIn'
import * as t from '../db/schema'
import { manage } from '../invitations/service'
import { parameterHistory, updateParameter } from '../parameters/service'
import { getHolder, listDocuments, listSubscriptions, listTasks } from '../reads'
import { listClients } from '../reads/clients'
import { menuCounts } from '../reads/counts'
import { getDashboard } from '../reads/dashboard'
import { eligibleFor } from '../reads/funds'
import { holderHistory } from '../reads/history'
import { listPositions } from '../reads/positions'
import { joinedFirmAt } from '../reads/switch'
import { seedId } from '../seed/ids'
import { adviserUsers } from '../subscriptions/people'
import {
  CLIENT_HOLDER,
  type Kit,
  openKit,
  PEOPLE,
  refusal,
  startLinkTo,
  TEST_SECRET,
  user,
  value,
} from '../test-kit'
import { dueAtOf, TASK_DELAYS_DEFAULT, TASK_DELAYS_PARAMETER } from '../work/delays'
import {
  introductionForFirm,
  introductionForStaff,
  introductionsForClient,
  introductionsForFirm,
  openRequestOn,
} from './reads'
import {
  acceptIntroduction,
  askAnotherAdviser,
  closeIntroduction,
  declineIntroduction,
  inviteFromIntroduction,
  proposeIntroduction,
  requestIntroduction,
  showDirectOrders,
} from './service'

/**
 * « Être mis en relation » (#245, #253): a direct client asks for an adviser on a fund sold with
 * an adviser only; sales proposes a firm whose agreement opens the class, or closes the request;
 * the firm reads her name and address only and invites her; she accepts or declines in her
 * space. Her direct orders stay hidden from the firm unless she shows them, read only.
 */
let kit: Kit
const CONFIG = { secret: TEST_SECRET }
const LORMEL = seedId('organisation', 'firm-lormel')
const BREVANDEL = seedId('organisation', 'firm-brevandel')
const HELIANTHE = seedId('organisation', 'firm-helianthe')
const LORMEL_ADVISER = user('other-adviser')
const BREVANDEL_ADVISER = user('third-adviser')
const MESSAGE = 'Bonjour, un conseiller du cabinet vous contactera cette semaine.'

type Investor = { user: string; holder: string; person: string; email: string }
const INES: Investor = {
  user: randomUUID(),
  holder: randomUUID(),
  person: randomUUID(),
  email: 'demo.mailbox+relation-ines@example.test',
}
const OPHELIE: Investor = {
  user: randomUUID(),
  holder: randomUUID(),
  person: randomUUID(),
  email: 'demo.mailbox+relation-ophelie@example.test',
}
let vyo: string
let vce: string
let vceClass: string
let direct: string
let directDoc: string

/** A direct investor with an approved file: a person holder, its own signatory account. */
async function directInvestor(who: Investor, first: string) {
  await kit.db.insert(t.person).values({
    id: who.person,
    civility: 'Mme',
    firstNames: first,
    lastName: 'Démo-Relation',
    email: who.email,
  })
  await kit.db.insert(t.appUser).values({
    id: who.user,
    email: who.email,
    audience: 'investor',
    displayName: `${first} Démo-Relation`,
    personId: who.person,
  })
  await kit.db
    .insert(t.holder)
    .values({ id: who.holder, type: 'person', personId: who.person, channelOfOrigin: 'direct' })
  await kit.db.insert(t.accessGrant).values({
    userId: who.user,
    scope: 'holder',
    holderId: who.holder,
    role: 'signatory',
    startsAt: new Date('2026-01-01'),
  })
  await kit.db.insert(t.investorFile).values({
    holderId: who.holder,
    version: 1,
    isCurrent: 'yes',
    status: 'approved',
    vigilanceLevel: 'standard',
    approvedBy: PEOPLE.compliance,
    approvedAt: new Date('2026-01-10'),
    nextReviewAt: '2029-01-10',
  })
}

const as = (id: string) => kit.as(id, 'investor')
const sales = () => kit.as(PEOPLE.sales, 'backoffice')
const partner = (id: string) => kit.as(id, 'partner')
/** BO-31's header « Conseiller », as the middle office reads it (D3 v137). */
const header = async (holderId: string) =>
  (
    value(await getHolder(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), holderId)) as {
      adviserRequest?: Record<string, unknown> | null
    }
  ).adviserRequest
/** The day of a request's latest line of `action` in its history. */
const lineAt = async (id: string, action: string) =>
  (
    await kit.db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, action)))
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
  )[0]?.at
const proposal = async (firmId: string, adviserId: string) => ({
  adviserName: (
    await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, adviserId))
  )[0]?.name,
  firmName: (
    await kit.db
      .select({ name: t.organisation.legalName })
      .from(t.organisation)
      .where(eq(t.organisation.id, firmId))
  )[0]?.name,
})
const rowOf = async (id: string) =>
  (await kit.db.select().from(t.adviserIntroduction).where(eq(t.adviserIntroduction.id, id)))[0]
const tasksOf = (id: string) =>
  kit.db
    .select()
    .from(t.task)
    .where(eq(t.task.adviserIntroductionId, id))
    .orderBy(asc(t.task.createdAt))
const noticesTo = (userId: string, code: string) =>
  kit.db
    .select()
    .from(t.notification)
    .where(and(eq(t.notification.recipientUserId, userId), eq(t.notification.code, code)))
const mailTo = (userId: string, template: string) =>
  kit.db
    .select()
    .from(t.outboxMessage)
    .where(and(eq(t.outboxMessage.recipientUserId, userId), eq(t.outboxMessage.template, template)))
/** What a firm reads of her holdings: her positions, its dashboard's assets. */
async function firmHoldings(userId: string, holderId: string) {
  const rights = await kit.rights(userId, 'partner')
  const positions = value(await listPositions(kit.db, rights, holderId))
  const dashboard = value(await getDashboard(kit.db, rights, { scope: 'firm' }))
  return { positions, assets: dashboard.assets, said: JSON.stringify(positions) }
}
const holderRow = async (id: string) =>
  (await kit.db.select().from(t.holder).where(eq(t.holder.id, id)))[0]

beforeAll(async () => {
  kit = await openKit()
  await directInvestor(INES, 'Inès')
  await directInvestor(OPHELIE, 'Ophélie')
  const funds = await kit.db.select({ id: t.fund.id, shortName: t.fund.shortName }).from(t.fund)
  vyo = funds.find((f) => f.shortName === 'VYO')?.id as string
  vce = funds.find((f) => f.shortName === 'VCE 3')?.id as string
  const [cls] = await kit.db
    .select({ id: t.shareClass.id })
    .from(t.shareClass)
    .where(eq(t.shareClass.fundId, vce))
    .orderBy(asc(t.shareClass.code))
    .limit(1)
  vceClass = cls?.id as string
  // An order Inès placed directly before she asked for an adviser, and its signed form.
  const [sub] = await kit.db
    .insert(t.subscription)
    .values({
      reference: 'DEMO-RELATION-DIRECT',
      holderId: INES.holder,
      fundId: vce,
      shareClassId: vceClass,
      channel: 'direct',
      amount: 1_000_000,
      status: 'under_review',
      ownerRole: 'middle_office',
      initiatorUserId: INES.user,
    })
    .returning({ id: t.subscription.id })
  direct = sub?.id as string
  const [doc] = await kit.db
    .insert(t.document)
    .values({
      class: 'personal',
      category: 'subscription_form',
      title: 'Bulletin de démonstration',
      storageKey: `test/relation-${randomUUID()}.pdf`,
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      holderId: INES.holder,
      subscriptionId: direct,
      visibility: 'holder',
    })
    .returning({ id: t.document.id })
  directDoc = doc?.id as string
  // The units it bought, in the ledger and the position.
  await kit.db.insert(t.operation).values({
    holderId: INES.holder,
    shareClassId: vceClass,
    type: 'subscription',
    unitsScaled: 63_000,
    amount: 1_000_000,
    valueDate: '2026-06-30',
    subscriptionId: direct,
  })
  await kit.db.insert(t.position).values({
    holderId: INES.holder,
    shareClassId: vceClass,
    unitsScaled: 63_000,
    cost: 1_000_000,
  })
}, 180_000)
afterAll(async () => kit?.close())

/** Her request as she reads it (D1 `InvitationCabinet`, `InvitationCabinetEtats`). */
async function hers(id: string) {
  const all = value(await introductionsForClient(kit.db, await kit.rights(INES.user, 'investor')))
  return all.find((r) => r.id === id)
}

describe('the client asks (#245)', () => {
  it('only on a fund sold with an adviser only, only without an adviser, once while open', async () => {
    expect(
      refusal(await requestIntroduction(kit.db, await as(INES.user), { fundId: vce })),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'direct_fund' })
    expect(refusal(await requestIntroduction(kit.db, await kit.client(), { fundId: vyo }))).toEqual(
      { ok: false, status: 409, error: 'gate', gate: 'has_adviser' },
    )
    expect(
      refusal(await requestIntroduction(kit.db, await as(INES.user), { fundId: 'vyo' })),
    ).toMatchObject({ status: 400, fields: { fundId: 'invalid' } })
    expect(refusal(await requestIntroduction(kit.db, await sales(), { fundId: vyo }))).toEqual({
      ok: false,
      status: 404,
    })
    // A draft class of BO-61 that sorts first is no class the fund's page presents.
    const [draft] = await kit.db
      .insert(t.shareClass)
      .values({
        fundId: vyo,
        code: '0',
        currency: 'EUR',
        subscriberKinds: ['natural_person', 'legal_person'],
        unitDecimals: 3,
        status: 'draft',
      })
      .returning({ id: t.shareClass.id })
    // Nor is a published class a person may not take: an insurers' (#615).
    const [insurers] = await kit.db
      .insert(t.shareClass)
      .values({
        fundId: vyo,
        code: '00',
        currency: 'EUR',
        subscriberKinds: ['insurer'],
        channels: ['advised'],
        unitDecimals: 3,
        status: 'published',
      })
      .returning({ id: t.shareClass.id })
    const first = value(await requestIntroduction(kit.db, await as(INES.user), { fundId: vyo }))
    expect(first.created).toBe(true)
    const [asked] = await kit.db
      .select({ shareClassId: t.adviserIntroduction.shareClassId })
      .from(t.adviserIntroduction)
      .where(eq(t.adviserIntroduction.id, first.id))
    expect(asked?.shareClassId === draft?.id).toBe(false)
    expect(asked?.shareClassId === insurers?.id).toBe(false)
    expect(typeof asked?.shareClassId).toBe('string')
    await kit.db.delete(t.shareClass).where(eq(t.shareClass.id, draft?.id as string))
    await kit.db.delete(t.shareClass).where(eq(t.shareClass.id, insurers?.id as string))
    expect(first.to).toBe(INES.email)
    const again = value(await requestIntroduction(kit.db, await as(INES.user), { fundId: vyo }))
    expect(again).toMatchObject({ id: first.id, created: false })
    // The sales task « Proposer un conseiller », due from BO-94's delays.
    const [task] = await tasksOf(first.id)
    expect(task).toMatchObject({ kind: 'adviser_request', role: 'sales', status: 'open' })
    expect(task?.dueAt instanceof Date).toBe(true)
    const listed = value(await listTasks(kit.db, await kit.rights(PEOPLE.sales, 'backoffice')))
    const mine = listed.find((x) => x.id === task?.id)
    expect(mine?.subject).toMatchObject({
      kind: 'adviser_introduction',
      label: 'Inès Démo-Relation',
    })
    expect(mine?.alertAt instanceof Date && mine.alertAt < (task?.dueAt as Date)).toBe(true)
    // The fund page tells her the request is open.
    expect(await openRequestOn(kit.db, await kit.rights(INES.user, 'investor'), vyo)).toMatchObject(
      {
        to: INES.email,
      },
    )
  })
})

const inesRequest = async () => {
  const [row] = await kit.db
    .select()
    .from(t.adviserIntroduction)
    .where(eq(t.adviserIntroduction.holderId, INES.holder))
  return row as typeof t.adviserIntroduction.$inferSelect
}

describe('sales proposes a firm (BO-25-relation)', () => {
  it('reads the client, the firms whose agreement opens the class, and her direct orders', async () => {
    const row = await inesRequest()
    const view = value(
      await introductionForStaff(
        kit.db,
        await kit.rights(PEOPLE.sales, 'backoffice'),
        row.id,
        'demo.mailbox@example.test',
      ),
    )
    expect(view.holder).toMatchObject({ name: 'Inès Démo-Relation', gender: 'female' })
    expect(view.fund?.shortName).toBe('VYO')
    expect(view.firms.map((f: { name: string }) => f.name)).toEqual([
      'Brevandel Patrimoine',
      'Cabinet Lormel Conseil',
    ])
    expect(view.firms[0]?.advisers).toEqual([
      { id: BREVANDEL_ADVISER, name: 'Solène Castaing', gender: 'female' },
    ])
    expect(view.directSubscriptions.map((s: { id: string }) => s.id)).toEqual([direct])
    expect(view.timeline.map((s: { kind: string }) => s.kind)).toEqual(['requested'])
    // Middle office does not read it.
    expect(
      refusal(
        await introductionForStaff(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), row.id),
      ),
    ).toEqual({ ok: false, status: 404 })
  })

  it('refuses a firm with no agreement, an adviser of another firm, and rule 9', async () => {
    const row = await inesRequest()
    const w = await sales()
    const propose = (input: Record<string, unknown>) =>
      proposeIntroduction(kit.db, w, row.id, {
        adviserFirmId: LORMEL,
        adviserUserId: LORMEL_ADVISER,
        message: MESSAGE,
        ...input,
      })
    expect(
      refusal(await propose({ adviserFirmId: HELIANTHE, adviserUserId: PEOPLE.adviser })),
    ).toMatchObject({ status: 400, fields: { adviserFirmId: 'no_agreement' } })
    expect(refusal(await propose({ adviserUserId: BREVANDEL_ADVISER }))).toMatchObject({
      status: 400,
      fields: { adviserUserId: 'not_in_firm' },
    })
    expect(refusal(await propose({ message: 'Pour vos 50 000 €' }))).toMatchObject({
      status: 400,
      fields: { message: 'holds_an_amount' },
    })
    expect(refusal(await propose({ message: 'Au sujet de VYO' }))).toMatchObject({
      status: 400,
      fields: { message: 'names_a_fund' },
    })
    expect(refusal(await propose({ message: '  ' }))).toMatchObject({
      status: 400,
      fields: { message: 'required' },
    })
    expect(
      refusal(
        await proposeIntroduction(kit.db, await kit.middle(), row.id, {
          adviserFirmId: LORMEL,
          adviserUserId: LORMEL_ADVISER,
          message: MESSAGE,
        }),
      ),
    ).toEqual({ ok: false, status: 404 })
    expect((await rowOf(row.id))?.status).toBe('requested')
  })

  it('proposes: the task closes, she gets the message by e-mail, the adviser is told', async () => {
    const row = await inesRequest()
    const after = value(
      await proposeIntroduction(kit.db, await sales(), row.id, {
        adviserFirmId: LORMEL,
        adviserUserId: LORMEL_ADVISER,
        message: MESSAGE,
      }),
    )
    expect(after).toMatchObject({ status: 'proposed', adviserFirmId: LORMEL })
    expect((await tasksOf(row.id)).map((x) => x.status)).toEqual(['done'])
    const [mail] = await mailTo(INES.user, 'introduction.proposed')
    expect(mail?.params).toMatchObject({ message: MESSAGE, introductionId: row.id })
    expect(JSON.stringify(mail?.params).includes('VYO')).toBe(false)
    expect((await noticesTo(LORMEL_ADVISER, 'INTRO_PROPOSED')).length).toBe(1)
    // « Ce qui attend de vous »: the request, her name only.
    const board = value(
      await getDashboard(kit.db, await kit.rights(LORMEL_ADVISER, 'partner'), { scope: 'mine' }),
    )
    expect(board.waiting.filter((x) => x.kind === 'introduction_proposed')).toEqual([
      {
        kind: 'introduction_proposed',
        introductionId: row.id,
        since: after.proposedAt,
        clientName: 'Inès Démo-Relation',
      },
    ])
    expect(
      refusal(
        await proposeIntroduction(kit.db, await sales(), row.id, {
          adviserFirmId: BREVANDEL,
          adviserUserId: BREVANDEL_ADVISER,
          message: MESSAGE,
        }),
      ),
    ).toMatchObject({ status: 409 })
  })
})

describe('the firm proposed (PAR-20-relation)', () => {
  it('reads her name and address only, and nothing of her before she accepts', async () => {
    const row = await inesRequest()
    const lormel = await kit.rights(LORMEL_ADVISER, 'partner')
    const [listed] = value(await introductionsForFirm(kit.db, lormel))
    expect(listed?.person).toEqual({
      civility: 'Mme',
      firstNames: 'Inès',
      lastName: 'Démo-Relation',
      email: INES.email,
    })
    const said = JSON.stringify(listed)
    expect(said.includes(vyo) || said.includes('VYO') || said.includes('1000000')).toBe(false)
    // Not her holder's id; what sales wrote to her, as D2 v124 shows it (« Ce que 1vest lui a
    // écrit »).
    expect(said.includes(INES.holder)).toBe(false)
    expect(listed?.proposalMessage?.includes(MESSAGE)).toBe(true)
    // The menu's « Clients » counts it until the invitation leaves; another firm's does not.
    const clients = async (rights: typeof lormel) =>
      value(await menuCounts(kit.db, rights)).sections.clients?.kinds['introduction.proposed'] ?? 0
    expect(await clients(lormel)).toBe(1)
    expect(
      (await authorize(kit.db, lormel, 'holder.read', { kind: 'holder', id: INES.holder })).allowed,
    ).toBe(false)
    // A direct sign-up has no civility on the person before her file is approved: the one she
    // gave in her file speaks for her, not the masculine (#709).
    await kit.db.update(t.person).set({ civility: null }).where(eq(t.person.id, INES.person))
    const [file] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(eq(t.investorFile.holderId, INES.holder))
    const [block] = await kit.db
      .insert(t.fileBlock)
      .values({
        investorFileId: file?.id as string,
        kind: 'identity',
        version: 1,
        data: { civility: 'Mme' },
        source: 'holder',
      })
      .returning({ id: t.fileBlock.id })
    try {
      const [unverified] = value(await introductionsForFirm(kit.db, lormel))
      expect(unverified?.person?.civility).toBe('Mme')
    } finally {
      await kit.db.delete(t.fileBlock).where(eq(t.fileBlock.id, block?.id as string))
      await kit.db.update(t.person).set({ civility: 'Mme' }).where(eq(t.person.id, INES.person))
    }
    // Another firm reads none of it.
    const brevandel = await kit.rights(BREVANDEL_ADVISER, 'partner')
    expect(value(await introductionsForFirm(kit.db, brevandel))).toEqual([])
    expect(await clients(brevandel)).toBe(0)
    expect(refusal(await introductionForFirm(kit.db, brevandel, row.id))).toEqual({
      ok: false,
      status: 404,
    })
  })

  it('invites her, by a notice in her space and no e-mail; another firm cannot', async () => {
    const row = await inesRequest()
    expect(
      refusal(
        await inviteFromIntroduction(kit.db, await partner(BREVANDEL_ADVISER), CONFIG, row.id, {
          referentAdviserId: BREVANDEL_ADVISER,
          message: MESSAGE,
        }),
      ),
    ).toEqual({ ok: false, status: 404 })
    expect(
      refusal(
        await inviteFromIntroduction(kit.db, await partner(LORMEL_ADVISER), CONFIG, row.id, {
          referentAdviserId: PEOPLE.adviser,
          message: MESSAGE,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { referentAdviserId: 'not_in_firm' } })
    expect(
      refusal(
        await inviteFromIntroduction(kit.db, await partner(LORMEL_ADVISER), CONFIG, row.id, {
          referentAdviserId: LORMEL_ADVISER,
          message: 'Parlons de VYO',
        }),
      ),
    ).toMatchObject({ status: 400, fields: { message: 'names_a_fund' } })
    const { invitationId } = value(
      await inviteFromIntroduction(kit.db, await partner(LORMEL_ADVISER), CONFIG, row.id, {
        referentAdviserId: LORMEL_ADVISER,
        message: MESSAGE,
      }),
    )
    expect((await rowOf(row.id))?.status).toBe('invited')
    // BO-31 « Invitée par … le … »: the day of the invitation, the adviser and firm proposed.
    expect(await header(INES.holder)).toMatchObject({
      status: 'invited',
      statusAt: await lineAt(row.id, 'introduction.invited'),
      ...(await proposal(LORMEL, LORMEL_ADVISER)),
    })
    expect((await noticesTo(INES.user, 'INTRO_INVITED')).length).toBe(1)
    const mails = await kit.db
      .select()
      .from(t.outboxMessage)
      .where(
        and(
          eq(t.outboxMessage.recipientUserId, INES.user),
          sql`${t.outboxMessage.template} LIKE 'invitation.%'`,
        ),
      )
    expect(mails).toEqual([])
    // Her e-mail names the adviser and the firm (D1 v236 `InvitationCabinetArrivee`), without
    // his message or the fund; not E5 besides.
    const [invitedMail, ...more] = await mailTo(INES.user, 'introduction.invited')
    expect([invitedMail?.params, more.length]).toEqual([
      expect.objectContaining({
        adviser: 'Benoît Lormel',
        firm: 'Cabinet Lormel Conseil',
        civility: 'Mme',
        lastName: 'Démo-Relation',
        introductionId: row.id,
      }),
      0,
    ])
    const saidInMail = JSON.stringify(invitedMail?.params)
    expect([saidInMail.includes(MESSAGE), saidInMail.includes('VYO')]).toEqual([false, false])
    expect((await mailTo(INES.user, 'notice.E5')).length).toBe(0)
    const [mine] = value(
      await introductionsForClient(kit.db, await kit.rights(INES.user, 'investor')),
    )
    expect(mine?.invitation).toMatchObject({
      id: invitationId,
      firm: { name: 'Cabinet Lormel Conseil', city: 'Lyon' },
      adviser: { name: 'Benoît Lormel', gender: 'male' },
      message: MESSAGE,
    })
    // The same invitation, with the adviser's contact for « Écrire » and « Appeler ».
    expect(mine?.lastInvitation).toMatchObject({
      id: invitationId,
      status: 'pending',
      firm: { name: 'Cabinet Lormel Conseil', city: 'Lyon' },
      adviser: { name: 'Benoît Lormel', gender: 'male' },
      answeredAt: null,
    })
    // The contact Lormel shows clients (PAR-80) wins over his sign-in address.
    const lormel = await kit.as(LORMEL_ADVISER, 'partner')
    value(
      await setPreferences(kit.db, lormel, {
        contactEmail: 'contact.lormel@exemple.fr',
        contactPhone: '04 00 00 00 11',
      }),
    )
    const [shown] = value(
      await introductionsForClient(kit.db, await kit.rights(INES.user, 'investor')),
    )
    expect(shown?.lastInvitation?.adviser).toEqual({
      name: 'Benoît Lormel',
      gender: 'male',
      email: 'contact.lormel@exemple.fr',
      phone: '04 00 00 00 11',
    })
    value(await setPreferences(kit.db, lormel, { contactEmail: '', contactPhone: '' }))
    const [plain] = value(
      await introductionsForClient(kit.db, await kit.rights(INES.user, 'investor')),
    )
    const [signIn] = await kit.db
      .select({ email: t.appUser.email })
      .from(t.appUser)
      .where(eq(t.appUser.id, LORMEL_ADVISER))
    expect(plain?.lastInvitation?.adviser).toMatchObject({ email: signIn?.email, phone: null })
    const [firmView] = value(
      await introductionsForFirm(kit.db, await kit.rights(LORMEL_ADVISER, 'partner')),
    )
    expect(firmView?.invitation?.status).toBe('pending')
    // The invitation left: the menu no longer counts the request.
    const counts = value(await menuCounts(kit.db, await kit.rights(LORMEL_ADVISER, 'partner')))
    expect(counts.sections.clients?.kinds['introduction.proposed'] ?? 0).toBe(0)
  })

  it('revokes and invites again through the invitations route', async () => {
    const row = await inesRequest()
    const invitationId = row.invitationId as string
    // Someone of another firm is told it does not exist.
    expect(
      refusal(
        await manage(
          kit.db,
          await partner(BREVANDEL_ADVISER),
          startLinkTo('x').invitation,
          invitationId,
          'revoke',
        ),
      ),
    ).toMatchObject({ ok: false })
    value(
      await manage(
        kit.db,
        await partner(LORMEL_ADVISER),
        startLinkTo('x').invitation,
        invitationId,
        'revoke',
      ),
    )
    expect(await rowOf(row.id)).toMatchObject({ status: 'proposed', invitationId: null })
    // She reads the invitation as withdrawn by the adviser, though the request lost it.
    const withdrawn = await hers(row.id)
    expect([withdrawn?.invitation, withdrawn?.lastInvitation?.status]).toEqual([null, 'revoked'])
    expect(withdrawn?.lastInvitation?.answeredAt instanceof Date).toBe(true)
    // E-mails of « Demandes de nos équipes » switched off (INV-103): invited again, she has the notice, no e-mail.
    await kit.db.insert(t.notificationPreference).values({
      userId: INES.user,
      category: 'team_requests',
      channel: 'email',
      enabled: false,
    })
    const mailsBefore = (await mailTo(INES.user, 'introduction.invited')).length
    const noticesBefore = (await noticesTo(INES.user, 'INTRO_INVITED')).length
    value(
      await inviteFromIntroduction(kit.db, await partner(LORMEL_ADVISER), CONFIG, row.id, {
        referentAdviserId: LORMEL_ADVISER,
        message: MESSAGE,
      }),
    )
    expect([
      (await mailTo(INES.user, 'introduction.invited')).length - mailsBefore,
      (await noticesTo(INES.user, 'INTRO_INVITED')).length - noticesBefore,
    ]).toEqual([0, 1])
    await kit.db
      .delete(t.notificationPreference)
      .where(eq(t.notificationPreference.userId, INES.user))
    expect((await rowOf(row.id))?.status).toBe('invited')
    const again = await hers(row.id)
    expect(again?.lastInvitation?.status).toBe('pending')
    expect(again?.lastInvitation?.id).not.toBe(invitationId)
    // Left without an answer past its end, she reads it as expired.
    await kit.db
      .update(t.invitation)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(t.invitation.id, again?.lastInvitation?.id as string))
    const lapsed = await hers(row.id)
    expect([lapsed?.invitation, lapsed?.lastInvitation?.status]).toEqual([null, 'expired'])
    await kit.db
      .update(t.invitation)
      .set({ expiresAt: new Date(Date.now() + 86_400_000) })
      .where(eq(t.invitation.id, again?.lastInvitation?.id as string))
    // The invitation it replaced answers for no request any more.
    expect(
      refusal(
        await manage(
          kit.db,
          await partner(LORMEL_ADVISER),
          startLinkTo('x').invitation,
          invitationId,
          'resend',
        ),
      ),
    ).toEqual({ ok: false, status: 404 })
  })
})

describe('she answers in her space', () => {
  it('declines: the request goes back to sales, who may not propose the same firm again', async () => {
    const row = await inesRequest()
    // Not someone else's invitation.
    expect(
      refusal(
        await declineIntroduction(kit.db, await as(OPHELIE.user), row.invitationId as string),
      ),
    ).toEqual({ ok: false, status: 404 })
    value(await declineIntroduction(kit.db, await as(INES.user), row.invitationId as string))
    expect((await rowOf(row.id))?.status).toBe('declined')
    const answered = await hers(row.id)
    expect([answered?.invitation, answered?.lastInvitation?.status]).toEqual([null, 'declined'])
    expect(answered?.lastInvitation?.answeredAt instanceof Date).toBe(true)
    // BO-31 « Invitation déclinée le … ».
    const declinedAt = await lineAt(row.id, 'introduction.declined')
    expect([declinedAt instanceof Date, await header(INES.holder)]).toEqual([
      true,
      expect.objectContaining({ status: 'declined', statusAt: declinedAt }),
    ])
    expect((await tasksOf(row.id)).map((x) => x.status)).toEqual(['done', 'open'])
    expect((await noticesTo(LORMEL_ADVISER, 'INTRO_ANSWERED')).length).toBe(1)
    const [firmView] = value(
      await introductionsForFirm(kit.db, await kit.rights(LORMEL_ADVISER, 'partner')),
    )
    expect(firmView?.invitation?.status).toBe('declined')
    // Declined, it cannot be sent again by the firm.
    expect(
      refusal(
        await manage(
          kit.db,
          await partner(LORMEL_ADVISER),
          startLinkTo('x').invitation,
          row.invitationId as string,
          'resend',
        ),
      ),
    ).toMatchObject({ status: 409, current: 'declined' })
    expect(
      refusal(
        await proposeIntroduction(kit.db, await sales(), row.id, {
          adviserFirmId: LORMEL,
          adviserUserId: LORMEL_ADVISER,
          message: MESSAGE,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { adviserFirmId: 'declined' } })
    value(
      await proposeIntroduction(kit.db, await sales(), row.id, {
        adviserFirmId: BREVANDEL,
        adviserUserId: BREVANDEL_ADVISER,
        message: MESSAGE,
      }),
    )
    // Proposed to another firm since, the invitation she declined stays hers, with its firm.
    expect((await hers(row.id))?.lastInvitation).toMatchObject({
      status: 'declined',
      firm: { name: 'Cabinet Lormel Conseil' },
    })
    // The firm she declined reads it no more.
    expect(
      value(await introductionsForFirm(kit.db, await kit.rights(LORMEL_ADVISER, 'partner'))),
    ).toEqual([])
  })

  it('accepts: she becomes the firm’s client, her direct orders stay hidden from it', async () => {
    const row = await inesRequest()
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: true }))
    const { invitationId } = value(
      await inviteFromIntroduction(kit.db, await partner(BREVANDEL_ADVISER), CONFIG, row.id, {
        referentAdviserId: BREVANDEL_ADVISER,
        message: MESSAGE,
      }),
    )
    // Invited again, by the firm proposed after her refusal: the last invitation's day and names.
    const invitedLines = await kit.db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, row.id),
          eq(t.timelineEvent.action, 'introduction.invited'),
        ),
      )
      .orderBy(asc(t.timelineEvent.occurredAt))
    expect([invitedLines.length > 1, await header(INES.holder)]).toEqual([
      true,
      expect.objectContaining({
        status: 'invited',
        statusAt: invitedLines.at(-1)?.at,
        ...(await proposal(BREVANDEL, BREVANDEL_ADVISER)),
      }),
    ])
    value(await acceptIntroduction(kit.db, await as(INES.user), invitationId))
    expect(await holderRow(INES.holder)).toMatchObject({
      adviserFirmId: BREVANDEL,
      referentAdviserId: BREVANDEL_ADVISER,
      // Shown before, to no firm: a new firm reads none of them until she shows them again.
      directOrdersShown: false,
      // A client of the firm is in a household, of one by default (foundations 4.5).
      householdId: expect.any(String),
    })
    expect((await rowOf(row.id))?.status).toBe('accepted')
    expect((await hers(row.id))?.lastInvitation).toMatchObject({
      id: invitationId,
      status: 'accepted',
      firm: { name: expect.stringContaining('Brevandel') },
      answeredAt: expect.any(Date),
    })
    // The invitation's line has the shape every acceptance writes, with the roles granted (#611).
    const [taken] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, invitationId),
          eq(t.timelineEvent.action, 'invitation.accepted'),
        ),
      )
    expect((taken?.after as { roles?: string[] })?.roles).toEqual([])
    // BO-31 « Benoît Lormel / Lormel Conseil, depuis le … »: the day she accepted.
    const acceptedAt = await lineAt(row.id, 'introduction.accepted')
    expect([acceptedAt instanceof Date, await header(INES.holder)]).toEqual([
      true,
      expect.objectContaining({
        status: 'accepted',
        statusAt: acceptedAt,
        ...(await proposal(BREVANDEL, BREVANDEL_ADVISER)),
      }),
    ])
    // INV-102 « depuis le »: the day she accepted; a client the firm created has none.
    const since = value(
      await getHolder(kit.db, await kit.rights(INES.user, 'investor'), INES.holder),
    ).adviserSince
    expect(since).toEqual(await joinedFirmAt(kit.db, INES.holder))
    expect(since instanceof Date).toBe(true)
    expect(
      value(await getHolder(kit.db, await kit.rights(PEOPLE.client, 'investor'), CLIENT_HOLDER))
        .adviserSince,
    ).toBe(null)
    // Her file opens to the firm, and its read names her holder.
    const [opened] = value(
      await introductionsForFirm(kit.db, await kit.rights(BREVANDEL_ADVISER, 'partner')),
    )
    expect(opened?.holderId).toBe(INES.holder)
    expect(
      refusal(await acceptIntroduction(kit.db, await as(INES.user), invitationId)),
    ).toMatchObject({
      status: 409,
    })
    const firm = await kit.rights(BREVANDEL_ADVISER, 'partner')
    expect(
      (await authorize(kit.db, firm, 'holder.read', { kind: 'holder', id: INES.holder })).allowed,
    ).toBe(true)
    expect(
      (await authorize(kit.db, firm, 'subscription.read', { kind: 'subscription', id: direct }))
        .allowed,
    ).toBe(false)
    expect(
      (await authorize(kit.db, firm, 'document.read', { kind: 'document', id: directDoc })).allowed,
    ).toBe(false)
    expect(value(await listSubscriptions(kit.db, firm, { holderId: INES.holder })).items).toEqual(
      [],
    )
    const docs = value(await listDocuments(kit.db, firm, INES.holder)) as { id: string }[]
    expect(docs.some((d) => d.id === directDoc)).toBe(false)
    // Neither is the firm told of the order.
    const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, direct))
    expect(await kit.db.transaction(async (tx) => adviserUsers(tx, sub as never))).toEqual([])
    // Nor the units it bought, in her positions or the firm's assets (switch off).
    const off = await firmHoldings(BREVANDEL_ADVISER, INES.holder)
    expect(off.positions.positions.some((p) => p.shareClass.id === vceClass)).toBe(false)
    expect(off.said.includes(direct)).toBe(false)
    expect(off.assets.total).toBe(0)
    // She still reads her own.
    const her = await kit.rights(INES.user, 'investor')
    expect(
      (await authorize(kit.db, her, 'subscription.read', { kind: 'subscription', id: direct }))
        .allowed,
    ).toBe(true)
  })

  it('shows her direct orders to her firm when she chooses, read only, and hides them again', async () => {
    expect(
      refusal(await showDirectOrders(kit.db, await as(OPHELIE.user), INES.holder, { shown: true })),
    ).toEqual({ ok: false, status: 404 })
    expect(
      refusal(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: 'yes' })),
    ).toMatchObject({ status: 400, fields: { shown: 'required' } })
    const told = async () =>
      [
        (await noticesTo(BREVANDEL_ADVISER, 'DIRECT_ORDERS_SHOWN')).length,
        (await noticesTo(BREVANDEL_ADVISER, 'DIRECT_ORDERS_HIDDEN')).length,
      ] as const
    const [shownBefore, hiddenBefore] = await told()
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: true }))
    // D1 v219: her firm's adviser is told, in the app (an unchanged switch tells nothing).
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: true }))
    expect(await told()).toEqual([shownBefore + 1, hiddenBefore])
    const holder = value(
      await getHolder(kit.db, await kit.rights(INES.user, 'investor'), INES.holder),
    )
    expect(holder.directOrdersShown).toBe(true)
    const firm = await kit.rights(BREVANDEL_ADVISER, 'partner')
    const can = async (
      action: Parameters<typeof authorize>[2],
      kind: 'subscription' | 'document',
      id: string,
    ) => (await authorize(kit.db, firm, action, { kind, id })).allowed
    expect(await can('subscription.read', 'subscription', direct)).toBe(true)
    expect(await can('document.read', 'document', directDoc)).toBe(true)
    expect(await can('subscription.fill', 'subscription', direct)).toBe(false)
    const on = await firmHoldings(BREVANDEL_ADVISER, INES.holder)
    expect(on.positions.positions.find((p) => p.shareClass.id === vceClass)?.unitsScaled).toBe(
      63_000,
    )
    expect(on.said.includes(direct)).toBe(true)
    expect(on.assets.total > 0).toBe(true)
    // D2 v133: her own units are told apart, « dont … souscrits en direct », by position, in her
    // total, in the firm's assets and in each fund's bar, with the clients who show them.
    const vceLine = on.positions.positions.find((p) => p.shareClass.id === vceClass)
    expect(vceLine?.direct).toEqual({ unitsScaled: 63_000, value: vceLine?.value })
    expect(on.positions.totals.directValue).toBe(vceLine?.value)
    expect(on.assets).toMatchObject({ direct: on.assets.total, directClients: 1 })
    expect(on.assets.byFund.find((f) => f.id === vce)?.direct).toBe(vceLine?.value)
    // She reads her own positions whole, with no part set apart.
    const mine = value(
      await listPositions(kit.db, await kit.rights(INES.user, 'investor'), INES.holder),
    )
    expect(mine.positions.find((p) => p.shareClass.id === vceClass)?.direct).toBeNull()
    expect(mine.totals.directValue).toBeNull()
    // Her order is never the firm's to act on nor to remind, even waiting on her for days.
    await kit.db
      .update(t.subscription)
      .set({ ownerRole: 'investor', statusChangedAt: new Date(Date.now() - 5 * 86_400_000) })
      .where(eq(t.subscription.id, direct))
    try {
      const board = value(await getDashboard(kit.db, firm, { scope: 'firm' }))
      expect(board.waiting.some((w) => 'subscriptionId' in w && w.subscriptionId === direct)).toBe(
        false,
      )
      // Nor its business in progress (« Souscriptions »): the firm has none.
      expect(board.pipeline).toEqual([])
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ ownerRole: 'middle_office' })
        .where(eq(t.subscription.id, direct))
    }
    // The date of her consent, and her switch in the firm's activity and in her record's history,
    // without the switch turned off as she joined it.
    const asFirm = value(await getHolder(kit.db, firm, INES.holder))
    // Her latest consent, given after she joined the firm, not the one she gave before it.
    const [latestShown] = await kit.db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, INES.holder),
          eq(t.timelineEvent.action, 'holder.direct_orders_shown'),
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
      .limit(1)
    expect(asFirm.directOrdersShownAt?.getTime()).toBe(latestShown?.at.getTime())
    const joinedAt = (await joinedFirmAt(kit.db, INES.holder))?.getTime() ?? Infinity
    expect((asFirm.directOrdersShownAt?.getTime() ?? 0) > joinedAt).toBe(true)
    const activity = value(await getDashboard(kit.db, firm, { scope: 'firm', since: new Date(0) }))
      .activity.filter((a) => a.holderId === INES.holder)
      .map((a) => a.action)
    expect(activity).toEqual(['holder.direct_orders_shown'])
    const switchLines = async (rights: typeof firm) =>
      value(await holderHistory(kit.db, rights, INES.holder, { limit: 100 }))
        .items.filter((l) => l.subject.type === 'holder')
        .map((l) => l.action)
    expect(await switchLines(firm)).toEqual(['holder.direct_orders_shown'])
    expect(await switchLines(await kit.rights(INES.user, 'investor'))).toEqual([
      'holder.direct_orders_shown',
      'holder.direct_orders_hidden',
      'holder.direct_orders_shown',
    ])
    expect(
      value(await listSubscriptions(kit.db, firm, { holderId: INES.holder })).items.map(
        (s) => s.id,
      ),
    ).toEqual([direct])
    const [sub] = await kit.db.select().from(t.subscription).where(eq(t.subscription.id, direct))
    expect(await kit.db.transaction(async (tx) => adviserUsers(tx, sub as never))).toEqual([])
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: false }))
    expect(await told()).toEqual([shownBefore + 1, hiddenBefore + 1])
    const [notice] = await noticesTo(BREVANDEL_ADVISER, 'DIRECT_ORDERS_HIDDEN')
    expect(notice?.target).toBe(`/clients/${INES.holder}`)
    expect(await can('subscription.read', 'subscription', direct)).toBe(false)
    expect(value(await getHolder(kit.db, firm, INES.holder)).directOrdersShownAt).toBeNull()
    expect(
      value(await getDashboard(kit.db, firm, { scope: 'firm', since: new Date(0) }))
        .activity.filter((a) => a.holderId === INES.holder)
        .map((a) => a.action),
    ).toEqual(['holder.direct_orders_hidden', 'holder.direct_orders_shown'])
    expect(await switchLines(firm)).toEqual([
      'holder.direct_orders_hidden',
      'holder.direct_orders_shown',
    ])
    const lines = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, INES.holder),
          sql`${t.timelineEvent.action} LIKE 'holder.direct_orders_%'`,
        ),
      )
      .orderBy(asc(t.timelineEvent.occurredAt), asc(t.timelineEvent.id))
    // Shown before a firm, off again at the acceptance, shown, hidden.
    expect(lines.map((l) => l.action)).toEqual([
      'holder.direct_orders_shown',
      'holder.direct_orders_hidden',
      'holder.direct_orders_shown',
      'holder.direct_orders_hidden',
    ])
  })

  it('hides her direct units from every read of the firm while she does not show them', async () => {
    const firm = await kit.rights(BREVANDEL_ADVISER, 'partner')
    // A report of VCE 3 for its holders and their advisers.
    const [report] = await kit.db
      .insert(t.document)
      .values({
        class: 'generic',
        category: 'report',
        title: 'Rapport de démonstration',
        storageKey: `test/relation-${randomUUID()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        fundId: vce,
        visibility: 'fund_holders',
        publishedAt: new Date(),
      })
      .returning({ id: t.document.id })
    // And a page of the fund open to all (catalogue): every firm may read it, but only one with
    // units in the fund is told of it in its activity.
    const [page] = await kit.db
      .insert(t.document)
      .values({
        class: 'generic',
        category: 'report',
        title: 'Page de démonstration',
        storageKey: `test/relation-${randomUUID()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        source: 'test',
        fundId: vce,
        visibility: 'catalogue',
        publishedAt: new Date(),
      })
      .returning({ id: t.document.id })
    const reads = async () => {
      const clients = value(await listClients(kit.db, firm, {}))
      const line = clients.items.find((c) => c.id === INES.holder)
      return {
        listed: Boolean(line),
        funds: line?.funds.map((f) => f.id) ?? [],
        valued: Boolean(line?.value),
        held: Boolean((await eligibleFor(kit.db, firm))?.held.has(vceClass)),
        report: (
          await authorize(kit.db, firm, 'document.read', {
            kind: 'document',
            id: report?.id as string,
          })
        ).allowed,
        // The fund's new document in the firm's « Activité récente ».
        inActivity: value(
          await getDashboard(kit.db, firm, { scope: 'firm', since: new Date(0) }),
        ).activity.some((a) => a.id === report?.id),
        pageInActivity: value(
          await getDashboard(kit.db, firm, { scope: 'firm', since: new Date(0) }),
        ).activity.some((a) => a.id === page?.id),
      }
    }
    // Her client line stays, with no fund and no value of the units she bought alone.
    expect(await reads()).toEqual({
      listed: true,
      funds: [],
      valued: false,
      held: false,
      report: false,
      inActivity: false,
      pageInActivity: false,
    })
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: true }))
    expect(await reads()).toEqual({
      listed: true,
      funds: [vce],
      valued: true,
      held: true,
      report: true,
      inActivity: true,
      pageInActivity: true,
    })
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: false }))
    // A line of her switch written at the very instant she joined the firm, unmarked: it belongs
    // to the change of firm, and the firm reads it neither in its activity nor in her history.
    const joined = await joinedFirmAt(kit.db, INES.holder)
    expect(joined instanceof Date).toBe(true)
    const switchOf = async () => ({
      activity: value(await getDashboard(kit.db, firm, { scope: 'firm', since: new Date(0) }))
        .activity.filter((a) => a.holderId === INES.holder)
        .map((a) => a.action),
      history: value(await holderHistory(kit.db, firm, INES.holder, { limit: 100 }))
        .items.filter((l) => l.subject.type === 'holder')
        .map((l) => l.action),
    })
    const before = await switchOf()
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'holder',
      subjectId: INES.holder,
      holderId: INES.holder,
      actorUserId: INES.user,
      source: 'in_app',
      action: 'holder.direct_orders_hidden',
      after: { directOrdersShown: false },
      occurredAt: joined as Date,
    })
    expect(await switchOf()).toEqual(before)
    // Nor a line marked as the change of firm's, whenever it is written.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'holder',
      subjectId: INES.holder,
      holderId: INES.holder,
      actorUserId: INES.user,
      source: 'in_app',
      action: 'holder.direct_orders_hidden',
      after: { directOrdersShown: false, firmChanged: true },
      occurredAt: new Date((joined as Date).getTime() + 1),
    })
    expect(await switchOf()).toEqual(before)
  })

  it('in a class she also bought through the firm, reads only the firm’s share', async () => {
    // Through Brevandel: 37 000 units. A distribution on her 100 000 units, then a redemption of
    // 70 000, which takes her 63 000 direct units first.
    const [advised] = await kit.db
      .insert(t.subscription)
      .values({
        reference: 'DEMO-RELATION-ADVISED',
        holderId: INES.holder,
        fundId: vce,
        shareClassId: vceClass,
        channel: 'advised',
        adviserFirmId: BREVANDEL,
        amount: 600_000,
        status: 'under_review',
        ownerRole: 'middle_office',
        initiatorUserId: BREVANDEL_ADVISER,
      })
      .returning({ id: t.subscription.id })
    await kit.db.insert(t.operation).values([
      {
        holderId: INES.holder,
        shareClassId: vceClass,
        type: 'subscription',
        unitsScaled: 37_000,
        amount: 600_000,
        valueDate: '2026-07-15',
        subscriptionId: advised?.id,
      },
      {
        holderId: INES.holder,
        shareClassId: vceClass,
        type: 'distribution',
        unitsScaled: 0,
        amount: 10_000,
        valueDate: '2026-08-01',
      },
      {
        holderId: INES.holder,
        shareClassId: vceClass,
        type: 'redemption',
        unitsScaled: 70_000,
        amount: 1_200_000,
        valueDate: '2026-09-01',
      },
    ])
    await kit.db
      .update(t.position)
      .set({ unitsScaled: 30_000 })
      .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
    const firm = await firmHoldings(BREVANDEL_ADVISER, INES.holder)
    const line = firm.positions.positions.find((p) => p.shareClass.id === vceClass)
    expect(line).toMatchObject({
      unitsScaled: 30_000,
      // 37 % of the distribution: the firm's 37 000 units of her 100 000 on its date.
      distributed: 3_700,
      // 7 000 of the 70 000 units redeemed were the firm's.
      redeemed: 120_000,
    })
    expect(line?.operations.map((o) => [o.type, o.unitsScaled, o.amount])).toEqual([
      ['subscription', 37_000, 600_000],
      ['distribution', 0, 3_700],
      ['redemption', 7_000, 120_000],
    ])
    expect(firm.said.includes(direct)).toBe(false)
    // The reads in SQL (dashboard, clients, held classes, reports) count the same units.
    const [units] = await kit.db
      .select({ units: firmUnits })
      .from(t.position)
      .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
    expect(units?.units).toBe(30_000)
    // Shown, none of the 30 000 is hers alone: the redemption took her direct units first.
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: true }))
    const shown = await firmHoldings(BREVANDEL_ADVISER, INES.holder)
    expect(shown.positions.positions.find((p) => p.shareClass.id === vceClass)?.direct).toBeNull()
    expect(shown.assets).toMatchObject({ direct: 0, directClients: 0 })
    // A later direct order of 5 000 units: of the 35 000 the firm reads, 5 000 are hers alone, the
    // same in the position, its total, the firm's assets and the fund's bar.
    const [later] = await kit.db
      .insert(t.operation)
      .values({
        holderId: INES.holder,
        shareClassId: vceClass,
        type: 'subscription',
        unitsScaled: 5_000,
        amount: 80_000,
        valueDate: '2026-10-01',
        subscriptionId: direct,
      })
      .returning({ id: t.operation.id })
    await kit.db
      .update(t.position)
      .set({ unitsScaled: 35_000 })
      .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
    try {
      // Off, the firm reads the 30 000 units it sold and nothing of hers.
      value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: false }))
      const off = await firmHoldings(BREVANDEL_ADVISER, INES.holder)
      expect(off.positions.positions.find((p) => p.shareClass.id === vceClass)).toMatchObject({
        unitsScaled: 30_000,
        direct: null,
      })
      expect(off.assets).toMatchObject({ direct: 0, directClients: 0 })
      expect(off.assets.byFund.find((f) => f.id === vce)?.direct).toBe(0)
      const [hiddenSql] = await kit.db
        .select({ units: firmDirectUnits })
        .from(t.position)
        .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
      expect(hiddenSql?.units).toBe(0)
      value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: true }))
      const mixed = await firmHoldings(BREVANDEL_ADVISER, INES.holder)
      const part = mixed.positions.positions.find((p) => p.shareClass.id === vceClass)
      expect(part?.unitsScaled).toBe(35_000)
      expect(part?.direct?.unitsScaled).toBe(5_000)
      const v = part?.direct?.value ?? 0
      expect(v > 0 && v < (part?.value ?? 0)).toBe(true)
      expect(mixed.positions.totals.directValue).toBe(v)
      expect(mixed.assets).toMatchObject({ direct: v, directClients: 1 })
      expect(mixed.assets.byFund.find((f) => f.id === vce)?.direct).toBe(v)
      const [sqlUnits] = await kit.db
        .select({ units: firmDirectUnits })
        .from(t.position)
        .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
      expect(sqlUnits?.units).toBe(5_000)
      // « Souscrite en direct » on the firm's « Activité récente »: her switch's lines and her own
      // order's, not the firm's order's.
      for (const subjectId of [direct, advised?.id as string]) {
        await kit.db.insert(t.timelineEvent).values({
          subjectType: 'subscription',
          subjectId,
          holderId: INES.holder,
          actorUserId: INES.user,
          source: 'in_app',
          action: 'subscription.signed',
        })
      }
      const board = value(
        await getDashboard(kit.db, await kit.rights(BREVANDEL_ADVISER, 'partner'), {
          scope: 'firm',
          since: new Date(0),
        }),
      ).activity.filter((a) => a.holderId === INES.holder)
      const marked = (id: string) => board.find((a) => a.subjectId === id)?.direct
      expect([marked(direct), marked(advised?.id as string), marked(INES.holder)]).toEqual([
        true,
        false,
        true,
      ])
      // Redeemed after the NAV's date, they are gone from the value, as from the units held
      // (foundations 4.4: every flow up to today).
      const [out] = await kit.db
        .insert(t.operation)
        .values({
          holderId: INES.holder,
          shareClassId: vceClass,
          type: 'redemption',
          unitsScaled: 5_000,
          amount: 80_000,
          valueDate: '2026-11-20',
        })
        .returning({ id: t.operation.id })
      await kit.db
        .update(t.position)
        .set({ unitsScaled: 30_000 })
        .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
      const after = (await firmHoldings(BREVANDEL_ADVISER, INES.holder)).positions
      expect(after.positions.find((p) => p.shareClass.id === vceClass)?.direct).toBe(null)
      expect(after.totals.directValue).toBe(0)
      // The dashboard values the units held today: none of hers is left.
      expect((await firmHoldings(BREVANDEL_ADVISER, INES.holder)).assets.direct).toBe(0)
      await kit.db.delete(t.operation).where(eq(t.operation.id, out?.id as string))
      // Units moved out by a transfer, which no walk counts: her part never exceeds the position.
      const [moved] = await kit.db
        .insert(t.operation)
        .values({
          holderId: INES.holder,
          shareClassId: vceClass,
          type: 'transfer',
          unitsScaled: -33_000,
          amount: 0,
          valueDate: '2026-10-02',
        })
        .returning({ id: t.operation.id })
      await kit.db
        .update(t.position)
        .set({ unitsScaled: 2_000 })
        .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
      try {
        const capped = await firmHoldings(BREVANDEL_ADVISER, INES.holder)
        const small = capped.positions.positions.find((p) => p.shareClass.id === vceClass)
        expect(small?.unitsScaled).toBe(2_000)
        expect(small?.direct).toEqual({ unitsScaled: 2_000, value: small?.value })
        const [cappedSql] = await kit.db
          .select({ units: firmDirectUnits })
          .from(t.position)
          .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
        expect(cappedSql?.units).toBe(2_000)
      } finally {
        await kit.db.delete(t.operation).where(eq(t.operation.id, moved?.id as string))
      }
    } finally {
      await kit.db.delete(t.operation).where(eq(t.operation.id, later?.id as string))
      await kit.db
        .update(t.position)
        .set({ unitsScaled: 30_000 })
        .where(and(eq(t.position.holderId, INES.holder), eq(t.position.shareClassId, vceClass)))
    }
    value(await showDirectOrders(kit.db, await as(INES.user), INES.holder, { shown: false }))
    // She reads all of it.
    const own = value(
      await listPositions(kit.db, await kit.rights(INES.user, 'investor'), INES.holder),
    ).positions.find((p) => p.shareClass.id === vceClass)
    expect(own).toMatchObject({ unitsScaled: 30_000, distributed: 10_000, redeemed: 1_200_000 })
  })
})

describe('sales closes a request (BO-25-relation-clore)', () => {
  it('with a reason kept from her, an optional e-mail without reason or fund', async () => {
    const asked = value(await requestIntroduction(kit.db, await as(OPHELIE.user), { fundId: vyo }))
    const w = await sales()
    expect(
      refusal(await closeIntroduction(kit.db, await kit.middle(), asked.id, { reason: 'other' })),
    ).toEqual({ ok: false, status: 404 })
    expect(refusal(await closeIntroduction(kit.db, w, asked.id, {}))).toMatchObject({
      status: 400,
      fields: { reason: 'required' },
    })
    expect(
      refusal(await closeIntroduction(kit.db, w, asked.id, { reason: 'bored', tellClient: 'yes' })),
    ).toMatchObject({ status: 400, fields: { reason: 'invalid', tellClient: 'invalid' } })
    value(
      await closeIntroduction(kit.db, w, asked.id, {
        reason: 'unreachable',
        note: 'Trois appels sans réponse.',
        tellClient: true,
      }),
    )
    expect((await tasksOf(asked.id)).map((x) => x.status)).toEqual(['done'])
    // BO-31 « Demande close sans suite le … »: never proposed, no adviser nor firm.
    const closedAt = (await rowOf(asked.id))?.closedAt
    expect([closedAt instanceof Date, await header(OPHELIE.holder)]).toEqual([
      true,
      expect.objectContaining({
        status: 'closed',
        statusAt: closedAt,
        adviserName: null,
        firmName: null,
      }),
    ])
    const [mail] = await mailTo(OPHELIE.user, 'introduction.closed')
    const said = JSON.stringify(mail?.params)
    expect(said.includes('unreachable') || said.includes('VYO') || said.includes('Trois')).toBe(
      false,
    )
    const [event] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, asked.id),
          eq(t.timelineEvent.action, 'introduction.closed'),
        ),
      )
    expect(event?.visibleToClient).toBe('no')
    const view = value(
      await introductionForStaff(kit.db, await kit.rights(PEOPLE.sales, 'backoffice'), asked.id),
    )
    expect(view.closure).toMatchObject({ reason: 'unreachable', toldClient: true })
    expect(view.closure?.email?.message.includes('Ophélie')).toBe(true)
    const [hers] = value(
      await introductionsForClient(kit.db, await kit.rights(OPHELIE.user, 'investor')),
    )
    expect(hers?.status).toBe('closed')
    expect(JSON.stringify(hers).includes('unreachable')).toBe(false)
    expect(
      refusal(await closeIntroduction(kit.db, w, asked.id, { reason: 'other' })),
    ).toMatchObject({
      status: 409,
    })
    // A closed request never reopens; she may ask again.
    expect(
      value(await requestIntroduction(kit.db, await as(OPHELIE.user), { fundId: vyo })).created,
    ).toBe(true)
  })

  it('lists her closed request in her record’s history, for staff only (BO-31)', async () => {
    const [closed] = await kit.db
      .select({ id: t.adviserIntroduction.id })
      .from(t.adviserIntroduction)
      .where(
        and(
          eq(t.adviserIntroduction.holderId, OPHELIE.holder),
          eq(t.adviserIntroduction.status, 'closed'),
        ),
      )
    const ofRequest = async (rights: Awaited<ReturnType<typeof kit.rights>>) =>
      value(await holderHistory(kit.db, rights, OPHELIE.holder, { limit: 100 })).items.filter(
        (l) => l.subject.type === 'adviser_introduction' && l.subject.id === closed?.id,
      )
    // Every staff role that reads her record: the middle office, compliance, sales who closes it,
    // the administrator.
    for (const who of [PEOPLE.middle, PEOPLE.compliance, PEOPLE.sales, PEOPLE.admin]) {
      const staff = await ofRequest(await kit.rights(who, 'backoffice'))
      expect(staff.map((l) => l.action)).toEqual([
        'introduction.closed',
        'holder.adviser_requested',
      ])
      expect(staff[0]?.subject).toMatchObject({ status: 'closed', fund: { id: vyo } })
    }
    // Its share class, « Depuis la page de VYO, part A1 » (BO-31-historique-relation).
    const [asked] = await kit.db
      .select({ id: t.shareClass.id, code: t.shareClass.code })
      .from(t.adviserIntroduction)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.adviserIntroduction.shareClassId))
      .where(eq(t.adviserIntroduction.id, closed?.id as string))
    const staffLines = await ofRequest(await kit.rights(PEOPLE.middle, 'backoffice'))
    expect(asked?.code ? staffLines[0]?.subject : null).toMatchObject({ shareClass: asked })
    // BO-31's header reads her latest request, of the several she made.
    const hers = await kit.db
      .select({ id: t.adviserIntroduction.id })
      .from(t.adviserIntroduction)
      .where(eq(t.adviserIntroduction.holderId, OPHELIE.holder))
      .orderBy(desc(t.adviserIntroduction.requestedAt))
    const header = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), OPHELIE.holder),
    ) as { adviserRequest?: { id: string } | null }
    expect([hers.length > 1, header.adviserRequest?.id]).toEqual([true, hers[0]?.id])
    // Another holder's history lists her own requests only.
    const ines = await kit.db
      .select({ id: t.adviserIntroduction.id })
      .from(t.adviserIntroduction)
      .where(eq(t.adviserIntroduction.holderId, INES.holder))
    const inesLines = value(
      await holderHistory(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), INES.holder, {
        limit: 100,
      }),
    ).items.filter((l) => l.subject.type === 'adviser_introduction')
    expect(inesLines.length > 0).toBe(true)
    expect(inesLines.every((l) => ines.some((r) => r.id === l.subject.id))).toBe(true)
    // « Conseiller proposé : {nom} », « Cabinet {nom} prévenu »: each proposal with its own names,
    // the firm she declined and the one proposed next.
    const nameOf = async (id: string) =>
      (
        await kit.db
          .select({ name: t.appUser.displayName })
          .from(t.appUser)
          .where(eq(t.appUser.id, id))
      )[0]?.name
    const firmOf = async (id: string) =>
      (
        await kit.db
          .select({ name: t.organisation.legalName })
          .from(t.organisation)
          .where(eq(t.organisation.id, id))
      )[0]?.name
    const proposals = inesLines
      .filter((l) => l.action === 'introduction.proposed')
      .map((l) => JSON.stringify([l.after?.adviserName, l.after?.firmName]))
    for (const [adviser, firm] of [
      [LORMEL_ADVISER, LORMEL],
      [BREVANDEL_ADVISER, BREVANDEL],
    ] as const) {
      const names = [await nameOf(adviser), await firmOf(firm)]
      expect(names.every(Boolean) && proposals.includes(JSON.stringify(names))).toBe(true)
    }
    // She reads her requests on her own screens, in her words: not here.
    expect(await ofRequest(await kit.rights(OPHELIE.user, 'investor'))).toEqual([])
    // Nor does a firm read here a request of its client, which another firm was proposed first.
    const firmLines = value(
      await holderHistory(kit.db, await kit.rights(BREVANDEL_ADVISER, 'partner'), INES.holder, {
        limit: 100,
      }),
    ).items
    expect(firmLines.some((l) => l.subject.type === 'adviser_introduction')).toBe(false)
  })

  it('masks the address of an account born of the direct sign-up', async () => {
    await kit.db.transaction((tx) => recordAccountCreated(tx, OPHELIE.user, new Date(), 'sign_up'))
    const [open] = await kit.db
      .select()
      .from(t.adviserIntroduction)
      .where(
        and(
          eq(t.adviserIntroduction.holderId, OPHELIE.holder),
          eq(t.adviserIntroduction.status, 'requested'),
        ),
      )
    const view = value(
      await introductionForStaff(
        kit.db,
        await kit.rights(PEOPLE.sales, 'backoffice'),
        open?.id as string,
        'demo.mailbox@example.test',
      ),
    )
    expect(view.holder.email?.startsWith('•••@')).toBe(true)
    expect(view.holder.email?.includes('ophelie')).toBe(false)
  })
})

describe('once she has a firm', () => {
  it('asks for another adviser once a firm’s invitation expired or was withdrawn', async () => {
    const w = await as(OPHELIE.user)
    const first = value(await requestIntroduction(kit.db, w, { fundId: vyo }))
    const another = (who: Awaited<ReturnType<typeof as>>, id: string) =>
      askAnotherAdviser(kit.db, who, id)
    const opened = async () =>
      (
        await kit.db
          .select()
          .from(t.adviserIntroduction)
          .where(eq(t.adviserIntroduction.holderId, OPHELIE.holder))
      ).filter((r) => r.status !== 'closed' && r.status !== 'accepted')
    // Nothing proposed yet: sales holds her request, nothing changes.
    expect(value(await another(w, first.id))).toEqual({ id: first.id, to: first.to })
    const proposeAndInvite = async (id: string, firm: string, adviser: string) => {
      value(
        await proposeIntroduction(kit.db, await sales(), id, {
          adviserFirmId: firm,
          adviserUserId: adviser,
          message: MESSAGE,
        }),
      )
      return value(
        await inviteFromIntroduction(kit.db, await partner(adviser), CONFIG, id, {
          referentAdviserId: adviser,
          message: MESSAGE,
        }),
      ).invitationId
    }
    const sent = await proposeAndInvite(first.id, LORMEL, LORMEL_ADVISER)
    // An open invitation is answered on its own; not someone else's request, nor by staff.
    expect(refusal(await another(w, first.id))).toMatchObject({ status: 409, current: 'invited' })
    expect(refusal(await another(await as(INES.user), first.id))).toEqual({
      ok: false,
      status: 404,
    })
    expect(refusal(await another(await sales(), first.id))).toEqual({ ok: false, status: 404 })
    // Left without an answer past its end: the request closes, by her, and a new one goes to
    // sales; no firm is told, the firm that invited her reads it no more.
    await kit.db
      .update(t.invitation)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(t.invitation.id, sent))
    const told = (await noticesTo(LORMEL_ADVISER, 'INTRO_ANSWERED')).length
    const second = value(await another(w, first.id))
    expect(second.id).not.toBe(first.id)
    expect(await rowOf(first.id)).toMatchObject({
      status: 'closed',
      closedReason: 'other',
      closedBy: OPHELIE.user,
    })
    expect((await tasksOf(first.id)).every((x) => x.status === 'done')).toBe(true)
    expect(await rowOf(second.id)).toMatchObject({ status: 'requested', fundId: vyo })
    expect((await tasksOf(second.id)).map((x) => x.status)).toEqual(['open'])
    expect((await noticesTo(LORMEL_ADVISER, 'INTRO_ANSWERED')).length).toBe(told)
    expect(
      value(await introductionsForFirm(kit.db, await kit.rights(LORMEL_ADVISER, 'partner'))).some(
        (r: { id: string }) => r.id === first.id,
      ),
    ).toBe(false)
    // The firm can no longer resend it; she still reads it as expired; asking again on it
    // answers the request sales holds and opens no other.
    expect(
      refusal(
        await manage(
          kit.db,
          await partner(LORMEL_ADVISER),
          startLinkTo('x').invitation,
          sent,
          'resend',
        ),
      ),
    ).toEqual({ ok: false, status: 404 })
    const hersNow = async (id: string) =>
      value(await introductionsForClient(kit.db, await kit.rights(OPHELIE.user, 'investor'))).find(
        (r) => r.id === id,
      )
    expect((await hersNow(first.id))?.lastInvitation?.status).toBe('expired')
    expect(value(await another(w, first.id))).toEqual({ id: second.id, to: first.to })
    expect((await opened()).map((r) => r.id)).toEqual([second.id])
    // Withdrawn by the firm proposed now: the same.
    const next = await proposeAndInvite(second.id, BREVANDEL, BREVANDEL_ADVISER)
    value(
      await manage(
        kit.db,
        await partner(BREVANDEL_ADVISER),
        startLinkTo('x').invitation,
        next,
        'revoke',
      ),
    )
    const third = value(await another(w, second.id))
    expect([third.id === second.id, (await rowOf(second.id))?.status]).toEqual([false, 'closed'])
    expect((await hersNow(second.id))?.lastInvitation).toMatchObject({
      status: 'revoked',
      firm: { name: 'Brevandel Patrimoine' },
    })
    // A withdrawn invitation of an earlier firm, sales having proposed another since: the
    // request sales holds stays as it is.
    const old = await proposeAndInvite(third.id, BREVANDEL, BREVANDEL_ADVISER)
    value(
      await manage(
        kit.db,
        await partner(BREVANDEL_ADVISER),
        startLinkTo('x').invitation,
        old,
        'revoke',
      ),
    )
    await kit.db
      .update(t.adviserIntroduction)
      .set({ proposedAt: new Date(Date.now() + 60_000) })
      .where(eq(t.adviserIntroduction.id, third.id))
    expect(value(await another(w, third.id))).toEqual({ id: third.id, to: first.to })
    expect((await rowOf(third.id))?.status).toBe('proposed')
    // Her own decline: sales holds the request; nothing changes.
    await kit.db
      .update(t.adviserIntroduction)
      .set({ proposedAt: new Date(Date.now() - 3_600_000) })
      .where(eq(t.adviserIntroduction.id, third.id))
    const mine = value(
      await inviteFromIntroduction(kit.db, await partner(BREVANDEL_ADVISER), CONFIG, third.id, {
        referentAdviserId: BREVANDEL_ADVISER,
        message: MESSAGE,
      }),
    ).invitationId
    value(await declineIntroduction(kit.db, w, mine))
    expect(value(await another(w, third.id))).toEqual({ id: third.id, to: first.to })
    expect((await rowOf(third.id))?.status).toBe('declined')
    // Closed by sales: a new request, as « Être mis en relation » opens one.
    value(await closeIntroduction(kit.db, await sales(), third.id, { reason: 'other' }))
    const fourth = value(await another(w, third.id))
    expect([fourth.id === third.id, (await rowOf(fourth.id))?.status]).toEqual([false, 'requested'])
    // Closed, so that her next requests start afresh.
    value(await closeIntroduction(kit.db, await sales(), fourth.id, { reason: 'other' }))
  })

  it('closes her other requests, revokes their invitations, and refuses them any step', async () => {
    // A second fund sold with an adviser only, for this case: QFC, which Hélianthe offers.
    const [qfc] = await kit.db
      .update(t.fund)
      .set({ adviserOnly: true })
      .where(eq(t.fund.shortName, 'QFC'))
      .returning({ id: t.fund.id })
    const w = await as(OPHELIE.user)
    const onEpso = value(await requestIntroduction(kit.db, w, { fundId: vyo }))
    const onIec = value(await requestIntroduction(kit.db, w, { fundId: qfc?.id }))
    for (const [id, firm, adviser] of [
      [onEpso.id, LORMEL, LORMEL_ADVISER],
      [onIec.id, HELIANTHE, PEOPLE.adviser],
    ] as const) {
      value(
        await proposeIntroduction(kit.db, await sales(), id, {
          adviserFirmId: firm,
          adviserUserId: adviser,
          message: MESSAGE,
        }),
      )
    }
    const viaLormel = value(
      await inviteFromIntroduction(kit.db, await partner(LORMEL_ADVISER), CONFIG, onEpso.id, {
        referentAdviserId: LORMEL_ADVISER,
        message: MESSAGE,
      }),
    )
    const viaHelianthe = value(
      await inviteFromIntroduction(kit.db, await partner(PEOPLE.adviser), CONFIG, onIec.id, {
        referentAdviserId: PEOPLE.adviser,
        message: MESSAGE,
      }),
    )
    value(await acceptIntroduction(kit.db, w, viaLormel.invitationId))
    const other = await rowOf(onIec.id)
    expect(other).toMatchObject({ status: 'closed', closedReason: 'other', closedBy: OPHELIE.user })
    expect((await tasksOf(onIec.id)).every((x) => x.status === 'done')).toBe(true)
    const helianthe = await kit.rights(PEOPLE.adviser, 'partner')
    expect(value(await introductionsForFirm(kit.db, helianthe))).toEqual([])
    expect(
      refusal(await acceptIntroduction(kit.db, await as(OPHELIE.user), viaHelianthe.invitationId)),
    ).toMatchObject({ status: 409, current: 'revoked' })
    // Were two acceptances to cross, the second finds her firm: as if this one were still open.
    await kit.db
      .update(t.invitation)
      .set({ revokedAt: null })
      .where(eq(t.invitation.id, viaHelianthe.invitationId))
    await kit.db
      .update(t.adviserIntroduction)
      .set({ status: 'invited', closedReason: null, closedBy: null, closedAt: null })
      .where(eq(t.adviserIntroduction.id, onIec.id))
    expect(
      refusal(await acceptIntroduction(kit.db, await as(OPHELIE.user), viaHelianthe.invitationId)),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'has_adviser' })
    expect((await holderRow(OPHELIE.holder))?.adviserFirmId).toBe(LORMEL)
    // Nor is it proposed or invited again.
    await kit.db
      .update(t.adviserIntroduction)
      .set({ status: 'proposed', invitationId: null })
      .where(eq(t.adviserIntroduction.id, onIec.id))
    expect(
      refusal(
        await inviteFromIntroduction(kit.db, await partner(PEOPLE.adviser), CONFIG, onIec.id, {
          referentAdviserId: PEOPLE.adviser,
          message: MESSAGE,
        }),
      ),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'has_adviser' })
    await kit.db
      .update(t.adviserIntroduction)
      .set({ status: 'declined' })
      .where(eq(t.adviserIntroduction.id, onIec.id))
    expect(
      refusal(
        await proposeIntroduction(kit.db, await sales(), onIec.id, {
          adviserFirmId: LORMEL,
          adviserUserId: LORMEL_ADVISER,
          message: MESSAGE,
        }),
      ),
    ).toEqual({ ok: false, status: 409, error: 'gate', gate: 'has_adviser' })
  })
})

describe('the schema of a request', () => {
  const base = () => ({
    holderId: INES.holder,
    fundId: vce,
    shareClassId: vceClass,
    requestedBy: INES.user,
    requestedAt: new Date(),
  })
  const refused = async (values: Record<string, unknown>) => {
    try {
      await kit.db.insert(t.adviserIntroduction).values({ ...base(), ...values } as never)
      return 'inserted'
    } catch (e) {
      return String((e as { cause?: { constraint?: string } }).cause?.constraint ?? e)
    }
  }

  it('holds a proposal whole, each status with what it needs, a closure whole', async () => {
    expect(await refused({ status: 'proposed' })).toBe('adviser_introduction_status_whole')
    expect(await refused({ adviserFirmId: LORMEL })).toBe('adviser_introduction_proposal_whole')
    expect(await refused({ status: 'closed' })).toBe('adviser_introduction_closure_whole')
    expect(await refused({ closedNote: 'x' })).toBe('adviser_introduction_closure_whole')
  })

  it('keeps one open request per holder and fund', async () => {
    expect(await refused({})).toBe('inserted')
    expect(await refused({})).toBe('adviser_introduction_open_key')
  })
})

describe('BO-94 « File de travail »', () => {
  it('changes the delays of a kind, refuses a broken one, and keeps their history', async () => {
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const next = { ...TASK_DELAYS_DEFAULT, adviser_request: { role: 'sales', delay: 3, alert: 1 } }
    expect(
      refusal(
        await updateParameter(kit.db, admin, TASK_DELAYS_PARAMETER, {
          adviser_request: { role: 'sales', delay: 1, alert: 2 },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { 'adviser_request.alert': 'alert_after_due' } })
    value(await updateParameter(kit.db, admin, TASK_DELAYS_PARAMETER, next))
    const [line] = value(await parameterHistory(kit.db, admin, TASK_DELAYS_PARAMETER))
    expect(line?.after).toEqual(next)
    expect(line?.before).toEqual(TASK_DELAYS_DEFAULT)
    expect(line?.by).toMatchObject({ id: PEOPLE.admin })
    // A request asked from now on is due on the new delay.
    const romane: Investor = {
      user: randomUUID(),
      holder: randomUUID(),
      person: randomUUID(),
      email: 'demo.mailbox+relation-romane@example.test',
    }
    await directInvestor(romane, 'Romane')
    const asked = value(await requestIntroduction(kit.db, await as(romane.user), { fundId: vyo }))
    const [task] = await tasksOf(asked.id)
    const [row] = await kit.db
      .select({ at: t.adviserIntroduction.requestedAt })
      .from(t.adviserIntroduction)
      .where(eq(t.adviserIntroduction.id, asked.id))
    expect(task?.dueAt).toEqual(dueAtOf(row?.at as Date, 3))
    // Compliance changes none of it, and reads no history of it.
    expect(
      refusal(await parameterHistory(kit.db, await kit.compliance(), TASK_DELAYS_PARAMETER)),
    ).toEqual({ ok: false, status: 404 })
  })
})

describe('the client asks from « Mon conseiller », with no fund (INV-102)', () => {
  it('asks once while open; sales reads every firm with an agreement in force', async () => {
    const CLARA: Investor = {
      user: randomUUID(),
      holder: randomUUID(),
      person: randomUUID(),
      email: 'demo.mailbox+relation-clara@example.test',
    }
    await directInvestor(CLARA, 'Clara')
    const first = value(await requestIntroduction(kit.db, await as(CLARA.user), {}))
    expect(first).toMatchObject({ created: true, to: CLARA.email })
    const again = value(await requestIntroduction(kit.db, await as(CLARA.user), { fundId: null }))
    expect(again).toMatchObject({ id: first.id, created: false })
    expect((await rowOf(first.id))?.fundId).toBe(null)
    // BO-31 « Mise en relation demandée le … »: no adviser nor firm before a proposal.
    expect(await header(CLARA.holder)).toEqual({
      id: first.id,
      status: 'requested',
      requestedAt: (await rowOf(first.id))?.requestedAt,
      proposedAt: null,
      statusAt: (await rowOf(first.id))?.requestedAt,
      adviserName: null,
      firmName: null,
    })
    // Her space lists it with no fund; her history too.
    const [mine] = value(
      await introductionsForClient(kit.db, await kit.rights(CLARA.user, 'investor')),
    )
    expect([mine?.id, mine?.fund]).toEqual([first.id, null])
    // BO-25-relation: no fund nor class, the firms with any agreement in force.
    const staff = value(
      await introductionForStaff(kit.db, await kit.rights(PEOPLE.sales, 'backoffice'), first.id),
    )
    expect([staff.fund, staff.shareClass]).toEqual([null, null])
    const firms = staff.firms.map((f) => f.id)
    expect([LORMEL, BREVANDEL, HELIANTHE].every((id) => firms.includes(id))).toBe(true)
    const history = value(
      await holderHistory(kit.db, await kit.rights(PEOPLE.sales, 'backoffice'), CLARA.holder, {}),
    )
    const line = history.items.find((l) => l.subject.type === 'adviser_introduction')
    expect(line?.subject).toMatchObject({ id: first.id, fund: null, shareClass: null })
    // A proposal from no fund: any firm with an agreement in force.
    value(
      await proposeIntroduction(kit.db, await sales(), first.id, {
        adviserFirmId: LORMEL,
        adviserUserId: LORMEL_ADVISER,
        message: MESSAGE,
      }),
    )
    expect((await rowOf(first.id))?.status).toBe('proposed')
    // BO-31's header « Mise en relation proposée le … »: her latest request, staff's only.
    const row = await rowOf(first.id)
    const read = async (rights: Awaited<ReturnType<typeof kit.rights>>) =>
      (value(await getHolder(kit.db, rights, CLARA.holder)) as { adviserRequest?: unknown })
        .adviserRequest
    expect(await read(await kit.rights(PEOPLE.middle, 'backoffice'))).toEqual({
      id: first.id,
      status: 'proposed',
      requestedAt: row?.requestedAt,
      proposedAt: row?.proposedAt,
      statusAt: row?.proposedAt,
      ...(await proposal(LORMEL, LORMEL_ADVISER)),
    })
    expect(await read(await kit.rights(CLARA.user, 'investor'))).toBe(undefined)
    // Nor her firm's, on a client it reads: the field is not there at all.
    const firm = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), CLIENT_HOLDER),
    )
    expect('adviserRequest' in firm).toBe(false)
  })

  it('holds a fund with its class, and one open request with no fund, in the schema', async () => {
    const DORA: Investor = {
      user: randomUUID(),
      holder: randomUUID(),
      person: randomUUID(),
      email: 'demo.mailbox+relation-dora@example.test',
    }
    await directInvestor(DORA, 'Dora')
    const first = value(await requestIntroduction(kit.db, await as(DORA.user), {}))
    const [row] = await kit.db
      .select()
      .from(t.adviserIntroduction)
      .where(eq(t.adviserIntroduction.id, first.id))
    const { id: _, ...copy } = row as typeof t.adviserIntroduction.$inferSelect
    // A second open request with no fund, past the service: the partial unique index refuses it.
    await expect(kit.db.insert(t.adviserIntroduction).values(copy)).rejects.toMatchObject({
      cause: { constraint: 'adviser_introduction_open_no_fund_key' },
    })
    // A class without its fund means nothing to sales: refused.
    const [cls] = await kit.db.select({ id: t.shareClass.id }).from(t.shareClass).limit(1)
    await expect(
      kit.db
        .update(t.adviserIntroduction)
        .set({ shareClassId: cls?.id as string })
        .where(eq(t.adviserIntroduction.id, first.id)),
    ).rejects.toMatchObject({ cause: { constraint: 'adviser_introduction_fund_whole' } })
  })
})

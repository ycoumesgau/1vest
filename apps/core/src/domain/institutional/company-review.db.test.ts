import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { digest } from '../auth/secrets'
import { addFirmCompany } from '../clients/firm-companies'
import { withVisitor } from '../db/context'
import * as t from '../db/schema'
import { registerUpload } from '../documents/service'
import { memoryStorage } from '../documents/storage'
import { saveBlock } from '../files/blocks'
import { REGISTRY_CATEGORY } from '../files/registry-reading'
import { remindFileReview } from '../files/remind'
import { RESTRICTION_TASK, runFileSchedule } from '../files/reviews'
import { lock, requestFileInfo, submitFile, submitLocked } from '../files/service'
import { UPDATE_CANCELLED } from '../files/update'
import { menuCounts } from '../reads/counts'
import { timeline } from '../reads/index'
import { answerRequest } from '../requests/service'
import { seedId } from '../seed/ids'
import { type Kit, openKit, refusal, value } from '../test-kit'
import { record, type Writer } from '../write'
import {
  answerCompanyReport,
  confirmCompanySection,
  getCompanyReports,
  getCompanyReview,
  listCompanyReports,
  myCompanies,
  readCompanyDocument,
  reportCompanySection,
  reportOpen,
  reportScope,
  requestCompanyCode,
  resendCompanyFile,
  resentWhatOf,
  signCompanyFile,
  transmitCompanyReport,
} from './company-review'
import { sendSection } from './entity-file'
import { openEntityFile, sendEntityFileToHolder } from './entity-file-adviser'
import { saveEntityTax, signTaxForm } from './entity-tax'
import { openEntityUpdate } from './entity-update-service'
import { registryReportsOf, retainRegistry } from './registry-reports'

/**
 * #1247: the legal representative of a firm's company confirms its file section by section,
 * reports a value to the adviser who prepared it, and signs the two documents with one code; the
 * adviser answers or corrects, passes a register's value to 1vest, and sends it back.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const user = (key: string) => seedId('user', key)
const LESCURE = seedId('holder', 'client-lescure')
const LESCURE_PERSON = seedId('person', 'client-lescure')
const SECRET = 'a-test-secret-of-at-least-thirty-two-characters'
let REP: string
const CONFIG = {
  secret: SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}
let company: { holderId: string; fileId: string }

const julien = () => kit.as(user('adviser'), 'partner')
const rep = () => kit.as(REP, 'investor')
const review = async () => value(await getCompanyReview(kit.db, await rep(), company.holderId))
const state = async (key: string) => (await review()).sections.find((s) => s.key === key)?.state

const notices = (userId: string, code: string) =>
  kit.db
    .select()
    .from(t.notification)
    .where(and(eq(t.notification.recipientUserId, userId), eq(t.notification.code, code)))

/** An adviser's write in a section, as his ordinary writes leave it on the file. */
const adviserWrites = async (w: Writer, kind: string) =>
  kit.db.transaction((tx) =>
    record(tx, w, {
      subjectType: 'investor_file',
      subjectId: company.fileId,
      holderId: company.holderId,
      action: 'file.block_saved',
      after: { kind },
    }),
  )

/** The last « Renvoyer » on the file. */
const lastResent = async () =>
  (
    await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, company.fileId),
          eq(t.timelineEvent.action, 'company_file.report_resent'),
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
  )[0]

beforeAll(async () => {
  const [r] = await kit.db
    .select({ id: t.appUser.id })
    .from(t.appUser)
    .where(and(eq(t.appUser.personId, LESCURE_PERSON), eq(t.appUser.audience, 'investor')))
  REP = r?.id as string
  const w = await julien()
  company = value(
    await addFirmCompany(kit.db, w, LESCURE, {
      company: { registration: '900000074' },
      entityKind: 'holding',
    }),
  )
  value(await openEntityFile(kit.db, w, company.holderId))
  value(
    await saveEntityTax(kit.db, w, { holder: company.holderId }, { financialInstitution: 'no' }),
  )
  value(await sendEntityFileToHolder(kit.db, w, CONFIG, company.holderId))
})

describe('#1247: the file, to its representative alone', () => {
  it('reads five sections to confirm, the signature locked, who prepared it, powers to accept', async () => {
    const v = await review()
    expect(v.sections.map((s) => s.state)).toEqual(Array(5).fill('to_confirm'))
    expect(v.lock).toBe('sections')
    expect(v.preparedBy?.userId).toBe(user('adviser'))
    expect(v.signer.powersAcceptedAt).toBeNull()
    expect(v.signed).toBeNull()
    // His office, from the register's officers; the register of beneficial owners, read now
    // before the sending stores it: it names Thibault Lescure, whom no block declares yet.
    expect(v.signer.office).toBe('president')
    expect([v.beneficialOwners?.same, v.beneficialOwners?.names]).toEqual([
      false,
      ['Thibault Lescure'],
    ])
  })

  it('is not found for the adviser, another investor, or on behalf', async () => {
    for (const w of [await julien(), await kit.client()]) {
      expect(refusal(await getCompanyReview(kit.db, w, company.holderId))).toMatchObject({
        status: 404,
      })
    }
    const behalf = { ...(await rep()), onBehalfOfHolderId: LESCURE }
    expect(refusal(await getCompanyReview(kit.db, behalf, company.holderId))).toMatchObject({
      status: 404,
    })
    for (const w of [await kit.as(user('other-adviser'), 'partner'), await rep()]) {
      expect(refusal(await getCompanyReports(kit.db, w, company.holderId))).toMatchObject({
        status: 404,
      })
    }
  })

  it("is not found for another person who reads the company: the file is its signer's", async () => {
    const userId = (await kit.client()).rights.userId
    const [g] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId,
        scope: 'holder',
        role: 'signatory',
        holderId: company.holderId,
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    // Rights are read at each request: this one carries the grant.
    const other = await kit.as(userId, 'investor')
    try {
      expect(refusal(await getCompanyReview(kit.db, other, company.holderId))).toMatchObject({
        status: 404,
      })
      expect(value(await myCompanies(kit.db, other))).toEqual([])
    } finally {
      await kit.db
        .update(t.accessGrant)
        .set({ revokedAt: new Date() })
        .where(eq(t.accessGrant.id, g?.id as string))
    }
  })

  it('lists the company in « Vos sociétés », to sign', async () => {
    const mine = value(await myCompanies(kit.db, await rep()))
    expect(mine.map((c) => [c.holderId, c.state])).toEqual([[company.holderId, 'to_sign']])
    expect(value(await myCompanies(kit.db, await kit.client()))).toEqual([])
  })
})

describe('#1247: confirm, report, answer, correct, send back', () => {
  it('confirms a section once', async () => {
    value(await confirmCompanySection(kit.db, await rep(), company.holderId, 'identity'))
    expect(await state('identity')).toBe('confirmed')
    expect(
      refusal(await confirmCompanySection(kit.db, await rep(), company.holderId, 'identity')),
    ).toMatchObject({ status: 409 })
    expect(
      refusal(await confirmCompanySection(kit.db, await rep(), company.holderId, 'nothing')),
    ).toMatchObject({ status: 404 })
  })

  it('refuses a report without its text, too long, of an unknown section or piece', async () => {
    const w = await rep()
    for (const input of [
      { section: 'funds_and_account', field: 'source', text: ' ' },
      { section: 'funds_and_account', field: 'source', text: 'x'.repeat(1001) },
      { section: 'nowhere', field: 'source', text: 'Faux.' },
      { section: 'funds_and_account', field: 'Bad Field', text: 'Faux.' },
      {
        section: 'funds_and_account',
        field: 'source',
        text: 'Faux.',
        documentId: '00000000-0000-4000-8000-000000000000',
      },
    ]) {
      expect(refusal(await reportCompanySection(kit.db, w, company.holderId, input))).toMatchObject(
        { status: 400 },
      )
    }
  })

  it('reports a value to the adviser who prepared the file, who is told; the section waits', async () => {
    const v = value(
      await reportCompanySection(kit.db, await rep(), company.holderId, {
        section: 'funds_and_account',
        field: 'source',
        text: 'Les fonds viennent aussi de la trésorerie.',
      }),
    )
    const s = v.sections.find((x) => x.key === 'funds_and_account')
    expect(s?.state).toBe('reported')
    expect(s?.report?.text).toBe('Les fonds viennent aussi de la trésorerie.')
    expect(v.lock).toBe('reports')
    expect(await reportOpen(kit.db, company.fileId)).toBe(true)
    const [notice, ...again] = await notices(user('adviser'), 'COMPANY_FILE_REPORTED')
    expect(again).toEqual([])
    // « Voir et corriger »: the page that holds the company's line, its panel open.
    expect(notice?.target?.endsWith(`?signalement=${company.holderId}`)).toBe(true)
    // D2 v212 1: his line « Erreur signalée par … », counted in « Clients »; no other adviser's.
    const w = await julien()
    const [line, ...more] = await listCompanyReports(kit.db, w.rights)
    expect(more).toEqual([])
    expect(line).toMatchObject({
      holderId: company.holderId,
      sections: ['funds_and_account'],
      by: 'Thibault Lescure',
    })
    expect(line?.company.length).toBeGreaterThan(0)
    expect(notice?.target).toBe(`${line?.page}?signalement=${company.holderId}`)
    const counts = value(await menuCounts(kit.db, w.rights))
    expect(counts.sections.clients?.kinds['company_file.reported']).toBe(1)
    const other = await kit.as(user('other-adviser'), 'partner')
    expect(await listCompanyReports(kit.db, other.rights)).toEqual([])
    // The firm's head reads the company and does not answer: no line of hers, reading only.
    const head = await kit.as(user('adviser-admin'), 'partner')
    expect(value(await getCompanyReports(kit.db, head, company.holderId)).mine).toBe(false)
    expect(await listCompanyReports(kit.db, head.rights, { scope: 'mine' })).toEqual([])
    // A guided journey's visitor sees the seed's and their own, never another visitor's (PRD 6.2).
    const marked = randomUUID()
    await kit.db
      .update(t.holder)
      .set({ visitorId: marked })
      .where(eq(t.holder.id, company.holderId))
    try {
      const as = (visitor: string) =>
        withVisitor({ visitor, run: null, others: false, companions: [] }, () =>
          listCompanyReports(kit.db, head.rights),
        )
      expect(await as(randomUUID())).toEqual([])
      expect(await as(marked)).toHaveLength(1)
    } finally {
      await kit.db
        .update(t.holder)
        .set({ visitorId: null })
        .where(eq(t.holder.id, company.holderId))
    }
    // `?scope=`: mine, firm or none; anything else refused, never read as the firm's.
    expect(reportScope(null)).toEqual({})
    // A « Renvoyer » line written before the answers were counted says no count (as the history).
    expect(resentWhatOf({ sections: ['people'] })).toBeNull()
    expect(resentWhatOf({ sections: ['people', 'tax'], answered: ['tax'] })).toEqual({
      corrected: 1,
      answered: 1,
    })
    expect(reportScope('mine')).toEqual({ scope: 'mine' })
    expect(reportScope('firm')).toEqual({ scope: 'firm' })
    expect(reportScope('all')).toBeNull()
    expect(reportScope('')).toBeNull()
    // The menu counts her own only, whatever the lists show the firm (risk review).
    expect(
      value(await menuCounts(kit.db, head.rights)).sections.clients?.kinds['company_file.reported'],
    ).toBeUndefined()
    // « Ce qui attend le cabinet » (D2 v219 5): the firm's report, with whom it waits on.
    const [firmLine, ...firmMore] = await listCompanyReports(kit.db, head.rights)
    expect(firmMore).toEqual([])
    expect(firmLine?.assignee).toEqual({
      userId: user('adviser'),
      name: 'Julien Abadie',
      mine: false,
    })
    expect(line?.assignee.mine).toBe(true)
    expect(await listCompanyReports(kit.db, other.rights, { scope: 'firm' })).toEqual([])
    const read = value(await getCompanyReports(kit.db, w, company.holderId))
    expect(read).toMatchObject({ mine: true, resentAt: null, signer: { name: 'Thibault Lescure' } })
    // « Corriger » opens the step under his own client record, in the company's firm.
    const [own] = await kit.db
      .select({ id: t.holder.id, firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, read.signer?.clientId ?? '00000000-0000-0000-0000-000000000000'))
    const [co] = await kit.db
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(eq(t.holder.id, company.holderId))
    expect(own?.firm).toBe(co?.firm)
    // His client records elsewhere, or a later one in the firm, are never the one it opens.
    const [person] = await kit.db
      .select({ id: t.holder.personId })
      .from(t.holder)
      .where(eq(t.holder.id, own?.id ?? ''))
    const [elsewhere] = await kit.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(ne(t.organisation.id, co?.firm ?? ''))
      .limit(1)
    const extra = [
      { firm: elsewhere?.id, at: new Date('2020-01-01') },
      { firm: co?.firm, at: new Date('2099-01-01') },
    ].map((x) => ({
      id: randomUUID(),
      type: 'person' as const,
      personId: person?.id,
      channelOfOrigin: 'direct' as const,
      adviserFirmId: x.firm,
      createdAt: x.at,
    }))
    await kit.db.insert(t.holder).values(extra)
    expect(value(await getCompanyReports(kit.db, w, company.holderId)).signer?.clientId).toBe(
      own?.id,
    )
    await kit.db.delete(t.holder).where(
      inArray(
        t.holder.id,
        extra.map((x) => x.id),
      ),
    )
    expect(read.sentAt).not.toBeNull()
    // The household that holds the company, where its steps open without a client record (v219 3).
    expect(read.householdId).toBeNull()
    const [foyer] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: co?.firm ?? '', name: 'Foyer Lescure' })
      .returning({ id: t.household.id })
    await kit.db
      .update(t.holder)
      .set({ householdId: foyer?.id })
      .where(eq(t.holder.id, company.holderId))
    expect(value(await getCompanyReports(kit.db, w, company.holderId)).householdId).toBe(foyer?.id)
    await kit.db
      .update(t.holder)
      .set({ householdId: null })
      .where(eq(t.holder.id, company.holderId))
    await kit.db.delete(t.household).where(eq(t.household.id, foyer?.id ?? ''))
    // Reported, it is neither confirmed nor reported again.
    expect(
      refusal(
        await confirmCompanySection(kit.db, await rep(), company.holderId, 'funds_and_account'),
      ),
    ).toMatchObject({ status: 409 })
    expect(
      refusal(
        await reportCompanySection(kit.db, await rep(), company.holderId, {
          section: 'funds_and_account',
          field: 'source',
          text: 'Encore.',
        }),
      ),
    ).toMatchObject({ status: 409 })
  })

  it("holds the adviser's reminders while the report waits for him", async () => {
    const status = (to: 'draft' | 'update_due' | 'in_review') =>
      kit.db.update(t.investorFile).set({ status: to }).where(eq(t.investorFile.id, company.fileId))
    // A report left on a file gone to review holds nothing (the views' window, #1247).
    await status('in_review')
    expect(await reportOpen(kit.db, company.fileId)).toBe(false)
    await status('update_due')
    expect(await reportOpen(kit.db, company.fileId)).toBe(true)
    const due = new Date(Date.now() - 40 * 86_400_000)
    await kit.db
      .update(t.investorFile)
      .set({ nextReviewAt: due.toISOString().slice(0, 10), escalationState: 'none' })
      .where(eq(t.investorFile.id, company.fileId))
    try {
      expect(
        refusal(await remindFileReview(kit.db, await julien(), company.holderId, CONFIG)),
      ).toMatchObject({ status: 409, gate: 'report_open' })
      // The daily run holds the representative's reminder (N12, E9) and the adviser's step.
      // Three days on, past any reminder's 48 hours.
      const later = new Date(Date.now() + 3 * 86_400_000)
      value(await runFileSchedule(kit.db, await kit.as(user('staff-admin'), 'backoffice', later)))
      const [f] = await kit.db
        .select({ escalation: t.investorFile.escalationState })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, company.fileId))
      expect(f?.escalation).toBe('none')
      // The steps already reached go on: the restriction is proposed to compliance (8.4).
      await kit.db
        .update(t.investorFile)
        .set({
          escalationState: 'adviser_notified',
          nextReviewAt: new Date(Date.now() - 70 * 86_400_000).toISOString().slice(0, 10),
        })
        .where(eq(t.investorFile.id, company.fileId))
      value(await runFileSchedule(kit.db, await kit.as(user('staff-admin'), 'backoffice', later)))
      const proposed = await kit.db
        .select({ id: t.task.id })
        .from(t.task)
        .where(and(eq(t.task.investorFileId, company.fileId), eq(t.task.kind, RESTRICTION_TASK)))
      expect(proposed.length).toBe(1)
    } finally {
      await kit.db
        .delete(t.task)
        .where(and(eq(t.task.investorFileId, company.fileId), eq(t.task.kind, RESTRICTION_TASK)))
      await kit.db
        .update(t.investorFile)
        .set({ status: 'draft', nextReviewAt: null, escalationState: 'none' })
        .where(eq(t.investorFile.id, company.fileId))
    }
  })

  it('sends nothing back while a report is unanswered; the answer reaches him with « Renvoyer »', async () => {
    const w = await julien()
    const before = value(await getCompanyReports(kit.db, w, company.holderId))
    expect(before.reported).toBe(1)
    expect(before.canResend).toBe(false)
    expect(refusal(await resendCompanyFile(kit.db, w, company.holderId))).toMatchObject({
      status: 409,
      gate: 'reports_open',
    })
    expect(
      refusal(await answerCompanyReport(kit.db, w, company.holderId, 'funds_and_account', {})),
    ).toMatchObject({ status: 400 })
    const answered = value(
      await answerCompanyReport(kit.db, w, company.holderId, 'funds_and_account', {
        text: "L'acte de vente fait foi.",
      }),
    )
    expect(answered.canResend).toBe(true)
    // Kept until « Renvoyer » (D2 v219 1), its text quoted and reopened by « Modifier la réponse ».
    const kept = () => answered.sections.find((x) => x.key === 'funds_and_account')
    expect(kept()?.pendingText).toBe("L'acte de vente fait foi.")
    const edited = value(
      await answerCompanyReport(kit.db, w, company.holderId, 'funds_and_account', {
        text: "L'acte de vente fait foi, du 18/03/2026.",
      }),
    )
    expect(edited.sections.find((x) => x.key === 'funds_and_account')?.pendingText).toBe(
      "L'acte de vente fait foi, du 18/03/2026.",
    )
    // Never his to read before it is sent back.
    expect((await review()).sections.find((x) => x.key === 'funds_and_account')).not.toHaveProperty(
      'pendingText',
    )
    // Nor through the file's timeline: that it was answered, never the text (risk review).
    const told = value(
      await timeline(kit.db, (await rep()).rights, { kind: 'investor_file', id: company.fileId }),
    ).filter((l) => l.action === 'company_file.report_answered')
    expect(told.length).toBeGreaterThan(0)
    expect(told.every((l) => JSON.stringify(l.after) === '{"section":"funds_and_account"}')).toBe(
      true,
    )
    // The firm keeps its own line, text and all.
    const firm = value(
      await timeline(kit.db, w.rights, { kind: 'investor_file', id: company.fileId }),
    ).filter((l) => l.action === 'company_file.report_answered')
    expect(firm.some((l) => JSON.stringify(l.after).includes('18/03/2026'))).toBe(true)
    // Not his yet: the answer waits for « Renvoyer ».
    expect(await state('funds_and_account')).toBe('reported')
    // Answered, not sent back: still his (« Renvoyer » is his to press).
    expect(await listCompanyReports(kit.db, w.rights)).toHaveLength(1)
    value(await resendCompanyFile(kit.db, w, company.holderId))
    expect(await listCompanyReports(kit.db, w.rights)).toEqual([])
    const back = value(await getCompanyReports(kit.db, w, company.holderId))
    expect(back.resentAt).not.toBeNull()
    // The toast and PAR-21's line read what left (D2 v220 4): an answer, no correction.
    expect(back.resentWhat).toEqual({ corrected: 0, answered: 1 })
    const s = (await review()).sections.find((x) => x.key === 'funds_and_account')
    expect(s?.state).toBe('to_confirm')
    expect(s?.answer?.text).toBe("L'acte de vente fait foi, du 18/03/2026.")
    // « Renvoyé à … » says what left (D2 v219 4): here one answer without a correction.
    expect((await lastResent())?.after).toEqual({
      sections: ['funds_and_account'],
      answered: ['funds_and_account'],
    })
    // An answer alone is said as one (D1 (suite) v70 3 c), not as a correction.
    expect(await notices(REP, 'COMPANY_FILE_ANSWERED')).toHaveLength(1)
    expect((await notices(REP, 'COMPANY_FILE_ANSWERED'))[0]?.params).toMatchObject({
      adviser: 'Julien Abadie',
    })
    expect(await notices(REP, 'COMPANY_FILE_CORRECTED')).toHaveLength(0)
    expect(await state('identity')).toBe('confirmed')
  })

  it('a correction in the reported section goes back as corrected', async () => {
    value(
      await reportCompanySection(kit.db, await rep(), company.holderId, {
        section: 'ownership',
        field: 'percent',
        text: 'Ma part est de 60 %.',
      }),
    )
    // The representative's own write in that section is no correction of the adviser's.
    await adviserWrites(await rep(), 'beneficial_owners')
    const w = await julien()
    expect(
      value(await getCompanyReports(kit.db, w, company.holderId)).sections.find(
        (s) => s.key === 'ownership',
      )?.pending,
    ).toBeNull()
    // An answer kept, then « Corriger » (D2 v219 1): the correction withdraws it.
    value(await answerCompanyReport(kit.db, w, company.holderId, 'ownership', { text: 'Exact.' }))
    await adviserWrites(w, 'beneficial_owners')
    const corrected = value(await getCompanyReports(kit.db, w, company.holderId)).sections.find(
      (s) => s.key === 'ownership',
    )
    expect(corrected?.pending).toBe('corrected')
    // Corrected, no answer goes over it (risk review): the correction leaves as it is.
    expect(
      refusal(
        await answerCompanyReport(kit.db, w, company.holderId, 'ownership', { text: 'Exact.' }),
      ),
    ).toMatchObject({ status: 409 })
    expect(corrected?.pendingText).toBeNull()
    value(await resendCompanyFile(kit.db, w, company.holderId))
    expect((await lastResent())?.after).toEqual({ sections: ['ownership'], answered: [] })
    expect(value(await getCompanyReports(kit.db, w, company.holderId)).resentWhat).toEqual({
      corrected: 1,
      answered: 0,
    })
    const s = (await review()).sections.find((x) => x.key === 'ownership')
    expect(s?.state).toBe('to_confirm')
    expect(s?.corrected?.by.userId).toBe(user('adviser'))
  })

  it('shows « Avant » beside a corrected section: the values as they stood at his report', async () => {
    // Each save its own request, at its own moment, as the adviser's are.
    const funds = async (sourceOfFunds: string[], sourceOfFundsDetail: string) =>
      saveBlock(kit.db, await julien(), company.fileId, {
        kind: 'wealth_and_source_of_funds',
        data: { sourceOfFunds, sourceOfFundsDetail },
      })
    value(await funds(['asset_sale'], 'Vente de locaux'))
    expect((await review()).sections.find((x) => x.key === 'funds_and_account')?.before).toBeNull()
    value(
      await reportCompanySection(kit.db, await rep(), company.holderId, {
        section: 'funds_and_account',
        field: 'origin',
        text: 'Aussi de la trésorerie.',
      }),
    )
    value(await funds(['asset_sale', 'operating_cash'], 'Vente de locaux'))
    // The adviser's side before « Renvoyer » (D2 v212 3): what he changed since the report.
    const mine = value(await getCompanyReports(kit.db, await julien(), company.holderId))
    const pending = mine.sections.find((x) => x.key === 'funds_and_account')
    expect(pending?.pending).toBe('corrected')
    expect(pending?.pendingBy?.userId).toBe(user('adviser'))
    expect(pending?.before?.changes.map((c) => c.field)).toEqual(['sourceOfFunds'])
    expect(mine.sections.filter((x) => x.before).map((x) => x.key)).toEqual(['funds_and_account'])
    value(await resendCompanyFile(kit.db, await julien(), company.holderId))
    const r = await review()
    const s = r.sections.find((x) => x.key === 'funds_and_account')
    expect(s?.state).toBe('to_confirm')
    expect(s?.before?.approved).toBe(false)
    expect(s?.before?.by?.userId).toBe(user('adviser'))
    expect(s?.before?.by?.name).toBe('Julien Abadie')
    expect(r.preparedBy?.name).toBe('Julien Abadie')
    expect(s?.before?.changes).toEqual([
      {
        kind: 'wealth_and_source_of_funds',
        field: 'sourceOfFunds',
        before: ['asset_sale'],
        after: ['asset_sale', 'operating_cash'],
      },
    ])
    // No other section came back: none shows « Avant »; no extract on this file's identity.
    expect(r.sections.filter((x) => x.before).map((x) => x.key)).toEqual(['funds_and_account'])
    expect(r.extract).toBeNull()
  })

  it('passes a register value to 1vest as INV-62’s report; 1vest’s answer sends it back', async () => {
    value(
      await reportCompanySection(kit.db, await rep(), company.holderId, {
        section: 'identity',
        field: 'seat',
        text: 'Le siège est à Villeurbanne depuis le 01/12/2026.',
      }),
    )
    const w = await julien()
    // INV-62's dialog: the register's lines named; a value the register does not give, refused.
    expect(
      refusal(await transmitCompanyReport(kit.db, w, company.holderId, 'identity', {})),
    ).toMatchObject({ status: 400 })
    expect(
      refusal(
        await transmitCompanyReport(kit.db, w, company.holderId, 'funds_and_account', {
          lines: ['registered_office'],
        }),
      ),
    ).toMatchObject({ status: 400 })
    const before = await kit.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, company.fileId), eq(t.task.status, 'open')))
    value(
      await transmitCompanyReport(kit.db, w, company.holderId, 'identity', {
        lines: ['registered_office'],
      }),
    )
    expect(await state('identity')).toBe('checking')
    // The register's report is no correction of the section.
    expect(
      value(await getCompanyReports(kit.db, w, company.holderId)).sections.find(
        (x) => x.key === 'identity',
      )?.pending,
    ).toBeNull()
    expect((await review()).lock).toBe('reports')
    expect(
      refusal(await requestCompanyCode(kit.db, await rep(), company.holderId, SECRET)),
    ).toMatchObject({ status: 409, gate: 'reports' })
    // Compliance reads it as any report of the register, with his words, on the draft file.
    const [report] = await registryReportsOf(kit.db, company.fileId)
    expect(report).toMatchObject({
      section: 'identity',
      lines: ['registered_office'],
      text: 'Le siège est à Villeurbanne depuis le 01/12/2026.',
      state: 'open',
    })
    const after = await kit.db
      .select({ id: t.task.id })
      .from(t.task)
      .where(and(eq(t.task.investorFileId, company.fileId), eq(t.task.status, 'open')))
    expect(after.length).toBe(before.length + 1)
    // The adviser can neither answer it nor send it back himself: 1vest's answer does.
    expect(
      refusal(await answerCompanyReport(kit.db, w, company.holderId, 'identity', { text: 'x' })),
    ).toMatchObject({ status: 409 })
    await adviserWrites(w, 'identity')
    const reports = value(await getCompanyReports(kit.db, w, company.holderId))
    expect(reports.canResend).toBe(false)
    expect(refusal(await resendCompanyFile(kit.db, w, company.holderId))).toMatchObject({
      status: 409,
      gate: 'nothing_to_send',
    })
    expect(await state('identity')).toBe('checking')
    // Compliance asks its piece of the adviser, never of the representative; the file stays with
    // him, a draft, and the answer takes it nowhere: only his signature sends it to review.
    const staff = await kit.as(user('staff-compliance'), 'backoffice')
    const ask = (addressee: 'adviser' | 'investor') =>
      requestFileInfo(kit.db, staff, company.fileId, {
        subject: 'Justificatif du transfert du siège',
        addressee,
        registryReportId: report?.id,
      })
    expect(refusal(await ask('investor'))).toMatchObject({ status: 400 })
    expect(value(await ask('adviser')).status).toBe('draft')
    const [asked] = await kit.db
      .select({ id: t.request.id })
      .from(t.request)
      .where(eq(t.request.investorFileId, company.fileId))
      .orderBy(desc(t.request.createdAt))
      .limit(1)
    value(
      await answerRequest(kit.db, await julien(), asked?.id as string, {
        body: 'Le procès-verbal du transfert est déposé.',
      }),
    )
    const [file] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, company.fileId))
    expect(file?.status).toBe('draft')
    expect((await review()).lock).toBe('reports')
    value(
      await retainRegistry(
        kit.db,
        await kit.as(user('staff-compliance'), 'backoffice'),
        company.fileId,
        {
          reportId: report?.id,
          answer: 'Le greffe n’a pas encore inscrit le transfert : la valeur du registre reste.',
        },
      ),
    )
    const s = (await review()).sections.find((x) => x.key === 'identity')
    expect(s?.state).toBe('to_confirm')
    expect(s?.onevest).toMatchObject({
      outcome: 'retained',
      text: 'Le greffe n’a pas encore inscrit le transfert : la valeur du registre reste.',
    })
    expect(s?.corrected?.by.userId).toBe(user('adviser'))
  })

  it('asks again for a section he confirmed once the adviser changes it (a real write)', async () => {
    if ((await state('tax')) === 'to_confirm')
      value(await confirmCompanySection(kit.db, await rep(), company.holderId, 'tax'))
    expect(await state('tax')).toBe('confirmed')
    value(
      await saveEntityTax(
        kit.db,
        await julien(),
        { holder: company.holderId },
        { financialInstitution: 'no' },
      ),
    )
    const s = (await review()).sections.find((x) => x.key === 'tax')
    expect(s?.state).toBe('to_confirm')
    expect(s?.changedBy?.userId).toBe(user('adviser'))
    expect(value(await myCompanies(kit.db, await rep()))[0]?.state).toBe('correction')
  })
})

describe('#1247: the doors of an entity’s team stay shut to the representative', () => {
  it('refuses the submit, INV-61’s send and INV-65’s form (409 company_review), and INV-71’s update', async () => {
    const r = await rep()
    const shut = { status: 409, gate: 'company_review' }
    expect(refusal(await submitFile(kit.db, r, company.fileId))).toMatchObject(shut)
    expect(
      refusal(await sendSection(kit.db, r, { holder: company.holderId }, 'identity')),
    ).toMatchObject(shut)
    expect(
      refusal(
        await signTaxForm(
          kit.db,
          r,
          memoryStorage(),
          { holder: company.holderId },
          { method: 'email_code', code: '000000' },
          SECRET,
        ),
      ),
    ).toMatchObject(shut)
    // INV-71 does not even reach the company before his powers are accepted (#1262's narrow rule);
    // after, its gate answers 409 `company_review` as the others do.
    expect(refusal(await openEntityUpdate(kit.db, r, company.holderId))).toMatchObject({
      status: 404,
    })
    const [h] = await kit.db
      .select({ org: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, company.holderId))
    const powers = () =>
      and(
        eq(t.relationship.toOrganisationId, h?.org as string),
        eq(t.relationship.type, 'legal_representative'),
      )
    const [before] = await kit.db.select().from(t.relationship).where(powers())
    await kit.db
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: user('staff-compliance'), validatedAt: new Date() })
      .where(powers())
    try {
      expect(refusal(await openEntityUpdate(kit.db, await rep(), company.holderId))).toMatchObject(
        shut,
      )
    } finally {
      await kit.db
        .update(t.relationship)
        .set({
          status: before?.status,
          validatedBy: before?.validatedBy ?? null,
          validatedAt: before?.validatedAt ?? null,
        })
        .where(powers())
    }
  })

  it('leaves the draft by no path but his signature, whoever submits (the invariant)', async () => {
    const shut = { status: 409, gate: 'company_review' }
    const middle = await kit.as(user('staff-middle-office'), 'backoffice')
    // The middle office's submit, and the submission every other door calls (INV-61's send that
    // leaves nothing, an order's last item settled, INV-71's update), refuse him alike.
    expect(refusal(await submitFile(kit.db, middle, company.fileId))).toMatchObject(shut)
    for (const w of [middle, await rep(), await julien()]) {
      const out = await kit.db.transaction(async (tx) =>
        submitLocked(tx, w, await lock(tx, company.fileId)),
      )
      expect(refusal(out)).toMatchObject(shut)
    }
    const [file] = await kit.db
      .select({ status: t.investorFile.status })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, company.fileId))
    expect(file?.status).toBe('draft')
  })
})

describe('#1247: signing for the company', () => {
  it('opens once every section is confirmed and both documents read', async () => {
    for (const s of ['identity', 'ownership', 'people', 'tax', 'funds_and_account']) {
      if ((await state(s)) === 'to_confirm')
        value(await confirmCompanySection(kit.db, await rep(), company.holderId, s))
    }
    expect((await review()).lock).toBe('documents')
    // A version the file no longer holds is not the one he read: refused, nothing written.
    const stale = await readCompanyDocument(
      kit.db,
      await rep(),
      company.holderId,
      'beneficial_owners_declaration',
      'a-version-of-before',
    )
    expect(stale.ok ? 200 : stale.status).toBe(400)
    expect(
      (await review()).documents.find((d) => d.key === 'beneficial_owners_declaration')?.readAt,
    ).toBeNull()
    const shown = (await review()).documents.find(
      (d) => d.key === 'beneficial_owners_declaration',
    )?.version
    value(
      await readCompanyDocument(
        kit.db,
        await rep(),
        company.holderId,
        'beneficial_owners_declaration',
        shown,
      ),
    )
    expect((await review()).lock).toBe('documents')
    value(
      await readCompanyDocument(kit.db, await rep(), company.holderId, 'tax_self_certification'),
    )
    expect((await review()).lock).toBeNull()
  })

  it('signs both documents with one code, files them, and submits the file', async () => {
    const storage = memoryStorage()
    const code = value(await requestCompanyCode(kit.db, await rep(), company.holderId, SECRET))
    // A code sealed for another act on the same file (INV-65's form) signs nothing here.
    const [row] = await kit.db
      .select({ id: t.signatureCode.id, hash: t.signatureCode.codeHash })
      .from(t.signatureCode)
      .where(eq(t.signatureCode.investorFileId, company.fileId))
      .orderBy(desc(t.signatureCode.createdAt))
      .limit(1)
    const sealFor = (act: string) =>
      kit.db
        .update(t.signatureCode)
        .set({ codeHash: digest(SECRET, 'code', `${act}:${row?.id}:${code.code}`) })
        .where(eq(t.signatureCode.id, row?.id as string))
    await sealFor('entity_tax')
    expect(
      refusal(
        await signCompanyFile(
          kit.db,
          await rep(),
          storage,
          company.holderId,
          { method: 'email_code', code: code.code, confirmed: true },
          SECRET,
        ),
      ),
    ).toMatchObject({ status: 400 })
    await sealFor('company_file')
    expect(
      refusal(
        await signCompanyFile(
          kit.db,
          await rep(),
          storage,
          company.holderId,
          {
            method: 'email_code',
            code: code.code,
          },
          SECRET,
        ),
      ),
    ).toMatchObject({ status: 400 })
    const v = value(
      await signCompanyFile(
        kit.db,
        await rep(),
        storage,
        company.holderId,
        { method: 'email_code', code: code.code, confirmed: true },
        SECRET,
      ),
    )
    expect(v.status).toBe('submitted')
    expect(v.signed?.method).toBe('email_code')
    const signatures = await kit.db
      .select({ subject: t.signature.subject })
      .from(t.signature)
      .where(eq(t.signature.investorFileId, company.fileId))
    expect(signatures.map((s) => s.subject).sort()).toEqual([
      'beneficial_owners_declaration',
      'tax_self_certification',
    ])
    const signed = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, company.fileId),
          eq(t.timelineEvent.action, 'company_file.document_signed'),
        ),
      )
    expect(signed).toHaveLength(2)
    // Before 1vest accepted his powers, the signature does not bind the company yet.
    expect(
      signed.every((s) => (s.after as { powersAccepted: boolean }).powersAccepted === false),
    ).toBe(true)
    expect(value(await myCompanies(kit.db, await rep()))[0]?.state).toBe('in_review')
    // Submitted: no second signature (the file left its representative; the code is spent too).
    expect(
      refusal(
        await signCompanyFile(
          kit.db,
          await rep(),
          storage,
          company.holderId,
          { method: 'email_code', code: code.code, confirmed: true },
          SECRET,
        ),
      ),
    ).toMatchObject({ status: 409 })
  })
})

describe('#1247: an update the adviser prepared on the approved file (D1 5 b)', () => {
  it('shows the changed block only, « Avant » as 1vest approved it, and the new extract', async () => {
    const w = await julien()
    // Approved, his powers accepted with it: he signs for the company from then on.
    const [h] = await kit.db
      .select({ org: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, company.holderId))
    await kit.db
      .update(t.relationship)
      .set({ status: 'validated', validatedBy: user('staff-compliance'), validatedAt: w.now })
      .where(
        and(
          eq(t.relationship.toOrganisationId, h?.org as string),
          eq(t.relationship.type, 'legal_representative'),
        ),
      )
    // Approved first, as compliance leaves it on the file's timeline.
    const ago = (ms: number) => ({ ...w, now: new Date(w.now.getTime() - ms) })
    await kit.db.transaction((tx) =>
      record(tx, ago(2000), {
        subjectType: 'investor_file',
        subjectId: company.fileId,
        holderId: company.holderId,
        action: 'file.approved',
        before: { status: 'in_review' },
        after: { status: 'approved' },
      }),
    )
    // An earlier update cancelled since: its return to `approved` is no approval (v70 6 a).
    await kit.db.transaction((tx) =>
      record(tx, ago(1000), {
        subjectType: 'investor_file',
        subjectId: company.fileId,
        holderId: company.holderId,
        action: UPDATE_CANCELLED,
        before: { status: 'update_due' },
        after: { status: 'approved' },
      }),
    )
    await kit.db
      .update(t.investorFile)
      .set({ status: 'update_due', approvedAt: w.now })
      .where(eq(t.investorFile.id, company.fileId))
    await kit.db.transaction((tx) =>
      record(tx, w, {
        subjectType: 'investor_file',
        subjectId: company.fileId,
        holderId: company.holderId,
        action: 'file.update_due',
        before: { status: 'approved' },
        after: { status: 'update_due' },
      }),
    )
    const storage = memoryStorage()
    const key = `holders/${company.holderId}/${randomUUID()}`
    await storage.write?.(key, Buffer.from('%PDF-1.7\n% demonstration\n'))
    const documentId = value(
      await registerUpload(kit.db, await julien(), storage, {
        holderId: company.holderId,
        investorFileId: company.fileId,
        key,
        category: REGISTRY_CATEGORY,
        title: 'kbis-2026-12-01.pdf',
        mimeType: 'application/pdf',
        unsent: true,
      }),
    ).id
    value(
      await saveBlock(kit.db, await julien(), company.fileId, {
        kind: 'identity',
        data: {
          registryExtract: {
            documentId,
            on: '2026-12-01',
            legalName: null,
            registrationNumber: null,
            president: null,
            readFields: [],
            source: 'email',
            receivedOn: '2026-12-02',
          },
        },
      }),
    )
    const r = await review()
    expect(r.update).not.toBeNull()
    const shown = r.sections.filter((s) => s.state !== 'unchanged')
    expect(shown.map((s) => s.key)).toEqual(['identity'])
    expect(shown[0]?.before?.approved).toBe(true)
    expect(shown[0]?.before?.changes.map((c) => c.field)).toContain('registryExtract')
    expect(r.extract).toMatchObject({
      on: '2026-12-01',
      documentId,
      title: 'kbis-2026-12-01.pdf',
      source: 'email',
      receivedOn: '2026-12-02',
      replaces: null,
    })
    // The adviser's panel marks the values with the same extract (D2 v212 5).
    expect(
      value(await getCompanyReports(kit.db, await julien(), company.holderId)).extract?.on,
    ).toBe('2026-12-01')
    expect(value(await myCompanies(kit.db, await rep()))[0]?.state).toBe('update')

    // The register differs from the extract (D1 (suite) v70 4 a): each field, from the comparison
    // journaled for this piece, the latest one.
    expect(r.extract?.differs ?? null).toBeNull()
    await kit.db.transaction((tx) =>
      record(tx, w, {
        subjectType: 'investor_file',
        subjectId: company.fileId,
        holderId: company.holderId,
        action: 'file.registry_compared',
        after: {
          documentId,
          later: true,
          lines: [{ kind: 'register_differs', field: 'president', read: 'A B', register: 'C D' }],
          compared: ['legalName', 'president'],
        },
        staffOnly: true,
      }),
    )
    expect((await review()).extract?.differs).toMatchObject({
      fields: [{ field: 'president', read: 'A B', register: 'C D' }],
      agree: ['legalName'],
    })
    // Another piece's line says nothing of this one.
    await kit.db.transaction((tx) =>
      record(tx, w, {
        subjectType: 'investor_file',
        subjectId: company.fileId,
        holderId: company.holderId,
        action: 'file.registry_compared',
        after: { documentId: randomUUID(), lines: [], compared: ['legalName', 'president'] },
        staffOnly: true,
      }),
    )
    expect((await review()).extract?.differs?.fields).toHaveLength(1)

    // Confirmed with a code: in 1vest's review, still read as the update (v70 6 a).
    const code = value(await requestCompanyCode(kit.db, await rep(), company.holderId, SECRET))
    const sent = value(
      await signCompanyFile(
        kit.db,
        await rep(),
        memoryStorage(),
        company.holderId,
        { method: 'email_code', code: code.code, confirmed: true },
        SECRET,
      ),
    )
    expect(sent.status).toBe('in_review')
    expect(sent.lock).toBe('status')
    expect(sent.update).not.toBeNull()
    // Its sending cleared the approval: the update says the one it started from.
    expect(sent.approvedAt).toBeNull()
    const [approved] = await kit.db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, company.fileId),
          eq(t.timelineEvent.action, 'file.approved'),
        ),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
      .limit(1)
    expect(sent.update?.approvedAt?.getTime()).toBe(approved?.at.getTime())
    expect(sent.sections.filter((s) => s.changedAt).map((s) => s.key)).toEqual(['identity'])
    expect(sent.updateApproved).toBeNull()
    expect(value(await myCompanies(kit.db, await rep()))[0]).toMatchObject({
      state: 'in_review',
      updated: true,
    })
    // His powers stand while the update is reviewed: his company's orders stay his to sign.
    const mine = value(await myCompanies(kit.db, await rep()))[0]
    expect(mine && 'powersAcceptedAt' in mine).toBe(true)
    expect(mine?.powersAcceptedAt?.getTime()).toBe(sent.signer.powersAcceptedAt?.getTime())

    // Approved: the update the approval closed, and what it changed (6 c).
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', approvedAt: new Date(Date.now() + 60_000) })
      .where(eq(t.investorFile.id, company.fileId))
    const done = await review()
    expect(done.update).toBeNull()
    expect(done.updateApproved?.sections).toEqual(['identity'])
    // Back to `approved` with the earlier approval (a periodic update confirmed unchanged): no
    // update was approved, so no « Mise à jour validée ».
    await kit.db
      .update(t.investorFile)
      .set({ status: 'approved', approvedAt: new Date('2020-01-01') })
      .where(eq(t.investorFile.id, company.fileId))
    expect((await review()).updateApproved).toBeNull()
  })

  it('says each side of a register of beneficial owners that differs, with its share (5 a)', async () => {
    const [h] = await kit.db
      .select({ org: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, company.holderId))
    await kit.db
      .insert(t.registerBeneficialOwner)
      .values({
        organisationId: h?.org as string,
        personId: LESCURE_PERSON,
        percentageBp: 3000,
        registeredOn: '2020-01-01',
      })
      .onConflictDoUpdate({
        target: [t.registerBeneficialOwner.organisationId, t.registerBeneficialOwner.personId],
        set: { percentageBp: 3000 },
      })
    const bo = (await review()).beneficialOwners
    expect(bo?.same).toBe(false)
    expect(bo?.registered).toEqual([
      { name: expect.stringContaining('Lescure'), percentageBp: 3000 },
    ])
    expect(Array.isArray(bo?.declared)).toBe(true)
  })
})

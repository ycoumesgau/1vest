import { and, eq, inArray, isNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { SHAREABLE_REASONS_DEFAULT } from '../files/refusal-texts'
import { approveFile, rejectFile } from '../files/service'
import { holderHistory } from '../reads/history'
import { getHolder } from '../reads/index'
import { ADVISER_CIVILITY } from '../seed/introductions'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, user, value } from '../test-kit'
import { takeTask } from '../work/tasks'
import { CONTACT_REQUESTED } from './lines'
import { contactTask } from './reads'
import { CONTACT_TASK, contactDone, requestContact } from './service'

/**
 * « Demander à être contactée » (investor PRD 5, the assisted path; D1 `BrancheAssistee`): the
 * client asks on her own holder; the middle office gets a task, her adviser a notice, and her
 * history the line, her message for staff only.
 */
let kit: Kit

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const currentFile = async () => {
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  return file?.id as string
}

const contactBlock = async () => {
  const [block] = await kit.db
    .select()
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, await currentFile()),
        eq(t.fileBlock.kind, 'contact'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  return block
}

describe('a contact request of the assisted path', () => {
  it('is the client’s alone, on her own holder, with a case and a channel', async () => {
    const asked = { case: 'us_person', channel: 'email' }
    expect(
      refusal(await requestContact(kit.db, await kit.adviser(), CLIENT_HOLDER, asked)),
    ).toEqual({ ok: false, status: 404 })
    expect(refusal(await requestContact(kit.db, await kit.middle(), CLIENT_HOLDER, asked))).toEqual(
      { ok: false, status: 404 },
    )
    const other = (
      await kit.db.select({ id: t.holder.id }).from(t.holder).where(eq(t.holder.type, 'person'))
    ).find((h) => h.id !== CLIENT_HOLDER)
    expect(
      refusal(await requestContact(kit.db, await kit.client(), other?.id as string, asked)),
    ).toEqual({ ok: false, status: 404 })
    expect(
      refusal(await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, { case: 'twins' })),
    ).toMatchObject({ status: 400, fields: { case: 'required', channel: 'required' } })
    expect(
      refusal(
        await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
          ...asked,
          message: 'x'.repeat(2001),
        }),
      ),
    ).toMatchObject({ status: 400, fields: { message: 'too_long' } })
    expect(
      refusal(
        await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, { ...asked, message: 3 }),
      ),
    ).toMatchObject({ status: 400, fields: { message: 'invalid' } })
  })

  it('takes every case the PRD ends on a contact request', async () => {
    // Section 5, INV-47, INV-21 and section 10.4, written out rather than read from the code.
    for (const kase of [
      'joint',
      'minor',
      'protected_adult',
      'dismemberment',
      'company',
      'administered',
      'us_person',
      'outside_eea',
      'not_suitable',
      'transfer',
      'trust',
      'foreign_chain',
      'us_entity',
      'nominee',
      'investment_fund',
    ]) {
      const asked = value(
        await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
          case: kase,
          channel: 'email',
        }),
      )
      value(await contactDone(kit.db, await kit.middle(), asked.taskId, {}))
    }
  })

  it('calls her at the phone of her file, or else of her account', async () => {
    const block = await contactBlock()
    const data = (block?.data ?? {}) as Record<string, unknown>
    const [person] = await kit.db
      .select({ id: t.person.id, phone: t.person.phone })
      .from(t.holder)
      .innerJoin(t.person, eq(t.person.id, t.holder.personId))
      .where(eq(t.holder.id, CLIENT_HOLDER))
    const { phone: _, ...without } = data
    await kit.db
      .update(t.fileBlock)
      .set({ data: without })
      .where(eq(t.fileBlock.id, block?.id as string))
    const byPhone = { case: 'joint', channel: 'phone' }
    try {
      // No phone in her file yet (INV-42 comes later): the sign-up's mobile serves.
      await kit.db
        .update(t.person)
        .set({ phone: '+33611223344' })
        .where(eq(t.person.id, person?.id as string))
      const asked = value(await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, byPhone))
      // BO-26 « Être contactée : Par téléphone »: the number it chose, in clear for a persona of
      // the demo, its last two digits otherwise (demo guards).
      const call = async (mailbox?: string) =>
        (
          value(await contactTask(kit.db, (await kit.middle()).rights, asked.taskId, mailbox)) as {
            request: { phone: string | null }
          }
        ).request.phone
      expect(await call('demo.mailbox@example.test')).toBe('+33611223344')
      expect(await call()).toBe('•••44')
      // Her file's phone, once she typed one, comes first.
      await kit.db
        .update(t.fileBlock)
        .set({ data: { ...without, phone: '06 39 98 00 01' } })
        .where(eq(t.fileBlock.id, block?.id as string))
      expect(await call('demo.mailbox@example.test')).toBe('06 39 98 00 01')
      // Her address outside the demo mailbox: a real person's, masked.
      expect(await call('other.box@example.test')).toBe('•••01')
      // Reading her file's phone is a staff read of her file, traced.
      const traces = async () =>
        (
          await kit.db
            .select({ id: t.timelineEvent.id })
            .from(t.timelineEvent)
            .where(
              and(
                eq(t.timelineEvent.action, 'staff.read'),
                eq(t.timelineEvent.actorUserId, PEOPLE.middle),
                eq(t.timelineEvent.holderId, CLIENT_HOLDER),
              ),
            )
        ).length
      const before = await traces()
      await call('demo.mailbox@example.test')
      expect(await traces()).toBe(before + 1)
      // A contact block she replaced is never read, newer as its version may be.
      const { id: _id, ...current } = (await contactBlock()) as typeof t.fileBlock.$inferSelect
      await kit.db.insert(t.fileBlock).values({
        ...current,
        version: current.version + 1000,
        data: { ...without, phone: '07 00 00 00 99' },
        supersededAt: new Date(),
      })
      expect(await call('demo.mailbox@example.test')).toBe('06 39 98 00 01')
      // No address in her file: nothing says she is a persona, masked as her contact block.
      const { email: _email, ...noAddress } = without
      await kit.db
        .update(t.fileBlock)
        .set({ data: { ...noAddress, phone: '06 39 98 00 01' } })
        .where(eq(t.fileBlock.id, block?.id as string))
      expect(await call('demo.mailbox@example.test')).toBe('•••01')
      await kit.db
        .update(t.fileBlock)
        .set({ data: { ...without, phone: '06 39 98 00 01' } })
        .where(eq(t.fileBlock.id, block?.id as string))
      // An account created by sign-up is a real person's, whatever its address: masked.
      await kit.db.insert(t.timelineEvent).values({
        subjectType: 'user',
        subjectId: PEOPLE.client,
        actorUserId: PEOPLE.client,
        source: 'in_app',
        action: 'auth.account_created',
        after: { by: 'sign_up' },
        visibleToClient: 'no',
        occurredAt: new Date(),
      })
      expect(await call('demo.mailbox@example.test')).toBe('•••01')
      await kit.db
        .update(t.fileBlock)
        .set({ data: without })
        .where(eq(t.fileBlock.id, block?.id as string))
      value(await contactDone(kit.db, await kit.middle(), asked.taskId, {}))
      // Neither: she is asked for one.
      await kit.db
        .update(t.person)
        .set({ phone: '  ' })
        .where(eq(t.person.id, person?.id as string))
      expect(
        refusal(await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, byPhone)),
      ).toMatchObject({ status: 400, fields: { channel: 'no_phone' } })
    } finally {
      await kit.db
        .update(t.fileBlock)
        .set({ data })
        .where(eq(t.fileBlock.id, block?.id as string))
      await kit.db
        .update(t.person)
        .set({ phone: person?.phone ?? null })
        .where(eq(t.person.id, person?.id as string))
    }
  })

  it('is closed by the middle office alone, once it contacted her', async () => {
    const asked = value(
      await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
        case: 'minor',
        channel: 'email',
      }),
    )
    expect(refusal(await contactDone(kit.db, await kit.compliance(), asked.taskId, {}))).toEqual({
      ok: false,
      status: 404,
    })
    expect(refusal(await contactDone(kit.db, await kit.adviser(), asked.taskId, {}))).toEqual({
      ok: false,
      status: 404,
    })
    // While it is open, her holder reads it (D1 v211 ContactEtats), and so does a second ask.
    const contactRequest = async (w: Awaited<ReturnType<Kit['client']>>) =>
      (value(await getHolder(kit.db, w.rights, CLIENT_HOLDER)) as Record<string, unknown>)
        .contactRequest
    expect(await contactRequest(await kit.client())).toEqual({
      requestedAt: asked.requestedAt,
      channel: 'email',
    })
    expect(
      refusal(
        await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
          case: 'minor',
          channel: 'phone',
        }),
      ),
    ).toMatchObject({
      status: 409,
      current: 'contact_requested',
      request: { requestedAt: asked.requestedAt, channel: 'email' },
    })
    // Hers alone: her adviser and the middle office do not read it.
    for (const w of [await kit.adviser(), await kit.middle()]) {
      expect(await contactRequest(w)).toBeUndefined()
    }
    // BO-26, open: the middle office reads the task and her request; no one else does.
    const readTask = async (w: Awaited<ReturnType<Kit['middle']>>, mailbox?: string) =>
      contactTask(kit.db, w.rights, asked.taskId, mailbox)
    expect(value(await readTask(await kit.middle()))).toMatchObject({
      id: asked.taskId,
      kind: CONTACT_TASK,
      status: 'open',
      holderId: CLIENT_HOLDER,
      doneAt: null,
      doneBy: null,
      note: null,
      request: { case: 'minor', channel: 'email', requestedAt: asked.requestedAt, phone: null },
    })
    for (const w of [await kit.compliance(), await kit.adviser(), await kit.client()]) {
      expect(refusal(await readTask(w))).toEqual({ ok: false, status: 404 })
    }
    // Another kind of task is not hers to close.
    const [other] = await kit.db
      .insert(t.task)
      .values({ kind: 'review_file', role: 'middle_office', investorFileId: await currentFile() })
      .returning({ id: t.task.id })
    expect(refusal(await contactDone(kit.db, await kit.middle(), other?.id as string, {}))).toEqual(
      { ok: false, status: 404 },
    )
    expect(
      refusal(await contactTask(kit.db, (await kit.middle()).rights, other?.id as string)),
    ).toEqual({ ok: false, status: 404 })
    for (const note of [3, 'x'.repeat(2001)]) {
      expect(
        refusal(await contactDone(kit.db, await kit.middle(), asked.taskId, { note })),
      ).toMatchObject({ status: 400, fields: { note: 'invalid' } })
    }
    // Taken first on BO-10's queue: a line of the task her history does not show.
    value(await takeTask(kit.db, await kit.middle(), asked.taskId))
    value(
      await contactDone(kit.db, await kit.middle(), asked.taskId, {
        note: 'Appelée le 30/11 au 06 39 98 00 01.',
      }),
    )
    const [task] = await kit.db.select().from(t.task).where(eq(t.task.id, asked.taskId))
    expect(task).toMatchObject({ status: 'done', doneBy: PEOPLE.middle })
    expect(await contactRequest(await kit.client())).toBeNull()
    // The note's line holds no number either (demo guards).
    const [doneLine] = await kit.db
      .select({ reason: t.timelineEvent.reason })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, asked.taskId), eq(t.timelineEvent.action, 'task.done')),
      )
    expect(doneLine?.reason).toBe('Appelée le 30/11 au [phone].')
    // BO-26, closed: who closed it, when, and the note.
    const [middle] = await kit.db
      .select({ name: t.appUser.displayName })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.middle))
    expect(value(await readTask(await kit.middle()))).toMatchObject({
      status: 'done',
      doneAt: task?.doneAt,
      doneBy: { id: PEOPLE.middle, name: middle?.name },
      note: 'Appelée le 30/11 au [phone].',
    })
    // Her history on her record (« Cliente contactée, avec la note »): staff's line alone.
    const closedLine = async (userId: string, audience: 'investor' | 'partner' | 'backoffice') =>
      value(
        await holderHistory(kit.db, await kit.rights(userId, audience), CLIENT_HOLDER, {
          limit: 100,
        }),
      ).items.find((l) => l.subject.type === 'task' && l.subject.id === asked.taskId)
    expect(await closedLine(PEOPLE.middle, 'backoffice')).toMatchObject({
      action: 'task.done',
      reason: 'Appelée le 30/11 au [phone].',
      subject: { type: 'task', id: asked.taskId, kind: CONTACT_TASK },
    })
    // Only its closing line: the task's other lines stay on BO-10's queue.
    const ofTask = value(
      await holderHistory(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), CLIENT_HOLDER, {
        limit: 100,
      }),
    ).items.filter((l) => l.subject.type === 'task' && l.subject.id === asked.taskId)
    expect(ofTask.map((l) => l.action)).toEqual(['task.done'])
    expect(await closedLine(PEOPLE.client, 'investor')).toBeUndefined()
    expect(await closedLine(PEOPLE.adviser, 'partner')).toBeUndefined()
    expect(refusal(await contactDone(kit.db, await kit.middle(), asked.taskId, {}))).toMatchObject({
      status: 409,
      current: 'done',
    })
    // Another open task of her file does not hold her request.
    const again = value(
      await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
        case: 'minor',
        channel: 'email',
      }),
    )
    value(await contactDone(kit.db, await kit.middle(), again.taskId, {}))
    await kit.db
      .update(t.task)
      .set({ status: 'cancelled' })
      .where(eq(t.task.id, other?.id as string))
  })

  it('is not held by another client’s open request', async () => {
    const [otherFile] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(and(ne(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
    const [theirs] = await kit.db
      .insert(t.task)
      .values({ kind: CONTACT_TASK, role: 'middle_office', investorFileId: otherFile?.id })
      .returning({ id: t.task.id })
    const mine = value(
      await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
        case: 'company',
        channel: 'email',
      }),
    )
    value(await contactDone(kit.db, await kit.middle(), mine.taskId, {}))
    // Hers closed, theirs open: she reads no request in progress.
    const hers = async () =>
      (
        value(await getHolder(kit.db, (await kit.client()).rights, CLIENT_HOLDER)) as Record<
          string,
          unknown
        >
      ).contactRequest
    expect(await hers()).toBeNull()
    value(await contactDone(kit.db, await kit.middle(), theirs?.id as string, {}))
    // Nor from an open task left on a file of hers that is no longer current.
    const [old] = await kit.db
      .insert(t.investorFile)
      .values({ holderId: CLIENT_HOLDER, version: 99, isCurrent: null, status: 'draft' })
      .returning({ id: t.investorFile.id })
    const [stale] = await kit.db
      .insert(t.task)
      .values({ kind: CONTACT_TASK, role: 'middle_office', investorFileId: old?.id })
      .returning({ id: t.task.id })
    try {
      expect(await hers()).toBeNull()
    } finally {
      await kit.db.delete(t.task).where(eq(t.task.id, stale?.id as string))
      await kit.db.delete(t.investorFile).where(eq(t.investorFile.id, old?.id as string))
    }
  })

  it('tells her referent, or else her firm’s advisers, or no one, in the app only', async () => {
    const [before] = await kit.db
      .select({
        firm: t.holder.adviserFirmId,
        referent: t.holder.referentAdviserId,
        household: t.holder.householdId,
      })
      .from(t.holder)
      .where(eq(t.holder.id, CLIENT_HOLDER))
    // And the middle office reads who was told, as it stood when she asked (BO-26).
    const last: { read?: Record<string, unknown> } = {}
    const told = async () => {
      const asked = value(
        await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
          case: 'administered',
          channel: 'email',
          message: 'Mes parts sont chez ma banque.',
        }),
      )
      last.read = value(
        await contactTask(kit.db, (await kit.middle()).rights, asked.taskId),
      ) as Record<string, unknown>
      value(await contactDone(kit.db, await kit.middle(), asked.taskId, {}))
      const rows = await kit.db
        .select({
          id: t.notification.id,
          userId: t.notification.recipientUserId,
          params: t.notification.params,
          target: t.notification.target,
        })
        .from(t.notification)
        .where(
          and(
            eq(t.notification.subjectId, CLIENT_HOLDER),
            eq(t.notification.code, 'CONTACT_ASKED'),
          ),
        )
      await kit.db.delete(t.notification).where(eq(t.notification.code, 'CONTACT_ASKED'))
      return rows
    }
    await kit.db.delete(t.notification).where(eq(t.notification.code, 'CONTACT_ASKED'))
    try {
      const referent = await told()
      expect(referent.map((n) => [n.userId, n.params, n.target])).toEqual([
        [PEOPLE.adviser, {}, `/clients/${CLIENT_HOLDER}`],
      ])
      const [adviser] = await kit.db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, PEOPLE.adviser))
      const [firmRow] = await kit.db
        .select({ name: t.organisation.legalName })
        .from(t.organisation)
        .where(eq(t.organisation.id, before?.firm as string))
      const theFirm = { id: before?.firm, name: firmRow?.name }
      expect(last.read?.told).toEqual({
        kind: 'referent',
        referent: {
          id: PEOPLE.adviser,
          name: adviser?.name,
          gender: { 'M.': 'male', Mme: 'female' }[ADVISER_CIVILITY.get(PEOPLE.adviser) ?? 'M.'],
        },
        firm: theFirm,
      })
      // No e-mail and no push: the notice is in the app only.
      const sent = await kit.db
        .select({ id: t.outboxMessage.id })
        .from(t.outboxMessage)
        .where(eq(t.outboxMessage.notificationId, referent[0]?.id as string))
      expect(sent).toEqual([])
      // A referent who left the firm since is not told; the firm's advisers are.
      await kit.db
        .update(t.firmMembership)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(t.firmMembership.userId, PEOPLE.adviser),
            eq(t.firmMembership.adviserFirmId, before?.firm as string),
          ),
        )
      const left = await told()
      expect(left.some((n) => n.userId === PEOPLE.adviser)).toBe(false)
      expect(left.length > 0).toBe(true)
      expect(last.read?.told).toEqual({ kind: 'firm', firm: theFirm })
      await kit.db
        .update(t.firmMembership)
        .set({ revokedAt: null })
        .where(eq(t.firmMembership.userId, PEOPLE.adviser))
      await kit.db
        .update(t.holder)
        .set({ referentAdviserId: null })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      const firm = await told()
      expect(firm.length > 0 && firm.some((n) => n.userId === PEOPLE.adviser)).toBe(true)
      // Her firm with no adviser left: no one is told, and BO-26 says so.
      const emptied = await kit.db
        .update(t.firmMembership)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(t.firmMembership.adviserFirmId, before?.firm as string),
            isNull(t.firmMembership.revokedAt),
          ),
        )
        .returning({ id: t.firmMembership.id })
      try {
        expect(await told()).toEqual([])
        expect(last.read?.told).toEqual({ kind: 'none' })
      } finally {
        await kit.db
          .update(t.firmMembership)
          .set({ revokedAt: null })
          .where(
            inArray(
              t.firmMembership.id,
              emptied.map((m) => m.id),
            ),
          )
      }
      await kit.db
        .update(t.holder)
        // A holder with no firm has no household (holder_household_needs_firm).
        .set({ adviserFirmId: null, householdId: null })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      expect(await told()).toEqual([])
      expect(last.read?.told).toEqual({ kind: 'none' })
    } finally {
      await kit.db
        .update(t.holder)
        .set({
          adviserFirmId: before?.firm,
          referentAdviserId: before?.referent,
          householdId: before?.household,
        })
        .where(eq(t.holder.id, CLIENT_HOLDER))
    }
  })

  it('opens the middle office’s task, writes her history, and outlives her file’s decision', async () => {
    // The timeline holds no address: her e-mail and her number are masked (demo guards).
    const typed = 'Née à Boston, joignable au 06 39 98 00 01 ou à camille@example.org.'
    const message = 'Née à Boston, joignable au [phone] ou à [email].'
    const done = value(
      await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
        case: 'us_person',
        channel: 'phone',
        message: `  ${typed}${' '.repeat(2)}`,
      }),
    )
    const [task] = await kit.db.select().from(t.task).where(eq(t.task.id, done.taskId))
    expect(task).toMatchObject({
      kind: CONTACT_TASK,
      role: 'middle_office',
      investorFileId: await currentFile(),
      status: 'open',
    })
    // One request open at a time.
    expect(
      refusal(
        await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
          case: 'joint',
          channel: 'email',
        }),
      ),
    ).toMatchObject({ status: 409, current: 'contact_requested' })
    // Her history: the case and the channel for every reader of her holder, her message for staff.
    const lineFor = async (userId: string, audience: 'investor' | 'partner' | 'backoffice') => {
      const read = value(
        await holderHistory(kit.db, await kit.rights(userId, audience), CLIENT_HOLDER, {
          limit: 100,
        }),
      )
      // Newest first: this request's line.
      const line = read.items.find((l) => l.action === CONTACT_REQUESTED)
      return line ? { after: line.after, reason: line.reason, subject: line.subject } : null
    }
    const seen = {
      after: { case: 'us_person', channel: 'phone' },
      subject: { type: 'holder', id: CLIENT_HOLDER },
    }
    // Staff also read who was told and the task it opened.
    expect(await lineFor(PEOPLE.middle, 'backoffice')).toEqual({
      ...seen,
      after: {
        ...seen.after,
        told: { kind: 'referent', referentId: PEOPLE.adviser, firmId: expect.any(String) },
        taskId: done.taskId,
      },
      reason: message,
    })
    expect(await lineFor(PEOPLE.client, 'investor')).toEqual({ ...seen, reason: null })
    // Her firm reads that she asked and how, not her case.
    expect(await lineFor(PEOPLE.adviser, 'partner')).toEqual({
      ...seen,
      after: { channel: 'phone' },
      reason: null,
    })
    // And so does another investor who reads her holder.
    const [viewer] = await kit.db
      .insert(t.accessGrant)
      .values({
        userId: user('lp2-admin'),
        scope: 'holder',
        holderId: CLIENT_HOLDER,
        role: 'viewer',
        // In the past: the database's clock counts microseconds, a session's only milliseconds.
        startsAt: new Date(Date.now() - 60_000),
      })
      .returning({ id: t.accessGrant.id })
    try {
      expect(await lineFor(user('lp2-admin'), 'investor')).toEqual({
        ...seen,
        after: { channel: 'phone' },
        reason: null,
      })
    } finally {
      await kit.db.delete(t.accessGrant).where(eq(t.accessGrant.id, viewer?.id as string))
    }
    // A firm she joins later reads none of her requests from before.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'holder',
      subjectId: CLIENT_HOLDER,
      holderId: CLIENT_HOLDER,
      actorUserId: PEOPLE.client,
      source: 'in_app',
      action: 'introduction.accepted',
      occurredAt: new Date(Date.now() + 1000),
    })
    expect(await lineFor(PEOPLE.adviser, 'partner')).toBeNull()
    // Her file approved or refused leaves her request open: the middle office still calls her.
    const fileId = await currentFile()
    const inReview = () =>
      kit.db
        .update(t.investorFile)
        .set({ status: 'in_review', approvedBy: null, approvedAt: null })
        .where(eq(t.investorFile.id, fileId))
    await inReview()
    value(await approveFile(kit.db, await kit.compliance(), fileId))
    const [approved] = await kit.db.select().from(t.task).where(eq(t.task.id, done.taskId))
    expect(approved?.status).toBe('open')
    await inReview()
    value(
      await rejectFile(kit.db, await kit.compliance(), fileId, {
        reason: 'Démonstration',
        sharedReason: SHAREABLE_REASONS_DEFAULT[0]?.fr as string,
      }),
    )
    const [after] = await kit.db.select().from(t.task).where(eq(t.task.id, done.taskId))
    expect(after?.status).toBe('open')
    // A message at its longest is taken.
    value(await contactDone(kit.db, await kit.middle(), done.taskId, {}))
    value(
      await requestContact(kit.db, await kit.client(), CLIENT_HOLDER, {
        case: 'joint',
        channel: 'email',
        message: 'x'.repeat(2000),
      }),
    )
  })
})

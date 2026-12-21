import { and, count, eq, isNotNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import {
  acceptDepositFiles,
  cancelDeposit,
  changeDepositFile,
  confirmDepositFile,
  currentDeposit,
  DEPOSIT_MAX_FILES,
  depositAudience,
  openDeposit,
  prepareDepositFile,
  publishDeposit,
  readDepositFile,
} from './deposits'
import { type LibraryRead, library } from './library'

/**
 * BO-71 « Dépôt en masse » (D3 v145, v202; #437 step 4b): one open deposit a person, its files
 * sent, read, accepted and published all at once, on the owner's caps of 200 files and 200
 * readings a day.
 */
let kit: Kit
let fund: { fundId: string; shareClassId: string; isin: string }
let order: { id: string; reference: string }
beforeAll(async () => {
  kit = await openKit()
  const [f] = await kit.db
    .select({ fundId: t.shareClass.fundId, shareClassId: t.shareClass.id, isin: t.shareClass.isin })
    .from(t.shareClass)
    .where(
      and(
        isNotNull(t.shareClass.isin),
        sql`EXISTS (SELECT 1 FROM app.position p JOIN app.share_class c ON c.id = p.share_class_id
              WHERE c.fund_id = ${t.shareClass.fundId} AND p.units_scaled > 0)`,
      ),
    )
    .limit(1)
  fund = f as typeof fund
  const [s] = await kit.db
    .select({ id: t.subscription.id, reference: t.subscription.reference })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, CLIENT_HOLDER))
    .limit(1)
  order = s as typeof order
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const read = (r: Partial<LibraryRead>): LibraryRead => ({
  category: null,
  title: null,
  fund: null,
  isin: null,
  holder: null,
  subscriptionReference: null,
  periodEnd: null,
  language: null,
  pageCount: 1,
  ...r,
})
const engineOf = (r: LibraryRead) => ({ library: async () => r })
const at = <T>(value: T, page = 1, clear = true) => ({ value, page, clear })

const cap = (feature: 'bulk_files' | 'bulk_readings', n: number) =>
  setLimit(kit.db, CAPS[feature].parameter, n)
const uncap = (feature: 'bulk_files' | 'bulk_readings') =>
  setLimit(kit.db, CAPS[feature].parameter, null)

/** A file prepared and its bytes sent, as the browser does; `sent` confirms it. */
async function sent(w: Writer, depositId: string, bytes = PDF, name = 'f.pdf', confirm = true) {
  const p = value(
    await prepareDepositFile(kit.db, w, kit.storage, depositId, {
      fileName: name,
      mimeType: 'application/pdf',
      sizeBytes: bytes.length,
    }),
  )
  await kit.storage.write?.(p.key, bytes)
  if (!confirm) return p.file.id
  return value(await confirmDepositFile(kit.db, w, kit.storage, depositId, p.file.id)).file.id
}

/** A fresh deposit: the one open before, if any, cancelled. */
async function fresh(w: Writer) {
  const before = value(await currentDeposit(kit.db, w, kit.storage)).deposit
  if (before) value(await cancelDeposit(kit.db, w, kit.storage, before.id))
  return value(await openDeposit(kit.db, w, kit.storage)).deposit.id
}

const fileRow = async (id: string) =>
  (await kit.db.select().from(t.documentDepositFile).where(eq(t.documentDepositFile.id, id)))[0]

describe('the deposit', () => {
  it('is one a person, theirs alone, and the back office’s', async () => {
    const middle = await kit.middle()
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const id = await fresh(middle)
    expect(value(await openDeposit(kit.db, middle, kit.storage)).deposit.id).toBe(id)
    expect(value(await currentDeposit(kit.db, middle, kit.storage)).deposit?.id).toBe(id)
    // Another member of staff neither sees nor changes it.
    expect(value(await currentDeposit(kit.db, admin, kit.storage)).deposit?.id).not.toBe(id)
    expect(
      refusal(
        await prepareDepositFile(kit.db, admin, kit.storage, id, {
          fileName: 'x.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 404 })
    expect(refusal(await cancelDeposit(kit.db, admin, kit.storage, id))).toMatchObject({
      status: 404,
    })
    // A partner never reaches it.
    const adviser = await kit.as(PEOPLE.adviser, 'partner')
    expect(refusal(await openDeposit(kit.db, adviser, kit.storage))).toMatchObject({ status: 404 })
  })

  it('is cancelled on its own after 30 days, its files removed', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const file = await sent(middle, id)
    await kit.db
      .update(t.documentDeposit)
      .set({ touchedAt: new Date(Date.now() - 31 * 86_400_000) })
      .where(eq(t.documentDeposit.id, id))
    expect(value(await currentDeposit(kit.db, middle, kit.storage)).deposit).toBe(null)
    const [d] = await kit.db.select().from(t.documentDeposit).where(eq(t.documentDeposit.id, id))
    expect(d?.status).toBe('cancelled')
    expect((await fileRow(file))?.state).toBe('removed')
    expect(await kit.storage.read(`library/${file}`)).toBe(null)
    // Left 29 days, then changed: two days later it is still open, since its last step counts
    // (« Sans action pendant 30 jours »), not its opening.
    const kept = await fresh(middle)
    const old = new Date(Date.now() - 29 * 86_400_000)
    await kit.db
      .update(t.documentDeposit)
      .set({ createdAt: old, touchedAt: old })
      .where(eq(t.documentDeposit.id, kept))
    await sent(middle, kept)
    const later = { ...middle, now: new Date(Date.now() + 2 * 86_400_000) }
    expect(value(await currentDeposit(kit.db, later, kit.storage)).deposit?.id).toBe(kept)
  })
})

describe('the files', () => {
  it('takes a PDF, a JPG or a PNG of 20 MB at most, and checks the bytes sent', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const prep = (mimeType: string, sizeBytes: number) =>
      prepareDepositFile(kit.db, middle, kit.storage, id, { fileName: 'a', mimeType, sizeBytes })
    expect(refusal(await prep('text/html', 10))).toMatchObject({
      fields: { mimeType: 'not_accepted' },
    })
    expect(refusal(await prep('image/png', 20 * 1024 * 1024 + 1))).toMatchObject({
      fields: { sizeBytes: 'too_large' },
    })
    expect(await prep('image/jpeg', 10)).toMatchObject({ ok: true })
    const html = await sent(middle, id, Buffer.from('<html></html>'), 'h.pdf', false)
    expect(refusal(await confirmDepositFile(kit.db, middle, kit.storage, id, html))).toMatchObject({
      status: 400,
      fields: { file: 'content' },
    })
    expect((await fileRow(html))?.state).toBe('removed')
    const locked = await sent(
      middle,
      id,
      Buffer.from('%PDF-1.7\ntrailer << /Encrypt 5 0 R >>\n'),
      'l.pdf',
      false,
    )
    expect(
      refusal(await confirmDepositFile(kit.db, middle, kit.storage, id, locked)),
    ).toMatchObject({ status: 400, fields: { file: 'locked' } })
    const good = await sent(middle, id)
    expect((await fileRow(good))?.state).toBe('sent')
    // Sent once only.
    expect(refusal(await confirmDepositFile(kit.db, middle, kit.storage, id, good))).toMatchObject({
      status: 409,
    })
  })

  it('spends the deposit’s own caps, never the single upload’s', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    // The single upload's caps at zero leave the deposit's untouched.
    for (const k of [CAPS.uploads.parameter, CAPS.readings.parameter]) await setLimit(kit.db, k, 0)
    try {
      const file = await sent(middle, id)
      value(await readDepositFile(kit.db, middle, kit.storage, engineOf(read({})), id, file))
    } finally {
      for (const k of [CAPS.uploads.parameter, CAPS.readings.parameter])
        await setLimit(kit.db, k, null)
    }
    // Its own, at the day's count.
    const [{ n } = { n: 0 }] = await kit.db
      .select({ n: count() })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, CAPS.bulk_files.action),
          eq(t.timelineEvent.actorUserId, middle.rights.userId),
        ),
      )
    await cap('bulk_files', n)
    try {
      expect(
        refusal(
          await prepareDepositFile(kit.db, middle, kit.storage, id, {
            fileName: 'x.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 10,
          }),
        ),
      ).toMatchObject({ status: 429, error: 'daily_cap', feature: 'bulk_files' })
      // The read says the cap reached (D3 v202 `BO-71-etats` 3), and only that one.
      expect(value(await currentDeposit(kit.db, middle, kit.storage)).deposit?.capped).toEqual({
        files: true,
        readings: false,
      })
    } finally {
      await uncap('bulk_files')
    }
    const file = await sent(middle, id)
    await cap('bulk_readings', 0)
    let calls = 0
    try {
      expect(
        refusal(
          await readDepositFile(
            kit.db,
            middle,
            kit.storage,
            { library: async () => (calls++, read({})) },
            id,
            file,
          ),
        ),
      ).toMatchObject({ status: 429, feature: 'bulk_readings' })
    } finally {
      await uncap('bulk_readings')
    }
    expect(calls).toBe(0)
    expect((await fileRow(file))?.state).toBe('unread')
  })

  it('holds 200 files at most', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    await kit.db.execute(sql`INSERT INTO app.document_deposit_file
      (deposit_id, file_name, mime_type, size_bytes)
      SELECT ${id}, 'f' || n || '.pdf', 'application/pdf', 10
      FROM generate_series(1, ${DEPOSIT_MAX_FILES}) n`)
    expect(
      refusal(
        await prepareDepositFile(kit.db, middle, kit.storage, id, {
          fileName: 'one-more.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { files: 'too_many' } })
  })

  it('says a failed reading, and puts the uncertain readings first', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const clear = await sent(middle, id, PDF, 'a-clear.pdf')
    const vague = await sent(middle, id, PDF, 'b-vague.pdf')
    const failed = await sent(middle, id, PDF, 'c-failed.pdf')
    value(
      await readDepositFile(
        kit.db,
        middle,
        kit.storage,
        engineOf(
          read({
            category: at('periodic_report' as const),
            isin: at(fund.isin),
            title: at('Rapport semestriel'),
          }),
        ),
        id,
        clear,
      ),
    )
    value(
      await readDepositFile(
        kit.db,
        middle,
        kit.storage,
        engineOf(read({ holder: at('Hervou', 1, false) })),
        id,
        vague,
      ),
    )
    await expect(readDepositFile(kit.db, middle, kit.storage, null, id, failed)).rejects.toThrow(
      ReadingUnavailable,
    )
    await expect(
      readDepositFile(
        kit.db,
        middle,
        kit.storage,
        {
          library: async () => {
            throw new Error('provider says: 500')
          },
        },
        id,
        failed,
      ),
    ).rejects.toThrow(ReadingUnavailable)
    const view = value(await currentDeposit(kit.db, middle, kit.storage)).deposit
    expect(view?.files.map((f) => [f.fileName, f.state, f.confidence])).toEqual([
      ['c-failed.pdf', 'unread', null],
      ['b-vague.pdf', 'read', 'uncertain'],
      ['a-clear.pdf', 'read', 'clear'],
    ])
    expect(view?.files[1]?.proposal?.holderPartial).toBe('Hervou')
    expect(view?.files[2]?.proposal?.shareClassId?.value).toBe(fund.shareClassId)
  })
})

describe('the steps under the lock', () => {
  it('refuses a file of another deposit, and every step once past 30 days', async () => {
    const middle = await kit.middle()
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const other = await fresh(admin)
    const foreign = await sent(admin, other)
    const id = await fresh(middle)
    const mine = await sent(middle, id)
    const fields = { category: 'regulation', title: 'Règlement', fundId: fund.fundId }
    expect(
      refusal(await acceptDepositFiles(kit.db, middle, id, { files: [{ id: foreign, fields }] })),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await changeDepositFile(kit.db, middle, kit.storage, id, foreign, { remove: true })),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await confirmDepositFile(kit.db, middle, kit.storage, id, foreign)),
    ).toMatchObject({ status: 404 })
    await expect(
      readDepositFile(kit.db, middle, kit.storage, null, id, foreign),
    ).resolves.toMatchObject({ ok: false, status: 404 })
    expect((await fileRow(foreign))?.state).toBe('sent')
    // A file id that is no id is a 400, never a 500.
    expect(
      refusal(await acceptDepositFiles(kit.db, middle, id, { files: [{ id: 'x', fields }] })),
    ).toMatchObject({ status: 400 })
    // Past 30 days, a step on it is refused before its next read cancels it.
    await kit.db
      .update(t.documentDeposit)
      .set({ touchedAt: new Date(Date.now() - 31 * 86_400_000) })
      .where(eq(t.documentDeposit.id, id))
    expect(
      refusal(await acceptDepositFiles(kit.db, middle, id, { files: [{ id: mine, fields }] })),
    ).toMatchObject({ status: 409 })
    value(await cancelDeposit(kit.db, admin, kit.storage, other))
  })

  it('journals each step, and a reading that ends after « Retirer » leaves the file removed', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const a = await sent(middle, id, PDF, 'a.pdf')
    const b = await sent(middle, id, PDF, 'b.pdf')
    const refused = await sent(middle, id, Buffer.from('not a pdf'), 'c.pdf', false)
    expect(
      refusal(await confirmDepositFile(kit.db, middle, kit.storage, id, refused)),
    ).toMatchObject({ status: 400 })
    // « Retirer » while b is read: the engine's answer arrives after.
    let seen: { fileName?: string } = {}
    const slow = {
      library: async (scan: { fileName?: string }) => {
        seen = scan
        value(await changeDepositFile(kit.db, middle, kit.storage, id, b, { remove: true }))
        throw new Error('provider says: 500')
      },
    }
    await expect(readDepositFile(kit.db, middle, kit.storage, slow, id, b)).rejects.toThrow(
      ReadingUnavailable,
    )
    expect(seen.fileName).toBe('b.pdf')
    expect((await fileRow(b))?.state).toBe('removed')
    value(await readDepositFile(kit.db, middle, kit.storage, engineOf(read({})), id, a))
    value(
      await acceptDepositFiles(kit.db, middle, id, {
        files: [{ id: a, fields: { category: 'regulation', title: 'R', fundId: fund.fundId } }],
      }),
    )
    value(await changeDepositFile(kit.db, middle, kit.storage, id, a, { accepted: false }))
    const actions = (
      await kit.db
        .select({ action: t.timelineEvent.action })
        .from(t.timelineEvent)
        .where(eq(t.timelineEvent.subjectId, id))
    ).map((r) => r.action)
    for (const action of [
      'document.deposit_file_sent',
      'document.deposit_file_refused',
      'document.deposit_file_removed',
      'document.deposit_file_proposed',
      'document.deposit_files_accepted',
      'document.deposit_file_reopened',
    ]) {
      expect(actions.includes(action), action).toBe(true)
    }
    // The reading that failed after « Retirer » wrote no `unread` line.
    expect(actions.includes('document.deposit_file_unread')).toBe(false)
  })

  it('publishes what stands under the lock: a file removed since is not published', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const a = await sent(middle, id, PDF, 'a.pdf')
    value(
      await acceptDepositFiles(kit.db, middle, id, {
        files: [{ id: a, fields: { category: 'regulation', title: 'R', fundId: fund.fundId } }],
      }),
    )
    // The bytes changed in storage since « sent »: refused at « Publier ».
    await kit.storage.write?.(`library/${a}`, Buffer.from('not a pdf'), 'application/pdf', true)
    expect(refusal(await publishDeposit(kit.db, middle, kit.storage, id))).toMatchObject({
      status: 400,
    })
    await kit.storage.write?.(`library/${a}`, PDF, 'application/pdf', true)
    // A file sent and accepted after the bytes were read, before the lock: refused, not skipped.
    let late = ''
    const storage = {
      ...kit.storage,
      read: async (key: string) => {
        const bytes = await kit.storage.read(key)
        if (key === `library/${a}` && !late) {
          late = await sent(middle, id, PDF, 'late.pdf')
          value(
            await acceptDepositFiles(kit.db, middle, id, {
              files: [
                { id: late, fields: { category: 'regulation', title: 'R', fundId: fund.fundId } },
              ],
            }),
          )
        }
        return bytes
      },
    }
    expect(refusal(await publishDeposit(kit.db, middle, storage, id))).toMatchObject({
      status: 409,
    })
    const [d] = await kit.db.select().from(t.documentDeposit).where(eq(t.documentDeposit.id, id))
    expect(d?.status).toBe('open')
    value(await cancelDeposit(kit.db, middle, kit.storage, id))
  })

  it('refuses a reading that succeeds after « Retirer », and a second one of the same file', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const c = await sent(middle, id, PDF, 'c.pdf')
    let calls = 0
    const removing = {
      library: async () => {
        calls += 1
        // A second reading of c while this one runs: refused before the engine, not paid.
        expect(
          refusal(await readDepositFile(kit.db, middle, kit.storage, removing, id, c)),
        ).toMatchObject({ status: 409 })
        value(await changeDepositFile(kit.db, middle, kit.storage, id, c, { remove: true }))
        return read({ title: at('T') })
      },
    }
    expect(
      refusal(await readDepositFile(kit.db, middle, kit.storage, removing, id, c)),
    ).toMatchObject({ status: 409 })
    expect(calls).toBe(1)
    expect((await fileRow(c))?.state).toBe('removed')
    const lines = async (action: string) =>
      (
        await kit.db
          .select({ n: count() })
          .from(t.timelineEvent)
          .where(
            and(eq(t.timelineEvent.action, action), sql`${t.timelineEvent.after}->>'file' = ${c}`),
          )
      )[0]?.n
    expect(await lines('document.deposit_file_proposed')).toBe(0)
    const spent = await kit.db
      .select({ n: count() })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'document.deposit_file_read'),
          eq(t.timelineEvent.subjectId, c),
        ),
      )
    expect(spent[0]?.n).toBe(1)
    // Past 30 days, a reading is refused before a reading is spent or the engine called.
    const d = await sent(middle, id, PDF, 'd.pdf')
    await kit.db
      .update(t.documentDeposit)
      .set({ touchedAt: new Date(Date.now() - 31 * 86_400_000) })
      .where(eq(t.documentDeposit.id, id))
    expect(
      refusal(await readDepositFile(kit.db, middle, kit.storage, removing, id, d)),
    ).toMatchObject({ status: 409 })
    expect(calls).toBe(1)
    await kit.db
      .update(t.documentDeposit)
      .set({ touchedAt: new Date() })
      .where(eq(t.documentDeposit.id, id))
    value(await cancelDeposit(kit.db, middle, kit.storage, id))
  })

  it('makes each step wait for the deposit’s lock, then refuses it once closed', async () => {
    const middle = await kit.middle()
    const fields = { category: 'regulation', title: 'R', fundId: fund.fundId }
    const steps: [string, (id: string, f: string) => Promise<unknown>][] = [
      [
        'remove',
        (id, f) => changeDepositFile(kit.db, middle, kit.storage, id, f, { remove: true }),
      ],
      ['accept', (id, f) => acceptDepositFiles(kit.db, middle, id, { files: [{ id: f, fields }] })],
      ['publish', (id) => publishDeposit(kit.db, middle, kit.storage, id)],
    ]
    for (const [name, step] of steps) {
      const id = await fresh(middle)
      const f = await sent(middle, id)
      value(await acceptDepositFiles(kit.db, middle, id, { files: [{ id: f, fields }] }))
      // Another connection holds the deposit's row, then closes it.
      let locked!: () => void
      let close!: () => void
      const isLocked = new Promise<void>((r) => {
        locked = r
      })
      const closing = new Promise<void>((r) => {
        close = r
      })
      const holder = kit.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT 1 FROM app.document_deposit WHERE id = ${id} FOR UPDATE`)
        locked()
        await closing
        await tx
          .update(t.documentDeposit)
          .set({ status: 'cancelled', closedAt: new Date() })
          .where(eq(t.documentDeposit.id, id))
      })
      await isLocked
      const running = step(id, f)
      const first = await Promise.race([
        running.then(() => 'done'),
        new Promise((r) => setTimeout(() => r('waiting'), 300)),
      ])
      expect(first, name).toBe('waiting')
      close()
      await holder
      expect(await running, name).toMatchObject({ ok: false, status: 409 })
    }
  })
})

describe('the publication', () => {
  it('accepts by line or selection, checks each, and publishes all at once', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const report = await sent(middle, id, PDF, 'rapport.pdf')
    const proposal = value(
      await readDepositFile(
        kit.db,
        middle,
        kit.storage,
        engineOf(read({ category: at('periodic_report' as const), isin: at(fund.isin) })),
        id,
        report,
      ),
    ).file.proposal
    const note = await sent(middle, id, PDF, 'avis.pdf')
    const gone = await sent(middle, id, PDF, 'note.pdf')
    // Not yet: a file waits.
    expect(refusal(await publishDeposit(kit.db, middle, kit.storage, id))).toMatchObject({
      fields: { files: 'not_accepted' },
    })
    const reportFields = {
      category: 'periodic_report',
      title: 'Rapport semestriel',
      fundId: proposal?.fundId?.value,
      shareClassId: proposal?.shareClassId?.value,
      periodEnd: '2026-06-30',
    }
    const answer = value(
      await acceptDepositFiles(kit.db, middle, id, {
        files: [
          { id: report, fields: reportFields },
          // A personal document sending a fund: refused, said for its line.
          {
            id: note,
            fields: {
              category: 'tax',
              title: 'Attestation',
              holderId: CLIENT_HOLDER,
              fundId: fund.fundId,
            },
          },
        ],
      }),
    )
    expect(answer.accepted).toEqual([report])
    expect(answer.refused[note]).toEqual({ fundId: 'personal' })
    value(
      await acceptDepositFiles(kit.db, middle, id, {
        files: [
          {
            id: note,
            fields: {
              category: 'transaction_confirmation',
              title: 'Avis d’opéré',
              holderId: CLIENT_HOLDER,
              subscriptionId: order.id,
            },
          },
        ],
      }),
    )
    value(await changeDepositFile(kit.db, middle, kit.storage, id, gone, { remove: true }))
    expect(await kit.storage.read(`library/${gone}`)).toBe(null)
    // A file removed is never accepted again.
    expect(
      value(
        await acceptDepositFiles(kit.db, middle, id, {
          files: [{ id: gone, fields: { category: 'tax', title: 'A', holderId: CLIENT_HOLDER } }],
        }),
      ).refused[gone],
    ).toEqual({ file: 'removed' })
    // « Qui verra quoi »: each accepted file, counted.
    const who = value(await depositAudience(kit.db, middle.rights, id))
    expect(Object.fromEntries(who.files.map((f) => [f.id, f.audience.kind]))).toEqual({
      [report]: 'report',
      [note]: 'personal',
    })
    const published = value(await publishDeposit(kit.db, middle, kit.storage, id))
    expect(published.documents).toBe(2)
    const docs = await kit.db
      .select()
      .from(t.document)
      .where(sql`${t.document.id} IN (${report}, ${note})`)
    expect(
      docs.map((d) => [d.id, d.visibility, d.fileName, d.publishedAt !== null]).sort(),
    ).toEqual(
      [
        [note, 'holder', 'avis.pdf', true],
        [report, 'fund_holders', 'rapport.pdf', true],
      ].sort(),
    )
    const sources = await kit.db
      .select({ id: t.timelineEvent.subjectId, source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, 'document.published'),
          sql`${t.timelineEvent.subjectId} IN (${report}, ${note})`,
        ),
      )
    expect(Object.fromEntries(sources.map((s) => [s.id, s.source]))).toEqual({
      [report]: 'ai_proposal_accepted',
      [note]: 'in_app',
    })
    const [n10] = await kit.db
      .select({ n: count() })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, note)))
    expect(n10?.n).toBeGreaterThan(0)
    // BO-70 says these lines came by a deposit (« Sarah B., dépôt en masse »), and no other.
    const { lines } = value(await library(kit.db, middle.rights, {}, new Date()))
    const via = Object.fromEntries(lines.map((l) => [l.id, l.viaDeposit]))
    expect([via[report], via[note]]).toEqual([true, true])
    expect(Object.values(via).filter(Boolean).length).toBeGreaterThanOrEqual(2)
    expect(lines.some((l) => l.viaDeposit === false)).toBe(true)
    expect(value(await currentDeposit(kit.db, middle, kit.storage)).deposit).toBe(null)
    // Once only.
    expect(refusal(await publishDeposit(kit.db, middle, kit.storage, id))).toMatchObject({
      status: 409,
    })
  })

  it('publishes nothing when one file no longer passes', async () => {
    const middle = await kit.middle()
    const id = await fresh(middle)
    const a = await sent(middle, id, PDF, 'a.pdf')
    const b = await sent(middle, id, PDF, 'b.pdf')
    value(
      await acceptDepositFiles(kit.db, middle, id, {
        files: [a, b].map((f) => ({
          id: f,
          fields: { category: 'tax', title: 'Attestation fiscale', holderId: CLIENT_HOLDER },
        })),
      }),
    )
    // b's assignment changed under it, as a holder gone or a right taken.
    await kit.db
      .update(t.documentDepositFile)
      .set({ assignment: { category: 'tax', title: 'Attestation fiscale', holderId: fund.fundId } })
      .where(eq(t.documentDepositFile.id, b))
    expect(refusal(await publishDeposit(kit.db, middle, kit.storage, id))).toMatchObject({
      status: 400,
    })
    const docs = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(sql`${t.document.id} IN (${a}, ${b})`)
    expect(docs).toEqual([])
    expect((await fileRow(a))?.state).toBe('sent')
  })

  it('refuses a holder the administrator may not file for, and « Corriger » reopens a line', async () => {
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const id = await fresh(admin)
    const f = await sent(admin, id)
    const answer = value(
      await acceptDepositFiles(kit.db, admin, id, {
        files: [
          { id: f, fields: { category: 'tax', title: 'Attestation', holderId: CLIENT_HOLDER } },
        ],
      }),
    )
    expect(answer.refused[f]).toEqual({ holderId: 'not_allowed' })
    value(
      await acceptDepositFiles(kit.db, admin, id, {
        files: [
          {
            id: f,
            fields: {
              category: 'regulation',
              title: 'Règlement',
              fundId: fund.fundId,
            },
          },
        ],
      }),
    )
    expect((await fileRow(f))?.acceptedAt).not.toBe(null)
    value(await changeDepositFile(kit.db, admin, kit.storage, id, f, { accepted: false }))
    expect((await fileRow(f))?.acceptedAt).toBe(null)
    value(await cancelDeposit(kit.db, admin, kit.storage, id))
    expect((await fileRow(f))?.state).toBe('removed')
    expect(await kit.storage.read(`library/${f}`)).toBe(null)
  })
})

import { and, count, desc, eq, isNotNull, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { ReadingUnavailable } from '../subscriptions/paper-reading'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import {
  LIBRARY_PUBLISHED,
  type LibraryRead,
  library,
  libraryAudience,
  libraryHolders,
  prepareLibraryUpload,
  publishLibraryDocument,
  readLibraryUpload,
} from './library'
import { pageCountOf } from './pages'

/**
 * BO-70 « Documents » (D3 v160; #437 step 4a): the file first, its reading, « Qui verra ce
 * document », the publication with N10, and the library with its filters.
 */
let kit: Kit
let fund: { fundId: string; shareClassId: string; isin: string; name: string }
let order: { id: string; reference: string; holderId: string }
let holderName: string
beforeAll(async () => {
  kit = await openKit()
  // A fund with holders, and a class with its ISIN.
  const [f] = await kit.db
    .select({
      fundId: t.shareClass.fundId,
      shareClassId: t.shareClass.id,
      isin: t.shareClass.isin,
      name: t.fund.name,
    })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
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
    .select({
      id: t.subscription.id,
      reference: t.subscription.reference,
      holderId: t.subscription.holderId,
    })
    .from(t.subscription)
    .where(eq(t.subscription.holderId, CLIENT_HOLDER))
    .limit(1)
  order = s as typeof order
  const [p] = await kit.db
    .select({ first: t.person.firstNames, last: t.person.lastName })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(eq(t.holder.id, CLIENT_HOLDER))
  holderName = `${p?.first} ${p?.last}`
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

async function dropped(w: Writer, bytes = PDF) {
  const prepared = value(
    await prepareLibraryUpload(kit.db, w, kit.storage, {
      mimeType: 'application/pdf',
      sizeBytes: bytes.length,
    }),
  )
  await kit.storage.write?.(prepared.key, bytes)
  return prepared.key
}

const read = (r: Partial<LibraryRead>): LibraryRead => ({
  category: null,
  title: null,
  fund: null,
  isin: null,
  holder: null,
  subscriptionReference: null,
  periodEnd: null,
  language: null,
  pageCount: 2,
  ...r,
})
const engineOf = (r: LibraryRead) => ({ library: async () => r })
const at = <T>(value: T, page = 1, clear = true) => ({ value, page, clear })

const n10 = async (id: string) =>
  (
    await kit.db
      .select({ n: count() })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, id)))
  )[0]?.n ?? 0

describe('the file first', () => {
  it('gives a signed URL to the back office for a PDF, and to no one else', async () => {
    const middle = await kit.middle()
    const key = await dropped(middle)
    expect(key.startsWith('library/')).toBe(true)
    for (const w of [await kit.client(), await kit.adviser()]) {
      expect(
        refusal(
          await prepareLibraryUpload(kit.db, w, kit.storage, {
            mimeType: 'application/pdf',
            sizeBytes: 10,
          }),
        ),
      ).toMatchObject({ status: 404 })
    }
    // Compliance and sales neither manage the funds nor file the middle office's documents.
    for (const who of [PEOPLE.compliance, PEOPLE.sales]) {
      const w = await kit.as(who, 'backoffice')
      expect(
        refusal(
          await prepareLibraryUpload(kit.db, w, kit.storage, {
            mimeType: 'application/pdf',
            sizeBytes: 10,
          }),
        ),
      ).toMatchObject({ status: 404 })
    }
    for (const [input, fields] of [
      [{ mimeType: 'image/png', sizeBytes: 10 }, { mimeType: 'not_accepted' }],
      [{ mimeType: 'application/pdf', sizeBytes: 0 }, { sizeBytes: 'too_large' }],
      [
        { mimeType: 'application/pdf', sizeBytes: 20 * 1024 * 1024 + 1 },
        { sizeBytes: 'too_large' },
      ],
    ] as const) {
      expect(refusal(await prepareLibraryUpload(kit.db, middle, kit.storage, input))).toMatchObject(
        { status: 400, fields },
      )
    }
  })
})

describe('the automatic reading', () => {
  it('proposes the class and the fund from an ISIN, each with its page', async () => {
    const middle = await kit.middle()
    const key = await dropped(middle)
    const proposal = value(
      await readLibraryUpload(
        kit.db,
        middle,
        kit.storage,
        engineOf(
          read({
            category: at('annual_report' as const),
            title: at('Rapport annuel 2025'),
            isin: at(` ${fund.isin.toLowerCase()} `, 3),
            periodEnd: at('2025-12-31', 1, false),
            language: at('fr' as const),
            pageCount: 38,
          }),
        ),
        { key },
      ),
    )
    expect(proposal.class).toMatchObject({ value: 'generic' })
    expect(proposal.category).toMatchObject({ value: 'annual_report', confidence: 'clear' })
    expect(proposal.fundId).toMatchObject({ value: fund.fundId, page: 3 })
    expect(proposal.shareClassId).toMatchObject({ value: fund.shareClassId, page: 3 })
    expect(proposal.periodEnd).toMatchObject({ value: '2025-12-31', confidence: 'uncertain' })
    expect(proposal.holderId).toBe(null)
    // The pages are the file's, not what the reading said.
    expect(proposal.pageCount).toBe(pageCountOf(PDF, 'application/pdf'))
  })

  it('proposes the holder and the order from a reference, and a holder only by a whole name', async () => {
    const middle = await kit.middle()
    const byReference = value(
      await readLibraryUpload(
        kit.db,
        middle,
        kit.storage,
        engineOf(
          read({
            category: at('transaction_confirmation' as const),
            subscriptionReference: at(order.reference.toLowerCase(), 1),
          }),
        ),
        { key: await dropped(middle) },
      ),
    )
    expect(byReference.class).toMatchObject({ value: 'personal' })
    expect(byReference.holderId).toMatchObject({ value: CLIENT_HOLDER })
    expect(byReference.subscriptionId).toMatchObject({ value: order.id })
    expect(byReference.fundId).toBe(null)
    // The holder proposed comes with its name and its orders, for its field.
    expect(byReference.holder?.name).toBe(holderName)
    expect(byReference.holder?.subscriptions.some((s) => s.id === order.id && !!s.shareClass)).toBe(
      true,
    )
    const byName = value(
      await readLibraryUpload(
        kit.db,
        middle,
        kit.storage,
        engineOf(read({ holder: at(holderName.toUpperCase()) })),
        { key: await dropped(middle) },
      ),
    )
    expect(byName.holderId).toMatchObject({ value: CLIENT_HOLDER })
    expect(byName.holderPartial).toBe(null)
    // A name read in part proposes nothing, and says what was read (BO-71 « Hervou »).
    const part = holderName.slice(0, 5)
    const partial = value(
      await readLibraryUpload(
        kit.db,
        middle,
        kit.storage,
        engineOf(read({ holder: at(part, 1, false), category: at('kid' as const) })),
        { key: await dropped(middle) },
      ),
    )
    expect(partial.holderId).toBe(null)
    expect(partial.holderPartial).toBe(part)
    // A category of the other class than what it attaches to is not proposed.
    expect(partial.class).toMatchObject({ value: 'generic' })
  })

  it('reads only the caller’s own key, a PDF, and with an engine', async () => {
    const middle = await kit.middle()
    const admin = await kit.as(PEOPLE.admin, 'backoffice')
    const key = await dropped(middle)
    expect(
      refusal(await readLibraryUpload(kit.db, admin, kit.storage, engineOf(read({})), { key })),
    ).toMatchObject({ status: 400, fields: { key: 'not_yours' } })
    await expect(readLibraryUpload(kit.db, middle, kit.storage, null, { key })).rejects.toThrow(
      ReadingUnavailable,
    )
    const html = await dropped(middle, Buffer.from('<html></html>'))
    expect(
      refusal(
        await readLibraryUpload(kit.db, middle, kit.storage, engineOf(read({})), { key: html }),
      ),
    ).toMatchObject({ status: 400, fields: { file: 'content' } })
    // A password-protected PDF: its readers could not open it, whatever the browser checked.
    const locked = await dropped(middle, Buffer.from('%PDF-1.7\ntrailer << /Encrypt 5 0 R >>\n'))
    expect(
      refusal(
        await readLibraryUpload(kit.db, middle, kit.storage, engineOf(read({})), { key: locked }),
      ),
    ).toMatchObject({ status: 400, fields: { file: 'locked' } })
    expect(
      refusal(
        await publishLibraryDocument(kit.db, middle, kit.storage, {
          key: locked,
          category: 'tax',
          title: 'Attestation',
          holderId: CLIENT_HOLDER,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { file: 'locked' } })
  })
  it('spends the day’s uploads and readings, as every single upload does', async () => {
    const middle = await kit.middle()
    const key = await dropped(middle)
    const capped = (feature: 'uploads' | 'readings') => setLimit(kit.db, CAPS[feature].parameter, 0)
    let calls = 0
    const counted = { library: async () => (calls++, read({})) }
    await capped('uploads')
    try {
      expect(
        refusal(
          await prepareLibraryUpload(kit.db, middle, kit.storage, {
            mimeType: 'application/pdf',
            sizeBytes: PDF.length,
          }),
        ),
      ).toMatchObject({ status: 429, error: 'daily_cap', feature: 'uploads' })
    } finally {
      await setLimit(kit.db, CAPS.uploads.parameter, null)
    }
    await capped('readings')
    try {
      expect(
        refusal(await readLibraryUpload(kit.db, middle, kit.storage, counted, { key })),
      ).toMatchObject({ status: 429, error: 'daily_cap', feature: 'readings' })
    } finally {
      await setLimit(kit.db, CAPS.readings.parameter, null)
    }
    // The engine is not called past the cap.
    expect(calls).toBe(0)
  })
})

describe('« Publier le document »', () => {
  it('files a personal document for its holder, tells its users, and says the reading was accepted', async () => {
    const middle = await kit.middle()
    const key = await dropped(middle)
    value(
      await readLibraryUpload(
        kit.db,
        middle,
        kit.storage,
        engineOf(
          read({
            category: at('transaction_confirmation' as const),
            subscriptionReference: at(order.reference),
          }),
        ),
        { key },
      ),
    )
    const audience = value(
      await libraryAudience(kit.db, middle.rights, {
        category: 'transaction_confirmation',
        holderId: CLIENT_HOLDER,
        subscriptionId: order.id,
      }),
    )
    expect(audience).toMatchObject({ kind: 'personal', holder: holderName })
    if (audience.kind !== 'personal') throw new Error('personal')
    expect(audience.advisers).toBeLessThanOrEqual(audience.notified)
    expect(['M.', 'Mme']).toContain(audience.civility)
    const published = value(
      await publishLibraryDocument(kit.db, middle, kit.storage, {
        key,
        fileName: 'avis_SOUS.pdf',
        category: 'transaction_confirmation',
        title: '  Avis   d’opéré ',
        holderId: CLIENT_HOLDER,
        subscriptionId: order.id,
        periodEnd: '2026-11-06',
        language: 'fr',
      }),
    )
    expect(published.document).toMatchObject({
      class: 'personal',
      visibility: 'holder',
      title: 'Avis d’opéré',
      fileName: 'avis_SOUS.pdf',
      holderId: CLIENT_HOLDER,
      subscriptionId: order.id,
    })
    expect(published.document.publishedAt).not.toBe(null)
    expect(await n10(published.document.id)).toBeGreaterThan(0)
    expect(published.notified).toBe(audience.kind === 'personal' ? audience.notified : -1)
    const [line] = await kit.db
      .select({ source: t.timelineEvent.source, staffOnly: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, LIBRARY_PUBLISHED),
          eq(t.timelineEvent.subjectId, published.document.id),
        ),
      )
    expect(line).toEqual({ source: 'ai_proposal_accepted', staffOnly: 'yes' })
    // Once only.
    expect(
      refusal(
        await publishLibraryDocument(kit.db, middle, kit.storage, {
          key,
          category: 'transaction_confirmation',
          title: 'Avis',
          holderId: CLIENT_HOLDER,
        }),
      ),
    ).toMatchObject({ status: 409 })
    // Nor read again once published: no reading spent, no proposal after the fact.
    expect(
      refusal(await readLibraryUpload(kit.db, middle, kit.storage, engineOf(read({})), { key })),
    ).toMatchObject({ status: 409 })
  })

  it('says a corrected attachment is the person’s, and files a catalogue document without a notice', async () => {
    const middle = await kit.middle()
    const key = await dropped(middle)
    value(
      await readLibraryUpload(
        kit.db,
        middle,
        kit.storage,
        engineOf(read({ category: at('regulation' as const), isin: at(fund.isin) })),
        { key },
      ),
    )
    // The class is left out: the regulation is the whole fund's, not the class's read.
    const published = value(
      await publishLibraryDocument(kit.db, middle, kit.storage, {
        key,
        category: 'regulation',
        title: 'Règlement',
        fundId: fund.fundId,
      }),
    )
    expect(published.document).toMatchObject({ class: 'generic', visibility: 'catalogue' })
    expect(await n10(published.document.id)).toBe(0)
    expect(published.notified).toBe(0)
    const [line] = await kit.db
      .select({ source: t.timelineEvent.source, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.action, LIBRARY_PUBLISHED),
          eq(t.timelineEvent.subjectId, published.document.id),
        ),
      )
    expect(line).toEqual({ source: 'in_app', visible: 'no' })
  })

  it('files a report for the fund’s holders and tells them and their advisers', async () => {
    const middle = await kit.middle()
    const audience = value(
      await libraryAudience(kit.db, middle.rights, {
        category: 'periodic_report',
        fundId: fund.fundId,
      }),
    )
    expect(audience).toMatchObject({ kind: 'report', fund: fund.name, shareClass: null })
    if (audience.kind !== 'report') throw new Error('not a report')
    expect(audience.holders).toBeGreaterThan(0)
    const published = value(
      await publishLibraryDocument(kit.db, middle, kit.storage, {
        key: await dropped(middle),
        category: 'periodic_report',
        title: 'Rapport semestriel au 30/06/2026',
        fundId: fund.fundId,
        periodEnd: '2026-06-30',
      }),
    )
    expect(published.document.visibility).toBe('fund_holders')
    expect(await n10(published.document.id)).toBe(audience.notified)
    expect(published.notified).toBe(audience.notified)
    expect(published.holders).toBe(audience.holders)
  })

  it('counts a report on one class for that class, and names it (#868)', async () => {
    const middle = await kit.middle()
    const of = async (shareClassId?: string) =>
      value(
        await libraryAudience(kit.db, middle.rights, {
          category: 'periodic_report',
          fundId: fund.fundId,
          ...(shareClassId ? { shareClassId } : {}),
        }),
      )
    const [cls] = await kit.db
      .select({ code: t.shareClass.code })
      .from(t.shareClass)
      .where(eq(t.shareClass.id, fund.shareClassId))
    const one = await of(fund.shareClassId)
    expect(one).toMatchObject({ kind: 'report', shareClass: cls?.code })
    const all = await of()
    if (one.kind !== 'report' || all.kind !== 'report') throw new Error('not a report')
    expect(one.holders).toBeGreaterThan(0)
    expect(one.holders <= all.holders).toBe(true)
  })

  it('counts no adviser for a holder whose units the firm does not read (#253)', async () => {
    const middle = await kit.middle()
    // A firm and a fund where each of the firm's holders got its units by orders.
    const picked = await kit.db.execute(sql`
      SELECT h.adviser_firm_id AS firm, c.fund_id AS fund FROM app.holder h
        JOIN app.position p ON p.holder_id = h.id
        JOIN app.share_class c ON c.id = p.share_class_id
      WHERE p.units_scaled > 0 AND h.adviser_firm_id IS NOT NULL
      GROUP BY h.adviser_firm_id, c.fund_id
      HAVING bool_and(p.units_scaled <= (SELECT coalesce(sum(x.units_scaled), 0) FROM app.operation x
            JOIN app.subscription s ON s.id = x.subscription_id
            WHERE x.holder_id = h.id AND x.share_class_id = p.share_class_id
              AND x.type = 'subscription')
          AND NOT EXISTS (SELECT 1 FROM app.commitment m
            WHERE m.holder_id = h.id AND m.fund_id = c.fund_id))
      LIMIT 1`)
    const row =
      (picked as unknown as { rows?: { firm: string; fund: string }[] }).rows?.[0] ??
      (picked as unknown as { firm: string; fund: string }[])[0]
    if (!row) throw new Error('the seed has no firm whose holders got their units by orders')
    const count = async () => {
      const a = value(
        await libraryAudience(kit.db, middle.rights, {
          category: 'annual_report',
          fundId: row.fund,
        }),
      )
      if (a.kind !== 'report') throw new Error('not a report')
      return a
    }
    const before = await count()
    expect(before.advisers).toBeGreaterThan(0)
    // Their orders made direct, and not shown to the firm: it reads none of their units.
    await kit.db.execute(sql`UPDATE app.subscription SET channel = 'direct'
      WHERE holder_id IN (SELECT id FROM app.holder WHERE adviser_firm_id = ${row.firm})`)
    await kit.db.execute(sql`UPDATE app.holder SET direct_orders_shown = false
      WHERE adviser_firm_id = ${row.firm}`)
    const after = await count()
    expect(after.holders).toBe(before.holders)
    expect(after.advisers).toBeLessThan(before.advisers)
  })

  it('refuses a field out of place, and staff who may not file it', async () => {
    const middle = await kit.middle()
    const key = await dropped(middle)
    const base = { key, title: 'Un document' }
    for (const [input, fields] of [
      [{ category: 'identity' }, { category: 'unknown' }],
      [{}, { category: 'required' }],
      [{ category: 'kid', title: ' ' }, { title: 'required' }],
      [{ category: 'kid' }, { fundId: 'required' }],
      [{ category: 'kid', fundId: fund.fundId }, { shareClassId: 'required' }],
      [{ category: 'kid', fundId: fund.fundId, holderId: CLIENT_HOLDER }, { holderId: 'generic' }],
      [
        {
          category: 'kid',
          fundId: fund.fundId,
          shareClassId: '00000000-0000-4000-8000-000000000000',
        },
        { shareClassId: 'not_the_funds' },
      ],
      [{ category: 'tax' }, { holderId: 'required' }],
      [{ category: 'tax', holderId: CLIENT_HOLDER, fundId: fund.fundId }, { fundId: 'personal' }],
      [
        {
          category: 'tax',
          holderId: CLIENT_HOLDER,
          subscriptionId: '00000000-0000-4000-8000-000000000000',
        },
        { subscriptionId: 'not_the_holders' },
      ],
      [
        { category: 'tax', holderId: CLIENT_HOLDER, periodEnd: '2026-13-01' },
        { periodEnd: 'invalid' },
      ],
      [{ category: 'tax', holderId: CLIENT_HOLDER, language: 'de' }, { language: 'invalid' }],
    ] as const) {
      expect(
        refusal(await publishLibraryDocument(kit.db, middle, kit.storage, { ...base, ...input })),
      ).toMatchObject({ status: 400, fields })
    }
    // Nothing was filed under the key.
    const [none] = await kit.db
      .select({ n: count() })
      .from(t.document)
      .where(eq(t.document.storageKey, key))
    expect(none?.n).toBe(0)
    // A class still in draft: its documents are filed from the fund's sheet (#583).
    await kit.db
      .update(t.shareClass)
      .set({ status: 'draft' })
      .where(eq(t.shareClass.id, fund.shareClassId))
    try {
      expect(
        refusal(
          await publishLibraryDocument(kit.db, middle, kit.storage, {
            ...base,
            category: 'kid',
            fundId: fund.fundId,
            shareClassId: fund.shareClassId,
          }),
        ),
      ).toMatchObject({ status: 400, fields: { shareClassId: 'draft' } })
    } finally {
      await kit.db
        .update(t.shareClass)
        .set({ status: 'published' })
        .where(eq(t.shareClass.id, fund.shareClassId))
    }
    // The administrator files a fund's document, not a holder's.
    expect(
      refusal(
        await libraryAudience(kit.db, (await kit.as(PEOPLE.admin, 'backoffice')).rights, {
          category: 'tax',
          holderId: CLIENT_HOLDER,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { holderId: 'not_allowed' } })
    expect(
      refusal(
        await publishLibraryDocument(
          kit.db,
          await kit.as(PEOPLE.sales, 'backoffice'),
          kit.storage,
          {
            ...base,
            category: 'tax',
            holderId: CLIENT_HOLDER,
          },
        ),
      ),
    ).toMatchObject({ status: 404 })
  })
})

describe('the library', () => {
  it('lists the published documents, the newest first, with their filters', async () => {
    const middle = await kit.middle()
    // A document kept with the staff, a fund's and a holder's: never in the library. Its own file
    // name: copied from the order's notice, it must not be the row the copies below are made of.
    for (const kind of ['generic', 'personal']) {
      await kit.db.execute(sql`INSERT INTO app.document
        SELECT (jsonb_populate_record(NULL::app.document, to_jsonb(d) || jsonb_build_object(
          'id', gen_random_uuid(), 'visibility', 'staff_only', 'title', 'Réservé à l’équipe',
          'file_name', 'reserve-equipe.pdf', 'storage_key', 'staff/' || gen_random_uuid()))).*
        FROM app.document d WHERE d.class = ${kind} AND d.deleted_at IS NULL LIMIT 1`)
    }
    const all = value(await library(kit.db, middle.rights, {}, new Date()))
    expect(all.lines.length).toBeGreaterThan(0)
    expect(all.lines.every((l) => l.class === 'generic' || l.class === 'personal')).toBe(true)
    expect(all.lines.some((l) => l.visibility === 'staff_only')).toBe(false)
    expect(all.lines.some((l) => l.title === 'Réservé à l’équipe')).toBe(false)
    const dates = all.lines.map((l) => l.publishedAt)
    expect([...dates].sort().reverse()).toEqual(dates)
    const personal = value(await library(kit.db, middle.rights, { class: 'personal' }, new Date()))
    expect(personal.lines.length).toBeGreaterThan(0)
    expect(personal.lines.every((l) => l.class === 'personal')).toBe(true)
    const byRef = value(
      await library(kit.db, middle.rights, { holder: order.reference.toLowerCase() }, new Date()),
    )
    expect(byRef.lines.some((l) => l.fileName === 'avis_SOUS.pdf' && l.publishedByMe)).toBe(true)
    // The seed's documents are nobody's here: only the caller's say « (vous) ».
    expect(all.lines.some((l) => !l.publishedByMe && l.publishedBy === null)).toBe(true)
    expect(byRef.lines.every((l) => l.subscription?.reference === order.reference)).toBe(true)
    const byName = value(
      await library(kit.db, middle.rights, { holder: holderName.slice(0, 6) }, new Date()),
    )
    expect(byName.lines.every((l) => l.holder?.id === CLIENT_HOLDER)).toBe(true)
    const byFund = value(await library(kit.db, middle.rights, { fundId: fund.fundId }, new Date()))
    expect(byFund.lines.some((l) => l.category === 'periodic_report')).toBe(true)
    // A holder's document is found under its order's fund.
    const [ofOrder] = await kit.db
      .select({ fundId: t.subscription.fundId })
      .from(t.subscription)
      .where(eq(t.subscription.id, order.id))
    const byOrderFund = value(
      await library(kit.db, middle.rights, { fundId: ofOrder?.fundId as string }, new Date()),
    )
    expect(byOrderFund.lines.some((l) => l.fileName === 'avis_SOUS.pdf')).toBe(true)
    // Another flow's codes: a redemption's notice is an « Avis d'opéré »; a code the library
    // has no word for is not listed.
    for (const [category, title] of [
      ['contract_note', 'Avis d’opéré de rachat'],
      ['meeting_pack', 'Dossier de rendez-vous'],
    ]) {
      await kit.db.execute(sql`INSERT INTO app.document
        SELECT (jsonb_populate_record(NULL::app.document, to_jsonb(d) || jsonb_build_object(
          'id', gen_random_uuid(), 'category', ${category}::text, 'title', ${title}::text,
          'storage_key', 'other/' || gen_random_uuid()))).*
        FROM app.document d WHERE d.file_name = 'avis_SOUS.pdf' LIMIT 1`)
    }
    const notes = value(
      await library(kit.db, middle.rights, { category: 'transaction_confirmation' }, new Date()),
    )
    expect(
      notes.lines.some(
        (l) => l.title === 'Avis d’opéré de rachat' && l.category === 'transaction_confirmation',
      ),
    ).toBe(true)
    const everything = value(await library(kit.db, middle.rights, {}, new Date()))
    expect(everything.lines.some((l) => l.title === 'Dossier de rendez-vous')).toBe(false)
    const kind = value(await library(kit.db, middle.rights, { category: 'regulation' }, new Date()))
    expect(kind.lines.every((l) => l.category === 'regulation')).toBe(true)
    // Thirty days: what was published today, and nothing older.
    const recent = value(await library(kit.db, middle.rights, { published: '30d' }, new Date()))
    const cut = Date.now() - 30 * 86_400_000
    expect(recent.lines.every((l) => Date.parse(l.publishedAt) >= cut)).toBe(true)
    expect(recent.lines.some((l) => l.fileName === 'avis_SOUS.pdf')).toBe(true)
    // Withdrawn: gone from the library.
    const [last] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(eq(t.document.fileName, 'avis_SOUS.pdf'))
      .orderBy(desc(t.document.createdAt))
    await kit.db
      .update(t.document)
      .set({ deletedAt: new Date() })
      .where(eq(t.document.id, last?.id as string))
    const after = value(await library(kit.db, middle.rights, {}, new Date()))
    expect(after.lines.some((l) => l.id === last?.id)).toBe(false)
  })

  it('is the back office’s, and finds holders by a name or a reference', async () => {
    for (const w of [
      await kit.client(),
      await kit.adviser(),
      await kit.as(PEOPLE.sales, 'backoffice'),
    ]) {
      expect(refusal(await library(kit.db, w.rights, {}, new Date()))).toMatchObject({
        status: 404,
      })
    }
    const middle = await kit.middle()
    expect(value(await libraryHolders(kit.db, middle.rights, 'x'))).toEqual([])
    // No text: every holder, for the field's whole list.
    const every = value(await libraryHolders(kit.db, middle.rights, ''))
    expect(every.some((h) => h.id === CLIENT_HOLDER)).toBe(true)
    expect(every.length).toBeGreaterThan(8)
    const found = value(await libraryHolders(kit.db, middle.rights, order.reference))
    expect(found.map((h) => h.id)).toEqual([CLIENT_HOLDER])
    expect(found[0]?.subscriptions.some((s) => s.id === order.id)).toBe(true)
  })

  it('attaches only what the staff may read, and names a firm only where it reads', async () => {
    const middle = await kit.middle()
    const adviser = await kit.adviser()
    const audienceOf = async (input: Record<string, unknown>) =>
      libraryAudience(kit.db, middle.rights, input)
    // Another holder's order, another fund's class.
    const [other] = await kit.db
      .select({ id: t.subscription.id })
      .from(t.subscription)
      .where(
        and(
          isNotNull(t.subscription.holderId),
          sql`${t.subscription.holderId} <> ${CLIENT_HOLDER}`,
        ),
      )
      .limit(1)
    expect(
      refusal(
        await audienceOf({ category: 'tax', holderId: CLIENT_HOLDER, subscriptionId: other?.id }),
      ),
    ).toMatchObject({ status: 400, fields: { subscriptionId: 'not_the_holders' } })
    const [elsewhere] = await kit.db
      .select({ id: t.shareClass.id })
      .from(t.shareClass)
      .where(sql`${t.shareClass.fundId} <> ${fund.fundId}`)
      .limit(1)
    expect(
      refusal(
        await audienceOf({ category: 'kid', fundId: fund.fundId, shareClassId: elsewhere?.id }),
      ),
    ).toMatchObject({ status: 400, fields: { shareClassId: 'not_the_funds' } })
    const [was] = await kit.db
      .select({
        status: t.subscription.status,
        initiator: t.subscription.initiatorUserId,
        channel: t.subscription.channel,
      })
      .from(t.subscription)
      .where(eq(t.subscription.id, order.id))
    try {
      // A draft an adviser started is the adviser's alone (foundations 7.1).
      await kit.db
        .update(t.subscription)
        .set({ status: 'draft', initiatorUserId: adviser.rights.userId })
        .where(eq(t.subscription.id, order.id))
      const listed = value(await libraryHolders(kit.db, middle.rights, ''))
      const client = listed.find((h) => h.id === CLIENT_HOLDER)
      expect(client?.subscriptions.some((x) => x.id === order.id)).toBe(false)
      expect(
        refusal(
          await audienceOf({ category: 'tax', holderId: CLIENT_HOLDER, subscriptionId: order.id }),
        ),
      ).toMatchObject({ status: 400, fields: { subscriptionId: 'not_the_holders' } })
      // A direct order she does not show her firm: its document is not the firm's (#253).
      await kit.db
        .update(t.subscription)
        .set({ status: was?.status, initiatorUserId: was?.initiator, channel: 'direct' })
        .where(eq(t.subscription.id, order.id))
      await kit.db
        .update(t.holder)
        .set({ directOrdersShown: false })
        .where(eq(t.holder.id, CLIENT_HOLDER))
      const direct = value(
        await audienceOf({
          category: 'statement',
          holderId: CLIENT_HOLDER,
          subscriptionId: order.id,
        }),
      )
      expect(direct).toMatchObject({ kind: 'personal', firm: null, advisers: 0 })
      const filed = value(
        await publishLibraryDocument(kit.db, middle, kit.storage, {
          key: await dropped(middle),
          category: 'statement',
          title: 'Relevé',
          holderId: CLIENT_HOLDER,
          subscriptionId: order.id,
        }),
      )
      expect(filed.notified).toBe(direct.kind === 'personal' ? direct.notified : -1)
      const lines = value(
        await library(kit.db, middle.rights, { holder: order.reference }, new Date()),
      )
      expect(lines.lines.length).toBeGreaterThan(0)
      expect(lines.lines.every((l) => l.firm === null)).toBe(true)
      // Without the order, the holder's document stays her firm's.
      const whole = value(await audienceOf({ category: 'statement', holderId: CLIENT_HOLDER }))
      expect(whole).toMatchObject({ kind: 'personal', firm: expect.any(String) })
    } finally {
      await kit.db
        .update(t.subscription)
        .set({ status: was?.status, initiatorUserId: was?.initiator, channel: was?.channel })
        .where(eq(t.subscription.id, order.id))
    }
  })
})

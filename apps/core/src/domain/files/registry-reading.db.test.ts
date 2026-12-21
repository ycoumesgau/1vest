import { randomUUID } from 'node:crypto'
import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { registerUpload } from '../documents/service'
import { listDocuments } from '../reads'
import { seedId } from '../seed/ids'
import { type Kit, openKit, refusal, TEST_SECRET, user, value } from '../test-kit'
import { saveAidDraft, spendAidDrafts } from './aid-draft'
import { saveBlock } from './blocks'
import { REGISTRY_CATEGORY, type RegistryRead, readRegistry } from './registry-reading'
import { sendToHolder } from './sending'

/**
 * « Aider le client » on a company's update (D2 v184 `PAR-26-aide` 20 a, 20 b): the Kbis the
 * adviser drops stays out of the company's file until the drawer sends; it is read, compared with
 * the register and the file, then saved on the identity block with its sending, which keeps the
 * extract it replaces (« Avant »).
 */
let kit: Kit
let fileId: string
const SANTERRE = seedId('holder', 'company-santerre-participations')
const at = new Date('2026-12-02T13:05:00Z')
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const CONFIG = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}
const READ: RegistryRead = {
  date: '2026-12-01',
  legalName: 'SANTERRE PARTICIPATIONS',
  registrationNumber: '000000081',
  president: 'Olivier SANTERRE',
}
let read: RegistryRead = { ...READ }
const engine = { registry: async () => read }

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, SANTERRE), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
}, 180_000)
afterAll(async () => kit?.close())

// Nadia Ferrand, Santerre Participations' referent; Julien Abadie, of the same firm.
const adviser = (now = at) => kit.as(user('adviser-admin'), 'partner', now)
const colleague = (now = at) => kit.as(user('adviser'), 'partner', now)
const drop = async (by = adviser) => {
  const key = `holders/${SANTERRE}/${randomUUID()}`
  await kit.storage.write?.(key, PDF)
  return value(
    await registerUpload(kit.db, await by(), kit.storage, {
      holderId: SANTERRE,
      investorFileId: fileId,
      key,
      category: REGISTRY_CATEGORY,
      title: 'kbis-santerre-participations.pdf',
      mimeType: 'application/pdf',
      unsent: true,
    }),
  ).id
}
const doc = async (id: string) =>
  (await kit.db.select().from(t.document).where(eq(t.document.id, id)))[0]
const identity = async () =>
  (
    await kit.db
      .select({ data: t.fileBlock.data, source: t.fileBlock.source })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
  )[0]
const extract = (documentId: string, over: Record<string, unknown> = {}) => ({
  documentId,
  on: '2026-12-01',
  legalName: 'Santerre Participations',
  registrationNumber: '000 000 081',
  president: 'Olivier Santerre',
  readFields: ['date', 'legalName', 'registrationNumber', 'president'],
  source: 'email',
  receivedOn: '2026-12-02',
  ...over,
})

describe('the Kbis read (20 a)', () => {
  it('reads it, proposes its fields and finds the register and the file in agreement', async () => {
    const id = await drop()
    read = { ...READ }
    const r = value(
      await readRegistry(kit.db, await adviser(), kit.storage, engine, fileId, { documentId: id }),
    )
    expect(r).toMatchObject({
      documentId: id,
      date: '2026-12-01',
      legalName: 'SANTERRE PARTICIPATIONS',
      registrationNumber: '000 000 081',
      president: 'Olivier SANTERRE',
      read: 4,
      note: { state: 'match', lines: [], presidency: { name: 'Olivier SANTERRE', pending: false } },
    })
    // Read, it is still the adviser's alone.
    expect((await doc(id))?.visibility).toBe('staff_only')
  })

  it('names what differs: another president, another number', async () => {
    const id = await drop()
    read = { ...READ, president: 'Anne Santerre', registrationNumber: '000000099' }
    const r = value(
      await readRegistry(kit.db, await adviser(), kit.storage, engine, fileId, { documentId: id }),
    )
    // The number first, then the file (D2 v216 `PAR-26-kbis` 5): a fictitious number the
    // register does not hold is unknown, with the file's beside it; the new president is a change.
    expect(r.note).toMatchObject({
      state: 'differs',
      lines: [
        { kind: 'register_unknown', read: '000 000 099', file: '000 000 081' },
        {
          kind: 'file_differs',
          field: 'president',
          read: 'Anne Santerre',
          file: 'Olivier Santerre',
        },
      ],
      presidency: { name: 'Anne Santerre', pending: true },
    })
  })

  it('proposes nothing it cannot hold: a day that does not exist, a number of eight digits', async () => {
    const id = await drop()
    read = { ...READ, date: '2026-02-30', registrationNumber: '12345678' }
    const r = value(
      await readRegistry(kit.db, await adviser(), kit.storage, engine, fileId, { documentId: id }),
    )
    expect(r).toMatchObject({ date: null, registrationNumber: null, read: 2 })
  })

  it("asks only the register of the firm's reach: another firm's company stays unknown", async () => {
    const [theirs] = await kit.db
      .select({ id: t.organisation.id })
      .from(t.organisation)
      .where(
        and(
          eq(t.organisation.kind, 'legal_entity'),
          ne(t.organisation.legalName, 'Santerre Participations'),
        ),
      )
      .limit(1)
    await kit.db
      .update(t.organisation)
      .set({ registrationNumber: '000000099', legalName: 'Santerre Participations' })
      .where(eq(t.organisation.id, theirs?.id as string))
    const id = await drop()
    read = { ...READ, registrationNumber: '000000099' }
    const r = value(
      await readRegistry(kit.db, await adviser(), kit.storage, engine, fileId, { documentId: id }),
    )
    // Not named: another tenant's company is never « another company » of the register.
    expect(r.note.lines).toEqual([
      { kind: 'register_unknown', read: '000 000 099', file: '000 000 081' },
    ])
  })

  it("is not a person's reading: 404 on a person's file", async () => {
    const [person] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(
        and(
          eq(t.investorFile.holderId, seedId('holder', 'client-olivier-santerre')),
          eq(t.investorFile.isCurrent, 'yes'),
        ),
      )
    expect(
      refusal(
        await readRegistry(kit.db, await adviser(), kit.storage, engine, person?.id as string, {
          documentId: randomUUID(),
        }),
      ),
    ).toMatchObject({ status: 404 })
  })

  it("is refused a piece of another category, or a colleague's unsent one", async () => {
    const mine = await drop(colleague)
    expect(
      refusal(
        await readRegistry(kit.db, await adviser(), kit.storage, engine, fileId, {
          documentId: mine,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { documentId: 'unknown_document' } })
  })
})

describe('the extract saved with the sending (20 b)', () => {
  it('stays out of the holder until « Envoyer à … », then joins with the block, « Avant » kept', async () => {
    const id = await drop()
    const client = seedId('holder', 'company-santerre-participations')
    // Kept from the firm's lists too: the colleague does not see it before it joins.
    const listed = async () =>
      value(await listDocuments(kit.db, (await colleague()).rights, client)).some(
        (d) => d.id === id,
      )
    expect(await doc(id)).toMatchObject({ visibility: 'staff_only', publishedAt: null })
    expect(await listed()).toBe(false)
    read = { ...READ }
    value(
      await readRegistry(kit.db, await adviser(), kit.storage, engine, fileId, { documentId: id }),
    )
    value(
      await sendToHolder(
        kit.db,
        await adviser(),
        fileId,
        {
          block: {
            kind: 'identity',
            data: { registryExtract: extract(id) },
            readingOf: id,
          },
        },
        CONFIG,
      ),
    )
    expect(await doc(id)).toMatchObject({ visibility: 'holder' })
    expect(await listed()).toBe(true)
    const block = await identity()
    expect(block?.data).toMatchObject({
      legalName: 'Santerre Participations',
      registryExtract: {
        documentId: id,
        on: '2026-12-01',
        registrationNumber: '000 000 081',
        source: 'email',
        replaces: { documentId: null, on: '2023-09-12' },
      },
    })
    // The reading accepted as read: its line says so (foundations 11.1, rule 3).
    const [saved] = await kit.db
      .select({ source: t.timelineEvent.source, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, fileId), eq(t.timelineEvent.action, 'file.block_saved')),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect(saved?.source).toBe('ai_proposal_accepted')
    // « Extrait du registre déposé » in the firm's history (D2 v219 4): the line says it.
    expect((saved?.after as { extract?: unknown } | null)?.extract).toBe(true)
    const [sent] = await kit.db
      .select({ action: t.timelineEvent.action })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.subjectId, fileId))
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect(sent?.action).toBe('file.sent_to_holder')
  })

  it('refuses a piece that is not the holder’s extract, and sends nothing', async () => {
    const before = await identity()
    expect(
      refusal(
        await sendToHolder(
          kit.db,
          await adviser(),
          fileId,
          { block: { kind: 'identity', data: { registryExtract: extract(randomUUID()) } } },
          CONFIG,
        ),
      ),
    ).toMatchObject({
      status: 400,
      fields: { 'registryExtract.documentId': 'unknown_document' },
    })
    expect(await identity()).toEqual(before)
  })

  it('refuses a piece of another category, or an unsent extract of another file', async () => {
    const key = `holders/${SANTERRE}/${randomUUID()}`
    await kit.storage.write?.(key, PDF)
    const other = value(
      await registerUpload(kit.db, await adviser(), kit.storage, {
        holderId: SANTERRE,
        investorFileId: fileId,
        key,
        category: 'identity_document',
        title: 'cni.pdf',
        mimeType: 'application/pdf',
        unsent: true,
      }),
    ).id
    const elsewhere = await drop()
    const [another] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(ne(t.investorFile.id, fileId))
      .limit(1)
    await kit.db
      .update(t.document)
      .set({ investorFileId: another?.id })
      .where(eq(t.document.id, elsewhere))
    for (const id of [other, elsewhere]) {
      expect(
        refusal(
          await saveBlock(kit.db, await adviser(), fileId, {
            kind: 'identity',
            data: { registryExtract: extract(id) },
          }),
        ),
      ).toMatchObject({ fields: { 'registryExtract.documentId': 'unknown_document' } })
      expect((await doc(id))?.visibility).toBe('staff_only')
    }
  })

  it("refuses a colleague's unsent extract and a day to come", async () => {
    const theirs = await drop(colleague)
    expect(
      refusal(
        await saveBlock(kit.db, await adviser(), fileId, {
          kind: 'identity',
          data: { registryExtract: extract(theirs) },
        }),
      ),
    ).toMatchObject({ fields: { 'registryExtract.documentId': 'unknown_document' } })
    expect((await doc(theirs))?.visibility).toBe('staff_only')
    const mine = await drop()
    expect(
      refusal(
        await saveBlock(kit.db, await adviser(), fileId, {
          kind: 'identity',
          data: { registryExtract: extract(mine, { on: '2026-12-03' }) },
        }),
      ),
    ).toMatchObject({ fields: { 'registryExtract.on': 'future' } })
  })

  it("refuses another holder's published extract", async () => {
    const id = await drop()
    const [theirs] = await kit.db
      .select({ id: t.investorFile.id, holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(ne(t.investorFile.holderId, SANTERRE))
      .limit(1)
    await kit.db
      .update(t.document)
      .set({
        holderId: theirs?.holderId,
        investorFileId: theirs?.id,
        visibility: 'holder',
        publishedAt: at,
      })
      .where(eq(t.document.id, id))
    expect(
      refusal(
        await saveBlock(kit.db, await adviser(), fileId, {
          kind: 'identity',
          data: { registryExtract: extract(id) },
        }),
      ),
    ).toMatchObject({ fields: { 'registryExtract.documentId': 'unknown_document' } })
  })

  it("withdraws a colleague's drafted extract when the file is sent", async () => {
    const id = await drop(colleague)
    value(
      await saveAidDraft(kit.db, await colleague(), fileId, 'identity', {
        company: { extract: { documentId: id, on: '2026-12-01' } },
      }),
    )
    const w = await adviser()
    await kit.db.transaction((tx) => spendAidDrafts(tx, w, fileId))
    expect((await doc(id))?.deletedAt).not.toBeNull()
  })

  it('is the adviser’s only: the company’s own team writes its answers, never an extract', async () => {
    // The back office enters by its own route; here, its answer to the generic save.
    const staff = {
      ...(await kit.as(user('staff-middle-office'), 'backoffice', at)),
      source: 'email' as const,
    }
    const out = await saveBlock(kit.db, staff, fileId, {
      kind: 'identity',
      data: { registryExtract: extract(randomUUID()) },
      receivedAt: '2026-12-02',
      reason: 'Kbis reçu',
    })
    expect(refusal(out)).toMatchObject({ fields: { registryExtract: 'read_only' } })
  })
})

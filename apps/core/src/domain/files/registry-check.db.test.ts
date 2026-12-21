import { randomUUID } from 'node:crypto'
import { and, desc, eq, isNull } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { registerUpload } from '../documents/service'
import type { lookupCompany } from '../registry/companies'
import { seedId } from '../seed/ids'
import { type Kit, openKit, refusal, TEST_SECRET, user, value } from '../test-kit'
import { saveAidDraft } from './aid-draft'
import { saveBlock } from './blocks'
import { checkExtract, checkRegistry, fileFacts } from './registry-check'
import { REGISTRY_CATEGORY } from './registry-reading'
import { recheckRegistry } from './registry-recheck'
import { sendToHolder } from './sending'

/**
 * D2 v216 `PAR-26-kbis` (#1312): the extract compared with the register and the file, as one
 * note the core orders (SIREN, register, file); another company's number refused on the server
 * (422); a new president named in « Personnes » before the file is sent (409); a register that did
 * not answer asked again at night, a gap told to the adviser.
 */
let kit: Kit
let fileId: string
const SANTERRE = seedId('holder', 'company-santerre-participations')
let ORG: string
let ANNE: string
const at = new Date('2026-12-02T13:05:00Z')
const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')
const CONFIG = {
  secret: TEST_SECRET,
  investorUrl: 'https://investor.example.test',
  mailbox: 'demo.mailbox@example.test',
}

beforeAll(async () => {
  kit = await openKit()
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, SANTERRE), eq(t.investorFile.isCurrent, 'yes')))
  fileId = file?.id as string
  const [h] = await kit.db
    .select({ org: t.holder.organisationId })
    .from(t.holder)
    .where(eq(t.holder.id, SANTERRE))
  ORG = h?.org as string
  const [anne] = await kit.db
    .select({ id: t.person.id })
    .from(t.person)
    .where(and(eq(t.person.firstNames, 'Anne'), eq(t.person.lastName, 'Santerre')))
  ANNE = anne?.id as string
}, 180_000)
afterAll(async () => kit?.close())

const adviser = (now = at) => kit.as(user('adviser-admin'), 'partner', now)
const facts = async () => {
  const f = await fileFacts(kit.db, fileId, at)
  if (!f) throw new Error('no file')
  return f
}
/** A register that answers for the file's number with these facts. */
const register =
  (legalName: string, president: string | null): typeof lookupCompany =>
  async () => ({
    found: {
      origin: 'demo',
      organisationId: ORG,
      holderId: SANTERRE,
      company: {
        registrationNumber: '000000081',
        legalName,
        legalForm: 'SAS',
        legalFormCode: null,
        registeredOn: null,
        activityCode: null,
        address: null,
        officers: president
          ? [
              {
                name: president,
                role: 'president' as const,
                title: 'president',
                kind: 'person' as const,
                personId: null,
                civility: null,
              },
            ]
          : [],
        shareCapital: null,
        active: true,
      },
    },
  })
const silent: typeof lookupCompany = async () => ({
  found: null,
  reason: 'register_unavailable',
})
const drop = async () => {
  const key = `holders/${SANTERRE}/${randomUUID()}`
  await kit.storage.write?.(key, PDF)
  return value(
    await registerUpload(kit.db, await adviser(), kit.storage, {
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
const extract = (documentId: string, over: Record<string, unknown> = {}) => ({
  documentId,
  on: '2026-12-01',
  legalName: 'Santerre Participations',
  registrationNumber: '000 000 081',
  president: 'Olivier Santerre',
  readFields: [],
  source: 'email',
  receivedOn: '2026-12-02',
  ...over,
})
const identity = async () =>
  (
    await kit.db
      .select({ data: t.fileBlock.data, version: t.fileBlock.version })
      .from(t.fileBlock)
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
  )[0]

describe('the note (D2 v216 `PAR-26-kbis` 5)', () => {
  it('names the register’s value when the extract’s name differs, and says it once', async () => {
    const note = await checkRegistry(
      kit.db,
      await facts(),
      {
        legalName: 'Santerre Participation SAS',
        registrationNumber: '000000081',
        president: 'Olivier Santerre',
      },
      at,
      register('Santerre Participations SAS', 'Olivier Santerre'),
    )
    expect(note).toMatchObject({
      state: 'differs',
      lines: [
        {
          kind: 'register_differs',
          field: 'legalName',
          read: 'Santerre Participation SAS',
          register: 'Santerre Participations SAS',
        },
      ],
      register: { legalName: 'Santerre Participations SAS', president: 'Olivier Santerre' },
      presidency: { name: 'Olivier Santerre', pending: false },
      compared: ['legalName', 'president'],
    })
    // A register with no person presiding compares the name alone (v70 4 a: « … concorde »).
    const alone = await checkRegistry(
      kit.db,
      await facts(),
      { legalName: 'Santerre Participations SAS', registrationNumber: '000000081', president: 'X' },
      at,
      register('Santerre Participations SAS', null),
    )
    expect(alone.compared).toEqual(['legalName'])
  })

  it('shows a change, not an error, when the extract and the register agree against the file', async () => {
    const note = await checkRegistry(
      kit.db,
      await facts(),
      {
        legalName: 'Santerre Participations SAS',
        registrationNumber: '000 000 081',
        president: 'Anne Santerre',
      },
      at,
      register('Santerre Participations SAS', 'Anne Santerre'),
    )
    expect(note.lines).toEqual([
      expect.objectContaining({
        kind: 'file_differs',
        field: 'president',
        read: 'Anne Santerre',
        file: 'Olivier Santerre',
      }),
    ])
    // « Au dossier, depuis le … »: the day Olivier's link to the company starts, not the block's.
    const [link] = await kit.db
      .select({ on: t.relationship.startsOn })
      .from(t.relationship)
      .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
      .where(
        and(
          eq(t.relationship.toOrganisationId, ORG),
          eq(t.relationship.type, 'legal_representative'),
          eq(t.person.firstNames, 'Olivier'),
        ),
      )
    expect(link?.on).toBeTruthy()
    expect(note.lines[0]).toMatchObject({ since: link?.on })
    expect(note.presidency).toEqual({ name: 'Anne Santerre', pending: true })
  })

  it('blocks another company’s number alone: the register names it, the file is not compared', async () => {
    const note = await checkRegistry(
      kit.db,
      await facts(),
      { legalName: 'Morvelane SCI', registrationNumber: '000000092', president: 'Anne Santerre' },
      at,
    )
    expect(note).toMatchObject({
      state: 'blocked',
      lines: [
        {
          kind: 'other_company',
          read: '000 000 092',
          company: 'Morvelane SCI',
          file: '000 000 081',
        },
      ],
      presidency: null,
    })
  })

  it('says the register does not answer, never as a block', async () => {
    const note = await checkRegistry(
      kit.db,
      await facts(),
      { legalName: 'Santerre Participations', registrationNumber: '000000081', president: null },
      at,
      silent,
    )
    expect(note).toMatchObject({ state: 'differs', lines: [{ kind: 'register_unavailable' }] })
  })
})

describe('the comparison asked again (`registry-check`)', () => {
  it('lifts the block once a misread SIREN is typed again', async () => {
    const w = await adviser()
    const blocked = value(
      await checkExtract(kit.db, w, fileId, { registrationNumber: '000 000 092' }),
    )
    expect(blocked.state).toBe('blocked')
    const typed = value(
      await checkExtract(kit.db, w, fileId, { registrationNumber: '000 000 081' }),
    )
    expect(typed.state).not.toBe('blocked')
  })

  it('refuses a number that is not nine digits, and a person’s file', async () => {
    const w = await adviser()
    expect(
      refusal(await checkExtract(kit.db, w, fileId, { registrationNumber: '1234' })),
    ).toMatchObject({ status: 400, fields: { registrationNumber: 'invalid' } })
    const [person] = await kit.db
      .select({ id: t.investorFile.id })
      .from(t.investorFile)
      .where(
        and(
          eq(t.investorFile.holderId, seedId('holder', 'client-olivier-santerre')),
          eq(t.investorFile.isCurrent, 'yes'),
        ),
      )
    expect(refusal(await checkExtract(kit.db, w, person?.id as string, {}))).toMatchObject({
      status: 404,
    })
  })

  it('is refused to an adviser of another firm', async () => {
    // Lormel's adviser (the seed's second firm) does not reach Hélianthe's client's company.
    const other = await kit.as(user('other-adviser'), 'partner', at)
    expect(
      refusal(await checkExtract(kit.db, other, fileId, { registrationNumber: '000000081' })),
    ).toMatchObject({ status: 404 })
  })

  it('spends a register search on a real number not the file’s, at each door, never past the cap', async () => {
    const asked: string[] = []
    const spy: typeof lookupCompany = async (_db, siren) => {
      asked.push(siren)
      return { found: null, reason: 'not_found' }
    }
    const REAL = '552100554'
    await setLimit(kit.db, CAPS.company_searches.parameter, 0)
    try {
      const capped = { status: 429, error: 'daily_cap', feature: 'company_searches' }
      expect(
        refusal(
          await checkExtract(kit.db, await adviser(), fileId, { registrationNumber: REAL }, spy),
        ),
      ).toMatchObject(capped)
      expect(asked).toEqual([])
      const id = await drop()
      expect(
        refusal(
          await saveAidDraft(kit.db, await adviser(), fileId, 'identity', {
            company: { extract: { documentId: id, on: '2026-12-01', registrationNumber: REAL } },
          }),
        ),
      ).toMatchObject(capped)
      expect(
        refusal(
          await saveBlock(kit.db, await adviser(), fileId, {
            kind: 'identity',
            data: { registryExtract: extract(id, { registrationNumber: REAL }) },
          }),
        ),
      ).toMatchObject(capped)
      // The file's own number and a fictitious one cost nothing.
      value(
        await checkExtract(
          kit.db,
          await adviser(),
          fileId,
          { registrationNumber: '000000081' },
          spy,
        ),
      )
      value(
        await checkExtract(
          kit.db,
          await adviser(),
          fileId,
          { registrationNumber: '000000099' },
          spy,
        ),
      )
    } finally {
      await setLimit(kit.db, CAPS.company_searches.parameter, null)
    }
  })
})

describe('another company’s extract, refused on the server (422)', () => {
  it('is never kept as a draft nor saved on the file', async () => {
    const id = await drop()
    const before = await identity()
    expect(
      refusal(
        await saveAidDraft(kit.db, await adviser(), fileId, 'identity', {
          company: {
            extract: { documentId: id, on: '2026-12-01', registrationNumber: '000000092' },
          },
        }),
      ),
    ).toMatchObject({ status: 422, error: 'other_company', company: 'Morvelane SCI' })
    expect(
      refusal(
        await sendToHolder(
          kit.db,
          await adviser(),
          fileId,
          {
            block: {
              kind: 'identity',
              data: { registryExtract: extract(id, { registrationNumber: '000000092' }) },
            },
          },
          CONFIG,
        ),
      ),
    ).toMatchObject({ status: 422, registrationNumber: '000 000 092' })
    expect(await identity()).toEqual(before)
  })
})

describe('a new president (D2 v216 2 b)', () => {
  it('holds the sending until « Personnes » names them, then lets it go', async () => {
    const id = await drop()
    const send = async () =>
      sendToHolder(
        kit.db,
        await adviser(),
        fileId,
        {
          block: {
            kind: 'identity',
            data: { registryExtract: extract(id, { president: 'Anne Santerre' }) },
          },
        },
        CONFIG,
      )
    const before = await identity()
    expect(refusal(await send())).toMatchObject({ status: 409, gate: 'presidency' })
    // Refused, the block is not kept either: the drawer sends it again.
    expect(await identity()).toEqual(before)
    // A link of another kind, or refused, names no presidency.
    const [owner] = await kit.db
      .insert(t.relationship)
      .values({
        fromPersonId: ANNE,
        toOrganisationId: ORG,
        type: 'beneficial_owner',
        status: 'proposed',
        startsOn: '2026-12-01',
      })
      .returning({ id: t.relationship.id })
    await kit.db.insert(t.relationship).values({
      fromPersonId: ANNE,
      toOrganisationId: ORG,
      type: 'authorised_signatory',
      status: 'rejected',
      startsOn: '2026-12-01',
    })
    expect(refusal(await send())).toMatchObject({ status: 409, gate: 'presidency' })
    await kit.db.delete(t.relationship).where(eq(t.relationship.id, owner?.id ?? ''))
    // « Personnes » in update mode names her with signing powers (D2 v215, as #1290 writes it).
    await kit.db.insert(t.relationship).values({
      fromPersonId: ANNE,
      toOrganisationId: ORG,
      type: 'authorised_signatory',
      status: 'proposed',
      startsOn: '2026-12-01',
    })
    value(await send())
    expect((await identity())?.data).toMatchObject({
      registryExtract: { documentId: id, president: 'Anne Santerre' },
    })
  })

  it('journals a gap with the register for compliance, out of the client’s timeline', async () => {
    const id = await drop()
    value(
      await saveBlock(kit.db, await adviser(), fileId, {
        kind: 'identity',
        data: { registryExtract: extract(id, { registrationNumber: '000 000 099' }) },
      }),
    )
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, 'file.registry_compared'),
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    expect(line?.visible).toBe('no')
    expect(line?.after).toMatchObject({
      documentId: id,
      lines: [{ kind: 'register_unknown', read: '000 000 099' }],
    })
  })

  it('journals a comparison that found no gap too, so the latest line says the piece’s state', async () => {
    const id = await drop()
    value(
      await saveBlock(kit.db, await adviser(), fileId, {
        kind: 'identity',
        data: { registryExtract: extract(id) },
      }),
    )
    const [line] = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, fileId),
          eq(t.timelineEvent.action, 'file.registry_compared'),
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    const after = (line?.after ?? {}) as { compared?: unknown; lines?: { kind: string }[] }
    expect(after).toMatchObject({ documentId: id })
    expect(after.compared).toEqual(expect.arrayContaining(['legalName']))
    expect((after.lines ?? []).some((l) => l.kind === 'register_differs')).toBe(false)
  })
})

describe('the night asks the register again (3)', () => {
  it('compares an extract saved while the register was silent, once, and tells the adviser of a gap', async () => {
    const block = await identity()
    const data = block?.data as Record<string, unknown>
    const e = data.registryExtract as Record<string, unknown>
    await kit.db
      .update(t.fileBlock)
      .set({
        data: {
          ...data,
          registryExtract: {
            ...e,
            registrationNumber: '000 000 081',
            compared: { on: '2026-12-02', state: 'unavailable', by: user('adviser-admin') },
          },
        },
        // Saved since by someone else (the entity's team keeps the extract): not the one told.
        enteredBy: user('adviser'),
      })
      .where(
        and(
          eq(t.fileBlock.investorFileId, fileId),
          eq(t.fileBlock.kind, 'identity'),
          isNull(t.fileBlock.supersededAt),
        ),
      )
    // As the files' run writes: the administrator's session, the system's source.
    const w = {
      ...(await kit.as(user('staff-admin'), 'backoffice', at)),
      source: 'system' as const,
    }
    expect(await recheckRegistry(kit.db, w, silent)).toBe(0)
    expect(await recheckRegistry(kit.db, w, register('Autre Société SAS', null))).toBe(1)
    const told = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, user('adviser-admin')),
          eq(t.notification.code, 'REGISTRY_GAP'),
        ),
      )
    expect(told.length).toBe(1)
    const others = await kit.db
      .select({ code: t.notification.code })
      .from(t.notification)
      .where(
        and(
          eq(t.notification.recipientUserId, user('adviser')),
          eq(t.notification.code, 'REGISTRY_GAP'),
        ),
      )
    expect(others).toEqual([])
    // Once: the next night finds it compared.
    expect(await recheckRegistry(kit.db, w, register('Autre Société SAS', null))).toBe(0)
  })
})

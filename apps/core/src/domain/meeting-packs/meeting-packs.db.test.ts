import { randomUUID } from 'node:crypto'
import { MockLanguageModelV4 } from 'ai/test'
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { PDFDocument } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ToolContext } from '../assistant/tools'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import type { Storage } from '../documents/storage'
import { attachToHousehold, leaveHousehold } from '../households/members'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import { readFacts } from './facts'
import {
  createPack,
  editPack,
  exportPack,
  getPack,
  listPacks,
  requestAssembly,
  runAssembly,
  sharePack,
  validatePack,
} from './service'

/**
 * PAR-71 « Dossier de rendez-vous » (#437 step 3, contract #558, « Régénérer » D2 v163): read
 * and written by an adviser of the client's firm only; assembled from the tools' figures and the
 * model's texts; the adviser's texts kept by a regeneration; the PDF and the sharing once read.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const LORMEL = seedId('user', 'other-adviser')
const SANTERRE = seedId('household', `${FIRM}:santerre`)
const OLIVIER = seedId('holder', 'client-olivier-santerre')
const NOW = new Date('2026-12-02T09:00:00.000Z')

const julien = () => kit.as(PEOPLE.adviser, 'partner', NOW)
const tools = (w: Writer): ToolContext => ({
  db: kit.db,
  rights: w.rights,
  locale: 'fr',
  lexicon: async () => [],
})

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}
/** A model that writes « {tag} {key} » for every section the prompt asks, and the note. */
const writing = (tag: string, asked: string[][] = []) =>
  new MockLanguageModelV4({
    doGenerate: async (options) => {
      const prompt = JSON.stringify(options.prompt)
      const keys = [...prompt.matchAll(/- key ([a-z_]+(?::[0-9a-f-]+)?),/g)].map((m) => m[1] ?? '')
      asked.push(keys)
      const note = prompt.includes('Set « note » to null') ? null : `${tag} note`
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              sections: keys.map((key) => ({ key, text: `${tag} ${key}` })),
              note,
            }),
          },
        ],
        finishReason: { unified: 'stop', raw: undefined },
        usage,
        warnings: [],
      }
    },
  })
const failing = () =>
  new MockLanguageModelV4({
    doGenerate: async () => {
      throw new Error('provider down')
    },
  })

async function classOf(shortName: string, code: string) {
  const [c] = await kit.db
    .select({ id: t.shareClass.id })
    .from(t.shareClass)
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(and(eq(t.fund.shortName, shortName), eq(t.shareClass.code, code)))
  if (!c) throw new Error(`no class ${shortName} ${code}`)
  return c.id
}

/** A one-page stand-in for each presented class's key information document, in the store. */
async function storeKids(id: string) {
  const p = value(await getPack(kit.db, (await julien()).rights, id, NOW))
  for (const s of p.sections) {
    const kid = (s.facts as { kid?: { id: string } | null }).kid
    if (!kid) continue
    const [doc] = await kit.db
      .select({ key: t.document.storageKey })
      .from(t.document)
      .where(eq(t.document.id, kid.id))
    const pdf = await PDFDocument.create()
    pdf.addPage()
    kit.storage.objects.set(doc?.key as string, Buffer.from(await pdf.save()))
  }
}

async function lines(id: string) {
  return kit.db
    .select({
      action: t.timelineEvent.action,
      visible: t.timelineEvent.visibleToClient,
      holderId: t.timelineEvent.holderId,
      after: t.timelineEvent.after,
      actorId: t.timelineEvent.actorUserId,
    })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectType, 'meeting_pack'), eq(t.timelineEvent.subjectId, id)))
    .orderBy(asc(t.timelineEvent.seq))
}

/** A pack for Camille Vasseur, assembled once by `model`. */
async function assembled(model = writing('IA'), input: Record<string, unknown> = {}) {
  const w = await julien()
  const { id } = value(
    await createPack(kit.db, w, {
      holderId: CLIENT_HOLDER,
      purpose: 'annual_review',
      fundIds: [await classOf('VCE 3', 'A')],
      ...input,
    }),
  )
  expect(await runAssembly(kit.db, w, { model, tools: tools(w) }, id)).toBe('done')
  await storeKids(id)
  return id
}

/** « J'ai relu ce document », on the version the adviser reads now. */
async function tick(w: Writer, id: string) {
  const { version } = value(await getPack(kit.db, w.rights, id, w.now))
  return value(await validatePack(kit.db, w, id, { validated: true, version }))
}

/** The assemblies an account made that the day's cap counts. */
async function assembledBy(userId: string) {
  const done = await kit.db
    .select({ id: t.timelineEvent.id })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.action, 'meeting_pack.assembled'),
        eq(t.timelineEvent.actorUserId, userId),
      ),
    )
  return done.length
}

/** The suite asks more assemblies than a day allows; the cap's own tests lower it. */
const SUITE_CAP = 100
const capAt = (n: number) => setLimit(kit.db, 'demo.meeting_packs_per_day', n)

beforeAll(async () => {
  kit = await openKit()
  await capAt(SUITE_CAP)
}, 180_000)
afterAll(async () => kit?.close())

describe('who reads a pack', () => {
  it('is an adviser of the client’s firm: another firm’s adviser and the client find nothing', async () => {
    const id = await assembled()
    const lormel = await kit.as(LORMEL, 'partner', NOW)
    const client = await kit.as(PEOPLE.client, 'investor', NOW)
    const staff = await kit.as(PEOPLE.middle, 'backoffice', NOW)
    for (const w of [lormel, client, staff]) {
      expect(refusal(await getPack(kit.db, w.rights, id, NOW))).toMatchObject({ status: 404 })
      expect(refusal(await editPack(kit.db, w, id, { note: 'x' }))).toMatchObject({ status: 404 })
      expect(
        refusal(await validatePack(kit.db, w, id, { validated: true, version: 'x' })),
      ).toMatchObject({
        status: 404,
      })
      expect(refusal(await requestAssembly(kit.db, w, id))).toMatchObject({ status: 404 })
      expect(refusal(await exportPack(kit.db, w, kit.storage, id))).toMatchObject({ status: 404 })
      expect(refusal(await sharePack(kit.db, w, kit.storage, id))).toMatchObject({ status: 404 })
      expect(
        refusal(await listPacks(kit.db, w.rights, { holderId: CLIENT_HOLDER }, NOW)),
      ).toMatchObject({ status: 404 })
      expect(
        refusal(await createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose: 'other' })),
      ).toMatchObject({ status: 404 })
      expect(
        refusal(await createPack(kit.db, w, { householdId: SANTERRE, purpose: 'annual_review' })),
      ).toMatchObject({ status: 404 })
    }
    // A pack prepared by another firm (its client since gone to Hélianthe) stays that firm's.
    const other = seedId('organisation', 'firm-lormel')
    await kit.db.update(t.meetingPack).set({ adviserFirmId: other }).where(eq(t.meetingPack.id, id))
    expect(refusal(await getPack(kit.db, (await julien()).rights, id, NOW))).toMatchObject({
      status: 404,
    })
    expect(
      value(
        await listPacks(kit.db, (await julien()).rights, { holderId: CLIENT_HOLDER }, NOW),
      ).some((l) => l.id === id),
    ).toBe(false)
    await kit.db.update(t.meetingPack).set({ adviserFirmId: FIRM }).where(eq(t.meetingPack.id, id))
    // A household's pack, by its id, to another firm's adviser.
    const julienW = await julien()
    const { id: home } = value(
      await createPack(kit.db, julienW, {
        householdId: SANTERRE,
        purpose: 'other',
        purposeText: 'Bilan',
      }),
    )
    expect(refusal(await getPack(kit.db, lormel.rights, home, NOW))).toMatchObject({ status: 404 })
    expect(
      refusal(await listPacks(kit.db, lormel.rights, { householdId: SANTERRE }, NOW)),
    ).toMatchObject({ status: 404 })
    // Any adviser of the firm reads it (PAR-21's right).
    const nadia = await kit.as(seedId('user', 'adviser-admin'), 'partner', NOW)
    expect(value(await getPack(kit.db, nadia.rights, id, NOW)).id).toBe(id)
  })
})

describe('preparing a pack', () => {
  it('refuses a meeting it cannot name or a fund the firm cannot present', async () => {
    const w = await julien()
    const ask = (input: Record<string, unknown>) =>
      createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose: 'annual_review', ...input })
    expect(refusal(await createPack(kit.db, w, { purpose: 'annual_review' }))).toMatchObject({
      status: 400,
    })
    expect(refusal(await ask({ householdId: SANTERRE }))).toMatchObject({
      status: 400,
      fields: { for: 'one_of_client_or_household' },
    })
    expect(refusal(await ask({ purpose: 'lunch' }))).toMatchObject({
      fields: { purpose: 'required' },
    })
    expect(refusal(await ask({ purpose: 'other' }))).toMatchObject({
      fields: { purposeText: 'required' },
    })
    expect(refusal(await ask({ purpose: 'other', purposeText: 'x'.repeat(121) }))).toMatchObject({
      fields: { purposeText: 'too_long' },
    })
    expect(refusal(await ask({ purposeText: 'Bilan' }))).toMatchObject({
      fields: { purposeText: 'other_only' },
    })
    // « Trois au plus » (D2 v164, #568 item 5): Hélianthe's four open classes are one too many.
    const open = [
      await classOf('VCE 3', 'A'),
      await classOf('VFC 3', 'A'),
      await classOf('Momentum Europe 2026', 'A'),
      await classOf('VYC', 'A1'),
    ]
    expect(refusal(await ask({ fundIds: open }))).toMatchObject({
      status: 400,
      fields: { fundIds: 'too_many' },
    })
    // VCE 3 C is outside Hélianthe's agreement; VFO 3 is closed to subscription.
    expect(refusal(await ask({ fundIds: [await classOf('VCE 3', 'C')] }))).toMatchObject({
      fields: { fundIds: 'not_open' },
    })
    expect(refusal(await ask({ fundIds: [await classOf('VFO 3', 'A')] }))).toMatchObject({
      fields: { fundIds: 'not_open' },
    })
    expect(refusal(await ask({ fundIds: ['nope'] }))).toMatchObject({
      fields: { fundIds: 'invalid' },
    })
  })

  it('assembles the figures and the model’s texts, a presented fund without one', async () => {
    const asked: string[][] = []
    const vce = await classOf('VCE 3', 'A')
    const id = await assembled(writing('IA', asked))
    const p = value(await getPack(kit.db, (await julien()).rights, id, NOW))
    expect(p.for).toMatchObject({ kind: 'client', id: CLIENT_HOLDER, name: 'Camille Vasseur' })
    expect(p.assembly).toBe('done')
    expect(p.regenerated).toBe(false)
    expect(p.sections.map((s) => s.key)).toEqual([
      'portfolio',
      'look_through',
      'fund_life',
      `fund_presented:${vce}`,
      'file',
      'next_steps',
    ])
    // The model is asked every section but the presented fund, whose page is the fund's facts.
    expect(asked[0]).toEqual(['portfolio', 'look_through', 'fund_life', 'file', 'next_steps'])
    expect(asked[0]?.includes(`fund_presented:${vce}`)).toBe(false)
    expect(asked[0]?.includes('portfolio')).toBe(true)
    const portfolio = p.sections.find((s) => s.key === 'portfolio')
    expect(portfolio).toMatchObject({ kept: true, text: 'IA portfolio', textByHand: false })
    const fund = p.sections.find((s) => s.kind === 'fund_presented')
    expect(fund?.text).toBe(null)
    expect(fund?.facts).toMatchObject({
      shortName: 'VCE 3',
      shareClass: 'A',
      riskIndicator: expect.anything(),
    })
    expect(p.note).toBe('IA note')
    expect(p.noteByHand).toBe(false)
    expect(p.validatedAt).toBe(null)
    // The preparation is the firm's: staff-only lines, the client's holder named.
    const steps = await lines(id)
    expect(steps.map((s) => s.action)).toEqual([
      'meeting_pack.created',
      'meeting_pack.assembly_requested',
      'meeting_pack.assembled',
    ])
    expect(steps.every((s) => s.visible === 'no' && s.holderId === CLIENT_HOLDER)).toBe(true)
    const listed = value(
      await listPacks(kit.db, (await julien()).rights, { holderId: CLIENT_HOLDER }, NOW),
    )
    // D2 v164 item 7: « Présentation d'un fonds : VCE 3 », « Assemblé le … par … », « Brouillon ».
    expect(listed.find((l) => l.id === id)).toMatchObject({
      purpose: 'annual_review',
      funds: ['VCE 3'],
      assembledBy: { id: PEOPLE.adviser, name: 'Julien Abadie' },
      sharedAt: null,
      needsRegeneration: false,
    })
  })

  it('keeps the row as it was when the first assembly fails, and says so', async () => {
    const w = await julien()
    const { id } = value(
      await createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose: 'file_update' }),
    )
    expect(value(await getPack(kit.db, w.rights, id, NOW)).assembly).toBe('running')
    expect(await runAssembly(kit.db, w, { model: failing(), tools: tools(w) }, id)).toBe('failed')
    const p = value(await getPack(kit.db, w.rights, id, NOW))
    expect([p.assembly, p.sections.length, p.assembledAt]).toEqual(['failed', 0, null])
    expect((await lines(id)).map((s) => s.action).at(-1)).toBe('meeting_pack.assembly_failed')
    // Nothing to edit, read or export before a first assembly.
    expect(refusal(await editPack(kit.db, w, id, { note: 'x' }))).toMatchObject({
      status: 409,
      error: 'wrong_status',
    })
    expect(
      refusal(await validatePack(kit.db, w, id, { validated: true, version: 'x' })),
    ).toMatchObject({
      status: 409,
    })
    // « Aucun dossier n'a été créé » (D2 v164, item 6): not listed; « Réessayer » runs on its id.
    const listed = async () =>
      value(await listPacks(kit.db, w.rights, { holderId: CLIENT_HOLDER }, NOW)).some(
        (l) => l.id === id,
      )
    expect(await listed()).toBe(false)
    const retry = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 1_000))
    value(await requestAssembly(kit.db, retry, id))
    expect(
      await runAssembly(kit.db, retry, { model: writing('IA'), tools: tools(retry) }, id),
    ).toBe('done')
    expect(await listed()).toBe(true)
  })
})

describe('editing and « Régénérer avec les données du jour » (D2 v163)', () => {
  it('keeps the adviser’s texts and note, proposes the others again, and unticks « J’ai relu »', async () => {
    const id = await assembled()
    const w = await julien()
    const before = value(await getPack(kit.db, w.rights, id, NOW))
    const order = before.sections.map((s) => s.key)
    // « Enregistrer » with nothing changed sends the assistant's texts and note back: they stay
    // the assistant's, marked « IA … » (D2 v164, item 2).
    value(
      await editPack(kit.db, w, id, {
        sections: before.sections.map((s) => ({
          key: s.key,
          kept: s.kept,
          text: s.text ?? undefined,
        })),
        note: before.note,
      }),
    )
    const same = value(await getPack(kit.db, w.rights, id, NOW))
    expect(same.sections.some((s) => s.textByHand)).toBe(false)
    expect(same.sections.find((s) => s.key === 'portfolio')?.text).toBe('IA portfolio')
    expect([same.note === before.note, same.noteByHand]).toEqual([true, false])
    // The adviser writes the portfolio's text and the note, unticks « Prochaines étapes », and
    // moves « Votre dossier » first.
    const edited = [
      { key: 'file', kept: true },
      ...order
        .filter((k) => k !== 'file')
        .map((key) =>
          key === 'portfolio'
            ? { key, kept: true, text: 'Mon texte.' }
            : { key, kept: key !== 'next_steps' },
        ),
    ]
    value(await editPack(kit.db, w, id, { sections: edited, note: 'Mon mot.' }))
    await tick(w, id)
    const mine = value(await getPack(kit.db, w.rights, id, NOW))
    expect(mine.sections.map((s) => s.key)).toEqual(edited.map((s) => s.key))
    const own = mine.sections.find((s) => s.key === 'portfolio')
    expect(own).toMatchObject({ text: 'Mon texte.', textByHand: true, factsChanged: false })
    expect(own?.textFactsOn).toBe('2026-12-02')
    expect([mine.note, mine.noteByHand]).toEqual(['Mon mot.', true])
    expect(mine.validatedAt).not.toBe(null)
    const edit = (await lines(id)).find((l) => l.action === 'meeting_pack.edited')
    // The keys changed, never the adviser's words.
    expect(JSON.stringify(edit?.after).includes('Mon texte')).toBe(false)

    // A different section key set is refused.
    expect(refusal(await editPack(kit.db, w, id, { sections: edited.slice(1) }))).toMatchObject({
      status: 400,
      fields: { sections: 'not_the_packs' },
    })

    // « Régénérer »: asked once, 409 while it runs.
    const later = new Date(NOW.getTime() + 60_000)
    const again = await kit.as(PEOPLE.adviser, 'partner', later)
    value(await requestAssembly(kit.db, again, id))
    expect(refusal(await requestAssembly(kit.db, again, id))).toMatchObject({
      status: 409,
      error: 'gate',
    })
    expect(value(await getPack(kit.db, w.rights, id, later)).assembly).toBe('running')
    const asked: string[][] = []
    expect(
      await runAssembly(kit.db, again, { model: writing('IA2', asked), tools: tools(again) }, id),
    ).toBe('done')
    expect(asked[0]?.includes('portfolio')).toBe(false)
    const p = value(await getPack(kit.db, w.rights, id, later))
    expect(p.regenerated).toBe(true)
    expect(p.sections.map((s) => [s.key, s.kept])).toEqual(
      mine.sections.map((s) => [s.key, s.kept]),
    )
    expect(p.sections.find((s) => s.key === 'portfolio')?.text).toBe('Mon texte.')
    expect(p.sections.find((s) => s.key === 'file')?.text).toBe('IA2 file')
    expect([p.note, p.noteByHand]).toEqual(['Mon mot.', true])
    expect(p.validatedAt).toBe(null)

    // An empty text gives the section back to the assistant.
    value(
      await editPack(kit.db, w, id, {
        sections: p.sections.map((s) =>
          s.key === 'portfolio'
            ? { key: s.key, kept: s.kept, text: '' }
            : { key: s.key, kept: s.kept },
        ),
        note: '',
      }),
    )
    const back = value(await getPack(kit.db, w.rights, id, later))
    expect(back.sections.find((s) => s.key === 'portfolio')).toMatchObject({
      text: null,
      textByHand: false,
      textFactsOn: null,
    })
    expect([back.note, back.noteByHand]).toEqual([null, false])
  })

  it('unticks « J’ai relu » on any change, and refuses a change while it assembles', async () => {
    const id = await assembled()
    const w = await julien()
    await tick(w, id)
    const p = value(await getPack(kit.db, w.rights, id, NOW))
    value(
      await editPack(kit.db, w, id, {
        sections: p.sections.map((s) => ({ key: s.key, kept: !s.kept })),
      }),
    )
    expect(value(await getPack(kit.db, w.rights, id, NOW)).validatedAt).toBe(null)
    expect(refusal(await exportPack(kit.db, w, kit.storage, id))).toMatchObject({
      gate: 'not_validated',
    })
    expect(refusal(await sharePack(kit.db, w, kit.storage, id))).toMatchObject({
      gate: 'not_validated',
    })
    const later = new Date(NOW.getTime() + 30_000)
    const again = await kit.as(PEOPLE.adviser, 'partner', later)
    value(await requestAssembly(kit.db, again, id))
    expect(refusal(await editPack(kit.db, again, id, { note: 'Pendant.' }))).toMatchObject({
      status: 409,
      gate: 'assembling',
    })
    expect(
      refusal(await validatePack(kit.db, again, id, { validated: true, version: 'x' })),
    ).toMatchObject({
      gate: 'assembling',
    })
  })

  it('ticks « J’ai relu » on the version read only', async () => {
    const id = await assembled()
    const w = await julien()
    const read = value(await getPack(kit.db, w.rights, id, NOW))
    // Another adviser of the firm changes a text meanwhile: the tick would cover what no one read.
    const nadia = await kit.as(
      seedId('user', 'adviser-admin'),
      'partner',
      new Date(NOW.getTime() + 1),
    )
    value(
      await editPack(kit.db, nadia, id, {
        sections: read.sections.map((s) =>
          s.key === 'portfolio'
            ? { key: s.key, kept: s.kept, text: 'Autre texte.' }
            : { key: s.key, kept: s.kept },
        ),
      }),
    )
    expect(
      refusal(await validatePack(kit.db, w, id, { validated: true, version: read.version })),
    ).toMatchObject({ status: 409, gate: 'changed' })
    expect(refusal(await validatePack(kit.db, w, id, { validated: true }))).toMatchObject({
      status: 400,
      fields: { version: 'required' },
    })
    expect(value(await getPack(kit.db, w.rights, id, NOW)).validatedAt).toBe(null)
    await tick(w, id)
    expect(value(await getPack(kit.db, w.rights, id, NOW)).validatedAt).not.toBe(null)
  })

  it('drops an assembly a later « Régénérer » superseded', async () => {
    const id = await assembled()
    const first = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 1_000))
    value(await requestAssembly(kit.db, first, id))
    // While the first runs, it goes stale and « Régénérer » is asked again.
    const second = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 400_000))
    const slow = new MockLanguageModelV4({
      doGenerate: async (options) => {
        value(await requestAssembly(kit.db, second, id))
        return writing('OLD').doGenerate(options)
      },
    })
    expect(await runAssembly(kit.db, first, { model: slow, tools: tools(first) }, id)).toBe(
      'running',
    )
    const p = value(await getPack(kit.db, second.rights, id, second.now))
    expect(p.assembly).toBe('running')
    expect(p.sections.some((s) => s.text?.startsWith('OLD'))).toBe(false)
    expect(
      await runAssembly(kit.db, second, { model: writing('NEW'), tools: tools(second) }, id),
    ).toBe('done')
    expect(
      value(await getPack(kit.db, second.rights, id, second.now)).sections.find(
        (s) => s.key === 'portfolio',
      )?.text,
    ).toBe('NEW portfolio')
  })

  it('fails an assembly whose model is gone since it was asked', async () => {
    const w = await julien()
    const { id } = value(
      await createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose: 'file_update' }),
    )
    expect(await runAssembly(kit.db, w, null, id)).toBe('failed')
    expect(value(await getPack(kit.db, w.rights, id, NOW)).assembly).toBe('failed')
  })

  it('leaves the pack as it was when « Régénérer » fails', async () => {
    const id = await assembled()
    const w = await julien()
    const before = value(await getPack(kit.db, w.rights, id, NOW))
    const later = new Date(NOW.getTime() + 120_000)
    const again = await kit.as(PEOPLE.adviser, 'partner', later)
    value(await requestAssembly(kit.db, again, id))
    expect(await runAssembly(kit.db, again, { model: failing(), tools: tools(again) }, id)).toBe(
      'failed',
    )
    const p = value(await getPack(kit.db, w.rights, id, later))
    expect(p.assembly).toBe('failed')
    expect(p.sections).toEqual(before.sections)
    expect([p.note, p.assembledAt]).toEqual([before.note, before.assembledAt])
  })

  it('answers 429 once the day’s assemblies are used', async () => {
    const id = await assembled()
    await capAt(0)
    try {
      const w = await julien()
      expect(
        refusal(await createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose: 'annual_review' })),
      ).toMatchObject({ status: 429, error: 'daily_cap', feature: 'meeting_packs' })
      const later = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 90_000))
      expect(refusal(await requestAssembly(kit.db, later, id))).toMatchObject({
        status: 429,
        feature: 'meeting_packs',
      })
    } finally {
      await capAt(SUITE_CAP)
    }
  })
})

describe('what the pack starts from', () => {
  it('reads the operations since the client’s last annual review, and writes in their language', async () => {
    // The seed's review of Camille Vasseur is recent; moved back, operations follow it.
    const person = seedId('person', 'client-1')
    const mine = and(eq(t.clientReview.personId, person), eq(t.clientReview.adviserFirmId, FIRM))
    const reviews = await kit.db
      .select({ id: t.clientReview.id, on: t.clientReview.reviewedOn, year: t.clientReview.year })
      .from(t.clientReview)
      .where(mine)
    expect(reviews.length > 0).toBe(true)
    await kit.db.update(t.clientReview).set({ reviewedOn: '2020-01-15', year: 2020 }).where(mine)
    const [was] = await kit.db
      .select({ locale: t.appUser.locale })
      .from(t.appUser)
      .where(eq(t.appUser.id, PEOPLE.client))
    expect(was?.locale).toBe('fr')
    await kit.db.update(t.appUser).set({ locale: 'en' }).where(eq(t.appUser.id, PEOPLE.client))
    try {
      const id = await assembled()
      const p = value(await getPack(kit.db, (await julien()).rights, id, NOW))
      expect(p.language).toBe('en')
      const facts = p.sections.find((s) => s.kind === 'portfolio')?.facts as {
        lastMeeting: string | null
        changesSinceLastMeeting: { date: string }[] | null
      }
      expect(facts.lastMeeting).toBe('2020-01-15')
      const changes = facts.changesSinceLastMeeting ?? []
      expect(changes.length > 0).toBe(true)
      expect(changes.every((c) => c.date >= '2020-01-15')).toBe(true)
      // The client turns back to French: a regeneration keeps the pack's language (#558).
      await kit.db.update(t.appUser).set({ locale: 'fr' }).where(eq(t.appUser.id, PEOPLE.client))
      const later = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 60_000))
      value(await requestAssembly(kit.db, later, id))
      expect(
        await runAssembly(kit.db, later, { model: writing('IA2'), tools: tools(later) }, id),
      ).toBe('done')
      expect(value(await getPack(kit.db, later.rights, id, NOW)).language).toBe('en')
    } finally {
      await kit.db.update(t.appUser).set({ locale: 'fr' }).where(eq(t.appUser.id, PEOPLE.client))
      for (const r of reviews) {
        await kit.db
          .update(t.clientReview)
          .set({ reviewedOn: r.on, year: r.year })
          .where(eq(t.clientReview.id, r.id))
      }
    }
  })
})

describe('« Le rendez-vous » changed after the assembly (D2 v164, state 3)', () => {
  it('dates the change, waits for « Régénérer », and re-plans the presented funds', async () => {
    const vce = await classOf('VCE 3', 'A')
    const eec = await classOf('VFC 3', 'A')
    const ambition = await classOf('Momentum Europe 2026', 'A')
    const id = await assembled(writing('IA'), { fundIds: [vce, eec] })
    const w = await julien()
    const first = value(await getPack(kit.db, w.rights, id, NOW))
    expect(first.sections.filter((s) => s.kind === 'fund_presented').map((s) => s.key)).toEqual([
      `fund_presented:${vce}`,
      `fund_presented:${eec}`,
    ])
    expect(first.needsRegeneration).toBe(false)
    await tick(w, id)
    // Who it is for never changes.
    expect(
      refusal(await editPack(kit.db, w, id, { householdId: SANTERRE, purpose: 'other' })),
    ).toMatchObject({ status: 400, fields: { for: 'fixed' } })
    expect(refusal(await editPack(kit.db, w, id, { holderId: CLIENT_HOLDER }))).toMatchObject({
      status: 400,
    })
    expect(
      refusal(await editPack(kit.db, w, id, { fundIds: [vce, eec, ambition, vce, 'x'] })),
    ).toMatchObject({ status: 400 })
    // The same meeting written again changes nothing.
    value(await editPack(kit.db, w, id, { purpose: 'annual_review', fundIds: [vce, eec] }))
    expect(value(await getPack(kit.db, w.rights, id, NOW)).needsRegeneration).toBe(false)
    // VFC 3 dropped, Ambition 2026 added, « Autre » with its words.
    const later = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 10_000))
    value(
      await editPack(kit.db, later, id, {
        purpose: 'other',
        purposeText: 'Transmission',
        fundIds: [ambition, vce],
      }),
    )
    const changed = value(await getPack(kit.db, w.rights, id, later.now))
    expect([changed.purpose, changed.purposeText, changed.needsRegeneration]).toEqual([
      'other',
      'Transmission',
      true,
    ])
    expect(changed.validatedAt).toBe(null)
    expect(changed.funds.map((f) => f.shareClassId)).toEqual([ambition, vce])
    // The sections stay the assembly's until « Régénérer ».
    expect(changed.sections.map((s) => s.key)).toEqual(first.sections.map((s) => s.key))
    const regenerate = { status: 409, gate: 'needs_regeneration' }
    expect(
      refusal(await validatePack(kit.db, later, id, { validated: true, version: 'x' })),
    ).toMatchObject(regenerate)
    expect(refusal(await exportPack(kit.db, later, kit.storage, id))).toMatchObject(regenerate)
    expect(refusal(await sharePack(kit.db, later, kit.storage, id))).toMatchObject(regenerate)
    const listedLine = value(
      await listPacks(kit.db, w.rights, { holderId: CLIENT_HOLDER }, later.now),
    ).find((l) => l.id === id)
    expect(listedLine?.needsRegeneration).toBe(true)
    const edit = (await lines(id)).filter((l) => l.action === 'meeting_pack.edited').at(-1)
    expect(edit?.after).toMatchObject({ meeting: { purpose: 'other', fundIds: [ambition, vce] } })

    // Another adviser of the firm regenerates it: « Assemblé … par » names her.
    const regen = await kit.as(
      seedId('user', 'adviser-admin'),
      'partner',
      new Date(NOW.getTime() + 20_000),
    )
    value(await requestAssembly(kit.db, regen, id))
    expect(
      await runAssembly(kit.db, regen, { model: writing('IA2'), tools: tools(regen) }, id),
    ).toBe('done')
    const after = value(await getPack(kit.db, w.rights, id, regen.now))
    expect(after.needsRegeneration).toBe(false)
    expect(after.assembledBy?.id).toBe(seedId('user', 'adviser-admin'))
    // VCE 3 keeps its place, VFC 3 leaves, Ambition 2026 comes after the funds presented.
    expect(after.sections.filter((s) => s.kind === 'fund_presented').map((s) => s.key)).toEqual([
      `fund_presented:${vce}`,
      `fund_presented:${ambition}`,
    ])
    await tick(regen, id)
    expect(value(await exportPack(kit.db, regen, kit.storage, id)).bytes.length > 0).toBe(true)
  })
})

describe('the day’s cap counts the assemblies that succeed (D2 v164, item 6)', () => {
  it('does not count a failed assembly, and counts a running one as spent', async () => {
    const nadia = (at: number) =>
      kit.as(seedId('user', 'adviser-admin'), 'partner', new Date(NOW.getTime() + at))
    // Nadia's assemblies of the day so far, then room for one more.
    await capAt((await assembledBy(seedId('user', 'adviser-admin'))) + 1)
    try {
      const w = await nadia(0)
      const { id } = value(
        await createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose: 'file_update' }),
      )
      // Running: a second one asked meanwhile is refused.
      expect(
        refusal(await createPack(kit.db, w, { holderId: CLIENT_HOLDER, purpose: 'annual_review' })),
      ).toMatchObject({ status: 429, feature: 'meeting_packs' })
      expect(await runAssembly(kit.db, w, { model: failing(), tools: tools(w) }, id)).toBe('failed')
      // Failed: it did not count; « Réessayer » is asked, and succeeds.
      const retry = await nadia(1_000)
      value(await requestAssembly(kit.db, retry, id))
      expect(
        await runAssembly(kit.db, retry, { model: writing('IA'), tools: tools(retry) }, id),
      ).toBe('done')
      const p = value(await getPack(kit.db, retry.rights, id, retry.now))
      expect(p.assembledBy).toEqual({
        id: seedId('user', 'adviser-admin'),
        name: expect.any(String),
      })
      // Now the day's cap is reached, a regeneration included.
      const next = await nadia(2_000)
      expect(refusal(await requestAssembly(kit.db, next, id))).toMatchObject({ status: 429 })
      expect(
        refusal(
          await createPack(kit.db, next, { holderId: CLIENT_HOLDER, purpose: 'file_update' }),
        ),
      ).toMatchObject({ status: 429 })
    } finally {
      await capAt(SUITE_CAP)
    }
  })
})

describe('the cap, asked together', () => {
  it('holds when packs are asked at the same time', async () => {
    const nadia = await kit.as(seedId('user', 'adviser-admin'), 'partner', NOW)
    await capAt((await assembledBy(seedId('user', 'adviser-admin'))) + 2)
    try {
      const asked = await Promise.all(
        Array.from({ length: 6 }, () =>
          createPack(kit.db, nadia, { holderId: CLIENT_HOLDER, purpose: 'annual_review' }),
        ),
      )
      expect(asked.filter((a) => a.ok).length).toBe(2)
      expect(asked.filter((a) => !a.ok && a.status === 429).length).toBe(4)
      // One left (9 of 10): two asked together, one through (#558).
      await capAt((await assembledBy(seedId('user', 'adviser-admin'))) + 3)
      const pair = await Promise.all(
        Array.from({ length: 2 }, () =>
          createPack(kit.db, nadia, { holderId: CLIENT_HOLDER, purpose: 'annual_review' }),
        ),
      )
      expect(pair.map((a) => a.ok).sort()).toEqual([false, true])
    } finally {
      await capAt(SUITE_CAP)
    }
  })
})

describe('what the database holds by itself (migration 0038)', () => {
  it('refuses a pack for both or neither, « Autre » without words, or another firm’s household', async () => {
    const base = {
      adviserFirmId: FIRM,
      purpose: 'annual_review',
      assemblyRequestedAt: NOW,
      createdBy: PEOPLE.adviser,
    }
    const refused = async (values: Record<string, unknown>) => {
      try {
        await kit.db.insert(t.meetingPack).values({ ...base, ...values } as never)
        return false
      } catch {
        return true
      }
    }
    expect(await refused({ holderId: CLIENT_HOLDER, householdId: SANTERRE })).toBe(true)
    expect(await refused({})).toBe(true)
    expect(await refused({ holderId: CLIENT_HOLDER, purposeText: 'Bilan' })).toBe(true)
    expect(await refused({ holderId: CLIENT_HOLDER, purpose: 'other' })).toBe(true)
    expect(await refused({ holderId: CLIENT_HOLDER, purpose: 'lunch' })).toBe(true)
    expect(
      await refused({
        householdId: SANTERRE,
        adviserFirmId: seedId('organisation', 'firm-lormel'),
      }),
    ).toBe(true)
    expect(await refused({ holderId: CLIENT_HOLDER })).toBe(false)
  })
})

describe('the PDF and the sharing (PAR-71, rules 4 to 6)', () => {
  it('serves the PDF once read only, and writes the export first', async () => {
    const id = await assembled()
    const w = await julien()
    expect(refusal(await exportPack(kit.db, w, kit.storage, id))).toMatchObject({
      status: 409,
      error: 'gate',
      gate: 'not_validated',
    })
    expect(refusal(await sharePack(kit.db, w, kit.storage, id))).toMatchObject({ status: 409 })
    await tick(w, id)
    const pdf = value(await exportPack(kit.db, w, kit.storage, id))
    expect(Buffer.from(pdf.bytes).subarray(0, 5).toString()).toBe('%PDF-')
    // « Joint : … »: the presented class's key information document, the one the seed holds for
    // VCE 3 A as the fund page publishes it (#586), its one page last.
    const presented = value(await getPack(kit.db, w.rights, id, NOW)).sections.flatMap((x) => {
      const kid = (x.facts as { kid?: { title: string } | null }).kid
      return kid ? [kid.title] : []
    })
    expect(presented).toEqual(['Document d’informations clés, part A, version 02/2026'])
    const kidOnly = (await PDFDocument.load(pdf.bytes)).getPageCount()
    const without = await kit.db
      .select({ after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'meeting_pack.exported'))
    expect(kidOnly >= 3).toBe(true)
    expect(without.length > 0).toBe(true)
    // A key information document that cannot be read stops the PDF: never « Joint » without it.
    const empty: Storage = { ...kit.storage, read: async () => null }
    await expect(exportPack(kit.db, w, empty, id)).rejects.toThrow('storage')
    expect(pdf.fileName.endsWith('.pdf')).toBe(true)
    const exported = (await lines(id)).find((l) => l.action === 'meeting_pack.exported')
    expect(exported?.visible).toBe('no')
    expect(exported?.after).toMatchObject({ pages: expect.any(Number) })
  })

  it('files the PDF in the client’s documents, tells them, and keeps the line in their history', async () => {
    const id = await assembled()
    const w = await julien()
    // A client's pack goes to its client, with no choice.
    expect(value(await getPack(kit.db, w.rights, id, NOW)).share.members).toEqual([])
    await tick(w, id)
    expect(
      refusal(await sharePack(kit.db, w, kit.storage, id, { holderIds: [CLIENT_HOLDER] })),
    ).toMatchObject({ status: 400, fields: { holderIds: 'client_pack' } })
    const shared = value(await sharePack(kit.db, w, kit.storage, id))
    expect(shared.documents.map((d) => [d.holderId, d.name])).toEqual([
      [CLIENT_HOLDER, 'Camille Vasseur'],
    ])
    // « Point annuel » of a client in a household of one: PAR-62's review is offered.
    expect(shared.review?.personIds).toEqual([seedId('person', 'client-1')])
    const [doc] = await kit.db
      .select()
      .from(t.document)
      .where(eq(t.document.id, shared.documents[0]?.documentId as string))
    expect(doc).toMatchObject({
      holderId: CLIENT_HOLDER,
      category: 'meeting_pack',
      visibility: 'holder',
      mimeType: 'application/pdf',
      source: 'generated',
    })
    expect(await kit.storage.read(doc?.storageKey as string)).toBeTruthy()
    const line = (await lines(id)).find((l) => l.action === 'meeting_pack.shared')
    expect([line?.visible, line?.holderId]).toEqual(['yes', CLIENT_HOLDER])
    const told = await kit.db
      .select({ id: t.notification.id })
      .from(t.notification)
      .where(and(eq(t.notification.code, 'N10'), eq(t.notification.subjectId, doc?.id as string)))
    expect(told.length > 0).toBe(true)
    const p = value(await getPack(kit.db, w.rights, id, NOW))
    expect(p.shared?.with).toEqual(['Camille Vasseur'])
    const row = value(await listPacks(kit.db, w.rights, { holderId: CLIENT_HOLDER }, NOW)).find(
      (l) => l.id === id,
    )
    expect(row?.sharedAt).toBe(p.shared?.at)

    // Changed and read again while it was rendered: the version rendered is not filed.
    const later = await kit.as(PEOPLE.adviser, 'partner', new Date(NOW.getTime() + 5_000))
    const meanwhile: Storage = {
      ...kit.storage,
      read: async (key) => {
        value(await editPack(kit.db, later, id, { note: 'Autre mot.' }))
        await tick(later, id)
        return kit.storage.read(key)
      },
    }
    expect(refusal(await sharePack(kit.db, w, meanwhile, id))).toMatchObject({
      gate: 'not_validated',
    })
  })

  it('shares a household’s pack only with the members the adviser chooses (#568, the owner’s decision)', async () => {
    const w = await julien()
    const { id } = value(
      await createPack(kit.db, w, { householdId: SANTERRE, purpose: 'annual_review' }),
    )
    expect(await runAssembly(kit.db, w, { model: writing('IA'), tools: tools(w) }, id)).toBe('done')
    const p = value(await getPack(kit.db, w.rights, id, NOW))
    expect(p.for).toMatchObject({ kind: 'household', id: SANTERRE, name: 'Foyer Santerre' })
    // Olivier holds in his name: choosable. Anne is a client through Alcyon Invest only: listed,
    // never choosable (D2 v167, 11 c). No company is listed.
    const olivier = p.share.members.find((m) => m.holderId === OLIVIER)
    const anne = p.share.members.find((m) => m.name === 'Anne Santerre')
    expect(olivier?.name).toBe('Olivier Santerre')
    expect(anne?.holderId).toBe(null)
    expect(anne?.companies.some((c) => c.startsWith('Alcyon Invest'))).toBe(true)
    // Their names in parts and civility, for the dialog's sentences (« Cliente par … »).
    expect(anne).toMatchObject({ firstNames: 'Anne', lastName: 'Santerre', civility: 'Mme' })
    expect(olivier).toMatchObject({ firstNames: 'Olivier', lastName: 'Santerre', civility: 'M.' })
    // A civility typed otherwise says no gender.
    const person = eq(t.person.id, olivier?.personId as string)
    await kit.db.update(t.person).set({ civility: 'Monsieur' }).where(person)
    try {
      const read = value(await getPack(kit.db, w.rights, id, NOW)).share.members
      expect(read.find((m) => m.holderId === OLIVIER)?.civility).toBe(null)
    } finally {
      await kit.db.update(t.person).set({ civility: 'M.' }).where(person)
    }
    expect(p.share.members.length).toBe(2)
    // A company link that has ended is no longer one: Anne is then not the firm's client here.
    const links = and(
      eq(t.relationship.fromPersonId, anne?.personId as string),
      isNull(t.relationship.endsOn),
    )
    const open = await kit.db.select({ id: t.relationship.id }).from(t.relationship).where(links)
    await kit.db
      .update(t.relationship)
      .set({ endsOn: '2026-11-30' })
      .where(
        inArray(
          t.relationship.id,
          open.map((r) => r.id),
        ),
      )
    try {
      const ended = value(await getPack(kit.db, w.rights, id, NOW)).share
      expect(ended.members.map((x) => x.name)).toEqual(['Olivier Santerre'])
      // The pack still reads Alcyon Invest's holdings: whoever receives it sees them.
      expect(ended.companies.some((c) => c.startsWith('Alcyon Invest'))).toBe(true)
    } finally {
      await kit.db
        .update(t.relationship)
        .set({ endsOn: null })
        .where(
          inArray(
            t.relationship.id,
            open.map((r) => r.id),
          ),
        )
    }
    // Olivier representing Alcyon Invest as well: still choosable, and the company is named, since
    // the pack shows its figures to whoever receives it (the dialog's warning says so).
    const moved = inArray(
      t.relationship.id,
      open.map((r) => r.id),
    )
    await kit.db
      .update(t.relationship)
      .set({ fromPersonId: olivier?.personId as string })
      .where(moved)
    try {
      const both = value(await getPack(kit.db, w.rights, id, NOW)).share.members
      const o = both.find((x) => x.personId === olivier?.personId)
      expect(o?.holderId).toBe(OLIVIER)
      expect(o?.companies.some((c) => c.startsWith('Alcyon Invest'))).toBe(true)
    } finally {
      await kit.db
        .update(t.relationship)
        .set({ fromPersonId: anne?.personId as string })
        .where(moved)
    }
    await tick(w, id)
    // Nothing chosen: refused, nothing filed.
    for (const input of [{}, { holderIds: [] }]) {
      expect(refusal(await sharePack(kit.db, w, kit.storage, id, input))).toMatchObject({
        status: 400,
        fields: { holderIds: 'recipients_required' },
      })
    }
    for (const holderIds of [['Olivier'], [123]]) {
      expect(refusal(await sharePack(kit.db, w, kit.storage, id, { holderIds }))).toMatchObject({
        status: 400,
        fields: { holderIds: 'not_a_member' },
      })
    }
    // The company's holder is never a recipient.
    const [company] = await kit.db
      .select({ id: t.holder.id })
      .from(t.holder)
      .where(and(eq(t.holder.householdId, SANTERRE), eq(t.holder.type, 'legal_entity')))
    // Another household's client of the firm, a client of another firm: never, even beside a member.
    const antoine = seedId('holder', 'client-antoine-mercadier')
    const [outsider] = await kit.db
      .insert(t.person)
      .values({ firstNames: 'Inès', lastName: 'Vauquelin' })
      .returning({ id: t.person.id })
    const [elsewhere] = await kit.db
      .insert(t.holder)
      .values({
        type: 'person',
        personId: outsider?.id as string,
        channelOfOrigin: 'direct',
        adviserFirmId: seedId('organisation', 'firm-lormel'),
      })
      .returning({ id: t.holder.id })
    for (const holderIds of [
      [OLIVIER, company?.id],
      [antoine],
      [OLIVIER, antoine],
      [elsewhere?.id],
      [OLIVIER, elsewhere?.id],
    ]) {
      expect(refusal(await sharePack(kit.db, w, kit.storage, id, { holderIds }))).toMatchObject({
        status: 400,
        fields: { holderIds: 'not_a_member' },
      })
    }
    const none = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(
        and(
          inArray(t.document.holderId, [OLIVIER, antoine, elsewhere?.id as string]),
          eq(t.document.category, 'meeting_pack'),
        ),
      )
    expect(none).toEqual([])
    // Olivier chosen: filed in his documents, the choice in his history and the pack's.
    const shared = value(await sharePack(kit.db, w, kit.storage, id, { holderIds: [OLIVIER] }))
    expect(shared.documents.map((d) => [d.holderId, d.name])).toEqual([
      [OLIVIER, 'Olivier Santerre'],
    ])
    expect(shared.review?.householdId).toBe(SANTERRE)
    const line = (await lines(id)).find((l) => l.action === 'meeting_pack.shared')
    expect([line?.holderId, line?.visible, line?.actorId]).toEqual([OLIVIER, 'yes', PEOPLE.adviser])
    expect(line?.after).toMatchObject({ with: ['Olivier Santerre'] })

    // Two spouses each in their own name (Foyer Mercadier): both choosable; one chosen, one filed.
    const mercadier = seedId('household', `${FIRM}:mercadier`)
    const corentin = seedId('holder', 'client-corentin-mercadier')
    const { id: both } = value(
      await createPack(kit.db, w, { householdId: mercadier, purpose: 'annual_review' }),
    )
    expect(await runAssembly(kit.db, w, { model: writing('IA'), tools: tools(w) }, both)).toBe(
      'done',
    )
    const m = value(await getPack(kit.db, w.rights, both, NOW)).share.members
    expect(m.map((x) => x.holderId).sort()).toEqual([antoine, corentin].sort())
    await tick(w, both)
    // An id as the adviser's screen may send it, in capitals: the same holder.
    const one = value(
      await sharePack(kit.db, w, kit.storage, both, { holderIds: [antoine.toUpperCase()] }),
    )
    expect(one.documents.map((d) => d.holderId)).toEqual([antoine])
    const two = value(
      await sharePack(kit.db, w, kit.storage, both, { holderIds: [antoine, corentin] }),
    )
    expect(two.documents.map((d) => d.holderId).sort()).toEqual([antoine, corentin].sort())
    // Each line names both: each was told who else received it.
    const sharedLines = (await lines(both)).filter((l) => l.action === 'meeting_pack.shared')
    const last = sharedLines.slice(-2)
    expect(last.map((l) => l.holderId).sort()).toEqual([antoine, corentin].sort())
    for (const l of last) {
      expect(((l.after as { with: string[] }).with ?? []).slice().sort()).toEqual(
        ['Antoine Mercadier', 'Corentin Mercadier'].sort(),
      )
    }
    // « Point annuel »: the review of both spouses, even when the pack went to one.
    expect(one.review?.personIds.length).toBe(2)
    const filed = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.holderId, corentin), eq(t.document.category, 'meeting_pack')))
    expect(filed.length).toBe(1)
  })

  it('waits for « Régénérer » once the household’s holders changed, before anyone reads it again', async () => {
    const client = async (firstNames: string) => {
      const [p] = await kit.db
        .insert(t.person)
        .values({ firstNames, lastName: 'Lestrade' })
        .returning({ id: t.person.id })
      return p?.id as string
    }
    const lise = await client('Lise')
    const marc = await client('Marc')
    const [h] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: FIRM, name: 'Foyer Lestrade', mainContactPersonId: lise })
      .returning({ id: t.household.id })
    const household = h?.id as string
    await kit.db.insert(t.householdMember).values(
      [lise, marc].map((personId) => ({
        householdId: household,
        adviserFirmId: FIRM,
        personId,
        startedOn: '2026-01-05',
      })),
    )
    const holders = await kit.db
      .insert(t.holder)
      .values(
        [lise, marc].map((personId) => ({
          type: 'person' as const,
          personId,
          channelOfOrigin: 'direct' as const,
          adviserFirmId: FIRM,
          householdId: household,
        })),
      )
      .returning({ id: t.holder.id, personId: t.holder.personId })
    const liseHolder = holders.find((x) => x.personId === lise)?.id as string
    const w = await julien()
    // A presented fund, so that the share reads its key information document while it renders.
    const { id } = value(
      await createPack(kit.db, w, {
        householdId: household,
        purpose: 'fund_presentation',
        fundIds: [await classOf('VCE 3', 'A')],
      }),
    )
    const regenerate = async () => {
      expect(await runAssembly(kit.db, w, { model: writing('IA'), tools: tools(w) }, id)).toBe(
        'done',
      )
      await storeKids(id)
      const p = value(await getPack(kit.db, w.rights, id, NOW))
      expect([p.needsRegeneration, p.holdersChanged]).toEqual([false, false])
      await tick(w, id)
    }
    const gate = { status: 409, error: 'gate', gate: 'needs_regeneration' }
    const filedFor = async (holderId: string) =>
      (
        await kit.db
          .select({ id: t.document.id })
          .from(t.document)
          .where(and(eq(t.document.holderId, holderId), eq(t.document.category, 'meeting_pack')))
      ).length
    /** Changed: flagged in the read and the list, refused by « J'ai relu », the PDF and `share`. */
    const waits = async () => {
      const p = value(await getPack(kit.db, w.rights, id, NOW))
      expect([p.needsRegeneration, p.holdersChanged]).toEqual([true, true])
      const listed = value(await listPacks(kit.db, w.rights, { householdId: household }, NOW))
      expect(listed.map((l) => l.needsRegeneration)).toEqual([true])
      const filed = await filedFor(liseHolder)
      expect(
        refusal(await sharePack(kit.db, w, kit.storage, id, { holderIds: [liseHolder] })),
      ).toMatchObject(gate)
      expect(refusal(await exportPack(kit.db, w, kit.storage, id))).toMatchObject(gate)
      expect(
        refusal(await validatePack(kit.db, w, id, { validated: true, version: p.version })),
      ).toMatchObject(gate)
      expect(await filedFor(liseHolder)).toBe(filed)
      return p
    }
    await regenerate()
    // « Sortir du foyer » for Marc: the pack still reads his positions, so nobody gets it as is.
    value(await leaveHousehold(kit.db, w, household, { personId: marc }))
    expect((await waits()).share.members.map((m) => m.holderId)).toEqual([liseHolder])
    await regenerate()
    expect(
      value(await sharePack(kit.db, w, kit.storage, id, { holderIds: [liseHolder] })).documents,
    ).toMatchObject([{ holderId: liseHolder }])
    // Marc joins again: the pack misses his positions.
    value(await attachToHousehold(kit.db, w, household, { personId: marc }))
    await waits()
    await regenerate()
    // Lise shows her direct orders to the firm (hiding them is the same change, reversed): what the
    // firm reads of her is no longer what the pack holds.
    await kit.db
      .update(t.holder)
      .set({ directOrdersShown: true })
      .where(eq(t.holder.id, liseHolder))
    await waits()
    await regenerate()
    // Marc leaves while the share renders, before it files: refused under the register's lock.
    let left = false
    const racing: Storage = {
      ...kit.storage,
      read: async (key: string) => {
        if (!left) {
          left = true
          value(await leaveHousehold(kit.db, w, household, { personId: marc }))
        }
        return kit.storage.read(key)
      },
    }
    const before = await filedFor(liseHolder)
    expect(
      refusal(await sharePack(kit.db, w, racing, id, { holderIds: [liseHolder] })),
    ).toMatchObject(gate)
    expect([left, await filedFor(liseHolder)]).toEqual([true, before])
    await regenerate()
    // An assembly recorded before the holders were (#590): regenerated before it is filed.
    await kit.db.insert(t.timelineEvent).values({
      subjectType: 'meeting_pack',
      subjectId: id,
      actorUserId: PEOPLE.adviser,
      source: 'in_app',
      action: 'meeting_pack.assembled',
      after: { again: true },
      visibleToClient: 'no',
      occurredAt: NOW,
    } as typeof t.timelineEvent.$inferInsert)
    await waits()
    // Regenerated in the same instant: the later line is the last assembly.
    await regenerate()
    // The holder now names another person (`holder.person_replaced`): the pack names the former.
    await kit.db
      .update(t.holder)
      .set({ personId: await client('Léa') })
      .where(eq(t.holder.id, liseHolder))
    await waits()
  })

  it('files a household’s pack for its one member holding in their name, not for a member who is not a client (#558)', async () => {
    const person = async (firstNames: string) => {
      const [p] = await kit.db
        .insert(t.person)
        .values({ firstNames, lastName: 'Ravenel' })
        .returning({ id: t.person.id })
      return p?.id as string
    }
    const nina = await person('Nina')
    const paul = await person('Paul')
    const [h] = await kit.db
      .insert(t.household)
      .values({ adviserFirmId: FIRM, name: 'Foyer Ravenel', mainContactPersonId: nina })
      .returning({ id: t.household.id })
    const household = h?.id as string
    await kit.db.insert(t.householdMember).values([
      { householdId: household, adviserFirmId: FIRM, personId: nina, startedOn: '2026-01-05' },
      { householdId: household, adviserFirmId: FIRM, personId: paul, startedOn: '2026-01-05' },
    ])
    // Nina holds in her name at the firm; Paul is a member with no holder here.
    const [holder] = await kit.db
      .insert(t.holder)
      .values({
        type: 'person',
        personId: nina,
        channelOfOrigin: 'direct',
        adviserFirmId: FIRM,
        householdId: household,
      })
      .returning({ id: t.holder.id })
    const w = await julien()
    const { id } = value(
      await createPack(kit.db, w, {
        householdId: household,
        purpose: 'other',
        purposeText: 'Point de situation',
      }),
    )
    expect(await runAssembly(kit.db, w, { model: writing('IA'), tools: tools(w) }, id)).toBe('done')
    // Paul is a member and not a client: not listed.
    const members = value(await getPack(kit.db, w.rights, id, NOW)).share.members
    expect(members.map((x) => [x.name, x.holderId])).toEqual([['Nina Ravenel', holder?.id]])
    await tick(w, id)
    const shared = value(
      await sharePack(kit.db, w, kit.storage, id, { holderIds: [holder?.id as string] }),
    )
    expect(shared.documents.map((d) => d.holderId)).toEqual([holder?.id])
    const filed = await kit.db
      .select({ holderId: t.document.holderId })
      .from(t.document)
      .innerJoin(t.holder, eq(t.holder.id, t.document.holderId))
      .where(and(eq(t.holder.householdId, household), eq(t.document.category, 'meeting_pack')))
    expect(filed).toEqual([{ holderId: holder?.id }])
    const told = (await lines(id)).filter((l) => l.action === 'meeting_pack.shared')
    expect(told.map((l) => l.holderId)).toEqual([holder?.id])
  })
})

describe('« Vie de vos fonds » (#868)', () => {
  it('lists a report on one class only when a client of the pack holds that class', async () => {
    const w = await julien()
    // A fund the client holds, and another class of it, held by another client of the firm:
    // the adviser reads its report through that client, the pack's client does not.
    const [held] = await kit.db
      .select({ classId: t.position.shareClassId, fundId: t.shareClass.fundId })
      .from(t.position)
      .innerJoin(t.shareClass, eq(t.shareClass.id, t.position.shareClassId))
      .where(and(eq(t.position.holderId, CLIENT_HOLDER), sql`${t.position.unitsScaled} > 0`))
      .limit(1)
    expect(held).toBeDefined()
    const { rows } = await kit.db.execute<{ id: string }>(sql`
      INSERT INTO app.share_class
      SELECT (jsonb_populate_record(NULL::app.share_class, to_jsonb(c) || jsonb_build_object(
        'id', gen_random_uuid(), 'code', 'Z868', 'isin', 'FR0000086801'))).*
      FROM app.share_class c WHERE c.id = ${held?.classId as string}
      RETURNING id`)
    const other = rows[0]?.id as string
    const [position] = await kit.db
      .insert(t.position)
      .values({ holderId: OLIVIER, shareClassId: other, unitsScaled: 1_000_000, cost: 100_00 })
      .returning({ id: t.position.id })
    const direct = randomUUID()
    const made: string[] = []
    const ops: string[] = []
    const report = {
      class: 'generic' as const,
      category: 'periodic_report',
      fundId: held?.fundId as string,
      storageKey: 'test/class-report.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      sha256: '0'.repeat(64),
      source: 'test',
      visibility: 'fund_holders' as const,
      publishedAt: new Date(NOW.getTime() - 86_400_000),
    }
    const docs = await kit.db
      .insert(t.document)
      .values([
        { ...report, title: 'Rapport de la part Z868', shareClassId: other },
        { ...report, title: 'Rapport de la part du client', shareClassId: held?.classId },
      ])
      .returning({ id: t.document.id })
    try {
      const facts = await readFacts(tools(w), [CLIENT_HOLDER], [{ kind: 'fund_life' }], NOW)
      const text = JSON.stringify([...facts.values()])
      expect(text.includes('Rapport de la part du client')).toBe(true)
      expect(text.includes('Rapport de la part Z868')).toBe(false)
      // The adviser reads both: the pack, made for its client, keeps the client's.
      const together = await readFacts(
        tools(w),
        [CLIENT_HOLDER, OLIVIER],
        [{ kind: 'fund_life' }],
        NOW,
      )
      expect(JSON.stringify([...together.values()]).includes('Rapport de la part Z868')).toBe(true)
      // The client holds Z868 too, bought by a direct order she does not show her firm (#253):
      // the adviser reads the report through Olivier, the pack never tells it is hers.
      const [shown] = await kit.db
        .select({ v: t.holder.directOrdersShown })
        .from(t.holder)
        .where(eq(t.holder.id, CLIENT_HOLDER))
      expect(shown?.v).toBe(false)
      await kit.db.insert(t.subscription).values({
        id: direct,
        reference: `T-${direct.slice(0, 8)}`,
        holderId: CLIENT_HOLDER,
        fundId: held?.fundId as string,
        shareClassId: other,
        channel: 'direct',
        status: 'awaiting_investor',
        ownerRole: 'investor',
        initiatorUserId: PEOPLE.client,
      })
      made.push(
        ...(
          await kit.db
            .insert(t.position)
            .values({
              holderId: CLIENT_HOLDER,
              shareClassId: other,
              unitsScaled: 1_000_000,
              cost: 100_00,
            })
            .returning({ id: t.position.id })
        ).map((r) => r.id),
      )
      ops.push(
        ...(
          await kit.db
            .insert(t.operation)
            .values({
              holderId: CLIENT_HOLDER,
              shareClassId: other,
              subscriptionId: direct,
              type: 'subscription',
              unitsScaled: 1_000_000,
              amount: 100_00,
              valueDate: '2025-01-02',
            })
            .returning({ id: t.operation.id })
        ).map((r) => r.id),
      )
      const hidden = await readFacts(tools(w), [CLIENT_HOLDER], [{ kind: 'fund_life' }], NOW)
      expect(JSON.stringify([...hidden.values()]).includes('Rapport de la part Z868')).toBe(false)
    } finally {
      await kit.db.delete(t.operation).where(inArray(t.operation.id, ops))
      await kit.db.delete(t.position).where(inArray(t.position.id, made))
      await kit.db.delete(t.subscription).where(eq(t.subscription.id, direct))
      await kit.db.delete(t.document).where(
        inArray(
          t.document.id,
          docs.map((d) => d.id),
        ),
      )
      await kit.db.delete(t.position).where(eq(t.position.id, position?.id as string))
      await kit.db.delete(t.shareClass).where(eq(t.shareClass.id, other))
    }
  })
})

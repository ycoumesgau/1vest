import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { READ_TOOLS } from '../assistant/tools'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { addHolding, correctHolding, fundHoldings } from './holdings'
import {
  HOLDING_TRANSLATED,
  retryTranslation,
  TRANSLATION_RUNNING_MS,
  type Translator,
  translateHolding,
  translationStates,
} from './translation'

/**
 * BO-63's machine translation of an activity (D3 v145, v151 state 5; #437 step 2c, #489, #533):
 * who wrote the English, the translation after a write, its states, its cap, and the table's
 * rule that an English left out is never a person's.
 */
let kit: Kit
const QP2020 = seedId('fund', 'qorval-patrimoine-2020')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const asked: string[] = []
const english: Translator = {
  async translate(french) {
    asked.push(french)
    return `EN: ${french}`
  },
}
const broken: Translator = {
  async translate() {
    throw new Error('provider down')
  },
}

const lineOf = async (name: string) => {
  const [row] = await kit.db
    .select()
    .from(t.fundHolding)
    .where(and(eq(t.fundHolding.fundId, QP2020), eq(t.fundHolding.name, name)))
  if (!row) throw new Error(`no line ${name}`)
  return row
}
const lastCall = async (id: string) => {
  const [row] = await kit.db
    .select()
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, id), eq(t.timelineEvent.action, HOLDING_TRANSLATED)))
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  return row
}

describe('BO-63: who wrote the English', () => {
  it('drops the machine’s English when the French changes, and translates the new French', async () => {
    const line = await lineOf('Wilavald')
    expect(line.activityEnByHand).toBe(false)
    const w = await kit.middle()
    const fr = 'Véhicules autonomes et mobilité urbaine'
    const saved = value(
      await correctHolding(kit.db, w, line.id, {
        // The panel sends back the English it showed: still the machine's, for the old French.
        activity: { fr, en: line.activity?.en },
      }),
    )
    expect(saved.activity).toEqual({ fr })
    expect(saved.activityEnByHand).toBe(false)
    expect(saved.translation).toBe('running')
    expect(await translateHolding(kit.db, w, english, line.id)).toBe('done')
    expect((await lineOf('Wilavald')).activity).toEqual({ fr, en: `EN: ${fr}` })
    const call = await lastCall(line.id)
    expect(call?.visibleToClient).toBe('no')
    expect(call?.after).toEqual({ outcome: 'done', fr, en: `EN: ${fr}` })
    // Translated, nothing waits; a second call has nothing to do.
    expect(await translateHolding(kit.db, w, english, line.id)).toBe('nothing')
  })

  it('keeps an English a person wrote, through a change of the French, until it is emptied', async () => {
    const line = await lineOf('Elvecland')
    const w = await kit.middle()
    const mine = 'Turnkey shared housing'
    value(await correctHolding(kit.db, w, line.id, { activity: { fr: 'Coliving', en: mine } }))
    expect(await lineOf('Elvecland')).toMatchObject({
      activity: { fr: 'Coliving', en: mine },
      activityEnByHand: true,
    })
    const kept = value(
      await correctHolding(kit.db, w, line.id, { activity: { fr: 'Lieux de vie', en: mine } }),
    )
    expect(kept).toMatchObject({ activity: { fr: 'Lieux de vie', en: mine }, translation: null })
    expect(await translateHolding(kit.db, w, english, line.id)).toBe('nothing')
    // Emptied, the English is the machine's again.
    const back = value(
      await correctHolding(kit.db, w, line.id, { activity: { fr: 'Lieux de vie', en: '  ' } }),
    )
    expect(back).toMatchObject({
      activity: { fr: 'Lieux de vie' },
      activityEnByHand: false,
      translation: 'running',
    })
  })

  it('translates a line added with its French alone; one added with its English keeps it', async () => {
    const [doc] = await kit.db
      .select({ id: t.document.id })
      .from(t.document)
      .where(and(eq(t.document.fundId, QP2020), eq(t.document.category, 'periodic_report')))
    const w = await kit.middle()
    const alone = value(
      await addHolding(kit.db, w, QP2020, {
        name: 'Société A',
        asOf: '2026-06-30',
        sourceDocumentId: doc?.id,
        activity: { fr: 'Logiciels' },
      }),
    )
    expect(alone).toMatchObject({ activityEnByHand: false, translation: 'running' })
    const both = value(
      await addHolding(kit.db, w, QP2020, {
        name: 'Société B',
        asOf: '2026-06-30',
        sourceDocumentId: doc?.id,
        activity: { fr: 'Logiciels', en: 'Software' },
      }),
    )
    expect(both).toMatchObject({ activityEnByHand: true, translation: null })
  })

  it('refuses in the table an English left out that a person would have written', async () => {
    const line = await lineOf('Tanizor')
    await expect(
      kit.db
        .update(t.fundHolding)
        .set({ activity: { fr: 'Recharge' }, activityEnByHand: true })
        .where(eq(t.fundHolding.id, line.id)),
    ).rejects.toThrow()
    await expect(
      kit.db
        .update(t.fundHolding)
        .set({ activity: null, activityEnByHand: true })
        .where(eq(t.fundHolding.id, line.id)),
    ).rejects.toThrow()
    await expect(
      kit.db
        .update(t.fundHolding)
        .set({ activity: { fr: 'Recharge', en: ' ' } })
        .where(eq(t.fundHolding.id, line.id)),
    ).rejects.toThrow()
  })
})

describe('BO-63: an English the machine has not written yet', () => {
  it('gives Claire’s fund tool the French, in English too (#533, 6)', async () => {
    const line = await lineOf('Tanizor')
    value(
      await correctHolding(kit.db, await kit.middle(), line.id, {
        activity: { fr: 'Recharge rapide' },
      }),
    )
    const tool = READ_TOOLS.get_fund
    if (!tool) throw new Error('no get_fund')
    const out = (await tool.run(
      {
        db: kit.db,
        rights: await kit.rights(PEOPLE.client, 'investor'),
        locale: 'en',
        lexicon: async () => [],
      },
      { fund: QP2020 },
    )) as { companies?: { items: { name: string; activity: string | null }[] } }
    const electra = out.companies?.items.find((i) => i.name === 'Tanizor')
    expect(electra?.activity).toBe('Recharge rapide')
    // And her search of the fund's documents finds the line by its French.
    const search = READ_TOOLS.search_fund_documents
    if (!search) throw new Error('no search_fund_documents')
    const found = (await search.run(
      {
        db: kit.db,
        rights: await kit.rights(PEOPLE.client, 'investor'),
        locale: 'en',
        lexicon: async () => [],
      },
      { query: 'recharge', fund: QP2020 },
    )) as { passages?: { text: string }[] }
    expect(
      (found.passages ?? []).some(
        (p) => p.text.startsWith('Tanizor') && p.text.includes(': Recharge rapide'),
      ),
    ).toBe(true)
  })
})

describe('BO-63: the states of « Activité, en anglais »', () => {
  it('runs, then fails after a failed call or five minutes; a retry translates', async () => {
    const line = await lineOf('Vorilore')
    const w = await kit.middle()
    value(await correctHolding(kit.db, w, line.id, { activity: { fr: 'Sécurité du code' } }))
    const row = await lineOf('Vorilore')
    expect((await translationStates(kit.db, [row])).get(row.id)).toBe('running')
    const later = new Date(Date.now() + TRANSLATION_RUNNING_MS + 1000)
    expect((await translationStates(kit.db, [row], later)).get(row.id)).toBe('failed')
    expect(await translateHolding(kit.db, w, broken, row.id)).toBe('failed')
    expect((await translationStates(kit.db, [row])).get(row.id)).toBe('failed')
    expect((await lastCall(row.id))?.after).toEqual({ outcome: 'failed', fr: 'Sécurité du code' })
    const listed = value(
      await fundHoldings(kit.db, await kit.rights(PEOPLE.middle, 'backoffice'), QP2020),
    )
    expect(listed.items.find((i) => i.id === row.id)?.translation).toBe('failed')
    // « Réessayer la traduction ».
    expect(value(await retryTranslation(kit.db, w, english, row.id))).toEqual({
      id: row.id,
      outcome: 'done',
    })
    expect((await lineOf('Vorilore')).activity).toEqual({
      fr: 'Sécurité du code',
      en: 'EN: Sécurité du code',
    })
    expect(refusal(await retryTranslation(kit.db, w, english, row.id))).toMatchObject({
      status: 409,
      current: 'translated',
    })
  })

  it('refuses a retry on an English a person wrote, and for compliance', async () => {
    const line = await lineOf('Elvecland')
    const w = await kit.middle()
    value(await correctHolding(kit.db, w, line.id, { activity: { fr: 'Coliving', en: 'Co' } }))
    expect(refusal(await retryTranslation(kit.db, w, english, line.id))).toMatchObject({
      status: 409,
      current: 'by_hand',
    })
    expect(
      refusal(await retryTranslation(kit.db, await kit.compliance(), english, line.id)),
    ).toEqual({ ok: false, status: 404 })
  })

  it('saves nothing for a French changed while it was translated', async () => {
    const line = await lineOf('Ulaebex')
    const w = await kit.middle()
    value(await correctHolding(kit.db, w, line.id, { activity: { fr: 'Logistique' } }))
    const slow: Translator = {
      async translate(french) {
        await kit.db
          .update(t.fundHolding)
          .set({ activity: { fr: 'Entrepôts' } })
          .where(eq(t.fundHolding.id, line.id))
        return `EN: ${french}`
      },
    }
    expect(await translateHolding(kit.db, w, slow, line.id)).toBe('done')
    expect((await lineOf('Ulaebex')).activity).toEqual({ fr: 'Entrepôts' })
    expect((await lastCall(line.id))?.after).toEqual({ outcome: 'done', fr: 'Logistique' })
  })

  it('keeps an English a person wrote while the machine translated', async () => {
    const line = await lineOf('Tanalore')
    const w = await kit.middle()
    value(await correctHolding(kit.db, w, line.id, { activity: { fr: 'Stockage objet' } }))
    const overtaken: Translator = {
      async translate(french) {
        value(
          await correctHolding(kit.db, w, line.id, {
            activity: { fr: 'Stockage objet', en: 'Object storage' },
          }),
        )
        return `EN: ${french}`
      },
    }
    expect(await translateHolding(kit.db, w, overtaken, line.id)).toBe('done')
    const now = await lineOf('Tanalore')
    expect(now.activity).toEqual({ fr: 'Stockage objet', en: 'Object storage' })
    expect(now.activityEnByHand).toBe(true)
  })

  it('stops at the day’s cap of translations, without calling', async () => {
    const line = await lineOf('Zelouvix')
    const w = await kit.as(PEOPLE.admin, 'backoffice')
    value(await correctHolding(kit.db, w, line.id, { activity: { fr: 'Exosquelettes' } }))
    await setLimit(kit.db, 'demo.translations_per_day', 0)
    try {
      asked.length = 0
      expect(await translateHolding(kit.db, w, english, line.id)).toBe('capped')
      expect(asked).toEqual([])
      expect((await lastCall(line.id))?.after).toEqual({ outcome: 'capped', fr: 'Exosquelettes' })
    } finally {
      await setLimit(kit.db, 'demo.translations_per_day', null)
    }
  })
})

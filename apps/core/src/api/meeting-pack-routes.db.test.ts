import path from 'node:path'
import { MockLanguageModelV4 } from 'ai/test'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../domain/db/schema'
import { memoryStorage } from '../domain/documents/storage'
import { seedId } from '../domain/seed/ids'
import { useChatModel } from './assistant'
import { useLater, useStorage } from './domain'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * PAR-71's routes (#558): 503 with nothing written when no model answers, 202 then the assembly
 * after the answer, the pack and the lists to an adviser of the firm only, the PDF and the
 * sharing once read.
 */
let kit: RouteKit
let julien: string
let lormel: string
const CLIENT = seedId('holder', 'client-1')
const FIRM = seedId('organisation', 'firm-helianthe')
const SANTERRE = seedId('household', `${FIRM}:santerre`)
const OLIVIER = seedId('holder', 'client-olivier-santerre')
const tasks: (() => Promise<void>)[] = []

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}
const model = () =>
  new MockLanguageModelV4({
    doGenerate: async (options) => {
      const prompt = JSON.stringify(options.prompt)
      const keys = [...prompt.matchAll(/- key ([a-z_]+(?::[0-9a-f-]+)?),/g)].map((m) => m[1])
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              sections: keys.map((key) => ({ key, text: `Texte ${key}.` })),
              note: 'Mot.',
            }),
          },
        ],
        finishReason: { unified: 'stop', raw: undefined },
        usage,
        warnings: [],
      }
    },
  })

const P = '[audience]/meeting-packs'
const partner = { audience: 'partner' }

beforeAll(async () => {
  kit = await openRoutes()
  useStorage(memoryStorage())
  useLater((task) => {
    tasks.push(task)
  })
  julien = await kit.signIn('cgp-conseillere', 'partner')
  lormel = await kit.signIn('cgp-lormel', 'partner')
}, 240_000)
afterAll(async () => {
  useChatModel(undefined)
  useStorage(undefined)
  useLater(undefined)
  await kit?.close()
})

/** The PDF's route, read as the portal reads it: bytes, not JSON. */
async function pdfOf(token: string, id: string) {
  const module = (await import(
    /* @vite-ignore */ path.join(
      import.meta.dirname,
      '../app/v1/[audience]/meeting-packs/[id]/pdf/route.ts',
    )
  )) as { GET: (r: Request, c: unknown) => Promise<Response> }
  const response = await module.GET(
    new Request(`http://core.test/v1/partner/meeting-packs/${id}/pdf`, {
      headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '198.51.100.7' },
    }),
    { params: Promise.resolve({ audience: 'partner', id }) },
  )
  return {
    status: response.status,
    type: response.headers.get('content-type'),
    head: Buffer.from(await response.arrayBuffer())
      .subarray(0, 5)
      .toString(),
  }
}

const drain = async () => {
  for (const task of tasks.splice(0)) await task()
}

describe('PAR-71’s routes', () => {
  it('answers 503 and writes nothing while no model answers', async () => {
    useChatModel(null)
    const before = await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)
    const asked = await kit.call('POST', P, partner, {
      token: julien,
      body: { holderId: CLIENT, purpose: 'annual_review' },
    })
    expect([asked.status, asked.body]).toEqual([503, { error: 'assistant_unavailable' }])
    expect(await kit.db.select({ id: t.meetingPack.id }).from(t.meetingPack)).toEqual(before)
    expect(tasks.length).toBe(0)
  })

  it('prepares, assembles after the answer, reads, validates, exports and shares a pack', async () => {
    useChatModel(model())
    const asked = await kit.call('POST', P, partner, {
      token: julien,
      body: { holderId: CLIENT, purpose: 'annual_review' },
    })
    expect(asked.status).toBe(202)
    const id = asked.body.id as string
    const running = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    expect([running.status, running.body.assembly]).toEqual([200, 'running'])
    await drain()
    const read = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    expect(read.body.assembly).toBe('done')
    expect(read.body.note).toBe('Mot.')
    const sections = read.body.sections as { key: string; kept: boolean; text: string | null }[]
    expect(sections.find((s) => s.key === 'portfolio')?.text).toBe('Texte portfolio.')
    // The preview's blocks: what the PDF prints of the section, key figures then the table.
    const figures = (read.body.sections as { key: string; figures: { kind: string }[] }[]).find(
      (s) => s.key === 'portfolio',
    )?.figures
    expect(figures?.map((b) => b.kind)).toEqual(['figures', 'table'])
    // The cover and page 2's head as the PDF prints them: the adviser, the firm, its status.
    const cover = read.body.cover as { adviser: string[]; status: string[]; footer: string[] }
    const head = read.body.head as { title: string; by: string }
    expect([cover.adviser[0], cover.adviser[1], cover.status.length > 0]).toEqual([
      'Julien Abadie',
      'Conseiller, Hélianthe Patrimoine',
      true,
    ])
    expect(cover.footer.some((line) => line.startsWith('Démonstration.'))).toBe(true)
    expect(head.by.includes('Julien Abadie')).toBe(true)

    // « Régénérer » while no model answers: 503, and the pack as it was.
    useChatModel(null)
    const gone = await kit.call('POST', `${P}/[id]/assemble`, { ...partner, id }, { token: julien })
    expect([gone.status, gone.body]).toEqual([503, { error: 'assistant_unavailable' }])
    expect(tasks.length).toBe(0)
    const still = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    expect([still.body.assembly, still.body.version]).toEqual(['done', read.body.version])
    useChatModel(model())

    // Another firm's adviser finds nothing, by the pack or by its client.
    for (const [method, path, params] of [
      ['GET', `${P}/[id]`, { ...partner, id }],
      ['POST', `${P}/[id]/assemble`, { ...partner, id }],
      ['GET', `${P}/[id]/pdf`, { ...partner, id }],
      ['POST', `${P}/[id]/share`, { ...partner, id }],
      ['GET', '[audience]/clients/[id]/meeting-packs', { ...partner, id: CLIENT }],
      ['GET', '[audience]/households/[id]/meeting-packs', { ...partner, id: SANTERRE }],
    ] as const) {
      const r = await kit.call(method, path, params, {
        token: lormel,
        ...(method === 'POST' ? { body: {} } : {}),
      })
      expect(r.status, path).toBe(404)
    }

    const edited = await kit.call(
      'PATCH',
      `${P}/[id]`,
      { ...partner, id },
      {
        token: julien,
        body: { sections: sections.map((s) => ({ key: s.key, kept: s.kept })), note: 'Mon mot.' },
      },
    )
    expect(edited.status).toBe(200)
    const early = await kit.call('GET', `${P}/[id]/pdf`, { ...partner, id }, { token: julien })
    expect([early.status, early.body]).toEqual([409, { error: 'gate', gate: 'not_validated' }])
    // « J'ai relu » ticks the version read: an older one is refused.
    const stale = await kit.call(
      'POST',
      `${P}/[id]/validate`,
      { ...partner, id },
      { token: julien, body: { validated: true, version: read.body.version } },
    )
    expect([stale.status, stale.body]).toEqual([409, { error: 'gate', gate: 'changed' }])
    const seen = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    const validated = await kit.call(
      'POST',
      `${P}/[id]/validate`,
      { ...partner, id },
      { token: julien, body: { validated: true, version: seen.body.version } },
    )
    expect(validated.status).toBe(200)
    expect(await pdfOf(julien, id)).toEqual({
      status: 200,
      type: 'application/pdf',
      head: '%PDF-',
    })
    const exported = await kit.db
      .select({ id: t.timelineEvent.id })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'meeting_pack.exported'))
    expect(exported.length).toBe(1)

    const shared = await kit.call(
      'POST',
      `${P}/[id]/share`,
      { ...partner, id },
      { token: julien, body: {} },
    )
    expect(shared.status).toBe(200)
    expect(shared.body.documents).toEqual([
      { holderId: CLIENT, name: 'Camille Vasseur', documentId: expect.any(String) },
    ])
    const listed = await kit.call(
      'GET',
      '[audience]/clients/[id]/meeting-packs',
      { ...partner, id: CLIENT },
      { token: julien },
    )
    expect((listed.body as unknown as { id: string }[]).map((l) => l.id)).toEqual([id])

    // « Le rendez-vous » changed (D2 v164, state 3): the PDF waits for « Régénérer »; who it is
    // for never changes.
    const fixed = await kit.call(
      'PATCH',
      `${P}/[id]`,
      { ...partner, id },
      { token: julien, body: { householdId: SANTERRE } },
    )
    expect(fixed.status).toBe(400)
    const moved = await kit.call(
      'PATCH',
      `${P}/[id]`,
      { ...partner, id },
      { token: julien, body: { purpose: 'file_update' } },
    )
    expect(moved.status).toBe(200)
    const waiting = await kit.call('GET', `${P}/[id]/pdf`, { ...partner, id }, { token: julien })
    expect([waiting.status, waiting.body]).toEqual([
      409,
      { error: 'gate', gate: 'needs_regeneration' },
    ])

    // « Régénérer »: 202, then 409 while it runs.
    const again = await kit.call(
      'POST',
      `${P}/[id]/assemble`,
      { ...partner, id },
      { token: julien },
    )
    expect(again.status).toBe(202)
    const twice = await kit.call(
      'POST',
      `${P}/[id]/assemble`,
      { ...partner, id },
      { token: julien },
    )
    expect([twice.status, twice.body]).toEqual([409, { error: 'gate', gate: 'assembling' }])
    await drain()
    const after = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    expect([
      after.body.assembly,
      after.body.regenerated,
      after.body.note,
      after.body.purpose,
      after.body.needsRegeneration,
    ]).toEqual(['done', true, 'Mon mot.', 'file_update', false])
  })
  it('dates the meeting, and records the review from the pack, which follows it (D2 v182)', async () => {
    useChatModel(model())
    const asked = await kit.call('POST', P, partner, {
      token: julien,
      body: { holderId: CLIENT, purpose: 'annual_review' },
    })
    const id = asked.body.id as string
    await drain()
    const dated = await kit.call(
      'PATCH',
      `${P}/[id]`,
      { ...partner, id },
      { token: julien, body: { meetingOn: '2026-11-20' } },
    )
    expect([dated.status, dated.body]).toEqual([200, { id, reviewOn: null }])
    const seen = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    expect([seen.body.meetingOn, seen.body.review]).toEqual(['2026-11-20', null])
    await kit.call(
      'POST',
      `${P}/[id]/validate`,
      { ...partner, id },
      { token: julien, body: { validated: true, version: seen.body.version } },
    )
    const shared = await kit.call(
      'POST',
      `${P}/[id]/share`,
      { ...partner, id },
      { token: julien, body: {} },
    )
    const householdId = (shared.body.review as { householdId: string }).householdId
    const recorded = await kit.call(
      'PUT',
      '[audience]/households/[id]/reviews',
      { ...partner, id: householdId },
      {
        token: julien,
        body: {
          personIds: [seedId('person', 'client-1')],
          reviewedOn: '2026-11-20',
          outcome: 'done',
          channel: 'meeting',
          meetingPackId: id,
        },
      },
    )
    expect(recorded.status).toBe(200)
    const moved = await kit.call(
      'PATCH',
      `${P}/[id]`,
      { ...partner, id },
      { token: julien, body: { meetingOn: '2026-11-21' } },
    )
    expect(moved.body).toEqual({ id, reviewOn: '2026-11-21' })
    const after = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    expect(after.body.review).toEqual({ on: '2026-11-21', follows: true })
  })

  it('shares a household’s pack with the members the adviser chooses, none by default', async () => {
    useChatModel(model())
    const asked = await kit.call('POST', P, partner, {
      token: julien,
      body: { householdId: SANTERRE, purpose: 'annual_review' },
    })
    expect(asked.status).toBe(202)
    const id = asked.body.id as string
    await drain()
    const read = await kit.call('GET', `${P}/[id]`, { ...partner, id }, { token: julien })
    const members = (read.body.share as { members: { holderId: string | null }[] }).members
    expect(members.some((m) => m.holderId === OLIVIER)).toBe(true)
    const ticked = await kit.call(
      'POST',
      `${P}/[id]/validate`,
      { ...partner, id },
      { token: julien, body: { validated: true, version: read.body.version } },
    )
    expect(ticked.status).toBe(200)
    const share = (body: Record<string, unknown>) =>
      kit.call('POST', `${P}/[id]/share`, { ...partner, id }, { token: julien, body })
    const none = await share({})
    expect([none.status, none.body.fields]).toEqual([400, { holderIds: 'recipients_required' }])
    const chosen = await share({ holderIds: [OLIVIER] })
    expect(chosen.status).toBe(200)
    expect((chosen.body.documents as { holderId: string }[]).map((d) => d.holderId)).toEqual([
      OLIVIER,
    ])
  })
})

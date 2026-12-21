import type { ReactElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { texts } from '@/lib/text'

vi.mock('@/lib/core', () => ({
  api: {
    fileChoices: async () => ({
      bands: { income: [], netWealth: [], financialAssets: [], debtService: [] },
      sectors: [],
    }),
  },
}))
vi.mock('@/lib/file-context', () => ({
  loadFileStep: async () => ({ flow: 'direct', file: { id: 'f-1', blocks: [] }, owner: null }),
}))
vi.mock('@/lib/text', async (load) => {
  const real = await load<typeof import('@/lib/text')>()
  return { ...real, sayer: async () => real.texts('fr') }
})
vi.mock('@/components/file/actions', () => ({ saveBlock: vi.fn() }))
vi.mock('@/components/file/situation', () => ({ Situation: () => null }))

const { SituationStep } = await import('./situation-step')
const x = texts('fr')
const keptOf = async (props: Parameters<typeof SituationStep>[0]) =>
  ((await SituationStep(props)) as ReactElement<{ kept?: Record<string, unknown> }>).props.kept

describe('INV-43 in an update she opened (#974, #1003)', () => {
  it('reads « Enregistré à … » the day of her save, until its review comes', async () => {
    expect(await keptOf({ inline: true, keptSince: '2026-12-01' })).toEqual({
      since: '2026-12-01',
      at: x.say('inv.update.open.kept.at'),
      on: x.say('inv.update.open.kept.on'),
      act: undefined,
    })
  })

  it('its review come: the day alone, « elle compte pour la revue », the act beside (D1 suite v19)', async () => {
    const act = 'Annuler mes changements'
    expect(await keptOf({ inline: true, keptSince: '2026-12-01', review: { act } })).toEqual({
      since: '2026-12-01',
      at: undefined,
      on: x.say('inv.update.open.review.kept.on'),
      act,
    })
  })

  it('outside an update, nothing kept', async () => {
    expect(await keptOf({ inline: true })).toBeUndefined()
  })
})

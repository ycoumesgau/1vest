import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// The copilot's draft taken up or dismissed in BO-41's and BO-21's « Historique » (D3 v149
// `BO-46-copilote-etats`, state 9; #555): the draft's subject, never its words, and its copilot as
// the source. `core` stood in for.
const core = vi.hoisted(() => ({
  bo: { timeline: vi.fn(), fileTimeline: vi.fn() },
}))
vi.mock('../../../../lib/core', () => core)
vi.mock('@1vest/portal/server', () => ({ callCore: vi.fn(), caller: vi.fn() }))

const { formatsOf } = await import('../../../../lib/formats')
const { History } = await import('./tabs')

const w = {
  ...formatsOf('fr'),
  me: { user: { id: 'u-isabelle' }, staffRoles: ['compliance'] },
} as unknown as Parameters<typeof History>[0]['w']
const names = new Map([
  ['u-isabelle', { name: 'Isabelle Kerjean', role: 'compliance' }],
  ['u-sarah', { name: 'Sarah Benali', role: 'middle_office' }],
])
const line = (action: string, after: Record<string, unknown> | null, extra = {}) => ({
  id: action,
  action,
  actorUserId: 'u-isabelle',
  actorName: 'Isabelle Kerjean',
  onBehalfOfHolderId: null,
  source: action.endsWith('accepted') ? 'ai_proposal_accepted' : 'in_app',
  before: null,
  after,
  reason: null,
  occurredAt: '2026-11-12T10:12:00Z',
  ...extra,
})
const draft = { tool: 'draft_request', proposalId: 'p1' }
const rows = async (lines: unknown[], file = true) => {
  core.bo.fileTimeline.mockResolvedValue(lines)
  core.bo.timeline.mockResolvedValue(lines)
  const html = renderToStaticMarkup(
    (await History({ id: 'x', w, names, file })) as Parameters<typeof renderToStaticMarkup>[0],
  )
  return [...html.matchAll(/<tr>(.*?)<\/tr>/g)].slice(1).map((m) =>
    [...(m[1] ?? '').matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) =>
      (c[1] ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[\s ]+/g, ' ')
        .trim(),
    ),
  )
}

describe('the copilot’s lines in a history (D3 v149, 9)', () => {
  it('a piece: « … écarté : demande sur « Justificatif de domicile » », by its copilot', async () => {
    const [row] = await rows([
      line('copilot.suggestion_dismissed', {
        ...draft,
        subject: { kind: 'piece', piece: 'proof_of_address' },
      }),
    ])
    expect(row?.[1]).toBe('Brouillon du copilote écarté : demande sur « Justificatif de domicile »')
    expect(row?.[3]).toBe('Copilote conformité')
  })

  it('a control line on an order, taken up by the middle office’s copilot', async () => {
    const [row] = await rows(
      [
        line(
          'copilot.suggestion_accepted',
          { ...draft, subject: { kind: 'line', line: 1 } },
          { actorUserId: 'u-sarah', actorName: 'Sarah Benali' },
        ),
      ],
      false,
    )
    expect(row?.[1]).toBe(
      'Brouillon du copilote repris : demande sur « Montant au moins égal au minimum de la part »',
    )
    expect(row?.[3]).toBe('Copilote middle office')
  })

  it('a free subject, kept by its kind only, names no subject', async () => {
    const [row] = await rows([
      line('copilot.suggestion_dismissed', { ...draft, subject: { kind: 'free' } }),
    ])
    expect(row?.[1]).toBe('Brouillon du copilote écarté')
    expect(row?.[3]).toBe('Copilote conformité')
  })

  it('a line logged before the subject was kept reads as before', async () => {
    const [accepted, dismissed] = await rows([
      line('copilot.suggestion_accepted', draft),
      line('copilot.suggestion_dismissed', draft),
    ])
    expect(accepted?.[1]).toBe('Brouillon du copilote repris')
    // As every accepted proposal's line.
    expect(accepted?.[3]).toBe('Lecture automatique, gardée telle quelle')
    expect(dismissed?.[1]).toBe('Brouillon du copilote écarté')
    // As every `in_app` line.
    expect(dismissed?.[3]).toBe('Portail')
  })
})

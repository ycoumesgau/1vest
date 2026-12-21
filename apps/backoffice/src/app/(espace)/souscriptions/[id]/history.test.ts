import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The two histories with a piece received (D3 v136, answer 5), `core` stood in for: BO-21's
// order, BO-41's file, and BO-31's record, which reads the lines of both and says it once.
const core = vi.hoisted(() => ({
  bo: { timeline: vi.fn(), fileTimeline: vi.fn() },
}))
const portal = vi.hoisted(() => ({ callCore: vi.fn(), caller: vi.fn(async () => ({})) }))
vi.mock('../../../../lib/core', () => core)
vi.mock('@1vest/portal/server', () => portal)

const { formatsOf } = await import('../../../../lib/formats')
const { History } = await import('./tabs')
const { RecordHistory } = await import('../../investisseurs/[id]/parts')

const w = {
  ...formatsOf('fr'),
  me: { user: { id: 'u-sarah' }, staffRoles: ['middle_office'] },
} as unknown as Parameters<typeof History>[0]['w']
const names = new Map([['u-sarah', { name: 'Sarah Benali', role: 'middle_office' }]])
const received = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  action: 'document.received',
  actorUserId: 'u-sarah',
  actorName: 'Sarah Benali',
  onBehalfOfHolderId: null,
  source: 'post',
  before: null,
  after: {
    documentId: 'd1',
    title: 'Lettre du 10/11/2026',
    category: 'correspondence',
    source: 'post',
    receivedAt: '2026-11-12',
  },
  reason: 'Lettre de la cliente.',
  occurredAt: '2026-12-01T09:05:00Z',
  ...extra,
})
const html = async (node: Promise<unknown>) =>
  renderToStaticMarkup((await node) as Parameters<typeof renderToStaticMarkup>[0])
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t\n]+/g, ' ')
const count = (text: string, part: string) => text.split(part).length - 1

beforeEach(() => {
  core.bo.timeline.mockResolvedValue([received('l1')])
  core.bo.fileTimeline.mockResolvedValue([received('l2')])
})

describe('a piece received in the histories', () => {
  it('BO-21: its title, its day, the reason quoted, the entries’ source', async () => {
    const text = await html(History({ id: 's1', w, names }))
    expect([
      text.includes('Document ajouté : Lettre du 10/11/2026'),
      text.includes('Courrier reçu le 12/11/2026. Motif : « Lettre de la cliente. »'),
      text.includes('Correspondance.'),
      text.includes('Back-office, reçu par courrier'),
    ]).toEqual([true, true, false, true])
  })

  it('BO-41: a file’s history names the category', async () => {
    const text = await html(History({ id: 'f1', w, names, file: true }))
    expect(text.includes('Correspondance. Courrier reçu le 12/11/2026.')).toBe(true)
  })

  it('BO-31: once, the file’s, with the category and the entries’ source', async () => {
    portal.callCore.mockResolvedValue({
      status: 200,
      json: async () => ({
        items: [
          received('l1', {
            subject: {
              type: 'subscription',
              id: 's1',
              reference: 'SOUS-1',
              fund: { id: 'f', name: 'VCE 3', shortName: 'VCE 3' },
              shareClass: null,
            },
          }),
          received('l2', { subject: { type: 'investor_file', id: 'f1', version: 1 } }),
        ],
        next: null,
      }),
    })
    const text = await html(
      Promise.resolve(
        createElement(
          'div',
          null,
          await RecordHistory({ id: 'h1', w, names, compliance: false, she: true }),
        ),
      ),
    )
    expect([
      count(text, 'Document ajouté : Lettre du 10/11/2026'),
      text.includes('Correspondance. Courrier reçu le 12/11/2026.'),
      text.includes('Back-office, reçu par courrier'),
      text.includes('1 événement'),
    ]).toEqual([1, true, true, true])
  })
})

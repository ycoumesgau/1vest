import { describe, expect, it, vi } from 'vitest'

const core = vi.hoisted(() => ({
  bo: {},
  fileOf: vi.fn(),
  funds: vi.fn(),
  holderName: vi.fn(() => 'Camille Laurent'),
  holderOf: vi.fn(async () => ({ id: 'h1' })),
  subscriptionOf: vi.fn(),
}))
vi.mock('./core', () => core)
vi.mock('@1vest/portal/server', () => ({ core: {} }))

const { taskSubject } = await import('./subjects')

const w = { say: (key: string) => key, date: (d: string) => d } as never

describe('a task’s subject in a queue', () => {
  // A file sent (J2, J3) or updated (J10) opens a `review_file` task with no order: BO-40's
  // « Ouvrir » leads to the file, where the guide points (`QUEUE` in core's `steps.ts`).
  it('opens a file’s review from its task with no order', async () => {
    core.fileOf.mockResolvedValue({ id: 'f1', holderId: 'h1', status: 'in_review', screening: [] })
    const task = { id: 't1', kind: 'review_file', investorFileId: 'f1', subscriptionId: null }
    expect((await taskSubject(task as never, w)).href).toBe('/conformite/dossiers/f1')
  })

  // D3 v219 `BO-42-signalement-etats` state 1: « Vérifier un signalement du registre » leads to
  // BO-42, its subject the lines and who reported them.
  it('opens BO-42 from a report’s task, with the lines and who reported them', async () => {
    const report = (state: string, by: string) => ({
      state,
      lines: ['share_capital'],
      by: { id: 'u', name: by, role: 'preparer' },
    })
    core.fileOf.mockResolvedValue({
      id: 'f1',
      holderId: 'h1',
      status: 'in_review',
      screening: [],
      registryReports: [report('retained', 'Hugues Montclar'), report('open', 'Paul Estève')],
    })
    const say = (key: string, v?: Record<string, string>) =>
      v ? `${key} ${JSON.stringify(v)}` : key
    const task = {
      id: 't1',
      kind: 'check_registry_report',
      investorFileId: 'f1',
      subscriptionId: null,
    }
    const line = await taskSubject(task as never, { ...(w as object), say } as never)
    expect(line.href).toBe('/conformite/entites/f1')
    // The open report only (`reportTaskLine`, its own test).
    expect(line.detail).toContain('bo.reg.report.line.share_capital')
    expect(line.detail?.includes('Hugues Montclar')).toBe(false)
    // A report on a person's card names the card (D3 v221).
    core.fileOf.mockResolvedValue({
      id: 'f1',
      holderId: 'h1',
      status: 'in_review',
      screening: [],
      registryReports: [
        {
          ...report('open', 'Paul Estève'),
          lines: [],
          person: { id: 'p', name: 'Hugues Montclar', info: 'identity', field: 'birth_date' },
        },
      ],
    })
    const person = await taskSubject(task as never, { ...(w as object), say } as never)
    expect(person.detail).toContain('bo.pr.task.cards.one')
    expect(person.detail).toContain('Hugues Montclar')
  })
  // D3 v210 `BO-42-dispense-etats` state 1: the waiver's piece, who asked it, and BO-41's
  // « Pièces » with the first waiver waiting chosen; two waiting are counted.
  it('opens the first waiver waiting from its task, its piece and who asked it in the subject', async () => {
    const waiver = (id: string, status = 'waiver_requested') => ({
      id,
      kind: 'shareholders_agreement',
      status,
      waiver: {
        asked: { at: '2026-11-05', by: 'Paul Estève', byId: 'p', text: 'x' },
        refused: null,
      },
    })
    const file = (requirements: unknown[]) => ({
      id: 'f1',
      holderId: 'h1',
      status: 'draft',
      screening: [],
      requirements,
    })
    const task = {
      id: 't3',
      kind: 'decide_waiver_request',
      investorFileId: 'f1',
      subscriptionId: 's1',
    }
    core.fileOf.mockResolvedValue(file([waiver('a', 'accepted'), waiver('r1')]))
    expect(await taskSubject(task as never, w)).toMatchObject({
      detail: 'bo.waiver.task.one',
      href: '/conformite/dossiers/f1?onglet=pieces&piece=r1',
    })
    core.fileOf.mockResolvedValue(file([waiver('r1'), waiver('r2')]))
    expect((await taskSubject(task as never, w)).detail).toBe('bo.waiver.task.many')
  })
})

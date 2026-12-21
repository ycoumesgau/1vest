import { describe, expect, it, vi } from 'vitest'
import { formatsOf } from '../../../lib/formats'
import type { Words } from '../../../lib/say'

// `core`'s reads stood in for: the work queue's family is held, no e-mail is waiting.
vi.mock('../../../lib/core', () => ({
  bo: {
    parameters: async () => [
      { key: 'work.task_delays', value: {}, updatedAt: '', updatedBy: null },
    ],
    counts: async () => ({ sections: {} }),
  },
}))

const { adminTabs, isAdmin } = await import('./tabs')

const as = (...staffRoles: string[]) =>
  ({ ...formatsOf('fr'), me: { staffRoles } }) as unknown as Words

const hrefs = async (w: Words) => (await adminTabs(w, 'demo')).map((t) => t.href)

describe('the tabs of « Administration »', () => {
  it('give « Vue d’ensemble » and « Utilisateurs et rôles » to the administrator only', async () => {
    expect(isAdmin(as('admin'))).toBe(true)
    expect((await hrefs(as('admin'))).slice(0, 2)).toEqual([
      '/administration',
      '/administration/utilisateurs-et-roles',
    ])
    for (const role of ['compliance', 'middle_office', 'sales']) {
      const shown = await hrefs(as(role))
      expect([
        role,
        isAdmin(as(role)),
        shown.includes('/administration'),
        shown.includes('/administration/utilisateurs-et-roles'),
      ]).toEqual([role, false, false, false])
    }
  })
})

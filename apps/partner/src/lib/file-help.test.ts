import { describe, expect, it } from 'vitest'
import { fileHelp, householdHelpItem } from './file-help'

/** #897, D2 v197 PAR-avant-clic 2 c: « Aider à mettre à jour » by the file's status. */
describe('fileHelp', () => {
  it('offers help where the adviser’s entries are taken', () => {
    for (const s of ['draft', 'info_requested', 'update_due', 'restricted'])
      expect(fileHelp('h', s, null)?.kind).toBe('help')
  })

  it('offers nothing on a file 1vest refused, which no longer changes (D2 v202, #1057)', () => {
    expect(fileHelp('h', 'rejected', null)).toBe(null)
  })

  it('offers « Voir l’envoi » once sent to the client to confirm', () => {
    expect(fileHelp('h', 'update_due', { sentToHolderAt: '2026-12-01T09:00:00Z' })?.kind).toBe(
      'view',
    )
  })

  it('says since when while 1vest holds the file, with no button', () => {
    for (const s of ['submitted', 'in_review'])
      expect(fileHelp('h', s, { submittedAt: '2026-12-01T09:00:00Z' })).toEqual({
        kind: 'review',
        since: '2026-12-01T09:00:00Z',
      })
  })

  it('offers nothing on an approved file, nor without a file', () => {
    expect(fileHelp('h', 'approved', null)).toBe(null)
    expect(fileHelp('h', null, null)).toBe(null)
  })
})

describe('householdHelpItem (D2 v197 2 b)', () => {
  const file = (status: string, extra: Record<string, unknown> = {}) => ({
    id: 'f',
    status,
    nextReviewAt: '2027-04-14',
    dueOn: null,
    due: null,
    overdue: false,
    ...extra,
  })
  const who = { holderId: 'h', name: 'Olivier Santerre' }

  it('greys a file in 1vest’s hands, with since when', () => {
    const item = householdHelpItem(
      who,
      file('in_review', { submittedAt: '2026-12-01T09:00:00Z' }),
      'none',
      'fr',
    )
    expect(item.disabled).toBe(true)
    expect(item.meta).toBe('En revue chez 1vest depuis le 01/12/2026')
  })

  it('greys an approved file with nothing due, with its next review', () => {
    const item = householdHelpItem(who, file('approved'), 'none', 'fr')
    expect(item.disabled).toBe(true)
    expect(item.meta).toBe('Rien à mettre à jour · revue le 14/04/2027')
  })

  it('opens a file due, as before', () => {
    const item = householdHelpItem(
      who,
      file('update_due', { dueOn: '2026-10-02', overdue: true }),
      'overdue',
      'fr',
    )
    expect(item.disabled ?? false).toBe(false)
    expect(item.href).toBe('/clients/h/remplir/identite')
  })
})

import { describe, expect, it } from 'vitest'
import { formatsOf } from '../../../../../lib/formats'
import { decisionGate } from './decision-gate'

/**
 * BO-41's decision closed by the screening (D3 v187 `BO-44-direct-etats` state 4): which banner,
 * its words, and where it leads.
 */
const w = formatsOf('fr')
type File = Parameters<typeof decisionGate>[0]
type Line = Parameters<typeof decisionGate>[1][number]
const file = (screeningOwed: File['screeningOwed'] = null): File => ({
  id: 'f',
  holderId: 'h',
  screeningOwed,
})
const match = (over: Partial<Line> = {}): Line => ({
  runId: 'r',
  provider: 'opensanctions',
  trigger: 'manual',
  ranAt: '2026-11-12T10:00:00.000Z',
  personId: 'p',
  organisationId: null,
  hitId: 'x1',
  name: 'Bastien MONTCLAR',
  scoreBp: 8800,
  topics: ['role.pep'],
  decision: 'pending',
  reason: null,
  decidedAt: null,
  subjectName: 'Bastien Montclar',
  ...over,
})
const RELAUNCH = '/conformite/criblage?relancer=1&titulaire=h'
const added = {
  at: '2026-11-12T10:00:00.000Z',
  reason: 'added' as const,
  since: '2026-11-03T09:00:00.000Z',
  people: [{ personId: 'p', name: 'Bastien Montclar', roles: ['beneficial_owner'] }],
}
const gate = (f: File, pending: Line[], error?: string) =>
  decisionGate(f, pending, 'Corbélie Participations SAS', error, w)

describe('BO-41’s decision closed by the screening', () => {
  it('closes it first for a screening owed, before a match, and leads to « Relancer »', () => {
    const { banner } = gate(file(added), [match()])
    expect(banner).toEqual({
      kind: 'lock',
      title: 'Refaire d’abord le criblage',
      text: 'Une personne a été ajoutée au dossier après le dernier criblage. La décision s’ouvre une fois le dossier criblé de nouveau.',
      step: { href: RELAUNCH, label: 'Relancer un criblage' },
    })
  })

  it('leads to « Relancer » for a ceiling reached too, never to BO-44 alone', () => {
    const quota = gate(file({ at: '2026-11-12T15:12:00.000Z', reason: 'quota' }), [])
    expect([quota.banner?.text, quota.banner?.step.href]).toEqual([
      'Le dernier criblage n’a pas abouti. La décision s’ouvre une fois le dossier criblé de nouveau.',
      RELAUNCH,
    ])
  })

  it('names the person the match is on, not the entity, and leads to BO-43', () => {
    const { banner } = gate(file(), [match()])
    expect(banner).toEqual({
      kind: 'lock',
      title: 'Traiter d’abord la correspondance possible',
      text: 'Le criblage du 12/11/2026 a relevé une correspondance possible sur Bastien Montclar. La décision s’ouvre une fois la correspondance écartée ou confirmée.',
      step: { href: '/conformite/correspondances/x1?dossier=f', label: 'Revoir la correspondance' },
    })
    // A line with no subject's name (an older `core`) says the holder's.
    expect(gate(file(), [match({ subjectName: null })]).banner?.text).toContain(
      'sur Corbélie Participations SAS.',
    )
  })

  it('says the server’s refusal with the error banner, and leads to what to do first', () => {
    const hits = gate(file(), [match()], 'invalid.screening.hits_pending')
    expect([hits.refused, hits.banner?.kind, hits.banner?.step.href]).toEqual([
      'hits_pending',
      'error',
      '/conformite/correspondances/x1?dossier=f',
    ])
    expect(hits.banner?.text).toBe(
      'Un criblage est arrivé pendant que vous décidiez : il a relevé une correspondance possible sur Bastien Montclar. La décision est fermée jusqu’à ce qu’elle soit traitée ; votre choix est gardé.',
    )
    const owed = gate(file(added), [], 'invalid.screening.not_screened')
    expect([owed.banner?.kind, owed.banner?.step.href, owed.banner?.text]).toEqual([
      'error',
      RELAUNCH,
      'Une personne a été ajoutée au dossier pendant que vous décidiez. La décision est fermée jusqu’à ce que le dossier soit criblé de nouveau ; votre choix est gardé.',
    ])
  })

  it('has no banner of its own when nothing of the screening waits', () => {
    const open = gate(file(), [], 'invalid.requirements.open')
    expect([open.banner, open.refused, open.owed]).toEqual([null, null, null])
  })

  it('closes it for the registers’ open points after the screening, and leads to BO-42', () => {
    const registers = { open: 2 } as NonNullable<File['registers']>
    const withPoints = { ...file(), registers }
    const lock = gate(withPoints, [])
    expect([lock.banner?.kind, lock.banner?.text, lock.step.href]).toEqual([
      'lock',
      'Il reste 2 écarts des registres à clore avant la décision.',
      '/conformite/entites/f',
    ])
    // A screening owed comes first.
    expect(gate({ ...withPoints, screeningOwed: added }, []).step.href).toBe(RELAUNCH)
    const refused = gate(
      { ...file(), registers: { ...registers, open: 0 } },
      [],
      'invalid.register.gaps_open',
    )
    expect([refused.banner?.kind, refused.refused, refused.step.href]).toEqual([
      'error',
      'gaps_open',
      '/conformite/entites/f',
    ])
  })

  // D3 v220 `BO-42-registres-points-etats` (#1085): a report is never called a gap.
  describe('with reports of the register', () => {
    const report = (state: 'open' | 'corrected' | 'retained', lines = ['share_capital']) =>
      ({ state, lines, at: '2026-11-10T15:40:00.000Z' }) as NonNullable<
        File['registryReports']
      >[number]
    const gaps = (open: number) => ({ open }) as NonNullable<File['registers']>
    const at = (f: Partial<File>, error?: string) => gate({ ...file(), ...f }, [], error)

    it('locks it for one report, with its lines and day, and leads to BO-42', () => {
      const { banner } = at({ registryReports: [report('open'), report('retained')] })
      expect(banner).toEqual({
        kind: 'lock',
        title: 'Traiter d’abord le signalement du registre',
        text: 'L’équipe a signalé une erreur du registre (capital) le 10/11/2026. La décision s’ouvre une fois le signalement clos : ligne corrigée, ou registre retenu.',
        step: { href: '/conformite/entites/f', label: 'Voir les registres' },
      })
    })

    it('counts several reports, and gaps and reports together, by kind', () => {
      const two = at({ registryReports: [report('open'), report('open')] }).banner
      expect([two?.title, two?.text]).toEqual([
        'Traiter d’abord les signalements du registre',
        'Il reste 2 signalements du registre à clore.',
      ])
      const both = at({ registers: gaps(1), registryReports: [report('open')] }).banner
      expect([both?.title, both?.text]).toEqual([
        'Clore d’abord les points des registres',
        'Il reste 1 écart et 1 signalement du registre à clore. La décision s’ouvre une fois tous les points clos.',
      ])
      // Gaps alone keep v187's banner; closed reports count for nothing.
      const gapsOnly = at({ registers: gaps(2), registryReports: [report('corrected')] }).banner
      expect(gapsOnly?.text).toBe('Il reste 2 écarts des registres à clore avant la décision.')
      expect(at({ registryReports: [report('corrected')] }).banner).toBeNull()
      // A report on a link is block 1's (D3 v232 2): never a point of the registers here.
      const link = { ...report('open', []), link: { id: 'l', inexact: ['percent'], page: null } }
      expect(at({ registryReports: [link as never] }).banner).toBeNull()
    })

    it('says core’s refusal by kind, the choice kept', () => {
      const refused = (f: Partial<File>) => at(f, 'invalid.register.gaps_open').banner?.text
      expect(refused({ registryReports: [report('open')] })).toBe(
        'L’équipe a signalé une erreur du registre pendant que vous décidiez. La décision est fermée jusqu’à ce que le signalement soit clos ; votre choix est gardé.',
      )
      expect(refused({ registryReports: [report('open'), report('open')] })).toBe(
        'Il reste 2 signalements du registre à clore.',
      )
      expect(
        refused({ registers: gaps(2), registryReports: [report('open'), report('open')] }),
      ).toBe(
        'Il reste 2 écarts et 2 signalements du registre à clore. La décision est fermée jusqu’à ce qu’ils le soient ; votre choix est gardé.',
      )
      expect(refused({ registers: gaps(1) })).toBe(
        'Un écart des registres reste à clore : la décision attend qu’il le soit.',
      )
    })
  })
})

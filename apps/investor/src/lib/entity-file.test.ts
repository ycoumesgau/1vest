import { describe, expect, it } from 'vitest'
import { assignableOf, type EntityFile, splitReason, type TeamMember } from './entity-file'
import { texts } from './text'

// INV-61's wording helpers (D1 (suite) v20): who « Attribuer » offers, a refusal's bold sentence.

const x = texts('fr')
const member = (over: Partial<TeamMember> & Pick<TeamMember, 'userId' | 'name'>): TeamMember => ({
  role: 'signatory',
  officer: null,
  civility: 'M.',
  until: null,
  fills: true,
  you: false,
  ...over,
})
const fileWith = (team: TeamMember[]) => ({ team }) as unknown as EntityFile

describe('« Attribuer » (v20 point 1)', () => {
  it('offers who fills the file, the reader first, never the adviser nor an administrator alone', () => {
    const offered = assignableOf(
      fileWith([
        member({ userId: 'u-admin', name: 'Hugues Montclar', role: 'team_admin', fills: false }),
        // An adviser whom `core` would accept all the same (#721 point 28.8): D1 leaves him out.
        member({ userId: 'u-lionel', name: 'Lionel Faverolle', role: 'outside_adviser' }),
        member({
          userId: 'u-aurelie',
          name: 'Aurélie Montclar',
          officer: 'chief_executive',
          civility: 'Mme',
        }),
        member({ userId: 'u-paul', name: 'Paul Estève', role: 'preparer', you: true }),
      ]),
      x,
    )
    expect(offered.map((p) => [p.label, p.role])).toEqual([
      ['Paul Estève (vous)', 'Prépare le dossier de l’entité'],
      ['Aurélie Montclar', 'Directrice générale, signataire'],
    ])
  })

  it('names an administrator who also signs by his office and « signataire » (frame state 1)', () => {
    const admin = member({
      userId: 'u-hugues',
      name: 'Hugues Montclar',
      role: 'team_admin',
      officer: 'president',
      signs: true,
    })
    expect(assignableOf(fileWith([admin]), x).map((p) => p.role)).toEqual(['Président, signataire'])
    expect(assignableOf(fileWith([{ ...admin, signs: false }]), x).map((p) => p.role)).toEqual([
      'Président',
    ])
  })

  it('reads an older answer without `fills` by the role', () => {
    const { fills: _, ...old } = member({ userId: 'u-admin', name: 'H', role: 'team_admin' })
    expect(assignableOf(fileWith([old]), x)).toEqual([])
  })
})

describe('a refusal’s reason (D1 v269 `iv-req__reason`)', () => {
  it('sets its first sentence apart', () => {
    expect(splitReason('Document incomplet. Les pages de signature manquent.')).toEqual({
      title: 'Document incomplet.',
      text: 'Les pages de signature manquent.',
    })
    expect(splitReason('Illisible')).toEqual({ title: 'Illisible', text: '' })
  })
})

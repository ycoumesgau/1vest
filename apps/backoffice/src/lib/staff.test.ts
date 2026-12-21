import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  adminLock,
  adminsText,
  permits,
  rolesSaid,
  type StaffAccount,
  teamCount,
  teamNote,
} from './staff'

const fr = formatsOf('fr')
const en = formatsOf('en')

const account = (over: Partial<StaffAccount> = {}): StaffAccount => ({
  id: 'u1',
  name: 'Sarah Benali',
  roles: ['middle_office'],
  secondApproval: false,
  since: '2026-11-02T09:00:00Z',
  lastSignInAt: '2026-11-12T07:41:00Z',
  you: false,
  ...over,
})

const TEAM = [
  account({ id: 'a', name: 'Camille Rochebrune', roles: ['admin'], you: true }),
  account({ id: 'b' }),
  account({ id: 'c', name: 'Théo Mallet' }),
  account({ id: 'd', name: 'Isabelle Kerjean', roles: ['compliance'] }),
  account({ id: 'e', name: 'Thomas Lemaire-Dutour', roles: ['compliance'] }),
  account({ id: 'f', name: 'Grégoire Aubertin-Lesueur', roles: ['sales'] }),
]

describe('BO-90 « Utilisateurs et rôles »', () => {
  it('counts the accounts and the roles they hold between them, by each language’s rule', () => {
    expect(teamCount(TEAM, fr.say, 'fr')).toBe('6 comptes dans 4 rôles')
    expect(teamCount([TEAM[0] as StaffAccount], fr.say, 'fr')).toBe('1 compte dans 1 rôle')
    expect(teamCount([], fr.say, 'fr')).toBe('0 compte dans 0 rôle')
    expect(teamCount([], en.say, 'en')).toBe('0 accounts in 0 roles')
  })

  it('says each role’s whole sentence, in the roles’ order (D3 v168, state 11)', () => {
    expect(permits(account(), fr.say)).toBe('Souscriptions, paiements, centralisation, documents.')
    expect(permits(account({ roles: ['middle_office', 'sales'] }), fr.say)).toBe(
      'Souscriptions, paiements, centralisation, documents. Souscriptions institutionnelles, contacts, partenaires. Ne décide aucun contrôle.',
    )
    expect(permits(account({ roles: ['sales'] }), fr.say)).toBe(
      'Souscriptions institutionnelles, contacts, partenaires. Ne décide aucun contrôle.',
    )
  })

  it('names the only administrator in the note, and leaves the name out when there are two', () => {
    expect(teamNote(TEAM, fr.say)).toBe(
      'Camille R. est le seul compte d’administration : son rôle ne peut pas être retiré tant qu’un autre compte ne l’a pas. Les comptes de la démonstration sont fixes et ne reçoivent aucun e-mail réel.',
    )
    const two = [...TEAM, account({ id: 'g', name: 'Paul Arnaud', roles: ['admin'] })]
    expect(teamNote(two, fr.say)).toBe(
      'Les comptes de la démonstration sont fixes et ne reçoivent aucun e-mail réel.',
    )
  })

  it('names the administrators on the overview’s card: « Camille R. (vous), le seul compte »', () => {
    expect(adminsText(TEAM, fr.say)).toBe('Camille R. (vous), le seul compte')
    const two = [...TEAM, account({ id: 'g', name: 'Paul Arnaud', roles: ['admin'] })]
    expect(adminsText(two, fr.say)).toBe('Camille R. (vous) et Paul A.')
  })

  it('says the second approval after the roles, for a middle office account that holds it', () => {
    expect(permits(account({ secondApproval: true }), fr.say)).toBe(
      'Souscriptions, paiements, centralisation, documents. La seconde approbation des rémunérations au-dessus du seuil.',
    )
    // Held on a middle office role only: none without one.
    expect(permits(account({ roles: ['sales'], secondApproval: true }), fr.say)).toBe(
      'Souscriptions institutionnelles, contacts, partenaires. Ne décide aucun contrôle.',
    )
  })

  it('names roles as the toast does: « Middle office et Commercial »', () => {
    expect(rolesSaid(['middle_office', 'sales'], fr.say)).toBe('Middle office et Commercial')
    expect(rolesSaid(['admin', 'middle_office', 'sales'], fr.say)).toBe(
      'Administration, Middle office et Commercial',
    )
    expect(rolesSaid(['compliance'], en.say)).toBe('Compliance')
  })

  it('locks « Administration » on one’s own account only', () => {
    const camille = account({ id: 'c', roles: ['admin'], you: true })
    const sarah = account({ roles: ['admin', 'middle_office'] })
    expect([
      adminLock(camille, [camille]),
      adminLock(camille, [camille, sarah]),
      adminLock(sarah, [camille, sarah]),
      adminLock(account({ you: true }), [camille]),
    ]).toEqual(['only', 'own', null, null])
  })
})

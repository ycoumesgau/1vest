// « Aider le client » on a company's file under review (D2 v181 `PAR-26-suite` state 5, D2 v184
// `PAR-26-aide` 20 b): its cards, the extract to replace, the new one with « Avant ».
import { describe, expect, it } from 'vitest'
import { aidKindOf, aidsInPanel } from './aid'
import { companyCards, companyRefusal, draftChanges, extractDue } from './aid-company'
import type { FileView, RegistryNote, UpdateDue } from './core'

const ME = 'u-nadia'
const args = {
  clientId: 'c-olivier',
  companyId: 'h-santerre',
  representative: 'Olivier Santerre',
  me: ME,
  back: '/clients/mises-a-jour?aider=h-santerre',
  today: '2026-12-15',
}
const block = (kind: string, over: Record<string, unknown> = {}) => ({
  id: kind,
  kind,
  status: 'validated',
  validUntil: null,
  createdAt: '2023-10-02T09:00:00Z',
  ...over,
})
const file = (identity: Record<string, unknown>) =>
  ({
    blocks: [block('identity', identity), block('beneficial_owners'), block('bank'), block('tax')],
  }) as unknown as FileView

describe('the extract to replace', () => {
  it('is due past three months, or when none is held', () => {
    expect(extractDue('2026-09-15', '2026-12-15')).toBe(false)
    expect(extractDue('2026-09-14', '2026-12-15')).toBe(true)
    expect(extractDue(null, '2026-12-15')).toBe(true)
    // A month's end: three months before 31/05 is 28/02, not 03/03.
    expect(extractDue('2026-03-01', '2026-05-31')).toBe(false)
    expect(extractDue('2026-02-27', '2026-05-31')).toBe(true)
  })
})

describe('the drawer’s cards (state 5)', () => {
  it('follows the company’s file: « À mettre à jour » on its old Kbis, the tax step reserved', () => {
    const cards = companyCards(
      file({ data: { registryExtract: { on: '2023-09-12' } } }),
      args,
      'fr',
    )
    expect(cards.map((c) => [c.title, c.line, c.badge])).toEqual([
      ['Identité de la société', 'Extrait Kbis du 12/09/2023, à remplacer', 'due'],
      ['Détention et contrôle', 'Inchangés depuis le 02/10/2023', null],
      [
        'Personnes',
        'Représentant légal, signataire, bénéficiaires effectifs ; inchangées depuis le 02/10/2023',
        null,
      ],
      [
        'Auto-certification fiscale',
        'Réservée au représentant légal, qui la confirme en signant',
        'reserved',
      ],
      ['Origine des fonds et compte', 'Inchangés depuis le 02/10/2023', null],
    ])
    expect(cards.find((c) => c.key === 'tax')?.modify).toBeNull()
    expect(cards.find((c) => c.key === 'funds')?.modify).toBeNull()
    expect(cards[0]?.modify).toBe(
      '/clients/c-olivier/societe/h-santerre/identite?retour=%2Fclients%2Fmises-a-jour%3Faider%3Dh-santerre',
    )
  })

  it('shows the new extract beside « Avant », entered by the adviser, until it is confirmed (20 b)', () => {
    const [identity] = companyCards(
      file({
        data: { registryExtract: { on: '2026-12-01', source: 'email' } },
        previous: { registryExtract: { on: '2023-09-12' } },
        enteredBy: ME,
        createdAt: '2026-12-02T10:00:00Z',
      }),
      args,
      'fr',
    )
    expect(identity).toMatchObject({
      line: 'Nouvel extrait Kbis',
      badge: 'mine',
      change: {
        rows: [{ label: 'Extrait Kbis', after: 'Du 01/12/2026', before: 'Du 12/09/2023' }],
        note: 'Saisi par vous le 02/12/2026, d’après l’extrait reçu par e-mail. À confirmer par Olivier Santerre.',
      },
    })
  })
})

describe('the adviser’s draft, before it is sent (20 b)', () => {
  it('shows the new extract beside the file’s, « Modifié par vous », to confirm', () => {
    const [identity] = companyCards(
      file({ data: { registryExtract: { on: '2023-09-12' } } }),
      { ...args, draft: { on: '2026-12-01', source: 'email', savedAt: '2026-12-02T10:00:00Z' } },
      'fr',
    )
    expect(identity).toMatchObject({
      line: 'Nouvel extrait Kbis',
      badge: 'mine',
      change: {
        rows: [{ label: 'Extrait Kbis', after: 'Du 01/12/2026', before: 'Du 12/09/2023' }],
        note: 'Saisi par vous le 02/12/2026, d’après l’extrait reçu par e-mail. À confirmer par Olivier Santerre.',
      },
    })
  })
})

describe('a new presidency the draft names (D2 v216 `PAR-26-kbis` 2 b, 4)', () => {
  const note: RegistryNote = {
    state: 'differs',
    lines: [
      {
        kind: 'file_differs',
        field: 'legalName',
        read: 'Santerre Holding SAS',
        file: 'Santerre Participations SAS',
        since: '2023-10-02',
      },
      {
        kind: 'file_differs',
        field: 'president',
        read: 'Anne Santerre',
        file: 'Olivier Santerre',
        since: '2023-10-02',
      },
    ],
    register: null,
    presidency: { name: 'Anne Santerre', pending: true },
  }
  it('says the name then the president « d’après l’extrait », and « Personnes » to update until named', () => {
    const changes = draftChanges(note)
    // In the fields' order (D2 v218 `PAR-26-kbis-suite` 7): the name, then the president.
    expect(changes).toEqual({
      changed: [
        { field: 'legalName', value: 'Santerre Holding SAS' },
        { field: 'president', value: 'Anne Santerre' },
      ],
      presidency: 'Anne Santerre',
    })
    const draft = { on: '2026-12-01', source: 'email', savedAt: '2026-12-02T10:00:00Z' }
    const cards = companyCards(
      file({ data: { registryExtract: { on: '2023-09-12' } } }),
      { ...args, draft: { ...draft, ...changes } },
      'fr',
    )
    expect(cards.slice(0, 3).map((c) => [c.line, c.badge])).toEqual([
      [
        'Extrait Kbis du 01/12/2026 · dénomination : Santerre Holding SAS · présidence : Anne Santerre, d’après l’extrait',
        'mine',
      ],
      ['Inchangés depuis le 02/10/2023', null],
      ['Nouvelle présidence à renseigner : Anne Santerre (pièce, réponses, pouvoirs)', 'due'],
    ])
    expect(cards[2]?.modify).toContain('/personnes?retour=')
    // Named at « Personnes »: the card is the file's again.
    const named = draftChanges({ ...note, presidency: { name: 'Anne Santerre', pending: false } })
    expect(named.presidency).toBe(null)
    // A name alone changed: said the same way.
    const name = draftChanges({ ...note, lines: note.lines.slice(0, 1), presidency: null })
    expect(name.changed).toEqual([{ field: 'legalName', value: 'Santerre Holding SAS' }])
    const [identity] = companyCards(
      file({ data: { registryExtract: { on: '2023-09-12' } } }),
      { ...args, draft: { ...draft, ...name } },
      'fr',
    )
    expect(identity?.line).toBe(
      'Extrait Kbis du 01/12/2026 · dénomination : Santerre Holding SAS, d’après l’extrait',
    )
    // The president alone.
    const president = draftChanges({ ...note, lines: note.lines.slice(1) })
    const [alone] = companyCards(
      file({ data: { registryExtract: { on: '2023-09-12' } } }),
      { ...args, draft: { ...draft, ...president } },
      'fr',
    )
    expect(alone?.line).toBe(
      'Extrait Kbis du 01/12/2026 · présidence : Anne Santerre, d’après l’extrait',
    )
    expect(draftChanges(null)).toEqual({ changed: null, presidency: null })
  })

  it('marks the step a refused sending points to « À corriger », with « Corriger » (v218 9)', () => {
    const at = (refused: 'other_company' | 'presidency') =>
      companyCards(
        file({ data: { registryExtract: { on: '2026-12-01' } } }),
        { ...args, refused },
        'fr',
      )
        .filter((c) => c.badge === 'fix')
        .map((c) => [c.key, c.modifyLabel])
    expect(at('other_company')).toEqual([['identity', 'Corriger']])
    expect(at('presidency')).toEqual([['people', 'Corriger']])
    expect(companyCards(file({ data: {} }), args, 'fr').some((c) => c.badge === 'fix')).toBe(false)
    expect([
      companyRefusal('presidency'),
      companyRefusal('closed'),
      companyRefusal(undefined),
    ]).toEqual(['presidency', null, null])
  })

  it('offers « Ajouter l’extrait » when the file holds none (4)', () => {
    const [identity] = companyCards(file({ data: {} }), args, 'fr')
    expect(identity).toMatchObject({
      line: 'Aucun extrait Kbis au dossier',
      badge: 'due',
      modifyLabel: 'Ajouter l’extrait',
    })
    const [held] = companyCards(
      file({ data: { registryExtract: { on: '2026-12-01' } } }),
      args,
      'fr',
    )
    expect(held?.modifyLabel).toBeUndefined()
  })
})

describe('which company lines open the drawer', () => {
  const line = (over: Partial<UpdateDue>) =>
    ({
      holderType: 'legal_entity',
      what: 'review',
      client: { personId: 'c-olivier', name: 'Olivier Santerre' },
      notInvited: false,
      invitation: null,
      sentToHolder: null,
      restriction: { at: '2026-10-05T09:00:00Z' },
      ...over,
    }) as unknown as UpdateDue
  it('a review of its file, with its legal representative invited, as a review', () => {
    expect(aidsInPanel(line({}))).toBe(true)
    expect(aidKindOf(line({}))).toBe('review')
    expect(aidsInPanel(line({ what: 'identity' }))).toBe(false)
    expect(aidsInPanel(line({ client: null }))).toBe(false)
    // Not restricted, not in compliance's hands: state 5 does not draw it.
    expect(aidsInPanel(line({ restriction: null }))).toBe(false)
    expect(
      aidsInPanel(
        line({ notInvited: { email: null, lastName: null, firm: null, enteredBy: null } }),
      ),
    ).toBe(false)
  })
})

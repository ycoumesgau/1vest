import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { RegistryReport, ReportCard } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'

vi.mock('./actions', () => ({ registryReportAction: vi.fn(), ownershipAction: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/conformite/entites/f1',
}))
vi.mock('../../../_parts/overlay', () => ({
  UrlPanel: ({
    title,
    sub,
    submit,
    needs,
    hold,
    between,
    reason,
    children,
  }: {
    title: string
    sub?: string
    submit?: string
    needs?: string[]
    hold?: boolean
    between?: ReactNode
    reason?: string
    children: ReactNode
  }) =>
    createElement(
      'section',
      {
        'data-panel': title,
        'data-sub': sub,
        'data-submit': submit ?? '',
        'data-needs': (needs ?? []).join(','),
        'data-hold': String(!!hold),
        'data-reason': reason ?? '',
      },
      children,
      between && createElement('footer', null, between),
    ),
}))
const { RegistersBlock } = await import('./registers')
const { PersonReportPanels, personErrors, personRequestPoint, personToast, reportedPeople } =
  await import('./person-reports')
const { reportBody } = await import('./report-body')
const { ReportPanels } = await import('./registry-reports')

/**
 * BO-42 « 3. Registres », an error the team reports on a person's card (D3 v221
 * `BO-42-signalement-personne-etats`, #1095): the point after the register's, its three gestures
 * named by the value's source, the panels, the closed lines, the body sent to `core`.
 */
const w = {
  ...formatsOf('fr'),
  me: { user: { id: 'isabelle' }, staffRoles: ['compliance'] },
} as unknown as Parameters<typeof RegistersBlock>[0]['w']
const card = (over: Partial<ReportCard> = {}): ReportCard => ({
  fields: [{ field: 'birth_date', value: '1961-03-14', source: 'document' }],
  piece: { type: 'identity_card', acceptedAt: '2026-11-04T10:00:00.000Z' },
  pieces: [
    { id: 'cni', title: 'Carte d’identité', acceptedAt: '2026-11-04T10:00:00.000Z' },
    { id: 'kbis', title: 'Extrait Kbis', acceptedAt: null },
  ],
  ...over,
})
const report = (over: Partial<RegistryReport> = {}): RegistryReport => ({
  id: 'p1',
  lines: [],
  person: { id: 'h', name: 'Hugues Montclar', info: 'identity', field: 'birth_date' },
  card: card(),
  text: 'Hugues Montclar est né le 14/03/1962, pas le 14/03/1961.',
  document: null,
  by: { id: 'paul', name: 'Paul Estève', role: 'preparer' },
  at: '2026-12-13T09:05:00.000Z',
  state: 'open',
  request: null,
  corrections: [],
  answer: null,
  closed: null,
  ...over,
})
const register = (over: Partial<RegistryReport> = {}): RegistryReport => ({
  id: 'r1',
  lines: ['share_capital'],
  text: 'Le capital a été porté à 2 500 000 €.',
  document: null,
  by: { id: 'paul', name: 'Paul Estève', role: 'preparer' },
  at: '2026-11-10T15:40:00.000Z',
  state: 'open',
  request: null,
  corrections: [],
  answer: null,
  closed: null,
  ...over,
})
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/[\s  ]+/g, ' ')
const block = (reports: RegistryReport[], decidable = true, graph = new Set(['h'])) =>
  renderToStaticMarkup(
    createElement(RegistersBlock, {
      registers: null,
      fileId: 'f1',
      reports,
      entity: 'Corbélie Participations SAS',
      decidable,
      graphPeople: graph,
      w,
    }),
  )
const panel = (r: RegistryReport, gesture: 'corriger' | 'registre', error?: string) =>
  renderToStaticMarkup(
    createElement(PersonReportPanels, { report: r, gesture, fileId: 'f1', error, w }),
  )

describe('a report on a person’s card in block 3 (D3 v221 state 1)', () => {
  it('lists it after the register’s, in one count, with the card’s value and its source', () => {
    const html = block([report(), register()])
    const t = text(html)
    expect(t).toContain('2 signalements à traiter')
    expect(t).toContain('Erreur du registre signalée')
    expect(
      t.indexOf('Erreur du registre signalée') < t.indexOf('Erreur signalée sur la fiche'),
    ).toBe(true)
    expect(t).toContain(
      'Erreur signalée sur la fiche de Hugues Montclar Personne Hugues Montclar Information Identité : date de naissance Sur la fiche 14/03/1961 Lu sur sa carte d’identité, pièce acceptée le 04/11/2026',
    )
    expect(t).toContain(
      'Envoyé par Paul Estève, préparateur de l’équipe de Corbélie Participations SAS, le 13/12/2026 à 10:05',
    )
    // « Personne » opens their box in block 1; the point is where « Voir le signalement » leads.
    expect(html).toContain('href="/conformite/entites/f1?personne=h#bo42-s1"')
    expect(html).toContain('id="signalement-p1"')
    expect(html).toContain('href="/conformite/entites/f1?signalement=p1&amp;geste=corriger"')
    expect(html).toContain('href="/conformite/dossiers/f1/demande?signalement=p1"')
    expect(t).toContain('La pièce fait foi')
    // A person block 1 does not draw: their name, no link.
    expect(block([report()], true, new Set()).includes('personne=h')).toBe(false)
  })

  it('names the third gesture by the value’s source, and offers none out of review', () => {
    const fn = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'function', field: null },
      card: card({
        fields: [{ field: 'entity_function', value: 'president', source: 'register' }],
      }),
    })
    const t = text(block([fn]))
    expect(t).toContain('Information Fonction Sur la fiche Présidence Lu au registre des sociétés')
    expect(t).toContain('Le registre fait foi')
    const typed = report({
      card: card({ fields: [{ field: 'birth_date', value: '1961-03-14', source: 'team' }] }),
    })
    expect(text(block([typed]))).toContain('Déclaré par l’équipe')
    expect(text(block([typed]))).toContain('Garder la valeur')
    // « Autre » names no field: no « Sur la fiche », « Garder la valeur ».
    const other = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'other', field: null },
      card: card({
        fields: [
          { field: 'last_name', value: 'Montclar', source: 'document' },
          { field: 'birth_date', value: '1961-03-14', source: 'document' },
        ],
      }),
    })
    const o = text(block([other]))
    expect(o.includes('Sur la fiche')).toBe(false)
    expect(o).toContain('Garder la valeur')
    // A country by its name; a date of the piece as a day.
    const nationality = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'identity', field: 'nationality' },
      card: card({ fields: [{ field: 'nationality', value: 'FR, BE', source: 'document' }] }),
    })
    expect(text(block([nationality]))).toContain('Sur la fiche France, Belgique Lu sur')
    const read = text(block([report()], false))
    expect(read.includes('Corriger à la main')).toBe(false)
    expect(read.includes('La pièce fait foi')).toBe(false)
  })

  it('keeps « Garder la valeur » for « Autre » whatever the source (state 6)', () => {
    const other = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'other', field: null },
      card: card({ fields: [{ field: 'last_name', value: 'Montclar', source: 'document' }] }),
    })
    const o = text(block([other]))
    expect(o).toContain('Garder la valeur')
    expect(o.includes('La pièce fait foi')).toBe(false)
  })

  it('writes « Pièce d’identité » alone, and the piece with its validity (state 4)', () => {
    const doc = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'document', field: 'id_expires_on' },
      card: card({
        fields: [{ field: 'id_expires_on', value: '2027-02-02', source: 'document' }],
      }),
    })
    const t = text(block([doc]))
    expect(t).toContain(
      'Information Pièce d’identité Sur la fiche Carte d’identité, valable jusqu’au 02/02/2027 Pièce acceptée le 04/11/2026',
    )
    const none = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'document', field: null },
      card: card({ fields: [], piece: null }),
    })
    expect(text(block([none]))).toContain(
      'Sur la fiche Aucune pièce d’identité Rien de lu ni de déclaré',
    )
    // A card read in the register has no identity document (D3 v225 5).
    const read = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'document', field: null },
      card: card({ fields: [], piece: null, identity: 'register' }),
    })
    expect(text(block([read]))).toContain(
      'Sur la fiche Aucune pièce d’identité Fiche lue au registre des sociétés',
    )
  })

  it('says the piece asked in the person’s name, and stops waiting once she gave one (state 4)', () => {
    const asked = (given: boolean) =>
      report({
        request: {
          id: 'q1',
          status: 'open',
          subject: 'Une pièce d’identité plus récente de Hugues Montclar',
          at: '2026-12-14T09:00:00.000Z',
          by: { id: 'isabelle', name: 'Isabelle Kerjean' },
          given,
        },
      })
    const t = text(block([asked(false)]))
    expect(t).toContain(
      'Pièce demandée le 14/12/2026 par vous : une pièce d’identité plus récente de Hugues Montclar . En attente de l’équipe.',
    )
    expect(text(block([asked(true)])).includes('En attente')).toBe(false)
  })

  it('tells a closed point: the value retained on its piece, or the answer (states 3 and 5)', () => {
    const closed = { by: 'isabelle', name: 'Isabelle Kerjean', at: '2026-12-14T10:00:00.000Z' }
    const corrected = report({
      state: 'corrected',
      closed,
      personCorrection: {
        field: 'birth_date',
        documentId: 'cni',
        documentTitle: 'Carte d’identité',
        value: '1962-03-14',
        before: '1961-03-14',
      },
    })
    // On the person's identity document: its kind and the day it was accepted (state 3).
    const onCard = {
      ...corrected,
      keptPiece: { type: 'identity_card', acceptedAt: '2026-11-04T10:00:00.000Z' },
    }
    expect(text(block([onCard]))).toContain(
      'Erreur signalée sur la fiche de Hugues Montclar : corrigée par vous le 14/12/2026. Date de naissance retenue 14/03/1962, sur sa carte d’identité acceptée le 04/11/2026. Signalée par Paul Estève le 13/12/2026',
    )
    // Another piece by its title.
    expect(text(block([{ ...corrected, keptPiece: { type: null, acceptedAt: null } }]))).toContain(
      'Date de naissance retenue 14/03/1962, sur la pièce « Carte d’identité ».',
    )
    // Replaced since by a newer reading: `core` keeps no correction, the card to see (v225 2).
    const html = block([{ ...corrected, personCorrection: null }])
    const replaced = text(html)
    expect(replaced).toContain(
      'corrigée par vous le 14/12/2026. La fiche a changé depuis : voir la fiche de Hugues Montclar .',
    )
    expect(html).toContain('href="/conformite/entites/f1?personne=h#bo42-s1"')
    expect(replaced).toContain('Signalée par Paul Estève le 13/12/2026')
    expect(replaced.includes('Réponse à l’équipe')).toBe(false)
    const kept = report({ state: 'retained', closed, answer: 'Sa carte indique bien 1961.' })
    expect(text(block([kept]))).toContain(
      'Erreur signalée sur la fiche de Hugues Montclar : valeur gardée, par vous le 14/12/2026. Réponse à l’équipe « Sa carte indique bien 1961. » Isabelle K., conformité',
    )
    // A closed point is no longer counted, nor marked elsewhere.
    expect(reportedPeople([corrected, kept]).size).toBe(0)
    expect([...reportedPeople([report(), register()])]).toEqual([['h', 'p1']])
  })
})

describe('the panels on a person’s card (D3 v221 states 3 and 5)', () => {
  it('« Corriger à la main » the named field, on the person’s pieces', () => {
    const html = panel(report(), 'corriger')
    const t = text(html)
    expect(html).toContain('data-panel="Corriger à la main"')
    expect(html).toContain('data-sub="Hugues Montclar, date de naissance"')
    expect(html).toContain('data-submit="Corriger"')
    expect(t).toContain('Sur la fiche 14/03/1961, lu sur sa carte d’identité')
    expect(t).toContain('Ce qu’écrit l’équipe « Hugues Montclar est né le 14/03/1962')
    expect(t).toContain('Date de naissance retenue')
    expect(t).toContain('JJ/MM/AAAA.')
    expect(t).toContain('Carte d’identité, acceptée le 04/11/2026')
    expect(html).toContain('name="field" value="birth_date"')
    expect(html).toContain('name="action" value="correct_person_report"')
    expect(t.includes('Quel champ de la fiche')).toBe(false)
    expect(html).toContain('data-needs="value,documentId"')
    expect(html).toContain('data-hold="false"')
    // No piece to rest on: held, and said.
    const none = panel(report({ card: card({ pieces: [] }) }), 'corriger')
    expect(none).toContain('data-hold="true"')
    // D3 v225 3: the reason in a warning, no field, « Demander une pièce » in the foot.
    expect(text(none)).toContain(
      'Aucune pièce sur laquelle corriger. Aucune pièce de la personne n’est acceptée, et le signalement n’en joint aucune. Demandez une pièce',
    )
    expect(none.includes('name="value"')).toBe(false)
    expect(none).toContain(
      '<footer><a class="iv-button iv-button--secondary" href="/conformite/dossiers/f1/demande?signalement=p1"',
    )
    // « Corriger » held, its reason read by screen readers; the banner a note, not a live region.
    expect(none).toContain('data-reason="Aucune pièce sur laquelle corriger."')
    expect(none).toContain('class="iv-banner iv-banner--warning" role="note"')
    expect(none).toContain('<b>Aucune pièce sur laquelle corriger.</b> Aucune pièce')
    expect(html).toContain('data-reason=""')
    // The point says the team's value rests on no piece (D3 v225 3).
    const typed = report({
      card: card({
        fields: [{ field: 'birth_date', value: '1961-03-14', source: 'team' }],
        piece: null,
        pieces: [],
      }),
    })
    expect(text(block([typed]))).toContain(
      'Sur la fiche 14/03/1961 Déclaré par l’équipe, sans pièce',
    )
  })

  it('asks which field first for « Autre », and a country in a list', () => {
    const other = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'other', field: null },
      card: card({
        fields: [
          { field: 'last_name', value: 'Montclar', source: 'document' },
          { field: 'nationality', value: 'FR', source: 'document' },
        ],
      }),
    })
    const html = panel(other, 'corriger')
    expect(text(html)).toContain('Quel champ de la fiche')
    expect(html).toContain('data-sub="Hugues Montclar, autre"')
    expect(html).toContain('data-needs="field,value,documentId"')
  })

  it('« La pièce fait foi » keeps the value with a required answer', () => {
    const html = panel(report(), 'registre')
    expect(html).toContain('data-panel="La pièce fait foi"')
    expect(html).toContain('data-submit="Garder la valeur"')
    expect(html).toContain('name="action" value="retain_registry"')
    // The toast after it names the gesture (D3 v225 8).
    expect(html).toContain('name="gesture" value="document"')
    expect(text(html)).toContain('Sur la fiche 14/03/1961, lu sur sa carte d’identité')
    expect(text(html)).toContain('L’équipe la lit sur la fiche de la personne, avec la date.')
  })

  it('never opens the register’s panels on a person’s card', () => {
    for (const gesture of ['corriger', 'registre'])
      expect(
        renderToStaticMarkup(
          createElement(ReportPanels, {
            reports: [report()],
            registers: null,
            gesture,
            reportId: 'p1',
            fileId: 'f1',
            entity: 'Corbélie Participations SAS',
            pieces: [],
            decidable: true,
            w,
          }),
        ),
      ).toBe('')
  })

  it('offers no correction of a piece the card does not have, nor any gesture without a card', () => {
    const doc = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'document', field: 'id_number' },
      card: card({ fields: [{ field: 'id_number', value: null, source: null }], piece: null }),
    })
    const t = text(block([doc]))
    expect(t.includes('Corriger à la main')).toBe(false)
    // Nothing on the card: « Rien de lu ni de déclaré », « Laisser non renseigné » (D3 v225 4, 5),
    // before the registers are consulted with its own badge beside (6).
    expect(t).toContain(
      'Pas encore consultés 1 signalement à traiter Les registres seront consultés',
    )
    expect(t).toContain('Sur la fiche Aucune pièce d’identité Rien de lu ni de déclaré')
    expect(t).toContain('Demander une pièce Laisser non renseigné')
    expect(panel(doc, 'registre')).toContain('data-submit="Laisser non renseigné"')
    expect(panel(doc, 'corriger')).toBe('')
    const bare = text(block([report({ card: undefined })]))
    expect(bare.includes('Corriger à la main')).toBe(false)
    expect(bare.includes('Garder la valeur')).toBe(false)
    expect(bare).toContain('Demander une pièce')
  })

  it('says a refusal of `core` under its field', () => {
    // A field refused on a single field reads under the value, in its own words.
    expect(text(panel(report(), 'corriger', 'invalid.field.no_piece'))).toContain(
      'Aucune pièce d’identité n’est écrite sur la fiche',
    )
    expect(personErrors('invalid.value.future', w)).toEqual({
      value: 'Une date de naissance ne peut pas être après aujourd’hui.',
    })
    expect(personErrors('invalid.documentId.unknown', w)).toHaveProperty('piece')
    expect(personErrors('invalid.field.unknown_choice', w)).toHaveProperty('field')
    expect(personErrors('wrong_status', w)).toEqual({})
    const html = panel(report(), 'corriger', 'invalid.value.future')
    expect(text(html)).toContain('Une date de naissance ne peut pas être après aujourd’hui.')
  })
})

describe('« Laisser non renseigné » (D3 v225 4 and 5)', () => {
  const empty = report({
    card: card({ fields: [{ field: 'birth_place', value: null, source: null }] }),
    person: { id: 'h', name: 'Hugues Montclar', info: 'identity', field: 'birth_place' },
  })
  it('names the gesture only when the card holds nothing of the information', () => {
    const t = text(block([empty]))
    expect(t).toContain('Sur la fiche Non renseigné Rien de lu ni de déclaré')
    expect(block([empty])).toContain('<span class="iv-muted">Non renseigné</span>')
    expect(t).toContain('Laisser non renseigné')
    // One field empty of five: the value is kept, not left empty.
    const identity = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'identity', field: null },
      card: card({
        fields: [
          { field: 'last_name', value: 'Montclar', source: 'document' },
          { field: 'birth_place', value: null, source: null },
        ],
      }),
    })
    expect(text(block([identity]))).toContain('Garder la valeur')
    expect(text(block([identity])).includes('Laisser non renseigné')).toBe(false)
    expect(panel(identity, 'registre')).toContain('name="gesture" value="team"')
  })

  it('shows the empty field in its panel, and a refusal under the answer', () => {
    const html = panel(empty, 'registre')
    expect(text(html)).toContain('Sur la fiche Non renseigné Ce qu’écrit l’équipe')
    expect(html).toContain('name="gesture" value="empty"')
    expect(text(panel(empty, 'registre', 'invalid.answer.required'))).toContain(
      'Écrivez la réponse à l’équipe.',
    )
    expect(personErrors('invalid.answer.too_long', w)).toEqual({
      answer: 'La réponse dépasse 2\u00a0000 caractères.',
    })
  })

  it('closes the point « laissé non renseigné », never « valeur gardée »', () => {
    const closed = { by: 'isabelle', name: 'Isabelle Kerjean', at: '2026-12-14T10:00:00.000Z' }
    const left = { ...empty, state: 'retained' as const, closed, answer: 'Déposez une pièce.' }
    const t = text(block([{ ...left, leftEmpty: true }]))
    expect(t).toContain(
      'Erreur signalée sur la fiche de Hugues Montclar : laissé non renseigné, par vous le 14/12/2026.',
    )
    expect(t.includes('valeur gardée')).toBe(false)
    expect(text(block([left]))).toContain('valeur gardée')
  })

  it('says no source under « Aucune pièce d’identité » when the team declared the card', () => {
    const doc = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'document', field: null },
      card: card({ fields: [], piece: null, identity: 'team' }),
    })
    const html = block([doc])
    expect(html).toContain('<span class="iv-muted">Aucune pièce d’identité</span>')
    expect(text(html).includes('Rien de lu ni de déclaré')).toBe(false)
    expect(text(html).includes('Fiche lue au registre')).toBe(false)
  })
})

describe('the body of a correction on a person’s card', () => {
  const form = (values: Record<string, string>) => {
    const data = new FormData()
    for (const [k, v] of Object.entries(values)) data.set(k, v)
    return data
  }
  it('sends a date typed JJ/MM/AAAA as its day, any other value as typed', () => {
    const base = { reportId: 'p1', documentId: 'cni' }
    expect(
      reportBody(
        'correct_person_report',
        form({ ...base, field: 'birth_date', value: '14/03/1962' }),
      ),
    ).toEqual({ ...base, field: 'birth_date', value: '1962-03-14' })
    expect(
      reportBody(
        'correct_person_report',
        form({ ...base, field: 'birth_date', value: '31/02/1962' }),
      ),
    ).toEqual({ ...base, field: 'birth_date', value: '31/02/1962' })
    expect(
      reportBody(
        'correct_person_report',
        form({ ...base, field: 'last_name', value: ' Montclar ' }),
      ),
    ).toEqual({ ...base, field: 'last_name', value: 'Montclar' })
    expect(
      reportBody(
        'correct_person_report',
        form({ ...base, field: 'id_expires_on', value: '14/03/2030' }),
      ),
    ).toEqual({ ...base, field: 'id_expires_on', value: '2030-03-14' })
  })
})

describe('« Demander une pièce » from a person’s card (state 4)', () => {
  it('asks the people’s item for an identity or its piece, a free piece for « Autre »', () => {
    const point = (info: 'identity' | 'document' | 'function' | 'other') =>
      personRequestPoint(
        report({ person: { id: 'h', name: 'Hugues Montclar', info, field: null } }),
        w.say,
      )
    expect(point('identity').kind).toBe('people_identity_documents')
    expect(point('document')).toEqual({
      id: 'p1',
      field: 'registryReportId',
      subject: w.say('bo.pr.ask.document', { name: 'Hugues Montclar' }),
      kind: 'people_identity_documents',
      person: true,
    })
    expect(point('function').kind).toBeUndefined()
    expect(point('function').subject).toContain('Hugues Montclar')
    expect(point('other').subject).toBeNull()
  })
})

describe('where a person not in block 1 is seen, and the toast after a gesture (D3 v225 7, 8)', () => {
  it('says where the person appears when block 1 does not draw them', () => {
    const t = text(block([report()], true, new Set()))
    expect(t).toContain('Personne Hugues Montclar Pas dans le graphe du bloc 1. Information')
    const seen = text(
      renderToStaticMarkup(
        createElement(RegistersBlock, {
          registers: null,
          fileId: 'f1',
          reports: [report()],
          entity: 'Corbélie Participations SAS',
          decidable: true,
          graphPeople: new Set<string>(),
          powersPeople: new Set(['h']),
          w,
        }),
      ),
    )
    expect(seen).toContain('Pas dans le graphe du bloc 1. Voir le bloc 4.')
  })

  it('points to the register’s officers when she is one, and names her office in her words', () => {
    const registers = (consultedAt: string | null) =>
      ({
        consultedAt,
        registrationNumber: '901 234 567',
        found: consultedAt ? true : null,
        rows: [
          {
            element: 'officers',
            declared: null,
            registered: [
              {
                personId: 'h',
                name: 'Aurélie Montclar',
                role: 'chief_executive',
                civility: 'Mme',
              },
            ],
            result: consultedAt ? 'same' : null,
          },
        ],
        gaps: [],
        open: 0,
      }) as unknown as Parameters<typeof RegistersBlock>[0]['registers']
    const fn = report({
      person: { id: 'h', name: 'Aurélie Montclar', info: 'function', field: null },
      card: card({
        fields: [{ field: 'entity_function', value: 'chief_executive', source: 'register' }],
      }),
    })
    const of = (r: RegistryReport, at: string | null, people: string[] = []) =>
      text(
        renderToStaticMarkup(
          createElement(RegistersBlock, {
            registers: registers(at),
            fileId: 'f1',
            reports: [r],
            entity: 'Corbélie Participations SAS',
            decidable: true,
            graphPeople: new Set<string>(),
            powersPeople: new Set(people),
            w,
          }),
        ),
      )
    // Consulted with no gap (`none`): the line still says where she is (D3 v225 7).
    const t = of(fn, '2026-11-03T10:00:00.000Z')
    expect(t).toContain('Pas dans le graphe du bloc 1. Voir les dirigeants du registre, ci-dessus.')
    expect(t).toContain(
      'Sur la fiche Directrice générale Lu au registre des sociétés le 03/11/2026',
    )
    // Not yet consulted: nothing above to see, the office's noun.
    const before = of(fn, null)
    expect(before.includes('Voir les dirigeants')).toBe(false)
    expect(before).toContain('Sur la fiche Direction générale')
    // Not among the officers: no promise of a line above.
    const stranger = {
      ...fn,
      person: { ...(fn.person as NonNullable<RegistryReport['person']>), id: 'x' },
    }
    expect(of(stranger, '2026-11-03T10:00:00.000Z').includes('Voir les dirigeants')).toBe(false)
    // Her card read in the register, no identity document (D3 v225 5).
    const doc = report({
      person: { id: 'h', name: 'Aurélie Montclar', info: 'document', field: null },
      card: card({ fields: [], piece: null, identity: 'register' }),
    })
    expect(of(doc, '2026-11-03T10:00:00.000Z')).toContain(
      'Sur la fiche Aucune pièce d’identité Fiche lue au registre des sociétés (directrice générale)',
    )
  })

  it('names the gesture and the person, or the piece asked', () => {
    const corrected = report({
      state: 'corrected',
      personCorrection: {
        field: 'birth_date',
        documentId: 'cni',
        documentTitle: 'Carte d’identité',
        value: '1962-03-14',
        before: '1961-03-14',
      },
    })
    const closed = { by: 'isabelle', name: 'Isabelle Kerjean', at: '2026-12-14T10:00:00.000Z' }
    // The toast says what the point shows: an open report never reads « Signalement clos. ».
    expect(personToast(corrected, 'corrected', w)).toBeNull()
    expect(personToast({ ...corrected, closed }, 'corrected', w)).toEqual({
      title: 'Signalement clos.',
      text: 'Hugues Montclar, date de naissance corrigée.',
    })
    const kept = report({ state: 'retained', closed, answer: 'Rien à changer.' })
    expect(personToast(kept, 'corrected', w)).toBeNull()
    expect(personToast(report(), 'retained', w)).toBeNull()
    expect(personToast(kept, 'retained', w)?.text).toBe(
      'Hugues Montclar\u00a0: valeur gardée, réponse envoyée à l’équipe.',
    )
    expect(personToast({ ...kept, leftEmpty: true }, 'empty', w)?.text).toBe(
      'Hugues Montclar\u00a0: laissé non renseigné, réponse envoyée à l’équipe.',
    )
    const request = {
      id: 'q1',
      status: 'open',
      subject: 'Une pièce d’identité de Hugues Montclar.',
      at: '2026-12-14T09:00:00.000Z',
      by: { id: 'isabelle', name: 'Isabelle Kerjean' },
      given: false,
    }
    const doc = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'document', field: null },
      request,
    })
    expect(personToast({ ...doc, request: null }, 'asked', w)).toBeNull()
    // « Autre »: the piece as the request names it, lowered, without its full stop.
    const other = report({
      person: { id: 'h', name: 'Hugues Montclar', info: 'other', field: null },
      request: { ...request, subject: 'Un justificatif de domicile récent.' },
    })
    expect(personToast(other, 'asked', w)?.text).toBe(
      'Hugues Montclar\u00a0: un justificatif de domicile récent.',
    )
    expect(personToast(doc, 'asked', w)).toEqual({
      title: 'Pièce demandée.',
      text: 'Hugues Montclar\u00a0: une pièce d’identité en cours de validité.',
    })
    expect(personToast(report(), 'nothing', w)).toBeNull()
    expect(personToast(register(), 'corrected', w)).toBeNull()
  })
})

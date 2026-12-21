import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FileRegisters, RegisterGap } from '../../../../../lib/core'
import { formatsOf } from '../../../../../lib/formats'
import {
  addresseeLine,
  fictitious,
  GapShown,
  outcomesFor,
  type PointRequest,
  pointRequestMode,
  RegistersBlock,
  SentFromPoint,
  stateOf,
} from './registers'

/**
 * BO-42 « 3. Registres » (D3 v174 `BO-42-entite`, v187 `BO-42-registres-etats`): Corbélie
 * Participations' consultation as the canvas draws it, then its states.
 */
const w = {
  ...formatsOf('fr'),
  me: { user: { id: 'isabelle' }, staffRoles: ['compliance'] },
} as unknown as Parameters<typeof RegistersBlock>[0]['w']
const hugues = { personId: 'h', name: 'Hugues Montclar' }
const aurelie = { personId: 'a', name: 'Aurélie Montclar' }
const officers = [
  { ...hugues, role: 'president', civility: 'M.' },
  { ...aurelie, role: 'chief_executive', civility: 'Mme' },
]
const gap = (over: Partial<RegisterGap> = {}): RegisterGap => ({
  id: 'g1',
  element: 'beneficial_owners',
  outcome: null,
  reason: null,
  closedAt: null,
  closedBy: null,
  closedByName: null,
  requestId: null,
  requestStatus: null,
  requestCreatedAt: null,
  ...over,
})
const corbelie = (over: Partial<FileRegisters> = {}): FileRegisters => ({
  consultedAt: '2026-11-03T09:00:00.000Z',
  registrationNumber: '900000017',
  found: true,
  rows: [
    {
      element: 'legal_name',
      declared: 'Corbélie Participations SAS',
      registered: 'CORBÉLIE PARTICIPATIONS',
      result: 'same',
    },
    {
      element: 'legal_form',
      declared: 'Société par actions simplifiée',
      registered: 'Société par actions simplifiée',
      result: 'same',
    },
    {
      element: 'seat',
      declared: { city: 'Lyon', country: 'FR' },
      registered: { city: 'Lyon', country: 'FR' },
      result: 'same',
    },
    { element: 'officers', declared: officers, registered: officers, result: 'same' },
    { element: 'share_capital', declared: 200_000_000, registered: 200_000_000, result: 'same' },
    {
      element: 'beneficial_owners',
      declared: [hugues, aurelie],
      registered: [hugues],
      result: 'gap',
    },
  ],
  gaps: [gap()],
  open: 1,
  ...over,
})
const render = (registers: FileRegisters | null, requests: Record<string, PointRequest> = {}) =>
  renderToStaticMarkup(
    createElement(RegistersBlock, { registers, fileId: 'f1', requests, w }),
  ).replace(/[\u00a0\u202f]/g, ' ')
const cells = (html: string) =>
  [...html.matchAll(/<tr>(.*?)<\/tr>/g)]
    .slice(1)
    .map((row) =>
      [...(row[1] ?? '').matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) =>
        (c[1] ?? '').replace(/<br\/>/g, ' / ').replace(/<[^>]+>/g, ''),
      ),
    )

describe('BO-42 « 3. Registres »', () => {
  it('draws the six rows as the canvas, each register in its column', () => {
    const html = render(corbelie())
    expect(html).toContain('1 écart à clore')
    expect(html).toContain('Chaque écart est un point à clore.')
    expect(html).toContain(
      'Registre des sociétés : consulté le 03/11/2026. Registre des bénéficiaires effectifs : simulé dans cette démonstration.',
    )
    expect(cells(html)).toEqual([
      [
        'Dénomination',
        'Corbélie Participations SAS',
        'CORBÉLIE PARTICIPATIONS',
        'Sans objet',
        'Identique',
      ],
      [
        'Forme',
        'Société par actions simplifiée',
        'Société par actions simplifiée',
        'Sans objet',
        'Identique',
      ],
      ['Siège', 'Lyon, France', 'Lyon, France', 'Sans objet', 'Identique'],
      [
        'Dirigeants',
        'Hugues Montclar, président / Aurélie Montclar, directrice générale',
        'Hugues Montclar, président / Aurélie Montclar, directrice générale',
        'Sans objet',
        'Identique',
      ],
      ['Capital', '2 000 000,00 €', '2 000 000,00 €', 'Sans objet', 'Identique'],
      [
        'Bénéficiaires effectifs',
        'Hugues Montclar, Aurélie Montclar',
        'Sans objet',
        'Hugues Montclar',
        'Écart',
      ],
    ])
  })

  it('opens the point with the gap marked, « Clore le point » and « Demander un élément »', () => {
    const html = render(corbelie())
    expect(html).toContain('<mark>Aurélie Montclar</mark>')
    expect(html).toContain('Registre des bénéficiaires effectifs (simulé)')
    expect(html).toContain('href="/conformite/entites/f1?clore=g1"')
    expect(html).toContain('href="/conformite/dossiers/f1/demande?point=g1"')
    // Not shown to who is not of compliance, an administrator (#897, D3 v205 `BO-41-regard-etats` 3).
    const admin = { ...w, me: { user: { id: 'camille' }, staffRoles: ['admin'] } } as typeof w
    const read = renderToStaticMarkup(
      createElement(RegistersBlock, {
        registers: corbelie(),
        fileId: 'f1',
        requests: {},
        w: admin,
      }),
    )
    expect(read.includes('?clore=g1')).toBe(false)
    expect(read.includes('demande?point=g1')).toBe(false)
    // A request waits: « Clore le point » stays, « Demander un élément » goes.
    const asked = { requestId: 'r', requestCreatedAt: '2026-11-12T10:00:00Z' }
    const message = 'Pouvez-vous déposer l’acte de donation ?'
    const waiting = render(corbelie({ gaps: [gap({ ...asked, requestStatus: 'open' })] }), {
      g1: { to: 'Paul Estève, préparateur', message, answer: null },
    })
    // v187 state 5: to whom, the message quoted, the way to the request.
    expect(waiting).toContain('Demande envoyée le 12/11/2026 à Paul Estève, préparateur')
    expect(waiting).toContain(`« ${message} »`)
    expect(waiting).toContain('En attente de réponse.')
    // « Voir la demande »: the request read from its point (BO-24).
    // On the status's small line, as drawn.
    expect(waiting).toContain(
      '<small>En attente de réponse. <a class="iv-link" href="/conformite/dossiers/f1/demande?point=g1&amp;demande=r">Voir la demande</a></small>',
    )
    expect(waiting.includes('Réponse<')).toBe(false)
    const answered = render(corbelie({ gaps: [gap({ ...asked, requestStatus: 'answered' })] }), {
      g1: { to: 'Paul Estève', message, answer: 'L’acte est déposé.' },
    })
    expect(answered).toContain('Réponse reçue.')
    // Answered, the point may be asked again: a new request, composed (the ADR's second request).
    expect(answered).toContain(
      'href="/conformite/dossiers/f1/demande?point=g1">Demander un élément',
    )
    expect(answered).toContain('« L’acte est déposé. »')
    expect(waiting.includes('Demander un élément')).toBe(false)
    expect(waiting.includes('?clore=g1')).toBe(true)
  })

  it('keeps « Écart » in the table once closed, and says who closed the point and why', () => {
    const closed = gap({
      outcome: 'reported_to_registry',
      reason: 'Aurélie Montclar détient 48 % par la nue-propriété.',
      closedAt: '2026-11-12T10:00:00Z',
      closedBy: 'isabelle',
      closedByName: 'Isabelle Kervella',
    })
    const html = render(corbelie({ gaps: [closed], open: 0 }))
    expect(html).toContain('Écarts clos')
    expect(html).toContain(
      'Bénéficiaires effectifs : point clos le 12/11/2026 par Isabelle K. (vous). Issue : divergence signalée au greffe',
    )
    expect(html).toContain('Exemple de démonstration')
    expect(html).toContain('« Aurélie Montclar détient 48 % par la nue-propriété. »')
    expect(cells(html).at(-1)?.at(-1)).toBe('Écart')
    expect(html.includes('?clore=')).toBe(false)
  })

  it('says a company not found once, for the six rows, and its number fictitious or not', () => {
    const notFound = (registrationNumber: string | null) =>
      render(
        corbelie({
          found: false,
          registrationNumber,
          rows: corbelie().rows.map((r) => ({ ...r, registered: null, result: 'gap' as const })),
          gaps: [gap({ element: 'company' })],
        }),
      )
    const html = notFound('900000033')
    expect(html).toContain(
      'La société n’est pas trouvée au registre : chaque valeur déclarée est un écart.',
    )
    expect(html).toContain('Société non trouvée au registre')
    expect(html).toContain('le numéro SIREN déclaré, 900 000 033 (fictif),')
    expect(cells(html).at(-1)).toEqual([
      'Bénéficiaires effectifs',
      'Hugues Montclar, Aurélie Montclar',
      'Non trouvé',
      'Non trouvé',
      'Écart',
    ])
    expect(cells(html)[0]?.slice(2)).toEqual(['Non trouvé', 'Sans objet', 'Écart'])
    expect(notFound('000000000')).toContain('déclaré, 000 000 000, au registre')
    expect(notFound(null)).toContain('L’entité ne déclare aucun numéro SIREN')
  })

  it('shows before the sending the declaration alone, the registers « À l’envoi du dossier »', () => {
    const preview = corbelie({
      consultedAt: null,
      found: null,
      rows: corbelie().rows.map((r) => ({ ...r, registered: null, result: null })),
      gaps: [],
      open: 0,
    })
    const html = render(preview)
    expect([stateOf(preview), html.includes('Pas encore consultés')]).toEqual(['notyet', true])
    // « Le dossier est en préparation par Paul Estève » when core names who prepares it.
    expect(render({ ...preview, preparedBy: ['Paul Estève', 'Jeanne Roux'] })).toContain(
      'Le dossier est en préparation par Paul Estève et Jeanne Roux. Les registres seront consultés à l’envoi du dossier.',
    )
    expect(html).toContain('<small>Les registres seront consultés à l’envoi du dossier.</small>')
    expect(cells(html)[0]).toEqual([
      'Dénomination',
      'Corbélie Participations SAS',
      'À l’envoi du dossier',
      'Sans objet',
      'Pas encore',
    ])
    expect(cells(html).at(-1)?.slice(2)).toEqual([
      'À l’envoi du dossier',
      'À l’envoi du dossier',
      'Pas encore',
    ])
    expect(html.includes('class="iv-points"')).toBe(false)
  })

  it('scrolls its table from the keyboard, and never prints a role’s code', () => {
    const html = render(
      corbelie({
        rows: corbelie().rows.map((r) =>
          r.element === 'officers'
            ? { ...r, declared: [{ ...hugues, role: 'liquidator', civility: 'M.' }] }
            : r,
        ),
      }),
    )
    expect(html).toContain('class="iv-datatable-wrap" tabindex="0" role="region"')
    expect(cells(html)[3]?.[1]).toBe('Hugues Montclar')
  })

  it('shows a company not found in « Clore le point » as in its point', () => {
    const html = renderToStaticMarkup(
      createElement(GapShown, {
        gap: { element: 'company' },
        registers: corbelie({ found: false, registrationNumber: '900000033' }),
        w,
      }),
    ).replace(/[\u00a0\u202f]/g, ' ')
    expect(html).toContain('le numéro SIREN déclaré, 900 000 033 (fictif),')
    const owners = renderToStaticMarkup(
      createElement(GapShown, { gap: { element: 'beneficial_owners' }, registers: corbelie(), w }),
    )
    expect(owners).toContain('<mark>Aurélie Montclar</mark>')
  })

  it('names its state: not consulted yet, no gap, open, all closed', () => {
    expect(render(null)).toContain('Pas encore consultés')
    expect(render(null).includes('<table')).toBe(false)
    const none = corbelie({ gaps: [], open: 0 })
    expect(render(none)).toContain('Aucun écart')
    expect(render(none).includes('class="iv-points"')).toBe(false)
    expect([stateOf(null), stateOf(none), stateOf(corbelie())]).toEqual(['notyet', 'none', 'open'])
    expect([fictitious('900000017'), fictitious('000000000')]).toEqual([true, false])
  })

  it('offers « Divergence signalée au greffe » for the owners of a company found alone', () => {
    expect([
      outcomesFor({ element: 'beneficial_owners' }, { found: true }),
      outcomesFor({ element: 'share_capital' }, { found: true }),
      outcomesFor({ element: 'company' }, { found: false }),
    ]).toEqual([
      ['corrected', 'explained', 'reported_to_registry'],
      ['corrected', 'explained'],
      ['corrected', 'explained'],
    ])
  })
})

describe('a request sent from a point (v187 state 5)', () => {
  it('names the addressee with their part, and reads the request where it stands', () => {
    const say = w.say
    expect(addresseeLine({ name: 'Paul Estève', role: 'preparer' }, say)).toBe(
      'Paul Estève, préparateur',
    )
    expect(addresseeLine({ name: 'Aurélie Montclar', role: 'signatory' }, say)).toBe(
      'Aurélie Montclar, signataire',
    )
    expect(addresseeLine({ name: 'Paul Estève', role: null }, say)).toBe('Paul Estève')
    const box = (status: 'open' | 'answered' | 'closed' | 'cancelled') =>
      renderToStaticMarkup(
        createElement(SentFromPoint, {
          name: 'Corbélie Participations SAS',
          point: '3. Registres, Bénéficiaires effectifs',
          registers: '/conformite/entites/f1',
          to: { name: 'Paul Estève', role: 'preparer' },
          status,
          w,
        }),
      ).replace(/[\u00a0\u202f]/g, ' ')
    const waiting = box('open')
    expect(waiting).toContain('href="/conformite/entites/f1">3. Registres, Bénéficiaires effectifs')
    expect(waiting).toContain(
      'Revue du dossier de l’entité. L’objet est repris du point : il ne se change pas.',
    )
    expect(waiting).toContain('<dd>Paul Estève, préparateur du dossier</dd>')
    expect(waiting).toContain('En attente de réponse')
    expect(box('answered')).toContain('Réponse reçue')
    // The states BO-24 knows besides, never shown as an answer.
    expect([box('closed').includes('>Close<'), box('cancelled').includes('>Annulée<')]).toEqual([
      true,
      true,
    ])
    expect(box('cancelled').includes('Réponse reçue')).toBe(false)
    // « Voir la demande » reads the point's request; « Demander un élément » composes another.
    expect([
      pointRequestMode('r', 'r'),
      pointRequestMode('r', undefined),
      pointRequestMode(null, undefined),
      pointRequestMode('r', 'other'),
      pointRequestMode(null, 'r'),
    ]).toEqual(['read', 'compose', 'compose', 'none', 'none'])
  })
})

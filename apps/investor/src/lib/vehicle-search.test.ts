import { describe, expect, it } from 'vitest'
import { texts } from './text'
import { searchView, type VehicleCompany } from './vehicle'

// INV-60 « Une autre société », word for word: D1 v270 `VehiculeRecherche` (results, none) and
// D1 (suite) v16 `VehiculeReelles` (fictitious and real, only real, a real SIREN).

const x = texts('fr')
const nb = '\u00a0'
const demo = (name: string, registration: string, over: Partial<VehicleCompany> = {}) =>
  ({
    origin: 'demo',
    registration,
    name,
    legalForm: 'SAS',
    legalFormCode: null,
    city: 'Lyon',
    seat: null,
    registeredOn: '2019-02-03',
    proposed: { kind: 'operating', from: null },
    selectable: true,
    reason: null,
    holderId: null,
    ...over,
  }) satisfies VehicleCompany
const real = (name: string, registration: string, over: Partial<VehicleCompany> = {}) =>
  ({
    ...demo(name, registration),
    origin: 'register',
    legalForm: null,
    legalFormCode: '5710',
    city: 'Marseille',
    registeredOn: '1992-01-30',
    selectable: false,
    reason: 'real_company',
    ...over,
  }) satisfies VehicleCompany
const three = [
  demo('Montclar Aubrelle SAS', '900000033'),
  demo('Montclar Immobilier', '900000041', {
    legalForm: 'Société civile immobilière',
    city: 'Villeurbanne',
    registeredOn: '2011-09-21',
  }),
  demo('Montclar Participations SARL', '900000058', {
    legalForm: 'SARL',
    city: 'Annecy',
    seat: { line1: '3 avenue de Chevêne', postalCode: '74000', city: 'Annecy' },
    registeredOn: '2016-06-08',
    proposed: { kind: 'holding', from: 'holding_activity' },
  }),
]
const view = (q: string, companies: VehicleCompany[]) =>
  searchView(q, { companies, registerUnavailable: false }, x)

describe('INV-60 « Une autre société », the search as the frames word it', () => {
  it('lists the demonstration’s companies alone as VehiculeRecherche does', () => {
    const v = view('Montclar', three)
    expect(v.status).toBe(
      `3 sociétés trouvées dans le registre public. Les sociétés radiées ne sont pas proposées.`,
    )
    expect([v.empty, v.real, v.realNote]).toEqual([null, [], null])
    expect(v.demo.map((r) => r.line)).toEqual([
      `SAS · SIREN (fictif) 900${nb}000${nb}033 · Lyon · immatriculée le 03/02/2019`.replace(
        /(\d{3}) /g,
        '$1 ',
      ),
      'Société civile immobilière · SIREN (fictif) 900 000 041 · Villeurbanne · immatriculée le 21/09/2011',
      'SARL · SIREN (fictif) 900 000 058 · Annecy · immatriculée le 08/06/2016',
    ])
    // Picked, the register's facts and the kind it proposes.
    expect(v.demo[2]?.facts).toEqual([
      {
        key: 'registration',
        label: 'Forme et immatriculation',
        value: `SARL, immatriculée le${nb}08/06/2016`,
      },
      { key: 'seat', label: 'Siège', value: '3 avenue de Chevêne, 74000 Annecy' },
    ])
    expect([v.demo[2]?.kind, Boolean(v.demo[2]?.proposed)]).toEqual(['holding', true])
  })

  it('counts both kinds and says why the real ones cannot be chosen', () => {
    const v = view('Montclar', [...three, real('MONTCLAR', '384566352')])
    expect(v.status).toBe(
      `4 sociétés trouvées dans le registre public${nb}: 3 de la démonstration, 1 réelle. Les sociétés radiées ne sont pas proposées.`,
    )
    expect(v.real.map((r) => r.line)).toEqual([
      'SAS · SIREN 384 566 352 · Marseille · immatriculée le 30/01/1992',
    ])
    expect(v.realNote).toBe(
      `Cette société existe vraiment${nb}: elle ne peut pas être choisie, la démonstration n’utilise que des sociétés inventées, marquées «${nb}fictif${nb}».`,
    )
  })

  it('puts the box first when only real companies match, with both ways out', () => {
    const v = view('Danone', [
      real('DANONE', '552032534', { legalFormCode: '5599', city: 'Paris', registeredOn: null }),
      real('D.P.F.F. DANONE PRODUITS FRAIS FRANCE', '672039971', { registeredOn: null }),
    ])
    expect(v.status).toBe('2 sociétés trouvées dans le registre public, toutes réelles.')
    expect(v.empty).toEqual({
      title: `Aucune société de la démonstration ne correspond à «${nb}Danone${nb}»`,
      body: 'Les sociétés de la démonstration sont fictives, comme Montclar Aubrelle SAS. Cherchez-en une par son nom, ou affichez-les toutes. Une entité étrangère se saisit à la main.',
      all: true,
    })
    expect(v.real[0]?.line).toBe(
      'Société anonyme à conseil d’administration · SIREN 552 032 534 · Paris',
    )
    expect(v.realNote?.startsWith('Ces sociétés existent vraiment')).toBe(true)
  })

  it('says a real SIREN is a real company’s', () => {
    const v = view('552 032 534', [real('DANONE', '552032534')])
    expect(v.status).toBe('Ce numéro SIREN est celui d’une société réelle du registre public.')
    expect(v.empty?.title).toBe('Ce numéro n’est pas celui d’une société de la démonstration')
  })

  it('says nothing was found, with the foreign entity only', () => {
    const v = view('Montclar Holding', [])
    expect([v.status, v.empty?.title, v.empty?.all]).toEqual([
      null,
      'Aucune société trouvée',
      false,
    ])
    expect(v.empty?.body).toBe(
      `Aucune société active ne correspond à «${nb}Montclar Holding${nb}» dans le registre public. Vérifiez l’orthographe, ou cherchez par numéro SIREN. Une entité étrangère n’est pas dans ce registre.`,
    )
  })

  it('keeps a company the group holds, to select its entity instead', () => {
    const v = view('Participations', [
      demo('Montclar Participations SARL', '900000058', {
        selectable: false,
        reason: 'in_group',
        holderId: 'h-1',
      }),
    ])
    expect(v.demo.map((r) => [r.name, r.inGroup])).toEqual([
      ['Montclar Participations SARL', 'h-1'],
    ])
  })
  it('never says « not found » when the register is down, only that it does not answer', () => {
    const v = searchView('Montclar Holding', { companies: [], registerUnavailable: true }, x)
    expect([v.empty?.title, v.empty?.all, Boolean(v.unavailable)]).toEqual([
      `Aucune société de la démonstration ne correspond à «${nb}Montclar Holding${nb}»`,
      true,
      true,
    ])
  })

  it('counts only the demonstration’s companies listed when the register is down (D1 suite v28)', () => {
    const v = searchView('Montclar', { companies: three, registerUnavailable: true }, x)
    expect([v.status, v.unavailable, v.real.length]).toEqual([
      '3 sociétés de la démonstration trouvées.',
      `Le registre public ne répond pas pour le moment${nb}: seules les sociétés de la démonstration sont listées.`,
      0,
    ])
  })
})

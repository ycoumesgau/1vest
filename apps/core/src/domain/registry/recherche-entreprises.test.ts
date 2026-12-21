import { describe, expect, it } from 'vitest'
import { companyOf, rechercheEntreprises, roleOf } from './recherche-entreprises'
import { fictitiousSiren, luhnValid, sirenOf } from './siren'

/** A result as the open API gives it (shape read on 6 December 2026); every value invented. */
const result = {
  siren: '123456782',
  nom_complet: 'EXEMPLE HOLDING (EXH)',
  nom_raison_sociale: 'EXEMPLE HOLDING',
  nature_juridique: '5710',
  date_creation: '2014-05-14',
  activite_principale: '64.20Z',
  etat_administratif: 'A',
  siege: {
    numero_voie: '9',
    indice_repetition: null,
    type_voie: 'RUE',
    libelle_voie: 'DE L EXEMPLE',
    code_postal: '69002',
    libelle_commune: 'LYON',
  },
  dirigeants: [
    {
      type_dirigeant: 'personne physique',
      nom: 'DUPONT',
      prenoms: 'Jean Pierre',
      qualite: 'Président',
    },
    {
      type_dirigeant: 'personne physique',
      nom: 'MARTIN',
      prenoms: 'Anne',
      qualite: 'Directeur général',
    },
    {
      type_dirigeant: 'personne morale',
      denomination: 'AUDIT EXEMPLE',
      qualite: 'Commissaire aux comptes titulaire',
    },
    { type_dirigeant: 'personne morale', denomination: 'EXEMPLE GESTION', qualite: 'Gérant' },
  ],
}

function fake(body: unknown, status = 200) {
  const urls: string[] = []
  const fetchImpl = (async (url: URL | string) => {
    urls.push(String(url))
    return new Response(JSON.stringify(body), { status })
  }) as typeof fetch
  return { urls, fetchImpl }
}

describe('a SIREN', () => {
  it('is nine digits, spaces and dots aside', () => {
    expect([
      sirenOf('900 000 017'),
      sirenOf('123.456.782'),
      sirenOf('12345'),
      sirenOf('abc'),
    ]).toEqual(['900000017', '123456782', null, null])
  })

  it('of the demo fails the check digit, as no real one does', () => {
    // The seed's fictitious numbers (`seed/personas.ts`), and two numbers that pass the check.
    expect(['900000017', '900000025', '999000001'].map(fictitiousSiren)).toEqual([true, true, true])
    expect(['123456782', '987654324'].map(luhnValid)).toEqual([true, true])
  })
})

describe('the open register', () => {
  it('reads a company: name, form named from its code, seat, officers but its auditor', () => {
    const c = companyOf(result)
    expect(c).toEqual({
      registrationNumber: '123456782',
      legalName: 'EXEMPLE HOLDING',
      legalForm: null,
      legalFormCode: '5710',
      registeredOn: '2014-05-14',
      activityCode: '64.20Z',
      address: { line1: '9 RUE DE L EXEMPLE', postalCode: '69002', city: 'LYON', country: 'FR' },
      officers: [
        {
          name: 'Jean Pierre DUPONT',
          role: 'president',
          title: 'Président',
          kind: 'person',
          personId: null,
          civility: null,
        },
        {
          name: 'Anne MARTIN',
          role: 'chief_executive',
          title: 'Directeur général',
          kind: 'person',
          personId: null,
          civility: null,
        },
        {
          name: 'EXEMPLE GESTION',
          role: 'manager',
          title: 'Gérant',
          kind: 'company',
          personId: null,
          civility: null,
        },
      ],
      shareCapital: null,
      active: true,
    })
  })

  it('keeps the form as its code alone, and says a ceased company is not active', () => {
    const c = companyOf({ ...result, nature_juridique: '7389', etat_administratif: 'C' })
    expect([c?.legalForm, c?.legalFormCode, c?.active]).toEqual([null, '7389', false])
  })

  it('says it failed when the register does not answer in time', async () => {
    // A register that never answers but honours the abort, as fetch does.
    const fetchImpl = ((_url: URL | string, init: RequestInit) =>
      new Promise((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
      })) as typeof fetch
    const failed = await rechercheEntreprises({ fetchImpl, timeoutMs: 20 })
      .search('exemple')
      .then(
        () => 'answered',
        (e: Error) => e.name,
      )
    expect(failed).toBe('TimeoutError')
  })

  it('reads a role without its accents or case; a deputy, as any other, is `other`', () => {
    expect(
      [
        'PRÉSIDENT',
        'Directrice générale',
        'Gérante',
        'Directeur général délégué',
        'Directrice générale déléguée',
        'Associé',
      ].map(roleOf),
    ).toEqual(['president', 'chief_executive', 'manager', 'other', 'other', 'other'])
  })

  it('asks the search with the words and a short page', async () => {
    const { urls, fetchImpl } = fake({ results: [result] })
    const found = await rechercheEntreprises({ fetchImpl }).search('exemple holding')
    const url = new URL(urls[0] ?? '')
    expect([
      url.origin + url.pathname,
      url.searchParams.get('q'),
      url.searchParams.get('per_page'),
    ]).toEqual(['https://recherche-entreprises.api.gouv.fr/search', 'exemple holding', '10'])
    expect(found.map((c) => c.registrationNumber)).toEqual(['123456782'])
  })

  it('finds by SIREN only the company of that number', async () => {
    const other = { ...result, siren: '987654324' }
    const { fetchImpl } = fake({ results: [other, result] })
    const source = rechercheEntreprises({ fetchImpl })
    expect((await source.lookup('123456782'))?.legalName).toBe('EXEMPLE HOLDING')
    expect(
      await rechercheEntreprises({ fetchImpl: fake({ results: [other] }).fetchImpl }).lookup(
        '123456782',
      ),
    ).toBe(null)
  })

  it('throws when the register refuses or answers without results', async () => {
    for (const [body, status] of [
      [{ erreur: 'Trop de requêtes' }, 429],
      // A refusal that still carries a list is a refusal, never « nothing found ».
      [{ results: [] }, 503],
      [{ results: [result] }, 429],
      [{ erreur: 'Service indisponible' }, 503],
      [{}, 200],
    ] as const) {
      const failed = await rechercheEntreprises({ fetchImpl: fake(body, status).fetchImpl })
        .search('exemple')
        .then(
          () => false,
          () => true,
        )
      expect(failed).toBe(true)
    }
  })
})

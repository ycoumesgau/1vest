import { fictitiousSiren } from '../registry/siren'

/**
 * The demonstration's companies an LP may choose at INV-60 « Une autre société » (D1 v270
 * `VehiculeRecherche`, D1 (suite) v16 `VehiculeReelles`; #721 point 27): fictitious companies of
 * the demo's register, attached to no client group. The owner's decision of 8 December 2026: the
 * search asks the real register (SIRENE) and shows its companies, but only these can be chosen.
 *
 * They are the demo register's entries, not rows: a company chosen is copied into the LP's group
 * (organisation, holder, file, the register's identity block), so that each copy is one group's
 * and the entry stays free for every other group. No organisation row is kept for the entry
 * itself: the register's consultation of a file (`files/registers.ts`) finds a company by its
 * number, and would otherwise meet an organisation without a file beside each copy.
 *
 * Their numbers fail the SIREN's check digit (rule 9, `registry/siren.ts`): no real company can
 * hold one, and a real number typed is never theirs. `seed/companies.test.ts` holds it.
 */
export type DemoCompany = {
  registrationNumber: string
  legalName: string
  legalForm: string
  /** « immatriculée le 03/02/2019 ». */
  registeredOn: string
  /** NAF rev. 2: what INV-60 proposes the kind from (« activité de holding »). */
  activityCode: string
  /** The seat the demo's register gives (invented, on a real street of its city). */
  line1: string
  postalCode: string
  city: string
}

export const DEMO_COMPANIES: readonly DemoCompany[] = [
  {
    // « Montclar Développement SAS » until D1 v270: a real active company held that name (#724).
    registrationNumber: '900000033',
    legalName: 'Montclar Aubrelle SAS',
    legalForm: 'SAS',
    registeredOn: '2019-02-03',
    // « Activités des sièges sociaux »: an operating company by default.
    activityCode: '70.10Z',
    line1: '12 rue Grenette',
    postalCode: '69002',
    city: 'Lyon',
  },
  {
    registrationNumber: '900000041',
    legalName: 'Montclar Immobilier',
    legalForm: 'Société civile immobilière',
    registeredOn: '2011-09-21',
    // « Location de terrains et d'autres biens immobiliers ».
    activityCode: '68.20B',
    line1: '45 cours Émile-Zola',
    postalCode: '69100',
    city: 'Villeurbanne',
  },
  {
    registrationNumber: '900000058',
    legalName: 'Montclar Participations SARL',
    legalForm: 'SARL',
    registeredOn: '2016-06-08',
    // « Activités des sociétés holding »: INV-60 proposes a holding.
    activityCode: '64.20Z',
    line1: '3 avenue de Chevêne',
    postalCode: '74000',
    city: 'Annecy',
  },
]

/** The entry at a SIREN's nine digits; undefined for any other number. */
export const demoCompanyAt = (siren: string): DemoCompany | undefined =>
  DEMO_COMPANIES.find((c) => c.registrationNumber === siren)

/**
 * The demo register's companies an adviser may add for a client of the firm (PAR-22 « Ajouter une
 * société », D2 v198 `PAR-22-societe`; #1245): each is presided over by a client of the seed's
 * firm, whom the register names as its legal representative (« Représentant légal, d'après le
 * registre »). Kept apart from `DEMO_COMPANIES`, which an LP chooses at INV-60: these are a firm's
 * clients' companies, and copied into the firm alone, once per firm.
 */
export type FirmDemoCompany = DemoCompany & {
  /** The seed's client who presides over it (`FIRM_CLIENTS`' key): the register's officer. */
  president: string
  /**
   * What the simulated register of beneficial owners holds for it once a firm adds it (#1245,
   * D2 v198 `PAR-22-societe-etats` 1): its president alone, with all the capital.
   */
  beneficialOwnerBp: number
}

export const FIRM_DEMO_COMPANIES: readonly FirmDemoCompany[] = [
  {
    registrationNumber: '900000074',
    legalName: 'Lescure Participations SAS',
    legalForm: 'SAS',
    registeredOn: '2019-05-03',
    // « Activités des sociétés holding »: a family holding is proposed.
    activityCode: '64.20Z',
    line1: '18 quai Saint-Antoine',
    postalCode: '69002',
    city: 'Lyon',
    president: 'client-lescure',
    beneficialOwnerBp: 10_000,
  },
  {
    registrationNumber: '900000082',
    legalName: 'Lestrade Patrimoine SAS',
    legalForm: 'SAS',
    registeredOn: '2017-10-12',
    activityCode: '64.20Z',
    line1: '7 rue Esquermoise',
    postalCode: '59800',
    city: 'Lille',
    president: 'client-lestrade',
    beneficialOwnerBp: 10_000,
  },
]

/** A firm's demo company at a SIREN's nine digits; undefined for any other number. */
export const firmCompanyAt = (siren: string): FirmDemoCompany | undefined =>
  FIRM_DEMO_COMPANIES.find((c) => c.registrationNumber === siren)

/**
 * Companies the demo's register knows and nobody may choose or add (D2 v216 `PAR-26-kbis` 1 b,
 * #1312): an extract dropped for the wrong company names one of them, and the register says whose
 * number it is. The register's public facts only (its name and number), as the national register
 * gives them to anyone; no file, no client.
 */
export const REGISTER_ONLY_COMPANIES: readonly Pick<
  DemoCompany,
  'registrationNumber' | 'legalName' | 'legalForm'
>[] = [{ registrationNumber: '000000092', legalName: 'Morvelane SCI', legalForm: 'SCI' }]

/**
 * The name the demo's register gives a fictitious number, from the companies anyone may find in
 * it; undefined for a number it does not know. A firm's client's company is kept out (PAR-22
 * hides it from another firm, #1245), and a seed's organisation row is never named through it.
 */
export const registerNameAt = (siren: string): string | undefined =>
  [...DEMO_COMPANIES, ...REGISTER_ONLY_COMPANIES].find((c) => c.registrationNumber === siren)
    ?.legalName

/** Whether every entry's number is fictitious (the seed's rule 9, checked by its test). */
export const allFictitious = (): boolean =>
  [...DEMO_COMPANIES, ...FIRM_DEMO_COMPANIES, ...REGISTER_ONLY_COMPANIES].every((c) =>
    fictitiousSiren(c.registrationNumber),
  )

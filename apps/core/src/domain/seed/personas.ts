/**
 * The demo's people and firms (foundations, section 14). All are invented. Each person's name
 * was screened on 2026-11-25 against OpenSanctions (sanctions and PEP lists: no match), and
 * each firm's name was searched on the web (no firm of that name). A name changed here is
 * screened again before it is seeded.
 *
 * The names are the design canvases' (foundations 14, « Names »; issue #81): the adviser firm,
 * its two advisers, retail client 1, the second firm and its adviser, LP 1's group and its
 * contact were renamed on 2026-11-29 and screened that day. The people against OpenSanctions:
 * no sanction or PEP match (the nearest were namesakes by surname only, under 0.6; for Paul
 * Estève, a fuzzy match at 0.75 on « Paul Steven Evans », another name, on a list of disqualified
 * company directors in the United Kingdom). The people on the web, with their role: no adviser,
 * investor or financial director of that name. The firms in the company register
 * (recherche-entreprises.api.gouv.fr) and on the web: no firm of that name. The people's keys
 * and e-mail aliases are unchanged, but for LP 1's contact, whose alias is the one his account is
 * opened under (`lp-montclar-preparateur`). The firm's key and LP 1's group key follow their
 * names (`firm-helianthe`, `montclar-group`), and so do their seeded ids.
 *
 * E-mails are "plus" aliases of the demo mailbox (foundations, section 12), built at seed time
 * from `DEMO_MAILBOX`.
 */

export type StaffRole = 'sales' | 'middle_office' | 'compliance' | 'admin'

export type Persona = {
  key: string
  civility: 'M.' | 'Mme'
  firstNames: string
  lastName: string
  /** The local part after the "+" of the demo mailbox. */
  alias: string
}

/**
 * Six staff users: one per back-office role, a second compliance user (second look) and a second
 * middle office user (the second approval of a statement, BO-84; D3 frames, point 25: Théo M.).
 */
export const STAFF: (Persona & { role: StaffRole })[] = [
  {
    key: 'staff-sales',
    civility: 'M.',
    firstNames: 'Grégoire',
    lastName: 'Aubertin-Lesueur',
    alias: 'bo-sales',
    role: 'sales',
  },
  {
    key: 'staff-middle-office',
    civility: 'Mme',
    firstNames: 'Sarah',
    lastName: 'Benali',
    alias: 'bo-middle',
    role: 'middle_office',
  },
  {
    key: 'staff-middle-office-second',
    civility: 'M.',
    firstNames: 'Théo',
    lastName: 'Mallet',
    alias: 'bo-middle2',
    role: 'middle_office',
  },
  {
    key: 'staff-compliance',
    civility: 'Mme',
    firstNames: 'Isabelle',
    lastName: 'Kerjean',
    alias: 'bo-compliance',
    role: 'compliance',
  },
  {
    key: 'staff-compliance-second',
    civility: 'M.',
    firstNames: 'Thomas',
    lastName: 'Lemaire-Dutour',
    alias: 'bo-compliance2',
    role: 'compliance',
  },
  {
    key: 'staff-admin',
    civility: 'Mme',
    firstNames: 'Camille',
    lastName: 'Rochebrune',
    alias: 'bo-admin',
    role: 'admin',
  },
]

/**
 * The staff personas holding BO-84's second approval above the threshold on their middle office
 * role: Théo M., as D3 v167 `BO-90-modifier` draws him (#675).
 */
export const SECOND_APPROVERS: readonly string[] = ['staff-middle-office-second']

/**
 * The adviser firm with two advisers: one firm admin, one adviser (pass D2: Nadia Ferrand heads
 * Hélianthe Patrimoine, Lyon; Julien Abadie is the adviser of S-A). Its SIREN is the canvases'
 * visibly fictitious one.
 */
export const ADVISER_FIRM = {
  key: 'firm-helianthe',
  legalName: 'Hélianthe Patrimoine',
  legalForm: 'SAS',
  registrationNumber: '999 000 001',
  regulatedStatus: 'Conseiller en investissements financiers (CIF)',
  /** Eight digits as ORIAS numbers have, all zeros: visibly fictitious (D2 v144 PAR-60). */
  regulatoryNumber: '00 000 000',
  phone: '+33 4 00 00 00 00',
  /** A reserved domain (RFC 2606): no real site. */
  website: 'https://helianthe-patrimoine.example',
  /** BO-51 « E-mail du cabinet » (D3 v176 `BO-51-profil`), on the same reserved domain. */
  email: 'contact@helianthe-patrimoine.example',
  /** Invented, in the canvases' town (D2: the firm is in Lyon). */
  address: {
    line1: '8 quai de la Démonstration',
    postalCode: '69002',
    city: 'Lyon',
    country: 'FR',
  },
  admin: {
    key: 'adviser-admin',
    civility: 'Mme',
    firstNames: 'Nadia',
    lastName: 'Ferrand',
    alias: 'cgp-admin',
  } satisfies Persona,
  adviser: {
    key: 'adviser',
    civility: 'M.',
    firstNames: 'Julien',
    lastName: 'Abadie',
    alias: 'cgp-conseillere',
  } satisfies Persona,
}

/**
 * The second firm (foundations 14, data only): the firm a client left in S-G (pass D3,
 * question 45), with one adviser, so that the partner portal shows that another firm reads
 * none of Hélianthe's clients (#136). It has no client in the seed: the Mercadiers' units were
 * its own until they left on 15/08/2026, which only its remuneration remembers
 * (`retro-cases.ts`).
 */
export const OTHER_FIRM = {
  key: 'firm-lormel',
  legalName: 'Cabinet Lormel Conseil',
  legalForm: 'SARL',
  /** Invented, in D3's town (BO-50: Lyon). */
  address: {
    line1: '21 rue de la Démonstration',
    postalCode: '69006',
    city: 'Lyon',
    country: 'FR',
  },
  adviser: {
    key: 'other-adviser',
    civility: 'M.',
    firstNames: 'Benoît',
    lastName: 'Lormel',
    alias: 'cgp-lormel',
  } satisfies Persona,
  billing: { iban: 'FR00 0000 0000 0000 0000 0000 045', verifiedOn: '2025-02-10' },
}

/**
 * The third firm (D3 v97 to v102, « Être mis en relation », issue #253): its agreement opens VYO
 * part A1, as Lormel's does, so that sales chooses between two; no client of its own. Named in
 * D3 v102 after a first name too close to a real firm; searched on the web on 2026-11-30: no
 * firm of that name. Its adviser screened that day against OpenSanctions (no match; the nearest,
 * namesakes by surname only, at 0.57) and on the web (no adviser of that name).
 */
export const THIRD_FIRM = {
  key: 'firm-brevandel',
  legalName: 'Brevandel Patrimoine',
  legalForm: 'SAS',
  address: {
    line1: '5 allée de la Démonstration',
    postalCode: '31000',
    city: 'Toulouse',
    country: 'FR',
  },
  adviser: {
    key: 'third-adviser',
    civility: 'Mme',
    firstNames: 'Solène',
    lastName: 'Castaing',
    alias: 'cgp-brevandel',
  } satisfies Persona,
}

/**
 * A firm whose agreement is not signed yet (D3 v178 `BO-50-partenaires-etats`, v179 state 12,
 * v187 `BO-51-premiere-convention`): no rate, no version, no client; the middle office records
 * its first agreement. Its head, its only adviser, has an account and no demo profile, and no
 * civility recorded (« Direction »). Named in D3 v178: « Telvorin » and « Telvorin Conseil » gave
 * no result in the company register on 2026-12-06, and Armel Quéré no candidate above 0,6 against
 * OpenSanctions (D3 v178's answer). Its ORIAS number is visibly fictitious.
 */
export const FIRST_AGREEMENT_FIRM = {
  key: 'firm-telvorin',
  legalName: 'Cabinet Telvorin Conseil',
  legalForm: 'SAS',
  regulatoryNumber: '00 000 057',
  address: {
    line1: '12 rue de la Démonstration',
    postalCode: '21000',
    city: 'Dijon',
    country: 'FR',
  },
  head: { key: 'telvorin-head', firstNames: 'Armel', lastName: 'Quéré', alias: 'cgp-telvorin' },
}

/** Retail client 1: existing, advised, six funds, approved file (S-A, S-D, S-E). */
export const CLIENT_1 = {
  key: 'client-1',
  civility: 'Mme',
  firstNames: 'Camille',
  lastName: 'Vasseur',
  alias: 'client1',
  birthDate: '1966-04-12',
  birthPlace: 'Lyon',
  birthCountry: 'FR',
} satisfies Persona & Record<string, string>

/**
 * LP 1: a French family holding, the canvases' Groupe Montclar (passes D1 and D3). The seed
 * holds the group, its first entity, SC Montclar Patrimoine, already an LP of Direct Lending VIII
 * (D1 `Groupe`, `Engagements`), the family and the team the canvases draw before S-C: Hugues
 * Montclar, its president and legal representative, team administrator (D1 `ChangerProfil`'s demo
 * profile, with the screens of #573's step 2b), and Nadège Fournel, the accountant who reads
 * the SC. Its contact for S-C, Paul Estève, its chief financial officer, is a person: his
 * account is born from the invitation (INV-03), at this alias, as BO-94's institutional
 * checkpoint writes it (`demo/montclar.ts`, which uses these rows). The SAS that subscribes to
 * Scale-up IV is known with its register's facts (`subscriber`); its file and graph are the
 * checkpoint's, or declared during S-C. Screened on 2 December 2026: the people on OpenSanctions
 * (no candidate above 0.6, namesakes of the last name only) and on the web (no one of these
 * names); the SC in the company register (recherche-entreprises.api.gouv.fr, « montclar
 * patrimoine »: no result) and on the web (no company of that name; the nearest, « MONTCLAR »,
 * SIREN 384 566 352, a body of social tourism in Marseille). The SAS's first name failed its
 * screening on 6 December 2026 (a real « MONTCLAR INVESTISSEMENT », SIREN 450 977 970, the same
 * activity code): renamed « Corbélie Participations SAS » by the design (#724, D1 v269, D3 v174).
 * Screened on 6 December 2026 in the company register (recherche-entreprises.api.gouv.fr):
 * « corbelie participations », no result; « corbélie », only neighbouring names (SCI LE
 * CORBELIER); on the web, nothing.
 */
export const LP_1 = {
  groupKey: 'montclar-group',
  groupName: 'Groupe Montclar',
  contact: {
    key: 'lp1-contact',
    civility: 'M.',
    firstNames: 'Paul',
    lastName: 'Estève',
    alias: 'lp-montclar-preparateur',
  } satisfies Persona,
  /** Its president and legal representative, team administrator: D1's demo profile. */
  representative: {
    key: 'montclar-hugues',
    civility: 'M.',
    firstNames: 'Hugues',
    lastName: 'Montclar',
    alias: 'lp-montclar-hugues',
  } satisfies Persona,
  /** The family the graph draws besides him (D1 `Groupe`, BO-42). */
  family: [
    {
      key: 'montclar-aurelie',
      civility: 'Mme',
      firstNames: 'Aurélie',
      lastName: 'Montclar',
      alias: 'lp-montclar-aurelie',
    },
    {
      key: 'montclar-bastien',
      civility: 'M.',
      firstNames: 'Bastien',
      lastName: 'Montclar',
      alias: 'lp-montclar-bastien',
    },
  ] satisfies Persona[],
  /** D1 `Equipe`: « Comptable », reader of the SC. */
  accountant: {
    key: 'montclar-nadege',
    civility: 'Mme',
    firstNames: 'Nadège',
    lastName: 'Fournel',
    alias: 'lp-montclar-comptable',
  } satisfies Persona,
  /** D1 `Groupe`: « SC Montclar Patrimoine, Société civile · SIREN (fictif) 900 000 025 · Lyon ». */
  entity: {
    key: 'montclar-sc',
    legalName: 'SC Montclar Patrimoine',
    legalForm: 'Société civile',
    registrationNumber: '900000025',
  },
  /**
   * D1 v269 `Vehicule`: « Corbélie Participations SAS, Société par actions simplifiée · SIREN
   * (fictif) 900 000 017 · immatriculée le 14/05/2014 », the entity that subscribes to Scale-up IV.
   */
  subscriber: {
    key: 'montclar-sas',
    legalName: 'Corbélie Participations SAS',
    legalForm: 'Société par actions simplifiée',
    registrationNumber: '900000017',
  },
}

/** LP 2: a regulated insurer group with two subscribing entities. Data only (P2). */
export const LP_2 = {
  groupKey: 'lp2-group',
  groupName: 'Groupe Quercine',
  entities: [
    { key: 'lp2-vie', legalName: 'Quercine Vie', legalForm: 'SA' },
    { key: 'lp2-retraite', legalName: 'Quercine Retraite', legalForm: 'SA' },
  ],
  teamAdmin: {
    key: 'lp2-admin',
    civility: 'M.',
    firstNames: 'Hugo',
    lastName: 'Castagné',
    alias: 'lp2-admin',
  } satisfies Persona,
  signatories: [
    {
      key: 'lp2-signatory-1',
      civility: 'Mme',
      firstNames: 'Élodie',
      lastName: 'Marchetti',
      alias: 'lp2-signataire1',
    },
    {
      key: 'lp2-signatory-2',
      civility: 'M.',
      firstNames: 'Pierre-Yves',
      lastName: 'Lannuzel',
      alias: 'lp2-signataire2',
    },
  ] satisfies Persona[],
}

/**
 * An alternative investment fund that subscribes, managed by a third-party management company
 * (both invented, D3 v186 `BO-42-statut-fia-etats`): its group of its own, as a family group
 * does not hold a third party's fund, an AIF status declared and not confirmed yet, and its file
 * in compliance's review (BO-42 « 5. Catégorie d'investisseur », #889). No portal user: no frame
 * draws one. MiFID II annex II, I.1(e): a collective investment undertaking is professional per
 * se, once its status is confirmed.
 */
export const BRISENAC = {
  groupKey: 'brisenac-group',
  groupName: 'Brisenac Gestion',
  entity: {
    key: 'brisenac-fpci',
    legalName: 'FPCI Brisenac Sélection',
    legalForm: 'Fonds professionnel de capital investissement',
  },
}

/** LP 3: a known LP that subscribes again, reusing its approved KYB file. Data only (P2). */
export const LP_3 = {
  groupKey: 'lp3-group',
  groupName: 'Ormelune',
  entity: { key: 'lp3-entity', legalName: 'Ormelune Investissements', legalForm: 'SAS' },
  contact: {
    key: 'lp3-contact',
    civility: 'Mme',
    firstNames: 'Delphine',
    lastName: 'Arnaud-Sarrazin',
    alias: 'lp3-contact',
  } satisfies Persona,
}

/** The demo mailbox: `DEMO_MAILBOX`, or a reserved test address until it exists (issue #3). */
export function mailbox(env: Record<string, string | undefined> = process.env): {
  local: string
  domain: string
} {
  const address = env.DEMO_MAILBOX || 'demo@example.test'
  const match = /^([^@+\s]+)@([^@\s]+)$/.exec(address)
  if (!match?.[1] || !match[2]) throw new Error('DEMO_MAILBOX is not an e-mail address')
  return { local: match[1], domain: match[2] }
}

export const aliasAddress = (alias: string, box = mailbox()): string =>
  `${box.local}+${alias}@${box.domain}`

/**
 * The other subscribers of Hélianthe Patrimoine, as pass D2 draws the firm's book (D2 v130,
 * project file `design/passes/D2/helianthe-positions.md`): each in their own name, or a company,
 * with the adviser who is its referent. The households the canvases group them in (« Foyer
 * Santerre », « Foyer Mercadier ») are not seeded: the household's tables are asked before their
 * code (foundations 4.6, open point 20, issue #93), so each subscriber is a household of one.
 * Screened on 2026-11-30 against OpenSanctions (sanctions and PEP lists): no candidate shares a
 * full name; « Thibault Lescure » (0.76) and « Antoine Mercadier » (0.87) scored on other names,
 * so they are kept. D2 v140 renamed a client whose name scored 0.93 on a listed person's:
 * « Maëlle Quintrel », no candidate.
 */
export type FirmClient = {
  key: string
  /** `adviser` (Julien Abadie) or `adviser-admin` (Nadia Ferrand), the referent and the adviser of its orders. */
  referent: 'adviser' | 'adviser-admin'
  /**
   * The day its referent left the firm (D2 v145, state 4): the client has none since, and the
   * adviser named above did its past acts. One client, so that « Choisir son conseiller » shows.
   */
  lostReferentOn?: string
} & (
  | ({ kind: 'person' } & Persona)
  | {
      kind: 'company'
      legalName: string
      legalForm: string
      /** Its kind (investor PRD INV-60 `vehicle.kind`), as PAR-21-foyer prints it (D2 v148). */
      companyKind: 'family_holding'
      alias: string
      /** The person who represents it, its president. */
      owner: string
      /** Its beneficial owners and their share in basis points (D2 v148 PAR-21-foyer). */
      owners: Record<string, number>
      /** Its SIREN (fictitious) and the day of the extract its file holds, when the seed gives one. */
      registryExtract?: { registrationNumber: string; on: string }
    }
)

export const FIRM_CLIENTS: readonly FirmClient[] = [
  ['client-barthes', 'Mme', 'Léonie', 'Barthès', 'adviser'],
  ['client-vetelay', 'M.', 'Florent', 'Vételay', 'adviser'],
  ['client-ravier', 'Mme', 'Albane', 'Ravier', 'adviser'],
  ['client-lescure', 'M.', 'Thibault', 'Lescure', 'adviser'],
  ['client-antoine-mercadier', 'M.', 'Antoine', 'Mercadier', 'adviser'],
  ['client-corentin-mercadier', 'M.', 'Corentin', 'Mercadier', 'adviser'],
  ['client-delorme', 'Mme', 'Margaux', 'Delorme', 'adviser'],
  ['client-olivier-santerre', 'M.', 'Olivier', 'Santerre', 'adviser-admin'],
  ['client-quintrel', 'Mme', 'Maëlle', 'Quintrel', 'adviser-admin'],
  ['client-lestrade', 'Mme', 'Capucine', 'Lestrade', 'adviser-admin'],
  ['client-jaouen', 'Mme', 'Bertille', 'Jaouen', 'adviser-admin'],
  ['client-castagnet', 'M.', 'Rémi', 'Castagnet', 'adviser-admin'],
  // Screened on 2026-12-01: no candidate; the closest (0.57) shares the last name only.
  ['client-marqueze', 'Mme', 'Solène', 'Marquèze', 'adviser', '2026-11-18'],
]
  .map(
    ([key, civility, firstNames, lastName, referent, lostReferentOn]) =>
      ({
        kind: 'person',
        key,
        civility,
        firstNames,
        lastName,
        alias: key,
        referent,
        ...(lostReferentOn ? { lostReferentOn } : {}),
      }) as FirmClient,
  )
  .concat([
    {
      kind: 'company',
      key: 'company-santerre-participations',
      legalName: 'Santerre Participations',
      legalForm: 'SAS',
      companyKind: 'family_holding',
      alias: 'company-santerre-participations',
      owner: 'client-olivier-santerre',
      owners: { 'client-olivier-santerre': 6000, 'client-anne-santerre': 4000 },
      referent: 'adviser-admin',
      // D2 v184 `PAR-26-aide` 20 a: SIREN 000 000 081 (fictitious, rule 9), its Kbis of
      // 12/09/2023 to renew at the review.
      registryExtract: { registrationNumber: '000000081', on: '2023-09-12' },
    },
    {
      kind: 'company',
      key: 'company-alcyon-invest',
      legalName: 'Alcyon Invest',
      legalForm: 'SAS',
      companyKind: 'family_holding',
      alias: 'company-alcyon-invest',
      owner: 'client-anne-santerre',
      owners: { 'client-anne-santerre': 10_000 },
      referent: 'adviser-admin',
    },
  ])

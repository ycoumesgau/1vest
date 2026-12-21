import type { EligibilityNotes } from '../db/schema'
import type { SubscriberKind } from '../funds/eligibility'

/**
 * Who may subscribe each fund and each class, as the documents define it (#615, #619; product
 * owner, 2 December 2026). `funds.json` keeps the catalogue's listing; what a fund's
 * rules say wins over it, class by class, below.
 */

/**
 * The fund's access, from its legal form: an approved FCPR, FCPI or FIP is open to retail
 * investors; an ELTIF under its article 30 (Regulation 2015/760 as amended by 2023/606); an FPS,
 * the French SLPs among them, under RG AMF 423-27; a RAIF under the law of 23 July 2016, art. 2.
 * Null where the documents read do not settle it (VYO: the ESMA register lists an ELTIF, its
 * prospectus was not read, #619 point 5).
 */
export function investorAccessOf(f: { legalForm: string; isEltif: boolean }) {
  if (f.isEltif) return 'eltif_retail'
  if (['FCPR', 'FCPR fiscal', 'FCPI', 'FIP'].includes(f.legalForm)) return 'retail'
  if (f.legalForm === 'SLP' || f.legalForm === 'SCSp/SLP') return 'professional_fps'
  if (f.legalForm === 'SCSp SICAV-RAIF') return 'well_informed_raif'
  return null
}

/**
 * The listing's word as kinds of subscriber: `retail` is the investors a retail journey serves,
 * persons and their companies; `insurers` the insurers' unit-linked classes; `institutional`
 * the simulated LP funds' class, for legal persons.
 */
export function kindsOfListing(eligibility: readonly string[]): SubscriberKind[] {
  const kinds = new Set<SubscriberKind>()
  for (const e of eligibility) {
    if (e === 'retail') kinds.add('natural_person').add('legal_person')
    else if (e === 'insurers') kinds.add('insurer')
    else if (e === 'institutional') kinds.add('legal_person')
  }
  return [...kinds]
}

type Rule = {
  subscriberKinds: SubscriberKind[]
  professionalOnly?: boolean
  minimumAmount?: number
  minimumBasis?: 'initial' | 'cumulated'
  /** The most a holder subscribes, on the minimum's basis (minor units). */
  maximumAmount?: number
  /** Holder kinds held to neither the minimum nor the distribution condition. */
  conditionsWaivedFor?: 'aif'[]
  /** « Sans distributeur ou via un réseau de distributeurs ne facturant pas de frais de commercialisation ». */
  noDistributionFee?: boolean
  holdingRoutes?: string[]
  /** Issued only on a « remise en parts », never subscribed. */
  inKindOnly?: boolean
  retrocessionKind?: 'standard' | 'reduced' | 'none'
  /** The document this class was read from, where it is not the fund's rules. */
  source?: string
  /** The document's words under BO-61's fields (D3 v163), quoted as read. */
  notes?: EligibilityNotes
}

/**
 * Where the rules give the units' forms (art. 6.2: a securities account, pure or administered
 * registered form) and the PEA PME/ETI (art. 6.4, every class), in the edition of
 * 1 January 2026.
 */
const VCE3_ROUTES = ['pure_registered', 'securities_account', 'pea_pme']
const VCE3_ROUTES_NOTE =
  '« Dans le compte-titres tenu par l’établissement teneur de compte, ou au nominatif pur ou administré », article 6.2. « Éligibles au PEA PME/ETI », article 6.4.'

/**
 * « Source : article » (D3 v163): the articles first, then the edition read, which is not among
 * the fund's documents (only the edition of 20 October 2026 is, unread: #619).
 */
const VCE3_RULES = '6.2 à 6.4, règlement du 01/01/2026'
/** « Tout investisseur »: every kind of subscriber but the management team (D3 v163). */
const ANY_INVESTOR: SubscriberKind[] = [
  'natural_person',
  'legal_person',
  'insurer',
  'financial_institution',
]

/**
 * VFC 3's rules, approved as an ELTIF on 10 April 2025; VFO 3's, approved on 19 July 2022.
 * Their units' forms: VFC 3, a securities account or the registers (art. 6.2); VFO 3, pure or
 * administered registered form (art. 6.1), and the PEA PME/ETI (art. 6.2).
 */
const VFC3_RULES = '6.2 et 6.3, règlement agréé ELTIF le 10/04/2025'
const VFC3_ROUTES = ['pure_registered', 'securities_account']
const VFC3_ROUTES_NOTE =
  '« Dans le compte-titres tenu par l’établissement teneur de compte ou dans des registres tenus à cet effet par le Dépositaire », article 6.2.'
const VFO3_RULES = '6.1 à 6.3, règlement agréé le 19/07/2022'
const VFO3_ROUTES = ['pure_registered', 'securities_account', 'pea_pme']
const VFO3_ROUTES_NOTE =
  '« En compte nominatif pur, ou en compte nominatif administré », article 6.1. « Éligibles au dispositif PEA PME/ETI », article 6.2.'

/**
 * A fund's rules, class by class, where they state it: VCE 3, art. 6.3, edition of
 * 1 January 2026; E and L from their KIDs of 1 February 2026, section 5, later than those rules
 * and wider. VFC 3, art. 6.3 of its rules approved as an ELTIF on 10 April 2025; VFO 3, art. 6.2
 * and 6.3 of its rules approved on 19 July 2022. Minimums in
 * cents, on the holder's first subscription of the class (« engagement de souscription initial
 * d'au moins … ») or on all its subscriptions of the fund (VFO 3: « montant total de souscription
 * dans le Fonds »), #619 point 4.
 */
export const CLASS_RULES: Record<string, { source: string; classes: Record<string, Rule> }> = {
  'onevest-capital-europe-3': {
    source: VCE3_RULES,
    classes: {
      // « tout investisseur »
      A: {
        subscriberKinds: ANY_INVESTOR,
        minimumAmount: 2_000_000,
        minimumBasis: 'initial',
        retrocessionKind: 'standard',
        holdingRoutes: VCE3_ROUTES,
        notes: {
          subscriberKinds: '« Tout investisseur », article 6.3.',
          minimum:
            '« Engagement de souscription initial d’au moins vingt mille (20.000) euros », article 6.3.',
          holdingRoutes: VCE3_ROUTES_NOTE,
        },
      },
      // Insurers, professional clients, for unit-linked life or capitalisation contracts.
      C: {
        subscriberKinds: ['insurer'],
        professionalOnly: true,
        minimumAmount: 10_000_000,
        minimumBasis: 'initial',
        // As A's: the rules lower only E's and remove only D's (art. 6.3).
        retrocessionKind: 'standard',
        holdingRoutes: ['unit_linked'],
        source: '6.3, règlement du 01/01/2026',
        notes: {
          subscriberKinds: '« Toute société et compagnie d’assurances et mutuelles », article 6.3.',
          professionalOnly:
            '« Répondant à la définition de client professionnel au sens de l’article D. 533-11 du CMF », article 6.3.',
          minimum:
            '« Engagement de souscription initial d’au moins cent mille (100.000) euros », article 6.3.',
          holdingRoutes: '« En représentation d’unités de compte », article 6.3.',
        },
      },
      // Financial institutions with no recurring retrocession, natural or legal persons.
      D: {
        subscriberKinds: ['financial_institution', 'natural_person', 'legal_person'],
        minimumAmount: 25_000_000,
        minimumBasis: 'initial',
        retrocessionKind: 'none',
        holdingRoutes: VCE3_ROUTES,
        notes: {
          subscriberKinds:
            '« Des établissements financiers (sociétés d’assurances, mutuelles…) », « des personnes physiques » ou « des personnes morales », article 6.3.',
          minimum:
            '« Engagement de souscription initial d’au moins deux-cent cinquante mille (250.000) euros », article 6.3.',
          retrocessionKind:
            '« Qui ne perçoivent pas de rétrocession récurrente sur la Commission de Gestion », article 6.3.',
          holdingRoutes: VCE3_ROUTES_NOTE,
        },
      },
      // D's wording at 20 000 €: financial institutions with no recurring retrocession, natural
      // or legal persons (the January rules said insurers, with a lower retrocession).
      E: {
        subscriberKinds: ['financial_institution', 'natural_person', 'legal_person'],
        minimumAmount: 2_000_000,
        minimumBasis: 'initial',
        retrocessionKind: 'none',
        source: 'DIC de la part E de VCE 3 du 01/02/2026, section 5',
      },
      // « tout investisseur » (the January rules: insurers, or a bank's securities accounts).
      L: {
        subscriberKinds: ANY_INVESTOR,
        minimumAmount: 2_000_000,
        minimumBasis: 'initial',
        source: 'DIC de la part L de VCE 3 du 01/02/2026, section 5',
      },
    },
  },
  // VFC 3's rules, art. 6.2 and 6.3 (#619 points 4 and 13): A and E. B (carried interest) and F
  // (the management company's people) are not listed, so not seeded. Every minimum is « hors
  // droits d'entrée »: an order's amount is checked as entered (#654).
  'onevest-founders-club-3': {
    source: VFC3_RULES,
    classes: {
      // The distributors' retrocession of art. 23.4, at most 40 % of the management fee,
      // « ramenée à trente-six pour cent (36%) » in pure registered form: the agreement's rate.
      A: {
        subscriberKinds: ANY_INVESTOR,
        minimumAmount: 1_000_000,
        minimumBasis: 'initial',
        retrocessionKind: 'standard',
        holdingRoutes: VFC3_ROUTES,
        source: '6.2, 6.3 et 23.4, règlement agréé ELTIF le 10/04/2025',
        notes: {
          subscriberKinds: '« Tout investisseur », article 6.3.',
          minimum:
            '« Engagement de souscription initial d’au moins dix mille euros (10.000 €), hors droits d’entrée », article 6.3.',
          retrocessionKind:
            '« Rétrocession annuelle […] à raison de maximum quarante pour cent (40%) de la Commission de Gestion A », « ramenée à trente-six pour cent (36%) pour les souscriptions de parts A effectuées en nominatif pur », article 23.4.',
          holdingRoutes: VFC3_ROUTES_NOTE,
        },
      },
      // « Tout fonds d'investissement alternatif » with no minimum, or any investor committing
      // 500 000 € « et souscrivant (i) sans distributeur ou (ii) via un réseau de distributeurs ne
      // facturant pas de frais de commercialisation »: both conditions are the other investor's,
      // so an AIF is held to neither (#654). An AIF is a legal person to the class's kinds. Art.
      // 23.4 pays A's distributors only: no retrocession on E.
      E: {
        subscriberKinds: ANY_INVESTOR,
        minimumAmount: 50_000_000,
        minimumBasis: 'initial',
        conditionsWaivedFor: ['aif'],
        noDistributionFee: true,
        retrocessionKind: 'none',
        holdingRoutes: VFC3_ROUTES,
        source: '6.2, 6.3 et 23.4, règlement agréé ELTIF le 10/04/2025',
        notes: {
          subscriberKinds:
            '« Tout fonds d’investissement alternatif au sens de l’article L. 214-24 du Code monétaire et financier ainsi que […] tout investisseur », article 6.3.',
          minimum:
            '« Engagement de souscription initial d’au moins cinq cent mille d’euros (500.000 €) », article 6.3.',
          conditionsWaivedFor:
            '« Par tout fonds d’investissement alternatif au sens de l’article L. 214-24 du Code monétaire et financier ainsi que par tout investisseur prenant un engagement de souscription initial d’au moins cinq cent mille d’euros (500.000 €) et souscrivant […] », article 6.3.',
          noDistributionFee:
            '« Souscrivant (i) sans distributeur ou (ii) via un réseau de distributeurs ne facturant pas de frais de commercialisation », article 6.3.',
          retrocessionKind:
            '« Les intermédiaires chargés de la commercialisation des parts A perçoivent une rétrocession annuelle […] », article 23.4.',
          holdingRoutes: VFC3_ROUTES_NOTE,
        },
      },
    },
  },
  // VFO 3's rules, art. 6.1 to 6.3 (#619 points 4 and 6). A, C and E count the holder's
  // « montant total de souscription dans le Fonds », « hors droit d'entrée », A's up to
  // 249 999 € (art. 6.2 and 6.3; #654). A, C, D and E's
  // holders commit « à réinvestir dans le Fonds conformément à l'Article 6.4.2 », which no order
  // asks. The articles set no retrocession for A and C: left unsaid. B and F are the team's, not
  // listed, so not seeded.
  'onevest-flexible-opportunities-3': {
    source: VFO3_RULES,
    classes: {
      A: {
        subscriberKinds: ['natural_person', 'legal_person'],
        minimumAmount: 1_000_000,
        maximumAmount: 24_999_900,
        minimumBasis: 'cumulated',
        holdingRoutes: VFO3_ROUTES,
        notes: {
          subscriberKinds:
            '« Réservées aux personnes physiques et aux personnes morales », article 6.2.',
          minimum:
            '« Un montant total de souscription dans le Fonds compris entre dix mille (10.000) euros et deux cent quarante-neuf mille neuf cent quatre-vingt-dix-neuf (249.999) euros (hors droit d’entrée) », article 6.2.',
          maximum:
            '« Un même Investisseur ne pourra souscrire pendant la Période de Souscription […] un nombre de parts de catégorie A représentant une souscription totale dans le Fonds d’un montant […] supérieur à deux cent quarante-neuf mille neuf cent quatre-vingt-dix-neuf (249.999) euros (hors droit d’entrée) », article 6.3.',
          minimumBasis: '« Montant total de souscription dans le Fonds », article 6.2.',
          holdingRoutes: VFO3_ROUTES_NOTE,
        },
      },
      C: {
        subscriberKinds: ['natural_person', 'legal_person'],
        minimumAmount: 25_000_000,
        minimumBasis: 'cumulated',
        holdingRoutes: VFO3_ROUTES,
        notes: {
          subscriberKinds:
            '« Réservées aux personnes physiques et aux personnes morales », article 6.2.',
          minimum:
            '« Un montant total de souscription dans le Fonds au moins égal à deux cent cinquante mille (250.000) euros (hors droit d’entrée) », article 6.2.',
          minimumBasis: '« Montant total de souscription dans le Fonds », article 6.2.',
          holdingRoutes: VFO3_ROUTES_NOTE,
        },
      },
      // Insurers, professional clients (CMF D. 533-11), for unit-linked life, capitalisation or
      // retirement contracts, an initial commitment of 250 000 €. Tied to those contracts, as
      // VCE 3's C: life insurance is out of the platform's scope, so no order takes it here.
      D: {
        subscriberKinds: ['insurer'],
        professionalOnly: true,
        minimumAmount: 25_000_000,
        minimumBasis: 'initial',
        holdingRoutes: ['unit_linked'],
        notes: {
          subscriberKinds: '« Toute société et compagnie d’assurances et mutuelles », article 6.2.',
          professionalOnly:
            '« Répondant à la définition de client professionnel au sens de l’article D.533-11 du CMF », article 6.2.',
          minimum:
            '« Engagement de souscription initial au moins égal à deux cent cinquante mille (250.000) euros (hors droit d’entrée) », article 6.2.',
          holdingRoutes:
            '« Souscrivant en représentation d’unités de compte […] de contrats d’assurances sur la vie, de capitalisation ou de produits d’épargne retraite », article 6.2.',
        },
      },
      // Issued when « un adhérent ou un bénéficiaire » of a unit-linked contract asks an insurer
      // holding D for the units in kind: held by the policyholder, never subscribed, so no order
      // takes it. The 10 % its holder's family may not have held is not carried (#654).
      D2: {
        subscriberKinds: ['natural_person', 'legal_person'],
        inKindOnly: true,
        holdingRoutes: ['pure_registered', 'securities_account'],
        source: '6.2, règlement agréé le 19/07/2022',
        notes: {
          subscriberKinds:
            '« Émises en cas de demande de remise en parts formulée auprès d’une Entreprise d’Assurance Porteur de Parts D par un adhérent ou un bénéficiaire », article 6.2.',
          holdingRoutes:
            '« Elles peuvent être inscrites en compte nominatif pur ou en compte nominatif administré », article 6.2.',
        },
      },
      // As C, subscribed so that no recurring retrocession is paid.
      E: {
        subscriberKinds: ['natural_person', 'legal_person'],
        minimumAmount: 25_000_000,
        minimumBasis: 'cumulated',
        retrocessionKind: 'none',
        holdingRoutes: VFO3_ROUTES,
        notes: {
          subscriberKinds:
            '« Réservées aux personnes physiques et aux personnes morales », article 6.2.',
          minimum:
            '« Un montant total de souscription dans le Fonds au moins égal à deux cent cinquante mille (250.000) euros (hors droit d’entrée) », article 6.2.',
          minimumBasis: '« Montant total de souscription dans le Fonds », article 6.2.',
          retrocessionKind:
            '« De telle sorte qu’aucune rétrocession récurrente sur la Commission de Gestion ne sera réalisée », article 6.2.',
          holdingRoutes: VFO3_ROUTES_NOTE,
        },
      },
    },
  },
}

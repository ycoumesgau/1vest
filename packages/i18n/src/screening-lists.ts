/**
 * The lists a live screening's match comes from, by the provider's code (D3 v188
 * `BO-43-source-etats`, #805): named in plain words with their country or body, the code shown
 * below for the audit trail. A code with no name here keeps its code and says so
 * (`bo.hit.list.unnamed`), never a guessed name. The English follows the provider's titles
 * (https://www.opensanctions.org/datasets/, read on 7 December 2026); the French, D3's three
 * drawn names and the same pattern for the others.
 */
const LISTS: Record<string, [fr: string, en: string]> = {
  // Sanctions and asset freezes.
  us_ofac_sdn: ['OFAC, liste SDN (États-Unis)', 'OFAC, SDN list (United States)'],
  us_ofac_cons: [
    'OFAC, liste consolidée hors SDN (États-Unis)',
    'OFAC, consolidated non-SDN list (United States)',
  ],
  us_trade_csl: [
    'Liste consolidée de contrôle du commerce (États-Unis)',
    'Consolidated Screening List (United States)',
  ],
  us_bis_denied: [
    'BIS, personnes privées d’exportation (États-Unis)',
    'BIS, Denied Persons List (United States)',
  ],
  us_state_terrorist_orgs: [
    'Organisations terroristes étrangères, Département d’État (États-Unis)',
    'Foreign Terrorist Organizations, State Department (United States)',
  ],
  us_fincen_special_measures: [
    'FinCEN, mesures spéciales (États-Unis)',
    'FinCEN, special measures (United States)',
  ],
  eu_fsf: ['Gel des avoirs de l’Union européenne', 'European Union asset freeze'],
  eu_journal_sanctions: [
    'Sanctions publiées au Journal officiel de l’Union européenne',
    'Sanctions in the Official Journal of the European Union',
  ],
  eu_sanctions_map: ['Carte des sanctions de l’Union européenne', 'EU Sanctions Map'],
  eu_travel_bans: ['Interdictions de voyager de l’Union européenne', 'European Union travel bans'],
  fr_tresor_gels_avoir: ['Gel des avoirs (France)', 'Asset freeze (France)'],
  gb_fcdo_sanctions: ['Sanctions du Royaume-Uni (FCDO)', 'United Kingdom sanctions (FCDO)'],
  gb_hmt_invbans: [
    'Interdictions d’investissement, Trésor britannique (Royaume-Uni)',
    'Investment bans, HM Treasury (United Kingdom)',
  ],
  un_sc_sanctions: [
    'Sanctions du Conseil de sécurité des Nations unies',
    'United Nations Security Council sanctions',
  ],
  ch_seco_sanctions: ['Sanctions du SECO (Suisse)', 'SECO sanctions (Switzerland)'],
  ch_fiaa_freezes: [
    'Gel des avoirs de personnes politiquement exposées étrangères (Suisse)',
    'Asset freezes of foreign politically exposed persons (Switzerland)',
  ],
  ca_dfatd_sema_sanctions: [
    'Sanctions autonomes consolidées (Canada)',
    'Consolidated autonomous sanctions (Canada)',
  ],
  au_dfat_sanctions: [
    'Liste consolidée des sanctions (Australie)',
    'Consolidated sanctions list (Australia)',
  ],
  jp_mof_sanctions: ['Sanctions économiques (Japon)', 'Economic sanctions (Japan)'],
  ua_nsdc_sanctions: [
    'Registre des sanctions du NSDC (Ukraine)',
    'NSDC register of sanctions (Ukraine)',
  ],
  be_fod_sanctions: ['Sanctions financières (Belgique)', 'Financial sanctions (Belgium)'],
  mc_fund_freezes: ['Gel des fonds (Monaco)', 'Fund freezes (Monaco)'],
  pl_mswia_sanctions: ['Liste de sanctions (Pologne)', 'Sanctions list (Poland)'],
  nl_terrorism_list: [
    'Liste nationale de sanctions terrorisme (Pays-Bas)',
    'National terrorism sanctions list (Netherlands)',
  ],
  // Exclusions and wanted persons.
  interpol_red_notices: ['Notices rouges d’Interpol', 'Interpol Red Notices'],
  eu_edes: [
    'Système de détection précoce et d’exclusion (Union européenne)',
    'Early Detection and Exclusion System (European Union)',
  ],
  ebrd_ineligible: ['Entités exclues par la BERD', 'EBRD ineligible entities'],
  // Politically exposed persons.
  wd_peps: ['Personnes politiquement exposées, Wikidata', 'Politically exposed persons, Wikidata'],
  wd_categories: [
    'Personnes de catégories pertinentes, Wikidata',
    'Persons in relevant categories, Wikidata',
  ],
  everypolitician: ['Parlementaires, EveryPolitician', 'Legislators, EveryPolitician'],
  fr_maires: ['Maires (France)', 'Mayors (France)'],
  fr_assemblee: ['Députés de l’Assemblée nationale (France)', 'National Assembly (France)'],
  fr_senat: ['Sénateurs (France)', 'Senators (France)'],
  fr_hatvp_declarations: [
    'Déclarations d’intérêts à la HATVP (France)',
    'HATVP declarations of interests (France)',
  ],
  eu_public_functions: [
    'Fonctions publiques importantes (Union européenne)',
    'Prominent public functions (European Union)',
  ],
  eu_meps: ['Députés au Parlement européen', 'Members of the European Parliament'],
  un_ga_protocol: [
    'Chefs d’État, de gouvernement et ministres des affaires étrangères (Nations unies)',
    'Heads of State, Heads of Government and Ministers for Foreign Affairs (United Nations)',
  ],
  gb_commons: ['Chambre des communes (Royaume-Uni)', 'House of Commons (United Kingdom)'],
  de_bundestag: ['Membres du Bundestag (Allemagne)', 'Members of the Bundestag (Germany)'],
  us_cia_world_leaders: [
    'Dirigeants du monde, CIA (États-Unis)',
    'World Leaders, CIA (United States)',
  ],
}

const keys = (i: 0 | 1) =>
  Object.fromEntries(
    Object.entries(LISTS).map(([code, names]) => [`screening.list.${code}`, names[i]]),
  )

export const screeningListsFr = keys(0)
export const screeningListsEn = keys(1)

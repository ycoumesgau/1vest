import { JOURNEY_NAMESAKES } from '../files/namesakes'

/**
 * The reserve of names (PRD 50, 6.4 [D], point 6 of the seven the owner answered on 7 December
 * 2026: « Ça marche »): the people a journey's start makes its file's client from, invented in
 * advance and screened as the seed's are (`seed/personas.ts`). Screened on 7 December 2026:
 * against OpenSanctions (sanctions and PEP lists), no candidate shares a full name (the nearest
 * share a first name or a surname only, under 0.57; « Gaspard Tréhorel » and « Apolline
 * Sauvanet » were renamed, their surnames those of listed local officials); on the web, no page
 * names any of them.
 *
 * Two lists: `RESERVE` for every journey to play, and `LOOKALIKES`, the short list of journey J1,
 * whose names resemble an entry of a list (`files/namesakes.ts`, invented as they are) so that its
 * step 6 has a possible match to clear. When a list is used up, a name serves again: two files
 * of one name are told apart by their reference and their date of birth, moved on each round.
 */
export type ReservePerson = {
  civility: 'M.' | 'Mme'
  firstNames: string
  lastName: string
  /** The first round's; a later round moves it (`personOf`). */
  birthDate: string
  birthPlace: string
  /** The commune's INSEE code and its department, as INV-41 asks them. */
  birthCommune: string
  birthDepartment: string
  /** Where they live, on the demo's street (« rue de la Démonstration »). */
  postalCode: string
  city: string
  profession: string
  /** NAF section, as INV-42 asks it. */
  sector: string
  professionalStatus: 'employee' | 'self_employed' | 'executive' | 'retired'
}

const person = (
  civility: ReservePerson['civility'],
  firstNames: string,
  lastName: string,
  birthDate: string,
  [birthPlace, birthCommune, birthDepartment, postalCode]: [string, string, string, string],
  profession: string,
  sector: string,
  professionalStatus: ReservePerson['professionalStatus'] = 'employee',
): ReservePerson => ({
  civility,
  firstNames,
  lastName,
  birthDate,
  birthPlace,
  birthCommune,
  birthDepartment,
  postalCode,
  city: birthPlace,
  profession,
  sector,
  professionalStatus,
})

const LYON: [string, string, string, string] = ['Lyon', '69123', '69', '69003']
const NANTES: [string, string, string, string] = ['Nantes', '44109', '44', '44000']
const BORDEAUX: [string, string, string, string] = ['Bordeaux', '33063', '33', '33000']
const LILLE: [string, string, string, string] = ['Lille', '59350', '59', '59000']
const RENNES: [string, string, string, string] = ['Rennes', '35238', '35', '35000']
const TOULOUSE: [string, string, string, string] = ['Toulouse', '31555', '31', '31000']
const GRENOBLE: [string, string, string, string] = ['Grenoble', '38185', '38', '38000']
const DIJON: [string, string, string, string] = ['Dijon', '21231', '21', '21000']

export const RESERVE: readonly ReservePerson[] = [
  person(
    'Mme',
    'Hortense',
    'Vallauri',
    '1971-05-14',
    LYON,
    'Pharmacienne',
    'naf_q',
    'self_employed',
  ),
  person('M.', 'Gaspard', 'Lhermitault', '1968-11-02', NANTES, 'Ingénieur', 'naf_c'),
  person('Mme', 'Ondine', 'Carvallec', '1979-02-23', RENNES, 'Avocate', 'naf_m', 'self_employed'),
  person(
    'M.',
    'Aurèle',
    'Montbrison',
    '1963-08-30',
    BORDEAUX,
    'Directeur financier',
    'naf_k',
    'executive',
  ),
  person(
    'Mme',
    'Félicie',
    'Langevold',
    '1975-12-09',
    LILLE,
    'Architecte',
    'naf_m',
    'self_employed',
  ),
  person('M.', 'Bastien', 'Orsoly', '1982-04-17', TOULOUSE, 'Ingénieur', 'naf_j'),
  person(
    'Mme',
    'Clémence',
    'Arnevault',
    '1966-09-05',
    GRENOBLE,
    'Médecin',
    'naf_q',
    'self_employed',
  ),
  person(
    'M.',
    'Théophile',
    'Kervadec',
    '1958-03-21',
    RENNES,
    'Ancien chef d’entreprise',
    'naf_g',
    'retired',
  ),
  person(
    'Mme',
    'Isaure',
    'Delpérier',
    '1984-07-11',
    DIJON,
    'Cadre commerciale',
    'naf_g',
    'executive',
  ),
  person('M.', 'Lucien', 'Faverolle', '1961-01-28', LYON, 'Notaire', 'naf_m', 'self_employed'),
  person('Mme', 'Apolline', 'Mervaillac', '1977-10-03', BORDEAUX, 'Ingénieure', 'naf_d'),
  person(
    'M.',
    'Edmond',
    'Rivaroux',
    '1955-06-12',
    GRENOBLE,
    'Ancien cadre bancaire',
    'naf_k',
    'retired',
  ),
]

/** J1's clients: each name finds its invented namesake (`files/namesakes.ts`), in that order. */
export const LOOKALIKES: readonly ReservePerson[] = [
  person(
    'Mme',
    'Agathe',
    'Fontanieu',
    '1972-09-16',
    LYON,
    'Dirigeante d’entreprise',
    'naf_g',
    'executive',
  ),
  person(
    'M.',
    'Romain',
    'Kerbastard',
    '1969-02-08',
    NANTES,
    'Chirurgien-dentiste',
    'naf_q',
    'self_employed',
  ),
  person('Mme', 'Héloïse', 'Darmentière', '1976-05-25', LILLE, 'Ingénieure', 'naf_c'),
  person('Mme', 'Solange', 'Brévinière', '1964-12-01', DIJON, 'Professeure', 'naf_p'),
]

/** Days a later round moves the birth date by: two files of one name never share it. */
const ROUND_DAYS = 41

/**
 * The person of the `n`-th file made from a list (from 0): its name in turn, and from the second
 * round on, a birth date moved by a few weeks a round, so that the client's rule (« same name and
 * date of birth », PAR-22) never takes a new file for an earlier one.
 */
export function personOf(list: readonly ReservePerson[], n: number): ReservePerson {
  const base = list[n % list.length] as ReservePerson
  const round = Math.floor(n / list.length)
  if (round === 0) return base
  const moved = new Date(
    Date.parse(`${base.birthDate}T00:00:00Z`) + round * ROUND_DAYS * 86_400_000,
  )
  return { ...base, birthDate: moved.toISOString().slice(0, 10) }
}

/** Every look-alike has its namesake: a list changed on one side only is caught here. */
export const lookalikesNamed = () =>
  LOOKALIKES.every((p) => JOURNEY_NAMESAKES.some((n) => n.name === `${p.firstNames} ${p.lastName}`))

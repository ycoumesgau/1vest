import type { ScreeningMatch } from './screening'

/**
 * The demonstration's namesakes (foundations 14; PRD 50, 6.4): entries of a list that a demo
 * person's name resembles, each spelled a little differently, born elsewhere and earlier, so that
 * a screening finds a possible match that compliance clears as such (BO-43). Invented, as every
 * person of the demo: no list holds them, and wherever they show they are marked « Exemple de
 * démonstration » (`example`), so that no one takes one for an entry of a real list.
 *
 * Scenario S-B's persona, and the short list of journey J1's clients (`demo/reserve.ts`), whose
 * file is prepared so that its step 6 has a match to clear. Screened on 7 December 2026 against
 * OpenSanctions (sanctions and PEP lists): no candidate for the clients' names nor for these
 * spellings (« Victor Lanserac » was dropped: 0.74 on another listed person's name).
 */
export type Namesake = {
  readonly name: string
  readonly match: Readonly<Omit<ScreeningMatch, 'topics' | 'details'>> & {
    readonly topics: readonly string[]
    readonly details: Readonly<Record<string, unknown>>
  }
}

export const SB_NAMESAKE = {
  name: 'Étienne Rouvière',
  match: {
    providerEntityId: 'DEMO-NAMESAKE-2',
    name: 'Etienne ROUVIER',
    scoreBp: 7400,
    topics: ['role.pep'],
    details: {
      birthDate: '1951-06-02',
      birthPlace: 'Saint-Étienne',
      nationality: 'FR',
      position: 'Conseiller régional (2004-2010)',
    },
  },
} as const

/** J1's clients (`demo/reserve.ts`, `LOOKALIKES`) and their namesakes, by the client's name. */
export const JOURNEY_NAMESAKES: readonly Namesake[] = [
  {
    name: 'Agathe Fontanieu',
    match: {
      providerEntityId: 'DEMO-NAMESAKE-J1-1',
      name: 'Agathe FONTANIEUX',
      scoreBp: 7600,
      topics: ['role.pep'],
      details: {
        birthDate: '1949-03-11',
        birthPlace: 'Rodez',
        nationality: 'FR',
        position: 'Adjointe au maire (2001-2008)',
      },
    },
  },
  {
    name: 'Romain Kerbastard',
    match: {
      providerEntityId: 'DEMO-NAMESAKE-J1-2',
      name: 'Romain KERBASTART',
      scoreBp: 7300,
      topics: ['role.pep'],
      details: {
        birthDate: '1955-10-27',
        birthPlace: 'Quimper',
        nationality: 'FR',
        position: 'Conseiller départemental (2008-2015)',
      },
    },
  },
  {
    name: 'Héloïse Darmentière',
    match: {
      providerEntityId: 'DEMO-NAMESAKE-J1-3',
      name: 'Heloise DARMENTIERES',
      scoreBp: 7500,
      topics: ['role.pep'],
      details: {
        birthDate: '1952-01-19',
        birthPlace: 'Amiens',
        nationality: 'FR',
        position: 'Conseillère régionale (2004-2010)',
      },
    },
  },
  {
    name: 'Solange Brévinière',
    match: {
      providerEntityId: 'DEMO-NAMESAKE-J1-4',
      name: 'Solange BREVINIERES',
      scoreBp: 7200,
      topics: ['role.pep'],
      details: {
        birthDate: '1947-07-05',
        birthPlace: 'Tours',
        nationality: 'FR',
        position: 'Maire (1995-2001)',
      },
    },
  },
]

/** A name compared without case, accents or extra spaces. */
export const plainName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

/** The invented namesake a person's name finds, a copy each time; none for any other name. */
export function namesakeOf(subject: { kind: string; name: string }): ScreeningMatch | null {
  if (subject.kind !== 'person') return null
  const found = [SB_NAMESAKE, ...JOURNEY_NAMESAKES].find(
    (n) => plainName(n.name) === plainName(subject.name),
  )
  if (!found) return null
  return { ...found.match, topics: [...found.match.topics], details: { ...found.match.details } }
}

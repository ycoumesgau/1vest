import { FICTITIOUS_IBAN } from '../seed/people'
import type { PieceClient } from './pieces'
import { personOf, RESERVE, type ReservePerson } from './reserve'

/**
 * The client of a journey's file as the guide's examples and pieces speak of them (PRD 50, 4.1
 * rule 2 and 6.4): a person of the reserve, with the file's own numbers (`n`, the reference that
 * tells two files of one name apart). A start that makes the file takes the reserve's next name
 * (`prepare.ts`); a run whose client the visitor creates (J2, J3) takes the run's own
 * (`runPerson`), which the examples fill in for them.
 */
export type ExamplePerson = {
  person: ReservePerson
  /** The round's date of birth (`personOf`). */
  birthDate: string
  n: number
  /** The identity document's end, when the journey sets it (J10: two days before the start). */
  idExpiresOn?: string
}

const DAY = 86_400_000
const isoDay = (d: Date) => d.toISOString().slice(0, 10)
const daysBefore = (now: Date, days: number) => new Date(now.getTime() - days * DAY)
/** The day `years` later (or before): a 29 February with no match in that year gives 1 March. */
export const yearsAfter = (day: string, years: number) => {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCFullYear(d.getUTCFullYear() + years)
  return isoDay(d)
}

/** Rounds of the reserve a run's own person is taken from: forty dates of birth for each name. */
const ROUNDS = 40

/**
 * The run's own person (J2, J3): the reserve's name its id points to, in one of forty rounds, so
 * that two runs seldom share a name and a date of birth. The same run always gets the same one.
 */
export function runPerson(runId: string): ExamplePerson {
  const n = Number.parseInt(runId.replace(/-/g, '').slice(0, 8), 16) % (RESERVE.length * ROUNDS)
  const person = personOf(RESERVE, Number.isNaN(n) ? 0 : n)
  return { person, birthDate: person.birthDate, n: Number.isNaN(n) ? 0 : n }
}

/** The mobile of the file's client: the demo's series, numbered by the file. */
export const phoneOf = (n: number) => `+3363998${String(1000 + (n % 9000)).padStart(4, '0')}`

/** What the pieces say of the client: their file's own values. */
export function pieceClient(c: ExamplePerson, at: Date): PieceClient {
  const issued = isoDay(daysBefore(at, 3 * 365))
  return {
    civility: c.person.civility,
    firstNames: c.person.firstNames,
    lastName: c.person.lastName,
    birthDate: c.birthDate,
    birthPlace: c.person.birthPlace,
    address: {
      line1: `${(c.n % 89) + 2} rue de la Démonstration`,
      postalCode: c.person.postalCode,
      city: c.person.city,
    },
    idNumber: `DEMO${String(c.n + 100).padStart(8, '0')}`,
    idIssuedOn: c.idExpiresOn
      ? yearsAfter(isoDay(new Date(Date.parse(`${c.idExpiresOn}T00:00:00Z`) + DAY)), -10)
      : issued,
    idExpiresOn:
      c.idExpiresOn ?? isoDay(new Date(Date.parse(`${yearsAfter(issued, 10)}T00:00:00Z`) - DAY)),
    iban: FICTITIOUS_IBAN,
    bic: 'DEMOFRPP',
  }
}

/** The pieces filed in the file, by kind, and what they say: a block names the one it rests on. */
export type FiledPieces = {
  client: PieceClient
  identity?: string
  address?: string
  bank?: string
}

/**
 * The client's six blocks, as they answer them with their pieces (INV-41 to INV-45). Without a
 * piece filed, a block names none: the guide's example (DL-08) gives the values, the page keeps
 * the piece the visitor dropped.
 */
export function blocksOf(c: ExamplePerson, pieces: FiledPieces, at: Date) {
  const received = isoDay(at)
  const p = c.person
  const id = pieces.client
  const tin = `${String(c.n + 1).padStart(4, '0')}000000000`.slice(0, 13)
  const filed = (documentId: string | undefined, both = false) =>
    documentId
      ? {
          documentId,
          ...(both ? { backDocumentId: documentId } : {}),
          source: 'client_upload',
          receivedOn: received,
        }
      : {}
  return [
    {
      kind: 'identity' as const,
      validUntil: id.idExpiresOn,
      data: {
        civility: id.civility,
        firstNames: id.firstNames,
        lastName: id.lastName,
        birthName: id.lastName,
        birthDate: c.birthDate,
        birthCountry: 'FR',
        birthCommune: p.birthCommune,
        birthPlace: p.birthPlace,
        birthDepartment: p.birthDepartment,
        nationalities: ['FR'],
        idDocument: {
          type: 'identity_card',
          number: id.idNumber,
          issuingCountry: 'FR',
          issuedOn: id.idIssuedOn,
          expiresOn: id.idExpiresOn,
          effectiveExpiresOn: id.idExpiresOn,
          ...filed(pieces.identity, true),
        },
      },
    },
    {
      kind: 'contact' as const,
      data: {
        address: { ...id.address, country: 'FR' },
        phone: phoneOf(c.n),
        proof: {
          type: 'energy_bill',
          date: isoDay(daysBefore(at, 12)),
          ...filed(pieces.address),
        },
      },
    },
    {
      kind: 'wealth_and_source_of_funds' as const,
      data: {
        professionalStatus: p.professionalStatus,
        profession: p.profession,
        sector: p.sector,
        ...(p.professionalStatus === 'executive' ? { company: 'Atelier de la Démonstration' } : {}),
        incomeBand: '100k_to_150k',
        netWealthBand: 'over_1m',
        financialAssetsBand: '300k_to_1m',
        debtServiceBand: 'none',
        sourceOfFunds: ['savings'],
      },
    },
    {
      kind: 'tax_residence' as const,
      data: { residences: [{ country: 'FR', tin }], usPerson: false, selfCertification: true },
    },
    { kind: 'pep_status' as const, data: { isPep: false, closeToPep: false } },
    {
      kind: 'bank_details' as const,
      data: {
        iban: FICTITIOUS_IBAN,
        bic: 'DEMOFRPP',
        accountHolder: `${id.firstNames} ${id.lastName}`,
        ...filed(pieces.bank),
      },
    },
  ]
}

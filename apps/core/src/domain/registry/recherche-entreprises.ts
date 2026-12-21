import type { OfficerRole, RegistryCompany, RegistryOfficer } from './types'

/**
 * The public company register as the State's open API « Recherche d'entreprises » serves it
 * (https://recherche-entreprises.api.gouv.fr, DINUM): the SIRENE directory of INSEE and the
 * officers of the national register (RNE), with no key, at 7 requests a second. It gives no
 * share capital: `shareCapital` stays null for a real company. Read 6 December 2026.
 */
export const RECHERCHE_ENTREPRISES_URL = 'https://recherche-entreprises.api.gouv.fr'

/** Results asked per search: a short list to choose from (the API allows up to 25). */
export const SEARCH_PER_PAGE = 10

/** How long the register may take to answer before the search says it failed. */
export const REGISTER_TIMEOUT_MS = 10_000

type Fetch = typeof fetch

type Officer = {
  type_dirigeant?: unknown
  nom?: unknown
  prenoms?: unknown
  denomination?: unknown
  qualite?: unknown
}

type Result = {
  siren?: unknown
  nom_raison_sociale?: unknown
  nom_complet?: unknown
  nature_juridique?: unknown
  date_creation?: unknown
  activite_principale?: unknown
  etat_administratif?: unknown
  siege?: {
    numero_voie?: unknown
    indice_repetition?: unknown
    type_voie?: unknown
    libelle_voie?: unknown
    complement_adresse?: unknown
    code_postal?: unknown
    libelle_commune?: unknown
  } | null
  dirigeants?: unknown
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** The register's « qualité » read as the demo's roles; any other is `other`, with its words. */
export function roleOf(title: string): OfficerRole {
  const plain = title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
  if (/^president/.test(plain)) return 'president'
  // « Directeur général », not « Directeur général délégué », a deputy, kept as `other`.
  if (/^(directeur general|directrice generale)$/.test(plain.trim())) return 'chief_executive'
  if (/^gerant/.test(plain)) return 'manager'
  return 'other'
}

/** An auditor is in the register's list, but is no officer of the company. */
const AUDITOR = /commissaire aux comptes/i

/** A name as the register prints it, first names first: « Jean Pierre DUPONT ». */
function officerOf(o: Officer): RegistryOfficer | null {
  const title = text(o.qualite) ?? ''
  if (AUDITOR.test(title)) return null
  const company = o.type_dirigeant === 'personne morale'
  const name = company
    ? text(o.denomination)
    : [text(o.prenoms), text(o.nom)].filter(Boolean).join(' ') || null
  if (!name) return null
  return {
    name,
    role: roleOf(title),
    title,
    kind: company ? 'company' : 'person',
    personId: null,
    civility: null,
  }
}

/** A result as the demo reads a company; null when it carries no SIREN. */
export function companyOf(r: Result): RegistryCompany | null {
  const siren = text(r.siren)
  if (!siren || !/^\d{9}$/.test(siren)) return null
  const seat = r.siege ?? null
  const street = seat
    ? [seat.numero_voie, seat.indice_repetition, seat.type_voie, seat.libelle_voie]
        .map(text)
        .filter(Boolean)
        .join(' ')
    : ''
  const city = text(seat?.libelle_commune)
  const code = text(r.nature_juridique)
  return {
    registrationNumber: siren,
    legalName: text(r.nom_raison_sociale) ?? text(r.nom_complet) ?? siren,
    // Named on screen through `registry.form.<code>` (i18n): the register gives the code alone.
    legalForm: null,
    legalFormCode: code,
    registeredOn: text(r.date_creation),
    activityCode: text(r.activite_principale),
    address: city
      ? {
          line1: street || (text(seat?.complement_adresse) ?? ''),
          postalCode: text(seat?.code_postal) ?? '',
          city,
          country: 'FR',
        }
      : null,
    officers: Array.isArray(r.dirigeants)
      ? r.dirigeants.flatMap((o) => {
          const officer = o && typeof o === 'object' ? officerOf(o as Officer) : null
          return officer ? [officer] : []
        })
      : [],
    shareCapital: null,
    active: r.etat_administratif !== 'C',
  }
}

/** The register's search: by name, or by a SIREN, which finds that company alone. */
export function rechercheEntreprises({
  fetchImpl = fetch,
  baseUrl = RECHERCHE_ENTREPRISES_URL,
  timeoutMs = REGISTER_TIMEOUT_MS,
}: {
  fetchImpl?: Fetch
  baseUrl?: string
  timeoutMs?: number
} = {}) {
  async function search(q: string): Promise<RegistryCompany[]> {
    const url = new URL(`${baseUrl}/search`)
    url.searchParams.set('q', q)
    url.searchParams.set('per_page', String(SEARCH_PER_PAGE))
    url.searchParams.set('page', '1')
    const res = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) throw new Error(`recherche-entreprises: ${res.status}`)
    const body = (await res.json()) as { results?: unknown }
    if (!Array.isArray(body.results)) throw new Error('recherche-entreprises: no results')
    return body.results.flatMap((r) => {
      const c = r && typeof r === 'object' ? companyOf(r as Result) : null
      return c ? [c] : []
    })
  }
  return {
    search,
    /** One company by its SIREN, or null when the register holds none. */
    async lookup(siren: string): Promise<RegistryCompany | null> {
      return (await search(siren)).find((c) => c.registrationNumber === siren) ?? null
    },
  }
}

export type RegisterSource = ReturnType<typeof rechercheEntreprises>

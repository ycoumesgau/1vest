import { and, desc, eq, ilike, inArray, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type RegisterSource, rechercheEntreprises, roleOf } from './recherche-entreprises'
import { fictitiousSiren, sirenOf } from './siren'
import type { OfficerRole, RegistryAnswer, RegistryCompany, RegistryOfficer } from './types'

/**
 * The company register of the demo (foundations 8.2; ADR `2026-12-06-company-register.md`): the
 * demo's companies are fictitious and answered by the demo's own data, a real company by the
 * public register, read only (foundations, open point 20 (e)). A number that fails the SIREN's
 * check is the demo's (`siren.ts`); one that passes it is asked of the register. A search by name
 * gives the demo's companies first, then the register's.
 */

/** The register asked when none is given: the State's open API. */
const defaultSource = (): RegisterSource => rechercheEntreprises()

/** The minimum a name search needs, as the open API refuses shorter queries. */
export const MIN_QUERY = 3

const ROLES: readonly OfficerRole[] = ['president', 'chief_executive', 'manager']

/**
 * The demo's companies a reader may see (foundations, open point 20 (d): nothing of a record kept
 * elsewhere is shown): `all` for a caller whose rights reach every company (compliance), or the
 * ids of the organisations the caller's rights reach. Required, so that no consumer lists another
 * tenant's company by forgetting it; the register's real companies are not the demo's records.
 */
export type Reach = 'all' | readonly string[]

const within = (reach: Reach) =>
  reach === 'all'
    ? undefined
    : reach.length > 0
      ? inArray(t.organisation.id, [...reach])
      : sql`false`

/** The register's identity of the demo's companies: their organisation and their file's block. */
async function demoCompanies(
  db: Database,
  reach: Reach,
  where: ReturnType<typeof and>,
): Promise<Extract<RegistryAnswer, { origin: 'demo' }>[]> {
  const orgs = await db
    .select({
      id: t.organisation.id,
      legalName: t.organisation.legalName,
      legalForm: t.organisation.legalForm,
      number: t.organisation.registrationNumber,
      address: t.organisation.address,
      holderId: t.holder.id,
    })
    .from(t.organisation)
    .leftJoin(t.holder, eq(t.holder.organisationId, t.organisation.id))
    .where(and(eq(t.organisation.kind, 'legal_entity'), within(reach), where))
    .orderBy(t.organisation.legalName)
    .limit(20)
  if (orgs.length === 0) return []
  const holderIds = orgs.flatMap((o) => (o.holderId ? [o.holderId] : []))
  // What the register says of it: the latest block its file holds from the register, superseded
  // or not (a preparer's version replaces it in the file, not in the register).
  const blocks =
    holderIds.length > 0
      ? await db
          .select({ holderId: t.investorFile.holderId, data: t.fileBlock.data })
          .from(t.fileBlock)
          .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
          .where(
            and(
              inArray(t.investorFile.holderId, holderIds),
              eq(t.fileBlock.kind, 'identity'),
              eq(t.fileBlock.source, 'registry'),
            ),
          )
          .orderBy(desc(t.fileBlock.createdAt), desc(t.fileBlock.version))
      : []
  const registry = new Map<string, Record<string, unknown>>()
  for (const b of blocks) if (!registry.has(b.holderId)) registry.set(b.holderId, b.data)
  const officerIds = [...registry.values()].flatMap((d) => officersIn(d).map((o) => o.personId))
  const people =
    officerIds.length > 0
      ? await db
          .select({
            id: t.person.id,
            first: t.person.firstNames,
            last: t.person.lastName,
            civility: t.person.civility,
          })
          .from(t.person)
          .where(inArray(t.person.id, officerIds))
      : []
  // An organisation held twice (no unique holder per organisation) is listed once.
  const once = orgs.filter((o, i) => orgs.findIndex((x) => x.id === o.id) === i)
  return once.map((o) => {
    const data = (o.holderId && registry.get(o.holderId)) || {}
    const officers: RegistryOfficer[] = officersIn(data).flatMap((ref) => {
      const p = people.find((x) => x.id === ref.personId)
      if (!p) return []
      const role = (ROLES as readonly string[]).includes(ref.role)
        ? (ref.role as OfficerRole)
        : roleOf(ref.role)
      return [
        {
          name: `${p.first} ${p.last}`,
          role,
          title: ref.role,
          kind: 'person' as const,
          personId: p.id,
          civility: p.civility ?? null,
        },
      ]
    })
    const city = text(data.city)
    return {
      origin: 'demo' as const,
      organisationId: o.id,
      holderId: o.holderId,
      company: {
        registrationNumber: sirenOf(o.number ?? '') ?? o.number ?? null,
        legalName: text(data.legalName) ?? o.legalName,
        legalForm: text(data.legalForm) ?? o.legalForm,
        legalFormCode: null,
        registeredOn: text(data.registeredOn),
        activityCode: text(data.activityCode),
        address:
          o.address ??
          (city ? { line1: '', postalCode: '', city, country: text(data.country) ?? 'FR' } : null),
        officers,
        shareCapital: Number.isInteger(data.shareCapital) ? (data.shareCapital as number) : null,
        active: true,
      },
    }
  })
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** The officers an identity block names (`{ personId, role }`), in its order. */
function officersIn(data: unknown): { personId: string; role: string }[] {
  const officers = (data as { officers?: unknown } | null)?.officers
  if (!Array.isArray(officers)) return []
  return officers.flatMap((o) =>
    o && typeof o.personId === 'string' && typeof o.role === 'string'
      ? [{ personId: o.personId, role: o.role }]
      : [],
  )
}

/** Digits of a registration number as stored, spaces and dots removed, compared in SQL. */
const storedDigits = sql`regexp_replace(coalesce(${t.organisation.registrationNumber}, ''), '[^0-9]', '', 'g')`

/**
 * One call to the public register, kept for BO-93 « Intégrations » (`register_call`): its state,
 * its last success and its last calls. The demo's own companies ask nothing and keep nothing.
 */
async function called(db: Database, kind: 'lookup' | 'search', ok: boolean) {
  // A log for BO-93: failing to keep it never changes what the register answered.
  try {
    await db.insert(t.registerCall).values({ at: new Date(), kind, ok })
  } catch (e) {
    console.error('register_call not kept', e instanceof Error ? e.message : e)
  }
}

export type LookupResult =
  | { found: RegistryAnswer }
  | { found: null; reason: 'not_found' | 'invalid' | 'register_unavailable' }

/**
 * One company by its SIREN: the demo's for a fictitious number, the register's for a real one.
 * A register that fails says so (`register_unavailable`): never « not found ».
 */
export async function lookupCompany(
  db: Database,
  number: string,
  reach: Reach,
  source: RegisterSource = defaultSource(),
): Promise<LookupResult> {
  const siren = sirenOf(number)
  if (!siren) return { found: null, reason: 'invalid' }
  if (fictitiousSiren(siren)) {
    const [demo] = await demoCompanies(db, reach, sql`${storedDigits} = ${siren}`)
    return demo ? { found: demo } : { found: null, reason: 'not_found' }
  }
  let company: RegistryCompany | null
  try {
    company = await source.lookup(siren)
  } catch {
    await called(db, 'lookup', false)
    return { found: null, reason: 'register_unavailable' }
  }
  await called(db, 'lookup', true)
  return company ? { found: { origin: 'register', company } } : { found: null, reason: 'not_found' }
}

export type SearchResult = {
  answers: RegistryAnswer[]
  /** The public register did not answer: the demo's companies alone are listed. */
  registerUnavailable: boolean
}

/** The longest search sent: a company's name, never a paragraph. */
export const MAX_QUERY = 100

/**
 * Whether a search holds a fictitious number, alone or within words (« SIREN 900 000 017 », a
 * SIRET): such a search is the demo's, and the register is not asked (rule 9).
 */
export function holdsFictitiousNumber(q: string): boolean {
  const joined = q.replace(/(\d)[\s.\u00a0\u202f-]+(?=\d)/g, '$1')
  return (joined.match(/\d{9,}/g) ?? []).some((run) => fictitiousSiren(run.slice(0, 9)))
}

/** Companies by name or number: the demo's whose name holds the words, then the register's. */
export async function searchCompanies(
  db: Database,
  query: string,
  reach: Reach,
  source: RegisterSource = defaultSource(),
): Promise<SearchResult> {
  const q = query.trim().replace(/\s+/g, ' ')
  const siren = sirenOf(q)
  if (siren) {
    const one = await lookupCompany(db, siren, reach, source)
    return {
      answers: one.found ? [one.found] : [],
      registerUnavailable: !one.found && one.reason === 'register_unavailable',
    }
  }
  if (q.length < MIN_QUERY || q.length > MAX_QUERY) {
    return { answers: [], registerUnavailable: false }
  }
  const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const demo = await demoCompanies(db, reach, ilike(t.organisation.legalName, like))
  let real: RegistryCompany[] = []
  let registerUnavailable = false
  if (!holdsFictitiousNumber(q)) {
    try {
      real = await source.search(q)
    } catch {
      registerUnavailable = true
    }
    await called(db, 'search', !registerUnavailable)
  }
  return {
    answers: [
      ...demo,
      // A number that fails the check is the demo's, whatever the register says of it.
      ...real
        .filter((c) => c.registrationNumber !== null && !fictitiousSiren(c.registrationNumber))
        .map((company) => ({ origin: 'register' as const, company })),
    ],
    registerUnavailable,
  }
}

import { and, eq, sql } from 'drizzle-orm'
import { authorize, holderScope } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import { ENTITY_KINDS, type EntityKind } from '../files/requirements'
import { proposedKind, type VehicleEntity } from '../institutional/vehicle'
import { asksRegister } from '../institutional/vehicle-companies'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
} from '../outcome'
import { MAX_QUERY, MIN_QUERY, searchCompanies } from '../registry/companies'
import type { RegisterSource } from '../registry/recherche-entreprises'
import { fictitiousSiren, sirenOf } from '../registry/siren'
import { FIRM_DEMO_COMPANIES, type FirmDemoCompany, firmCompanyAt } from '../seed/companies'
import { seedId } from '../seed/ids'
import { record, type Tx, type Writer } from '../write'

/**
 * PAR-22 « Ajouter une société » (D2 v198 `PAR-22-societe`, step 1 « Identité de la société »;
 * #1245 point a): an adviser adds a company of a client the firm follows. As INV-60 « Une autre
 * société » on the investor side: the search asks the real register (SIRENE) and shows its
 * companies, never chosen (rule 9); only the demo register's companies of a firm's client
 * (`FIRM_DEMO_COMPANIES`) are added, each copied into the firm once.
 */

/** Why a company found cannot be added. */
export type FirmCompanyRefusal =
  /** A real company: shown, never added (rule 9). */
  | 'real_company'
  /** The firm already follows it: `holderId` is its holder. */
  | 'in_firm'
  /** The register names another legal representative than this client. */
  | 'not_client_officer'
  /** Another firm follows it already: nothing of that firm is said (D2 v215 state 12). */
  | 'other_firm'

export type FirmCompany = {
  origin: 'demo' | 'register'
  /** The SIREN's nine digits; a demo's is fictitious, printed « SIREN (fictif) » (rule 9). */
  registration: string | null
  name: string
  legalForm: string | null
  /** INSEE's level III code of a real company's form; null for the demo's. */
  legalFormCode: string | null
  city: string | null
  /** « immatriculée le 03/05/2019 »; null when the register gives none. */
  registeredOn: string | null
  /** « président : Thibault Lescure », as the demo register names it; null for a real one. */
  /** The register's president; his `personId` only when he is this client (#1245, risk F5). */
  president: { name: string; personId: string | null } | null
  /** The kind proposed from the register (« Proposé d'après le registre »). */
  proposed: VehicleEntity['proposed']
  selectable: boolean
  reason: FirmCompanyRefusal | null
  /** For `in_firm`: the firm's holder of that company. */
  holderId: string | null
  /**
   * For `in_firm` (D2 v215 `PAR-22-societe-cas` 12): who follows it in this firm, « dans le foyer
   * Rouvière, par Julien Abadie », and the client whose record opens (its president's).
   */
  followed?: {
    household: string | null
    adviser: { name: string; you: boolean } | null
    client: { holderId: string; name: string } | null
  } | null
}

export type FirmCompanies = {
  companies: FirmCompany[]
  /** The public register did not answer: the demo's companies alone are listed. */
  registerUnavailable: boolean
}

type Client = { holderId: string; personId: string; firmId: string; referentId: string | null }

/**
 * The client the route names: a person holder of a firm the adviser belongs to, read by the
 * session (`holder.read`), the adviser allowed to add clients to that firm (`client.create`).
 * Another firm's client, a company or an unknown holder is not found (no oracle).
 */
async function clientOf(db: Database | Tx, w: Writer, holderId: string): Promise<Client | Refusal> {
  if (w.rights.audience !== 'partner') return notFound()
  const read = await authorize(db as Database, w.rights, 'holder.read', {
    kind: 'holder',
    id: holderId,
  })
  if (!read.allowed) return notFound()
  const [holder] = await db.select().from(t.holder).where(eq(t.holder.id, holderId))
  if (holder?.type !== 'person' || !holder.personId || !holder.adviserFirmId) return notFound()
  if (!w.rights.firms.some((f) => f.adviserFirmId === holder.adviserFirmId)) return notFound()
  const adds = await authorize(db as Database, w.rights, 'client.create', {
    kind: 'adviser_firm',
    id: holder.adviserFirmId,
  })
  if (!adds.allowed) return forbidden()
  return {
    holderId: holder.id,
    personId: holder.personId,
    firmId: holder.adviserFirmId,
    referentId: holder.referentAdviserId,
  }
}

const isRefusal = (c: Client | Refusal): c is Refusal => 'ok' in c

/** The firm's companies by their registration number, with their holder. */
async function firmHeld(db: Database | Tx, firmId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ holderId: t.holder.id, number: t.organisation.registrationNumber })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      and(
        eq(t.holder.adviserFirmId, firmId),
        eq(t.holder.type, 'legal_entity'),
        sql`${t.organisation.registrationNumber} IS NOT NULL`,
      ),
    )
  const held = new Map<string, string>()
  for (const r of rows) {
    const siren = r.number ? sirenOf(r.number) : null
    if (siren && !held.has(siren)) held.set(siren, r.holderId)
  }
  return held
}

/**
 * The registration numbers another firm follows (D2 v215 state 12): a company has one file at
 * 1vest, followed by one firm; nothing of that firm is read beyond the number.
 */
async function heldElsewhere(db: Database | Tx, firmId: string): Promise<Set<string>> {
  const rows = await db
    .select({ number: t.organisation.registrationNumber })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      and(
        sql`${t.holder.adviserFirmId} IS NOT NULL`,
        sql`${t.holder.adviserFirmId} <> ${firmId}`,
        eq(t.holder.type, 'legal_entity'),
        sql`${t.organisation.registrationNumber} IS NOT NULL`,
      ),
    )
  const sirens = new Set<string>()
  for (const r of rows) {
    const siren = r.number ? sirenOf(r.number) : null
    if (siren) sirens.add(siren)
  }
  return sirens
}

/**
 * Who follows a company of this firm (D2 v215 state 12): the household of its president's own
 * record in the firm, the referent adviser of the company (else of that record), that record.
 */
async function followedBy(
  db: Database | Tx,
  w: Writer,
  firmId: string,
  companyHolderId: string,
  presidentId: string,
): Promise<NonNullable<FirmCompany['followed']>> {
  const [company] = await db
    .select({ referent: t.holder.referentAdviserId })
    .from(t.holder)
    .where(eq(t.holder.id, companyHolderId))
  const [record] = await db
    .select({
      holderId: t.holder.id,
      householdId: t.holder.householdId,
      referent: t.holder.referentAdviserId,
      first: t.person.firstNames,
      last: t.person.lastName,
    })
    .from(t.holder)
    .innerJoin(t.person, eq(t.person.id, t.holder.personId))
    .where(
      and(
        eq(t.holder.adviserFirmId, firmId),
        eq(t.holder.type, 'person'),
        eq(t.holder.personId, presidentId),
      ),
    )
    .limit(1)
  const [home] = record?.householdId
    ? await db
        .select({ name: t.household.name })
        .from(t.household)
        .where(eq(t.household.id, record.householdId))
    : []
  const referent = company?.referent ?? record?.referent ?? null
  const [adviser] = referent
    ? await db
        .select({ name: t.appUser.displayName })
        .from(t.appUser)
        .where(eq(t.appUser.id, referent))
    : []
  return {
    household: home?.name ?? null,
    adviser: adviser ? { name: adviser.name, you: referent === w.rights.userId } : null,
    client: record ? { holderId: record.holderId, name: `${record.first} ${record.last}` } : null,
  }
}

/** The persons the firm follows as clients (person holders of the firm). */
async function followedPersons(db: Database | Tx, firmId: string): Promise<Set<string>> {
  const rows = await db
    .select({ personId: t.holder.personId })
    .from(t.holder)
    .where(and(eq(t.holder.adviserFirmId, firmId), eq(t.holder.type, 'person')))
  return new Set(rows.map((r) => r.personId).filter((p): p is string => Boolean(p)))
}

/** The seed's person who presides over a firm's demo company. */
const presidentOf = (c: FirmDemoCompany) => seedId('person', c.president)

async function presidentName(db: Database | Tx, personId: string) {
  const [p] = await db
    .select({ first: t.person.firstNames, last: t.person.lastName })
    .from(t.person)
    .where(eq(t.person.id, personId))
  return p ? `${p.first} ${p.last}` : null
}

async function demoAnswer(
  db: Database | Tx,
  w: Writer,
  c: FirmDemoCompany,
  client: Client,
  held: Map<string, string>,
  elsewhere: Set<string>,
): Promise<FirmCompany> {
  const personId = presidentOf(c)
  const name = await presidentName(db, personId)
  const holderId = held.get(c.registrationNumber) ?? null
  const reason: FirmCompanyRefusal | null = holderId
    ? 'in_firm'
    : elsewhere.has(c.registrationNumber)
      ? 'other_firm'
      : personId !== client.personId
        ? 'not_client_officer'
        : null
  return {
    origin: 'demo',
    registration: c.registrationNumber,
    name: c.legalName,
    legalForm: c.legalForm,
    legalFormCode: null,
    city: c.city,
    registeredOn: c.registeredOn,
    president: name ? { name, personId: personId === client.personId ? personId : null } : null,
    proposed: proposedKind(c.activityCode, null),
    selectable: reason === null,
    reason,
    holderId,
    followed: holderId ? await followedBy(db, w, client.firmId, holderId, personId) : null,
  }
}

/** Lower case, accents removed: « lescure » finds « Lescure ». */
const folded = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/**
 * `GET /v1/partner/holders/{clientHolderId}/companies?q=`: the companies a name or a SIREN finds
 * for this client, each with whether it may be added. The demo register's firm companies first
 * (one the firm follows already is `in_firm`, with its holder; one the register gives another
 * legal representative is `not_client_officer`), then the public register's, real, never added.
 * With no query, the demo's companies alone, the register not asked. A search the register is
 * asked for counts against `CAPS.company_searches` (429), as INV-60's.
 */
export async function searchFirmCompanies(
  db: Database,
  w: Writer,
  clientHolderId: string,
  query: unknown,
  source?: RegisterSource,
): Promise<Outcome<FirmCompanies>> {
  const client = await clientOf(db, w, clientHolderId)
  if (isRefusal(client)) return client
  const q = (typeof query === 'string' ? query : '').trim().replace(/\s+/g, ' ')
  if (q.length > MAX_QUERY) return invalid({ q: 'too_long' })
  const held = await firmHeld(db, client.firmId)
  const elsewhere = await heldElsewhere(db, client.firmId)
  const siren = sirenOf(q)
  if (q && !siren && q.length < MIN_QUERY) return invalid({ q: 'too_short' })
  const words = folded(q).split(' ').filter(Boolean)
  const companies: FirmCompany[] = []
  const followed = await followedPersons(db, client.firmId)
  for (const c of FIRM_DEMO_COMPANIES) {
    // The firm's own clients' companies only: another firm's client is not shown (#1245).
    if (!followed.has(presidentOf(c))) continue
    const matches = !q
      ? true
      : siren
        ? c.registrationNumber === siren
        : words.every((word) => folded(c.legalName).includes(word))
    if (matches) companies.push(await demoAnswer(db, w, c, client, held, elsewhere))
  }
  if (!q || !asksRegister(q)) return ok({ companies, registerUnavailable: false })
  const spent = await atomically(db, async (tx) => {
    if (await capReached(tx as unknown as Database, w.rights.userId, 'company_searches', w.now)) {
      return dailyCap('company_searches')
    }
    // The query is not kept: a name typed is the adviser's.
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: client.holderId,
      holderId: client.holderId,
      // The same action as INV-60's search: one day's cap for both (`CAPS.company_searches`).
      action: 'vehicle.company_searched',
      after: { bySiren: Boolean(siren) },
      staffOnly: true,
    })
    return ok(null)
  })
  if (!spent.ok) return spent
  // The register's real companies only: the demo's are the firm catalogue's, above. No
  // organisation is reached (`[]`), so no other tenant's company is ever listed.
  const found = await searchCompanies(db, q, [], source)
  for (const a of found.answers) {
    if (a.origin !== 'register' || !a.company.active) continue
    companies.push({
      origin: 'register',
      registration: a.company.registrationNumber,
      name: a.company.legalName,
      legalForm: a.company.legalForm,
      legalFormCode: a.company.legalFormCode,
      city: a.company.address?.city || null,
      registeredOn: a.company.registeredOn,
      president: null,
      proposed: proposedKind(a.company.activityCode, null),
      selectable: false,
      reason: 'real_company',
      holderId: null,
    })
  }
  return ok({ companies, registerUnavailable: found.registerUnavailable })
}

const taken = (company: FirmCompanyRefusal, holderId?: string): Refusal => ({
  ok: false,
  status: 409,
  error: 'taken',
  fields: holderId ? { company, holderId } : { company },
})

/**
 * `POST /v1/partner/holders/{clientHolderId}/companies` with `{ company: { registration },
 * entityKind }`: « Continuer » of PAR-22 step 1. In one transaction (rule 7), the company is
 * created, followed by the client's firm and referent (an `organisation`, its `legal_entity`
 * holder, its file opened as a draft with what the register holds of it, its officers among
 * them), the register's legal representative linked to it (`legal_representative`, proposed,
 * from the register: compliance validates it), and the kind the adviser chose written on the
 * file as entered on the client's behalf. Nothing leaves (no e-mail, no grant; rule 9). Refused:
 * 409 `taken` with `real_company`, `in_firm` (and the firm's holder), `other_firm` or
 * `not_client_officer`.
 */
export async function addFirmCompany(
  db: Database,
  w: Writer,
  clientHolderId: string,
  input: { company?: unknown; entityKind?: unknown },
): Promise<Outcome<{ holderId: string; fileId: string }>> {
  const number = (input.company as { registration?: unknown } | null | undefined)?.registration
  const siren = typeof number === 'string' ? sirenOf(number) : null
  const fields: Record<string, string> = {}
  if (!siren) fields['company.registration'] = number == null ? 'required' : 'invalid'
  if (!(ENTITY_KINDS as readonly unknown[]).includes(input.entityKind)) {
    fields.entityKind = input.entityKind == null ? 'required' : 'invalid'
  }
  const client = await clientOf(db, w, clientHolderId)
  if (isRefusal(client)) return client
  if (Object.keys(fields).length > 0) return invalid(fields)
  if (!fictitiousSiren(siren as string)) return taken('real_company')
  const company = firmCompanyAt(siren as string)
  if (!company) return invalid({ 'company.registration': 'not_found' })
  const president = presidentOf(company)
  if (president !== client.personId) return taken('not_client_officer')
  const kind = input.entityKind as EntityKind
  return atomically(db, async (tx) => {
    // The creations of a firm's clients wait on one another (`createClient`'s lock), so that a
    // company is copied once per firm under a race.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(3, 0)`)
    const held = (await firmHeld(tx, client.firmId)).get(company.registrationNumber)
    if (held) return taken('in_firm', held)
    // One file per company at 1vest: another firm's is never copied here (D2 v215 state 12).
    if ((await heldElsewhere(tx, client.firmId)).has(company.registrationNumber)) {
      return taken('other_firm')
    }
    // The client still followed, under the lock: a holder moved to another firm adds nothing.
    const [now] = await tx
      .select({ firm: t.holder.adviserFirmId })
      .from(t.holder)
      .where(and(eq(t.holder.id, client.holderId), holderScope(w.rights, 'holder.read')))
    if (now?.firm !== client.firmId) return notFound()
    const [org] = await tx
      .insert(t.organisation)
      .values({
        kind: 'legal_entity',
        legalName: company.legalName,
        legalForm: company.legalForm,
        registrationNumber: company.registrationNumber,
        jurisdiction: 'FR',
        address: {
          line1: company.line1,
          postalCode: company.postalCode,
          city: company.city,
          country: 'FR',
        },
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning({ id: t.organisation.id })
    if (!org) throw new Error('addFirmCompany: no organisation')
    const [holder] = await tx
      .insert(t.holder)
      .values({
        type: 'legal_entity',
        organisationId: org.id,
        // « Non professionnel, proposé d'après la taille de la société ; 1vest décide ».
        mifidCategory: 'retail',
        channelOfOrigin: 'advised',
        adviserFirmId: client.firmId,
        referentAdviserId: client.referentId,
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning({ id: t.holder.id })
    if (!holder) throw new Error('addFirmCompany: no holder')
    const [file] = await tx
      .insert(t.investorFile)
      .values({
        holderId: holder.id,
        version: 1,
        isCurrent: 'yes',
        status: 'draft',
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning({ id: t.investorFile.id })
    if (!file) throw new Error('addFirmCompany: no file')
    const registry = {
      legalName: company.legalName,
      legalForm: company.legalForm,
      registrationNumber: company.registrationNumber,
      registeredOn: company.registeredOn,
      activityCode: company.activityCode,
      country: 'FR',
      city: company.city,
      // The register's officer, as BO-42 and the register's reading compare it.
      officers: [{ personId: president, role: 'president' }],
    }
    await tx.insert(t.fileBlock).values([
      {
        // « Repris du registre public ».
        investorFileId: file.id,
        kind: 'identity',
        version: 1,
        data: registry,
        source: 'registry',
        enteredBy: null,
        createdAt: w.now,
        supersededAt: w.now,
      },
      {
        // The kind the adviser chose, entered on the client's behalf: the client confirms it
        // with the file (PAR-24), compliance validates it.
        investorFileId: file.id,
        kind: 'identity',
        version: 2,
        data: { ...registry, entityKind: kind },
        status: 'pending_validation',
        source: 'adviser_on_behalf',
        enteredBy: w.rights.userId,
        createdAt: w.now,
      },
    ])
    // The client as the company's legal representative (#1245, point 3): no grant until the send.
    await tx
      .insert(t.holderParty)
      .values({ holderId: holder.id, personId: president, role: 'legal_representative' })
    // The simulated register of beneficial owners (« RBE simulé »): what it holds for the company,
    // which step 2 compares the graph with (D2 v198 `PAR-22-societe-etats` 1).
    await tx.insert(t.registerBeneficialOwner).values({
      organisationId: org.id,
      personId: president,
      percentageBp: company.beneficialOwnerBp,
      registeredOn: company.registeredOn,
    })
    await tx.insert(t.relationship).values({
      fromPersonId: president,
      toOrganisationId: org.id,
      type: 'legal_representative',
      status: 'proposed',
      // From the register: null (`proposedBy`'s own meaning).
      proposedBy: null,
      createdAt: w.now,
    })
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: holder.id,
      holderId: holder.id,
      action: 'holder.created',
      after: {
        fileId: file.id,
        organisationId: org.id,
        adviserFirmId: client.firmId,
        // PAR-22 « Ajouter une société de la cliente », found in the register, for this client.
        origin: 'register',
        forClientHolderId: client.holderId,
      },
    })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: holder.id,
      action: 'file.block_saved',
      after: { kind: 'identity', version: 2, source: 'adviser_on_behalf', entityKind: kind },
    })
    return ok({ holderId: holder.id, fileId: file.id })
  })
}

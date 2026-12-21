import { countryOf } from '@1vest/places'
import { and, eq, sql } from 'drizzle-orm'
import { authorize, holderScope, type Rights } from '../access/authorize'
import { GRANT_RIGHTS } from '../access/policy'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import { ENTITY_KINDS, type EntityKind } from '../files/requirements'
import {
  atomically,
  forbidden,
  invalid,
  notFound,
  type Outcome,
  ok,
  type Refusal,
} from '../outcome'
import {
  holdsFictitiousNumber,
  MAX_QUERY,
  MIN_QUERY,
  type Reach,
  searchCompanies,
} from '../registry/companies'
import type { RegisterSource } from '../registry/recherche-entreprises'
import { fictitiousSiren, sirenOf } from '../registry/siren'
import { DEMO_COMPANIES, type DemoCompany, demoCompanyAt } from '../seed/companies'
import { askEntityItems, selectVehicleWithin } from '../subscriptions/service'
import { record, type Tx, type Writer } from '../write'
import {
  declareFundStatus,
  declareKind,
  fundTypeOf,
  proposedKind,
  type VehicleEntity,
} from './vehicle'

/**
 * INV-60 « Une autre société » (D1 v270 `VehiculeRecherche`, D1 (suite) v16 `VehiculeReelles`;
 * #721 point 27, granted 8 December 2026). The owner's decision of the same day: the search asks
 * the real register (SIRENE, live) and shows its companies, but only the demonstration's
 * fictitious companies may be chosen (`seed/companies.ts`); a company chosen is copied into the
 * LP's group, and stays free for every other group. A foreign entity is typed by hand.
 */

/** Why a company found cannot be chosen; `other_client` is never served (see `searchVehicle`). */
export type NotSelectable = 'real_company' | 'in_group' | 'other_client'

export type VehicleCompany = {
  origin: 'demo' | 'register'
  /** The SIREN's nine digits; a demo's is fictitious, printed « SIREN (fictif) » (rule 9). */
  registration: string | null
  name: string
  /** The form's name for the demo's companies; null for a real one, named by its code. */
  legalForm: string | null
  /** INSEE's level III code of a real company's form (`registry.form.*`); null for the demo's. */
  legalFormCode: string | null
  city: string | null
  /** The seat of a demo company, shown once chosen (« Siège »); null for a real one. */
  seat: { line1: string; postalCode: string; city: string } | null
  /** « immatriculée le 03/02/2019 »; null when the register gives none. */
  registeredOn: string | null
  /** The kind INV-60 proposes from the register (« activité de holding »). */
  proposed: VehicleEntity['proposed']
  selectable: boolean
  reason: NotSelectable | null
  /** For `in_group`: the group's entity, which the step selects instead. */
  holderId: string | null
}

export type VehicleCompanies = {
  companies: VehicleCompany[]
  /** The public register did not answer: the demo's companies alone are listed. */
  registerUnavailable: boolean
}

/** The rights one grant on the group holds to add an entity: read, fill the order, fill the file. */
const ADDS = ['holder.read', 'subscription.fill', 'file.fill'] as const

/**
 * Whether the reader may add an entity to the order's group: an order of the group waiting for
 * its vehicle, which the reader fills, with a grant on the group itself that reads its entities
 * (`holder.read`), fills orders and files (`ADDS`), so that the entity added is one the reader reaches and may choose. A grant on
 * one entity or one order adds nothing to the group (PRD 10.1).
 */
export async function mayAddEntity(
  db: Database | Tx,
  rights: Rights,
  sub: Pick<typeof t.subscription.$inferSelect, 'id' | 'status' | 'channel' | 'clientGroupId'>,
): Promise<boolean> {
  if (rights.audience !== 'investor') return false
  if (sub.channel !== 'institutional' || !sub.clientGroupId || sub.status !== 'invited')
    return false
  // One grant on the group holds it all: reading its entities, filling the order and the new
  // entity's file. A viewer of the group with a grant on one order adds nothing.
  const onGroup = rights.grants.some(
    (g) =>
      g.scope === 'client_group' &&
      g.targetId === sub.clientGroupId &&
      ADDS.every((right) => GRANT_RIGHTS[g.role].includes(right)),
  )
  if (!onGroup) return false
  const target = { kind: 'subscription', id: sub.id } as const
  return (await authorize(db as Database, rights, 'subscription.fill', target)).allowed
}

/** The order an investor session reads, institutional: null otherwise (404 for the routes). */
async function orderOf(db: Database | Tx, rights: Rights, id: string) {
  if (rights.audience !== 'investor') return null
  const read = await authorize(db as Database, rights, 'subscription.read', {
    kind: 'subscription',
    id,
  })
  if (!read.allowed) return null
  const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.id, id))
  return sub?.channel === 'institutional' && sub.clientGroupId ? sub : null
}

/** The organisations of the group's entities the reader reaches: the search's `Reach`. */
async function reachOf(db: Database | Tx, rights: Rights, groupId: string): Promise<Reach> {
  const rows = await db
    .select({ id: t.holder.organisationId })
    .from(t.holder)
    .where(
      and(
        eq(t.holder.clientGroupId, groupId),
        eq(t.holder.type, 'legal_entity'),
        holderScope(rights, 'holder.read'),
      ),
    )
  return rows.flatMap((r) => (r.id ? [r.id] : []))
}

const demoAnswer = (c: DemoCompany): VehicleCompany => ({
  origin: 'demo',
  registration: c.registrationNumber,
  name: c.legalName,
  legalForm: c.legalForm,
  legalFormCode: null,
  city: c.city,
  seat: { line1: c.line1, postalCode: c.postalCode, city: c.city },
  registeredOn: c.registeredOn,
  proposed: proposedKind(c.activityCode, null),
  selectable: true,
  reason: null,
  holderId: null,
})

/** Lower case, accents removed: « montclar » finds « Montclar », « societe » « Société ». */
const folded = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/** Whether a search is sent to the public register, and so counts against the day's cap. */
export function asksRegister(q: string): boolean {
  const siren = sirenOf(q)
  if (siren) return !fictitiousSiren(siren)
  return q.length >= MIN_QUERY && q.length <= MAX_QUERY && !holdsFictitiousNumber(q)
}

/**
 * `GET /v1/investor/subscriptions/{id}/vehicle/companies?q=`: the companies a name or a SIREN
 * finds, each with whether it may be chosen. First the demo's: the group's own entities the
 * reader reaches (`in_group`, with their holder: the step selects it instead), then the demo
 * register's free companies, which may be chosen; then the public register's, real, never chosen
 * (`real_company`), ceased ones left out (« Les sociétés radiées ne sont pas proposées »). Another
 * tenant's company is never listed (`Reach`): `other_client` is kept for the contract, not served.
 * With no query, the demo register's companies alone (« Voir les sociétés de la démonstration »),
 * the register not asked. A search the register is asked for counts against `CAPS.company_searches`
 * (429 `daily_cap`), one timeline row spent under the lock before the call.
 */
export async function searchVehicle(
  db: Database,
  w: Writer,
  id: string,
  query: unknown,
  source?: RegisterSource,
): Promise<Outcome<VehicleCompanies>> {
  const sub = await orderOf(db, w.rights, id)
  if (!sub) return notFound()
  if (!(await mayAddEntity(db, w.rights, sub))) return forbidden()
  const q = (typeof query === 'string' ? query : '').trim().replace(/\s+/g, ' ')
  if (q.length > MAX_QUERY) return invalid({ q: 'too_long' })
  const groupId = sub.clientGroupId as string
  if (!q) {
    // The whole catalogue; a company the group holds already is listed as the group's.
    const held = await heldCatalogue(db as unknown as Tx, groupId)
    return ok({
      companies: DEMO_COMPANIES.map((c) => {
        const holderId = held.get(c.registrationNumber)
        return holderId
          ? { ...demoAnswer(c), selectable: false, reason: 'in_group' as const, holderId }
          : demoAnswer(c)
      }),
      registerUnavailable: false,
    })
  }
  const siren = sirenOf(q)
  if (!siren && q.length < MIN_QUERY) return invalid({ q: 'too_short' })
  if (asksRegister(q)) {
    const spent = await atomically(db, async (tx) => {
      if (await capReached(tx as unknown as Database, w.rights.userId, 'company_searches', w.now)) {
        return dailyCap('company_searches')
      }
      // The query is not kept: a name typed is the visitor's.
      await record(tx, w, {
        subjectType: 'subscription',
        subjectId: sub.id,
        action: 'vehicle.company_searched',
        after: { bySiren: Boolean(siren) },
        staffOnly: true,
      })
      return ok(null)
    })
    if (!spent.ok) return spent
  }
  const found = await searchCompanies(db, q, await reachOf(db, w.rights, groupId), source)
  const companies: VehicleCompany[] = []
  const inGroup = new Set<string>()
  for (const a of found.answers) {
    if (a.origin !== 'demo') continue
    const number = a.company.registrationNumber
    if (number) inGroup.add(number)
    companies.push({
      origin: 'demo',
      registration: number,
      name: a.company.legalName,
      legalForm: a.company.legalForm,
      legalFormCode: null,
      city: a.company.address?.city || null,
      seat: null,
      registeredOn: a.company.registeredOn,
      proposed: proposedKind(a.company.activityCode, null),
      selectable: false,
      reason: 'in_group',
      holderId: a.holderId,
    })
  }
  // The demo register's free companies whose name holds the words, or at the number typed: one
  // the group holds already is listed as the group's, once.
  // The group's copies are known by their number, whatever words found them (or did not).
  const held = await heldCatalogue(db as unknown as Tx, groupId)
  const words = folded(q).split(' ')
  for (const c of DEMO_COMPANIES) {
    if (inGroup.has(c.registrationNumber)) continue
    const matches = siren
      ? c.registrationNumber === siren
      : words.every((word) => folded(c.legalName).includes(word))
    if (!matches) continue
    const holderId = held.get(c.registrationNumber)
    companies.push(
      holderId
        ? { ...demoAnswer(c), selectable: false, reason: 'in_group', holderId }
        : demoAnswer(c),
    )
  }
  for (const a of found.answers) {
    if (a.origin !== 'register' || !a.company.active) continue
    companies.push({
      origin: 'register',
      registration: a.company.registrationNumber,
      name: a.company.legalName,
      legalForm: a.company.legalForm,
      legalFormCode: a.company.legalFormCode,
      city: a.company.address?.city || null,
      seat: null,
      registeredOn: a.company.registeredOn,
      proposed: proposedKind(a.company.activityCode, null),
      selectable: false,
      reason: 'real_company',
      holderId: null,
    })
  }
  return ok({ companies, registerUnavailable: found.registerUnavailable })
}

/** The longest words a foreign entity's fields take: a name, never a paragraph. */
const MAX_FIELD = 200
const MAX_NUMBER = 50

const text = (value: unknown, max: number): string | null | 'too_long' => {
  if (typeof value !== 'string' || !value.trim()) return null
  const v = value.trim().replace(/\s+/g, ' ')
  return v.length > max ? 'too_long' : v
}

type Added =
  | { kind: 'company'; company: DemoCompany }
  | { kind: 'foreign'; country: string; registration: string; name: string; legalForm: string }

/** The body's entity, checked: a demo company by its number, or a foreign entity typed. */
function addedOf(input: { company?: unknown; foreign?: unknown }): Added | Refusal {
  if (input.company != null && input.foreign != null) return invalid({ body: 'one_entity' })
  if (input.company != null) {
    const number = (input.company as { registration?: unknown } | null)?.registration
    const siren = typeof number === 'string' ? sirenOf(number) : null
    if (!siren) return invalid({ 'company.registration': number == null ? 'required' : 'invalid' })
    // A real company is shown, never chosen (the owner, 8 December 2026; rule 9).
    if (!fictitiousSiren(siren)) {
      return { ok: false, status: 409, error: 'taken', fields: { company: 'real_company' } }
    }
    const company = demoCompanyAt(siren)
    if (!company) return invalid({ 'company.registration': 'not_found' })
    return { kind: 'company', company }
  }
  if (input.foreign != null) {
    const f = (input.foreign ?? {}) as Record<string, unknown>
    const fields: Record<string, string> = {}
    const country = typeof f.country === 'string' ? f.country.trim().toUpperCase() : ''
    // A French company is in the public register: it is searched, never typed.
    if (!country) fields['foreign.country'] = 'required'
    else if (!countryOf(country)) fields['foreign.country'] = 'invalid'
    else if (country === 'FR') fields['foreign.country'] = 'french_register'
    const registration = text(f.registration, MAX_NUMBER)
    // A fictitious SIREN is a company of the demo's French register: searched, never typed
    // under another country (the register check reads a number by its digits alone). A real
    // number is taken as typed (the owner, 8 December 2026: « Tout accepter tel que saisi »).
    const asSiren = typeof registration === 'string' ? sirenOf(registration) : null
    if (asSiren && fictitiousSiren(asSiren)) fields['foreign.registration'] = 'french_register'
    const name = text(f.name, MAX_FIELD)
    const legalForm = text(f.legalForm, MAX_FIELD)
    for (const [key, value] of [
      ['foreign.registration', registration],
      ['foreign.name', name],
      ['foreign.legalForm', legalForm],
    ] as const) {
      if (value === null) fields[key] = 'required'
      else if (value === 'too_long') fields[key] = 'too_long'
    }
    if (Object.keys(fields).length > 0) return invalid(fields)
    return {
      kind: 'foreign',
      country,
      registration: registration as string,
      name: name as string,
      legalForm: legalForm as string,
    }
  }
  return invalid({ company: 'required' })
}

/** Letters and digits of a registration number, upper case: « B 000017 » is « B000017 ». */
const bare = (n: string) => n.replace(/[^0-9A-Za-z]/g, '').toUpperCase()

/** The group's entity registered at this number (and, for a foreign one, in this country). */
/** The catalogue's companies the group holds already, by number, with their holder. */
async function heldCatalogue(tx: Tx, groupId: string): Promise<Map<string, string>> {
  const rows = await groupNumbers(tx, groupId)
  const held = new Map<string, string>()
  for (const c of DEMO_COMPANIES) {
    const row = rows.find(
      (r) =>
        r.number &&
        bare(r.number) === c.registrationNumber &&
        (r.jurisdiction ?? 'FR').toUpperCase() === 'FR',
    )
    if (row) held.set(c.registrationNumber, row.holderId)
  }
  return held
}

/** The group's legal entities that carry a registration number. */
function groupNumbers(tx: Tx, groupId: string) {
  return tx
    .select({
      holderId: t.holder.id,
      number: t.organisation.registrationNumber,
      jurisdiction: t.organisation.jurisdiction,
    })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(
      and(
        eq(t.holder.clientGroupId, groupId),
        eq(t.holder.type, 'legal_entity'),
        sql`${t.organisation.registrationNumber} IS NOT NULL`,
      ),
    )
}

async function heldInGroup(tx: Tx, groupId: string, added: Added) {
  const number = added.kind === 'company' ? added.company.registrationNumber : added.registration
  const rows = await groupNumbers(tx, groupId)
  const country = added.kind === 'company' ? 'FR' : added.country
  return rows.find(
    (r) =>
      r.number &&
      bare(r.number) === bare(number) &&
      (r.jurisdiction ?? 'FR').toUpperCase() === country,
  )
}

/**
 * `POST /v1/investor/subscriptions/{id}/vehicle` with `{ company: { registration } }` or
 * `{ foreign: { country, registration, name, legalForm } }`, and `entityKind`: INV-60's
 * « Continuer » on a company found, or a foreign entity typed. In one transaction (rule 7): the
 * legal entity is created in the order's group (its organisation, its holder, its file opened as
 * a draft, with what the register holds of it, or what was typed for a foreign one), then chosen
 * (`select_vehicle`, every check of the act), then its kind written to the file. A demo company
 * is copied: it stays free for every other group. Refused: 409 `taken` with `company:
 * 'real_company'` for a real SIREN, or `company: 'in_group'` and the `holderId` the group holds at
 * that number (the step selects it instead); nothing is written then.
 */
export async function addVehicle(
  db: Database,
  w: Writer,
  id: string,
  input: { company?: unknown; foreign?: unknown; entityKind?: unknown; fundType?: unknown },
): Promise<Outcome<{ holderId: string }>> {
  if (w.rights.audience !== 'investor') return notFound()
  const added = addedOf(input)
  if ('ok' in added) return added
  if (!(ENTITY_KINDS as readonly unknown[]).includes(input.entityKind)) {
    return invalid({ entityKind: input.entityKind == null ? 'required' : 'invalid' })
  }
  const kind = input.entityKind as EntityKind
  const fund = fundTypeOf(input)
  if (fund === 'required' || fund === 'invalid') return invalid({ fundType: fund })
  const sub = await orderOf(db, w.rights, id)
  if (!sub) return notFound()
  return atomically(db, async (tx) => {
    // Under the register's lock: the order as it is now, and the group's entities.
    const [now] = await tx.select().from(t.subscription).where(eq(t.subscription.id, id))
    if (!now || !(await mayAddEntity(tx, w.rights, now))) return forbidden()
    const groupId = now.clientGroupId as string
    const held = await heldInGroup(tx, groupId, added)
    if (held) {
      return {
        ok: false,
        status: 409,
        error: 'taken',
        fields: { company: 'in_group', holderId: held.holderId },
      }
    }
    const identity =
      added.kind === 'company'
        ? {
            legalName: added.company.legalName,
            legalForm: added.company.legalForm,
            registrationNumber: added.company.registrationNumber,
            jurisdiction: 'FR',
            city: added.company.city,
            line1: added.company.line1,
            postalCode: added.company.postalCode,
          }
        : {
            legalName: added.name,
            legalForm: added.legalForm,
            registrationNumber: added.registration,
            jurisdiction: added.country,
            city: null,
            line1: '',
            postalCode: '',
          }
    const [org] = await tx
      .insert(t.organisation)
      .values({
        kind: 'legal_entity',
        legalName: identity.legalName,
        legalForm: identity.legalForm,
        registrationNumber: identity.registrationNumber,
        jurisdiction: identity.jurisdiction,
        // The seat, as the demo's register gives it.
        address: identity.city
          ? {
              line1: identity.line1,
              postalCode: identity.postalCode,
              city: identity.city,
              country: 'FR',
            }
          : null,
        parentGroupId: groupId,
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning({ id: t.organisation.id })
    if (!org) throw new Error('addVehicle: no organisation')
    const [holder] = await tx
      .insert(t.holder)
      .values({
        type: 'legal_entity',
        organisationId: org.id,
        // Not professional until compliance retains a category (BO-42).
        mifidCategory: 'retail',
        channelOfOrigin: 'institutional',
        clientGroupId: groupId,
        createdAt: w.now,
        updatedAt: w.now,
      })
      .returning({ id: t.holder.id })
    if (!holder) throw new Error('addVehicle: no holder')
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
    if (!file) throw new Error('addVehicle: no file')
    await tx.insert(t.fileBlock).values(
      added.kind === 'company'
        ? {
            // « Repris du registre public »: the demo register's facts, which BO-42 compares.
            investorFileId: file.id,
            kind: 'identity',
            version: 1,
            data: {
              legalName: added.company.legalName,
              legalForm: added.company.legalForm,
              registrationNumber: added.company.registrationNumber,
              registeredOn: added.company.registeredOn,
              activityCode: added.company.activityCode,
              country: 'FR',
              city: added.company.city,
            },
            source: 'registry',
            enteredBy: null,
            createdAt: w.now,
          }
        : {
            // What its own register knows, typed by the reader: 1vest checks it (the frame's
            // note), and the kind declared with it.
            investorFileId: file.id,
            kind: 'identity',
            version: 1,
            data: {
              legalName: added.name,
              legalForm: added.legalForm,
              registrationNumber: added.registration,
              country: added.country,
              entityKind: kind,
              ...(fund ? { fundType: fund } : {}),
            },
            status: 'pending_validation',
            source: 'holder',
            enteredBy: w.rights.userId,
            confirmedByHolderAt: w.now,
            createdAt: w.now,
          },
    )
    await record(tx, w, {
      subjectType: 'holder',
      subjectId: holder.id,
      holderId: holder.id,
      action: 'holder.created',
      after: {
        fileId: file.id,
        organisationId: org.id,
        clientGroupId: groupId,
        // INV-60: « Une autre société » found in the register, or an entity typed.
        origin: added.kind === 'company' ? 'register' : 'foreign',
      },
    })
    if (added.kind === 'foreign') {
      // The block the reader typed, and its kind, as `declareKind` records one (foundations 7.2).
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId: holder.id,
        action: 'file.block_saved',
        after: {
          kind: 'identity',
          version: 1,
          source: 'holder',
          entityKind: kind,
          ...(fund ? { fundType: fund } : {}),
        },
      })
      await declareFundStatus(tx, w, holder.id, fund)
    }
    await selectVehicleWithin(tx, w, id, {
      holderId: holder.id,
      shareClassId: now.shareClassId ?? undefined,
    })
    if (added.kind === 'company') await declareKind(tx, w, holder.id, kind, fund)
    // INV-61: the file's items follow the kind just written (rules by kind, PRD 10.2).
    await askEntityItems(tx, w, id)
    return ok({ holderId: holder.id })
  })
}

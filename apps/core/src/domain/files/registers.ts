import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { fictitiousSiren, sirenOf } from '../registry/siren'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { REASON_MAX } from '../work/tasks'
import { record, type Tx, type Writer } from '../write'
import { isUuid, linksInto } from './screening'

/**
 * BO-42 « 3. Registres » (foundations 8.2; D3 v174 `BO-42-entite`, v187 `BO-42-registres-etats`
 * and `BO-42-clore-point`): at an entity's file's sending, what it declares is compared with the
 * company register and the register of beneficial owners. The company register answers the
 * demo's companies from the demo's own data, the latest identity block a file of the company
 * holds from it (`registry/companies.ts`); a real number is never asked of the public register
 * for a file (ADR `2026-12-06-company-register.md`, rule 9), so a company the demo's register
 * does not hold is « non trouvée ». The register of beneficial owners is simulated
 * (`register_beneficial_owner`). Each gap is a point compliance closes, with an outcome and a
 * reason; a closed point keeps its gap in the table, and is never reopened: a new consultation
 * opens new points.
 */

export type RegisterElement = Exclude<(typeof t.registerElement.enumValues)[number], 'company'>
export type GapOutcome = (typeof t.registerGapOutcome.enumValues)[number]

/** BO-42's six rows, in its order. */
export const REGISTER_ROWS: readonly RegisterElement[] = [
  'legal_name',
  'legal_form',
  'seat',
  'officers',
  'share_capital',
  'beneficial_owners',
]

export type Seat = { city: string; country: string }
export type NamedPerson = { personId: string; name: string }
/**
 * An officer: INV-60's role codes (`president`, `chief_executive`, `manager`) or the block's; the
 * civility says the role's gender on screen (« directrice générale »).
 */
export type Officer = NamedPerson & { role: string; civility?: string | null }
/** A name or a form (text), a seat, officers, a capital in cents, or owners. */
export type RegisterValue = string | number | Seat | Officer[] | NamedPerson[] | null

export type RegisterRow = {
  element: RegisterElement
  declared: RegisterValue
  /**
   * What the register that holds the element answered: the company register for the first
   * five, the register of beneficial owners for the owners. Null when it holds none.
   */
  registered: RegisterValue
  /**
   * `same` or `gap`, as BO-42 draws them: a value on one side alone is a gap (« Chaque écart est
   * un point à clore »), nothing on either side is the same.
   */
  result: 'same' | 'gap'
}

/** Words compared without case, accents or punctuation. */
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** The forms a name may end with, short, and their names in full. */
const FORMS: Record<string, string> = {
  sas: 'societe par actions simplifiee',
  sasu: 'societe par actions simplifiee unipersonnelle',
  sa: 'societe anonyme',
  sarl: 'societe a responsabilite limitee',
  eurl: 'entreprise unipersonnelle a responsabilite limitee',
  sc: 'societe civile',
  sci: 'societe civile immobiliere',
  snc: 'societe en nom collectif',
  sca: 'societe en commandite par actions',
  sel: 'societe d exercice liberal',
}

/** A form, short or in full, as one key: « SAS » and « Société par actions simplifiée » alike. */
export const formKey = (s: string) => {
  const f = fold(s)
  return FORMS[f.replace(/ /g, '')] ?? f
}

/**
 * A name as the register and a declaration both say it: « CORBÉLIE PARTICIPATIONS » and
 * « Corbélie Participations SAS » are one name, the form a name ends with left out.
 */
export const nameKey = (s: string) => {
  const words = fold(s).split(' ')
  while (words.length > 1 && FORMS[words[words.length - 1] as string]) words.pop()
  return words.join(' ')
}

const keyOf = (element: RegisterElement, value: RegisterValue): string | null => {
  if (value === null) return null
  switch (element) {
    case 'legal_name':
      return nameKey(value as string)
    case 'legal_form':
      return formKey(value as string)
    case 'seat': {
      const seat = value as Seat
      return `${fold(seat.city)}|${seat.country.toUpperCase()}`
    }
    // An empty list says nothing, as no list does: « no owners » is never a value compared.
    case 'officers':
      return (
        (value as Officer[])
          .map((o) => `${o.personId}:${o.role}`)
          .sort()
          .join(',') || null
      )
    case 'share_capital':
      return String(value)
    case 'beneficial_owners':
      return (
        (value as NamedPerson[])
          .map((o) => o.personId)
          .sort()
          .join(',') || null
      )
  }
}

/** One row's result: the two sides compared as the element says. */
export function compare(
  element: RegisterElement,
  declared: RegisterValue,
  registered: RegisterValue,
) {
  const a = keyOf(element, declared)
  const b = keyOf(element, registered)
  return a === b ? ('same' as const) : ('gap' as const)
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Which person ids of a block are kept: a block's data is free text until checked. */
type Keep = (id: unknown) => id is string

/** The officers an identity block names (`{ personId, role }`), in its order. */
const officersIn = (
  data: Record<string, unknown>,
  keep: Keep,
): { personId: string; role: string }[] | null =>
  Array.isArray(data.officers)
    ? data.officers.flatMap((o) =>
        o && keep(o.personId) && typeof o.role === 'string'
          ? [{ personId: o.personId as string, role: o.role as string }]
          : [],
      )
    : null

const ownersIn = (data: Record<string, unknown> | undefined, keep: Keep): string[] | null =>
  data && Array.isArray(data.owners)
    ? data.owners.flatMap((o) => (o && keep(o.personId) ? [o.personId as string] : []))
    : null

type Org = typeof t.organisation.$inferSelect

/** The facts a set of blocks says of a company: the identity block, then its organisation. */
function factsOf(
  identity: Record<string, unknown>,
  org: Pick<Org, 'legalName' | 'legalForm' | 'address'>,
  name: (id: string) => string,
  keep: Keep,
  civility: (id: string) => string | null = () => null,
) {
  const city = text(identity.city) ?? text(org.address?.city)
  const country = text(identity.country) ?? text(org.address?.country) ?? 'FR'
  const officers = officersIn(identity, keep)
  return {
    legal_name: text(identity.legalName) ?? text(org.legalName),
    legal_form: text(identity.legalForm) ?? text(org.legalForm),
    seat: city ? { city, country } : null,
    officers: officers
      ? officers.map((o) => ({ ...o, name: name(o.personId), civility: civility(o.personId) }))
      : null,
    share_capital: Number.isInteger(identity.shareCapital)
      ? (identity.shareCapital as number)
      : null,
  }
}

/** The holder's organisation, for an entity's file; null for a person's. */
async function entityOf(tx: Tx | Database, holderId: string) {
  const [row] = await tx
    .select({ org: t.organisation })
    .from(t.holder)
    .innerJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(and(eq(t.holder.id, holderId), eq(t.holder.type, 'legal_entity')))
  return row?.org ?? null
}

/** Digits of a registration number as stored, spaces and dots removed, compared in SQL. */
const storedDigits = sql`regexp_replace(coalesce(${t.organisation.registrationNumber}, ''), '[^0-9]', '', 'g')`

/**
 * What the demo's company register holds at a number, as `registry/companies.ts` answers it: the
 * company of the demo with that fictitious number, the latest identity block a file of it holds
 * from the register, its organisation where none does. Null for a number the demo does not hold,
 * and for a real number, which is never asked for a file.
 */
async function registered(tx: Tx | Database, siren: string) {
  if (!fictitiousSiren(siren)) return null
  const [org] = await tx
    .select()
    .from(t.organisation)
    .where(and(eq(t.organisation.kind, 'legal_entity'), sql`${storedDigits} = ${siren}`))
    .limit(1)
  if (!org) return null
  const [block] = await tx
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .where(
      and(
        eq(t.holder.organisationId, org.id),
        eq(t.fileBlock.kind, 'identity'),
        eq(t.fileBlock.source, 'registry'),
      ),
    )
    .orderBy(desc(t.fileBlock.createdAt), desc(t.fileBlock.version))
    .limit(1)
  const owners = await tx
    .select({ personId: t.registerBeneficialOwner.personId })
    .from(t.registerBeneficialOwner)
    .where(eq(t.registerBeneficialOwner.organisationId, org.id))
  return { org, identity: block?.data ?? {}, owners: owners.map((o) => o.personId) }
}

/**
 * Consults both registers for an entity's file being sent, and opens a point for each gap: one
 * point alone for a company the register does not hold (« Un seul point pour les six lignes »).
 * An entity that declares no SIREN is not found either. Nothing for a person's file. Written in
 * the sending's transaction, with its line, compliance's only.
 */
async function compareRegisters(
  tx: Tx | Database,
  now: Date,
  file: { id: string; holderId: string },
) {
  const org = await entityOf(tx, file.holderId)
  if (!org) return null
  const current = await tx
    .select({ kind: t.fileBlock.kind, data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        inArray(t.fileBlock.kind, ['identity', 'beneficial_owners']),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  const identity = current.find((b) => b.kind === 'identity')?.data ?? {}
  const number = text(identity.registrationNumber) ?? text(org.registrationNumber)
  // No SIREN (none declared, or a foreign number): no register can find the entity, which is
  // « non trouvée », one point to close (« Écart expliqué » for a company registered abroad).
  const siren = number ? sirenOf(number) : null
  // The entity's blocks may name only the people the graph ties to it, as its screening reads
  // them (`files/screening.ts`); the register's are the demo's own.
  const { tied } = await linksInto(tx, now, org.id)
  const tiedPerson: Keep = (id): id is string => isUuid(id) && tied.has(id)
  const declaredOwners = ownersIn(
    current.find((b) => b.kind === 'beneficial_owners')?.data,
    tiedPerson,
  )
  const register = siren ? await registered(tx, siren) : null
  const ids = [
    ...(officersIn(identity, tiedPerson) ?? []).map((o) => o.personId),
    ...(declaredOwners ?? []),
    ...(register ? (officersIn(register.identity, isUuid) ?? []).map((o) => o.personId) : []),
    ...(register?.owners ?? []),
  ]
  const people =
    ids.length > 0
      ? await tx
          .select({
            id: t.person.id,
            first: t.person.firstNames,
            last: t.person.lastName,
            civility: t.person.civility,
          })
          .from(t.person)
          .where(inArray(t.person.id, [...new Set(ids)]))
      : []
  const name = (id: string) => {
    const p = people.find((x) => x.id === id)
    return p ? `${p.first} ${p.last}` : ''
  }
  const civility = (id: string) => people.find((x) => x.id === id)?.civility ?? null

  const owners = (list: string[] | null) =>
    list ? list.map((personId) => ({ personId, name: name(personId) })) : null
  const declared = {
    ...factsOf(identity, org, name, tiedPerson, civility),
    beneficial_owners: owners(declaredOwners),
  }
  const found = register
    ? {
        ...factsOf(register.identity, register.org, name, isUuid, civility),
        beneficial_owners: owners(register.owners),
      }
    : null
  const rows: RegisterRow[] = REGISTER_ROWS.map((element) => {
    const registeredValue = found ? found[element] : null
    return {
      element,
      declared: declared[element],
      registered: registeredValue,
      result: found ? compare(element, declared[element], registeredValue) : 'gap',
    }
  })
  return { org, siren, found: Boolean(found), rows, declared }
}

/**
 * The registers read now, nothing stored: what a review shows before the sending stores its
 * consultation (D1 (suite) v64 2 a). Null for a person's file.
 */
export async function previewRegisters(
  db: Tx | Database,
  now: Date,
  file: { id: string; holderId: string },
) {
  const compared = await compareRegisters(db, now, file)
  return compared ? { consultedAt: now, found: compared.found, rows: compared.rows } : null
}

/**
 * The registers consulted at an entity's file's sending, in its transaction: the six rows
 * compared and stored as read, a point opened for each gap, or one for a company not found.
 * Null for a person's file.
 */
export async function consultRegisters(tx: Tx, w: Writer, file: { id: string; holderId: string }) {
  const compared = await compareRegisters(tx, w.now, file)
  if (!compared) return null
  const { org, siren, found, rows } = compared
  const [check] = await tx
    .insert(t.registerCheck)
    .values({
      investorFileId: file.id,
      organisationId: org.id,
      registrationNumber: siren,
      consultedAt: w.now,
      found,
      rows,
    })
    .returning({ id: t.registerCheck.id })
  const gaps: (typeof t.registerElement.enumValues)[number][] = found
    ? rows.filter((r) => r.result === 'gap').map((r) => r.element)
    : ['company']
  if (gaps.length > 0) {
    await tx.insert(t.registerGap).values(
      gaps.map((element) => ({
        checkId: check?.id as string,
        investorFileId: file.id,
        element,
        createdAt: w.now,
      })),
    )
  }
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: 'file.registers_consulted',
    after: { found, gaps: gaps.length },
    staffOnly: true,
  })
  return { checkId: check?.id as string, found, gaps: gaps.length }
}

/** The latest consultation of a file's registers, or null before its sending. */
export async function latestCheck(db: Tx | Database, fileId: string) {
  const [check] = await db
    .select()
    .from(t.registerCheck)
    .where(eq(t.registerCheck.investorFileId, fileId))
    .orderBy(desc(t.registerCheck.consultedAt), desc(t.registerCheck.createdAt))
    .limit(1)
  return check ?? null
}

/** The points of the latest consultation still open: what approval waits on. */
export async function openGaps(db: Tx | Database, fileId: string) {
  const check = await latestCheck(db, fileId)
  if (!check) return []
  return db
    .select({ id: t.registerGap.id, element: t.registerGap.element })
    .from(t.registerGap)
    .where(and(eq(t.registerGap.checkId, check.id), isNull(t.registerGap.closedAt)))
}

export const GAP_OUTCOMES: readonly GapOutcome[] = [
  'corrected',
  'explained',
  'reported_to_registry',
]

/**
 * BO-42 « Clore le point »: compliance closes a point of the latest consultation with one outcome
 * and a reason, both required. « Divergence signalée au greffe » holds for the owners of a company
 * the register holds, and is simulated: nothing is sent, the line says it (rule 9). A closed point
 * is not reopened.
 */
export async function closeRegisterGap(
  db: Database,
  w: Writer,
  fileId: string,
  input: { gapId?: unknown; outcome?: unknown; reason?: unknown },
): Promise<Outcome<typeof t.registerGap.$inferSelect>> {
  const decision = await authorize(db, w.rights, 'file.decide', {
    kind: 'investor_file',
    id: fileId,
  })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const outcome = GAP_OUTCOMES.find((o) => o === input.outcome)
  if (!outcome) return invalid({ outcome: 'required' })
  const reason = typeof input.reason === 'string' ? input.reason.trim() : ''
  if (!reason) return invalid({ reason: 'required' })
  if (reason.length > REASON_MAX) return invalid({ reason: 'too_long' })
  if (input.gapId == null || input.gapId === '') return invalid({ gapId: 'required' })
  if (!isUuid(input.gapId)) return invalid({ gapId: 'unknown' })
  const gapId = input.gapId
  return atomically(db, async (tx) => {
    const [file] = await tx
      .select()
      .from(t.investorFile)
      .where(eq(t.investorFile.id, fileId))
      .for('update')
    if (!file) return notFound()
    if (!['in_review', 'info_requested'].includes(file.status)) return wrongStatus(file.status)
    const check = await latestCheck(tx, fileId)
    const [gap] = check
      ? await tx
          .select()
          .from(t.registerGap)
          .where(and(eq(t.registerGap.id, gapId), eq(t.registerGap.checkId, check.id)))
      : []
    if (!gap) return notFound()
    if (gap.closedAt) return invalid({ gap: 'closed' })
    if (outcome === 'reported_to_registry' && gap.element !== 'beneficial_owners') {
      return invalid({ outcome: 'beneficial_owners_only' })
    }
    const [after] = await tx
      .update(t.registerGap)
      .set({ outcome, reason, closedBy: w.rights.userId, closedAt: w.now })
      .where(eq(t.registerGap.id, gap.id))
      .returning()
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: fileId,
      holderId: file.holderId,
      action: 'file.register_gap_closed',
      after: {
        gapId: gap.id,
        element: gap.element,
        outcome,
        simulated: outcome === 'reported_to_registry',
      },
      reason,
      staffOnly: true,
    })
    return ok(after as typeof t.registerGap.$inferSelect)
  })
}

/**
 * The registers as BO-42 reads them, for compliance: the latest consultation's rows, its points
 * (with who closed them and the request each waits on), and how many are open. Null before the
 * file's sending (« Pas encore consultés »), or for a file the registers are not consulted for.
 */
export async function registersOf(
  db: Database,
  file: { id: string; holderId: string; status: string },
  now: Date,
) {
  const fileId = file.id
  const check = await latestCheck(db, fileId)
  if (!check) {
    // Before the sending (D3 v187 `BO-42-registres-etats` state 2, « Pas encore consultés »):
    // what the entity declares so far, the registers not asked yet. Nothing is stored.
    if (file.status !== 'draft') return null
    const preview = await compareRegisters(db, now, file)
    if (!preview) return null
    // « Le dossier est en préparation par Paul Estève » (state 2): who prepares it now.
    const preparers = await clientUsers(
      db as unknown as Tx,
      await holderPlace(db as unknown as Tx, file.holderId),
      ['preparer'],
      now,
    )
    const preparedBy =
      preparers.length > 0
        ? (
            await db
              .select({ name: t.appUser.displayName })
              .from(t.appUser)
              .where(inArray(t.appUser.id, preparers))
              .orderBy(t.appUser.displayName)
          ).map((u) => u.name)
        : []
    return {
      consultedAt: null,
      preparedBy,
      registrationNumber: preview.siren,
      found: null,
      rows: REGISTER_ROWS.map((element) => ({
        element,
        declared: preview.declared[element],
        registered: null,
        result: null,
      })),
      gaps: [],
      open: 0,
    }
  }
  const gaps = await db
    .select({
      id: t.registerGap.id,
      element: t.registerGap.element,
      outcome: t.registerGap.outcome,
      reason: t.registerGap.reason,
      closedAt: t.registerGap.closedAt,
      closedBy: t.registerGap.closedBy,
      closedByName: t.appUser.displayName,
      requestId: t.registerGap.requestId,
      requestStatus: t.request.status,
      requestCreatedAt: t.request.createdAt,
    })
    .from(t.registerGap)
    .leftJoin(t.appUser, eq(t.appUser.id, t.registerGap.closedBy))
    .leftJoin(t.request, eq(t.request.id, t.registerGap.requestId))
    .where(eq(t.registerGap.checkId, check.id))
    .orderBy(t.registerGap.createdAt)
  const order = (e: string) => (e === 'company' ? -1 : REGISTER_ROWS.indexOf(e as RegisterElement))
  gaps.sort((a, b) => order(a.element) - order(b.element))
  return {
    consultedAt: check.consultedAt,
    registrationNumber: check.registrationNumber,
    found: check.found,
    rows: check.rows as RegisterRow[],
    gaps,
    open: gaps.filter((g) => g.closedAt === null).length,
  }
}

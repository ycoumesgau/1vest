import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { capReached, dailyCap } from '../demo/caps'
import { type CompanyExtract, extractOf } from '../institutional/company-extract'
import { atomically, forbidden, invalid, notFound, type Outcome, ok } from '../outcome'
import { lookupCompany, type Reach } from '../registry/companies'
import { fictitiousSiren, sirenOf } from '../registry/siren'
import { registerNameAt } from '../seed/companies'
import { record, type Tx, type Writer } from '../write'
import { signatoryOf } from './signatory'

/**
 * How a company's register extract (Kbis) compares with the national register and with its file
 * (D2 v216 `PAR-26-kbis`, #1312), as one note the step shows under the fields: the lines are the
 * core's, in the board's order (« d'abord le SIREN, puis le registre, puis le dossier »), so that
 * the screen never decides what differs. A SIREN of another company is the only case that blocks
 * (`blocked`); the save refuses it on the server (422, `blocks.ts`, `aid-draft.ts`). Pure reads:
 * nothing is written here.
 */

export type ComparedField = 'legalName' | 'president'

export type NoteLine =
  /** The number read is another company's (1 b): « Le registre rattache le SIREN … à … ». */
  | { kind: 'other_company'; read: string; company: string; file: string | null }
  /** The register does not know the number read (3): the number read and the file's. */
  | { kind: 'register_unknown'; read: string; file: string | null }
  /** The register does not answer (3): compared later, never a block. */
  | { kind: 'register_unavailable' }
  /** The extract and the register differ on a field (1): both values. */
  | { kind: 'register_differs'; field: ComparedField; read: string; register: string }
  /** The extract (and the register) differ from the file (2): a change, before and after. */
  | { kind: 'file_differs'; field: ComparedField; read: string; file: string; since: string | null }

export type RegistryNote = {
  /**
   * `match`: the register answered and nothing differs; `differs`: a line to read; `blocked`:
   * another company's number; `none`: nothing could be compared.
   */
  state: 'match' | 'differs' | 'blocked' | 'none'
  lines: NoteLine[]
  /** The fields both the extract and the register gave, so compared (« … concorde », v70 4 a). */
  compared: ('legalName' | 'president')[]
  /** What the register holds, for « Au registre : … » and « Reprendre la valeur du registre ». */
  register: { legalName: string | null; president: string | null } | null
  /**
   * The president the extract names, and whether the file still has to name them its legal
   * representative (« Nouvelle présidence à renseigner », the send refused until then).
   */
  presidency: { name: string; pending: boolean } | null
}

export type ExtractValues = {
  legalName: string | null
  registrationNumber: string | null
  president: string | null
}

/** `000000081` → `000 000 081`. */
export const spaced = (siren: string) =>
  `${siren.slice(0, 3)} ${siren.slice(3, 6)} ${siren.slice(6)}`

/** A name compared without case, accents, punctuation or a company's form. */
export const sameName = (a: string, b: string): boolean => {
  const plain = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      // « S.A.S. » is « sas »: the dots go before the legal forms do.
      .replace(/\b([a-z])\.(?=[a-z]\b)/g, '$1')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\b(sas|sasu|sarl|eurl|sa|sci|sc|snc)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  return plain(a) === plain(b)
}

/** A person's name compared whatever the order of first and last names. */
const CIVILITIES = new Set(['m', 'mme', 'mlle', 'mr', 'mrs', 'ms', 'monsieur', 'madame', 'dr'])
/**
 * The same person, whatever the order, the accents, a civility (« M. »), or given names one of
 * them leaves out (a Kbis lists them all): one's words within the other's, two of them at least.
 */
export const samePerson = (a: string, b: string): boolean => {
  const words = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w && !CIVILITIES.has(w))
  const x = words(a)
  const y = words(b)
  const [few, many] = x.length <= y.length ? [x, new Set(y)] : [y, new Set(x)]
  if (few.length === 0) return false
  if (few.length === 1) return x.length === y.length && few[0] === [...many][0]
  return few.every((w) => many.has(w))
}

/** A president who is a company (« X Holding SAS »): « Personnes » names people only. */
const companyName = (name: string) =>
  /\b(sas|sasu|sarl|eurl|sa|sca|sci|sc|snc|holding|societe)\b/i.test(
    name.normalize('NFD').replace(/\p{M}/gu, ''),
  )

const same = (field: ComparedField, a: string, b: string) =>
  field === 'legalName' ? sameName(a, b) : samePerson(a, b)

/** What the file says of the company: its name, its number, who represents it, and since when. */
export async function fileFacts(db: Pick<Database, 'select'>, fileId: string, now: Date) {
  const [row] = await db
    .select({
      holderId: t.investorFile.holderId,
      type: t.holder.type,
      organisationId: t.holder.organisationId,
      legalName: t.organisation.legalName,
      number: t.organisation.registrationNumber,
    })
    .from(t.investorFile)
    .innerJoin(t.holder, eq(t.holder.id, t.investorFile.holderId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.investorFile.id, fileId))
  if (!row) return null
  const signer = await signatoryOf(db, row.holderId, now)
  // « Au dossier, depuis le … »: the day the file's identity block was entered.
  const [block] = await db
    .select({ createdAt: t.fileBlock.createdAt, data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const held = (block?.data ?? {}) as Record<string, unknown>
  // The president's « depuis le … »: the day his link to the company starts, else the block's.
  const [link] =
    signer && signer.role !== 'self' && row.organisationId
      ? await db
          .select({ on: t.relationship.startsOn })
          .from(t.relationship)
          .where(
            and(
              eq(t.relationship.fromPersonId, signer.personId),
              eq(t.relationship.toOrganisationId, row.organisationId),
              inArray(t.relationship.type, ['legal_representative', 'authorised_signatory']),
            ),
          )
          .orderBy(asc(t.relationship.startsOn))
          .limit(1)
      : []
  return {
    holderId: row.holderId,
    type: row.type,
    organisationId: row.organisationId,
    // The file's name: its identity block's when an extract changed it, else the organisation's.
    legalName:
      (typeof held.legalName === 'string' && held.legalName.trim()) || row.legalName || null,
    registrationNumber: row.number ?? null,
    president: signer && signer.role !== 'self' ? signer.name || null : null,
    since: block ? parisDay(block.createdAt) : null,
    presidentSince: link?.on ?? (block ? parisDay(block.createdAt) : null),
  }
}

const parisDay = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(at)

/**
 * Whether the file names `name` among the company's powers (representative or signatory): an
 * accepted link, or one proposed or declared and not refused (compliance decides it with the
 * file), not ended.
 */
export async function namesRepresentative(
  db: Pick<Database, 'select'>,
  organisationId: string,
  name: string,
  now: Date,
): Promise<boolean> {
  const links = await db
    .select({ first: t.person.firstNames, last: t.person.lastName })
    .from(t.relationship)
    .innerJoin(t.person, eq(t.person.id, t.relationship.fromPersonId))
    .where(
      and(
        eq(t.relationship.toOrganisationId, organisationId),
        // The adviser names the new presidency at the step « Personnes » as a signatory (D2 v215
        // offers no representative role there, #1290); the entity's own team declares it.
        inArray(t.relationship.type, ['legal_representative', 'authorised_signatory']),
        inArray(t.relationship.status, ['validated', 'proposed', 'declared']),
        or(
          isNull(t.relationship.endsOn),
          sql`${t.relationship.endsOn} >= ${now.toISOString().slice(0, 10)}`,
        ),
      ),
    )
  return links.some((l) => samePerson(`${l.first ?? ''} ${l.last ?? ''}`, name))
}

/**
 * Whose number is it, when it is not the file's: the demo register's name for a fictitious number
 * (never a tenant's record), the public register's for a real one. `unavailable` when the public
 * register does not answer.
 */
async function ownerOf(
  db: Database,
  siren: string,
  lookup: typeof lookupCompany,
): Promise<{ name: string } | { unavailable: true } | null> {
  if (fictitiousSiren(siren)) {
    const name = registerNameAt(siren)
    return name ? { name } : null
  }
  // A real number: the public register only; no organisation of the demo is reached.
  const found = await lookup(db, siren, [])
  if (found.found) return { name: found.found.company.legalName }
  return found.reason === 'register_unavailable' ? { unavailable: true } : null
}

/**
 * The note for these values on this company's file. `facts` is the file's (`fileFacts`); the
 * register is asked once, by the number read, else the file's, within the file's organisation.
 */
export async function checkRegistry(
  db: Database,
  facts: NonNullable<Awaited<ReturnType<typeof fileFacts>>>,
  values: ExtractValues,
  now: Date,
  lookup: typeof lookupCompany = lookupCompany,
): Promise<RegistryNote> {
  const read = values.registrationNumber ? sirenOf(values.registrationNumber) : null
  const own = facts.registrationNumber ? sirenOf(facts.registrationNumber) : null
  const siren: NoteLine[] = []
  const register: NoteLine[] = []
  let held: RegistryNote['register'] = null
  const compared: RegistryNote['compared'] = []
  let blocked = false
  let answered = false
  if (read && own && read !== own) {
    // Another number than the file's: whose is it?
    const owner = await ownerOf(db, read, lookup)
    if (owner && 'name' in owner) {
      blocked = true
      siren.push({
        kind: 'other_company',
        read: spaced(read),
        company: owner.name,
        file: spaced(own),
      })
    } else if (owner) register.push({ kind: 'register_unavailable' })
    else siren.push({ kind: 'register_unknown', read: spaced(read), file: spaced(own) })
  } else {
    const number = read ?? own
    if (number) {
      const reach: Reach = facts.organisationId ? [facts.organisationId] : []
      const found = await lookup(db, number, reach)
      if (found.found) {
        answered = true
        const company = found.found.company
        const head = company.officers.find((o) => o.kind === 'person') ?? null
        held = { legalName: company.legalName, president: head?.name ?? null }
        for (const field of ['legalName', 'president'] as const) {
          const mine = values[field]
          const theirs = held[field]
          if (mine && theirs) compared.push(field)
          if (mine && theirs && !same(field, mine, theirs)) {
            register.push({ kind: 'register_differs', field, read: mine, register: theirs })
          }
        }
      } else if (found.reason === 'register_unavailable') {
        register.push({ kind: 'register_unavailable' })
      } else {
        siren.push({
          kind: 'register_unknown',
          read: spaced(number),
          file: own ? spaced(own) : null,
        })
      }
    }
  }
  // The file last: a value the register contradicts is said once, by the register's line.
  const file: NoteLine[] = []
  if (!blocked) {
    for (const field of ['legalName', 'president'] as const) {
      const mine = values[field]
      const theirs = facts[field]
      const contradicted = register.some((l) => l.kind === 'register_differs' && l.field === field)
      if (mine && theirs && !contradicted && !same(field, mine, theirs)) {
        file.push({
          kind: 'file_differs',
          field,
          read: mine,
          file: theirs,
          since: field === 'president' ? facts.presidentSince : facts.since,
        })
      }
    }
  }
  const lines = [...siren, ...register, ...file]
  const president = values.president?.trim() || null
  const presidency =
    president && facts.organisationId && !blocked
      ? {
          name: president,
          pending:
            !companyName(president) &&
            !(facts.president && samePerson(facts.president, president)) &&
            !(await namesRepresentative(db, facts.organisationId, president, now)),
        }
      : null
  return {
    state: blocked ? 'blocked' : lines.length > 0 ? 'differs' : answered ? 'match' : 'none',
    lines,
    compared,
    register: held,
    presidency,
  }
}

/**
 * The extract with how it compared on the day it was saved: `unavailable` is compared again by
 * the files' nightly run (`registry-recheck.ts`), and a gap found then is said to the adviser.
 */
export const comparedExtract = (
  extract: CompanyExtract,
  note: RegistryNote,
  day: string,
  by: string,
): CompanyExtract => ({
  ...extract,
  compared: {
    on: day,
    state: note.lines.some((l) => l.kind === 'register_unavailable') ? 'unavailable' : note.state,
    by,
  },
})

/**
 * The public register asked for a real number that is not the file's: one of the caller's day's
 * register searches (`company_searches`, as PAR-22's), journaled staff-only; the cap reached, the
 * refusal. The file's own number and the demo's fictitious ones are not counted. Null: go on.
 */
export async function spendLookup(
  tx: Tx,
  w: Writer,
  file: { id: string; holderId: string; registrationNumber: string | null },
  number: string | null,
): Promise<Outcome<never> | null> {
  const siren = number ? sirenOf(number) : null
  const own = file.registrationNumber ? sirenOf(file.registrationNumber) : null
  if (!siren || siren === own || fictitiousSiren(siren)) return null
  if (await capReached(tx as unknown as Database, w.rights.userId, 'company_searches', w.now)) {
    return dailyCap('company_searches')
  }
  await record(tx, w, {
    subjectType: 'investor_file',
    subjectId: file.id,
    holderId: file.holderId,
    action: 'vehicle.company_searched',
    after: { bySiren: true },
    staffOnly: true,
  })
  return null
}

/**
 * D2 v216 `PAR-26-kbis` 2 b: the file's register extract names a president the file does not
 * name as its legal representative (« Nouvelle présidence à renseigner »): the file is not sent
 * until the step « Personnes » names them (409 `gate` `presidency`, `sending.ts`). The president
 * read is compared with the file's current representative and with every link proposed or
 * accepted, not ended.
 */
export async function presidencyPending(
  db: Pick<Database, 'select'>,
  fileId: string,
  now: Date,
): Promise<string | null> {
  const facts = await fileFacts(db, fileId, now)
  if (!facts || facts.type === 'person' || !facts.organisationId) return null
  const [block] = await db
    .select({ data: t.fileBlock.data })
    .from(t.fileBlock)
    .where(
      and(
        eq(t.fileBlock.investorFileId, fileId),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
    .orderBy(desc(t.fileBlock.version))
    .limit(1)
  const president = extractOf(block?.data)?.president?.trim()
  if (!president || companyName(president)) return null
  if (facts.president && samePerson(facts.president, president)) return null
  return (await namesRepresentative(db, facts.organisationId, president, now)) ? null : president
}

const MAX_NAME = 200

/**
 * `POST /v1/{audience}/files/{id}/registry-check` `{ legalName, registrationNumber, president }`:
 * the note for the values as the adviser corrected them on the step (« Reprendre la valeur du
 * registre », a misread SIREN typed again), without reading the piece again: nothing is counted
 * but the public register's lookup of a real number that is not the file's, in the day's searches
 * (`company_searches`, as PAR-22's). A company's file the caller may fill only.
 */
export async function checkExtract(
  db: Database,
  w: Writer,
  fileId: string,
  input: { legalName?: unknown; registrationNumber?: unknown; president?: unknown },
  lookup: typeof lookupCompany = lookupCompany,
): Promise<Outcome<RegistryNote>> {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  const facts = await fileFacts(db, fileId, w.now)
  if (!facts || facts.type === 'person') return notFound()
  const fields: Record<string, string> = {}
  const name = (k: 'legalName' | 'president') => {
    const v = input[k]
    if (v === undefined || v === null || v === '') return null
    if (typeof v !== 'string' || v.trim().length > MAX_NAME) {
      fields[k] = 'invalid'
      return null
    }
    return v.trim() || null
  }
  const legalName = name('legalName')
  const president = name('president')
  const n = input.registrationNumber
  let registrationNumber: string | null = null
  if (n !== undefined && n !== null && n !== '') {
    const siren = typeof n === 'string' ? sirenOf(n) : null
    if (!siren) fields.registrationNumber = 'invalid'
    else registrationNumber = siren
  }
  if (Object.keys(fields).length > 0) return invalid(fields)
  const own = facts.registrationNumber ? sirenOf(facts.registrationNumber) : null
  const spent = await atomically(db, async (tx) => {
    const refused = await spendLookup(
      tx,
      w,
      { id: fileId, holderId: facts.holderId, registrationNumber: facts.registrationNumber },
      registrationNumber,
    )
    return refused ?? ok(null)
  })
  if (!spent.ok) return spent
  return ok(
    await checkRegistry(db, facts, { legalName, registrationNumber, president }, w.now, lookup),
  )
}

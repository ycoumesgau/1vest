import { and, eq, inArray, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Storage } from '../documents/storage'
import { readPiece } from '../files/address-reading'
import { SUBMITTABLE } from '../files/service'
import { atomically, forbidden, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import type { Scan } from '../subscriptions/paper-reading'
import { record, type Writer } from '../write'
import { currentFile, type FileOf, reach } from './entity-file'
import { type EntityIdentity, getEntityIdentity } from './entity-identity'
import { type AccountsProposal, SIZE_KEYS, type SizeKey } from './entity-identity-rules'

/**
 * The automatic reading of an entity's annual accounts (D1 (suite) v29 point 1, frame 1f): the
 * piece filed on its item « Derniers comptes annuels » is read by the engine of the paper form
 * (« Lecture du document… » on its line), and what it reads proposes INV-62's three thresholds,
 * marked « Proposé d'après les comptes annuels {year} ». A proposal, never an answer: an answer
 * the team gave stays (`sizesOf`), and the team checks the rest before sending (foundations 11.1,
 * point 3). Each reading counts in the day's share (`readPiece`).
 */
export const ACCOUNTS_CATEGORY = 'annual_accounts'
/** The timeline's line of a proposal written: its year and the piece, never the figures. */
export const ACCOUNTS_READ = 'entity_file.accounts_read'

export type AccountsRead = {
  /** The financial year the accounts close, as printed. */
  year: number | null
  /** ISO 4217, as the accounts are drawn up. */
  currency: string | null
  /** The balance sheet total (« total du bilan »). */
  balanceSheet: number | null
  /** The net turnover (« chiffre d'affaires net »). */
  turnover: number | null
  /** The equity (« capitaux propres »). */
  equity: number | null
  /** INV-65: the operating income (« total des produits d'exploitation »). */
  operatingIncome?: number | null
  /** INV-65: the financial income (« total des produits financiers »: dividends, interest). */
  financialIncome?: number | null
  /**
   * INV-65: the investments held, net (« immobilisations financières » and « valeurs mobilières
   * de placement »).
   */
  financialAssets?: number | null
}
export type AccountsEngine = { accounts(scan: Scan): Promise<AccountsRead> }

/**
 * A large undertaking's thresholds, in euros (MiFID II, Annex II, I(2)(a); « Total de bilan de
 * 20 M€ ou plus »): at or above, `above`.
 */
export const THRESHOLDS: Record<SizeKey, number> = {
  balanceSheet: 20_000_000,
  turnover: 40_000_000,
  equity: 2_000_000,
}

/** The item's statuses whose piece is read: received, or in review (its replacement). */
const READABLE = ['received', 'in_review'] as const

/**
 * What the reading proposes: a year, in euros, and a band for each figure read; null without a
 * year, in another currency, or with no figure (nothing is proposed then).
 */
export function proposalOf(read: AccountsRead, today: Date): AccountsProposal | null {
  const year = read.year
  if (
    typeof year !== 'number' ||
    !Number.isInteger(year) ||
    year < 2000 ||
    year > today.getUTCFullYear()
  )
    return null
  if (read.currency?.trim().toUpperCase() !== 'EUR') return null
  const out: AccountsProposal = { year }
  for (const key of SIZE_KEYS) {
    const v = read[key]
    if (typeof v === 'number' && Number.isFinite(v))
      out[key] = v >= THRESHOLDS[key] ? 'above' : 'below'
  }
  // INV-65's questions 2 and 3: more than half of the income from investments (the financial
  // income against it and the operating income), more than half of the assets investments (the
  // financial fixed assets and securities against the balance sheet total).
  const figure = (v: number | null | undefined) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
  const financialIncome = figure(read.financialIncome)
  const operatingIncome = figure(read.operatingIncome)
  if (financialIncome !== null && operatingIncome !== null && financialIncome + operatingIncome > 0)
    out.investmentIncome = financialIncome * 2 > financialIncome + operatingIncome ? 'yes' : 'no'
  const financialAssets = figure(read.financialAssets)
  const total = figure(read.balanceSheet)
  if (financialAssets !== null && total !== null && total > 0 && financialAssets <= total)
    out.investmentAssets = financialAssets * 2 > total ? 'yes' : 'no'
  return SIZE_KEYS.some((k) => out[k]) || out.investmentIncome || out.investmentAssets ? out : null
}

/**
 * `POST /v1/investor/subscriptions/{id}/entity-file/accounts-reading`: `{ requirementId }`, the
 * item « Derniers comptes annuels » whose piece was just filed. Read by who may fill the file,
 * while it is open to the team; its proposal written on the identity block, which keeps the
 * register's facts and the answers. Answers INV-62's read.
 */
export async function readEntityAccounts(
  db: Database,
  w: Writer,
  storage: Storage,
  engine: AccountsEngine | null,
  of: FileOf,
  input: { requirementId?: unknown },
): Promise<Outcome<EntityIdentity>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const known = await currentFile(db, reached.value.holderId)
  if (!known) return notFound()
  // A reader of the entity is told no, as `saveEntityIdentity` tells him: he reads the section.
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: known.id })
  if (!fill.allowed) return forbidden()
  const id = input.requirementId
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return notFound()
  const [item] = await db
    .select({ status: t.requirement.status, documentId: t.requirement.documentId })
    .from(t.requirement)
    .where(
      and(
        eq(t.requirement.id, id.toLowerCase()),
        eq(t.requirement.investorFileId, known.id),
        eq(t.requirement.kind, ACCOUNTS_CATEGORY),
      ),
    )
  if (!item) return notFound()
  if (!item.documentId || !(READABLE as readonly string[]).includes(item.status))
    return wrongStatus(item.status)
  // The right to fill, the file open to the team, the piece the holder's, the day's share.
  const read = await readPiece(
    db,
    w,
    storage,
    known.id,
    { documentId: item.documentId },
    ACCOUNTS_CATEGORY,
    engine ? (scan) => engine.accounts(scan) : null,
  )
  if (!read.ok) return read
  const proposal = proposalOf(read.value.read, w.now)
  if (proposal) {
    const written = await atomically(db, async (tx) => {
      // The engine took seconds: the file and the item read again under lock. A file sent
      // meanwhile, or a piece replaced, takes no proposal from what was read.
      const [file] = await tx
        .select({ status: t.investorFile.status })
        .from(t.investorFile)
        .where(eq(t.investorFile.id, known.id))
        .for('update')
      if (!file || !(SUBMITTABLE as readonly string[]).includes(file.status)) return ok(null)
      const [still] = await tx
        .select({ id: t.requirement.id })
        .from(t.requirement)
        .where(
          and(
            eq(t.requirement.id, id.toLowerCase()),
            eq(t.requirement.documentId, item.documentId as string),
            inArray(t.requirement.status, [...READABLE]),
          ),
        )
        .for('update')
      if (!still) return ok(null)
      const [current] = await tx
        .select()
        .from(t.fileBlock)
        .where(
          and(
            eq(t.fileBlock.investorFileId, known.id),
            eq(t.fileBlock.kind, 'identity'),
            isNull(t.fileBlock.supersededAt),
          ),
        )
        .for('update')
      // No identity block yet (the register not read): nothing to propose on.
      if (!current) return ok(null)
      await tx
        .update(t.fileBlock)
        .set({ supersededAt: w.now })
        .where(eq(t.fileBlock.id, current.id))
      const [block] = await tx
        .insert(t.fileBlock)
        .values({
          investorFileId: known.id,
          kind: 'identity',
          version: current.version + 1,
          data: { ...(current.data as Record<string, unknown>), accounts: proposal },
          validUntil: current.validUntil,
          // New data waits for review, as any save of the block (`saveBlock`).
          status: 'pending_validation',
          // The register's facts keep their own version (`source: 'registry'`, its day); the
          // answers keep their author (who read the accounts is on the line).
          source: current.source === 'registry' ? 'holder' : current.source,
          enteredBy: current.enteredBy,
          confirmedByHolderAt: current.confirmedByHolderAt,
          createdAt: w.now,
        })
        .returning({ version: t.fileBlock.version })
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: known.id,
        holderId: reached.value.holderId,
        action: ACCOUNTS_READ,
        after: {
          kind: 'identity',
          version: block?.version,
          year: proposal.year,
          documentId: item.documentId,
        },
      })
      return ok(null)
    })
    if (!written.ok) return written
  }
  return getEntityIdentity(db, w.rights, of, w.now)
}

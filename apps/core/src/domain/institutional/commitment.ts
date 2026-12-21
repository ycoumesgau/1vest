import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import type { Tx } from '../write'
import { amountStateOf } from './amount'

type Subscription = typeof t.subscription.$inferSelect

/**
 * INV-67 « Engagement », the third phase of an institutional subscription (investor PRD 10.1 and
 * INV-67): its declarations, grouped « as in INV-53 » under the six headings the PRD and D1's
 * INV-68 name (« risques et durée, documents, appels de fonds, fiscalité, origine des fonds,
 * catégorie d'investisseur »).
 */
export const INSTITUTIONAL_DECLARATION_GROUPS = [
  'risks',
  'documents',
  'capital_calls',
  'tax',
  'source_of_funds',
  'investor_category',
] as const
export type InstitutionalDeclarationGroup = (typeof INSTITUTIONAL_DECLARATION_GROUPS)[number]
/**
 * The version of INV-67's texts an acceptance records; a new text asks for them again. The texts
 * themselves come with INV-67's design (#582), which sets this version again.
 */
export const INSTITUTIONAL_DECLARATIONS_VERSION = '2026-12'

/**
 * INV-67 `commitment.documents_opened`: « Fund rules and, for a non-professional investor, the key
 * information document; opened and timestamped ». Each opening is its own record.
 */
export const FUND_DOCUMENTS = ['regulation', 'kid'] as const
export type FundDocument = (typeof FUND_DOCUMENTS)[number]
export type Opening = { version: string; at: string; userId: string }

/** What INV-67 still asks, in the order the phase lists it. */
export type CommitmentItem =
  | 'share_class'
  | 'amount'
  | 'amount_confirmation'
  | `opened:${FundDocument}`
  | `declaration:${InstitutionalDeclarationGroup}`

/** The fund's documents opened for the order, kept in its answers (`fundDocumentsOpened`). */
export function openingsOf(
  sub: Pick<Subscription, 'answers'>,
): Partial<Record<FundDocument, Opening>> {
  const raw = sub.answers.fundDocumentsOpened
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Partial<Record<FundDocument, Opening>> = {}
  for (const doc of FUND_DOCUMENTS) {
    const o = (raw as Record<string, unknown>)[doc] as Partial<Opening> | undefined
    if (
      o &&
      typeof o.version === 'string' &&
      typeof o.at === 'string' &&
      typeof o.userId === 'string'
    )
      out[doc] = { version: o.version, at: o.at, userId: o.userId }
  }
  return out
}

/** The documents INV-67 asks to open: the rules, and the KID unless the entity is professional. */
export const documentsAsked = (kidRequired: boolean): FundDocument[] =>
  kidRequired ? ['regulation', 'kid'] : ['regulation']

/** Whether the KID is asked: the holder is not (yet) a professional client (MiFID). */
export async function kidRequiredOf(db: Database | Tx, holderId: string | null): Promise<boolean> {
  if (!holderId) return true
  const [h] = await db
    .select({ category: t.holder.mifidCategory })
    .from(t.holder)
    .where(eq(t.holder.id, holderId))
  return h?.category !== 'professional'
}

const acceptedBy = (sub: Pick<Subscription, 'declarationsAccepted'>, group: string) =>
  sub.declarationsAccepted.some(
    (d) => d.key === group && d.version === INSTITUTIONAL_DECLARATIONS_VERSION,
  )

/**
 * What the commitment still lacks, empty once it is complete (investor PRD 10.1, phase 3: «
 * Documents opened and declarations complete »). The fund and class come with the vehicle, the
 * amount from Salesforce or BO-23; each document asked is opened; each group of declarations is
 * accepted at the current version of its text, by whoever prepares the commitment, « au nom de
 * l'entité » (D1 v248): the signatories confirm them by signing and accept nothing themselves
 * (#721 point 22). An amount 1vest entered is confirmed by whoever prepares the commitment
 * (`amountUnconfirmed`, from `amountStateOf`).
 */
export function commitmentMissing(
  sub: Pick<Subscription, 'shareClassId' | 'amount' | 'answers' | 'declarationsAccepted'>,
  kidRequired: boolean,
  amountUnconfirmed: boolean,
): CommitmentItem[] {
  const missing: CommitmentItem[] = []
  if (!sub.shareClassId) missing.push('share_class')
  if (!sub.amount || sub.amount <= 0) missing.push('amount')
  // 1vest's amount, until the team confirms it (D1 (suite) v11, #721 point 26).
  else if (amountUnconfirmed) missing.push('amount_confirmation')
  const opened = openingsOf(sub)
  for (const doc of documentsAsked(kidRequired)) if (!opened[doc]) missing.push(`opened:${doc}`)
  for (const group of INSTITUTIONAL_DECLARATION_GROUPS) {
    if (!acceptedBy(sub, group)) missing.push(`declaration:${group}`)
  }
  return missing
}

/** `commitmentMissing` with what it reads: the KID asked, and whether 1vest's amount waits. */
export async function commitmentMissingOf(
  db: Database | Tx,
  sub: Subscription,
): Promise<CommitmentItem[]> {
  const [kid, amount] = await Promise.all([kidRequiredOf(db, sub.holderId), amountStateOf(db, sub)])
  return commitmentMissing(sub, kid, amount.unconfirmed)
}

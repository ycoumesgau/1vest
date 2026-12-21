import { and, desc, eq, isNull } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { closeRefusalRequests } from '../files/refusal'
import { isUuid } from '../files/screening'
import { atomically, forbidden, invalid, notFound, type Outcome, ok, wrongStatus } from '../outcome'
import { openTask, record, type Writer } from '../write'
import { currentFile, type FileOf, reach } from './entity-file'
import { entityPersons } from './entity-persons'
import { TEAM_OPEN } from './entity-update'

/**
 * INV-64 « Règle de signature », « Modifier » (D1 (suite) v31 `PersonnesEtatsOuverts` point 14):
 * who engages the entity (one signatory alone, two jointly, or a delegation up to a limit per
 * commitment), which of the people with the signatory role, and what proves it (a clause of the
 * articles deposited in « Identité de l'entité », or a delegation of powers deposited in the
 * dialog, a piece of the item « Pouvoirs des signataires »). Written on the entity (`holder`), as
 * the signature gate (`gateOf`, INV-68) and BO-42's block 4 read it; the item takes the proof and
 * waits for 1vest's review. Who may fill the file only, while it is the team's and the item is
 * not under review or decided.
 */

export const RULE_KINDS = ['one_of_n', 'two_of_n', 'delegation'] as const
export type RuleKind = (typeof RULE_KINDS)[number]

/** The timeline line of a rule saved: its kind and its proof's, never a limit nor a name. */
export const SIGNATURE_RULE_SAVED = 'entity_file.signature_rule_saved'

/** « Article »: the clause's number or reference as typed (« 14 », « 14.2 »). */
export const ARTICLE_MAX = 20
/** The highest limit taken, in minor units (one hundred billion euros). */
const LIMIT_MAX = 10_000_000_000_000

/** The items whose piece the proof is: the articles' clause, the delegation itself. */
const PROOF_CATEGORY = { clause: 'articles_of_association', delegation: 'signatory_powers' }
const POWERS_KIND = 'signatory_powers'
/**
 * The powers' states the team may still answer, as a new piece does (`registerUpload`): sent
 * for review or decided they are 1vest's to judge (v32 3 b's rule), and a waiver asked waits for
 * compliance's decision (its task stays open).
 */
export const RULE_OPEN = ['requested', 'received', 'rejected', 'expired'] as const

type Proof =
  | { kind: 'clause'; documentId: string; article: string }
  | { kind: 'delegation'; documentId: string }

export async function saveSignatureRule(
  db: Database,
  w: Writer,
  of: FileOf,
  input: Record<string, unknown>,
): Promise<Outcome<{ kind: RuleKind }>> {
  const reached = await reach(db, w.rights, of)
  if (!reached.ok) return reached
  const { holderId, sub } = reached.value
  const file = await currentFile(db, holderId)
  if (!file) return notFound()
  const fill = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: file.id })
  if (!fill.allowed) return forbidden()
  if (!input || typeof input !== 'object') return invalid({ body: 'required' })

  const fields: Record<string, string> = {}
  const kind = RULE_KINDS.find((k) => k === input.kind)
  if (!kind) fields.kind = 'invalid'
  const list = input.people
  const people =
    Array.isArray(list) && list.every(isUuid)
      ? [...new Set(list.map((p) => p.toLowerCase()))]
      : null
  if (!people) fields.people = 'invalid'
  // The boxes follow the card (14 c): one alone, two or more jointly, one under a delegation.
  else if (kind && (kind === 'two_of_n' ? people.length < 2 : people.length !== 1))
    fields.people = kind === 'two_of_n' ? 'two_or_more' : 'one'
  let limit: number | null = null
  if (kind === 'delegation') {
    const l = input.limit
    if (l === undefined || l === null) fields.limit = 'required'
    else if (typeof l !== 'number' || !Number.isSafeInteger(l) || l <= 0 || l > LIMIT_MAX)
      fields.limit = 'invalid'
    // Under the commitment's amount, the delegation does not sign it (14 b); outside any order
    // (#1176) there is no amount to compare it with.
    else if (sub && sub.amount !== null && l < sub.amount) fields.limit = 'below_commitment'
    else limit = l
  } else if (input.limit !== undefined && input.limit !== null) fields.limit = 'invalid'
  // The adviser may choose the rule before its proof is read (D2 v215 `PAR-22-societe-saisie`
  // 8): « Saisi par vous », the item stays owed (« Preuve de la règle de signature »). The team
  // gives its proof with the rule (D1 (suite) v31 14).
  const unproved =
    w.rights.audience === 'partner' && (input.proof === undefined || input.proof === null)
  const proof = unproved ? null : proofOf(input.proof, fields)
  if (Object.keys(fields).length > 0 || !kind || !people || (!proof && !unproved))
    return invalid(fields)

  return atomically(db, async (tx) => {
    const [locked] = await tx
      .select({ status: t.investorFile.status, isCurrent: t.investorFile.isCurrent })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, file.id))
      .for('update')
    if (!locked || locked.isCurrent !== 'yes') return notFound()
    if (!TEAM_OPEN.includes(locked.status)) return wrongStatus(locked.status)
    const [item] = await tx
      .select({ id: t.requirement.id, status: t.requirement.status })
      .from(t.requirement)
      .where(and(eq(t.requirement.investorFileId, file.id), eq(t.requirement.kind, POWERS_KIND)))
      .orderBy(desc(t.requirement.createdAt))
      .limit(1)
      // Held against compliance's decision on the item meanwhile (`decideRequirement`).
      .for('update')
    // No item to review the proof on: no rule saved that nobody would check.
    if (!item) return notFound()
    if (!(RULE_OPEN as readonly string[]).includes(item.status)) return wrongStatus(item.status)
    // The people with the signatory role as they stand under the lock (« Qui ? »).
    const { persons } = await entityPersons(tx, holderId, w.now)
    const signatories = new Set(persons.filter((p) => p.signatory).map((p) => p.personId))
    if (!people.every((p) => signatories.has(p))) return invalid({ people: 'not_signatory' })
    if (!proof) {
      // Chosen without its proof: the rule alone, its item still owed, nothing for 1vest yet.
      await tx
        .update(t.holder)
        .set({
          signatureRule: kind,
          signatureLimit: limit,
          signatureRulePeople: people,
          signatureRuleDocumentId: null,
          signatureRuleReference: null,
          updatedAt: w.now,
        })
        .where(eq(t.holder.id, holderId))
      // A proof given for the rule before no longer proves this one: its item is owed again, so
      // 1vest never checks a delegation against a rule it does not prove (as `settleForm`).
      if (item.status === 'received')
        await tx
          .update(t.requirement)
          .set({ status: 'requested', documentId: null, updatedAt: w.now })
          .where(eq(t.requirement.id, item.id))
      await record(tx, w, {
        subjectType: 'investor_file',
        subjectId: file.id,
        holderId,
        action: SIGNATURE_RULE_SAVED,
        after: { kind, proof: null, people: people.length },
      })
      return ok({ kind })
    }
    // The proof is one of this entity's pieces on its file, of the item it proves.
    const [doc] = await tx
      .select({ id: t.document.id })
      .from(t.document)
      .where(
        and(
          eq(t.document.id, proof.documentId),
          eq(t.document.holderId, holderId),
          eq(t.document.investorFileId, file.id),
          eq(t.document.category, PROOF_CATEGORY[proof.kind]),
          isNull(t.document.deletedAt),
        ),
      )
    if (!doc) return invalid({ 'proof.documentId': 'unknown_document' })
    await tx
      .update(t.holder)
      .set({
        signatureRule: kind,
        signatureLimit: limit,
        signatureRulePeople: people,
        signatureRuleDocumentId: doc.id,
        signatureRuleReference: proof.kind === 'clause' ? `article ${proof.article}` : null,
        updatedAt: w.now,
      })
      .where(eq(t.holder.id, holderId))
    // The item takes the proof, received, for 1vest to check before the signatures (14 d).
    await tx
      .update(t.requirement)
      .set({ documentId: doc.id, status: 'received', updatedAt: w.now })
      .where(eq(t.requirement.id, item.id))
    // As a new piece does: it answers the request a refusal opened (D3 v123), and compliance has
    // a piece received to check.
    await closeRefusalRequests(
      tx,
      w,
      { id: item.id, investorFileId: file.id, subscriptionId: null },
      { documentId: doc.id },
    )
    if (item.status !== 'received')
      await openTask(tx, w, {
        kind: 'requirement_received',
        role: 'compliance',
        investorFileId: file.id,
        subscriptionId: null,
      })
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId,
      action: SIGNATURE_RULE_SAVED,
      after: { kind, proof: proof.kind, people: people.length },
    })
    return ok({ kind })
  })
}

/** « Ce qui le prouve »: a clause (the articles and the article) or a delegation, by its piece. */
function proofOf(value: unknown, fields: Record<string, string>): Proof | null {
  if (!value || typeof value !== 'object') {
    fields.proof = 'required'
    return null
  }
  const p = value as Record<string, unknown>
  if (!isUuid(p.documentId)) fields['proof.documentId'] = 'required'
  if (p.kind === 'clause') {
    const article = typeof p.article === 'string' ? p.article.trim() : ''
    if (!article) fields['proof.article'] = 'required'
    else if (article.length > ARTICLE_MAX) fields['proof.article'] = 'too_long'
    return isUuid(p.documentId) && article && article.length <= ARTICLE_MAX
      ? { kind: 'clause', documentId: p.documentId.toLowerCase(), article }
      : null
  }
  if (p.kind === 'delegation')
    return isUuid(p.documentId)
      ? { kind: 'delegation', documentId: p.documentId.toLowerCase() }
      : null
  fields['proof.kind'] = 'invalid'
  return null
}

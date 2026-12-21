import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import {
  accountsOf,
  answersOf,
  type Band,
  proposalOf,
  SIZE_KEYS,
  type SizeKey,
  sizesOf,
  type YesNo,
} from '../institutional/entity-identity-rules'
import { TEAM_OPEN } from '../institutional/entity-update'
import { identityPending, SECTION_SENT } from '../institutional/identity-pending'
import type { Tx } from '../write'
import { ENTITY_KINDS, type EntityKind } from './requirements'

/**
 * BO-42 « 5. Catégorie d'investisseur », the answers the team sent on INV-62 (D3 v219
 * `BO-42-categorie-etats`, #1078 part 2): the three size thresholds as the team ticked them and
 * the proposal « par nature » they make (MiFID II annex II, I.2); a « Oui » to « Entité régulée »
 * that no status of the organisation backs, read as the team's answer and « À vérifier », never
 * replaced by « Non »; the request to be treated as professional, its reason and its pieces. Read
 * once the answers no longer change: the identity section sent, or the file out of the team's
 * hands (a file submitted whole, as the demo's checkpoints give it).
 */
export type TeamProposal = {
  /** « À vérifier »: the team says regulated, and no status of the organisation backs it. */
  category: 'per_se_professional' | 'retail' | 'to_check'
  basis: 'regulated' | 'size' | 'none'
}

export type CategoryTeam = {
  sentBy: string | null
  sentAt: string
  regulated: YesNo | null
  regulator: string | null
  authorisation: string | null
  listed: YesNo | null
  market: string | null
  ticker: string | null
  sizes: Record<SizeKey, Band | null>
  /** The thresholds the team ticked (« 2 sur 3 cochés »). */
  reached: number
  /** The entity's kind as INV-60 confirmed it, for « Société holding, non régulée » (state 2). */
  kind: EntityKind | null
  /** Null while a threshold is unanswered and nothing else decides. */
  proposal: TeamProposal | null
  request: { text: string; documents: { id: string; title: string }[] } | null
}

/**
 * `regulated`: a status the rules read (confirmed, held, or declared and still to confirm), as
 * `categoryOf` computes it; `declared`: whether the organisation declares or holds any status at
 * all. A team's « Oui » with neither is « À vérifier »; with a status set aside, compliance has
 * decided, and the size alone proposes.
 */
export async function categoryTeamOf(
  db: Database | Tx,
  file: { id: string; holderId: string; status: string },
  basis: {
    regulated: boolean
    declared: boolean
    /** The organisation's kind, where INV-60's confirmation is absent. */
    company: (typeof t.companyKind.enumValues)[number] | null
  },
): Promise<CategoryTeam | null> {
  const [sent] = await db
    .select({
      at: t.timelineEvent.occurredAt,
      by: t.appUser.displayName,
    })
    .from(t.timelineEvent)
    .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
    .where(
      and(
        eq(t.timelineEvent.holderId, file.holderId),
        eq(t.timelineEvent.action, SECTION_SENT),
        sql`${t.timelineEvent.after}->>'section' = 'identity'`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  // Open to the team, the answers count once sent, and only while none was saved since.
  if (TEAM_OPEN.includes(file.status)) {
    if (!sent || (await identityPending(db, file)).unsent) return null
  }
  const [block] = await db
    .select({
      data: t.fileBlock.data,
      source: t.fileBlock.source,
      at: t.fileBlock.createdAt,
      by: t.appUser.displayName,
    })
    .from(t.fileBlock)
    .leftJoin(t.appUser, eq(t.appUser.id, t.fileBlock.enteredBy))
    .where(
      and(
        eq(t.fileBlock.investorFileId, file.id),
        eq(t.fileBlock.kind, 'identity'),
        isNull(t.fileBlock.supersededAt),
      ),
    )
  // Without a sending, the answers as the team last saved them, the file out of its hands.
  const from = sent ?? (block && block.source !== 'registry' ? block : null)
  if (!from) return null
  const data = (block?.data as Record<string, unknown> | undefined) ?? {}
  const answers = answersOf(data)
  // A file of an older journey holds no answer: block 5 reads as before (v186).
  if (answers.regulated === undefined) return null
  const confirmed = ENTITY_KINDS.find((k) => k === data.entityKind)
  const company =
    basis.company === 'operating_company'
      ? 'operating'
      : basis.company === 'family_holding'
        ? 'holding'
        : basis.company
  const accounts = accountsOf(data)
  const sizes = sizesOf(answers, accounts)
  const reached = SIZE_KEYS.filter((k) => sizes[k] === 'above').length
  // INV-62's own rule for the size (annex II, I.2), the regulated answer left to `basis`.
  const bySize = proposalOf({ ...answers, regulated: 'no' }, accounts)
  const proposal: TeamProposal | null = basis.regulated
    ? { category: 'per_se_professional', basis: 'regulated' }
    : answers.regulated === 'yes' && !basis.declared
      ? { category: 'to_check', basis: 'regulated' }
      : bySize && { category: bySize.category, basis: bySize.basis }
  const ids = answers.categoryRequest?.documentIds ?? []
  const docs = ids.length
    ? await db
        .select({ id: t.document.id, title: t.document.title })
        .from(t.document)
        .where(
          and(
            inArray(t.document.id, ids),
            eq(t.document.holderId, file.holderId),
            isNull(t.document.deletedAt),
          ),
        )
    : []
  return {
    sentBy: from.by ?? null,
    sentAt: from.at.toISOString(),
    regulated: answers.regulated ?? null,
    regulator: answers.regulator ?? null,
    authorisation: answers.authorisation ?? null,
    listed: answers.listed ?? null,
    market: answers.market ?? null,
    ticker: answers.ticker ?? null,
    sizes,
    reached,
    kind: confirmed ?? company,
    proposal,
    request: answers.categoryRequest
      ? {
          text: answers.categoryRequest.text,
          // In the team's order; a piece deleted since is left out.
          documents: ids.flatMap((id) => {
            const d = docs.find((x) => x.id === id)
            return d ? [{ id: d.id, title: d.title }] : []
          }),
        }
      : null,
  }
}

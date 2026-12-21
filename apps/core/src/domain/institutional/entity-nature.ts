import { and, asc, eq, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { ENTITY_KINDS, type EntityKind } from '../files/requirements'
import type { Tx } from '../write'
import { type FundDecision, fundDecided, fundRequest } from './fund-decision'
import { FUND_TYPES, type FundType } from './vehicle'

/**
 * INV-62's block « Nature de l'entité » (#1298, D1 (suite) v68 `IdentiteTypeFonds`): the nature
 * chosen at INV-60, read only (« La nature décide des sections du dossier »), and for an
 * investment fund its type (#790 point 5), which the team changes here while the file is open to
 * it and compliance has not decided on it (BO-42's block 5). Once decided, it reads as decided:
 * « Vérifié par 1vest le … », or the declaration « Non retenu par 1vest le … ».
 */
export type EntityNature = {
  kind: EntityKind | null
  /** When the nature was first chosen in this file, and by whom (« Choisie par vous … »). */
  chosen: { at: Date; by: { name: string; you: boolean } | null } | null
  /** For an investment fund only. */
  fund: {
    /** The type the team declared; null when none was (a file from before #790). */
    type: FundType | null
    /** Compliance's decision on the AIF status: the day, and the reason 1vest gave (3 b). */
    decision: FundDecision | null
    /** 1vest's request on the fund's pieces while the type is open (1 c): its message. */
    request: string | null
    /** The team may change it here: it fills the open file, and nothing was decided. */
    open: boolean
  } | null
}

export async function natureOf(
  db: Database | Tx,
  input: {
    fileId: string
    holderId: string
    data: Record<string, unknown>
    userId: string
    fills: boolean
  },
): Promise<EntityNature> {
  const kind = (ENTITY_KINDS as readonly unknown[]).includes(input.data.entityKind)
    ? (input.data.entityKind as EntityKind)
    : null
  const [first] = kind
    ? await db
        .select({
          at: t.timelineEvent.occurredAt,
          by: t.timelineEvent.actorUserId,
          name: t.appUser.displayName,
          audience: t.appUser.audience,
        })
        .from(t.timelineEvent)
        .leftJoin(t.appUser, eq(t.appUser.id, t.timelineEvent.actorUserId))
        .where(
          and(
            eq(t.timelineEvent.subjectId, input.fileId),
            eq(t.timelineEvent.action, 'file.block_saved'),
            sql`${t.timelineEvent.after}->>'entityKind' is not null`,
          ),
        )
        .orderBy(asc(t.timelineEvent.seq))
        .limit(1)
    : []
  const chosen = first
    ? {
        at: first.at,
        // The team's own member only: a staff member's name never reaches the team.
        by:
          first.by && first.name && first.audience !== 'backoffice'
            ? { name: first.name, you: first.by === input.userId }
            : null,
      }
    : null
  if (kind !== 'investment_fund') return { kind, chosen, fund: null }
  const type = (FUND_TYPES as readonly unknown[]).includes(input.data.fundType)
    ? (input.data.fundType as FundType)
    : null
  const decision = await fundDecided(db, input.holderId)
  const asked = decision ? null : await fundRequest(db, input.holderId)
  return {
    kind,
    chosen,
    fund: {
      type,
      decision,
      request: asked?.message ?? null,
      open: input.fills && decision === null,
    },
  }
}

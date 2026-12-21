import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notFound, type Outcome, ok } from '../outcome'
import { SECTIONS } from './entity-file'
import { UPDATE_SENT, updateOpen } from './entity-update'
import { SECTION_SENT } from './identity-pending'

/**
 * INV-71 « Entités » (D1 v249 `Entites`, D1 suite v52 `EntitesEtats` 11 a-e, 12 e): what each
 * entity's card says of its file beside the group's read (`group.ts`, which gives its status,
 * approval and next review): when it was sent and whether as an update, 1vest's request when it
 * came back (« 1vest demande une correction »), the day it was not approved, the sections a
 * draft still owes, and whether the reader may « Mettre à jour » or fill it. For the entities the
 * reader reads (`holder.read`) whose file status the policy shows (`file.status`, #643), as the
 * group's read; the others are left out.
 */
export type EntityFileState = {
  holderId: string
  status: (typeof t.investorFileStatus.enumValues)[number]
  /** The last time the file went to 1vest, and whether by the team's update (12 e). */
  sentAt: Date | null
  sentAsUpdate: boolean
  /** 1vest's open request on the file (`info_requested`): its day and its words. */
  returned: { at: Date; subject: string; message: string | null } | null
  /** The day 1vest did not approve it (`rejected`, #1009). */
  rejectedAt: Date | null
  /** The sections of a draft not yet sent (« Encore 2 sections à remplir »). */
  sectionsLeft: number | null
  /** The reader may fill the file: « Mettre à jour », « Reprendre », « Corriger ». */
  mayAct: boolean
  updateOpen: boolean
}

export async function getEntityFiles(
  db: Database,
  rights: Rights,
  groupId: string,
): Promise<Outcome<EntityFileState[]>> {
  if (rights.audience !== 'investor' || !/^[0-9a-f-]{36}$/i.test(groupId)) return notFound()
  const holders = await db
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(and(eq(t.holder.clientGroupId, groupId), eq(t.holder.type, 'legal_entity')))
  const readable: string[] = []
  for (const h of holders)
    if ((await authorize(db, rights, 'holder.read', { kind: 'holder', id: h.id })).allowed)
      readable.push(h.id)
  // A group the session reads nothing of is a missing one.
  if (readable.length === 0) return notFound()
  const files = await db
    .select()
    .from(t.investorFile)
    .where(and(inArray(t.investorFile.holderId, readable), eq(t.investorFile.isCurrent, 'yes')))
  const out: EntityFileState[] = []
  for (const f of files) {
    const shown = await authorize(db, rights, 'file.status', { kind: 'investor_file', id: f.id })
    if (!shown.allowed) continue
    const [sent] = await db
      .select({ at: t.timelineEvent.occurredAt })
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectType, 'investor_file'),
          eq(t.timelineEvent.subjectId, f.id),
          inArray(t.timelineEvent.action, ['file.submitted', 'file.update_submitted']),
        ),
      )
      .orderBy(desc(t.timelineEvent.seq))
      .limit(1)
    const [byTeam] = sent
      ? await db
          .select({ at: t.timelineEvent.occurredAt })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.subjectType, 'investor_file'),
              eq(t.timelineEvent.subjectId, f.id),
              eq(t.timelineEvent.action, UPDATE_SENT),
            ),
          )
          .orderBy(desc(t.timelineEvent.seq))
          .limit(1)
      : []
    let returned: EntityFileState['returned'] = null
    if (f.status === 'info_requested') {
      const [request] = await db
        .select({ id: t.request.id, at: t.request.createdAt, subject: t.request.subject })
        .from(t.request)
        .where(and(eq(t.request.investorFileId, f.id), eq(t.request.status, 'open')))
        .orderBy(desc(t.request.createdAt))
        .limit(1)
      if (request) {
        const [first] = await db
          .select({ body: t.requestMessage.body })
          .from(t.requestMessage)
          .where(eq(t.requestMessage.requestId, request.id))
          .orderBy(asc(t.requestMessage.createdAt))
          .limit(1)
        returned = { at: request.at, subject: request.subject, message: first?.body ?? null }
      }
    }
    let rejectedAt: Date | null = null
    if (f.status === 'rejected') {
      const [line] = await db
        .select({ at: t.timelineEvent.occurredAt })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.subjectType, 'investor_file'),
            eq(t.timelineEvent.subjectId, f.id),
            eq(t.timelineEvent.action, 'file.rejected'),
          ),
        )
        .orderBy(desc(t.timelineEvent.seq))
        .limit(1)
      rejectedAt = line?.at ?? f.updatedAt
    }
    let sectionsLeft: number | null = null
    if (f.status === 'draft') {
      const lines = await db
        .select({ after: t.timelineEvent.after })
        .from(t.timelineEvent)
        .where(
          and(
            eq(t.timelineEvent.holderId, f.holderId),
            eq(t.timelineEvent.action, SECTION_SENT),
            // The sections sent for this file: an earlier file's do not count.
            gte(t.timelineEvent.occurredAt, f.createdAt),
          ),
        )
      const done = new Set(lines.map((l) => (l.after as { section?: string } | null)?.section))
      sectionsLeft = SECTIONS.filter((s) => !done.has(s)).length
    }
    const fill = await authorize(db, rights, 'file.fill', { kind: 'investor_file', id: f.id })
    out.push({
      holderId: f.holderId,
      status: f.status,
      sentAt: sent?.at ?? null,
      sentAsUpdate: !!byTeam && !!sent && byTeam.at.getTime() >= sent.at.getTime(),
      returned,
      rejectedAt,
      sectionsLeft,
      mayAct: fill.allowed,
      updateOpen: updateOpen(f),
    })
  }
  return ok(out)
}

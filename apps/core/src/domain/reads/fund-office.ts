import { and, asc, desc, eq, sql } from 'drizzle-orm'
import { authorize, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { notFound, ok } from '../outcome'
import { eligibleFor } from './funds'

/**
 * What BO-61 « Fiche fonds » reads beside `GET funds/{id}` (#572, D3 v152 `BO-61-fonds`, v145
 * `BO-61-rachats-video`): the fund's tax option, the count of its declaration texts, each class's
 * retrocession rule as the fund rules publish it (« Rémunération des distributeurs », read only),
 * the video's poster as « Image d'affiche » names it (#585: its file, its size in pixels from its
 * filing's line, who filed it and when), and what the session may change on the page
 * (`fund.manage`, `nav.manage`). Staff with a role in force only; anyone else is told nothing
 * exists.
 */
export async function fundOffice(db: Database, rights: Rights, fundId: string) {
  if (rights.audience !== 'backoffice' || !(await eligibleFor(db, rights))) return notFound()
  const [fund] = await db
    .select({
      id: t.fund.id,
      taxOption: t.fund.taxOption,
      declarations: t.fund.declarations,
      posterId: t.fund.videoPosterDocumentId,
    })
    .from(t.fund)
    .where(eq(t.fund.id, fundId))
  if (!fund) return notFound()
  const rules = await db
    .select({
      shareClassId: t.shareClassRetroRule.shareClassId,
      code: t.shareClass.code,
      base: t.shareClassRetroRule.base,
      feeBp: t.shareClassRetroRule.feeBp,
      unit: t.shareClassRetroRule.unit,
      maxBp: t.shareClassRetroRule.maxBp,
      isMaximum: t.shareClassRetroRule.isMaximum,
      pureRegisteredBp: t.shareClassRetroRule.pureRegisteredBp,
      validUntil: t.shareClassRetroRule.validUntil,
      source: t.shareClassRetroRule.source,
    })
    .from(t.shareClassRetroRule)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.shareClassRetroRule.shareClassId))
    .where(eq(t.shareClass.fundId, fundId))
    .orderBy(asc(t.shareClass.code))
  const house = { kind: 'house' } as const
  return ok({
    poster: fund.posterId ? await posterOf(db, fund.id, fund.posterId) : null,
    fundId: fund.id,
    taxOption: fund.taxOption,
    declarationCount: fund.declarations?.length ?? 0,
    retroRules: rules,
    may: {
      fund: (await authorize(db, rights, 'fund.manage', house)).allowed,
      nav: (await authorize(db, rights, 'nav.manage', house)).allowed,
    },
  })
}

/** « vce-3-affiche.jpg, 1 920 × 1 080 px, déposée le 03/11/2026 par Sarah B. » (D3 v145). */
async function posterOf(db: Database, fundId: string, documentId: string) {
  const [doc] = await db
    .select({
      title: t.document.title,
      filedAt: t.document.createdAt,
      filedBy: t.appUser.displayName,
    })
    .from(t.document)
    .leftJoin(t.appUser, eq(t.appUser.id, t.document.uploadedBy))
    .where(eq(t.document.id, documentId))
  if (!doc) return null
  // Its size was read from its header when filed, and kept on that line (`fund.document_filed`).
  const [line] = await db
    .select({ after: t.timelineEvent.after })
    .from(t.timelineEvent)
    .where(
      and(
        eq(t.timelineEvent.subjectType, 'fund'),
        eq(t.timelineEvent.subjectId, fundId),
        eq(t.timelineEvent.action, 'fund.document_filed'),
        sql`${t.timelineEvent.after}->>'documentId' = ${documentId}`,
      ),
    )
    .orderBy(desc(t.timelineEvent.seq))
    .limit(1)
  const size = (k: string) => {
    const v = line?.after?.[k]
    return typeof v === 'number' ? v : null
  }
  return {
    documentId,
    title: doc.title,
    width: size('width'),
    height: size('height'),
    filedAt: doc.filedAt,
    filedBy: doc.filedBy,
  }
}

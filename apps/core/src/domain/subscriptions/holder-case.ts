import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { checkBlock, parisDay } from '../files/fields'
import { americanPeople } from '../institutional/entity-persons'
import type { Refusal } from '../outcome'
import type { Tx } from '../write'

/**
 * A holder the platform takes no order from online (investor PRD 10, section 5; foundations,
 * section 15): a United States person (`us_person`, « the status is stored, the order is not
 * offered »), or an account outside the EU and the EEA (`outside_eea`, INV-45, D1 v214). The
 * file keeps them as warnings (`checkBlock`); a direct order reads them here. An entity is a
 * United States person when its tax answers say it is American (INV-65, « Entité américaine ?
 * Oui »), or when one of its signatories or beneficial owners is (D2 v215 `PAR-22-societe-cas` 13:
 * « la souscription de la société ne peut pas se poursuivre en ligne »).
 */
export const HOLDER_CASES = ['us_person', 'outside_eea'] as const
export type HolderCase = (typeof HOLDER_CASES)[number]

/** The cases of the holder's current file, in `HOLDER_CASES`' order; none without a file. */
export async function holderCases(
  db: Database | Tx,
  holderId: string | null,
  now: Date,
): Promise<HolderCase[]> {
  if (!holderId) return []
  const blocks = await db
    .select({ kind: t.fileBlock.kind, data: t.fileBlock.data })
    .from(t.fileBlock)
    .innerJoin(t.investorFile, eq(t.investorFile.id, t.fileBlock.investorFileId))
    .where(
      and(
        eq(t.investorFile.holderId, holderId),
        eq(t.investorFile.isCurrent, 'yes'),
        isNull(t.fileBlock.supersededAt),
        inArray(t.fileBlock.kind, ['identity', 'tax_residence', 'bank_details']),
      ),
    )
  const ctx = { today: parisDay(now), newFile: false }
  const codes = new Set(
    blocks.flatMap((b) =>
      checkBlock(
        b.kind as 'identity' | 'tax_residence' | 'bank_details',
        (b.data ?? {}) as Record<string, unknown>,
        ctx,
      ).points.map((p) => p.code),
    ),
  )
  if (!codes.has('us_person')) {
    const [h] = await db
      .select({ organisationId: t.holder.organisationId })
      .from(t.holder)
      .where(eq(t.holder.id, holderId))
    if (h?.organisationId) {
      const tax = blocks.find((b) => b.kind === 'tax_residence')?.data as
        | { answers?: { us?: unknown } }
        | null
        | undefined
      if (tax?.answers?.us === 'yes' || (await americanPeople(db, holderId, now)))
        codes.add('us_person')
    }
  }
  return HOLDER_CASES.filter((c) => codes.has(c))
}

/**
 * Whether the investor's own online writes on this order are held: a retail order, direct or
 * advised (D1 6.107 and 6.108: « avec votre conseiller ou avec notre équipe »). The adviser and
 * the middle office still write it: the order « est traitée avec notre équipe ».
 */
export const heldOnline = (audience: string, sub: { channel: string }) =>
  audience === 'investor' && sub.channel !== 'institutional'

/** The actions D1 6.108 no longer offers online once held: the order's last steps. */
export const HELD_BY_CASE = ['complete', 'sign'] as const

/** The refusal of the investor's write on an order whose holder is one of the cases, or null. */
export async function holderCaseRefusal(
  db: Database | Tx,
  audience: string,
  sub: { channel: string; holderId: string | null },
  now: Date,
): Promise<Refusal | null> {
  if (!heldOnline(audience, sub)) return null
  const [first] = await holderCases(db, sub.holderId, now)
  return first ? { ok: false, status: 409, error: 'holder_case', case: first } : null
}

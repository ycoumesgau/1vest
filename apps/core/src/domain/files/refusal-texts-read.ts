import { and, eq } from 'drizzle-orm'
import { holderScope, type Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { invalid, notFound, type Outcome, ok } from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import type { Tx } from '../write'
import { holderOfItem } from './piece-reading'
import { providerOf } from './refusal'
import { refusalSettings, TEXTED_REASONS, type TextedReason } from './refusal-texts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export type RefusalTexts = {
  /** The language of whoever reads the refusal: its account's. */
  locale: 'fr' | 'en'
  /** The message each reason fills in « Refuser la pièce » (« Autre » has none). */
  pieces: Record<TextedReason, string>
  /** « Motif partageable » of a refused file (BO-41, BO-42): its label, then its text. */
  shareable: { label: string; text: string }[]
}

async function localeOf(tx: Tx, userId: string | null | undefined): Promise<'fr' | 'en'> {
  if (!userId) return 'fr'
  const [user] = await tx
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, userId))
  return user?.locale === 'en' ? 'en' : 'fr'
}

/** Whether the session reads this holder's file: as `authorize` would, without its trace. */
async function readsFile(tx: Tx, rights: Rights, holderId: string) {
  const [held] = await tx
    .select({ id: t.holder.id })
    .from(t.holder)
    .where(and(eq(t.holder.id, holderId), holderScope(rights, 'file.read')))
  return Boolean(held)
}

/**
 * GET …/refusal-texts?requirement={id} | ?file={id} (BO-94 « Conformité », #574): the texts
 * compliance set, in the language of whoever reads them. A piece's refusal goes to who provided
 * it (`providerOf`); a file's shared reason to the holder's team, its first preparer or signatory.
 * The back office's only, and only a role that reads the holder's file (`file.read`: the middle
 * office, compliance): another is answered as if the route or the item did not exist.
 */
export async function refusalTextsFor(
  db: Database,
  rights: Rights,
  query: { requirement?: string | null; file?: string | null },
): Promise<Outcome<RefusalTexts>> {
  if (rights.audience !== 'backoffice') return notFound()
  const { requirement, file } = query
  if (!requirement === !file) return invalid({ requirement: 'requirement_or_file' })
  const id = (requirement ?? file) as string
  if (!UUID.test(id)) return invalid({ [requirement ? 'requirement' : 'file']: 'uuid' })
  // Reads only: no transaction, so none takes the register's lock (`register/lock.test.ts`).
  const tx = db as unknown as Tx
  let reader: string | null = null
  if (requirement) {
    const [item] = await tx.select().from(t.requirement).where(eq(t.requirement.id, id))
    if (!item) return notFound()
    const holderId = await holderOfItem(db, item)
    if (!holderId || !(await readsFile(tx, rights, holderId))) return notFound()
    reader = (await providerOf(tx, item, holderId))?.userId ?? null
  } else {
    const [row] = await tx
      .select({ holderId: t.investorFile.holderId })
      .from(t.investorFile)
      .where(eq(t.investorFile.id, id))
    if (!row || !(await readsFile(tx, rights, row.holderId))) return notFound()
    const team = await clientUsers(tx, await holderPlace(tx, row.holderId), [
      'preparer',
      'signatory',
    ])
    reader = team.sort()[0] ?? null
  }
  const locale = await localeOf(tx, reader)
  const settings = await refusalSettings(tx)
  return ok({
    locale,
    pieces: Object.fromEntries(TEXTED_REASONS.map((r) => [r, settings.texts[r][locale]])) as Record<
      TextedReason,
      string
    >,
    shareable: settings.shareable.map((s) => ({ label: s.label, text: s[locale] })),
  })
}

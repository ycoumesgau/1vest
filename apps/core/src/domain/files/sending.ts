import { eq } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type InvitationConfig, inviteHolderIfNone } from '../invitations/service'
import {
  atomically,
  forbidden,
  gateClosed,
  invalid,
  notFound,
  type Outcome,
  ok,
  wrongStatus,
} from '../outcome'
import { clientUsers, holderPlace } from '../subscriptions/people'
import { notify, record, type Writer } from '../write'
import { AID_BLOCK_KINDS, spendAidDrafts } from './aid-draft'
import { type BlockKind, saveBlock } from './blocks'
import { presidencyPending } from './registry-check'
import { type InvestorFile, lock, SUBMITTABLE } from './service'

/** The longest « Note pour 1vest » (PAR-24), as the other free texts of the file. */
export const NOTE_MAX = 2000
const DAY = /^\d{4}-\d{2}-\d{2}$/

export type Sending = {
  /** « J'ai rencontré le client et vu l'original de sa pièce d'identité », with its date. */
  metInPersonOn?: unknown
  /** « Note pour 1vest »: read by compliance only. */
  note?: unknown
  /** The invitation's message and language, for a client with no account yet (PAR-22). */
  message?: unknown
  locale?: unknown
  /**
   * « Aider le client » (D2 v184 `PAR-26-aide` 18 e): the block the drawer wrote, saved in the
   * sending's own transaction, so that nothing of it reaches the client unless the file is sent.
   */
  block?: unknown
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** Today in Paris, where the project counts its days (guards ADR). */
const today = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)

/** A calendar day that exists: « 2026-02-30 » is not one, though a date parser rolls it over. */
const isDay = (s: string) => {
  const at = new Date(`${s}T00:00:00Z`)
  return DAY.test(s) && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === s
}

/**
 * « Envoyer au client » (PAR-24, rule 4): the adviser hands the file to the client, who reviews
 * and confirms it (INV-48); the file stays a draft until then. The middle office hands a file it
 * filled the same way when the holder has not signed it (a signed paper or e-mail is submitted
 * with its `source`, foundations 7.4, rule 1). A client with no
 * account yet gets the invitation of E2 with it (`inviteHolderIfNone`). With it, the two things
 * only the adviser knows: the statement of the meeting, made by the adviser personally, `core`
 * adding who made it and when (rule 1: optional, since without it the direct channel's
 * identification applies), and the note for 1vest. A later sending keeps a statement or a
 * note it does not give. The points of the file do not hold the sending (rule 3: they are shown
 * to the adviser before it), since some are the client's alone to answer (rule 2).
 */
export async function sendToHolder(
  db: Database,
  w: Writer,
  fileId: string,
  input: Sending,
  config: InvitationConfig,
): Promise<Outcome<InvestorFile>> {
  const decision = await authorize(db, w.rights, 'file.fill', { kind: 'investor_file', id: fileId })
  if (!decision.allowed) return decision.status === 404 ? notFound() : forbidden()
  if (w.rights.audience === 'investor') return forbidden()
  const adviser = w.rights.audience === 'partner'
  // The statement and the note are the adviser's own (PAR-24): never the middle office's.
  if (!adviser && (input.metInPersonOn != null || input.note != null)) {
    return invalid({ [input.metInPersonOn != null ? 'metInPersonOn' : 'note']: 'adviser_only' })
  }
  if (
    input.message != null &&
    (typeof input.message !== 'string' || input.message.length > NOTE_MAX)
  ) {
    return invalid({ message: 'invalid' })
  }
  const locale = input.locale == null ? 'fr' : input.locale
  if (locale !== 'fr' && locale !== 'en') return invalid({ locale: 'fr|en' })
  const met = input.metInPersonOn ?? null
  if (met !== null && (typeof met !== 'string' || !isDay(met) || met > today(w.now))) {
    return invalid({ metInPersonOn: 'invalid' })
  }
  if (input.note != null && typeof input.note !== 'string') return invalid({ note: 'invalid' })
  const note = typeof input.note === 'string' ? input.note.trim() : null
  if (note && note.length > NOTE_MAX) return invalid({ note: 'too_long' })
  const block = input.block ?? null
  if (block !== null) {
    // A drawer's block: a kind « Aider le client » writes (`AID_BLOCK_KINDS`), the adviser's only.
    if (
      !adviser ||
      !isObject(block) ||
      !(AID_BLOCK_KINDS as readonly unknown[]).includes(block.kind) ||
      !isObject(block.data)
    ) {
      return invalid({ block: 'invalid' })
    }
    if (block.readingOf != null && typeof block.readingOf !== 'string') {
      return invalid({ block: 'invalid' })
    }
  }
  return atomically(db, async (tx) => {
    // The drawer's block first, in this transaction: refused, or the sending refused after it,
    // nothing of it stays (a savepoint of this transaction).
    if (isObject(block)) {
      const saved = await saveBlock(tx as unknown as Database, w, fileId, {
        kind: block.kind as BlockKind,
        data: block.data as Record<string, unknown>,
        readingOf: (block.readingOf as string | undefined) ?? null,
      })
      if (!saved.ok) return saved
    }
    const file = await lock(tx, fileId)
    if (!SUBMITTABLE.includes(file.status)) return wrongStatus(file.status)
    // A new president on the company's extract the drawer sends is named in « Personnes » first
    // (D2 v216 `PAR-26-kbis` 2 b): « Renseignez la nouvelle présidence à l'étape Personnes ». The
    // drawer holds its « Envoyer » on the same draft; a sending without an extract is not held.
    if (
      isObject(block) &&
      block.kind === 'identity' &&
      (await presidencyPending(tx, fileId, w.now))
    ) {
      return gateClosed('presidency')
    }
    const [after] = await tx
      .update(t.investorFile)
      .set({
        sentToHolderAt: w.now,
        sentBy: w.rights.userId,
        ...(note ? { noteToCompliance: note } : {}),
        ...(met ? { metInPersonOn: met, metStatedBy: w.rights.userId, metStatedAt: w.now } : {}),
      })
      .where(eq(t.investorFile.id, file.id))
      .returning()
    await record(tx, w, {
      subjectType: 'investor_file',
      subjectId: file.id,
      holderId: file.holderId,
      action: 'file.sent_to_holder',
      // The note stays on the file, read by compliance only: neither its words nor its being
      // there reach the timeline, which the client and the adviser read.
      after: { metInPersonOn: met },
    })
    await spendAidDrafts(tx, w, file.id)
    await inviteHolderIfNone(tx, w, config, file.holderId, {
      message:
        typeof input.message === 'string' && input.message.trim() ? input.message.trim() : null,
      locale,
    })
    const place = await holderPlace(tx, file.holderId)
    await notify(tx, w, await clientUsers(tx, place, ['signatory']), {
      code: 'N1',
      subjectType: 'investor_file',
      subjectId: file.id,
      target: '/file',
    })
    return ok(after as InvestorFile)
  })
}

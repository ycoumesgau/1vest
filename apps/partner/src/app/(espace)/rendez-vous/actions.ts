'use server'

import { revalidatePath } from 'next/cache'
import {
  type Answer,
  FUNDS_MAX,
  meetingPacks,
  PURPOSE_TEXT_MAX,
  PURPOSES,
  type Purpose,
  TEXT_MAX,
} from '../../../lib/meeting-pack'

/**
 * PAR-71 « Dossier de rendez-vous »: the page's writes, each one call of `core` with the
 * session, which checks that the pack, the client or the household is of the adviser's firm.
 * What the browser sends is checked for its shape only; `core` decides the rest.
 */

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v)
const refused = { ok: false as const, refusal: { status: 400 } }

const pathOf = (id: string) => `/rendez-vous/${id}`

/** More members than a household has: refused before `core`. */
const MEMBERS_MAX = 20

/** The meeting's fields, as « Le rendez-vous » sends them; null when they cannot be. */
function meetingOf(input: { purpose?: unknown; purposeText?: unknown; fundIds?: unknown }) {
  if (!(PURPOSES as readonly unknown[]).includes(input.purpose)) return null
  const purpose = input.purpose as Purpose
  let purposeText: string | null = null
  if (purpose === 'other') {
    if (typeof input.purposeText !== 'string') return null
    purposeText = input.purposeText.trim()
    if (!purposeText || purposeText.length > PURPOSE_TEXT_MAX) return null
  }
  const fundIds = input.fundIds ?? []
  if (!Array.isArray(fundIds) || fundIds.length > FUNDS_MAX || !fundIds.every(isId)) return null
  return { purpose, purposeText, fundIds: fundIds as string[] }
}

/** « Préparer le dossier »: the pack, for a client or a household, and its first assembly. */
export async function preparePack(input: {
  holderId?: string
  householdId?: string
  purpose: Purpose
  purposeText?: string | null
  fundIds: string[]
}): Promise<Answer<{ id: string }>> {
  if (!input || typeof input !== 'object') return refused
  const meeting = meetingOf(input)
  const holderId = isId(input.holderId) ? input.holderId : undefined
  const householdId = isId(input.householdId) ? input.householdId : undefined
  if (!meeting || (holderId === undefined) === (householdId === undefined)) return refused
  return meetingPacks.create({
    ...(holderId ? { holderId } : { householdId }),
    purpose: meeting.purpose,
    ...(meeting.purpose === 'other' ? { purposeText: meeting.purposeText } : {}),
    fundIds: meeting.fundIds,
  })
}

/** « Le rendez-vous » changed after the assembly: its purpose and funds (D2 v164, state 3). */
export async function changeMeeting(
  id: string,
  input: { purpose: Purpose; purposeText?: string | null; fundIds: string[] },
): Promise<Answer<{ id: string }>> {
  const meeting = input && typeof input === 'object' ? meetingOf(input) : null
  if (!isId(id) || !meeting) return refused
  const answer = await meetingPacks.edit(id, {
    purpose: meeting.purpose,
    purposeText: meeting.purpose === 'other' ? meeting.purposeText : null,
    fundIds: meeting.fundIds,
  })
  revalidatePath(pathOf(id))
  return answer
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * « Date du rendez-vous » (D2 v182 14 b, 14 e): a day, or null for the day of the review. Changed
 * alone, it asks no new reading; `reviewOn` is the date the annual review recorded from the pack
 * moved to, for the toast.
 */
export async function changeMeetingDate(
  id: string,
  meetingOn: string | null,
): Promise<Answer<{ id: string; reviewOn?: string | null }>> {
  if (
    !isId(id) ||
    (meetingOn !== null && (typeof meetingOn !== 'string' || !DAY.test(meetingOn)))
  ) {
    return refused
  }
  const answer = await meetingPacks.edit(id, { meetingOn })
  revalidatePath(pathOf(id))
  return answer
}

/**
 * The sections in the adviser's order, their ticks, and the one text written (`text`, empty to
 * clear it), or « Mot du conseiller » (`note`).
 */
export async function editPack(
  id: string,
  input: { sections?: { key: string; kept: boolean; text?: string }[]; note?: string },
): Promise<Answer<{ id: string }>> {
  if (!isId(id) || !input || typeof input !== 'object') return refused
  const { sections, note } = input
  if (sections !== undefined) {
    if (
      !Array.isArray(sections) ||
      !sections.every(
        (s) =>
          s &&
          typeof s.key === 'string' &&
          s.key.length <= 80 &&
          typeof s.kept === 'boolean' &&
          (s.text === undefined || (typeof s.text === 'string' && s.text.length <= TEXT_MAX)),
      )
    ) {
      return refused
    }
  }
  if (note !== undefined && (typeof note !== 'string' || note.length > TEXT_MAX)) return refused
  const answer = await meetingPacks.edit(id, {
    ...(sections
      ? {
          sections: sections.map((s) => ({
            key: s.key,
            kept: s.kept,
            ...(s.text !== undefined ? { text: s.text } : {}),
          })),
        }
      : {}),
    ...(note !== undefined ? { note } : {}),
  })
  revalidatePath(pathOf(id))
  return answer
}

/** « Régénérer » and « Réessayer »: an assembly with the day's data (D2 v163). */
export async function assemblePack(id: string): Promise<Answer<unknown>> {
  if (!isId(id)) return refused
  const answer = await meetingPacks.assemble(id)
  revalidatePath(pathOf(id))
  return answer
}

/** « J'ai relu ce document », on the version the page shows. */
export async function reviewPack(
  id: string,
  validated: boolean,
  version: string,
): Promise<Answer<unknown>> {
  if (!isId(id) || typeof validated !== 'boolean' || typeof version !== 'string') return refused
  const answer = await meetingPacks.validate(id, validated, version)
  revalidatePath(pathOf(id))
  return answer
}

/**
 * « Partager dans l'espace du client »: a client's pack to its client, a household's to the
 * members chosen.
 */
export async function sharePack(
  id: string,
  holderIds?: string[],
): Promise<
  Answer<{
    documents: { holderId: string; name: string; documentId: string }[]
    /** « Point annuel » (PRD PAR-71 rule 6): the review `core` offers to record, or null. */
    review: { householdId: string; personIds: string[] } | null
  }>
> {
  if (!isId(id)) return refused
  // A household's pack: the members chosen in the dialog (D2 v167 11 a to 11 c), `core` checks
  // that each is one; a client's pack takes none.
  if (
    holderIds !== undefined &&
    (!Array.isArray(holderIds) ||
      holderIds.length === 0 ||
      holderIds.length > MEMBERS_MAX ||
      !holderIds.every(isId))
  )
    return refused
  const answer = await meetingPacks.share(id, holderIds)
  revalidatePath(pathOf(id))
  return answer
}

'use server'

import { type Refusal, refusedAs } from '@1vest/portal/refusal'
import { companies } from '../../../../../lib/company-core'
import {
  companyDraftOf,
  EXTRACT_KEYS,
  type ExtractProblem,
  extractStateOf,
  extractToSave,
} from '../../../../../lib/company-extract'
import { companyReturn, companyStepHref, reportReturn } from '../../../../../lib/company-file'
import { partner, type RegistryNote, type RegistryReading } from '../../../../../lib/core'
import { parisDay } from '../../../../../lib/file-blocks'
import { moveOn } from '../../../../../lib/move-on'

const ID = /^[0-9a-f-]{36}$/i
const isText = (v: unknown, max = 512): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max
/** The category a register extract (Kbis) is filed under. */
const REGISTRY_EXTRACT = 'registration_extract'

/** What the drop of the extract answers the step (D2 v184 `PAR-26-aide` 20 a, as 18 a to 18 d). */
export type ExtractPieceAnswer =
  | {
      ok: true
      documentId: string
      pages?: number
      reading: RegistryReading | null
      unread?: 'unavailable' | 'readings'
    }
  /** `unreadable`: the file could not be read, and is gone (18 c); `closed`: no longer open. */
  | { ok: false; error: 'unreadable' | 'closed' | 'limit' | 'failed' }

/**
 * The new extract dropped on step 1 in update mode: filed on the company's file, kept from its
 * representative until it is saved on the block (`unsent`), then read (one reading of the day's
 * share). A file `core` cannot open is refused (18 c); read nothing, or not read, it stays (18 d).
 */
export async function dropCompanyExtract(input: {
  companyId: unknown
  uploaded: unknown
}): Promise<ExtractPieceAnswer> {
  if (!isText(input.companyId, 64) || !ID.test(input.companyId)) {
    return { ok: false, error: 'failed' }
  }
  const u = (input.uploaded ?? {}) as Record<string, unknown>
  if (!isText(u.key) || !isText(u.mimeType, 64) || !isText(u.title)) {
    return { ok: false, error: 'failed' }
  }
  const file = await companies.file(input.companyId).catch(() => null)
  if (!file?.fileId) return { ok: false, error: 'closed' }
  const filed = await partner
    .addDocument({
      holderId: input.companyId,
      investorFileId: file.fileId,
      key: u.key,
      category: REGISTRY_EXTRACT,
      title: u.title.slice(0, 200),
      mimeType: u.mimeType,
      unsent: true,
    })
    .catch(() => null)
  if (filed?.status === 400) {
    const fields = (filed.body as { fields?: Record<string, string> }).fields
    return { ok: false, error: fields?.file ? 'unreadable' : 'failed' }
  }
  if (filed?.status === 403 || filed?.status === 404 || filed?.status === 409) {
    return { ok: false, error: 'closed' }
  }
  if (filed?.status === 429) return { ok: false, error: 'limit' }
  if (filed?.status !== 201 || !filed.body.id) return { ok: false, error: 'failed' }
  const documentId = filed.body.id
  const counted = (filed.body as { pageCount?: unknown }).pageCount
  const pages = typeof counted === 'number' && counted > 0 ? { pages: counted } : {}
  const read = await partner.registryReading(file.fileId, { documentId }).catch(() => null)
  if (read?.status === 409) {
    await partner.withdrawDocument(documentId).catch(() => null)
    return { ok: false, error: 'closed' }
  }
  if (read?.status === 429) {
    return { ok: true, documentId, ...pages, reading: null, unread: 'readings' }
  }
  if (read?.status !== 200) {
    return { ok: true, documentId, ...pages, reading: null, unread: 'unavailable' }
  }
  return { ok: true, documentId, ...pages, reading: read.body }
}

/** « Retirer » an extract not saved yet: it leaves the file (`core` refuses a sent one). */
export async function withdrawCompanyExtract(input: { documentId: unknown }): Promise<void> {
  if (isText(input.documentId, 64) && ID.test(input.documentId)) {
    await partner.withdrawDocument(input.documentId).catch(() => null)
  }
}

/**
 * The values as corrected on the step, compared again (D2 v216 `PAR-26-kbis`): the note `core`
 * gives, or null when it could not (the step keeps the note it had).
 */
export async function checkCompanyExtract(input: {
  companyId: unknown
  values: unknown
}): Promise<RegistryNote | null> {
  if (!isText(input.companyId, 64) || !ID.test(input.companyId)) return null
  const v = (input.values ?? {}) as Record<string, unknown>
  const value = (key: string, max: number) => {
    const x = v[key]
    return typeof x === 'string' && x.length > 0 && x.length <= max ? x : null
  }
  const number = value('registrationNumber', 9)
  const file = await companies.file(input.companyId).catch(() => null)
  if (!file?.fileId) return null
  const checked = await partner
    .registryCheck(file.fileId, {
      legalName: value('legalName', 200),
      registrationNumber: number && /^\d{9}$/.test(number) ? number : null,
      president: value('president', 200),
    })
    .catch(() => null)
  return checked?.status === 200 ? checked.body : null
}

export type ExtractSaveState = {
  error?: 'failed' | 'closed' | 'piece' | 'other_company' | Refusal
  problems?: ExtractProblem
} | null

/**
 * « Enregistrer et revenir » (20 a, 20 b): the extract kept as the adviser's draft of the drawer
 * (`aid-draft/identity`), its piece still kept from the representative; « Envoyer à … pour
 * confirmation » at the drawer's foot saves it on the identity block with the sending, and only
 * then does the representative see it (« Rien n'est vu par le client avant le bouton du pied du
 * volet »). A new extract replaces the draft's, whose piece is withdrawn.
 */
export async function saveCompanyExtract(
  _: ExtractSaveState,
  form: FormData,
): Promise<ExtractSaveState> {
  const value = (name: string) => {
    const v = form.get(name)
    return typeof v === 'string' ? v : ''
  }
  const clientId = value('clientId')
  const companyId = value('companyId')
  if (!ID.test(clientId) || !ID.test(companyId)) return { error: 'failed' }
  const back = companyReturn(value('retour'))
  if (!back) return { error: 'failed' }
  const state = extractStateOf(value('state'))
  if (!state) return { error: 'piece' }
  const built = extractToSave(state, parisDay())
  if ('problems' in built) return { problems: built.problems }
  const file = await companies.file(companyId).catch(() => null)
  if (!file?.fileId) return { error: 'closed' }
  const documentId = built.extract.documentId as string
  const readingOf = built.readFields.length === EXTRACT_KEYS.length ? documentId : null
  // From a report's panel (D2 v212 5, « Déposer un extrait plus récent »): the file is with its
  // representative, so the extract goes on the block itself, the reported section's correction,
  // which « Renvoyer » sends; no drawer's foot sends it there.
  if (reportReturn(back) === back) {
    const put = await partner
      .saveBlock(
        file.fileId,
        'identity',
        { registryExtract: built.extract },
        readingOf ?? undefined,
      )
      .catch(() => null)
    const refused = savedRefusal(put?.status)
    return refused
      ? { error: refused }
      : moveOn(back, companyStepHref(clientId, companyId, 'identity'))
  }
  const before = await partner.aidDraft(file.fileId, 'identity').catch(() => null)
  const previous =
    before?.status === 200 && before.body.savedBy?.me === true
      ? companyDraftOf(before.body.data)
      : null
  const saved = await partner
    .saveAidDraft(file.fileId, 'identity', {
      company: {
        state: { ...state, note: null },
        extract: built.extract,
        // The reading is named only when every field stands as read, as for a person
        // (`aid-identity.ts`): the block's line then says the proposal was accepted.
        readingOf,
      },
    })
    .catch(() => null)
  const refused = savedRefusal(saved?.status)
  if (refused) return { error: refused }
  if (previous && previous.extract.documentId !== documentId) {
    await partner.withdrawDocument(previous.extract.documentId).catch(() => null)
  }
  return moveOn(back, companyStepHref(clientId, companyId, 'identity'))
}

/** Why `core` refused a save: closed, another company's SIREN (D2 v216 1 b), or its refusal. */
function savedRefusal(status: number | undefined): NonNullable<ExtractSaveState>['error'] | null {
  if (status === undefined) return 'failed'
  if (status === 403 || status === 404 || status === 409) return 'closed'
  if (status === 422) return 'other_company'
  if (status !== 200 && status !== 201) return refusedAs(status) ?? 'failed'
  return null
}

'use server'

import { faceIdConfirmation } from '@1vest/portal/native/server'
import { revalidatePath } from 'next/cache'
import { COMPANY_DOCUMENTS, COMPANY_SECTIONS, companyHref } from '@/lib/company-file'
import { at, ID, write } from '@/lib/core'
import { type Done, done } from '@/lib/done'

/**
 * #1247's writes for the representative of a firm's company (D1 (suite) v64 2 to 5): confirm a
 * block, report an error to the adviser (with a piece of his, optional), read a document, ask
 * the code, sign or confirm the update. `core` decides who may, keeps the states and refuses what
 * cannot be done; this side reads its answer.
 */

const CODE = /^\d{6}$/
const refused: Done = { ok: false, status: 400 }
const base = (holderId: string) => at`holders/${holderId}/company-file`
const fresh = (holderId: string) => {
  revalidatePath(companyHref(holderId), 'layout')
  revalidatePath('/profil')
  revalidatePath('/')
}

/** « Confirmer » on a block (2 a). */
export async function confirmCompanySection(holderId: string, section: string): Promise<Done> {
  if (!ID.test(holderId) || !(COMPANY_SECTIONS as readonly string[]).includes(section))
    return refused
  const answer = await write(`${base(holderId)}/sections/${section}/confirm`, {})
  fresh(holderId)
  return done(answer)
}

/** « Envoyer à … » (2 b): the block, the value, what is exact, and his piece if any. */
export async function reportCompanySection(
  holderId: string,
  report: { section: string; field: string; text: string; documentId: string | null },
): Promise<Done> {
  if (
    !ID.test(holderId) ||
    !(COMPANY_SECTIONS as readonly string[]).includes(report?.section) ||
    typeof report.field !== 'string' ||
    typeof report.text !== 'string'
  )
    return refused
  const answer = await write(`${base(holderId)}/reports`, {
    section: report.section,
    field: report.field,
    text: report.text,
    documentId: report.documentId && ID.test(report.documentId) ? report.documentId : null,
  })
  fresh(holderId)
  return done(answer)
}

/** The report's piece, step 1: `core` names its place and signs its upload, on the file. */
export async function prepareReportPiece(
  holderId: string,
  fileId: string,
  file: { mimeType: string; sizeBytes: number },
): Promise<{ ok: true; key: string; url: string } | { ok: false; status: number }> {
  if (!ID.test(holderId) || !ID.test(fileId) || typeof file?.mimeType !== 'string')
    return { ok: false, status: 400 }
  const answer = await write<{ key?: string; url?: string }>('documents/uploads', {
    holderId,
    investorFileId: fileId,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
  })
  const { key, url } = answer.body ?? {}
  if ((answer.status === 201 || answer.status === 200) && key && url) return { ok: true, key, url }
  return { ok: false, status: answer.status }
}

/** Step 2: the bytes are in the bucket; `core` checks them and files them on the company's file. */
export async function fileReportPiece(
  holderId: string,
  fileId: string,
  piece: { key: string; mimeType: string; name: string },
): Promise<{ ok: true; id: string } | { ok: false; status: number }> {
  if (!ID.test(holderId) || !ID.test(fileId) || typeof piece?.key !== 'string')
    return { ok: false, status: 400 }
  const name = typeof piece.name === 'string' ? piece.name.trim().slice(0, 200) : ''
  const answer = await write<{ id?: string }>('documents', {
    holderId,
    investorFileId: fileId,
    key: piece.key,
    category: 'correction_evidence',
    title: name || 'correction_evidence',
    mimeType: piece.mimeType,
  })
  if ((answer.status === 201 || answer.status === 200) && answer.body?.id)
    return { ok: true, id: answer.body.id }
  return { ok: false, status: answer.status }
}

/** A document read to its end in the viewer (3 a): `core` records the version read. */
export async function markCompanyDocumentRead(
  holderId: string,
  category: string,
  version: string,
  _page: number,
  end: boolean,
): Promise<Done> {
  if (
    !ID.test(holderId) ||
    !(COMPANY_DOCUMENTS as readonly string[]).includes(category) ||
    typeof version !== 'string'
  )
    return refused
  // `core` keeps no page reached: only the end is a reading, of the version shown.
  if (!end) return { ok: true }
  const answer = await write(`${base(holderId)}/documents/${category}/read`, { version })
  return done(answer)
}

/** « Recevoir le code » (3 a) or « Confirmer avec un code » (5 b). */
export async function askCompanyCode(holderId: string): Promise<Done & { to?: string }> {
  if (!ID.test(holderId)) return refused
  const answer = await write<{ to?: string }>(`${base(holderId)}/code`, {})
  return { ...done(answer), to: answer.body?.to }
}

/** « Signer pour la société » (3 b) or the update confirmed (5 b), with the code and the box. */
export async function signCompanyFile(
  holderId: string,
  code: string,
  agreed?: boolean,
): Promise<Done> {
  if (!ID.test(holderId) || typeof code !== 'string' || !CODE.test(code)) return refused
  // The box as the page holds it: `core` refuses a signature without it.
  const answer = await write(`${base(holderId)}/sign`, {
    method: 'email_code',
    code,
    confirmed: agreed === true,
  })
  fresh(holderId)
  return done(answer)
}

/** « Signer avec Face ID » in the app: the phone's proof over `core`'s challenge on the file. */
export async function signCompanyWithFaceId(
  holderId: string,
  fileId: string,
  message: string,
  proof: string,
  agreed?: boolean,
): Promise<Done> {
  if (!ID.test(holderId) || !ID.test(fileId)) return refused
  const how = await faceIdConfirmation({ purpose: 'file', investorFileId: fileId }, message, proof)
  if (!how) return refused
  const answer = await write(`${base(holderId)}/sign`, { ...how, confirmed: agreed === true })
  fresh(holderId)
  return done(answer)
}

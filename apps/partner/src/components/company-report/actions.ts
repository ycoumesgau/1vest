'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { ANSWER_MAX, REPORT_PARAM, RESENT_PARAM } from '../../lib/company-reports'
import { type CompanyReviewSection, partner } from '../../lib/core'

const ID = /^[0-9a-f-]{36}$/i
/** The pages that open the panel: a client's, a household's (D2 v212 1), PAR-26's (v219 2). */
const PAGE = /^\/clients\/((foyers\/)?[0-9a-f-]{36}|mises-a-jour)$/i
const SECTIONS: readonly CompanyReviewSection[] = [
  'identity',
  'ownership',
  'people',
  'tax',
  'funds_and_account',
]
/** INV-62's lines (« Quelle information ? »). */
const LINES = [
  'legal_name',
  'legal_form',
  'siren',
  'registered_on',
  'registered_office',
  'activity',
  'share_capital',
  'officers',
  'other',
]

export type ReportFormState = {
  /** A field left wrong, by name: `missing`, `too_long`. */
  fields?: Record<string, string>
  /** `core` refused or was out of reach. */
  failed?: boolean
} | null

const text = (v: FormDataEntryValue | null) => (typeof v === 'string' ? v.trim() : '')

function reached(form: FormData) {
  const company = text(form.get('company'))
  const page = text(form.get('page'))
  const section = text(form.get('section')) as CompanyReviewSection
  if (!ID.test(company) || !PAGE.test(page)) return null
  return { company, page, section: SECTIONS.includes(section) ? section : null }
}

/** Back on the panel, read anew; its page and the menu's count with it. */
function reopen(page: string, company: string, extra = ''): never {
  revalidatePath(page)
  revalidatePath('/', 'layout')
  redirect(`${page}?${REPORT_PARAM}=${company}${extra}`)
}

/**
 * « Enregistrer la réponse » (D2 v212 4, v219 1): his answer, required, 1 000 characters at most,
 * kept on the block until « Renvoyer » sends it with the corrections.
 */
export async function answerReport(_: ReportFormState, form: FormData): Promise<ReportFormState> {
  const at = reached(form)
  if (!at?.section) return { failed: true }
  const answer = text(form.get('text'))
  if (!answer) return { fields: { text: 'missing' } }
  if (answer.length > ANSWER_MAX) return { fields: { text: 'too_long' } }
  const sent = await partner.answerCompanyReport(at.company, at.section, answer)
  if (sent.status !== 200) return { failed: true }
  reopen(at.page, at.company)
}

/** « Transmettre à 1vest » (D2 v212 5): INV-62's report, his client's words and proof in it. */
export async function transmitReport(_: ReportFormState, form: FormData): Promise<ReportFormState> {
  const at = reached(form)
  if (!at?.section) return { failed: true }
  const lines = form
    .getAll('lines')
    .map((v) => text(v))
    .filter((v) => LINES.includes(v))
  const said = text(form.get('text'))
  const fields: Record<string, string> = {}
  if (lines.length === 0) fields.lines = 'missing'
  if (!said) fields.text = 'missing'
  if (Object.keys(fields).length > 0) return { fields }
  const documentId = text(form.get('documentId'))
  const sent = await partner.transmitCompanyReport(at.company, at.section, {
    lines,
    text: said,
    documentId: ID.test(documentId) ? documentId : null,
  })
  if (sent.status !== 200) return { failed: true }
  reopen(at.page, at.company)
}

/**
 * « Renvoyer à … » (D2 v212 3, 3 b): the corrected or answered blocks go back to the client at
 * once; the panel closes on the page with the toast « Renvoyé à … : » and what left (v220 4).
 */
export async function resendReport(_: ReportFormState, form: FormData): Promise<ReportFormState> {
  const at = reached(form)
  if (!at) return { failed: true }
  const sent = await partner.resendCompanyFile(at.company)
  if (sent.status !== 200) return { failed: true }
  revalidatePath(at.page)
  revalidatePath('/', 'layout')
  redirect(`${at.page}?${RESENT_PARAM}=${at.company}`)
}

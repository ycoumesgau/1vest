'use server'

import { type Refusal, refusedAs } from '@1vest/portal/refusal'
import { revalidatePath } from 'next/cache'
import { ribUnusable } from '../../../../../lib/company-account'
import {
  companies,
  ENTITY_KINDS,
  type FirmCompanies,
  TAX_STATUSES,
  type TaxStatus,
} from '../../../../../lib/company-core'
import {
  addCompanyHref,
  companyReturn,
  companySentHref,
  companyStepHref,
} from '../../../../../lib/company-file'
import { neverOpened } from '../../../../../lib/company-guard'
import { nextOriginBlock } from '../../../../../lib/company-origin'
import { taxAnswersToSave, validGiin } from '../../../../../lib/company-tax'
import { FUNDS_TEXT_MAX } from '../../../../../lib/company-terms'
import { partner } from '../../../../../lib/core'
import { moveOn } from '../../../../../lib/move-on'

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

const UUID = /^[0-9a-f-]{36}$/i

export type SearchState =
  | { ok: true; found: FirmCompanies; q: string }
  | { ok: false; error: 'too_short' | 'too_long' | 'failed' | Refusal; q: string }

/**
 * « Retrouver la société » (D2 v198 `PAR-22-societe`): the companies a name or a SIREN finds for
 * this client, the demo register's first, the real ones shown and never added (rule 9).
 */
export async function searchCompanies(clientId: string, q: string): Promise<SearchState> {
  const query = typeof q === 'string' ? q.trim().slice(0, 200) : ''
  if (typeof clientId !== 'string' || !UUID.test(clientId)) return { ok: false, error: 'failed', q }
  const answer = await companies.search(clientId, query)
  if (answer.status === 200) return { ok: true, found: answer.body, q: query }
  const field = (answer.body as { fields?: Record<string, string> }).fields?.q
  if (answer.status === 400 && (field === 'too_short' || field === 'too_long')) {
    return { ok: false, error: field, q: query }
  }
  return { ok: false, error: refusedAs(answer.status) ?? 'failed', q: query }
}

export type AddState = {
  error?:
    | 'failed'
    | 'kind'
    | 'pick'
    | 'not_client_officer'
    | 'in_firm'
    | 'other_firm'
    | 'real_company'
    | 'not_opened'
    | Refusal
  /** The firm's holder of a company it follows already (`in_firm`). */
  holderId?: string
} | null

/**
 * « Continuer » of step 1: the company added for this client, its file opened (INV-61's items made
 * once, #1245 point 4), then « Détention et contrôle ».
 */
export async function addCompany(_: AddState, form: FormData): Promise<AddState> {
  const clientId = text(form, 'clientId')
  const registration = text(form, 'company')
  const entityKind = text(form, 'entityKind')
  if (!UUID.test(clientId)) return { error: 'failed' }
  if (!registration) return { error: 'pick' }
  if (!(ENTITY_KINDS as readonly string[]).includes(entityKind)) return { error: 'kind' }
  const answer = await companies.add(clientId, { company: { registration }, entityKind })
  if (answer.status === 200 || answer.status === 201) {
    return opened(clientId, answer.body.holderId)
  }
  const refusal = (answer.body as { fields?: { company?: string; holderId?: string } }).fields
  if (answer.status === 409 && refusal?.company) {
    const code = refusal.company
    // Added before, its file's items never made (`open` failed then): opened now, then step 2,
    // as the first « Continuer » would have done; a file already opened is refused as the firm's.
    if (code === 'in_firm' && refusal.holderId && UUID.test(refusal.holderId)) {
      const before = await companies.file(refusal.holderId)
      if (before && neverOpened(before)) return opened(clientId, refusal.holderId)
    }
    if (
      code === 'not_client_officer' ||
      code === 'in_firm' ||
      code === 'other_firm' ||
      code === 'real_company'
    ) {
      return { error: code, ...(refusal.holderId ? { holderId: refusal.holderId } : {}) }
    }
  }
  if (answer.status === 400) {
    const fields = (answer.body as { fields?: Record<string, string> }).fields ?? {}
    if (fields.entityKind) return { error: 'kind' }
    if (fields['company.registration']) return { error: 'pick' }
  }
  return { error: refusedAs(answer.status) ?? 'failed' }
}

/**
 * The company's file opened (INV-61's items made once, `open` is idempotent), then step 2. Not
 * opened: said, and the next « Continuer » opens it (the `in_firm` path above).
 */
async function opened(clientId: string, companyId: string): Promise<AddState> {
  const open = await companies.open(companyId)
  // Added, not opened: said so, and the next « Continuer » opens it (the `in_firm` path).
  if (open.status !== 200 && open.status !== 201) return { error: 'not_opened' }
  return moveOn(companyStepHref(clientId, companyId, 'ownership'), addCompanyHref(clientId))
}

export type SendState = {
  error?:
    | 'failed'
    | 'no_representative'
    | 'not_this_person'
    | 'representative_not_invitable'
    | 'closed'
    | Refusal
  fields?: Record<string, string>
} | null

const SEND_REFUSALS = ['no_representative', 'not_this_person', 'representative_not_invitable']

/** Step 6 « Envoyer à … » (D2 v198 `PAR-22-societe-etats` 5): the whole file, then « Envoyé ». */
export async function sendCompanyFile(_: SendState, form: FormData): Promise<SendState> {
  const clientId = text(form, 'clientId')
  const companyId = text(form, 'companyId')
  if (!UUID.test(clientId) || !UUID.test(companyId)) return { error: 'failed' }
  const message = text(form, 'message')
  const answer = await companies.send(companyId, {
    ...(message ? { message } : {}),
    locale: text(form, 'locale') === 'en' ? 'en' : 'fr',
  })
  if (answer.status === 200 || answer.status === 201) {
    moveOn(companySentHref(clientId, companyId), `/clients/${clientId}`)
  }
  const body = answer.body as { error?: string; current?: string; fields?: Record<string, string> }
  if (answer.status === 400 && body.fields?.message) return { fields: { message: 'invalid' } }
  if (answer.status === 409 && body.error === 'wrong_status') {
    const current = body.current ?? ''
    if (SEND_REFUSALS.includes(current)) return { error: current as 'no_representative' }
    return { error: 'closed' }
  }
  return { error: refusedAs(answer.status) ?? 'failed' }
}

export type TaxState = {
  error?: 'failed' | 'closed' | 'us_entity' | 'status' | Refusal
  fields?: { giin?: 'required' | 'invalid' }
} | null

/**
 * Step 4 « Continuer » (D2 v198 `PAR-22-societe-etats` 3): the answers saved whole, then the
 * status confirmed by the adviser (« confirmé par vous »), then step 5; in update mode, back to
 * « Aider le client ». An American entity never reaches here: the page stops it (`us_entity`).
 */
export async function saveCompanyTax(_: TaxState, form: FormData): Promise<TaxState> {
  const clientId = text(form, 'clientId')
  const companyId = text(form, 'companyId')
  if (!UUID.test(clientId) || !UUID.test(companyId)) return { error: 'failed' }
  const us = text(form, 'us') === 'yes' ? 'yes' : 'no'
  if (us === 'yes') return { error: 'us_entity' }
  const status = text(form, 'status')
  if (!(TAX_STATUSES as readonly string[]).includes(status)) return { error: 'status' }
  const giin = text(form, 'giin')
  if (status === 'financial_institution') {
    if (!giin) return { fields: { giin: 'required' } }
    if (!validGiin(giin)) return { fields: { giin: 'invalid' } }
  }
  const tax = await companies.tax(companyId)
  if (!tax) return { error: 'failed' }
  if (!tax.can.edit) return { error: 'closed' }
  const answers = taxAnswersToSave(tax, { us, status: status as TaxStatus, giin })
  const saved = await companies.saveTax(companyId, answers)
  if (saved.status !== 200) return taxRefusal(saved)
  const confirmed = await companies.confirmTax(companyId)
  if (confirmed.status !== 200) return taxRefusal(confirmed)
  const back = companyReturn(text(form, 'retour'))
  const step = companyStepHref(clientId, companyId, 'tax')
  return moveOn(back ?? companyStepHref(clientId, companyId, 'funds'), step)
}

function taxRefusal(answer: { status: number; body: unknown }): TaxState {
  const body = answer.body as { error?: string; fields?: Record<string, string> }
  if (answer.status === 400 && body.fields?.giin) return { fields: { giin: 'invalid' } }
  if (answer.status === 400 && body.fields?.us) return { error: 'us_entity' }
  if (answer.status === 409) return { error: 'closed' }
  return { error: refusedAs(answer.status) ?? 'failed' }
}

export type PieceAnswer = {
  ok: boolean
  error?: 'closed' | 'limit' | 'content' | 'failed'
}

const STEP_SLUGS = ['ownership', 'people', 'funds'] as const

/**
 * A piece of the company's file dropped by the adviser (« Pièce d'abord »): filed on its item, as
 * the browser sent it to `core`. The RIB is then read: what it reads is proposed, else the IBAN
 * and the holder are typed. The step is read again after.
 */
export async function dropCompanyPiece(input: {
  clientId: unknown
  companyId: unknown
  itemId: unknown
  step: unknown
  uploaded: unknown
}): Promise<PieceAnswer> {
  const { clientId, companyId, itemId, step } = input
  for (const id of [clientId, companyId, itemId]) {
    if (typeof id !== 'string' || !UUID.test(id)) return { ok: false, error: 'failed' }
  }
  const where = STEP_SLUGS.find((s) => s === step)
  if (!where) return { ok: false, error: 'failed' }
  const u = (input.uploaded ?? {}) as Record<string, unknown>
  const fine = (v: unknown, max = 512): v is string =>
    typeof v === 'string' && v.length > 0 && v.length <= max
  if (!fine(u.key) || !fine(u.mimeType, 64) || !fine(u.title)) return { ok: false, error: 'failed' }
  const file = await companies.file(companyId as string)
  const item = file?.sections.flatMap((s) => s.items).find((i) => i.id === itemId)
  if (!file?.fileId || !file.canFill || !item) return { ok: false, error: 'closed' }
  const filed = await partner.addDocument({
    holderId: companyId,
    investorFileId: file.fileId,
    requirementId: item.id,
    key: u.key,
    category: item.kind,
    title: u.title.slice(0, 200),
    mimeType: u.mimeType,
  })
  if (filed.status === 400) return { ok: false, error: 'content' }
  if (filed.status === 403 || filed.status === 404 || filed.status === 409) {
    return { ok: false, error: 'closed' }
  }
  if (filed.status === 429) return { ok: false, error: 'limit' }
  if (filed.status !== 201 || !filed.body.id) return { ok: false, error: 'failed' }
  // Not read (the engine away, the day's readings spent): the RIB stays, its fields typed.
  if (item.kind === RIB)
    await companies.readRib(companyId as string, filed.body.id).catch(() => null)
  // The articles or a cap table read (D2 v215 9): the associates read come into the graph,
  // « Proposé, à valider ». Not read: the piece stays, the links are declared by hand.
  if ((OWNERSHIP_READ as readonly string[]).includes(item.kind))
    await companies.readOwnership(companyId as string, item.id).catch(() => null)
  revalidatePath(companyStepHref(clientId as string, companyId as string, where))
  return { ok: true }
}

/** The RIB's item (INV-66): what a RIB is filed under. */
const RIB = 'bank_statement_header'

/** The pieces whose reading proposes the graph's links (`core`'s `readEntityOwnership`). */
const OWNERSHIP_READ = ['articles_of_association', 'share_register', 'ownership_chart'] as const

/** « Retirer le document »: the RIB leaves the section, and its account with it. */
export async function withdrawCompanyRib(input: {
  clientId: unknown
  companyId: unknown
}): Promise<{ ok: boolean }> {
  const { clientId, companyId } = input
  if (typeof clientId !== 'string' || !UUID.test(clientId)) return { ok: false }
  if (typeof companyId !== 'string' || !UUID.test(companyId)) return { ok: false }
  const answer = await companies.withdrawRib(companyId)
  revalidatePath(companyStepHref(clientId, companyId, 'funds'))
  return { ok: answer.status === 200 }
}

export type AccountState = {
  error?: 'failed' | 'closed' | 'other_holder' | 'outside' | 'unusable' | 'origin' | Refusal
  fields?: {
    iban?: 'required' | 'iban_check'
    accountHolder?: 'required' | 'invalid'
    explanation?: 'too_long'
  }
} | null

/**
 * Step 5 « Continuer »: the origin of funds and its « Précisions » kept on the company's file, in
 * the entity's block `wealth_and_source_of_funds` its order form takes up (#1245); the account read accepted as the reading gave it (« lu
 * automatiquement »), or the IBAN and the holder typed when the RIB was not read; then step 6, or
 * back to « Aider le client » in update mode. What the adviser leaves empty, the legal
 * representative gives: no RIB yet, nothing is written of the account.
 */
export async function saveCompanyAccount(_: AccountState, form: FormData): Promise<AccountState> {
  const clientId = text(form, 'clientId')
  const companyId = text(form, 'companyId')
  if (!UUID.test(clientId) || !UUID.test(companyId)) return { error: 'failed' }
  const funds = await companies.funds(companyId)
  if (!funds) return { error: 'failed' }
  const a = funds.account
  const accountOpen = Boolean(a.documentId && funds.can.edit)
  // What the account refuses is said before anything is written.
  if (accountOpen) {
    if (a.otherHolder) return { error: 'other_holder' }
    if (a.outside) return { error: 'outside' }
    if (ribUnusable(a)) return { error: 'unusable' }
  }
  const explanation = text(form, 'explanation')
  if (explanation.length > FUNDS_TEXT_MAX) return { fields: { explanation: 'too_long' } }
  if (funds.can.fill) {
    const file = await companies.file(companyId)
    const view = file?.fileId ? await partner.file(file.fileId) : null
    if (!file?.fileId || !view) return { error: 'origin' }
    const block = view.blocks?.find((b) => b.kind === 'wealth_and_source_of_funds')
    const data = nextOriginBlock(block?.data, { origin: text(form, 'origin'), explanation })
    if (data) {
      const saved = await partner.saveBlock(file.fileId, 'wealth_and_source_of_funds', data)
      if (saved.status === 400 && saved.body.fields?.sourceOfFundsDetail) {
        return { fields: { explanation: 'too_long' } }
      }
      if (saved.status === 409) return { error: 'closed' }
      if (saved.status !== 200 && saved.status !== 201) {
        const refused = refusedAs(saved.status)
        return { error: refused === 'failed' ? 'origin' : refused }
      }
    }
  }
  if (accountOpen) {
    if (a.mode === 'read') {
      for (const field of ['iban', 'accountHolder'] as const) {
        if (a.accepted[field] || !a.proposed?.[field]) continue
        const accepted = await companies.setAccount(companyId, { accept: field })
        if (accepted.status !== 200) return accountRefusal(accepted, 'read')
      }
    } else if (a.mode === 'unread') {
      const iban = text(form, 'iban')
      const accountHolder = text(form, 'accountHolder')
      const fields: NonNullable<AccountState>['fields'] = {}
      if (!iban) fields.iban = 'required'
      if (!accountHolder) fields.accountHolder = 'required'
      if (fields.iban || fields.accountHolder) return { fields }
      const typed = await companies.setAccount(companyId, { iban, accountHolder })
      if (typed.status !== 200) return accountRefusal(typed, 'unread')
    }
  }
  const back = companyReturn(text(form, 'retour'))
  return moveOn(
    back ?? companyStepHref(clientId, companyId, 'send'),
    companyStepHref(clientId, companyId, 'funds'),
  )
}

function accountRefusal(
  answer: { status: number; body: unknown },
  mode: 'read' | 'unread',
): AccountState {
  const fields = (answer.body as { fields?: Record<string, string> }).fields ?? {}
  // Typed: under its field. Read (no field shown): the RIB cannot be accepted, said above it.
  if (answer.status === 400 && fields.iban === 'iban_check') {
    return mode === 'read' ? { error: 'unusable' } : { fields: { iban: 'iban_check' } }
  }
  if (answer.status === 400 && fields.accountHolder === 'not_the_entity') {
    return { error: 'other_holder' }
  }
  if (answer.status === 400 && fields.accountHolder) return { fields: { accountHolder: 'invalid' } }
  if (answer.status === 409) return { error: 'closed' }
  return { error: refusedAs(answer.status) ?? 'failed' }
}

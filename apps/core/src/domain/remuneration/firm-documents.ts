import { createHash } from 'node:crypto'
import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { and, asc, desc, eq, isNull, lt } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { renderPdf } from '../documents/pdf'
import { parisDay } from '../documents/received'
import type { Storage } from '../documents/storage'
import { notFound, type Outcome, ok } from '../outcome'
import { ADVISER_CIVILITY } from '../seed/introductions'
import {
  type AgreementClass,
  type AgreementFacts,
  agreementDocument,
  agreementFileName,
} from './agreement-pdf'
import { signedAgreement } from './agreement-version'
import { quarterOf } from './compute'
import { firmPartyOf } from './pdf'
import { firmCode } from './run'
import { headOf, type Quarter, type StatementStatus } from './service'

/**
 * PAR-51 « Documents du cabinet » (D2 v172 `PAR-51`), a section of PAR-50 « Documents »: the
 * distribution agreement's signed versions, the most recent first, a version to come included
 * (D2 v188 `PAR-51-a-venir`), and the retrocession statements and
 * self-billed invoices already issued, by quarter, the most recent first. The firm head only, as
 * the remuneration (foundations 4.5, « Who reads what »): an adviser of the firm reads 403. Each
 * firm reads only the statements issued in its name: a client who moved does not carry them.
 */
export type FirmDocumentsView = {
  firm: { id: string; name: string }
  agreements: {
    id: string
    version: number
    signedOn: string
    startsOn: string
    endsOn: string | null
    /**
     * Read by date: `upcoming` for a signed version whose first day is to come (« À venir »),
     * `ended` past its last day. A draft is never the firm's to read.
     */
    status: 'upcoming' | 'in_force' | 'suspended' | 'ended'
    /** Who signed for the firm: its head, when it has one only (no signatory is stored). */
    signedBy: string | null
    /** The version that replaced it (« remplacée par l'avenant n° 1 »). */
    replacedBy: { version: number; startsOn: string } | null
  }[]
  statements: {
    id: string
    number: string
    period: { start: string; end: string } & Quarter
    issuedOn: string
    amountBeforeTax: number
    status: StatementStatus
    paidOn: string | null
    /**
     * The invoice once validated (`invoice_received` onwards): 1vest's, drawn up in the firm's
     * name, or the one the firm deposited (`documentId`). Null while it waits in « Rémunération ».
     */
    invoice: { issuer: 'onevest' | 'firm'; documentId: string | null } | null
  }[]
  /** The day the current quarter's statement is issued (« il est émis le 15/01/2027 »). */
  nextIssuedOn: string
}

export async function getFirmDocuments(
  db: Database,
  rights: Rights,
  firmId?: string | null,
  now = new Date(),
): Promise<Outcome<FirmDocumentsView>> {
  const head = headOf(rights, firmId)
  if (!head.ok) return head
  const id = head.value
  const [firm] = await db
    .select({ name: t.organisation.legalName })
    .from(t.organisation)
    .where(eq(t.organisation.id, id))
  if (!firm) return notFound()
  const heads = await db
    .select({ name: t.appUser.displayName })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, id),
        eq(t.firmMembership.role, 'firm_admin'),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
    .orderBy(asc(t.appUser.displayName))
  const signedBy = heads.length === 1 ? (heads[0]?.name ?? null) : null
  const terms = await db
    .select()
    .from(t.distributionTerms)
    .where(eq(t.distributionTerms.adviserFirmId, id))
    .orderBy(desc(t.distributionTerms.version))
  // Read by date, never from the status alone (step 3c): a version signed to follow another is
  // stored `in_force` from its signature. It is listed from the day it is recorded, « À venir »
  // until its first day (D2 v188 `PAR-51-a-venir`), and the one it follows stays the one in force
  // until its last day, after which it reads « échue ». The most recent first, the version to
  // come included; a draft (unsigned) never.
  const today = parisDay(now)
  type Listed = FirmDocumentsView['agreements'][number]['status']
  const listed = terms.flatMap((r) => {
    if (r.status === 'draft') return []
    const status: Listed =
      r.status !== 'in_force'
        ? r.status
        : r.startsOn > today
          ? 'upcoming'
          : r.endsOn && r.endsOn < today
            ? 'ended'
            : 'in_force'
    return [{ ...r, status }]
  })
  const rows = await db
    .select()
    .from(t.retroStatement)
    .where(eq(t.retroStatement.adviserFirmId, id))
    .orderBy(desc(t.retroStatement.periodStart))
  // Statements are issued on the 15th of the month after their quarter (hypothesis 2); a first
  // agreement to come, after its first quarter (D2 v188 `PAR-51-a-venir`, 7 d).
  const firstDay =
    listed.length > 0 && listed.every((r) => r.status === 'upcoming')
      ? (listed.map((r) => r.startsOn).sort()[0] as string)
      : today
  const quarter = quarterOf(firstDay)
  const next =
    quarter.q === 4
      ? `${quarter.year + 1}-01-15`
      : `${quarter.year}-${String(quarter.q * 3 + 1).padStart(2, '0')}-15`
  return ok({
    firm: { id, name: firm.name },
    agreements: listed.map((r) => {
      const after = listed.find((n) => n.version === r.version + 1)
      return {
        id: r.id,
        version: r.version,
        signedOn: r.signedOn,
        startsOn: r.startsOn,
        endsOn: r.endsOn,
        status: r.status,
        signedBy,
        replacedBy: after ? { version: after.version, startsOn: after.startsOn } : null,
      }
    }),
    statements: rows.map((s) => {
      const { year, q } = quarterOf(s.periodStart)
      return {
        id: s.id,
        number: s.number,
        period: { start: s.periodStart, end: s.periodEnd, year, q },
        issuedOn: s.issuedOn,
        amountBeforeTax: s.amountBeforeTax,
        status: s.status,
        paidOn: s.paidOn,
        invoice:
          s.status === 'issued'
            ? null
            : { issuer: s.invoiceIssuer, documentId: s.invoiceDocumentId ?? null },
      }
    }),
    nextIssuedOn: next,
  })
}

/** The word for who signs for the firm: « présidente » of an SAS, « gérant » of a SARL. */
function titleOf(legalForm: string | null, civility: 'M.' | 'Mme' | undefined, locale: Locale) {
  const role = /^SAS/i.test(legalForm ?? '')
    ? 'president'
    : /^(SARL|EURL)/i.test(legalForm ?? '')
      ? 'manager'
      : 'head'
  return text(
    `partner.agreement.pdf.head.${role}.${civility === 'Mme' ? 'f' : 'm'}` as MessageKey,
    locale,
  )
}

/**
 * PAR-51's download (D2 v174 `PAR-51-convention-1` to `-3`): a version of the firm's agreement
 * as a PDF, under the rights of `getFirmDocuments` (the head of the firm that signed it). Its
 * reference is the firm's code and the year it was signed (« CD-HEL-2026 »); no signing hour is
 * stored, so the date stands alone.
 */
export async function agreementPdf(
  db: Database,
  rights: Rights,
  id: string,
  locale: Locale = 'fr',
  storage: Storage | null = null,
  now: Date = new Date(),
): Promise<Outcome<{ fileName: string; bytes: Uint8Array }>> {
  const facts = await agreementFacts(db, rights, id, locale)
  if (!facts.ok) return facts
  // The file the firm signed, once the middle office dropped it (BO-51, step 3c).
  const [terms] = await db.select().from(t.distributionTerms).where(eq(t.distributionTerms.id, id))
  const signed = terms ? await signedAgreement(db, storage, terms, { rights, now }) : null
  if (signed) return signed
  const { bytes } = await renderPdf(agreementDocument(facts.value))
  return ok({ fileName: agreementFileName(facts.value), bytes })
}

/** What `agreementPdf` prints, under its rights. */
export async function agreementFacts(
  db: Database,
  rights: Rights,
  id: string,
  locale: Locale = 'fr',
): Promise<Outcome<AgreementFacts>> {
  const [terms] = await db.select().from(t.distributionTerms).where(eq(t.distributionTerms.id, id))
  // A draft is not signed: the firm never reads it (D2 v188 `PAR-51-a-venir`, rule 7).
  if (!terms || terms.status === 'draft') return notFound()
  // Another firm's agreement, or an investor's or the back office's call: as if it did not exist
  // (404); an adviser of the firm who is not its head: 403.
  const head = headOf(rights, terms.adviserFirmId)
  if (!head.ok) return head
  return factsOfTerms(db, terms, locale)
}

/**
 * What a version of an agreement prints, with no check of rights: the caller's gate decides
 * (`agreementFacts` for the firm head, BO-51's for the back office).
 */
export async function factsOfTerms(
  db: Database,
  terms: typeof t.distributionTerms.$inferSelect,
  locale: Locale = 'fr',
): Promise<Outcome<AgreementFacts>> {
  const [firm] = await db
    .select()
    .from(t.organisation)
    .where(eq(t.organisation.id, terms.adviserFirmId))
  if (!firm) return notFound()
  const heads = await db
    .select({ id: t.appUser.id, name: t.appUser.displayName })
    .from(t.firmMembership)
    .innerJoin(t.appUser, eq(t.appUser.id, t.firmMembership.userId))
    .where(
      and(
        eq(t.firmMembership.adviserFirmId, firm.id),
        eq(t.firmMembership.role, 'firm_admin'),
        isNull(t.firmMembership.revokedAt),
        isNull(t.appUser.disabledAt),
      ),
    )
  const signer = heads.length === 1 ? heads[0] : undefined
  const classes = await db
    .select({
      fundName: t.fund.name,
      classCode: t.shareClass.code,
      isin: t.shareClass.isin,
      open: t.fund.openForSubscription,
      retrocessionBp: t.distributionAgreement.retrocessionBp,
      agreementCapBp: t.distributionAgreement.entryFeeCapBp,
      classCapBp: t.shareClass.entryFeeCapBp,
      startsOn: t.distributionAgreement.startsOn,
      endsOn: t.distributionAgreement.endsOn,
    })
    .from(t.distributionAgreement)
    .innerJoin(t.shareClass, eq(t.shareClass.id, t.distributionAgreement.shareClassId))
    .innerJoin(t.fund, eq(t.fund.id, t.shareClass.fundId))
    .where(eq(t.distributionAgreement.adviserFirmId, firm.id))
    .orderBy(asc(t.fund.name), asc(t.shareClass.code))
  // The classes of this version: those whose agreement row runs on its first day.
  const during = classes.filter(
    (c) => c.startsOn <= terms.startsOn && (!c.endsOn || c.endsOn >= terms.startsOn),
  )
  const asClass = (c: (typeof during)[number]): AgreementClass => ({
    fundName: c.fundName,
    classCode: c.classCode,
    isin: c.isin,
    retrocessionBp: c.retrocessionBp,
    entryFeeCapBp: c.agreementCapBp ?? c.classCapBp,
  })
  const earlier = await db
    .select({ version: t.distributionTerms.version, signedOn: t.distributionTerms.signedOn })
    .from(t.distributionTerms)
    .where(
      and(
        eq(t.distributionTerms.adviserFirmId, firm.id),
        lt(t.distributionTerms.version, terms.version),
      ),
    )
    .orderBy(asc(t.distributionTerms.version))
  const reference = `CD-${firmCode(firm.legalName) || 'CAB'}-${terms.signedOn.slice(0, 4)}`
  const facts: AgreementFacts = {
    form: 'signed',
    locale,
    firm: firmPartyOf(firm),
    representative: signer
      ? {
          name: signer.name,
          title: titleOf(firm.legalForm, ADVISER_CIVILITY.get(signer.id), locale),
        }
      : null,
    reference,
    version: terms.version,
    signedOn: terms.signedOn,
    startsOn: terms.startsOn,
    endsOn: terms.endsOn,
    status: terms.status,
    // An open fund's class, then a closed one whose retrocession stays due on the units held.
    // The classes with a retrocession first, as D2 v174 lists them (`PAR-51-convention-3`).
    open: during
      .filter((c) => c.open)
      .sort((a, b) => Number(a.retrocessionBp === null) - Number(b.retrocessionBp === null))
      .map(asClass),
    closed: during.filter((c) => !c.open && c.retrocessionBp !== null).map(asClass),
    earlier,
    fingerprint: createHash('sha256')
      .update(`${terms.id}:${terms.version}:${terms.signedOn}`)
      .digest('hex'),
  }
  return ok(facts)
}

/**
 * The firm of PAR-03, as D2 v172 fills the registration (« Corvelle Patrimoine », SIREN
 * 999 000 007, head Hugo Tervaneau): fictitious, screened clean, never written to the database.
 */
export const REGISTRATION_FIRM = {
  name: 'Corvelle Patrimoine',
  regulatedStatus: 'Conseiller en investissements financiers (CIF)',
  regulatoryNumber: '00 000 007',
  registrationNumber: '999000007',
  address: '12 rue de la Démonstration, 33000 Bordeaux',
  head: 'Hugo Tervaneau',
} as const

/**
 * PAR-03 step 3 « Convention de distribution 1vest, modèle 2026 » (D2 v174 `PAR-03-convention-1`,
 * `-3`): the model a firm reads before it signs, filled with the registration's firm. No data is
 * read: the same document for every caller, its year the year in Paris.
 */
const models = new Map<string, Promise<{ fileName: string; bytes: Uint8Array }>>()

/**
 * The model, drawn once per language and year by each instance: it reads no data, so an
 * anonymous caller cannot make the function render it again and again.
 */
export function agreementModelPdf(
  locale: Locale = 'fr',
  now = new Date(),
): Promise<{ fileName: string; bytes: Uint8Array }> {
  const key = `${locale}.${parisDay(now).slice(0, 4)}`
  const kept = models.get(key)
  if (kept) return kept
  const drawn = drawModel(locale, now)
  models.set(key, drawn)
  // A failure is not kept: the next call draws it again.
  drawn.catch(() => models.delete(key))
  return drawn
}

async function drawModel(locale: Locale, now: Date) {
  const facts: AgreementFacts = {
    form: 'model',
    year: Number(parisDay(now).slice(0, 4)),
    locale,
    firm: {
      name: REGISTRATION_FIRM.name,
      legalForm: null,
      regulatedStatus: REGISTRATION_FIRM.regulatedStatus,
      regulatoryNumber: REGISTRATION_FIRM.regulatoryNumber,
      registrationNumber: REGISTRATION_FIRM.registrationNumber,
      address: REGISTRATION_FIRM.address,
    },
    representative: { name: REGISTRATION_FIRM.head, title: titleOf(null, 'M.', locale) },
  }
  const { bytes } = await renderPdf(agreementDocument(facts))
  return { fileName: agreementFileName(facts), bytes }
}

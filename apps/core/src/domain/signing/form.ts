import { createHash } from 'node:crypto'
import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Block, type PageDocument, renderPdf } from '../documents/pdf'
import type { Tx } from '../write'
import { euroWords } from './words'

/**
 * The subscription form `core` generates (INV-54): the order as it stands, the amount in figures
 * and in words, « Bon pour souscription ». It is not stored before the signature: it is read from
 * the order, and its version is the fingerprint of what it prints, so a correction of the order
 * makes a new version, unread again (foundations, section 10). Once signed, it is filed with the
 * signature's line in « Mes documents ».
 */
type Subscription = typeof t.subscription.$inferSelect

export const FORM_CATEGORY = 'subscription_form'

/** The fund's documents the form declares read before signing (none, the rules, or both). */
export type Declared = ('kid' | 'regulation')[]

/** What the form prints of the order: its version changes when one of these does. */
export const formVersion = (
  sub: Subscription,
  declared: Declared,
  holder: string,
  locale: Locale,
) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        // Its language too: a form in another language is another document, of its own pages.
        locale,
        declared,
        holder,
        id: sub.id,
        reference: sub.reference,
        holderId: sub.holderId,
        fundId: sub.fundId,
        shareClassId: sub.shareClassId,
        amount: sub.amount,
        entryFeeBp: sub.entryFeeBp,
        holdingForm: sub.holdingForm,
      }),
    )
    .digest('hex')

export type FormFacts = {
  locale: Locale
  reference: string
  holder: string
  fund: string
  shareClass: { code: string; isin: string | null }
  amount: number
  entryFeeBp: number
  holdingForm: Subscription['holdingForm']
  at: Date
  declared: Declared
  /** The signatures in force, in their order; none while the form waits for them. */
  signed: { name: string; at: Date }[]
}

export async function formFacts(
  db: Database | Tx,
  sub: Subscription,
  locale: Locale,
  at: Date,
  declared: Declared,
  signed: FormFacts['signed'] = [],
): Promise<FormFacts | null> {
  if (!sub.holderId || !sub.shareClassId || !sub.amount) return null
  const [row] = await db
    .select({
      first: t.person.firstNames,
      last: t.person.lastName,
      legal: t.organisation.legalName,
    })
    .from(t.holder)
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.holder.id, sub.holderId))
  const [fund] = await db
    .select({ name: t.fund.name })
    .from(t.fund)
    .where(eq(t.fund.id, sub.fundId))
  const [shareClass] = await db
    .select({ code: t.shareClass.code, isin: t.shareClass.isin })
    .from(t.shareClass)
    .where(eq(t.shareClass.id, sub.shareClassId))
  if (!row || !fund || !shareClass) return null
  return {
    locale,
    reference: sub.reference,
    holder: row.legal ?? `${row.first ?? ''} ${(row.last ?? '').toLocaleUpperCase('fr-FR')}`.trim(),
    fund: fund.name,
    shareClass,
    amount: sub.amount,
    entryFeeBp: sub.entryFeeBp ?? 0,
    holdingForm: sub.holdingForm,
    at,
    declared,
    signed,
  }
}

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))
const PARIS = 'Europe/Paris'
const intl = (l: Locale) => (l === 'fr' ? 'fr-FR' : 'en-GB')
const day = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intl(l), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: PARIS,
  }).format(d)
const time = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intl(l), { hour: '2-digit', minute: '2-digit', timeZone: PARIS }).format(
    d,
  )
const euros = (cents: number, l: Locale) =>
  new Intl.NumberFormat(intl(l), { style: 'currency', currency: 'EUR' }).format(cents / 100)
/** The figures of « à hauteur de … euros »: whole euros with grouping, cents when there are. */
const figures = (cents: number, l: Locale) =>
  new Intl.NumberFormat(intl(l), {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100)

/** The entry fee in minor units, rounded half up to the cent, as the order's total reads it. */
export const entryFeeOf = (amount: number, bp: number) => Math.round((amount * bp) / 10_000)

/** The sentence of the documents read, by what the order reads: none for a fund with neither. */
const documentsKey = (declared: Declared): MessageKey | null =>
  declared.includes('kid') && declared.includes('regulation')
    ? 'form.commitment.documents'
    : declared.includes('regulation')
      ? 'form.commitment.documents.regulation'
      : declared.includes('kid')
        ? 'form.commitment.documents.kid'
        : null

export function formDocument(f: FormFacts): PageDocument {
  const l = f.locale
  const declaredKey = documentsKey(f.declared)
  const tr = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(text(key, l), values)
  const fee = entryFeeOf(f.amount, f.entryFeeBp)
  const rate = new Intl.NumberFormat(intl(l), {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(f.entryFeeBp / 10_000)
  const blocks: Block[] = [
    { kind: 'title', text: tr('form.title') },
    { kind: 'text', runs: [{ text: tr('form.subtitle', { reference: f.reference }) }] },
    { kind: 'heading', text: tr('form.parties') },
    {
      kind: 'pairs',
      rows: [
        { label: tr('form.holder'), value: [{ text: f.holder, bold: true }] },
        { label: tr('form.fund'), value: [{ text: f.fund, bold: true }] },
        {
          label: tr('form.share_class'),
          value: [
            {
              text: f.shareClass.isin
                ? tr('form.share_class.value', {
                    class: f.shareClass.code,
                    isin: f.shareClass.isin,
                  })
                : tr('form.share_class.no_isin', { class: f.shareClass.code }),
            },
          ],
        },
      ],
    },
    { kind: 'heading', text: tr('form.order') },
    {
      kind: 'pairs',
      rows: [
        { label: tr('form.amount'), value: [{ text: euros(f.amount, l), bold: true }] },
        {
          label: tr('form.entry_fee'),
          value: [
            {
              text: fee
                ? tr('form.entry_fee.value', { amount: euros(fee, l), rate })
                : tr('form.entry_fee.none'),
            },
          ],
        },
        { label: tr('form.total'), value: [{ text: euros(f.amount + fee, l), bold: true }] },
        {
          label: tr('form.holding'),
          value: [{ text: tr(`form.holding.${f.holdingForm}` as MessageKey) }],
        },
      ],
    },
    { kind: 'heading', text: tr('form.commitment') },
    {
      kind: 'box',
      paragraphs: [
        [
          {
            text: tr('form.commitment.text', {
              class: f.shareClass.code,
              amount: figures(f.amount, l),
            }),
            bold: true,
          },
        ],
        [{ text: tr('form.commitment.words', { words: euroWords(f.amount, l) }) }],
        ...(declaredKey ? [[{ text: tr(declaredKey) }]] : []),
      ],
    },
    { kind: 'heading', text: tr('form.signature') },
    ...(f.signed.length === 0
      ? [{ kind: 'text' as const, runs: [{ text: tr('form.signature.pending') }] }]
      : f.signed.map((s) => ({
          kind: 'text' as const,
          runs: [
            {
              text: tr('form.signature.done', {
                name: s.name,
                date: day(s.at, l),
                time: time(s.at, l),
              }),
            },
          ],
        }))),
  ]
  return {
    title: tr('form.document_title', { fund: f.fund }),
    language: l,
    at: f.at,
    header: {
      first: tr('form.issued', { date: day(f.at, l) }),
      next: tr('form.running', { reference: f.reference }),
    },
    footer: [text('ui.footer.legal', l), text('demo.banner', l)],
    pageLabel: (n, total) => tr('form.page', { n, total }),
    blocks,
  }
}

/** The form of the order now: its bytes, its pages and its version. */
export async function renderForm(
  db: Database | Tx,
  sub: Subscription,
  locale: Locale,
  at: Date,
  declared: Declared,
  signed: FormFacts['signed'] = [],
): Promise<{ bytes: Uint8Array; pages: number; version: string; title: string } | null> {
  const facts = await formFacts(db, sub, locale, at, declared, signed)
  if (!facts) return null
  const doc = formDocument(facts)
  const { bytes, pages } = await renderPdf(doc)
  return {
    bytes,
    pages,
    version: formVersion(sub, declared, facts.holder, locale),
    title: doc.title,
  }
}

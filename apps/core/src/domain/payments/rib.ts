import { type MessageKey, t as text } from '@1vest/i18n'
import { and, desc, eq, ne } from 'drizzle-orm'
import { authorize } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Block, type PageDocument, renderPdf } from '../documents/pdf'
import { notFound, type Outcome, ok } from '../outcome'
import type { Writer } from '../write'

/**
 * « Télécharger le RIB » of an order (#1264, D0 v107 `RibPdf-souscription`, #478): the bank
 * details of the transfer it awaits, as INV-57 shows them, on one A4 page. The IBAN is the
 * order's own, visibly fictitious (rule 9), the BIC and the bank are the demo's; a warning says
 * to send nothing. It exists only while a transfer is awaited: none once paid, none for a debit.
 */
export const DEMO_BIC = 'DEMOFRPPXXX'

export type RibFacts = {
  locale: 'fr' | 'en'
  holder: string
  fund: string
  /** The beneficiary as INV-57 names it: the fund's legal form, then its name. */
  beneficiary: string
  iban: string
  reference: string
  orderReference: string
  amount: number
  /** A payment already came in: the amount is what remains. */
  rest: boolean
  signedAt: Date | null
  at: Date
}

const PARIS = 'Europe/Paris'
const intl = (l: 'fr' | 'en') => (l === 'fr' ? 'fr-FR' : 'en-GB')
const day = (d: Date, l: 'fr' | 'en') =>
  new Intl.DateTimeFormat(intl(l), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: PARIS,
  }).format(d)
const euros = (cents: number, l: 'fr' | 'en') =>
  new Intl.NumberFormat(intl(l), { style: 'currency', currency: 'EUR' }).format(cents / 100)
const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))
/** « FR00 0000 0000 0000 … »: by four, as the screen groups it. */
export const groupedIban = (iban: string) =>
  iban
    .replace(/\s+/g, '')
    .replace(/(.{4})(?=.)/g, '$1 ')
    .trim()

export function ribDocument(f: RibFacts): PageDocument {
  const l = f.locale
  const tr = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(text(key, l), values)
  const colon = l === 'fr' ? '\u00a0: ' : ': '
  const blocks: Block[] = [
    { kind: 'mark' },
    { kind: 'title', text: tr('rib.title') },
    { kind: 'text', runs: [{ text: tr('rib.operation', { fund: f.fund }) }] },
    { kind: 'note', text: tr('rib.issued', { date: day(f.at, l) }) },
    { kind: 'heading', text: tr('rib.beneficiary') },
    { kind: 'banner', tone: 'warning', title: tr('rib.fake.title'), text: tr('rib.fake') },
    {
      kind: 'box',
      paragraphs: [
        [{ text: `${tr('rib.holder')}${colon}` }, { text: f.beneficiary, bold: true }],
        [{ text: `${tr('rib.iban')}${colon}` }, { text: groupedIban(f.iban), bold: true }],
        [{ text: `${tr('rib.bic')}${colon}` }, { text: DEMO_BIC, bold: true }],
        [{ text: `${tr('rib.bank')}${colon}` }, { text: tr('rib.bank.name') }],
      ],
    },
    { kind: 'heading', text: tr('rib.reference') },
    { kind: 'text', runs: [{ text: f.reference, bold: true }] },
    { kind: 'text', runs: [{ text: tr('rib.reference.why') }] },
    { kind: 'heading', text: tr('rib.amount') },
    {
      kind: 'pairs',
      rows: [
        {
          label: tr(f.rest ? 'rib.amount.rest' : 'rib.amount.due'),
          value: [{ text: euros(f.amount, l), bold: true }],
        },
        ...(f.signedAt ? [{ label: tr('rib.signed'), value: [{ text: day(f.signedAt, l) }] }] : []),
      ],
    },
    { kind: 'heading', text: tr('rib.how') },
    { kind: 'text', runs: [{ text: tr('rib.how.account') }] },
    { kind: 'text', runs: [{ text: tr('rib.how.fraud') }] },
  ]
  return {
    title: tr('rib.document_title', { reference: f.orderReference }),
    language: l,
    at: f.at,
    header: {
      first: tr('rib.head', { holder: f.holder }),
      next: tr('rib.running', { reference: f.orderReference }),
    },
    footer: [tr('rib.foot', { date: day(f.at, l) }), text('demo.banner', l)],
    pageLabel: (n, total) => tr('rib.page', { n, total }),
    blocks,
  }
}

/** A transfer of the order that came and is kept: received, matched, or a part to check. */
const CAME = new Set(['received', 'matched', 'mismatch'])

/**
 * Whether the RIB asks for the rest: another transfer of the order already came and was not sent
 * back (a first part stays `mismatch` until checked), so this one completes it (« Reste à
 * régler »), else the whole amount.
 */
export const isRest = (incoming: { id: string; status: string }[], paymentId: string) =>
  incoming.some((p) => p.id !== paymentId && CAME.has(p.status))

/**
 * The file name as a header may carry it: the builders' text (`rib.filename`, editable in the
 * CMS) keeps only letters, digits, dots and hyphens, never a quote nor a line break.
 */
export const plainName = (name: string) => {
  const plain = name.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '')
  return plain.endsWith('.pdf') ? plain : `${plain || 'rib'}.pdf`
}

/** The RIB of the order's awaited transfer, for whoever reads the order: its bytes and name. */
export async function ribPdf(
  db: Database,
  w: Writer,
  subscriptionId: string,
): Promise<Outcome<{ bytes: Uint8Array; filename: string }>> {
  const facts = await ribFacts(db, w, subscriptionId)
  if (!facts.ok) return facts
  const { filename, ...f } = facts.value
  const { bytes } = await renderPdf(ribDocument(f))
  return ok({ bytes, filename })
}

/** What the RIB says, read for whoever reads the order; none once no transfer is awaited. */
export async function ribFacts(
  db: Database,
  w: Writer,
  subscriptionId: string,
): Promise<Outcome<RibFacts & { filename: string }>> {
  const decision = await authorize(db, w.rights, 'subscription.read', {
    kind: 'subscription',
    id: subscriptionId,
  })
  if (!decision.allowed) return notFound()
  const [row] = await db
    .select({
      sub: t.subscription,
      fund: t.fund.name,
      legalForm: t.fund.legalForm,
      first: t.person.firstNames,
      last: t.person.lastName,
      legal: t.organisation.legalName,
    })
    .from(t.subscription)
    .innerJoin(t.fund, eq(t.fund.id, t.subscription.fundId))
    .leftJoin(t.holder, eq(t.holder.id, t.subscription.holderId))
    .leftJoin(t.person, eq(t.person.id, t.holder.personId))
    .leftJoin(t.organisation, eq(t.organisation.id, t.holder.organisationId))
    .where(eq(t.subscription.id, subscriptionId))
  if (!row) return notFound()
  const incoming = await db
    .select()
    .from(t.payment)
    .where(
      and(
        eq(t.payment.subscriptionId, subscriptionId),
        eq(t.payment.direction, 'incoming'),
        ne(t.payment.status, 'cancelled'),
      ),
    )
    .orderBy(desc(t.payment.createdAt))
  // Only a transfer still awaited has bank details to send (D0 v107: « Il n'existe que tant que
  // le paiement est attendu »).
  const pay = incoming.find((p) => p.status === 'expected')
  if (!pay || pay.method !== 'transfer' || !pay.dedicatedIban) return notFound()
  const [user] = await db
    .select({ locale: t.appUser.locale })
    .from(t.appUser)
    .where(eq(t.appUser.id, w.rights.userId))
  const locale = user?.locale === 'en' ? 'en' : 'fr'
  const holder = row.legal ?? [row.first, row.last].filter(Boolean).join(' ')
  return ok({
    locale,
    holder,
    fund: row.fund,
    beneficiary: [row.legalForm.split(' ')[0], row.fund].filter(Boolean).join(' '),
    iban: pay.dedicatedIban,
    reference: pay.reference,
    orderReference: row.sub.reference,
    amount: pay.expectedAmount,
    rest: isRest(incoming, pay.id),
    signedAt: row.sub.signedAt,
    at: w.now,
    filename: plainName(fill(text('rib.filename', locale), { reference: row.sub.reference })),
  })
}

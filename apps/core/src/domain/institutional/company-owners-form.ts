import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { inArray } from 'drizzle-orm'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Block, type PageDocument, renderPdf } from '../documents/pdf'
import type { Tx } from '../write'
import { entityPersons } from './entity-persons'

/**
 * The beneficial owners' declaration a firm's company's representative signs with its file (D1
 * (suite) v64 3, #1247): the company, each beneficial owner with the share the rules give and its
 * basis, the certification, and the signature once given. Generated from the file, never stored
 * before its signature, as INV-65's form (`entity-tax-form.ts`).
 */

const PARIS = 'Europe/Paris'
const intl = (l: Locale) => (l === 'fr' ? 'fr-FR' : 'en-GB')
const day = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intl(l), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: PARIS,
  }).format(d)
const time = (d: Date, l: Locale) =>
  new Intl.DateTimeFormat(intl(l), { hour: '2-digit', minute: '2-digit', timeZone: PARIS }).format(
    d,
  )
const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

export type DeclaredOwner = {
  personId: string
  name: string
  shareBp: number | null
  basis: 'capital' | 'votes' | 'legal_representative'
}

/** The file's beneficial owners, by share, as INV-64's cards name them. */
export async function ownersDeclaration(
  db: Database | Tx,
  holderId: string,
  now: Date,
): Promise<DeclaredOwner[]> {
  const { persons } = await entityPersons(db, holderId, now)
  const owners = persons.filter((p) => p.owner)
  if (!owners.length) return []
  const named = await db
    .select({ id: t.person.id, first: t.person.firstNames, last: t.person.lastName })
    .from(t.person)
    .where(
      inArray(
        t.person.id,
        owners.map((o) => o.personId),
      ),
    )
  return owners.map((o) => {
    const p = named.find((n) => n.id === o.personId)
    return {
      personId: o.personId,
      name: [p?.first, p?.last].filter(Boolean).join(' '),
      shareBp: o.owner?.shareBp ?? null,
      basis: o.owner?.basis ?? 'capital',
    }
  })
}

export type OwnersFormInput = {
  entity: string
  owners: DeclaredOwner[]
  locale: Locale
  at: Date
  signed: { name: string; at: Date; role?: 'legal_representative' | 'authorised_signatory' } | null
}

export function ownersDocument(f: OwnersFormInput): PageDocument {
  const l = f.locale
  const tr = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(text(key, l), values)
  const share = (bp: number | null) =>
    bp === null
      ? '—'
      : `${new Intl.NumberFormat(intl(l), { maximumFractionDigits: 2 }).format(bp / 100)} %`
  const blocks: Block[] = [
    { kind: 'title', text: tr('form.owners.title') },
    { kind: 'text', runs: [{ text: tr('form.owners.subtitle', { entity: f.entity }) }] },
    { kind: 'heading', text: tr('form.owners.list') },
    f.owners.length
      ? {
          kind: 'table',
          columns: [
            { label: tr('form.owners.name'), width: 266 },
            { label: tr('form.owners.share'), width: 150 },
            { label: tr('form.owners.basis'), width: 250 },
          ],
          rows: f.owners.map((o) => [
            { text: o.name },
            { text: o.basis === 'legal_representative' ? '—' : share(o.shareBp) },
            { text: tr(`form.owners.basis.${o.basis}` as MessageKey) },
          ]),
        }
      : { kind: 'text', runs: [{ text: tr('form.owners.none') }] },
    { kind: 'heading', text: tr('form.owners.certification') },
    { kind: 'box', paragraphs: [[{ text: tr('form.owners.certification.text') }]] },
    { kind: 'heading', text: tr('form.owners.signature') },
    {
      kind: 'text',
      runs: [
        {
          text: f.signed
            ? tr('form.owners.signature.done', {
                name: f.signed.name,
                capacity: tr(`form.owners.capacity.${f.signed.role ?? 'legal_representative'}`),
                date: day(f.signed.at, l),
                time: time(f.signed.at, l),
              })
            : tr('form.owners.signature.pending'),
        },
      ],
    },
  ]
  return {
    title: tr('form.owners.document_title', { entity: f.entity }),
    language: l,
    at: f.at,
    header: {
      first: tr('form.tax.issued', { date: day(f.at, l) }),
      next: tr('form.owners.running', { entity: f.entity }),
    },
    footer: [text('ui.footer.legal', l), text('demo.banner', l)],
    pageLabel: (n, total) => tr('form.page', { n, total }),
    blocks,
  }
}

export async function renderOwnersDeclaration(f: OwnersFormInput) {
  const doc = ownersDocument(f)
  const { bytes, pages } = await renderPdf(doc)
  return { bytes, pages, title: doc.title }
}

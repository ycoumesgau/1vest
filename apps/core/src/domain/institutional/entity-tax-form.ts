import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { type Block, type PageDocument, type Run, renderPdf } from '../documents/pdf'
import type { EntityTax } from './entity-tax'
import type { NoTin } from './entity-tax-rules'

/**
 * The form INV-65 prepares from the answers (« Un seul formulaire pour les deux échanges
 * d'informations fiscales. Il se prépare à partir de vos réponses. »): the entity's residences and
 * numbers, that it is not American, its status (and GIIN), the persons who control a passive
 * entity, the certification, and the signature once given. Generated, never stored before its
 * signature, as the subscription form (`signing/form.ts`).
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

export type TaxFormInput = {
  entity: string
  view: Pick<EntityTax, 'residences' | 'answers' | 'taxStatus' | 'controlling'>
  locale: Locale
  at: Date
  signed: { name: string; at: Date } | null
}

export function taxFormDocument(f: TaxFormInput): PageDocument {
  const l = f.locale
  const tr = (key: MessageKey, values: Record<string, string | number> = {}) =>
    fill(text(key, l), values)
  const country = (iso: string | null | undefined) =>
    iso ? (new Intl.DisplayNames([l], { type: 'region' }).of(iso) ?? iso) : '—'
  const number = (r: { tin?: string; noTin?: NoTin }): Run[] =>
    r.tin
      ? [{ text: r.tin, bold: true }]
      : r.noTin
        ? [
            {
              text:
                tr(`form.tax.no_tin.${r.noTin.reason}` as MessageKey) +
                (r.noTin.text ? ` ${tr('form.tax.no_tin.why', { text: r.noTin.text })}` : ''),
            },
          ]
        : [{ text: '—' }]
  const { answers, taxStatus } = f.view
  const blocks: Block[] = [
    { kind: 'title', text: tr('form.tax.title') },
    { kind: 'text', runs: [{ text: tr('form.tax.subtitle', { entity: f.entity }) }] },
    { kind: 'heading', text: tr('form.tax.residence') },
    {
      kind: 'pairs',
      rows: f.view.residences.map((r) => ({ label: country(r.country), value: number(r) })),
    },
    { kind: 'heading', text: tr('form.tax.status') },
    {
      kind: 'pairs',
      labelWidth: 190,
      rows: [
        { label: tr('form.tax.us'), value: [{ text: tr('form.tax.us.no') }] },
        {
          label: tr('form.tax.status.label'),
          value: [
            {
              text: taxStatus ? tr(`form.tax.status.${taxStatus}` as MessageKey) : '—',
              bold: true,
            },
          ],
        },
        ...(taxStatus === 'financial_institution'
          ? [{ label: tr('form.tax.giin'), value: [{ text: answers.giin ?? '—' }] }]
          : []),
      ],
    },
  ]
  if (taxStatus === 'passive_nfe' && f.view.controlling.state === 'list') {
    blocks.push(
      { kind: 'heading', text: tr('form.tax.controlling') },
      {
        kind: 'table',
        columns: [
          { label: tr('form.tax.controlling.name'), width: 236 },
          { label: tr('form.tax.controlling.country'), width: 170 },
          { label: tr('form.tax.controlling.number'), width: 260 },
        ],
        rows: f.view.controlling.persons.map((p) => {
          const given = answers.controlling?.find((c) => c.personId === p.personId) ?? {}
          return [
            { text: p.name },
            { text: country(p.country) },
            {
              text: number(given)
                .map((r) => r.text)
                .join(''),
            },
          ]
        }),
      },
    )
  }
  blocks.push(
    { kind: 'heading', text: tr('form.tax.certification') },
    { kind: 'box', paragraphs: [[{ text: tr('form.tax.certification.text') }]] },
    { kind: 'heading', text: tr('form.tax.signature') },
    {
      kind: 'text',
      runs: [
        {
          text: f.signed
            ? tr('form.tax.signature.done', {
                name: f.signed.name,
                date: day(f.signed.at, l),
                time: time(f.signed.at, l),
              })
            : tr('form.tax.signature.pending'),
        },
      ],
    },
  )
  return {
    title: tr('form.tax.document_title', { entity: f.entity }),
    language: l,
    at: f.at,
    header: {
      first: tr('form.tax.issued', { date: day(f.at, l) }),
      next: tr('form.tax.running', { entity: f.entity }),
    },
    footer: [text('ui.footer.legal', l), text('demo.banner', l)],
    pageLabel: (n, total) => tr('form.page', { n, total }),
    blocks,
  }
}

export async function renderTaxForm(f: TaxFormInput) {
  const doc = taxFormDocument(f)
  const { bytes, pages } = await renderPdf(doc)
  return { bytes, pages, title: doc.title }
}

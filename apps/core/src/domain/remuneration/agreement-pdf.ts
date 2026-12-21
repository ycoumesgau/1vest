import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import type { Block, PageDocument, Run, TableCell } from '../documents/pdf'
import { intlLocale, isoDay, unbroken } from '../suitability/statement'
import type { FirmParty } from './pdf'

/**
 * The distribution agreement as a PDF (D2 v174): signed, as PAR-51 downloads it (boards
 * `PAR-51-convention-1` to `-3`), or the model a firm reads before signing at PAR-03 step 3
 * (`PAR-03-convention-1`, `-3`: « MODÈLE » across the pages, the annex set at acceptance, the
 * signatures still to give). 1vest's identifiers stay PAR-53's placeholders; the firm's are the
 * seed's visibly fictitious ones. No 1vest employee is named: « La direction de la
 * distribution » countersigns.
 */
export type AgreementClass = {
  fundName: string
  classCode: string
  isin: string | null
  /** The yearly retrocession, in basis points; null: « Aucune ». */
  retrocessionBp: number | null
  /** The cap on entry fees, in basis points; null while the fund publishes none. */
  entryFeeCapBp: number | null
}

export type AgreementFacts = {
  locale: Locale
  firm: FirmParty
  /** Who signs for the firm: its head, and the word for the role (« présidente »). */
  representative: { name: string; title: string } | null
} & (
  | {
      form: 'signed'
      /** « CD-HEL-2026 ». */
      reference: string
      version: number
      signedOn: string
      startsOn: string
      endsOn: string | null
      status: 'draft' | 'in_force' | 'suspended' | 'ended'
      /** The classes the agreement opens, then the closed ones whose retrocession is kept. */
      open: AgreementClass[]
      closed: AgreementClass[]
      /** The versions before this one, the first first. */
      earlier: { version: number; signedOn: string }[]
      /** A fictitious fingerprint, shown as « 7c41 9e0b … 52d8 ». */
      fingerprint: string
    }
  | { form: 'model'; year: number }
)

/** Widths in px of the 666 px page. */
const OPEN = { name: 300, isin: 120, rate: 126, cap: 120 }
const CLOSED = { name: 416, rate: 250 }

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

function words(l: Locale) {
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const pct = (bp: number) =>
    new Intl.NumberFormat(intlLocale(l), {
      style: 'percent',
      minimumFractionDigits: bp % 100 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(bp / 10_000)
  return { tr, pct }
}

/** « trois ans » when the term runs whole years to the day before, else null. */
function termOf(startsOn: string, endsOn: string, tr: (k: string) => string) {
  const start = new Date(`${startsOn}T00:00:00Z`)
  for (let years = 1; years <= 5; years++) {
    const end = new Date(start)
    end.setUTCFullYear(end.getUTCFullYear() + years)
    end.setUTCDate(end.getUTCDate() - 1)
    if (end.toISOString().slice(0, 10) === endsOn) return tr(`partner.agreement.pdf.years.${years}`)
  }
  return null
}

/** « 7c41 9e0b … 52d8 ». */
const shortHash = (hex: string) => `${hex.slice(0, 4)} ${hex.slice(4, 8)} … ${hex.slice(-4)}`

/** The two parties, side by side under « Entre » and « Et ». */
function parties(f: AgreementFacts): Block {
  const { tr } = words(f.locale)
  const firm = f.firm
  // « SAS · conseiller en investissements financiers », or alone: « Conseiller en … ».
  const plain = firm.regulatedStatus?.replace(/\s*\([^)]*\)\s*$/, '') ?? null
  const status =
    plain && firm.legalForm
      ? plain.replace(/^./, (c) => c.toLocaleLowerCase(intlLocale(f.locale)))
      : plain
  const siren = firm.registrationNumber?.replace(/\s+/g, '') ?? null
  const by = f.representative
    ? tr(
        f.form === 'model'
          ? 'partner.agreement.pdf.firm.by.model'
          : 'partner.agreement.pdf.firm.by',
        {
          name: f.representative.name,
          title: f.representative.title,
        },
      )
    : null
  const sirenLine = siren
    ? tr('partner.agreement.pdf.firm.siren', {
        siren: unbroken(siren.replace(/(\d{3})(?=\d)/g, '$1 ')),
      })
    : null
  const line = (s: string | null): Run[] | null => (s ? [{ text: s }] : null)
  const firmLines = [
    [{ text: firm.name, bold: true }],
    status && firm.regulatoryNumber
      ? line(
          tr(
            firm.legalForm
              ? 'partner.agreement.pdf.firm.status'
              : 'partner.agreement.pdf.firm.status.noform',
            {
              form: firm.legalForm ?? '',
              status,
              orias: unbroken(firm.regulatoryNumber),
            },
          ),
        )
      : null,
    firm.address ? line(tr('partner.agreement.pdf.firm.address', { address: firm.address })) : null,
    line([sirenLine, by].filter(Boolean).join(' · ') || null),
    line(tr('partner.agreement.pdf.firm.as')),
  ].filter((p): p is Run[] => p !== null)
  return {
    kind: 'columns',
    columns: [
      {
        label: tr('partner.agreement.pdf.between'),
        paragraphs: [
          [{ text: tr('partner.pay.pdf.statement.issuer'), bold: true }],
          [{ text: tr('partner.agreement.pdf.onevest.status') }],
          [{ text: tr('partner.agreement.pdf.onevest.address') }],
          [{ text: tr('partner.agreement.pdf.onevest.ids') }],
          [{ text: tr('partner.agreement.pdf.onevest.as') }],
        ],
      },
      { label: tr('partner.agreement.pdf.and'), paragraphs: firmLines },
    ],
  }
}

/** An article: its heading, then its paragraph or its list. */
const article = (heading: string, body: string | string[], breakBefore = false): Block[] => [
  { kind: 'heading', text: heading, ...(breakBefore ? { breakBefore } : {}) },
  typeof body === 'string'
    ? { kind: 'text', runs: [{ text: body }] }
    : { kind: 'bullets', items: body },
]

export function agreementDocument(f: AgreementFacts): PageDocument {
  const l = f.locale
  const { tr, pct } = words(l)
  const signed = f.form === 'signed' ? f : null
  const year = f.form === 'model' ? f.year : 0
  const lead = signed
    ? signed.endsOn
      ? (() => {
          const term = termOf(signed.startsOn, signed.endsOn, tr)
          const dates = { from: isoDay(signed.startsOn), to: isoDay(signed.endsOn) }
          return term
            ? tr('partner.agreement.pdf.lead.term', { term, ...dates })
            : tr('partner.agreement.pdf.lead.dates', dates)
        })()
      : tr('partner.agreement.pdf.lead.open', { from: isoDay(signed.startsOn) })
    : tr('partner.agreement.pdf.lead.model')
  const term = signed
    ? signed.endsOn
      ? tr('partner.agreement.pdf.a9.dates', {
          from: isoDay(signed.startsOn),
          to: isoDay(signed.endsOn),
        })
      : tr('partner.agreement.pdf.a9.open', { from: isoDay(signed.startsOn) })
    : tr('partner.agreement.pdf.a9.model')

  const row = (c: AgreementClass): TableCell[] => [
    { text: tr('partner.agreement.pdf.annex.class', { fund: c.fundName, code: c.classCode }) },
    { text: c.isin ?? '—' },
    {
      text:
        c.retrocessionBp === null
          ? tr('partner.agreement.pdf.annex.none')
          : tr('partner.agreement.pdf.annex.rate', {
              rate: pct(c.retrocessionBp),
              bp: c.retrocessionBp,
            }),
    },
    {
      text:
        c.entryFeeCapBp === null
          ? tr('partner.agreement.pdf.annex.unpublished')
          : pct(c.entryFeeCapBp),
    },
  ]
  const annex: Block[] = signed
    ? [
        { kind: 'text', runs: [{ text: tr('partner.agreement.pdf.annex.lead') }] },
        {
          kind: 'table',
          columns: [
            { label: tr('partner.agreement.pdf.annex.col.class'), width: OPEN.name },
            { label: tr('partner.agreement.pdf.annex.col.isin'), width: OPEN.isin },
            { label: tr('partner.agreement.pdf.annex.col.rate'), width: OPEN.rate, align: 'right' },
            { label: tr('partner.agreement.pdf.annex.col.cap'), width: OPEN.cap, align: 'right' },
          ],
          rows: signed.open.map(row),
        },
        ...(signed.closed.length > 0
          ? ([
              {
                kind: 'text',
                runs: [{ text: tr('partner.agreement.pdf.annex.closed') }],
                keepWithNext: true,
              },
              {
                kind: 'table',
                columns: [
                  { label: tr('partner.agreement.pdf.annex.col.class'), width: CLOSED.name },
                  {
                    label: tr('partner.agreement.pdf.annex.col.held'),
                    width: CLOSED.rate,
                    align: 'right',
                  },
                ],
                rows: signed.closed.map((c) => {
                  const [name, , rate] = row(c)
                  return [name as TableCell, rate as TableCell]
                }),
              },
            ] satisfies Block[])
          : []),
      ]
    : // The model's table has its header and no class yet (`PAR-03-convention-3`).
      [
        {
          kind: 'table',
          columns: [
            { label: tr('partner.agreement.pdf.annex.col.class'), width: OPEN.name },
            { label: tr('partner.agreement.pdf.annex.col.isin'), width: OPEN.isin },
            { label: tr('partner.agreement.pdf.annex.col.rate'), width: OPEN.rate, align: 'right' },
            { label: tr('partner.agreement.pdf.annex.col.cap'), width: OPEN.cap, align: 'right' },
          ],
          rows: [],
        },
        { kind: 'text', runs: [{ text: tr('partner.agreement.pdf.annex.model') }] },
      ]

  const firmName = f.firm.name
  const who = f.representative ? `${f.representative.name}, ${f.representative.title}` : firmName
  const signatures: Block = {
    kind: 'columns',
    ...(signed ? {} : { dashed: true }),
    columns: [
      {
        label: tr('partner.agreement.pdf.sig.for', { name: firmName }),
        paragraphs: [
          [{ text: who }],
          [
            {
              text: signed
                ? tr('partner.agreement.pdf.sig.firm', { date: isoDay(signed.signedOn) })
                : tr('partner.agreement.pdf.sig.firm.model'),
            },
          ],
        ],
      },
      {
        label: tr('partner.agreement.pdf.sig.for', {
          name: tr('partner.pay.pdf.statement.issuer'),
        }),
        paragraphs: [
          [{ text: tr('partner.agreement.pdf.sig.onevest') }],
          [
            {
              text: signed
                ? tr('partner.agreement.pdf.sig.counter', { date: isoDay(signed.signedOn) })
                : tr('partner.agreement.pdf.sig.counter.model'),
            },
          ],
        ],
      },
    ],
  }
  const after: Block[] = signed
    ? [
        {
          kind: 'text',
          runs: [
            {
              text: tr('partner.agreement.pdf.fingerprint', {
                hash: shortHash(signed.fingerprint),
              }),
            },
          ],
        },
        {
          kind: 'text',
          runs: [
            {
              text:
                signed.earlier.length === 0
                  ? tr('partner.agreement.pdf.amendments.none')
                  : tr('partner.agreement.pdf.amendments', {
                      list: new Intl.ListFormat(intlLocale(l), { type: 'conjunction' }).format(
                        signed.earlier.map((e) =>
                          e.version === 1
                            ? tr('partner.agreement.pdf.amendments.first', {
                                date: isoDay(e.signedOn),
                              })
                            : tr('partner.agreement.pdf.amendments.item', {
                                n: e.version - 1,
                                date: isoDay(e.signedOn),
                              }),
                        ),
                      ),
                    }),
            },
          ],
        },
      ]
    : [{ kind: 'text', runs: [{ text: tr('partner.agreement.pdf.model.after') }] }]

  const blocks: Block[] = [
    { kind: 'title', text: tr('partner.agreement.pdf.title') },
    { kind: 'text', runs: [{ text: lead }] },
    parties(f),
    ...article(tr('partner.agreement.pdf.a1'), tr('partner.agreement.pdf.a1.text')),
    ...article(tr('partner.agreement.pdf.a2'), tr('partner.agreement.pdf.a2.text')),
    ...article(
      tr('partner.agreement.pdf.a3'),
      [1, 2, 3, 4, 5].map((n) => tr(`partner.agreement.pdf.a3.${n}`)),
    ),
    ...article(tr('partner.agreement.pdf.a4'), tr('partner.agreement.pdf.a4.text')),
    ...article(
      tr('partner.agreement.pdf.a5'),
      [1, 2, 3, 4].map((n) => tr(`partner.agreement.pdf.a5.${n}`)),
    ),
    ...article(tr('partner.agreement.pdf.a6'), tr('partner.agreement.pdf.a6.text')),
    ...article(tr('partner.agreement.pdf.a7'), tr('partner.agreement.pdf.a7.text')),
    ...article(tr('partner.agreement.pdf.a8'), tr('partner.agreement.pdf.a8.text')),
    ...article(tr('partner.agreement.pdf.a9'), `${term} ${tr('partner.agreement.pdf.a9.text')}`),
    ...article(tr('partner.agreement.pdf.a10'), tr('partner.agreement.pdf.a10.text')),
    ...article(tr('partner.agreement.pdf.a11'), tr('partner.agreement.pdf.a11.text')),
    // The annex opens its page under a title of its own, as the agreement's (D2 v174, page 3).
    { kind: 'title', text: tr('partner.agreement.pdf.annex'), breakBefore: true },
    ...annex,
    { kind: 'heading', text: tr('partner.agreement.pdf.signatures') },
    signatures,
    ...after,
  ]
  const header = signed
    ? `${
        signed.version > 1
          ? tr('partner.agreement.pdf.number.amendment', {
              number: signed.reference,
              amendment: signed.version - 1,
            })
          : tr('partner.agreement.pdf.number', {
              number: signed.reference,
              version: signed.version,
            })
      }\n${tr('partner.agreement.pdf.signed', {
        date: isoDay(signed.signedOn),
        status: tr(`partner.agreement.pdf.status.${signed.status}`),
      })}`
    : `${tr('partner.agreement.pdf.model', { year })}\n${tr('partner.agreement.pdf.model.read')}`
  return {
    title: tr('partner.agreement.pdf.title'),
    language: l,
    at: new Date(`${signed ? signed.signedOn : `${year}-01-01`}T08:00:00Z`),
    header: { first: header, next: header },
    footer: [
      signed
        ? tr('partner.agreement.pdf.footer', {
            number: signed.reference,
            version: signed.version,
            firm: firmName,
          })
        : tr('partner.agreement.pdf.footer.model', { year }),
      text('demo.banner', l),
    ],
    pageLabel: (n, total) => tr('partner.pay.pdf.page', { n, total }),
    ...(signed ? {} : { watermark: tr('partner.agreement.pdf.watermark') }),
    blocks,
  }
}

/** `Convention-distribution-CD-HEL-2026-v1.pdf`, `Convention-distribution-modele-2026.pdf`. */
export const agreementFileName = (f: AgreementFacts) =>
  f.form === 'signed'
    ? `${text('partner.agreement.pdf.file', f.locale)}-${f.reference}-v${f.version}.pdf`
    : `${text('partner.agreement.pdf.file.model', f.locale)}-${f.year}.pdf`

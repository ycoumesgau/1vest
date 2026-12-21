import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import type { AttestationContent, AttestationServices } from '../db/schema'
import type { Block, PageDocument, TableCell } from '../documents/pdf'
import { type FirmParty, parties } from '../remuneration/pdf'
import { intlLocale, isoDay } from '../suitability/statement'

/**
 * PAR-62's two PDFs (D2 v148 `PAR-62-attestation`, `PAR-62-liste`): the attestation as the head
 * signs it, its counts computed from the reviews; then the joined list, one line per subscriber,
 * grouped by household in the order of names. Before the signature, both read the draft as it
 * stands, marked « Aperçu ». 1vest's identifiers stay the design's placeholders.
 */
export type AttestationFacts = {
  locale: Locale
  firm: FirmParty
  /** « ATT-2026-HEL ». */
  number: string
  year: number
  version: number
  /** When it was signed, and the masked address its code went to; null for a preview. */
  signed: { at: string; to: string } | null
  signedBy: string
  gender: 'f' | 'm'
  services: AttestationServices
  /** A correction: what it replaces and why. */
  correction: { reason: string; replaces: number; replacesOn: string } | null
  content: AttestationContent
  part: 'all' | 'list'
  /** The joined list's pages (« 1 page »), counted from its own rendering. */
  listPages?: number
}

/** Widths in px of the 666 px page. */
const LIST = { who: 196, as: 84, outcome: 150, on: 70, channel: 76, report: 90 }

/** By the language's rule: in French 0 and 1 are singular. */
const pluralForm = (count: number, l: Locale) =>
  new Intl.PluralRules(intlLocale(l)).select(count) === 'one' ? 'one' : 'many'

const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

/** « d'Hélianthe Patrimoine », « de Cabinet Alcyon »: French elides before a vowel or an h. */
const ofName = (name: string, l: Locale) =>
  l === 'fr' ? (/^[aeiouyhàâéèêëîïôöûüœ]/i.test(name) ? `d'${name}` : `de ${name}`) : name

/** « 28/11/2026 », « 16:42 », in Paris. */
const parisParts = (iso: string, l: Locale) => {
  const at = new Date(iso)
  const date = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(at)
  const time = new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(at)
  return { date, time }
}

export function attestationDocument(f: AttestationFacts): PageDocument {
  const l = f.locale
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const n = (count: number, key: string) => tr(`${key}.${pluralForm(count, l)}`, { count })
  const c = f.content
  const signed = f.signed ? parisParts(f.signed.at, l) : null
  const stamp = signed
    ? tr('partner.attest.pdf.version.signed', { version: f.version, date: signed.date })
    : tr('partner.attest.pdf.version.preview', { version: f.version })

  // ---------- The joined list ----------
  const outcome = (o: string) =>
    o ? tr(`partner.attest.outcome.${o}`) : tr('partner.attest.outcome.none')
  const households = [...c.list].sort((a, b) =>
    a.sortName.localeCompare(b.sortName, intlLocale(l), { sensitivity: 'base' }),
  )
  const rows: TableCell[][] = []
  for (const h of households) {
    if (h.grouped) {
      rows.push([
        { text: h.name, note: n(h.lines.length, 'partner.attest.pdf.subscribers'), bold: true },
        { text: '' },
        { text: '' },
        { text: '' },
        { text: '' },
        { text: '' },
      ])
    }
    for (const line of h.lines) {
      rows.push([
        // A member under its household's heading, indented; a household of one, in bold.
        h.grouped ? { text: line.name, indent: 14 } : { text: line.name, bold: true },
        {
          text: tr(line.company ? 'partner.attest.pdf.as.company' : 'partner.attest.pdf.as.own'),
        },
        {
          // A client who left during the year, with no review: his departure (D2 v149 state 14).
          text:
            !line.outcome && h.left
              ? tr('partner.attest.left', { date: isoDay(h.left) })
              : outcome(line.outcome),
        },
        { text: line.reviewedOn ? isoDay(line.reviewedOn) : '—' },
        { text: line.channel ? tr(`partner.attest.channel.label.${line.channel}`) : '—' },
        { text: line.report ? tr('partner.attest.pdf.report.kept') : '—' },
      ])
    }
  }
  const lines = c.list.reduce((sum, h) => sum + h.lines.length, 0)
  const listBlocks: Block[] = [
    { kind: 'title', text: tr('partner.attest.pdf.list.title'), breakBefore: f.part === 'all' },
    {
      kind: 'text',
      runs: [
        {
          text: tr('partner.attest.pdf.list.lead', {
            firm: f.firm.name,
            year: f.year,
            households: n(c.households, 'partner.attest.recap.count'),
            subscribers: n(lines, 'partner.attest.pdf.subscribers'),
          }),
        },
      ],
    },
    {
      kind: 'table',
      columns: [
        { label: tr('partner.attest.pdf.column.who'), width: LIST.who },
        { label: tr('partner.attest.pdf.column.as'), width: LIST.as },
        { label: tr('partner.attest.pdf.column.outcome'), width: LIST.outcome },
        { label: tr('partner.attest.pdf.column.on'), width: LIST.on, align: 'right' },
        { label: tr('partner.attest.pdf.column.channel'), width: LIST.channel },
        { label: tr('partner.attest.pdf.column.report'), width: LIST.report },
      ],
      rows,
    },
    {
      kind: 'pairs',
      rows: (
        [
          ['done', c.done],
          ['declined', c.declined],
          ['no_answer', c.noAnswer],
        ] as const
      ).map(([key, count]) => ({
        label: tr(`partner.attest.pdf.recap.${key}`),
        value: [{ text: n(count, 'partner.attest.recap.count') }],
      })),
    },
    { kind: 'text', runs: [{ text: tr('partner.attest.pdf.list.note') }] },
    {
      kind: 'text',
      runs: [{ text: tr('partner.attest.pdf.list.computed', { date: isoDay(c.computedOn) }) }],
    },
  ]

  // ---------- The attestation ----------
  const { onevest, firm } = parties({ locale: l, firm: f.firm })
  const services = [
    tr('partner.attest.pdf.service.review'),
    ...(f.services.statement ? [tr('partner.attest.pdf.service.statement')] : []),
    ...(f.services.range ? [tr('partner.attest.pdf.service.range')] : []),
    ...(f.services.other ? [f.services.other] : []),
  ]
  // A client who left during the year with no review is in none of the boxes (D2 v149 state 14).
  const gone = c.list.filter((h) => h.left && h.lines.every((l) => !l.outcome)).length
  const none = c.households - c.done - c.declined - c.noAnswer - gone
  const sworn = `${tr(`partner.attest.recap.sworn.${f.gender}`, {
    name: f.signedBy,
    of: ofName(f.firm.name, l),
    firm: f.firm.name,
    year: f.year,
  })}${f.correction ? ` ${tr('partner.attest.pdf.replaces', { date: isoDay(f.correction.replacesOn) })}` : ''}`
  const body: Block[] = [
    { kind: 'title', text: tr('partner.attest.pdf.title', { year: f.year }) },
    {
      kind: 'text',
      runs: [
        {
          text: tr('partner.attest.pdf.lead', {
            from: `01/01/${f.year}`,
            to: `31/12/${f.year}`,
          }),
        },
      ],
    },
    { kind: 'heading', text: tr('partner.attest.pdf.by') },
    firm,
    { kind: 'heading', text: tr('partner.attest.pdf.to') },
    {
      ...onevest,
      paragraphs: [...onevest.paragraphs, [{ text: tr('partner.attest.pdf.to.desk') }]],
    },
    { kind: 'heading', text: tr('partner.attest.pdf.recap') },
    {
      kind: 'pairs',
      rows: [
        ...(f.correction
          ? [
              {
                label: tr('partner.attest.recap.replaces'),
                value: [
                  {
                    text: tr('partner.attest.recap.replaces.value', {
                      version: f.correction.replaces,
                      date: isoDay(f.correction.replacesOn),
                    }),
                  },
                ],
              },
              {
                label: tr('partner.attest.recap.reason'),
                value: [{ text: f.correction.reason }],
              },
            ]
          : []),
        {
          label: tr('partner.attest.recap.households'),
          value: [
            {
              text: tr('partner.attest.recap.households.value', {
                households: c.households,
                clients: c.clients,
                subscribers: c.subscribers,
              }),
            },
          ],
        },
        ...(
          [
            ['done', c.done],
            ['declined', c.declined],
            ['no_answer', c.noAnswer],
          ] as const
        ).map(([key, count]) => ({
          label: tr(`partner.attest.pdf.recap.${key}`),
          value: [{ text: n(count, 'partner.attest.recap.count') }],
        })),
        {
          label: tr('partner.attest.pdf.recap.none'),
          value: [
            {
              text:
                none === 0
                  ? tr('partner.attest.pdf.recap.none.zero')
                  : n(none, 'partner.attest.recap.count'),
            },
          ],
        },
      ],
    },
    {
      kind: 'text',
      runs: [
        { text: tr('partner.attest.pdf.computed', { date: isoDay(c.computedOn), year: f.year }) },
      ],
    },
    { kind: 'heading', text: tr('partner.attest.pdf.services') },
    { kind: 'bullets', items: services },
    { kind: 'heading', text: tr('partner.attest.pdf.declaration') },
    { kind: 'box', paragraphs: [[{ text: sworn }]] },
    // « Signature » | « Pièce jointe », side by side (D2 v148 `PAR-62-attestation`, `.sig`).
    signed
      ? {
          kind: 'columns',
          columns: [
            {
              label: tr('partner.attest.pdf.signature'),
              paragraphs: [
                [
                  {
                    text: tr(`partner.attest.pdf.signed.${f.gender}`, {
                      name: f.signedBy,
                      date: signed.date,
                      time: signed.time,
                      to: f.signed?.to ?? '',
                    }),
                  },
                ],
                [
                  {
                    text: tr('partner.attest.pdf.received', {
                      date: signed.date,
                      time: signed.time,
                    }),
                  },
                ],
              ],
            },
            {
              label: tr('partner.attest.pdf.attached'),
              paragraphs: [
                [
                  {
                    text: tr('partner.attest.pdf.joined', {
                      version: f.version,
                      households: n(c.households, 'partner.attest.recap.count'),
                      subscribers: n(lines, 'partner.attest.pdf.subscribers'),
                      pages: n(f.listPages ?? 1, 'partner.attest.pdf.pages'),
                    }),
                  },
                ],
              ],
            },
          ],
        }
      : {
          kind: 'box',
          paragraphs: [
            [{ text: tr('partner.attest.pdf.signature'), bold: true }],
            [{ text: tr('partner.attest.pdf.unsigned'), bold: true }],
          ],
        },
    { kind: 'text', runs: [{ text: tr('partner.attest.pdf.kept') }] },
  ]
  const head =
    f.part === 'list'
      ? tr('partner.attest.pdf.list.header', { number: f.number })
      : tr('partner.attest.pdf.header', { number: f.number })
  return {
    title:
      f.part === 'list'
        ? tr('partner.attest.pdf.list.title')
        : tr('partner.attest.pdf.title', { year: f.year }),
    language: l,
    at: f.signed ? new Date(f.signed.at) : new Date(),
    // Two lines, as D2 draws them: the number, then the version.
    header: { first: `${head}\n${stamp}`, next: `${head}\n${stamp}` },
    footer: [text('demo.banner', l)],
    pageLabel: (page, total) => tr('partner.pay.pdf.page', { n: page, total }),
    blocks:
      f.part === 'list'
        ? listBlocks.map((b) => ({ ...b, breakBefore: false }))
        : [...body, ...listBlocks],
  }
}

/** `Attestation-2026.pdf`, `Attestation-2026-foyers.pdf`. */
export const attestationFileName = (year: number, part: 'all' | 'list', l: Locale) =>
  `${text('partner.attest.pdf.file' as MessageKey, l)}-${year}${part === 'list' ? `-${text('partner.attest.pdf.file.list' as MessageKey, l)}` : ''}.pdf`

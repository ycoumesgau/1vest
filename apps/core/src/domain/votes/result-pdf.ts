import { type Locale, type MessageKey, t as text } from '@1vest/i18n'
import { eq } from 'drizzle-orm'
import type { Rights } from '../access/authorize'
import type { Database } from '../db/client'
import * as t from '../db/schema'
import { type Block, type PageDocument, renderPdf, type TableCell } from '../documents/pdf'
import { type Outcome, ok, wrongStatus } from '../outcome'
import { intlLocale, isoDay } from '../suitability/statement'
import { type BackofficeVote, readVote } from './backoffice'

/**
 * BO-82 « Résultat en PDF » (D3 v228 `BO-82-resultat-pdf`, #1199), of the ViewPdf family (D0
 * v104): the result of a closed vote, produced by the back office from the votes recorded, for
 * internal use. Page 1 the result per resolution and the votes per entity, page 2 the full text
 * of each resolution. No mention of the assistant: no AI wrote it.
 */

const PARIS = 'Europe/Paris'
const fill = (s: string, values: Record<string, string | number>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(values[k] ?? ''))

const parisDate = (iso: string, l: Locale) =>
  new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(iso))
const parisTime = (iso: string, l: Locale) =>
  new Intl.DateTimeFormat(intlLocale(l), {
    timeZone: PARIS,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(iso))

/** A share in parts per million, as the screen writes it (« 62,5 % », "62.5%"). */
export const percent = (ppm: number, l: Locale) =>
  new Intl.NumberFormat(intlLocale(l), { style: 'percent', maximumFractionDigits: 2 }).format(
    ppm / 1_000_000,
  )

/** « Sarah Benali, middle office »: who printed it, with the role, as the ViewPdf header. */
function personOf(name: string, rights: Rights, l: Locale) {
  const role = rights.staffRoles[0]
  if (!role) return name
  const label = text(`bo.mails.role.${role}` as MessageKey, l)
  return `${name}, ${label.charAt(0).toLowerCase()}${label.slice(1)}`
}

export type VoteResultFacts = {
  vote: BackofficeVote
  locale: Locale
  person: string
  at: Date
}

/** The document of a closed vote, in the reader's language. */
export function voteResultDocument(f: VoteResultFacts): PageDocument {
  const l = f.locale
  const tr = (key: string, values: Record<string, string | number> = {}) =>
    fill(text(key as MessageKey, l), values)
  const v = f.vote
  const c = v.consultation as NonNullable<BackofficeVote['consultation']>
  const example = tr('bo.vote.pdf.example')
  const title = v.assembly
    ? tr('bo.vote.pdf.heading', { date: isoDay(v.assembly.date), fund: v.fund.name })
    : tr('bo.vote.pdf.heading.written', { fund: v.fund.name })
  const closesAt = c.closesAt ?? ''
  const weighed = c.weighedAt ?? c.openedAt ?? ''
  const read = tr('bo.vote.pdf.read', {
    opened: c.opensOn ? isoDay(c.opensOn) : '',
    closed: closesAt ? parisDate(closesAt, l) : '',
    time: closesAt ? parisTime(closesAt, l) : '',
    weighed: weighed ? parisDate(weighed, l) : '',
  })
  const choice = (k: 'for' | 'against' | 'abstain' | 'novote') => tr(`bo.vote.choice.${k}`)
  const results: TableCell[][] = v.resolutions.map((r) => {
    const x = r.result
    const half = x && !x.adopted && r.majority === 'simple' && x.for === 500_000
    return [
      { text: tr('bo.vote.resolution.title', { n: r.rank, title: r.title }) },
      { text: x ? percent(x.for, l) : '' },
      { text: x ? percent(x.against, l) : '' },
      { text: x ? percent(x.abstain, l) : '' },
      { text: x ? percent(x.novote, l) : '' },
      {
        text: tr(`bo.vote.pdf.majority.${r.majority}`),
        ...(half ? { note: tr('bo.vote.result.half') } : {}),
      },
      // D3 v228 `BO-82-resultat-pdf`: the outcome in plain text, as the page draws it.
      { text: x ? tr(x.adopted ? 'bo.vote.adopted' : 'bo.vote.rejected') : '' },
    ]
  })
  // D3 v228 7: one column per resolution; past four, they would not fit the page's width, and
  // one column holds every resolution's choice, a line each.
  const perColumn = v.resolutions.length <= 4
  const bp = (n: number) => percent(n * 100, l)
  const voterRows: TableCell[][] = v.voters.map((x) => {
    const of = (r: (typeof v.resolutions)[number]) => choice(x.choices?.[r.id] ?? 'novote')
    return [
      { text: x.name },
      x.vote
        ? {
            text: tr('bo.vote.pdf.signed', { name: x.vote.by.name, date: parisDate(x.vote.at, l) }),
          }
        : { text: tr('bo.vote.byEntity.none'), muted: true },
      { text: percent(x.weightPpm, l) },
      ...(perColumn
        ? v.resolutions.map((r) => ({ text: of(r) }))
        : [
            {
              text: v.resolutions
                .map((r) => tr('bo.vote.pdf.choice', { n: r.rank, choice: of(r) }))
                .join('\n'),
            },
          ]),
    ]
  })
  if (v.others) {
    const o = v.others
    const split = (r: (typeof v.resolutions)[number]) => {
      const s = o.shares?.[r.id]
      if (!s) return null
      const novote = Math.max(
        0,
        Math.round(o.weightPpm / 100) - s.forBp - s.againstBp - s.abstainBp,
      )
      return { s, novote }
    }
    voterRows.push([
      { text: tr('bo.vote.others'), tag: example },
      { text: tr('bo.vote.byEntity.others'), muted: true },
      { text: percent(o.weightPpm, l) },
      ...(perColumn
        ? v.resolutions.map((r): TableCell => {
            const x = split(r)
            if (!x) return { text: '' }
            return {
              text: tr('bo.vote.others.for', { share: bp(x.s.forBp) }),
              note: tr('bo.vote.others.rest', {
                against: bp(x.s.againstBp),
                abstain: bp(x.s.abstainBp),
                novote: bp(x.novote),
              }),
            }
          })
        : [
            {
              text: v.resolutions
                .map((r) => {
                  const x = split(r)
                  return x
                    ? tr('bo.vote.pdf.others', {
                        n: r.rank,
                        for: bp(x.s.forBp),
                        against: bp(x.s.againstBp),
                        abstain: bp(x.s.abstainBp),
                        novote: bp(x.novote),
                      })
                    : ''
                })
                .join('\n'),
            },
          ]),
    ])
  }
  const total = v.voters.reduce((s, x) => s + x.weightPpm, 0) + (v.others?.weightPpm ?? 0)
  voterRows.push([
    { text: tr('bo.vote.total'), bold: true },
    { text: '' },
    { text: percent(total, l), bold: true },
    ...(perColumn ? v.resolutions.map(() => ({ text: '' })) : [{ text: '' }]),
  ])
  const left = 666 - 170 - 160 - 64
  const choiceColumns = perColumn
    ? v.resolutions.map((r) => ({
        label: tr('bo.vote.col.resolutionN', { n: r.rank }),
        width: Math.floor(left / Math.max(1, v.resolutions.length)),
      }))
    : [{ label: tr('bo.vote.pdf.col.choices'), width: left }]
  const voted = v.voters.filter((x) => x.vote)
  const facts = [
    v.assembly
      ? tr(v.assembly.classCode ? 'bo.ev.class.one' : 'bo.ev.class.all', {
          code: v.assembly.classCode ?? '',
        })
      : '',
    tr(
      (l === 'en' ? voted.length === 1 : voted.length <= 1)
        ? 'bo.vote.pdf.facts.one'
        : 'bo.vote.pdf.facts',
      {
        n: voted.length,
        of: v.voters.length,
        share: percent(
          voted.reduce((s, x) => s + x.weightPpm, 0),
          l,
        ),
      },
    ),
  ]
    .filter(Boolean)
    .join('. ')
  const header = [tr('bo.vote.pdf.kind'), tr('bo.vote.pdf.space'), f.person].join('\n')
  const blocks: Block[] = [
    { kind: 'mark', keepWithNext: true },
    { kind: 'title', text: title, keepWithNext: true },
    { kind: 'note', text: read, keepWithNext: true },
    // A simulated fund's assembly is marked as it is on screen (foundations 14).
    ...(c.example ? [{ kind: 'tag', text: example, keepWithNext: true } as Block] : []),
    { kind: 'note', text: facts, keepWithNext: true },
    { kind: 'subheading', text: tr('bo.vote.pdf.results'), keepWithNext: true },
    { kind: 'note', text: tr('bo.vote.pdf.results.note'), keepWithNext: true },
    {
      kind: 'table',
      columns: [
        { label: tr('bo.vote.col.resolution'), width: 206 },
        { label: choice('for'), width: 58, align: 'right' },
        { label: choice('against'), width: 62, align: 'right' },
        { label: choice('abstain'), width: 76, align: 'right' },
        { label: choice('novote'), width: 68, align: 'right' },
        { label: tr('bo.vote.col.majority'), width: 112 },
        { label: tr('bo.vote.col.outcome'), width: 84 },
      ],
      rows: results,
    },
    // With an example, the share of its other holders' invented votes (D3 v228 5).
    ...(v.others
      ? [
          {
            kind: 'note',
            text: tr('bo.vote.result.note.example', { share: percent(v.others.weightPpm, l) }),
          } as Block,
        ]
      : []),
    { kind: 'note', text: tr('bo.vote.pdf.texts.where') },
    { kind: 'subheading', text: tr('bo.vote.byEntity'), keepWithNext: true },
    { kind: 'note', text: tr('bo.vote.pdf.byEntity.note'), keepWithNext: true },
    {
      kind: 'table',
      columns: [
        { label: tr('bo.vote.pdf.col.entity'), width: 170 },
        { label: tr('bo.vote.pdf.col.signatory'), width: 160 },
        { label: tr('bo.vote.col.weight'), width: 64, align: 'right' },
        ...choiceColumns,
      ],
      rows: voterRows,
    },
    {
      kind: 'note',
      text: tr('bo.vote.pdf.weights', { date: weighed ? parisDate(weighed, l) : '' }),
    },
    { kind: 'subheading', text: tr('bo.vote.pdf.texts'), breakBefore: true, keepWithNext: true },
    ...v.resolutions.flatMap((r): Block[] => [
      {
        kind: 'heading',
        text: tr('bo.vote.resolution.title', { n: r.rank, title: r.title }),
      },
      { kind: 'text', runs: [{ text: r.text }] },
      { kind: 'note', text: tr(`bo.vote.majority.${r.majority}`) },
    ]),
  ]
  return {
    title,
    language: l,
    at: f.at,
    header: { first: header, next: header },
    footer: [tr('bo.vote.pdf.footer'), text('view.pdf.demo', l)],
    pageLabel: (n, all) => fill(text('view.pdf.page', l), { n, total: all }),
    blocks,
  }
}

/** `onevest-resultat-vote-<fonds>-<AAAA-MM-JJ>.pdf`, the assembly's day (or the close's). */
export function voteResultFileName(v: BackofficeVote, l: Locale) {
  const slug = v.fund.name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  const day =
    v.assembly?.date ??
    new Intl.DateTimeFormat('en-CA', { timeZone: PARIS }).format(
      new Date(v.consultation?.closesAt ?? Date.now()),
    )
  return `${text('bo.vote.pdf.file', l)}-${slug}-${day}.pdf`
}

/** The PDF of a closed vote; refused (409) before the close, and for a cancelled one. */
export async function voteResultPdf(
  db: Database,
  rights: Rights,
  key: { eventId: string } | { consultationId: string },
  locale: Locale,
  now = new Date(),
): Promise<Outcome<{ bytes: Uint8Array; fileName: string }>> {
  const read = await readVote(db, rights, key, now)
  if (!read.ok) return read
  const vote = read.value
  if (vote.consultation?.state !== 'closed') return wrongStatus(vote.consultation?.state ?? 'none')
  const [user] = await db
    .select({ name: t.appUser.displayName })
    .from(t.appUser)
    .where(eq(t.appUser.id, rights.userId))
  const doc = voteResultDocument({
    vote,
    locale,
    person: personOf(user?.name ?? '', rights, locale),
    at: now,
  })
  const { bytes } = await renderPdf(doc)
  return ok({ bytes, fileName: voteResultFileName(vote, locale) })
}

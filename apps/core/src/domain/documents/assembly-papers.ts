import { codeCatalogue, type MessageKey } from '@1vest/i18n'
import { type Block, type PageDocument, renderPdf } from './pdf'

/**
 * The papers of the seed's assemblies and consultation on a simulated institutional fund (INV-29,
 * INV-28; D1 v269 `AssembleesVotes`, « Convocation », « Procès-verbal », « Lire la lettre de
 * consultation », « Lire le texte de la résolution »). The seed files a row for each, holding no
 * bytes: the store renders one from its key the first time it is read (`seed-documents.ts`), so
 * the key names all it says: its fund, its kind and its days. Each says on every page that it is
 * an example of the demonstration (foundations 14). In French, as a fund's papers are.
 */
export type Paper =
  | { kind: 'convocation'; fund: string; day: string }
  | { kind: 'minutes'; fund: string; day: string }
  | { kind: 'letter'; fund: string; opens: string; closes: string }
  | { kind: 'resolution'; fund: string; day: string; rank: number; of: number }

/** The funds whose papers the seed files, by their seed code, with their name and manager. */
const FUNDS: Record<string, { name: string; manager: string }> = {
  'onevest-direct-lending-viii': {
    name: '1vest Direct Lending VIII',
    manager: '1vest Asset Management',
  },
  'onevest-scale-up-fund-iv': { name: '1vest Scale-up Fund IV', manager: '1vest Asset Management' },
  'onevest-climate-transition-fund': {
    name: '1vest Climate Transition Fund',
    manager: '1vest Asset Management',
  },
}

/** The resolutions the seed's consultation puts to the vote, by rank: D1 `Consultation`'s. */
export const SEED_RESOLUTIONS = [1, 2, 3] as const

const DAY = '(\\d{4}-\\d{2}-\\d{2})'
const KEY = new RegExp(
  `^generic/([a-z0-9-]+)/seed-paper/(?:(convocation|minutes)-${DAY}|letter-${DAY}-${DAY}|resolution-${DAY}-(\\d)-of-(\\d))\\.pdf$`,
)

export function paperKey(p: Paper): string {
  const base = `generic/${p.fund}/seed-paper`
  switch (p.kind) {
    case 'convocation':
    case 'minutes':
      return `${base}/${p.kind}-${p.day}.pdf`
    case 'letter':
      return `${base}/letter-${p.opens}-${p.closes}.pdf`
    case 'resolution':
      return `${base}/resolution-${p.day}-${p.rank}-of-${p.of}.pdf`
  }
}

/** The paper a key names, or none: a key of another fund or form is the bucket's. */
export function paperOf(key: string): Paper | null {
  const m = KEY.exec(key)
  if (!m?.[1] || !FUNDS[m[1]]) return null
  const fund = m[1]
  if (m[2] && m[3]) return { kind: m[2] as 'convocation' | 'minutes', fund, day: m[3] }
  if (m[4] && m[5]) return { kind: 'letter', fund, opens: m[4], closes: m[5] }
  const rank = Number(m[7])
  const of = Number(m[8])
  if (m[6] && rank >= 1 && rank <= of && of === SEED_RESOLUTIONS.length)
    return { kind: 'resolution', fund, day: m[6], rank, of }
  return null
}

// The code's own French texts, never the CMS's: a paper reads the same whatever is edited.
const fr = codeCatalogue('fr')
const say = (key: MessageKey, values: Record<string, string | number> = {}) =>
  fr[key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ''))
const frDay = (day: string) => day.split('-').reverse().join('/')
const resolutionKey = (n: number, part: 'title' | 'text' | 'full') =>
  `paper.resolution.${n}.${part}` as MessageKey

/** The paper's title, as its row and the reader name it. */
export function paperTitle(p: Paper): string {
  switch (p.kind) {
    case 'convocation':
      return say('paper.convocation.title', { date: frDay(p.day) })
    case 'minutes':
      return say('paper.minutes.title', { date: frDay(p.day) })
    case 'letter':
      return say('paper.letter.title')
    case 'resolution':
      return say('paper.resolution.title', { n: p.rank })
  }
}

/** The title and text of one of the seed's resolutions, as the consultation stores them. */
export const seedResolution = (n: number) => ({
  title: say(resolutionKey(n, 'title')),
  text: say(resolutionKey(n, 'text')),
})

function blocksOf(p: Paper): Block[] {
  const fund = FUNDS[p.fund] as { name: string; manager: string }
  const head: Block[] = [
    { kind: 'mark' },
    { kind: 'tag', text: say('paper.tag') },
    {
      kind: 'banner',
      tone: 'warning',
      title: say('paper.banner.title'),
      text: say('paper.banner.text'),
    },
  ]
  const who = { label: say('paper.fund'), value: [{ text: fund.name }] }
  const manager = { label: say('paper.manager'), value: [{ text: fund.manager }] }
  switch (p.kind) {
    case 'convocation': {
      const year = String(Number(p.day.slice(0, 4)) - 1)
      return [
        { kind: 'title', text: say('paper.convocation.heading') },
        ...head,
        {
          kind: 'pairs',
          rows: [
            who,
            manager,
            { label: say('paper.convocation.date'), value: [{ text: frDay(p.day) }] },
            {
              label: say('paper.convocation.place'),
              value: [{ text: say('paper.convocation.place_value') }],
            },
          ],
        },
        { kind: 'heading', text: say('paper.convocation.agenda') },
        { kind: 'bullets', items: say('paper.convocation.items', { year }).split('|') },
        { kind: 'text', runs: [{ text: say('paper.convocation.proxy') }] },
      ]
    }
    case 'minutes': {
      const year = String(Number(p.day.slice(0, 4)) - 1)
      return [
        { kind: 'title', text: say('paper.minutes.heading') },
        ...head,
        {
          kind: 'pairs',
          rows: [
            who,
            manager,
            { label: say('paper.convocation.date'), value: [{ text: frDay(p.day) }] },
            {
              label: say('paper.minutes.present'),
              value: [{ text: say('paper.minutes.present_value') }],
            },
          ],
        },
        { kind: 'heading', text: say('paper.minutes.decisions') },
        { kind: 'bullets', items: say('paper.minutes.items', { year }).split('|') },
      ]
    }
    case 'letter':
      return [
        { kind: 'title', text: say('paper.letter.heading') },
        ...head,
        {
          kind: 'pairs',
          rows: [
            who,
            manager,
            { label: say('paper.letter.opens'), value: [{ text: frDay(p.opens) }] },
            {
              label: say('paper.letter.closes'),
              value: [{ text: say('paper.letter.closes_value', { date: frDay(p.closes) }) }],
            },
          ],
        },
        { kind: 'heading', text: say('paper.letter.resolutions') },
        {
          kind: 'bullets',
          items: SEED_RESOLUTIONS.map(
            (n) =>
              `${say('paper.resolution.heading', { n, of: SEED_RESOLUTIONS.length })} : ${say(resolutionKey(n, 'title'))}`,
          ),
        },
        { kind: 'text', runs: [{ text: say('paper.letter.how') }] },
        { kind: 'text', runs: [{ text: say('paper.letter.rule') }] },
      ]
    case 'resolution':
      return [
        { kind: 'title', text: say('paper.resolution.heading', { n: p.rank, of: p.of }) },
        ...head,
        { kind: 'pairs', rows: [who, manager] },
        { kind: 'heading', text: say(resolutionKey(p.rank, 'title')) },
        { kind: 'text', runs: [{ text: say(resolutionKey(p.rank, 'full')) }] },
      ]
  }
}

/** The day a paper is dated: its assembly's, its consultation's opening (a resolution's). */
const dayOf = (p: Paper) => (p.kind === 'letter' ? p.opens : p.day)

export function paperDocument(p: Paper): PageDocument {
  const fund = FUNDS[p.fund] as { name: string }
  return {
    title: paperTitle(p),
    language: 'fr',
    at: new Date(`${dayOf(p)}T09:00:00.000Z`),
    header: {
      first: say('paper.header', { fund: fund.name }),
      next: say('paper.header', { fund: fund.name }),
    },
    footer: [fr['ui.footer.legal'], fr['demo.banner']],
    pageLabel: (n, total) => say('paper.page', { n, total }),
    watermark: fr['demo_kid.watermark'],
    blocks: blocksOf(p),
  }
}

/** The paper a key names, rendered; null for a key that names none. */
export async function renderPaper(key: string): Promise<Uint8Array | null> {
  const paper = paperOf(key)
  if (!paper) return null
  // In the clear: the portal reads its number of pages from the file's text (`pagesOf`).
  const { bytes } = await renderPdf(paperDocument(paper), { objectStreams: false })
  return bytes
}

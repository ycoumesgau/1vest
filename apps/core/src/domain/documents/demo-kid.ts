import { createHash } from 'node:crypto'
import { codeCatalogue, type MessageKey } from '@1vest/i18n'
import { type PageDocument, renderPdf } from './pdf'
import type { Storage } from './storage'

/**
 * The stand-in for a key information document 1vest has not published (owner, 7 December
 * 2026: « Document de démonstration, DIC non publié »). Without a DIC a retail order stops at
 * INV-51, whose « Continuer » waits for the DIC to be opened; this page lets the journey go on
 * and says on every line that it is not the fund's DIC. It holds no figure of the fund.
 *
 * The classes a retail investor may take on a fund open for subscription whose DIC neither
 * The public register nor the fund's page on the fund page publishes, as searched on 7 December 2026.
 * VYC A1 is no longer one: the manager's own KID was found on a distributor's page (`funds.json`).
 * VCE 3 C is left out: its subscribers are insurers only, to whom no DIC is owed. The fund's
 * name is the seed's, written here so that the bytes do not follow an edit of BO-61; every one
 * is managed by 1vest Asset Management (`funds.json`).
 */
export const DEMO_KIDS = [
  {
    fund: 'onevest-momentum-europe-2026',
    fundName: '1vest Momentum Europe 2026',
    code: 'A',
    isin: 'FR1V93232109',
  },
  {
    fund: 'vyc-onevest-yield-credit',
    fundName: 'VYC (1vest Yield Credit)',
    code: 'A2',
    isin: 'LU1V22768142',
  },
  {
    fund: 'vyo-onevest-yield-opportunities',
    fundName: 'VYO (1vest Yield Opportunities)',
    code: 'A1',
    isin: 'LU1V79064445',
  },
  {
    fund: 'vyo-onevest-yield-opportunities',
    fundName: 'VYO (1vest Yield Opportunities)',
    code: 'A2',
    isin: 'LU1V49511814',
  },
  {
    fund: 'onevest-capital-europe-3',
    fundName: '1vest Capital Europe 3',
    code: 'D',
    isin: 'FR1V42159833',
  },
  {
    fund: 'onevest-capital-europe-3',
    fundName: '1vest Capital Europe 3',
    code: 'E',
    isin: 'FR1V48014735',
  },
  {
    fund: 'onevest-capital-europe-3',
    fundName: '1vest Capital Europe 3',
    code: 'L',
    isin: 'FR1V08941331',
  },
  {
    fund: 'onevest-founders-club-3',
    fundName: '1vest Founders Club 3',
    code: 'E',
    isin: 'FR1V31791570',
  },
] as const

export type DemoKid = (typeof DEMO_KIDS)[number]

const MANAGER = '1vest Asset Management'

/** The `source` of its row: never a published document's. */
export const DEMO_KID_SOURCE = 'demo_substitute'

/** The day it was made: in the file, so that the same class always renders the same bytes. */
export const DEMO_KID_AT = new Date('2026-12-07T09:00:00.000Z')

/**
 * Its key names its digest: bytes rendered by another version of the code go under another key,
 * and the seed moves the row to it (`refreshStandIns`).
 */
export const demoKidKey = (fund: string, isin: string, sha256: string) =>
  `generic/${fund}/demo-kid-${isin}-${sha256}.pdf`

const KEY = /^generic\/([a-z0-9-]+)\/demo-kid-([A-Z0-9]{12})-([0-9a-f]{64})\.pdf$/

// The code's own French texts, never the CMS's: the bytes must stay the ones the seed hashed.
const fr = codeCatalogue('fr')
const say = (key: MessageKey, values: Record<string, string | number> = {}) =>
  fr[key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ''))

export const demoKidTitle = (code: string) => say('demo_kid.title', { code })

export const demoKidDocument = (k: DemoKid): PageDocument => ({
  title: say('demo_kid.document_title', { fund: k.fundName, code: k.code }),
  language: 'fr',
  at: DEMO_KID_AT,
  header: { first: say('demo_kid.header'), next: say('demo_kid.header') },
  footer: [fr['ui.footer.legal'], fr['demo.banner']],
  pageLabel: (n, total) => say('demo_kid.page', { n, total }),
  watermark: fr['demo_kid.watermark'],
  blocks: [
    { kind: 'mark' },
    { kind: 'title', text: say('demo_kid.heading') },
    { kind: 'tag', text: fr['demo_kid.tag'] },
    {
      kind: 'banner',
      tone: 'warning',
      title: fr['demo_kid.banner.title'],
      text: fr['demo_kid.banner.text'],
    },
    { kind: 'heading', text: fr['demo_kid.product'] },
    {
      kind: 'pairs',
      rows: [
        { label: fr['demo_kid.fund'], value: [{ text: k.fundName }] },
        { label: fr['demo_kid.class'], value: [{ text: k.code }] },
        { label: fr['demo_kid.isin'], value: [{ text: k.isin }] },
        { label: fr['demo_kid.manufacturer'], value: [{ text: MANAGER }] },
      ],
    },
    { kind: 'heading', text: fr['demo_kid.what.heading'] },
    { kind: 'bullets', items: fr['demo_kid.what.items'].split('|') },
    { kind: 'text', runs: [{ text: fr['demo_kid.where'] }] },
  ],
})

export type DemoKidPdf = { bytes: Buffer; sha256: string; sizeBytes: number; pageCount: number }

export async function demoKidPdf(k: DemoKid): Promise<DemoKidPdf> {
  // In the clear: the portal reads its number of pages from the file's text (`pagesOf`), and
  // finds none in an object stream, so its viewer would say the document does not display.
  const { bytes, pages } = await renderPdf(demoKidDocument(k), { objectStreams: false })
  const buffer = Buffer.from(bytes)
  return {
    bytes: buffer,
    sha256: createHash('sha256').update(buffer).digest('hex'),
    sizeBytes: buffer.length,
    pageCount: pages,
  }
}

/**
 * A stand-in of the bucket: the bytes a key names, rendered by this code, when the key is one of
 * its own and they have the digest the key names; null otherwise.
 */
export type StandIn = (key: string) => Promise<{ bytes: Buffer; sha256: string } | null>

/** A stand-in DIC (`demoKidKey`). */
const demoKidStandIn: StandIn = async (key) => {
  const m = KEY.exec(key)
  const k = m && DEMO_KIDS.find((d) => d.fund === m[1] && d.isin === m[2])
  if (!m || !k) return null
  const pdf = await demoKidPdf(k)
  return pdf.sha256 === m[3] ? pdf : null
}

/**
 * The store, where a stand-in's object is rendered into the bucket the first time it is read or
 * signed (the production build holds no file of it): a stand-in DIC, and the stand-ins `others`
 * name (the seed's pieces, `seed/pieces.ts`). Every path that reads a document's bytes goes
 * through the store, so none meets a stand-in missing (the meeting pack's « Joint », BO-61's
 * reading, a download). Bytes whose digest is not the one the key names are never written; two
 * first reads at once both get the object, the second write's refusal read back.
 */
export function withStandIns<S extends Storage>(storage: S, others: readonly StandIn[] = []): S {
  const ensure = async (key: string): Promise<Buffer | null> => {
    const there = await storage.read(key)
    if (there) return there
    for (const standIn of [demoKidStandIn, ...others]) {
      const made = await standIn(key)
      if (!made) continue
      try {
        await storage.write(key, made.bytes, 'application/pdf')
      } catch (error) {
        const now = await storage.read(key)
        if (now && createHash('sha256').update(now).digest('hex') === made.sha256) return now
        throw error
      }
      return made.bytes
    }
    return null
  }
  return {
    ...storage,
    read: ensure,
    async signedUrl(key: string, seconds: number) {
      await ensure(key)
      return storage.signedUrl(key, seconds)
    },
  }
}

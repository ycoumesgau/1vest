import { paperOf, renderPaper } from './assembly-papers'
import type { Storage } from './storage'

/**
 * The seed's generated documents in « Mes documents »: the signed form of each order it holds as
 * signed (D1 `Documents`, « Bulletin de souscription signé »), the portfolio statements of its
 * quarter ends (D1 suite v11 `DocReleve`), and the papers of its assemblies and consultation
 * (INV-29, `assembly-papers.ts`), which need no database. The seed files a row for each but holds no bytes: the
 * store renders the document the first time it is read, writes it under the row's key, and serves
 * it from the bucket after. A key names its holder and its order or date; any other key is the
 * bucket's.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const FORM = new RegExp(`^holders/(${UUID})/seed-form/(${UUID})\\.pdf$`)
const STATEMENT = new RegExp(`^holders/(${UUID})/statement/(\\d{4}-\\d{2}-\\d{2})\\.pdf$`)
const EVENT_NOTICE = new RegExp(`^holders/(${UUID})/event-notice/(${UUID})\\.pdf$`)
const FUND_REPORT = new RegExp(`^funds/(${UUID})/simulated-report/(\\d{4}-\\d{2}-\\d{2})\\.pdf$`)
const FUND_TERMS = new RegExp(
  `^funds/(${UUID})/simulated-terms/(?:regulation|kid-(${UUID}))\\.pdf$`,
)

/** Where the seed's row of an order's signed form keeps its bytes. */
export const seedFormKey = (holderId: string, subscriptionId: string) =>
  `holders/${holderId}/seed-form/${subscriptionId}.pdf`

/** Where the seed's row of a holder's statement at a date keeps its bytes. */
export const seedStatementKey = (holderId: string, asOf: string) =>
  `holders/${holderId}/statement/${asOf}.pdf`

/** Where an LP's notice of a call or a distribution keeps its bytes, by its entitlement. */
export const eventNoticeKey = (holderId: string, entitlementId: string) =>
  `holders/${holderId}/event-notice/${entitlementId}.pdf`

/** Where a simulated fund's quarterly report at a quarter end keeps its bytes. */
export const fundReportKey = (fundId: string, asOf: string) =>
  `funds/${fundId}/simulated-report/${asOf}.pdf`

/** Where a simulated fund's rules, or one of its classes' key information document, keeps its bytes. */
export const fundTermsKey = (fundId: string, shareClassId: string | null) =>
  `funds/${fundId}/simulated-terms/${shareClassId ? `kid-${shareClassId}` : 'regulation'}.pdf`

export type SeedRenderers = {
  /** The signed form of the holder's order; null when it is no signed order of theirs. */
  form: (holderId: string, subscriptionId: string) => Promise<Uint8Array | null>
  /** The holder's statement at the date; null for a date the demonstration holds none at. */
  statement: (holderId: string, asOf: string) => Promise<Uint8Array | null>
  /** The holder's notice of an entitlement; null when it is no entitlement of theirs. */
  eventNotice: (holderId: string, entitlementId: string) => Promise<Uint8Array | null>
  /** A simulated fund's quarterly report; null for a fund that is not simulated. */
  fundReport: (fundId: string, asOf: string) => Promise<Uint8Array | null>
  /** A simulated fund's rules (no class), or a class's key information document; null else. */
  fundTerms: (fundId: string, shareClassId: string | null) => Promise<Uint8Array | null>
}

/**
 * Whether a key is one the store renders: BO-94's reset removes those objects, so that a
 * document rendered during the demonstration is rendered again from the restored seed.
 */
export const isSeedDocumentKey = (key: string) =>
  FORM.test(key) ||
  STATEMENT.test(key) ||
  EVENT_NOTICE.test(key) ||
  FUND_REPORT.test(key) ||
  FUND_TERMS.test(key) ||
  paperOf(key) !== null

/** The renderer of a seed key, or none for a key of the bucket's. */
function rendererOf(key: string, render: SeedRenderers) {
  const form = FORM.exec(key)
  if (form?.[1] && form[2]) return () => render.form(form[1] as string, form[2] as string)
  const statement = STATEMENT.exec(key)
  if (statement?.[1] && statement[2])
    return () => render.statement(statement[1] as string, statement[2] as string)
  const notice = EVENT_NOTICE.exec(key)
  if (notice?.[1] && notice[2])
    return () => render.eventNotice(notice[1] as string, notice[2] as string)
  const report = FUND_REPORT.exec(key)
  if (report?.[1] && report[2])
    return () => render.fundReport(report[1] as string, report[2] as string)
  const terms = FUND_TERMS.exec(key)
  if (terms?.[1]) return () => render.fundTerms(terms[1] as string, terms[2] ?? null)
  if (paperOf(key)) return () => renderPaper(key)
  return null
}

export function withSeedDocuments<S extends Storage>(storage: S, render: SeedRenderers): S {
  const ensure = async (key: string): Promise<Buffer | null> => {
    const there = await storage.read(key)
    const renderer = rendererOf(key, render)
    if (there || !renderer) return there
    const bytes = await renderer()
    if (!bytes) return null
    const buffer = Buffer.from(bytes)
    try {
      await storage.write(key, buffer, 'application/pdf')
    } catch (error) {
      // Two first reads at once: the second write is refused, the first one's object is there.
      const now = await storage.read(key)
      if (now) return now
      throw error
    }
    return buffer
  }
  return {
    ...storage,
    read: ensure,
    async signedUrl(key: string, seconds: number) {
      if (rendererOf(key, render)) await ensure(key)
      return storage.signedUrl(key, seconds)
    },
  }
}

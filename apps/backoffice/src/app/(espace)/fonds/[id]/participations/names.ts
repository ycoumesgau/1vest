import type { FundHoldings } from '../../../../../lib/holdings'
import type { Words } from '../../../../../lib/say'

/**
 * A fund's document as BO-63 names it (D3 v151, v152): « Rapport périodique au 30/06/2026 », its
 * kind and its period, or its title when either is unknown. The import's cards, its captions and
 * the panel's « Document source » name a report the same way.
 */
export function reportName(doc: FundHoldings['documents'][number], w: Words) {
  const kind = w.say(`inv.doc.cat.${doc.category}`)
  return doc.periodEnd && kind
    ? w.say('bo.holdings.import.doc.title', { kind, date: w.date(doc.periodEnd) })
    : doc.title
}

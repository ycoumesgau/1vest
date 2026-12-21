import { type Locale, say } from '../texts.js'
import { stubTools } from '../tools/stub.js'
import type { Brain } from './brain.js'

/**
 * A brain with no model, to try the voice and the video before `core`'s assistant answers: it
 * routes a few words to the stub tools and otherwise says it does not know (brand guide 7.2).
 * Provisional, for testing only; it never decides anything, and refuses advice first.
 */
const ADVICE =
  /\b(conseill\w*|recommand\w*|devrais|dois-je|faut-il|vaut-il|advi[cs]e|recommend\w*|should i)\b/i
const PORTFOLIO =
  /\b(portefeuille|placements?|parts|d[ée]tiens|portfolio|holdings?|investments?)\b/i
const OPEN_FUNDS = /\b(ouverts?|souscri\w*|open|subscri\w*)\b/i

const list = (names: string[], locale: Locale) =>
  new Intl.ListFormat(locale, { type: 'conjunction' }).format(names)

export function stubAnswer(text: string, locale: Locale): string {
  if (ADVICE.test(text)) return say('video_assistant.not_advice', locale)
  if (PORTFOLIO.test(text)) {
    const holdings = stubTools.get_portfolio()
    const funds = list(
      holdings.map((h) => h.shortName),
      locale,
    )
    // Two short spoken sentences (brand guide 7.2), the source said first.
    return `${say('video_assistant.stub.portfolio', locale, { count: holdings.length })} ${say('video_assistant.stub.portfolio_names', locale, { funds })}`
  }
  if (OPEN_FUNDS.test(text)) {
    const count = stubTools.list_funds({ open: true }).length
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(stubTools.observedOn),
    )
    return say('video_assistant.stub.open_funds', locale, { count, date })
  }
  return say('video_assistant.no_information', locale)
}

export const stubBrain: Brain = {
  async *reply({ locale, text }) {
    yield stubAnswer(text, locale)
  },
}

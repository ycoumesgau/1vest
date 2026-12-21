import {
  FIRM_HISTORY_BY,
  FIRM_HISTORY_KINDS,
  FIRM_HISTORY_PERIODS,
  type FirmHistoryActor,
  type FirmHistoryBy,
  type FirmHistoryKind,
  type FirmHistoryLine,
  type FirmHistoryPeriod,
  type HistoryFormats,
  type HistoryLink,
} from '@1vest/i18n'
import type { Words } from './say'

/**
 * BO-51 « Historique » (D3 v201 `BO-51-historique`, #572 step 3e): a firm's line as `core`
 * serves it (`GET backoffice/firms/:id/history`), its words (`@1vest/i18n`, which the
 * export's workbook reads too), and where its links lead.
 */

export {
  byLines,
  type HistoryPiece,
  lineWords,
  piecesText,
  sourceText,
} from '@1vest/i18n'

export const HISTORY_KINDS = FIRM_HISTORY_KINDS
export type HistoryKind = FirmHistoryKind
export const HISTORY_BY = FIRM_HISTORY_BY
export type HistoryBy = FirmHistoryBy
/** « 12 derniers mois » first: the default, as the frame selects it. */
export const HISTORY_PERIODS = FIRM_HISTORY_PERIODS
export type HistoryPeriod = FirmHistoryPeriod
export type HistoryActor = FirmHistoryActor
export type HistoryLine = FirmHistoryLine

export type HistoryPage = {
  items: HistoryLine[]
  total: number
  inPeriod: number
  all: number
  openedOn: string | null
  lastOn: string | null
  kinds: HistoryKind[]
  page: number
  perPage: number
}

/** The words' formats of a page: its language, its dates and amounts. */
export const historyFormats = (w: Words): HistoryFormats => ({
  locale: w.locale,
  say: w.say,
  date: w.date,
  money: (minor) => w.money(minor),
})

/** Where a link of a line leads: a tab of the record, or the statement (BO-84). */
export function linkHref(
  firmId: string,
  link: HistoryLink,
  tab: (id: string, t: 'agreement' | 'remuneration') => string,
) {
  return 'statement' in link
    ? `/partenaires/retrocessions/${encodeURIComponent(link.statement)}`
    : link.query
      ? `${tab(firmId, link.tab)}?${link.query}`
      : tab(firmId, link.tab)
}

/** « Événements 1 à 10 sur 10 »: the first and last line of the page, and the total. */
export const pageSpan = (page: number, perPage: number, total: number) => ({
  from: total === 0 ? 0 : (page - 1) * perPage + 1,
  to: Math.min(total, page * perPage),
  total,
})

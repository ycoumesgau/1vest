import { type Locale, t } from '@1vest/i18n'
import type { ViewNotice } from '@1vest/ui'

/**
 * A generated view's pin and PDF on the portal's side (#447, #491, #492; D0 v108): what the view
 * shows while core answers, and what it says when core refuses or nothing answers.
 */

/** How long a home or the chat waits for core's pins, each filled now (up to 12 views). */
export const PINS_TIMEOUT_MS = 8_000

/** How long a browser waits for a PDF before it counts as failed (D0 v108: 60 s). */
export const EXPORT_TIMEOUT_MS = 60_000

/** The section of a home that lists the pinned views, for D0 v108's « Gérer les vues de l'accueil ». */
export const PINNED_SECTION = 'vues-epinglees'
export const PINNED_HREF = `/#${PINNED_SECTION}`

/** Where a view of an answer stands: its pin, a pin or a PDF in flight, the one message. */
/**
 * The state's key of a view, or of one chart of it by its place (D0 v144: one pins a chart);
 * `core` keeps the chart's place beside the call (`component`).
 */
export const pinKey = (toolCallId: string, component?: number): string =>
  component === undefined ? toolCallId : `${toolCallId}#${component}`

export type ViewUi = {
  /** The pin's id once core holds it. */
  pinId?: string
  pinning?: boolean
  /** Core's maximum of pins on a home, as its 409 `max_pins` gives it (#510). */
  max?: number
  /** Core refused the pin for good (`view_refused`): no pin button any more, whatever the message. */
  refused?: boolean
  exporting?: boolean
  notice?: ViewNotice
}

/**
 * What a refused pin says (D0 v108): 409 `max_pins` at the home's maximum; 400 for a view today's
 * rights no longer fill (`view_refused`), which cannot be pinned again; anything else, the network
 * or core failing, may be tried again.
 */
export function pinNoticeOf(status: number | null, body: unknown): ViewNotice {
  const b = (body ?? {}) as { error?: unknown; status?: unknown; fields?: { view?: unknown } }
  if (status === 409 && b.error === 'wrong_status' && b.status === 'max_pins') return 'max_pins'
  if (status === 400 && b.fields?.view === 'view_refused') return 'pin_refused'
  return 'pin_failed'
}

/** Core's maximum of pins in an answer's body (the 409 `max_pins`, the list; #510). */
export function maxOf(body: unknown): number | undefined {
  const max = (body as { max?: unknown } | null)?.max
  return typeof max === 'number' && Number.isInteger(max) && max > 0 ? max : undefined
}

/**
 * Saves a PDF `core` made, under the name it gave (D0 v104 ViewPdf), through a link the browser
 * downloads; false when the answer is not a PDF.
 */
export async function savePdf(answer: Response | null, locale: Locale): Promise<boolean> {
  if (!answer?.ok || !(answer.headers.get('content-type') ?? '').startsWith('application/pdf')) {
    return false
  }
  const blob = await answer.blob().catch(() => null)
  if (!blob) return false
  const name =
    /filename="([^"]+)"/.exec(answer.headers.get('content-disposition') ?? '')?.[1] ??
    `${t('view.pdf.file', locale)}.pdf`
  const href = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = href
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(href), 10_000)
  return true
}

/** A request for a PDF, abandoned past D0 v108's wait. */
export const pdfRequest = (url: string, init: RequestInit = {}) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS) }).catch(() => null)

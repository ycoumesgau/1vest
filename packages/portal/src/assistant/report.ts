/**
 * What names one of Claire's answers to `core` when it is reported (#1106): the SHA-256 of its
 * words, spacing collapsed, as `core`'s `answerHash` (`apps/core/src/domain/assistant/reports.ts`).
 * The streamed answer's id is this page's own, so its words name it.
 */
export type ReportReason = 'offensive' | 'wrong' | 'other'

export const REPORT_DETAILS_MAX = 1000

export function answerWords(parts: unknown[]): string {
  return parts
    .filter(
      (p): p is { type: 'text'; text: string } =>
        !!p &&
        typeof p === 'object' &&
        (p as { type?: unknown }).type === 'text' &&
        typeof (p as { text?: unknown }).text === 'string',
    )
    .map((p) => p.text)
    .join('\n\n')
}

export async function answerHash(parts: unknown[]): Promise<string> {
  const words = answerWords(parts).replace(/\s+/g, ' ').trim()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(words))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

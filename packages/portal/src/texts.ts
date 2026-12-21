import { keepReplacements, type Replacements } from '@1vest/i18n'
import { callCore } from './core'

/** How long a portal waits on `core` for the texts: past it, the code's texts stand. */
export const TEXTS_TIMEOUT_MS = 3_000

/** The texts the builders replaced in the CMS, from `core` (`GET /v1/texts`, the portals' key). */
export async function textsFromCore(env: Record<string, string | undefined> = process.env) {
  const answer = await callCore('texts', { signal: AbortSignal.timeout(TEXTS_TIMEOUT_MS) }, env)
  if (!answer.ok) throw new Error(`texts: ${answer.status}`)
  const body = (await answer.json()) as { texts?: Replacements }
  return body.texts ?? {}
}

/**
 * The portal's server reads the replaced texts at its start (`instrumentation.ts` of each app),
 * then again each minute when a page reads a text (foundations 2). `core` unreachable, the code's
 * texts stand and the page never waits more than `TEXTS_TIMEOUT_MS`.
 */
export const freshTexts = keepReplacements(() => textsFromCore())

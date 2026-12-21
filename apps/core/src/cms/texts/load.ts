import { keepReplacements } from '@1vest/i18n'
import { readReplacements } from './read'

async function fromCms() {
  const [{ getPayload }, { default: config }] = await Promise.all([
    import('payload'),
    import('../../payload.config'),
  ])
  return readReplacements(await getPayload({ config }))
}

/**
 * `core`'s own texts (its e-mails, its papers) read the builders' replacements (foundations 2),
 * read again each minute when a text is read, from a route's first call (`api/domain.ts`) or the
 * first e-mail, so that neither a server's start nor a test that imports the e-mails loads the
 * CMS. Each e-mail waits for a fresh set before it is written (`email/index.ts`).
 */
let keeper: (() => Promise<void>) | null = null

/** Starts keeping them fresh, without waiting: a route's first call, never a module's import. */
export function keepTextsFresh() {
  keeper ??= keepReplacements(fromCms)
}

/** Waits for them when they are old (an e-mail about to be written), keeping them fresh after. */
export async function freshTexts() {
  keepTextsFresh()
  return keeper?.()
}

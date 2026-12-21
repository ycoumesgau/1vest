import type { LanguageModel } from 'ai'
import { assistantModel } from '../assistant/model'
import { cmsPayload, readGlossary } from '../cms/glossary/read'
import type { Rights } from '../domain/access/authorize'
import type { LexiconEntry, Locale, ToolContext } from '../domain/assistant/tools'
import { accountLocale } from '../domain/reads/locale'
import { database } from './context'
import { json } from './handler'

/**
 * What Claire's routes share (lot 4, #144): the model, the lexicon of the session's audience,
 * the language of the answer.
 */

let model: LanguageModel | null | undefined
/** The model; null without its key (the routes answer 503). */
export function chatModel(env: Record<string, string | undefined> = process.env) {
  if (model !== undefined) return model
  return assistantModel(env)
}
/** For tests: the model routes use; `null` for none, `undefined` for the environment's. */
export function useChatModel(next: LanguageModel | null | undefined) {
  model = next
}

export const assistantUnavailable = () => json(503, { error: 'assistant_unavailable' })

/** The lexicon the audience sees, in the language asked (foundations 3.1). */
export const lexiconOf =
  (rights: Rights) =>
  async (locale: Locale): Promise<LexiconEntry[]> =>
    readGlossary(await cmsPayload(), rights.audience, locale)

/** The language asked, else the account's, else French. */
export async function answerLocale(asked: unknown, rights: Rights): Promise<Locale | 'invalid'> {
  if (asked === 'fr' || asked === 'en') return asked
  if (asked !== undefined && asked !== null) return 'invalid'
  return (await accountLocale(database(), rights.userId)) ?? 'fr'
}

/** The tools' context of a request with no turn (pins, a view's PDF), in the language asked. */
export async function toolContextOf(rights: Rights, asked: unknown): Promise<ToolContext | null> {
  const locale = await answerLocale(asked, rights)
  if (locale === 'invalid') return null
  return { db: database(), rights, locale, lexicon: () => lexiconOf(rights)(locale) }
}

/** A PDF answered inline, under its file name, never kept by a cache. */
export const pdfResponse = (pdf: { bytes: Uint8Array; fileName: string }) =>
  new Response(Buffer.from(pdf.bytes), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${pdf.fileName}"`,
      'cache-control': 'private, no-store',
    },
  })

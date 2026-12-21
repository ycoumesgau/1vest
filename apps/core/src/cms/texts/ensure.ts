import { codeCatalogue, fitsText, type Locale, locales, replaceable } from '@1vest/i18n'
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { EMAIL_TEMPLATE_KEYS, templateSources } from '../email/templates'

export type CodeTexts = Record<Locale, Record<string, string>>

const held = (locale: Locale) =>
  Object.fromEntries(Object.entries(codeCatalogue(locale)).filter(([key]) => replaceable(key)))

/**
 * The code's texts the collection holds, in both languages: every key of `packages/i18n` but the
 * e-mails' own words (their templates are `email-templates`) and the mailbox's labels.
 */
export const codeTexts = (): CodeTexts => ({ fr: held('fr'), en: held('en') })

type Drizzle = {
  transaction: <T>(
    run: (tx: { execute: (query: unknown) => Promise<unknown> }) => Promise<T>,
  ) => Promise<T>
}

const rowsOf = (result: unknown): Record<string, unknown>[] =>
  ((result as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[]

/**
 * Writes the code's texts into the collection `texts` (foundations 2): an entry for each key the
 * code has and the collection lacks, and the code's text of each language where it changed. A
 * builder's replacement (`text`) is never touched. Some eight thousand keys: written in a few
 * statements rather than one call of the CMS per entry, in one transaction, so a run stopped
 * midway leaves the entries as they were. Returns how many entries were created, how many texts
 * of the code changed, and the replacements that no longer fit the code's text (`locale:key`):
 * the screens drop them, so the seed's log names them for the builders. An entry of a key the
 * collection no longer holds (an e-mail's words, now its template's, #371) is removed: edited
 * there, it would change nothing. Not before that template exists in both languages, though:
 * its creation carries a builder's wording from the entry (`ensureEmailTemplates`), whichever
 * runs first. A wording removed that could not be carried, as it did not fit the code's text,
 * is named (`dropped`, `locale:key`).
 */
export async function ensureTexts(
  payload: Payload,
  texts: CodeTexts = codeTexts(),
): Promise<{
  created: number
  changed: number
  unfit: string[]
  removed: number
  dropped: string[]
}> {
  const all = Object.keys(texts.fr)
  const rows = locales.flatMap((locale) =>
    all.map((key) => ({ key, locale, code: texts[locale][key] ?? texts.fr[key] ?? '' })),
  )
  const drizzle = (payload.db as unknown as { drizzle: Drizzle }).drizzle
  return drizzle.transaction(async (tx) => {
    const stored = new Set(
      rowsOf(
        await tx.execute(sql`
          SELECT t."key"::text AS "key"
          FROM "cms"."email_templates" t
          JOIN "cms"."email_templates_locales" l ON l."_parent_id" = t.id
          WHERE l."subject" IS NOT NULL
          GROUP BY t."key"
          HAVING count(DISTINCT l."_locale") = ${locales.length}`),
      ).map((row) => row.key as string),
    )
    const awaited = new Set(
      EMAIL_TEMPLATE_KEYS.filter((key) => !stored.has(key)).flatMap(templateSources),
    )
    const elsewhere = Object.keys(codeCatalogue('fr')).filter(
      (key) => !replaceable(key) && !awaited.has(key),
    )
    const words = rowsOf(
      await tx.execute(sql`
        SELECT t."key", l."_locale" AS "locale", l."text"
        FROM "cms"."texts_locales" l JOIN "cms"."texts" t ON t.id = l."_parent_id"
        WHERE l."text" IS NOT NULL AND l."text" <> ''
          AND t."key" IN (SELECT jsonb_array_elements_text(${JSON.stringify(elsewhere)}::jsonb))`),
    ) as { key: string; locale: Locale; text: string }[]
    const dropped = words
      .filter(({ key, locale, text }) => {
        const base = (codeCatalogue(locale) as Record<string, string | undefined>)[key]
        return base === undefined || !fitsText(base, text)
      })
      .map(({ key, locale }) => `${locale}:${key}`)
      .sort()
    const removed = rowsOf(
      await tx.execute(sql`
        DELETE FROM "cms"."texts"
        WHERE "key" IN (SELECT jsonb_array_elements_text(${JSON.stringify(elsewhere)}::jsonb))
        RETURNING "id"`),
    ).length
    const created = rowsOf(
      await tx.execute(sql`
        INSERT INTO "cms"."texts" ("key")
        SELECT jsonb_array_elements_text(${JSON.stringify(all)}::jsonb)
        ON CONFLICT ("key") DO NOTHING
        RETURNING "id"`),
    ).length
    const changed = rowsOf(
      await tx.execute(sql`
        INSERT INTO "cms"."texts_locales" ("code", "_locale", "_parent_id")
        SELECT v.code, v.locale::"cms"."_locales", t.id
        FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS v(key text, locale text, code text)
        JOIN "cms"."texts" t ON t."key" = v.key
        ON CONFLICT ("_locale", "_parent_id") DO UPDATE SET "code" = EXCLUDED."code"
        WHERE "cms"."texts_locales"."code" IS DISTINCT FROM EXCLUDED."code"
        RETURNING "id"`),
    ).length
    const replaced = rowsOf(
      await tx.execute(sql`
        SELECT t."key", l."_locale" AS "locale", l."text"
        FROM "cms"."texts_locales" l JOIN "cms"."texts" t ON t.id = l."_parent_id"
        WHERE l."text" IS NOT NULL AND l."text" <> ''`),
    ) as { key: string; locale: Locale; text: string }[]
    const unfit = replaced
      .filter(({ key, locale, text }) => {
        const base = texts[locale]?.[key]
        return base !== undefined && !fitsText(base, text)
      })
      .map(({ key, locale }) => `${locale}:${key}`)
      .sort()
    return { created, changed: changed - created * locales.length, unfit, removed, dropped }
  })
}

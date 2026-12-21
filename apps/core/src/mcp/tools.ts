import type { Payload, Where } from 'payload'
import { z } from 'zod'
import { MCP_CALL } from '../cms/access'
import { EMAIL_TEMPLATE_KEYS } from '../cms/email/templates'
import { GLOSSARY_AUDIENCES, SLUG } from '../cms/glossary/entries'
import { APP_LINK_HOSTS, validAppLink } from '../domain/account/app-links'
import { LIMIT_MAX } from '../domain/demo/limit-value'
import type { McpBuilder } from './store'

/**
 * The closed list of the CMS connector's tools (`2026-12-06-cms-connector.md`): the editorial
 * content and the caps of the demo, nothing else. The lexicon (read, create, edit an entry in one
 * language), the interface texts (search, edit a replacement), the e-mail templates (read, edit)
 * the caps (list, set one) and the app's store links (list, set one, #1107). No tool
 * deletes, none reaches the accounts, the connections or the journal, and none writes more than
 * one document per call.
 *
 * Every call goes through Payload's local API as the builder who connected the client, with
 * access enforced (`overrideAccess: false`) and `MCP_CALL` in its context: the collections' own
 * access and validation hold (a fixed key, a replacement that keeps its placeholders, a template
 * the domain can send), and the accounts, connections and journal refuse it
 * (`builderOutsideMcp`).
 */

export type ToolContext = {
  readonly payload: Payload
  readonly builder: McpBuilder
  /** The call's transaction, which its journal line shares (`server.ts`). */
  readonly req?: { readonly transactionID?: number | string }
}

/** What a tool hands back: its answer, what it was about, and for a write what it changed. */
export type ToolOutcome = {
  readonly result: unknown
  readonly target: string
  readonly before?: Record<string, unknown>
  readonly after?: Record<string, unknown>
}

export type ToolDefinition = {
  readonly name: string
  readonly title: string
  readonly description: string
  readonly readOnly: boolean
  readonly input: z.ZodRawShape
  readonly run: (context: ToolContext, input: Record<string, unknown>) => Promise<ToolOutcome>
}

/** A refusal the caller can act on, answered as an error result and journaled as one. */
export class ToolRefusal extends Error {
  override name = 'ToolRefusal'
}

const locale = z.enum(['fr', 'en']).describe('The language written or read.')
const slug = z.string().regex(SLUG).describe('The entry’s key, as « valeur-liquidative ».')
const LIMIT = 50

/** How every tool reaches Payload: as the builder, access enforced, marked as the connector. */
const as = (context: ToolContext) => ({
  user: context.builder,
  overrideAccess: false as const,
  context: { [MCP_CALL]: true },
  depth: 0,
  ...(context.req ? { req: context.req } : {}),
})

/** Only the fields a write names, so the journal holds what changed and nothing more. */
const pick = (doc: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> =>
  Object.fromEntries(fields.map((field) => [field, doc[field] ?? null]))

const defined = (input: Record<string, unknown>, fields: readonly string[]) =>
  fields.filter((field) => input[field] !== undefined)

// ── The lexicon ─────────────────────────────────────────────────────────────

type GlossaryDoc = {
  id: number
  slug: string
  term?: string | null
  aliases?: { form: string }[] | null
  short?: string | null
  long?: string | null
  related?: (number | { id: number })[] | null
  audiences?: string[] | null
  source?: { title?: string | null; url?: string | null; date?: string | null } | null
  compliance?: boolean | null
}

const glossaryEntry = async (
  context: ToolContext,
  key: string,
  language: 'fr' | 'en' | 'all',
): Promise<GlossaryDoc> => {
  const { docs } = await context.payload.find({
    collection: 'glossary',
    where: { slug: { equals: key } },
    locale: language,
    fallbackLocale: false,
    limit: 1,
    pagination: false,
    ...as(context),
  })
  const doc = docs[0] as GlossaryDoc | undefined
  if (!doc) throw new ToolRefusal(`No lexicon entry has the key « ${key} ».`)
  return doc
}

/** An entry in one language, as a builder edits it. */
const inLanguage = (doc: GlossaryDoc) => ({
  term: doc.term ?? null,
  aliases: (doc.aliases ?? []).map((a) => a.form),
  short: doc.short ?? null,
  long: doc.long ?? null,
})

const GLOSSARY_TEXT_FIELDS = ['term', 'aliases', 'short', 'long'] as const
const GLOSSARY_SHARED_FIELDS = ['audiences', 'compliance', 'source'] as const

const toGlossaryData = (input: Record<string, unknown>) => {
  const data: Record<string, unknown> = {}
  for (const field of [...GLOSSARY_TEXT_FIELDS, ...GLOSSARY_SHARED_FIELDS]) {
    if (input[field] === undefined) continue
    data[field] =
      field === 'aliases' ? (input.aliases as string[]).map((form) => ({ form })) : input[field]
  }
  return data
}

const aliasesOf = (data: Record<string, unknown>) =>
  data.aliases === undefined
    ? data
    : { ...data, aliases: (data.aliases as { form: string }[]).map((a) => a.form) }

const source = z
  .object({
    title: z.string().min(1).max(300).optional(),
    url: z.url({ protocol: /^https$/ }).optional(),
    date: z.iso.date().optional(),
  })
  .strict()
  .describe('The published text the definition comes from: title, https link, date.')

const glossaryText = {
  term: z.string().min(1).max(200),
  aliases: z.array(z.string().min(1).max(200)).max(20),
  short: z.string().min(1).max(1000),
  long: z.string().max(5000).nullable(),
}

const listGlossary: ToolDefinition = {
  name: 'list_glossary_entries',
  title: 'List the lexicon',
  description:
    'Every entry of the lexicon (« Voir le lexique », the help of a term) in one language: its key, term, short definition, who reads it and whether compliance must check it.',
  readOnly: true,
  input: { locale },
  run: async (context, input) => {
    const { docs } = await context.payload.find({
      collection: 'glossary',
      locale: input.locale as 'fr' | 'en',
      fallbackLocale: false,
      pagination: false,
      sort: 'slug',
      ...as(context),
    })
    return {
      target: 'glossary',
      result: (docs as GlossaryDoc[]).map((doc) => ({
        slug: doc.slug,
        term: doc.term ?? null,
        short: doc.short ?? null,
        audiences: doc.audiences ?? [],
        compliance: doc.compliance ?? false,
      })),
    }
  },
}

const getGlossary: ToolDefinition = {
  name: 'get_glossary_entry',
  title: 'Read a lexicon entry',
  description:
    'One lexicon entry in both languages: term, other forms, short and long definitions, related entries, who reads it, its source and whether compliance must check it.',
  readOnly: true,
  input: { slug },
  run: async (context, input) => {
    const key = input.slug as string
    // One after the other: the call's transaction is one connection, and Payload sets the
    // locale on the request they share.
    const fr = await glossaryEntry(context, key, 'fr')
    const en = await glossaryEntry(context, key, 'en')
    const ids = (fr.related ?? []).map((r) => (typeof r === 'object' ? r.id : r))
    const related =
      ids.length === 0
        ? []
        : (
            await context.payload.find({
              collection: 'glossary',
              where: { id: { in: ids } },
              pagination: false,
              ...as(context),
            })
          ).docs.map((doc) => (doc as GlossaryDoc).slug)
    return {
      target: `glossary/${key}`,
      result: {
        slug: key,
        fr: inLanguage(fr),
        en: inLanguage(en),
        related,
        audiences: fr.audiences ?? [],
        source: fr.source ?? null,
        compliance: fr.compliance ?? false,
      },
    }
  },
}

const updateGlossary: ToolDefinition = {
  name: 'update_glossary_entry',
  title: 'Edit a lexicon entry',
  description:
    'Change some fields of one lexicon entry: its term, other forms, short or long definition in one language, and who reads it, its source or its compliance flag, which hold for both languages. A field left out is kept. Its key never changes. The change is live at once in the portals.',
  readOnly: false,
  input: {
    slug,
    locale,
    term: glossaryText.term.optional(),
    aliases: glossaryText.aliases.optional().describe('Replaces the list of other forms.'),
    short: glossaryText.short.optional().describe('One or two sentences.'),
    long: glossaryText.long.optional(),
    audiences: z.array(z.enum(GLOSSARY_AUDIENCES)).min(1).optional(),
    source: source.optional(),
    compliance: z.boolean().optional(),
  },
  run: async (context, input) => {
    const key = input.slug as string
    const language = input.locale as 'fr' | 'en'
    const fields = defined(input, [...GLOSSARY_TEXT_FIELDS, ...GLOSSARY_SHARED_FIELDS])
    if (fields.length === 0) throw new ToolRefusal('Name at least one field to change.')
    const current = await glossaryEntry(context, key, language)
    const updated = (await context.payload.update({
      collection: 'glossary',
      id: current.id,
      locale: language,
      data: toGlossaryData(input),
      ...as(context),
    })) as GlossaryDoc
    const shown = (doc: GlossaryDoc) => aliasesOf(pick(doc as Record<string, unknown>, fields))
    return {
      target: `glossary/${key}/${language}`,
      before: shown(current),
      after: shown(updated),
      result: { slug: key, locale: language, ...shown(updated) },
    }
  },
}

const createGlossary: ToolDefinition = {
  name: 'create_glossary_entry',
  title: 'Add a lexicon entry',
  description:
    'Add a term to the lexicon, in French and English, with who reads it. Its key is fixed once created and the entry cannot be deleted: check with `list_glossary_entries` that the term is not there under another key.',
  readOnly: false,
  input: {
    slug,
    audiences: z.array(z.enum(GLOSSARY_AUDIENCES)).min(1),
    fr: z.object(glossaryText).partial({ aliases: true, long: true }).strict(),
    en: z.object(glossaryText).partial({ aliases: true, long: true }).strict(),
    source: source.optional(),
    compliance: z.boolean().optional(),
  },
  run: async (context, input) => {
    const key = input.slug as string
    const shared = toGlossaryData({
      audiences: input.audiences,
      source: input.source,
      compliance: input.compliance,
    })
    // Both languages in the call's transaction (`server.ts`): an entry is never left with one
    // of them only.
    const created = (await context.payload.create({
      collection: 'glossary',
      locale: 'fr',
      data: { slug: key, ...shared, ...toGlossaryData(input.fr as Record<string, unknown>) },
      ...as(context),
    } as never)) as GlossaryDoc
    await context.payload.update({
      collection: 'glossary',
      id: created.id,
      locale: 'en',
      data: toGlossaryData(input.en as Record<string, unknown>),
      ...as(context),
    } as never)
    const after = { fr: input.fr, en: input.en, ...shared }
    return { target: `glossary/${key}`, before: {}, after, result: { slug: key, created: true } }
  },
}

// ── The interface texts ─────────────────────────────────────────────────────

type TextDoc = {
  id: number
  key: string
  code?: Record<string, string | null> | null
  text?: Record<string, string | null> | null
}

const searchTexts: ToolDefinition = {
  name: 'search_interface_texts',
  title: 'Search the interface texts',
  description:
    'Find interface texts by their key or by words of their French or English text, the code’s or a builder’s replacement. Gives each text’s key, the code’s text and its replacement in both languages (an empty replacement means the code’s text shows). Fifty at most.',
  readOnly: true,
  input: {
    query: z.string().min(2).max(200).describe('A key, a part of a key, or words of the text.'),
  },
  run: async (context, input) => {
    const query = input.query as string
    const where = (field: string): Where => ({ [field]: { contains: query } })
    const ids = new Set<number>()
    for (const language of ['fr', 'en'] as const) {
      const { docs } = await context.payload.find({
        collection: 'texts',
        where: { or: [where('key'), where('code'), where('text')] },
        locale: language,
        fallbackLocale: false,
        limit: LIMIT,
        sort: 'key',
        ...as(context),
      })
      for (const doc of docs) ids.add(doc.id as number)
    }
    if (ids.size === 0) return { target: 'texts', result: [] }
    const { docs } = await context.payload.find({
      collection: 'texts',
      where: { id: { in: [...ids] } },
      locale: 'all',
      limit: LIMIT,
      sort: 'key',
      ...as(context),
    })
    return {
      target: 'texts',
      result: (docs as unknown as TextDoc[]).map((doc) => ({
        key: doc.key,
        code: { fr: doc.code?.fr ?? null, en: doc.code?.en ?? null },
        replacement: { fr: doc.text?.fr || null, en: doc.text?.en || null },
      })),
    }
  },
}

const updateText: ToolDefinition = {
  name: 'update_interface_text',
  title: 'Replace an interface text',
  description:
    'Replace the text of one key in one language. Keep the placeholders of the code’s text as written ({{name}} or {in}), as many times. An empty text gives the code’s text back. The portals show it within a minute.',
  readOnly: false,
  input: {
    key: z.string().min(1).max(200),
    locale,
    text: z.string().max(5000),
  },
  run: async (context, input) => {
    const key = input.key as string
    const language = input.locale as 'fr' | 'en'
    const { docs } = await context.payload.find({
      collection: 'texts',
      where: { key: { equals: key } },
      locale: language,
      fallbackLocale: false,
      limit: 1,
      pagination: false,
      ...as(context),
    })
    const current = docs[0] as
      | { id: number; text?: string | null; code?: string | null }
      | undefined
    if (!current) throw new ToolRefusal(`No interface text has the key « ${key} ».`)
    const text = (input.text as string) || null
    const updated = (await context.payload.update({
      collection: 'texts',
      id: current.id,
      locale: language,
      data: { text },
      ...as(context),
    })) as { text?: string | null; code?: string | null }
    return {
      target: `texts/${key}/${language}`,
      before: { text: current.text ?? null },
      after: { text: updated.text ?? null },
      result: {
        key,
        locale: language,
        code: updated.code ?? null,
        replacement: updated.text ?? null,
      },
    }
  },
}

// ── The e-mail templates ────────────────────────────────────────────────────

const TEMPLATE_FIELDS = ['subject', 'body', 'action', 'footer'] as const
const templateKey = z.enum(EMAIL_TEMPLATE_KEYS as [string, ...string[]])

const templateOf = async (context: ToolContext, key: string, language: 'fr' | 'en' | 'all') => {
  const { docs } = await context.payload.find({
    collection: 'email-templates',
    where: { key: { equals: key } },
    locale: language,
    fallbackLocale: false,
    limit: 1,
    pagination: false,
    ...as(context),
  })
  const doc = docs[0] as Record<string, unknown> | undefined
  if (!doc) throw new ToolRefusal(`No e-mail template has the key « ${key} » yet.`)
  return doc
}

const listTemplates: ToolDefinition = {
  name: 'list_email_templates',
  title: 'List the e-mail templates',
  description: 'The keys of the e-mail templates, each with its French subject.',
  readOnly: true,
  input: {},
  run: async (context) => {
    const { docs } = await context.payload.find({
      collection: 'email-templates',
      locale: 'fr',
      fallbackLocale: false,
      pagination: false,
      sort: 'key',
      ...as(context),
    })
    return {
      target: 'email-templates',
      result: docs.map((doc) => ({ key: doc.key, subject: doc.subject ?? null })),
    }
  },
}

const getTemplate: ToolDefinition = {
  name: 'get_email_template',
  title: 'Read an e-mail template',
  description:
    'One e-mail template in both languages: subject, body, button label and footer, with their placeholders.',
  readOnly: true,
  input: { key: templateKey },
  run: async (context, input) => {
    const key = input.key as string
    const doc = await templateOf(context, key, 'all')
    return { target: `email-templates/${key}`, result: { key, ...pick(doc, TEMPLATE_FIELDS) } }
  },
}

const updateTemplate: ToolDefinition = {
  name: 'update_email_template',
  title: 'Edit an e-mail template',
  description:
    'Change some fields of one e-mail template in one language. A field left out is kept. Keep the placeholders the domain fills; a sign-in body keeps its code. An e-mail never holds an amount, a holding or an attachment.',
  readOnly: false,
  input: {
    key: templateKey,
    locale,
    subject: z.string().min(1).max(300).optional(),
    body: z.string().min(1).max(5000).optional(),
    action: z.string().min(1).max(100).optional(),
    footer: z.string().min(1).max(2000).optional(),
  },
  run: async (context, input) => {
    const key = input.key as string
    const language = input.locale as 'fr' | 'en'
    const fields = defined(input, TEMPLATE_FIELDS)
    if (fields.length === 0) throw new ToolRefusal('Name at least one field to change.')
    const current = await templateOf(context, key, language)
    const updated = (await context.payload.update({
      collection: 'email-templates',
      id: current.id as number,
      locale: language,
      data: Object.fromEntries(fields.map((field) => [field, input[field]])),
      ...as(context),
    })) as unknown as Record<string, unknown>
    return {
      target: `email-templates/${key}/${language}`,
      before: pick(current, fields),
      after: pick(updated, fields),
      result: { key, locale: language, ...pick(updated, fields) },
    }
  },
}

// ── The caps of the demo ────────────────────────────────────────────────────

type CapDoc = {
  id: number
  key: string
  description?: string | null
  standard: number
  value?: number | null
}

const capOf = (doc: CapDoc) => ({
  key: doc.key,
  description: doc.description ?? null,
  default: doc.standard,
  value: doc.value ?? null,
  inForce: doc.value ?? doc.standard,
})

const listCaps: ToolDefinition = {
  name: 'list_demo_caps',
  title: 'List the caps of the demo',
  description:
    'Every daily cap of the demo (e-mails, pushes, uploads, readings, the assistant, video sessions, live screening…): its key, what it bounds, the code’s default, the value a builder set (null when none) and the value in force.',
  readOnly: true,
  input: {},
  run: async (context) => {
    const { docs } = await context.payload.find({
      collection: 'demo-caps',
      pagination: false,
      sort: 'key',
      ...as(context),
    })
    return { target: 'demo-caps', result: (docs as unknown as CapDoc[]).map(capOf) }
  },
}

const updateCap: ToolDefinition = {
  name: 'update_demo_cap',
  title: 'Change a cap of the demo',
  description:
    'Change one daily cap of the demo to a whole number, or to null to give the code’s default back. It applies at the next request. Higher than the default spends more (a paid provider, the sending plan); 0 stops the feature for the day.',
  readOnly: false,
  input: {
    key: z.string().min(1).max(200).describe('The cap’s key, as « demo.uploads_per_day ».'),
    value: z.number().int().min(0).max(LIMIT_MAX).nullable(),
  },
  run: async (context, input) => {
    const key = input.key as string
    const { docs } = await context.payload.find({
      collection: 'demo-caps',
      where: { key: { equals: key } },
      limit: 1,
      pagination: false,
      ...as(context),
    })
    const current = docs[0] as unknown as CapDoc | undefined
    if (!current) throw new ToolRefusal(`No cap of the demo has the key « ${key} ».`)
    const updated = (await context.payload.update({
      collection: 'demo-caps',
      id: current.id,
      data: { value: (input.value as number | null) ?? null },
      ...as(context),
    })) as unknown as CapDoc
    return {
      target: `demo-caps/${key}`,
      before: { value: current.value ?? null },
      after: { value: updated.value ?? null },
      result: capOf(updated),
    }
  },
}

// ── The app's store links ───────────────────────────────────────────────────

type LinkPlatform = 'ios' | 'android' | 'linkedin' | 'website'
type LinkDoc = { id: number; platform: LinkPlatform; url?: string | null }

const linkOf = (doc: LinkDoc) => ({ platform: doc.platform, url: doc.url || null })

const listLinks: ToolDefinition = {
  name: 'list_app_links',
  title: 'List the app’s store links',
  description:
    'The mobile app’s two store links and the builder’s two signature links (« linkedin », « website »), where /application on the investor portal sends a phone: « ios » (TestFlight’s public link) and « android » (the Google Play open test), null where none is set. The home’s app card offers /application once one is set.',
  readOnly: true,
  input: {},
  run: async (context) => {
    const { docs } = await context.payload.find({
      collection: 'app-links',
      pagination: false,
      sort: 'platform',
      ...as(context),
    })
    return { target: 'app-links', result: (docs as unknown as LinkDoc[]).map(linkOf) }
  },
}

const updateLink: ToolDefinition = {
  name: 'update_app_link',
  title: 'Change one of the app’s store links',
  description: `Change the store link of one platform, or null to remove it. « ios »: an https address on ${APP_LINK_HOSTS.ios.join(' or ')} (App Store Connect, TestFlight, the external group’s public link, https://testflight.apple.com/join/…). « android »: an https address on ${APP_LINK_HOSTS.android.join(' or ')} (the open test’s link). « linkedin »: an https address on ${APP_LINK_HOSTS.linkedin.join(' or ')}; « website »: any https address (the builder’s signature: a link left empty is not shown). It applies at the next request.`,
  readOnly: false,
  input: {
    platform: z
      .enum(['ios', 'android', 'linkedin', 'website'])
      .describe('The phone’s platform, or the signature’s link.'),
    url: z.string().min(1).max(500).nullable().describe('The link, or null for none.'),
  },
  run: async (context, input) => {
    const platform = input.platform as LinkPlatform
    const url = (input.url as string | null) ?? null
    if (url !== null && !validAppLink(platform, url)) {
      throw new ToolRefusal(
        APP_LINK_HOSTS[platform]
          ? `The ${platform} link must be an https address on ${APP_LINK_HOSTS[platform].join(' or ')}.`
          : `The ${platform} link must be an https address.`,
      )
    }
    const { docs } = await context.payload.find({
      collection: 'app-links',
      where: { platform: { equals: platform } },
      limit: 1,
      pagination: false,
      ...as(context),
    })
    const current = docs[0] as unknown as LinkDoc | undefined
    if (!current) throw new ToolRefusal(`No store link entry for « ${platform} ».`)
    const updated = (await context.payload.update({
      collection: 'app-links',
      id: current.id,
      data: { url },
      ...as(context),
    })) as unknown as LinkDoc
    return {
      target: `app-links/${platform}`,
      before: { url: current.url || null },
      after: { url: updated.url || null },
      result: linkOf(updated),
    }
  },
}

/** The closed list, in the order a client shows it. Adding a tool is a reviewed change. */
export const TOOLS: readonly ToolDefinition[] = [
  listGlossary,
  getGlossary,
  updateGlossary,
  createGlossary,
  searchTexts,
  updateText,
  listTemplates,
  getTemplate,
  updateTemplate,
  listCaps,
  updateCap,
  listLinks,
  updateLink,
]

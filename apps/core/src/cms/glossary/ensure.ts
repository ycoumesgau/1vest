import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
} from 'payload'
import type { GlossaryLocale, SeedEntry } from './entries'

/** The seed's entries, as written beside the domain's other seed data. */
export function seedEntries(): SeedEntry[] {
  const file = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../domain/seed/data/glossary.json',
  )
  return JSON.parse(readFileSync(file, 'utf8')) as SeedEntry[]
}

const localized = (entry: SeedEntry, locale: GlossaryLocale) => ({
  term: entry.terms[locale],
  aliases: entry.aliases[locale].map((form) => ({ form })),
  short: entry.short[locale],
  long: entry.long?.[locale] ?? null,
})

/**
 * Creates each entry of the lexicon that is missing, in French then English, then links the
 * entries it created to their related terms. An entry that exists is left as the builders edited
 * it, links included, so a second run changes nothing. Returns the slugs created. One
 * transaction: a run that stops midway leaves nothing, so the next run writes every entry whole.
 */
export async function ensureGlossary(
  payload: Payload,
  entries: SeedEntry[] = seedEntries(),
): Promise<string[]> {
  const req = await createLocalReq({}, payload)
  await initTransaction(req)
  try {
    const created = await writeMissing(payload, req, entries)
    await commitTransaction(req)
    return created
  } catch (error) {
    await killTransaction(req)
    throw error
  }
}

async function writeMissing(
  payload: Payload,
  req: PayloadRequest,
  entries: SeedEntry[],
): Promise<string[]> {
  const ids = new Map<string, number>()
  const { docs } = await payload.find({
    collection: 'glossary',
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  for (const doc of docs) ids.set(doc.slug, doc.id)
  const created: SeedEntry[] = []
  for (const entry of entries) {
    if (ids.has(entry.slug)) continue
    const doc = await payload.create({
      collection: 'glossary',
      locale: 'fr',
      data: {
        slug: entry.slug,
        ...localized(entry, 'fr'),
        audiences: entry.audiences,
        source: entry.source ?? {},
        compliance: entry.compliance,
      },
      overrideAccess: true,
      req,
    })
    await payload.update({
      collection: 'glossary',
      id: doc.id,
      locale: 'en',
      data: localized(entry, 'en'),
      overrideAccess: true,
      req,
    })
    ids.set(entry.slug, doc.id)
    created.push(entry)
  }
  for (const entry of created) {
    const related = entry.related.flatMap((slug) => {
      const id = ids.get(slug)
      return id === undefined ? [] : [id]
    })
    if (related.length === 0) continue
    await payload.update({
      collection: 'glossary',
      id: ids.get(entry.slug) as number,
      data: { related },
      overrideAccess: true,
      req,
    })
  }
  return created.map((e) => e.slug)
}

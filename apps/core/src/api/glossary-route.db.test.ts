import { eq, sql } from 'drizzle-orm'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { ensureGlossary, seedEntries } from '../cms/glossary/ensure'
import { cmsPayload } from '../cms/glossary/read'
import * as t from '../domain/db/schema'
import { seedId } from '../domain/seed/ids'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * Through the routes: `GET /v1/{audience}/glossary` and `glossary/{slug}` (foundations 3.1,
 * #92), on the lexicon the seed loads into the CMS. Every signed-in audience reads the entries
 * open to it, in the language asked or its account's; nothing else of an entry leaves.
 */
let kit: RouteKit
let payload: Payload
let client: string
let adviser: string
let middle: string
const entries = seedEntries()

beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('PAYLOAD_SECRET', 'p'.repeat(40))
  payload = await cmsPayload()
  expect((await ensureGlossary(payload)).length).toBe(entries.length)
  client = await kit.signIn('client1', 'investor')
  adviser = await kit.signIn('cgp-conseillere', 'partner')
  middle = await kit.signIn('bo-middle', 'backoffice')
}, 180_000)

afterAll(async () => {
  await payload?.db.destroy?.()
  vi.unstubAllEnvs()
  await kit?.close()
})

type Entry = { slug: string; term: string; related: string[] } & Record<string, unknown>
const list = (token: string, audience: string, query?: Record<string, string>) =>
  kit.call('GET', '[audience]/glossary', { audience }, { token, query })
const one = (token: string, audience: string, slug: string, query?: Record<string, string>) =>
  kit.call('GET', '[audience]/glossary/[slug]', { audience, slug }, { token, query })

describe('the lexicon read by its routes', () => {
  it('gives each audience the seeded entries open to it, in French by default, sorted by term', async () => {
    const dpi = entries.find((e) => e.slug === 'dpi')
    for (const [token, audience] of [
      [client, 'investor'],
      [adviser, 'partner'],
      [middle, 'backoffice'],
    ] as const) {
      const read = await list(token, audience)
      expect(read.status, audience).toBe(200)
      expect(read.body.locale).toBe('fr')
      const got = read.body.entries as Entry[]
      const open = entries.filter((e) => e.audiences.includes(audience))
      expect(got.map((e) => e.slug).sort(), audience).toEqual(open.map((e) => e.slug).sort())
      const terms = got.map((e) => e.term)
      expect(terms).toEqual(
        [...terms].sort(new Intl.Collator('fr', { sensitivity: 'base', numeric: true }).compare),
      )
    }
    // The seed opens its first entries to investors (foundations 3.1): the list is not empty.
    const investor = (await list(client, 'investor')).body.entries as Entry[]
    expect(investor.length > 20).toBe(true)
    expect(investor.find((e) => e.slug === 'dpi')).toEqual({
      slug: 'dpi',
      term: dpi?.terms.fr,
      aliases: dpi?.aliases.fr,
      short: dpi?.short.fr,
      long: dpi?.long?.fr ?? null,
      related: dpi?.related,
      source: dpi?.source ?? null,
    })
    const sourced = entries.find((e) => e.audiences.includes('investor') && e.source)
    expect(investor.find((e) => e.slug === sourced?.slug)?.source).toEqual(sourced?.source)
  })

  it('answers in English when asked, and refuses a language it does not hold', async () => {
    const read = await list(client, 'investor', { locale: 'en' })
    expect(read.status).toBe(200)
    expect(read.body.locale).toBe('en')
    const rachat = (read.body.entries as Entry[]).find((e) => e.slug === 'rachat')
    expect(rachat?.term).toBe(entries.find((e) => e.slug === 'rachat')?.terms.en)
    expect(await list(client, 'investor', { locale: 'de' })).toEqual({
      status: 400,
      body: { error: 'invalid', fields: { locale: 'fr_or_en' } },
    })
    expect((await one(client, 'investor', 'dpi', { locale: 'xx' })).status).toBe(400)
    // Without `?locale`, the account's language.
    await kit.db
      .update(t.appUser)
      .set({ locale: 'en' })
      .where(eq(t.appUser.id, seedId('user', 'client-1')))
    try {
      const own = await one(client, 'investor', 'rachat')
      expect([own.body.locale, (own.body.entry as Entry).term]).toEqual([
        'en',
        entries.find((e) => e.slug === 'rachat')?.terms.en,
      ])
    } finally {
      await kit.db
        .update(t.appUser)
        .set({ locale: 'fr' })
        .where(eq(t.appUser.id, seedId('user', 'client-1')))
    }
  })

  it('reads one entry by its key, and nothing for a key unknown or malformed', async () => {
    const read = await one(client, 'investor', 'valeur-liquidative', { locale: 'en' })
    expect(read.status).toBe(200)
    expect(read.body.locale).toBe('en')
    const entry = read.body.entry as Entry
    expect(entry.term).toBe(entries.find((e) => e.slug === 'valeur-liquidative')?.terms.en)
    expect(Object.keys(entry).sort()).toEqual(
      ['aliases', 'long', 'related', 'short', 'slug', 'source', 'term'].sort(),
    )
    for (const slug of ['nothing-here', 'DPI', 'dpi;drop']) {
      expect(await one(client, 'investor', slug), slug).toEqual({
        status: 404,
        body: { error: 'not_found' },
      })
    }
  })

  it('keeps an entry from an audience it is not open to, links to it included', async () => {
    const staff = await payload.create({
      collection: 'glossary',
      locale: 'fr',
      data: {
        slug: 'reserve-equipe',
        term: 'Réservé à l’équipe',
        short: 'Une entrée du back-office seulement.',
        audiences: ['backoffice'],
      },
      overrideAccess: true,
    })
    const { docs } = await payload.find({
      collection: 'glossary',
      where: { slug: { equals: 'dpi' } },
      depth: 0,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'glossary',
      locale: 'fr',
      data: {
        slug: 'lien-mixte',
        term: 'Lien mixte',
        short: 'Une entrée ouverte à tous, liée à une entrée réservée.',
        audiences: ['investor', 'partner', 'backoffice'],
        related: [staff.id, docs[0]?.id as number],
      },
      overrideAccess: true,
    })
    const seen = (await list(client, 'investor')).body.entries as Entry[]
    expect(seen.some((e) => e.slug === 'reserve-equipe')).toBe(false)
    expect(seen.find((e) => e.slug === 'lien-mixte')?.related).toEqual(['dpi'])
    expect((await one(client, 'investor', 'reserve-equipe')).status).toBe(404)
    expect((await one(adviser, 'partner', 'reserve-equipe')).status).toBe(404)
    const staffRead = await one(middle, 'backoffice', 'reserve-equipe')
    expect(staffRead.status).toBe(200)
    expect((staffRead.body.entry as Entry).source).toBe(null)
    // Written in French only: English falls back to it.
    const english = await one(middle, 'backoffice', 'reserve-equipe', { locale: 'en' })
    expect((english.body.entry as Entry).term).toBe('Réservé à l’équipe')
    const mixed = await one(middle, 'backoffice', 'lien-mixte')
    // `dpi` is open to investors and advisers in the seed, not to the back office: its link keeps
    // the staff entry only.
    expect((mixed.body.entry as Entry).related).toEqual(['reserve-equipe'])
    expect(entries.find((e) => e.slug === 'dpi')?.audiences).toEqual(['investor', 'partner'])
  })

  it('refuses a malformed key or an unsafe link, and serves only a secure link', async () => {
    const write = (slug: string, url: string | null) =>
      payload.create({
        collection: 'glossary',
        locale: 'fr',
        data: {
          slug,
          term: 'Essai',
          short: 'Une entrée d’essai.',
          audiences: ['investor'],
          source: { title: 'Un texte', url, date: '2026-11-30' },
        },
        overrideAccess: true,
      })
    await expect(write('Essai-Majuscule', null)).rejects.toThrow()
    await expect(write('essai-lien', 'javascript:alert(1)')).rejects.toThrow()
    await expect(write('essai-lien', 'http://example.test')).rejects.toThrow()
    await write('essai-lien', 'https://example.test/texte')
    expect(((await one(client, 'investor', 'essai-lien')).body.entry as Entry).source).toEqual({
      title: 'Un texte',
      url: 'https://example.test/texte',
      date: '2026-11-30',
    })
    // Written past the collection's rule, straight into its table: the read drops it.
    await kit.db.execute(
      sql`UPDATE cms.glossary SET source_url = 'javascript:alert(1)' WHERE slug = 'essai-lien'`,
    )
    const read = await one(client, 'investor', 'essai-lien')
    expect((read.body.entry as Entry).source).toEqual({
      title: 'Un texte',
      url: null,
      date: '2026-11-30',
    })
  })

  it('seeds all or nothing: a run that fails midway leaves no entry behind', async () => {
    const entry = (slug: string, en: string) => ({
      slug,
      terms: { fr: `Terme ${slug}`, en: `Term ${slug}` },
      aliases: { fr: [], en: [] },
      short: { fr: 'Une définition.', en },
      long: null,
      related: ['dpi'],
      audiences: ['investor' as const],
      source: null,
      compliance: false,
    })
    await expect(
      ensureGlossary(payload, [entry('essai-a', 'A definition.'), entry('essai-b', '')]),
    ).rejects.toThrow()
    const { totalDocs } = await payload.count({
      collection: 'glossary',
      where: { slug: { in: ['essai-a', 'essai-b'] } },
      overrideAccess: true,
    })
    expect(totalDocs).toBe(0)
    expect(await ensureGlossary(payload, [entry('essai-a', 'A definition.')])).toEqual(['essai-a'])
    const read = await one(client, 'investor', 'essai-a', { locale: 'en' })
    expect([(read.body.entry as Entry).short, (read.body.entry as Entry).related]).toEqual([
      'A definition.',
      ['dpi'],
    ])
  })

  it('serves no one without a session, nor a session on another audience’s path', async () => {
    expect((await kit.call('GET', '[audience]/glossary', { audience: 'investor' })).status).toBe(
      401,
    )
    expect((await list(client, 'backoffice')).status).toBe(401)
  })
})

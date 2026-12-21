import {
  codeCatalogue,
  placeholdersOf,
  replaceable,
  replacementFits,
  setReplacements,
  t,
} from '@1vest/i18n'
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { GET } from '../app/v1/texts/route'
import { ensureEmailTemplates, loadEmailTemplate } from '../cms/email/ensureTemplates'
import { defaultTemplate } from '../cms/email/templates'
import { cmsPayload } from '../cms/glossary/read'
import { codeTexts, ensureTexts } from '../cms/texts/ensure'
import { readReplacements } from '../cms/texts/read'
import { openRoutes, type RouteKit } from './route-kit'

/**
 * The interface texts in the CMS (foundations 2, `2026-12-01-interface-texts.md`): the seed writes
 * every key of the code, a builder replaces a text per language, and the portals read only the
 * replacements through `GET /v1/texts`, with their key.
 */
let kit: RouteKit
let payload: Payload
const KEY = 'k'.repeat(40)
const SIGN_IN = 'portal.signin.title'
const HELD = 'email.sign_in.investor.subject'

beforeAll(async () => {
  kit = await openRoutes()
  vi.stubEnv('PAYLOAD_SECRET', 'p'.repeat(40))
  vi.stubEnv('PORTAL_KEY', KEY)
  payload = await cmsPayload()
}, 180_000)

afterAll(async () => {
  await payload?.db.destroy?.()
  vi.unstubAllEnvs()
  await kit?.close()
})

const entry = async (key: string) => {
  const { docs } = await payload.find({
    collection: 'texts',
    where: { key: { equals: key } },
    locale: 'all',
    depth: 0,
    overrideAccess: true,
  })
  return docs[0] as unknown as {
    id: number
    code: Record<string, string>
    text?: Record<string, string>
  }
}

const replace = (id: number, locale: 'fr' | 'en', text: string | null) =>
  payload.update({ collection: 'texts', id, locale, data: { text }, overrideAccess: true })

const get = async (headers: Record<string, string>) => {
  const answer = await GET(new Request('http://core.test/v1/texts', { headers }))
  return { status: answer.status, body: (await answer.json()) as Record<string, unknown> }
}

describe('the interface texts in the CMS', () => {
  it('writes every key of the code once, then only the code’s texts that changed', async () => {
    const code = codeTexts()
    const all = Object.keys(code.fr).length
    expect(await ensureTexts(payload)).toEqual({
      created: all,
      changed: 0,
      unfit: [],
      removed: 0,
      dropped: [],
    })
    expect(await ensureTexts(payload)).toEqual({
      created: 0,
      changed: 0,
      unfit: [],
      removed: 0,
      dropped: [],
    })
    // The sign-in e-mail's texts are its template's (`email-templates`), never in `texts`.
    expect(typeof codeCatalogue('fr')[HELD]).toBe('string')
    expect((await entry(HELD)) === undefined).toBe(true)
    const fr = await entry(SIGN_IN)
    expect(fr.code).toEqual({ fr: codeCatalogue('fr')[SIGN_IN], en: codeCatalogue('en')[SIGN_IN] })
    // A builder's replacement survives the code's own text changing, which is written again.
    await replace(fr.id, 'fr', 'Bonjour')
    const changed = { fr: { ...code.fr, [SIGN_IN]: 'Nouveau titre' }, en: code.en }
    expect(await ensureTexts(payload, changed)).toEqual({
      created: 0,
      changed: 1,
      unfit: [],
      removed: 0,
      dropped: [],
    })
    const after = await entry(SIGN_IN)
    expect([after.code.fr, after.code.en, after.text?.fr]).toEqual([
      'Nouveau titre',
      codeCatalogue('en')[SIGN_IN],
      'Bonjour',
    ])
    await ensureTexts(payload)
    await replace(fr.id, 'fr', null)
  })

  it('carries a builder’s wording of a key a new e-mail template holds into it, then removes the entry', async () => {
    // An entry written, and reworded, before E2 to E9 had their templates (#371): the save hook
    // now refuses such a replacement, so it is written as it stood.
    const stale = 'email.notice.E5.subject'
    expect(replaceable(stale)).toBe(false)
    const doc = await payload.create({
      collection: 'texts',
      data: { key: stale },
      overrideAccess: true,
    })
    const drizzle = (
      payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
    ).drizzle
    const words = 'Votre souscription avance'
    await drizzle.execute(sql`
      INSERT INTO "cms"."texts_locales" ("code", "text", "_locale", "_parent_id")
      VALUES (${t(stale, 'fr')}, ${words}, 'fr', ${doc.id}),
             (${t(stale, 'en')}, ${'Has {{name}}'}, 'en', ${doc.id})`)
    // A template a stopped run left in French only, its English wording still in `texts`.
    const half = 'email.invitation.E3.subject'
    await payload.create({
      collection: 'email-templates',
      data: defaultTemplate('invitation.E3', 'fr'),
      locale: 'fr',
      overrideAccess: true,
    })
    const other = await payload.create({
      collection: 'texts',
      data: { key: half },
      overrideAccess: true,
    })
    await drizzle.execute(sql`
      INSERT INTO "cms"."texts_locales" ("code", "text", "_locale", "_parent_id")
      VALUES (${t(half, 'en')}, ${'Invited by the builders'}, 'en', ${other.id})`)
    // Neither template is whole yet: both entries stay, whichever step runs first.
    expect(await ensureTexts(payload)).toMatchObject({ removed: 0, dropped: [] })
    expect((await entry(stale))?.text?.fr).toBe(words)
    const { created, carried } = await ensureEmailTemplates(payload)
    // The English one would reach the reader as braces: not carried.
    expect([created.includes('notice.E5'), created.includes('invitation.E3'), carried]).toEqual([
      true,
      false,
      [`en:${half}`, `fr:${stale}`],
    ])
    const subject = async (key: 'notice.E5' | 'invitation.E3', locale: 'fr' | 'en') =>
      (await loadEmailTemplate(payload, key, locale))?.subject
    expect([
      await subject('notice.E5', 'fr'),
      await subject('notice.E5', 'en'),
      await subject('invitation.E3', 'en'),
    ]).toEqual([words, t(stale, 'en'), 'Invited by the builders'])
    expect(await ensureTexts(payload)).toMatchObject({ removed: 2, dropped: [`en:${stale}`] })
    expect([(await entry(stale)) === undefined, (await entry(half)) === undefined]).toEqual([
      true,
      true,
    ])
    // A second run creates nothing and carries nothing.
    expect(await ensureEmailTemplates(payload)).toEqual({ created: [], carried: [] })
  })

  it('reads only the replacements, each language its own', async () => {
    const { id } = await entry(SIGN_IN)
    await replace(id, 'fr', 'Connexion à la démo')
    expect(await readReplacements(payload)).toEqual({
      fr: { [SIGN_IN]: 'Connexion à la démo' },
      en: {},
    })
    await replace(id, 'en', 'Demo sign-in')
    expect(await readReplacements(payload)).toEqual({
      fr: { [SIGN_IN]: 'Connexion à la démo' },
      en: { [SIGN_IN]: 'Demo sign-in' },
    })
    // Emptied, the code's text stands again.
    await replace(id, 'fr', '')
    await replace(id, 'en', null)
    expect(await readReplacements(payload)).toEqual({ fr: {}, en: {} })
  })

  it('refuses a replacement without the placeholders of the code’s text', async () => {
    const key = Object.keys(codeCatalogue('fr')).find((k) =>
      codeCatalogue('fr')[k as keyof ReturnType<typeof codeCatalogue>].includes('{{name}}'),
    ) as string
    const { id } = await entry(key)
    await expect(replace(id, 'fr', 'Sans le nom')).rejects.toThrow()
    await expect(replace(id, 'fr', 'Bonjour {{ name }}')).rejects.toThrow()
    const base = codeCatalogue('fr')[key as keyof ReturnType<typeof codeCatalogue>]
    expect(replacementFits(key, 'fr', `${base} !`)).toBe(true)
    await replace(id, 'fr', `${base} !`)
    expect((await readReplacements(payload)).fr?.[key]).toBe(`${base} !`)
    // The code's text changes its placeholders: the seed names the replacement it leaves behind.
    const code = codeTexts()
    const moved = { fr: { ...code.fr, [key]: 'Bonjour {{first}}' }, en: code.en }
    expect((await ensureTexts(payload, moved)).unfit).toEqual([`fr:${key}`])
    expect((await ensureTexts(payload)).unfit).toEqual([])
    await replace(id, 'fr', null)
  })

  it('checks each language against the code’s text of that language', async () => {
    // French and English may fill other names (« au nom {{of}} », « on behalf of {{firm}} »).
    const fr = codeCatalogue('fr') as Record<string, string>
    const en = codeCatalogue('en') as Record<string, string>
    const key = Object.keys(fr).find(
      (k) => placeholdersOf(fr[k] as string).join() !== placeholdersOf(en[k] as string).join(),
    ) as string
    expect(typeof key).toBe('string')
    const { id } = await entry(key)
    await replace(id, 'en', `${en[key]} !`)
    await expect(replace(id, 'fr', `${en[key]} !`)).rejects.toThrow()
    await replace(id, 'fr', `${fr[key]} !`)
    expect(await readReplacements(payload)).toEqual({
      fr: { [key]: `${fr[key]} !` },
      en: { [key]: `${en[key]} !` },
    })
    await replace(id, 'fr', null)
    await replace(id, 'en', null)
  })

  it('lets a builder neither create nor delete an entry, nor change its key or the code’s text', async () => {
    const builder = { id: 1, collection: 'builders' } as never
    await expect(
      payload.create({
        collection: 'texts',
        data: { key: 'portal.new' },
        user: builder,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    const { id } = await entry(SIGN_IN)
    await expect(
      payload.delete({ collection: 'texts', id, user: builder, overrideAccess: false }),
    ).rejects.toThrow()
    await payload.update({
      collection: 'texts',
      id,
      data: { key: 'portal.renamed' },
      user: builder,
      overrideAccess: false,
    })
    expect((await entry(SIGN_IN)).id).toBe(id)
    await payload.update({
      collection: 'texts',
      id,
      locale: 'fr',
      data: { code: 'Texte du constructeur' },
      user: builder,
      overrideAccess: false,
    })
    expect((await entry(SIGN_IN)).code.fr).toBe(codeCatalogue('fr')[SIGN_IN])
  })

  it('answers the replacements to a portal’s server only', async () => {
    const { id } = await entry(SIGN_IN)
    await replace(id, 'fr', 'Connexion à la démo')
    expect(await get({ 'x-portal-key': KEY })).toEqual({
      status: 200,
      body: { texts: { fr: { [SIGN_IN]: 'Connexion à la démo' }, en: {} } },
    })
    expect((await get({})).status).toBe(404)
    expect((await get({ 'x-portal-key': 'x'.repeat(40) })).status).toBe(404)
    await replace(id, 'fr', null)
  })

  it('keeps core’s own texts fresh from a route’s first call, never from an import', async () => {
    const { id } = await entry(SIGN_IN)
    await replace(id, 'fr', 'Connexion à la démo')
    try {
      expect(t(SIGN_IN, 'fr')).toBe(codeCatalogue('fr')[SIGN_IN])
      const token = await kit.signIn('client1', 'investor')
      const listed = await kit.call(
        'GET',
        '[audience]/subscriptions',
        { audience: 'investor' },
        { token },
      )
      expect(listed.status).toBe(200)
      // The next read finds the set old and reads it again in the background.
      await vi.waitFor(() => expect(t(SIGN_IN, 'fr')).toBe('Connexion à la démo'), {
        timeout: 30_000,
        interval: 200,
      })
    } finally {
      await replace(id, 'fr', null)
      setReplacements({})
    }
  }, 60_000)
})

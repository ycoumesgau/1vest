import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { setLimit } from '../demo/limit-testing'
import { memoryStorage } from '../documents/storage'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import { SITE_READ, SITE_RESULT, updateBrand } from './brand'
import { getFirm } from './service'
import { readFirmSite, type SiteReader } from './site'

/**
 * PAR-61 « Relire le site » in `core` (D2 v201 states 6, 9 and 10; the owner's choice of 13
 * December 2026): the seed's reserved site answers what the space was prepared with, a typed
 * address is read by the reader given, nothing is saved by a reading, and « Enregistrer » marks
 * a part « repris de votre site » only when it is the last reading's.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const ADMIN = seedId('user', 'adviser-admin')
const storage = memoryStorage()

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const nadia = () => kit.as(ADMIN, 'partner')
/** A PNG's signature and header, 320 by 96: what the logo checks read. */
const PNG = (() => {
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(320, 16)
  bytes.writeUInt32BE(96, 20)
  return bytes
})()

const asked: string[] = []
const reader: SiteReader = async (site) => {
  asked.push(site.toString())
  if (site.hostname === 'cabinet-lumiere.fr')
    return { logo: { bytes: PNG, mimeType: 'image/png', name: 'logo.png' }, color: '#3B82F6' }
  if (site.hostname === 'cabinet-blanc.fr')
    return {
      logo: { bytes: PNG, mimeType: 'image/png', name: 'logo-fonce.png' },
      color: '#3B82F6',
      light: 'logo-blanc.png',
    }
  if (site.hostname === 'tout-blanc.fr')
    return { logo: null, color: '#3B82F6', light: 'logo-blanc.png' }
  if (site.hostname === 'script.fr')
    return {
      logo: {
        bytes: Buffer.from('<svg><script/></svg>'),
        mimeType: 'image/svg+xml',
        name: 'x.svg',
      },
      color: null,
    }
  return null
}
const read = async (url: string, r: SiteReader | null = reader) =>
  readFirmSite(kit.db, await nadia(), storage, { url }, r)
const lastLine = async () => {
  const [row] = await kit.db
    .select({ after: t.timelineEvent.after, visible: t.timelineEvent.visibleToClient })
    .from(t.timelineEvent)
    .where(and(eq(t.timelineEvent.subjectId, FIRM), eq(t.timelineEvent.action, SITE_RESULT)))
    .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
    .limit(1)
  return row
}

describe('PAR-61: « Relire le site »', () => {
  it('refuses the seed’s logo key to a save before any reading gave it', async () => {
    expect(
      refusal(
        await updateBrand(kit.db, await nadia(), storage, {
          logo: { key: 'seed:helianthe.svg', name: 'x.svg', mimeType: 'image/svg+xml' },
        }),
      ),
    ).toMatchObject({ status: 400, fields: { logo: 'invalid' } })
  })

  it('answers the seed’s reserved site with what its space was prepared with, never fetched', async () => {
    const got = value(await read('helianthe-patrimoine.example'))
    expect(got.logo).toMatchObject({
      key: 'seed:helianthe.svg',
      rasterKey: 'seed:helianthe.png',
      type: 'image/svg+xml',
    })
    expect(got.logo?.dataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true)
    expect(got.accent).toMatchObject({ color: '#7a3e12', original: '#7a3e12', adjusted: false })
    expect(asked).toEqual([])
    expect(await lastLine()).toMatchObject({
      visible: 'no',
      after: { host: 'helianthe-patrimoine.example', outcome: 'read', logo: 'seed:helianthe.svg' },
    })
  })

  it('reads a typed address, keeps the logo under the firm’s key, adjusts the colour, saves nothing', async () => {
    const before = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner'))).brand
    const got = value(await read('https://cabinet-lumiere.fr'))
    expect(asked).toEqual(['https://cabinet-lumiere.fr/'])
    expect(got.logo?.key.startsWith(`firms/${FIRM}/brand/`)).toBe(true)
    expect(got.logo?.type).toBe('image/png')
    expect(await storage.read(got.logo?.key ?? '')).toEqual(PNG)
    expect(got.accent).toMatchObject({ original: '#3b82f6', adjusted: true })
    expect(value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner'))).brand).toEqual(before)

    // « Enregistrer » with what was read: both parts are the site's.
    const saved = value(
      await updateBrand(kit.db, await nadia(), storage, {
        accent: '#3b82f6',
        logo: { key: got.logo?.key ?? '', name: 'logo.png', mimeType: 'image/png' },
      }),
    )
    expect(saved.logo?.fromSite).toBe(true)
    expect(saved.accent).toMatchObject({ fromSite: true, original: '#3b82f6' })
    // A colour typed afterwards is the head’s own.
    const typed = value(await updateBrand(kit.db, await nadia(), storage, { accent: '#1d6b4f' }))
    expect(typed.accent?.fromSite).toBe(false)
    expect(typed.logo?.fromSite).toBe(true)
  })

  it('marks the seed’s logo as the site’s once a reading gave it back', async () => {
    value(await read('https://helianthe-patrimoine.example/'))
    const saved = value(
      await updateBrand(kit.db, await nadia(), storage, {
        accent: '#7a3e12',
        logo: {
          key: 'seed:helianthe.svg',
          name: 'logo-helianthe-patrimoine.svg',
          mimeType: 'image/svg+xml',
          rasterKey: 'seed:helianthe.png',
        },
      }),
    )
    expect(saved.logo).toMatchObject({ fromSite: true, type: 'image/svg+xml' })
    expect(saved.accent?.fromSite).toBe(true)
  })

  it('answers nothing for a site that cannot be read, a reserved one, or a logo that runs something', async () => {
    expect(value(await read('https://introuvable.fr'))).toEqual({ logo: null, accent: null })
    expect((await lastLine())?.after).toMatchObject({ outcome: 'unreadable', logo: null })
    const count = asked.length
    expect(value(await read('https://autre.example'))).toEqual({ logo: null, accent: null })
    expect(asked.length).toBe(count)
    expect(value(await read('https://script.fr'))).toEqual({ logo: null, accent: null })
    // Nothing read, so the seed's key is refused again.
    expect(
      refusal(
        await updateBrand(kit.db, await nadia(), storage, {
          logo: { key: 'seed:helianthe.svg', name: 'x.svg', mimeType: 'image/svg+xml' },
        }),
      ),
    ).toMatchObject({ status: 400 })
  })

  it('refuses an address no reading may request, an adviser, and a reading past the day’s cap', async () => {
    for (const url of ['https://127.0.0.1', 'http://localhost', 'ftp://cabinet.fr', ''])
      expect(refusal(await read(url)), url).toMatchObject({
        status: 400,
        fields: { url: 'invalid' },
      })
    expect(
      refusal(
        await readFirmSite(
          kit.db,
          await kit.as(PEOPLE.adviser, 'partner'),
          storage,
          { url: 'cabinet.fr' },
          reader,
        ),
      ),
    ).toMatchObject({ status: 403 })
    await setLimit(kit.db, 'demo.site_readings_per_day', 0)
    try {
      expect(refusal(await read('https://cabinet-lumiere.fr'))).toMatchObject({
        status: 429,
        feature: 'site_readings',
      })
    } finally {
      await setLimit(kit.db, 'demo.site_readings_per_day', null)
    }
  })

  it('counts a live reading before its first request, never the seed’s reserved site', async () => {
    const counted = async () => {
      const rows = await kit.db
        .select({ id: t.timelineEvent.id })
        .from(t.timelineEvent)
        .where(and(eq(t.timelineEvent.subjectId, FIRM), eq(t.timelineEvent.action, SITE_READ)))
      return rows.length
    }
    const start = await counted()
    let seen = -1
    const failing: SiteReader = async () => {
      seen = await counted()
      throw new Error('cut')
    }
    expect(value(await read('https://lent.fr', failing))).toEqual({ logo: null, accent: null })
    expect(seen).toBe(start + 1)
    value(await read('helianthe-patrimoine.example'))
    expect(await counted()).toBe(start + 1)
  })

  it('records a save of what was read as an AI proposal accepted', async () => {
    const got = value(await read('https://cabinet-lumiere.fr'))
    value(
      await updateBrand(kit.db, await nadia(), storage, {
        logo: { key: got.logo?.key ?? '', name: 'logo.png', mimeType: 'image/png' },
      }),
    )
    const [row] = await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, FIRM), eq(t.timelineEvent.action, 'firm.brand_updated')),
      )
      .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
      .limit(1)
    expect(row?.source).toBe('ai_proposal_accepted')
    // A colour typed by hand is the head's own.
    value(await updateBrand(kit.db, await nadia(), storage, { accent: '#a0522d' }))
    const [own] = await kit.db
      .select({ source: t.timelineEvent.source })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, FIRM), eq(t.timelineEvent.action, 'firm.brand_updated')),
      )
      .orderBy(desc(t.timelineEvent.occurredAt), desc(t.timelineEvent.id))
      .limit(1)
    expect(own?.source).toBe('in_app')
  })

  it('removes the logo a reading kept when the next one replaces it unsaved', async () => {
    const first = value(await read('https://cabinet-lumiere.fr'))
    const key = first.logo?.key ?? ''
    expect(await storage.read(key)).not.toBe(null)
    value(await read('https://introuvable.fr'))
    expect(await storage.read(key)).toBe(null)
  })

  it('keeps one firm’s reading to it: another head neither saves its key nor gets its seed', async () => {
    const LORMEL = seedId('organisation', 'firm-lormel')
    const BENOIT = seedId('user', 'other-adviser')
    const membership = and(
      eq(t.firmMembership.userId, BENOIT),
      eq(t.firmMembership.adviserFirmId, LORMEL),
    )
    await kit.db.update(t.firmMembership).set({ role: 'firm_admin' }).where(membership)
    try {
      const benoit = () => kit.as(BENOIT, 'partner')
      // Hélianthe's head reads; Lormel's head saves the key just given.
      const got = value(await read('https://cabinet-lumiere.fr'))
      expect(
        refusal(
          await updateBrand(kit.db, await benoit(), storage, {
            logo: { key: got.logo?.key ?? '', name: 'logo.png', mimeType: 'image/png' },
          }),
        ),
      ).toMatchObject({ status: 400, fields: { logo: 'invalid' } })
      value(await read('helianthe-patrimoine.example'))
      expect(
        refusal(
          await updateBrand(kit.db, await benoit(), storage, {
            logo: { key: 'seed:helianthe.svg', name: 'x.svg', mimeType: 'image/svg+xml' },
          }),
        ),
      ).toMatchObject({ status: 400 })
      // Hélianthe's reserved site is not Lormel's.
      expect(
        value(
          await readFirmSite(
            kit.db,
            await benoit(),
            storage,
            { url: 'helianthe-patrimoine.example' },
            reader,
          ),
        ),
      ).toEqual({ logo: null, accent: null })
    } finally {
      await kit.db.update(t.firmMembership).set({ role: 'adviser' }).where(membership)
    }
  })

  it('says when the site’s logo was white: its darker version is taken, else nothing is', async () => {
    // Last of the file, past the cap's count: its readings are not the cap's subject.
    await setLimit(kit.db, 'demo.site_readings_per_day', 1000)
    try {
      const darker = value(await read('https://cabinet-blanc.fr'))
      expect(darker.logo).toMatchObject({ name: 'logo-fonce.png', darkerThan: 'logo-blanc.png' })
      expect(darker.lightLogo).toBeUndefined()
      const none = value(await read('https://tout-blanc.fr'))
      expect(none.logo).toBeNull()
      expect(none.lightLogo).toBe('logo-blanc.png')
      // An ordinary reading says neither.
      const plain = value(await read('https://cabinet-lumiere.fr'))
      expect(plain.logo?.darkerThan).toBeUndefined()
      expect(plain.lightLogo).toBeUndefined()
    } finally {
      await setLimit(kit.db, 'demo.site_readings_per_day', null)
    }
  })
})

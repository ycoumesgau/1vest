import { and, desc, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { CAPS } from '../demo/caps'
import { setLimit } from '../demo/limit-testing'
import { memoryStorage, type Storage } from '../documents/storage'
import { getHolder } from '../reads'
import { seedId } from '../seed/ids'
import { CLIENT_HOLDER, type Kit, openKit, PEOPLE, refusal, value } from '../test-kit'
import {
  type BrandChange,
  firmLogo,
  logoType,
  MAX_LOGO_BYTES,
  prepareBrandUpload,
  printedLogo,
  safeSvg,
  updateBrand,
} from './brand'
import { getFirm } from './service'

/**
 * PAR-61 « Personnalisation » in `core` (D2 v165): the firm head saves the logo and the colour; a
 * colour that does not read is saved as its nearest readable shade, the colour given beside it;
 * an adviser of the firm reads it and cannot change it; the client reads the colour on the band.
 */
let kit: Kit
const FIRM = seedId('organisation', 'firm-helianthe')
const ADMIN = seedId('user', 'adviser-admin')

beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const nadia = () => kit.as(ADMIN, 'partner')
const storage = memoryStorage()

/** A PNG's signature and header, `width` by `height`: what the checks read. */
const png = (width: number, height: number) => {
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}
const PNG = png(320, 96)
/** A JPEG's signature and its first frame header (SOF0), `width` by `height`. */
const jpeg = (width: number, height: number) => {
  const bytes = Buffer.alloc(32)
  Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08]).copy(bytes)
  bytes.writeUInt16BE(height, 7)
  bytes.writeUInt16BE(width, 9)
  return bytes
}

/** Step 1 then the browser's PUT: the bytes under the key `core` gave. */
async function upload(bytes: Buffer, mimeType: string, store: Storage = storage) {
  const prepared = value(
    await prepareBrandUpload(kit.db, await nadia(), store, { mimeType, sizeBytes: bytes.length }),
  )
  await store.write(prepared.key, bytes)
  return prepared.key
}
const save = async (change: BrandChange) => updateBrand(kit.db, await nadia(), storage, change)
const brandingOf = async (id = FIRM) => {
  const [row] = await kit.db
    .select({ branding: t.organisation.branding })
    .from(t.organisation)
    .where(eq(t.organisation.id, id))
  return row?.branding
}

describe('PAR-61: the seed prepared the space from the site', () => {
  it('reads the logo and the colour, from the site, prepared and not saved', async () => {
    const firm = value(await getFirm(kit.db, await kit.rights(ADMIN, 'partner')))
    expect(firm.brand).toMatchObject({
      logo: { type: 'image/svg+xml', name: 'logo-helianthe-patrimoine.svg', fromSite: true },
      accent: { color: '#7a3e12', original: '#7a3e12', on: 'white', adjusted: false },
      prepared: true,
    })
    // The meeting pack's cover prints the SVG's PNG (pdf-lib embeds no SVG), from the code.
    const printed = await printedLogo(await brandingOf(), null)
    expect(printed?.type).toBe('image/png')
    expect(
      Buffer.from(printed?.bytes ?? [])
        .subarray(0, 4)
        .toString('hex'),
    ).toBe('89504e47')
  })
})

describe('PAR-61: the firm head saves', () => {
  it('adjusts a colour that does not read, keeps the one typed, and records the change', async () => {
    const w = await nadia()
    const brand = value(await updateBrand(kit.db, w, storage, { accent: '#3B82F6' }))
    // D2 « PAR-61 · États » 3: #3B82F6 typed, #448BFF proposed, saved without a choice.
    expect(brand.accent).toMatchObject({
      color: '#448bff',
      original: '#3b82f6',
      on: 'navy',
      adjusted: true,
      fromSite: false,
    })
    expect(brand.prepared).toBe(false)
    const [event] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, FIRM), eq(t.timelineEvent.action, 'firm.brand_updated')),
      )
      .orderBy(desc(t.timelineEvent.occurredAt))
    expect(event?.before).toEqual({ accent: '#7a3e12' })
    expect(event?.after).toEqual({ accent: '#448bff' })
    // The client of the firm reads the colour on « Votre conseiller ».
    const holder = value(
      await getHolder(kit.db, await kit.rights(PEOPLE.client, 'investor'), CLIENT_HOLDER),
    ) as { adviserFirm: { color: string | null } | null }
    expect(holder.adviserFirm?.color).toBe('#448bff')
  })

  it('goes back to the default colour', async () => {
    const brand = value(await save({ accent: null }))
    expect(brand.accent).toBeNull()
  })

  it('takes a PNG logo from Storage, serves it to the firm, and removes it', async () => {
    const key = await upload(PNG, 'image/png')
    const brand = value(await save({ logo: { key, name: 'logo.png', mimeType: 'image/png' } }))
    expect(brand.logo).toMatchObject({ name: 'logo.png', type: 'image/png', fromSite: false })
    expect(
      Buffer.from((await printedLogo(await brandingOf(), storage))?.bytes ?? []).equals(PNG),
    ).toBe(true)
    const served = value(
      await firmLogo(kit.db, await kit.rights(PEOPLE.adviser, 'partner'), storage),
    )
    expect(served.bytes.equals(PNG)).toBe(true)
    // The upload counted in the head's day (#160, point 4).
    const [prepared] = await kit.db
      .select()
      .from(t.timelineEvent)
      .where(
        and(
          eq(t.timelineEvent.subjectId, FIRM),
          eq(t.timelineEvent.action, 'document.upload_prepared'),
        ),
      )
    expect(prepared?.visibleToClient).toBe('no')
    expect(value(await save({ logo: null })).logo).toBeNull()
    expect(refusal(await firmLogo(kit.db, (await nadia()).rights, storage))).toMatchObject({
      status: 404,
    })
  })

  it('refuses a file that is not a logo, an SVG that runs something, a key not its own', async () => {
    const refused = async (bytes: Buffer, mimeType: string) =>
      refusal(await save({ logo: { key: await upload(bytes, mimeType), name: 'f', mimeType } }))
    // A PDF declared as a PNG: its magic bytes say otherwise.
    expect(await refused(Buffer.from('%PDF-1.7 plaquette'), 'image/png')).toMatchObject({
      status: 400,
      fields: { logo: 'type' },
    })
    expect(
      await refused(Buffer.from('<svg onload="alert(1)"><circle r="1"/></svg>'), 'image/svg+xml'),
    ).toMatchObject({ status: 400, fields: { logo: 'type' } })
    // A white logo would not read on white (D2 v211 PAR-61-logo-clair).
    expect(
      await refused(
        Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#fff" width="2" height="2"/></svg>',
        ),
        'image/svg+xml',
      ),
    ).toMatchObject({ status: 400, fields: { logo: 'too_light' } })
    // A picture of 8000 by 8000 pixels weighs little and decodes to 256 MB.
    expect(await refused(png(8000, 8000), 'image/png')).toMatchObject({
      status: 400,
      fields: { logo: 'too_large' },
    })
    expect(
      refusal(
        await prepareBrandUpload(kit.db, await nadia(), storage, {
          mimeType: 'application/pdf',
          sizeBytes: 10,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { mimeType: 'not_accepted' } })
    expect(
      refusal(
        await prepareBrandUpload(kit.db, await nadia(), storage, {
          mimeType: 'image/png',
          sizeBytes: 256 * 1024 + 1,
        }),
      ),
    ).toMatchObject({ status: 400, fields: { sizeBytes: 'too_large' } })
    // Bytes under another key than the firm's brand key are never read: outside its brand
    // folder, or in another firm's.
    const elsewhere = `firms/${FIRM}/${crypto.randomUUID()}`
    const lormel = `firms/${seedId('organisation', 'firm-lormel')}/brand/${crypto.randomUUID()}`
    for (const key of [elsewhere, lormel]) {
      await storage.write(key, PNG)
      expect(
        refusal(await save({ logo: { key, name: 'f', mimeType: 'image/png' } })),
      ).toMatchObject({ status: 400, fields: { logo: 'invalid' } })
    }
    // The bytes stored are weighed, not the size declared: a signed upload does not hold it.
    const { key: heavy } = value(
      await prepareBrandUpload(kit.db, await nadia(), storage, {
        mimeType: 'image/png',
        sizeBytes: PNG.length,
      }),
    )
    await storage.write(heavy, Buffer.concat([PNG, Buffer.alloc(MAX_LOGO_BYTES)]))
    expect(
      refusal(await save({ logo: { key: heavy, name: 'f', mimeType: 'image/png' } })),
    ).toMatchObject({ status: 400, fields: { logo: 'too_large' } })
    // A refused file is not kept in the bucket.
    expect(await storage.read(heavy)).toBeNull()
    expect(refusal(await save({ accent: 'bleu' }))).toMatchObject({
      status: 400,
      fields: { accent: 'invalid' },
    })
  })

  it('refuses an SVG whose script or foreign content wears a prefix, or imports a sheet', () => {
    const svg = (inner: string) =>
      Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`)
    expect(safeSvg(svg('<circle r="1"/>'))).toBe(true)
    expect(safeSvg(svg('<style>.a{fill:#7a3e12}</style><circle class="a" r="1"/>'))).toBe(true)
    expect(safeSvg(svg('<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>'))).toBe(
      false,
    )
    expect(safeSvg(svg('<x:foreignObject xmlns:x="http://www.w3.org/2000/svg"/>'))).toBe(false)
    expect(safeSvg(svg('<style>@import "https://example.test/a.css";</style>'))).toBe(false)
    expect(safeSvg(svg('<circle x:onclick="alert(1)" r="1"/>'))).toBe(false)
    // Each lock alone: not an SVG, a script's scheme, an external reference, a document type.
    expect(safeSvg(Buffer.from('<html><svg/></html>'))).toBe(false)
    expect(safeSvg(svg('<circle fill="javascript:alert(1)" r="1"/>'))).toBe(false)
    expect(safeSvg(svg('<circle fill="data:text/html,x" r="1"/>'))).toBe(false)
    expect(safeSvg(svg('<g href="https://example.test/x"/>'))).toBe(false)
    expect(safeSvg(svg('<g href="#a"/>'))).toBe(true)
    expect(safeSvg(svg('<circle style="fill:url(https://example.test/p#x)" r="1"/>'))).toBe(false)
    expect(safeSvg(svg('<circle style="fill:url(#g)" r="1"/>'))).toBe(true)
    expect(safeSvg(Buffer.from('<!DOCTYPE svg [<!ENTITY x "y">]><svg/>'))).toBe(false)
    expect(safeSvg(svg('<!ENTITY x "y">'))).toBe(false)
    for (const name of ['use', 'image', 'a', 'animateTransform', 'set']) {
      expect(safeSvg(svg(`<${name}/>`))).toBe(false)
    }
    // A CSS escape that writes `@import` or `url(` where no pattern reads it.
    expect(safeSvg(svg('<style>@\\69mport "https://example.test/a.css";</style>'))).toBe(false)
    expect(safeSvg(svg('<style>circle{fill:\\75rl(https://example.test/p#x)}</style>'))).toBe(false)
  })

  it('weighs a JPEG by its frame header, as a PNG', () => {
    expect(logoType(jpeg(320, 96), 'image/jpeg')).toBe('image/jpeg')
    expect(logoType(jpeg(8000, 200), 'image/jpeg')).toBe('size')
    expect(logoType(jpeg(200, 8000), 'image/jpeg')).toBe('size')
    expect(logoType(Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 'image/jpeg')).toBe('type')
  })

  it('counts a logo’s upload in the day’s share of uploads', async () => {
    await setLimit(kit.db, CAPS.uploads.parameter, 0)
    try {
      expect(
        refusal(
          await prepareBrandUpload(kit.db, await nadia(), storage, {
            mimeType: 'image/png',
            sizeBytes: PNG.length,
          }),
        ),
      ).toMatchObject({ status: 429, feature: 'uploads' })
    } finally {
      await setLimit(kit.db, CAPS.uploads.parameter, null)
    }
  })

  it('is the head’s alone: an adviser of the firm is refused, another audience finds nothing', async () => {
    expect(
      refusal(
        await updateBrand(kit.db, await kit.as(PEOPLE.adviser, 'partner'), storage, {
          accent: null,
        }),
      ),
    ).toMatchObject({ status: 403 })
    expect(
      refusal(
        await updateBrand(kit.db, await kit.as(PEOPLE.middle, 'backoffice'), storage, {
          firmId: FIRM,
          accent: null,
        }),
      ),
    ).toMatchObject({ status: 404 })
    expect(
      refusal(await firmLogo(kit.db, await kit.rights(PEOPLE.client, 'investor'), storage, FIRM)),
    ).toMatchObject({ status: 404 })
  })

  it('never serves another firm’s logo to a member that names it', async () => {
    const LORMEL = seedId('organisation', 'firm-lormel')
    const before = await brandingOf(LORMEL)
    await kit.db
      .update(t.organisation)
      .set({
        branding: {
          logo: { key: 'seed:helianthe.svg', type: 'image/svg+xml', name: 'l', hash: 'x' },
        },
      })
      .where(eq(t.organisation.id, LORMEL))
    try {
      const adviser = await kit.rights(PEOPLE.adviser, 'partner')
      expect(refusal(await firmLogo(kit.db, adviser, storage, LORMEL))).toMatchObject({
        status: 404,
      })
      expect(
        refusal(
          await updateBrand(kit.db, await nadia(), storage, { firmId: LORMEL, accent: null }),
        ),
      ).toMatchObject({ status: 404 })
    } finally {
      await kit.db
        .update(t.organisation)
        .set({ branding: before ?? {} })
        .where(eq(t.organisation.id, LORMEL))
    }
  })
})

describe('PAR-61: an SVG keeps its PNG for the PDFs only when it is one', () => {
  it('drops a raster that is not a PNG, keeps one that is, and takes a new one alone', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="1"/></svg>')
    const logoKey = await upload(svg, 'image/svg+xml')
    const withRaster = async (bytes: Buffer) =>
      save({
        logo: {
          key: logoKey,
          name: 'logo.svg',
          mimeType: 'image/svg+xml',
          rasterKey: await upload(bytes, 'image/png'),
        },
      })
    value(await withRaster(Buffer.from('%PDF-1.7')))
    expect(await printedLogo(await brandingOf(), storage)).toBeNull()
    // The same SVG with a PNG this time: the PDF gets it, though the logo did not change.
    value(await withRaster(PNG))
    expect((await printedLogo(await brandingOf(), storage))?.type).toBe('image/png')
  })
})

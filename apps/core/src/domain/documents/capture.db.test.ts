import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { seedId } from '../seed/ids'
import { type Kit, openKit, PEOPLE, value } from '../test-kit'
import {
  CAPTURE_MINUTES,
  CAPTURE_MINUTES_PARAMETER,
  CAPTURE_OPENED,
  createCaptureLink,
  finishCapture,
  MAX_PHOTOS,
  openCapture,
  prepareCapture,
  readCaptureLink,
  sendCapture,
} from './capture'
import { memoryStorage } from './storage'

/** MOB-06 (#443): a single-use link from the computer to the phone, for one piece of one file. */

let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 120_000)
afterAll(async () => {
  await kit?.close()
})

const FILE = seedId('investor_file', 'client-1')
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(200).fill(1)])

/** The phone's part for one photo: upload the bytes where `core` says, then send. */
async function send(
  storage: ReturnType<typeof memoryStorage>,
  token: string,
  replaces?: string,
  now?: Date,
) {
  const prepared = await prepareCapture(
    kit.db,
    storage,
    token,
    { mimeType: 'image/jpeg', sizeBytes: JPEG.length },
    now,
  )
  if (!prepared.ok) return prepared
  storage.objects.set(prepared.value.url.replace('memory://upload/', ''), JPEG)
  return sendCapture(kit.db, storage, token, { replaces }, now)
}

const live = async (id: string) =>
  (await kit.db.select().from(t.document).where(eq(t.document.id, id)))[0]

describe('capture links (#443)', () => {
  it('files each photo as the investor’s as it comes, takes one again, and ends at « Terminer »', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const storage = memoryStorage()
    const link = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }),
    )
    expect(link.path).toBe(`/capture/${link.token}`)
    expect(value(await readCaptureLink(kit.db, rights, link.id)).state).toBe('waiting')
    // The page shows the kind of document asked and its step, nothing of the file.
    const opened = value(await openCapture(kit.db, link.token))
    expect(Object.keys(opened).sort()).toEqual(['category', 'expiresAt', 'photos', 'step'])
    expect(value(await readCaptureLink(kit.db, rights, link.id)).state).toBe('opened')
    // The front, then the back: each on the computer as it arrives.
    const front = value(await send(storage, link.token))
    let state = value(await readCaptureLink(kit.db, rights, link.id))
    expect([state.state, state.documentIds]).toEqual(['received', [front.documentId]])
    expect((await live(front.documentId))?.investorFileId).toBe(FILE)
    const back = value(await send(storage, link.token))
    // « Reprendre » the back: the new photo takes its place, the old one is withdrawn.
    const again = value(await send(storage, link.token, back.documentId))
    state = value(await readCaptureLink(kit.db, rights, link.id))
    expect(state.documentIds).toEqual([front.documentId, again.documentId])
    expect((await live(back.documentId))?.deletedAt instanceof Date).toBe(true)
    expect((await live(again.documentId))?.deletedAt).toBe(null)
    // A photo another link sent is not this one's to replace.
    const other = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }),
    )
    const foreign = await send(storage, other.token, front.documentId)
    expect(foreign.ok === false && foreign.status === 400).toBe(true)
    expect((await live(front.documentId))?.deletedAt).toBe(null)
    // « Terminer »: the token answers nothing more.
    expect(value(await finishCapture(kit.db, link.token)).photos).toBe(2)
    expect(value(await readCaptureLink(kit.db, rights, link.id)).state).toBe('finished')
    expect((await openCapture(kit.db, link.token)).ok).toBe(false)
    expect((await send(storage, link.token)).ok).toBe(false)
    // Its token is kept as a digest only.
    const [row] = await kit.db.select().from(t.captureLink).where(eq(t.captureLink.id, link.id))
    expect(row?.tokenHash === link.token).toBe(false)
  })

  it('files one photo once when two sends race, and stops at its count', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const storage = memoryStorage()
    const link = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }),
    )
    const prepared = value(
      await prepareCapture(kit.db, storage, link.token, {
        mimeType: 'image/jpeg',
        sizeBytes: JPEG.length,
      }),
    )
    storage.objects.set(prepared.url.replace('memory://upload/', ''), JPEG)
    const both = await Promise.all([
      sendCapture(kit.db, storage, link.token),
      sendCapture(kit.db, storage, link.token),
    ])
    expect(both.filter((o) => o.ok).length).toBe(1)
    expect(value(await readCaptureLink(kit.db, rights, link.id)).documentIds.length).toBe(1)
    for (let i = 1; i < MAX_PHOTOS; i++) value(await send(storage, link.token))
    const past = await prepareCapture(kit.db, storage, link.token, {
      mimeType: 'image/jpeg',
      sizeBytes: 10,
    })
    expect(past.ok === false && past.status === 400).toBe(true)
    // At six, « Reprendre » still takes one of them again, and the count stays.
    const first = value(await readCaptureLink(kit.db, rights, link.id)).documentIds[0] as string
    const retake = await prepareCapture(kit.db, storage, link.token, {
      mimeType: 'image/jpeg',
      sizeBytes: JPEG.length,
      replaces: first,
    })
    if (!retake.ok) throw new Error(JSON.stringify(retake))
    storage.objects.set(retake.value.url.replace('memory://upload/', ''), JPEG)
    const taken = value(await sendCapture(kit.db, storage, link.token, { replaces: first }))
    expect(taken.photos).toBe(MAX_PHOTOS)
  })

  it('reaches its own file only, and refuses past its validity, another’s link, a token never made', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const storage = memoryStorage()
    const link = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }),
    )
    const late = new Date(Date.now() + (CAPTURE_MINUTES + 1) * 60_000)
    expect((await send(storage, link.token, undefined, late)).ok).toBe(false)
    expect(value(await readCaptureLink(kit.db, rights, link.id, late)).state).toBe('expired')
    // Two investors, two files: each token files into its own file only.
    const lp = await kit.rights(seedId('user', 'lp3-contact'), 'investor')
    const lpFile = seedId('investor_file', 'lp3-entity')
    const refused = await createCaptureLink(kit.db, rights, {
      fileId: lpFile,
      category: 'identity',
    })
    expect(refused.ok === false && refused.status === 404).toBe(true)
    const lpLink = value(
      await createCaptureLink(kit.db, lp, { fileId: lpFile, category: 'identity' }),
    )
    const mine = value(await send(storage, link.token))
    const theirs = value(await send(storage, lpLink.token))
    expect((await live(mine.documentId))?.investorFileId).toBe(FILE)
    expect((await live(theirs.documentId))?.investorFileId).toBe(lpFile)
    expect((await readCaptureLink(kit.db, lp, link.id)).ok).toBe(false)
    expect((await readCaptureLink(kit.db, rights, lpLink.id)).ok).toBe(false)
    const adviser = await kit.rights(PEOPLE.adviser, 'partner')
    expect((await createCaptureLink(kit.db, adviser, { fileId: FILE, category: 'x' })).ok).toBe(
      false,
    )
    expect((await openCapture(kit.db, 'not-a-token')).ok).toBe(false)
  })

  it('refuses an item of another file', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    // An item of another investor's file, made here so the case never depends on the seed.
    const [other] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: seedId('investor_file', 'lp3-entity'), kind: 'identity' })
      .returning({ id: t.requirement.id })
    const bad = await createCaptureLink(kit.db, rights, {
      fileId: FILE,
      category: 'identity',
      requirementId: other?.id,
    })
    expect(bad.ok === false && bad.status === 400).toBe(true)
  })

  it('files nothing once the maker’s account is disabled', async () => {
    const lp = await kit.rights(seedId('user', 'lp3-contact'), 'investor')
    const lpFile = seedId('investor_file', 'lp3-entity')
    const storage = memoryStorage()
    const link = value(
      await createCaptureLink(kit.db, lp, { fileId: lpFile, category: 'identity' }),
    )
    await kit.db
      .update(t.appUser)
      .set({ disabledAt: new Date() })
      .where(eq(t.appUser.id, seedId('user', 'lp3-contact')))
    try {
      const sent = await send(storage, link.token)
      expect(sent.ok === false && sent.status === 404).toBe(true)
    } finally {
      await kit.db
        .update(t.appUser)
        .set({ disabledAt: null })
        .where(eq(t.appUser.id, seedId('user', 'lp3-contact')))
    }
  })

  it('takes a photo only, and leaves the link for another when the photo is refused', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const storage = memoryStorage()
    const link = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }),
    )
    const pdf = await prepareCapture(kit.db, storage, link.token, {
      mimeType: 'application/pdf',
      sizeBytes: 100,
    })
    expect(pdf.ok).toBe(false)
    const prepared = value(
      await prepareCapture(kit.db, storage, link.token, { mimeType: 'image/jpeg', sizeBytes: 10 }),
    )
    storage.objects.set(prepared.url.replace('memory://upload/', ''), Buffer.from('not a jpeg'))
    expect((await sendCapture(kit.db, storage, link.token)).ok).toBe(false)
    value(await send(storage, link.token))
  })

  it('lasts the minutes BO-94 sets, ten when the parameter is not a whole number', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const now = new Date('2026-12-01T10:00:00Z')
    const set = (value: unknown) =>
      kit.db
        .insert(t.parameter)
        .values({ key: CAPTURE_MINUTES_PARAMETER, value })
        .onConflictDoUpdate({ target: t.parameter.key, set: { value } })
    const minutes = async () => {
      const link = value(
        await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }, now),
      )
      return (link.expiresAt.getTime() - now.getTime()) / 60_000
    }
    try {
      await set(2)
      expect(await minutes()).toBe(2)
      await set(2.5)
      expect(await minutes()).toBe(CAPTURE_MINUTES)
    } finally {
      await set(CAPTURE_MINUTES)
    }
  })

  it('writes « opened » once, from the page or from an upload', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const storage = memoryStorage()
    const opened = async (at: Date) =>
      (
        await kit.db
          .select({ id: t.timelineEvent.id })
          .from(t.timelineEvent)
          .where(
            and(
              eq(t.timelineEvent.action, CAPTURE_OPENED),
              eq(t.timelineEvent.subjectId, FILE),
              eq(t.timelineEvent.occurredAt, at),
            ),
          )
      ).length
    const byPage = new Date('2026-12-01T11:00:00Z')
    const a = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }, byPage),
    )
    value(await openCapture(kit.db, a.token, byPage))
    value(await openCapture(kit.db, a.token, byPage))
    expect(await opened(byPage)).toBe(1)
    const byUpload = new Date('2026-12-01T11:01:00Z')
    const b = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }, byUpload),
    )
    value(
      await prepareCapture(
        kit.db,
        storage,
        b.token,
        { mimeType: 'image/jpeg', sizeBytes: JPEG.length },
        byUpload,
      ),
    )
    expect(await opened(byUpload)).toBe(1)
    expect(value(await readCaptureLink(kit.db, rights, b.id, byUpload)).state).toBe('opened')
  })

  it('hands a photo of an item to its reading, and nothing else', async () => {
    const rights = await kit.rights(PEOPLE.client, 'investor')
    const storage = memoryStorage()
    const [item] = await kit.db
      .insert(t.requirement)
      .values({ investorFileId: FILE, kind: 'identity_document', addresseeUserId: PEOPLE.client })
      .returning({ id: t.requirement.id })
    const filed: [string, string][] = []
    const sendWith = async (token: string) => {
      const prepared = value(
        await prepareCapture(kit.db, storage, token, {
          mimeType: 'image/jpeg',
          sizeBytes: JPEG.length,
        }),
      )
      storage.objects.set(prepared.url.replace('memory://upload/', ''), JPEG)
      return value(
        await sendCapture(kit.db, storage, token, {}, new Date(), (_w, requirementId, documentId) =>
          filed.push([requirementId, documentId]),
        ),
      )
    }
    const onItem = value(
      await createCaptureLink(kit.db, rights, {
        fileId: FILE,
        category: 'identity',
        requirementId: item?.id,
      }),
    )
    const photo = await sendWith(onItem.token)
    expect(filed).toEqual([[item?.id as string, photo.documentId]])
    const loose = value(
      await createCaptureLink(kit.db, rights, { fileId: FILE, category: 'identity' }),
    )
    await sendWith(loose.token)
    expect(filed.length).toBe(1)
  })
})

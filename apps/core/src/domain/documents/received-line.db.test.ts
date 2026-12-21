import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { saveBlock } from '../files/blocks'
import { timeline } from '../reads'
import { shareClassId } from '../seed/funds'
import { act, createDraft } from '../subscriptions/service'
import { CLIENT_HOLDER, type Kit, openKit, refusal, value } from '../test-kit'
import type { Writer } from '../write'
import {
  prepareUpload,
  publishReceived,
  type RegisterInput,
  registerUpload,
  TITLE_MAX,
} from './service'

/**
 * #385, D3 BO-21 and BO-31: a piece received, once published, is a line of the order's history
 * and of the file's (« Document ajouté : Lettre du 10/11/2026 », « Courrier reçu le … Motif :
 * … »), with its title, its source, the day it arrived and the reason; the staff's alone.
 */
let kit: Kit
beforeAll(async () => {
  kit = await openKit()
}, 180_000)
afterAll(async () => kit?.close())

const PDF = Buffer.from('%PDF-1.7\n% demonstration\n')

async function advisedOrder(): Promise<string> {
  const draft = value(
    await createDraft(kit.db, await kit.adviser(), {
      holderId: CLIENT_HOLDER,
      shareClassId: shareClassId('onevest-capital-europe-3', 'A'),
      amount: 2_000_000,
    }),
  )
  value(await act(kit.db, await kit.adviser(), draft.id, 'send_to_client'))
  return draft.id
}

async function filing(w: Writer, input: Partial<RegisterInput>) {
  const prepared = value(
    await prepareUpload(kit.db, w, kit.storage, {
      holderId: CLIENT_HOLDER,
      subscriptionId: input.subscriptionId ?? null,
      mimeType: 'application/pdf',
      sizeBytes: PDF.length,
    }),
  )
  await kit.storage.write?.(prepared.key, PDF)
  return registerUpload(kit.db, w, kit.storage, {
    holderId: CLIENT_HOLDER,
    key: prepared.key,
    category: 'correspondence',
    title: 'scan_0042.pdf',
    mimeType: 'application/pdf',
    source: 'post',
    receivedAt: '2026-11-20',
    ...input,
  })
}
const register = async (w: Writer, input: Partial<RegisterInput>) => value(await filing(w, input))

async function currentFile() {
  const [file] = await kit.db
    .select({ id: t.investorFile.id })
    .from(t.investorFile)
    .where(and(eq(t.investorFile.holderId, CLIENT_HOLDER), eq(t.investorFile.isCurrent, 'yes')))
  return file?.id as string
}

/** The `document.received` lines of a piece, as the session reads the subject's timeline. */
async function received(
  w: Writer,
  subject: { kind: 'subscription' | 'investor_file'; id: string },
  documentId: string,
) {
  const lines = await timeline(kit.db, w.rights, subject)
  if (!lines.ok) return 'not_found'
  return lines.value.filter(
    (l) => l.action === 'document.received' && l.after?.documentId === documentId,
  )
}

describe('a piece received, published, on the order’s and the file’s history', () => {
  it('is one staff line on each, with its title, source, day and reason', async () => {
    const order = await advisedOrder()
    const fileId = await currentFile()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const subjects = [
      { kind: 'subscription' as const, id: order },
      { kind: 'investor_file' as const, id: fileId },
    ]
    const piece = await register(middle, { subscriptionId: order })
    // Held, it is no line yet: a piece filed by mistake and taken back has told nothing.
    for (const s of subjects) expect(await received(middle, s, piece.id)).toEqual([])
    value(
      await publishReceived(kit.db, middle, piece.id, {
        reason: ' Avis d’imposition reçu par courrier. ',
        receivedAt: '2026-11-25',
        title: 'Lettre du 10/11/2026',
      }),
    )
    for (const s of subjects) {
      const lines = await received(middle, s, piece.id)
      expect(lines).toHaveLength(1)
      expect(lines[0]).toMatchObject({
        actorSide: 'staff',
        // The piece's channel, as the history template prints it, on every path.
        source: 'post',
        onBehalfOfHolderId: CLIENT_HOLDER,
        reason: 'Avis d’imposition reçu par courrier.',
        after: {
          documentId: piece.id,
          title: 'Lettre du 10/11/2026',
          category: 'correspondence',
          source: 'post',
          receivedAt: '2026-11-25',
        },
      })
    }
    // 1vest's alone: neither she nor her adviser reads it.
    for (const w of [await kit.client(), await kit.adviser()]) {
      for (const s of subjects) {
        const seen = await received(w, s, piece.id)
        expect(seen === 'not_found' || seen.length === 0).toBe(true)
      }
    }
    const [line] = await kit.db
      .select({ client: t.timelineEvent.visibleToClient })
      .from(t.timelineEvent)
      .where(
        and(eq(t.timelineEvent.subjectId, order), eq(t.timelineEvent.action, 'document.received')),
      )
    expect(line?.client).toBe('no')
  })

  it('is written by a filing with its reason, on the file only when no order is named', async () => {
    const fileId = await currentFile()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const piece = await register(middle, {
      source: 'email',
      title: 'E-mail du 12/11/2026',
      receivedAt: '2026-11-12',
      reason: 'Attestation reçue par e-mail.',
    })
    expect(piece.visibility).toBe('holder')
    const lines = await received(middle, { kind: 'investor_file', id: fileId }, piece.id)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      source: 'email',
      reason: 'Attestation reçue par e-mail.',
      after: { title: 'E-mail du 12/11/2026', source: 'email', receivedAt: '2026-11-12' },
    })
    const written = await kit.db
      .select({ subject: t.timelineEvent.subjectType, after: t.timelineEvent.after })
      .from(t.timelineEvent)
      .where(eq(t.timelineEvent.action, 'document.received'))
    expect(written.filter((l) => l.after?.documentId === piece.id).map((l) => l.subject)).toEqual([
      'investor_file',
    ])
    // Not a piece of another category, nor one she files herself.
    const other = await register(middle, { category: 'source_of_funds', reason: 'Reçu.' })
    const hers = await register(await kit.client(), { source: 'in_app', receivedAt: null })
    for (const id of [other.id, hers.id]) {
      expect(await received(middle, { kind: 'investor_file', id: fileId }, id)).toEqual([])
    }
  })

  it('is written by the entry’s save that publishes it, with the entry’s reason', async () => {
    const fileId = await currentFile()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const piece = await register(middle, { source: 'email', receivedAt: '2026-11-27' })
    const save = () =>
      saveBlock(kit.db, { ...middle, source: 'email' }, fileId, {
        kind: 'contact',
        data: { phone: '+33612345678' },
        receivedAt: '2026-11-27',
        reason: 'Nouveau numéro donné par e-mail.',
        documentId: piece.id,
      })
    value(await save())
    // A second entry of the same letter publishes nothing more, and writes no second line.
    value(await save())
    const lines = await received(middle, { kind: 'investor_file', id: fileId }, piece.id)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      source: 'email',
      reason: 'Nouveau numéro donné par e-mail.',
      after: { source: 'email', receivedAt: '2026-11-27' },
    })
  })

  it('takes the entry’s day when the filing gave none', async () => {
    const fileId = await currentFile()
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    const piece = await register(middle, { source: 'post', receivedAt: null })
    value(
      await saveBlock(kit.db, { ...middle, source: 'post' }, fileId, {
        kind: 'contact',
        data: { phone: '+33612345679' },
        receivedAt: '2026-11-28',
        reason: 'Nouveau numéro donné par courrier.',
        documentId: piece.id,
      }),
    )
    const lines = await received(middle, { kind: 'investor_file', id: fileId }, piece.id)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({ source: 'post', after: { receivedAt: '2026-11-28' } })
  })

  it('checks the day of a filing its reason publishes, and bounds the title given', async () => {
    const middle = { ...(await kit.middle()), onBehalfOfHolderId: CLIENT_HOLDER }
    for (const [receivedAt, error] of [
      ['2099-01-01', 'future'],
      ['n/a', 'invalid'],
    ]) {
      expect(refusal(await filing(middle, { receivedAt, reason: 'Reçu.' }))).toMatchObject({
        status: 400,
        fields: { receivedAt: error },
      })
    }
    const piece = await register(middle, {})
    expect(
      refusal(
        await publishReceived(kit.db, middle, piece.id, {
          reason: 'Reçu.',
          title: 'x'.repeat(TITLE_MAX + 1),
        }),
      ),
    ).toMatchObject({ status: 400, fields: { title: 'too_long' } })
    // The bound itself is taken.
    value(
      await publishReceived(kit.db, middle, piece.id, {
        reason: 'Reçu.',
        title: 'x'.repeat(TITLE_MAX),
      }),
    )
  })
})

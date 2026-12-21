import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as t from '../db/schema'
import { piecePdf } from '../demo/pieces'
import { withDemoStandIns } from '../documents/demo-store'
import { memoryStorage } from '../documents/storage'
import { fileCompleteness } from '../files/completeness'
import { isPersonKind } from '../files/fields'
import { dataDir } from './funds'
import { seedId } from './ids'
import { seedRows } from './index'
import {
  loadSeedPieces,
  pieceName,
  piecesAt,
  SEED_PIECE_KINDS,
  SEED_PIECE_OWNERS,
  seedPieceKey,
} from './pieces'

/** `SEED_PIECES_WRITE=1` writes the pin from what this code renders, then checks it as usual. */
if (process.env.SEED_PIECES_WRITE === '1') {
  const file = path.join(dataDir, 'seed-pieces.json')
  const before = JSON.parse(readFileSync(file, 'utf8')) as { source: string }
  const pieces: Record<string, { sha256: string; sizeBytes: number; pageCount: number }> = {}
  for (const o of SEED_PIECE_OWNERS) {
    for (const kind of SEED_PIECE_KINDS) {
      const pdf = await piecePdf(kind, o.client, piecesAt(o))
      pieces[pieceName(o.key, kind)] = {
        sha256: pdf.sha256,
        sizeBytes: pdf.sizeBytes,
        pageCount: pdf.pageCount,
      }
    }
  }
  writeFileSync(file, `${JSON.stringify({ source: before.source, pieces }, null, 2)}\n`)
}
const pinned = loadSeedPieces().pieces
const rows = seedRows({}, { people: true })
const of = <T>(table: unknown) => rows.filter(([tb]) => tb === table).flatMap(([, r]) => r) as T[]
type File = { id: string; status: string; holderId: string }
type Block = {
  investorFileId: string
  kind: string
  version: number
  data: Record<string, unknown>
  validatedAt?: Date | null
  confirmedByHolderAt?: Date | null
}
type Doc = {
  id: string
  investorFileId?: string | null
  holderId?: string | null
  title: string
  storageKey: string
  sha256: string
}

// #920, INV-A2: an approved file says « À jour » of each card only if it holds what its rules ask.
describe("the seed's approved person files hold what their field rules ask", () => {
  const blocks = of<Block>(t.fileBlock)
  const docs = of<Doc>(t.document)
  // Approved, then some moved on by the seed (an update due, a restriction): their blocks stay.
  const owned = new Set(SEED_PIECE_OWNERS.map((o) => seedId('investor_file', o.key)))
  const personFiles = of<File>(t.investorFile).filter((f) => owned.has(f.id))

  it('misses no block, no field, a piece included, and holds no blocking point', () => {
    expect(personFiles.length).toBe(SEED_PIECE_OWNERS.length)
    for (const f of personFiles) {
      const held = blocks.filter((x) => x.investorFileId === f.id)
      // The rule `core` reads the file with, the holder's names included (INV-45), at its status:
      // a proof's age is a point at entry, not on a file approved since.
      const read = fileCompleteness(held, { status: f.status, now: new Date('2026-12-08') })
      expect(read.absent, f.id).toEqual([])
      for (const [kind, check] of Object.entries(read.checks)) {
        expect(check?.missing, `${f.id} ${kind}`).toEqual([])
        expect(
          check?.points.filter((p) => p.level === 'blocking'),
          `${f.id} ${kind}`,
        ).toEqual([])
      }
      expect(read.blocking, f.id).toBe(false)
    }
  })

  // D1 `InfosAJourFin`: « Vos informations, confirmées le 12/03/2026 · À jour ». INV-101 says
  // « À jour » of a card only when its holder confirmed every block of it (`recapCards`).
  it('was confirmed by its holder, block by block, the day it was approved', () => {
    for (const f of personFiles) {
      for (const b of blocks.filter((x) => x.investorFileId === f.id && isPersonKind(x.kind))) {
        expect(b.confirmedByHolderAt instanceof Date, `${f.id} ${b.kind}`).toBe(true)
        // A block the seed moved on since (a version 2 awaiting compliance) has its own day.
        if (b.version === 1)
          expect(b.confirmedByHolderAt?.getTime(), `${f.id} ${b.kind}`).toBe(
            b.validatedAt?.getTime(),
          )
      }
    }
  })

  it('names documents of the same file and holder, the seed rows of its pieces', () => {
    for (const f of personFiles) {
      const named = new Set(
        blocks
          .filter((b) => b.investorFileId === f.id)
          .flatMap((b) => JSON.stringify(b.data).match(/"[a-zA-Z]*[dD]ocumentId":"([^"]+)"/g) ?? [])
          .map((m) => m.split(':')[1]?.replaceAll('"', '')),
      )
      expect(named.size, f.id).toBe(3)
      for (const id of named) {
        const doc = docs.find((d) => d.id === id)
        expect(doc?.investorFileId, `${f.id} ${id}`).toBe(f.id)
        // A KYC document is read at its holder's (`authorize`): another's would leak the piece.
        expect(doc?.holderId, `${f.id} ${id}`).toBe(f.holderId)
      }
      // The identity piece's name says the document the block names: a passport is « Passeport ».
      const identity = blocks.find((b) => b.investorFileId === f.id && b.kind === 'identity')
      const piece = docs.find(
        (d) => d.id === (identity?.data.idDocument as { documentId?: string })?.documentId,
      )
      const type = (identity?.data.idDocument as { type?: string })?.type
      expect(piece?.title, f.id).toBe(
        type === 'passport' ? 'Passeport' : 'Carte nationale d’identité',
      )
    }
  })

  it('renders pieces that say what the file holds, handed over before its approval', () => {
    for (const o of SEED_PIECE_OWNERS) {
      const fileId = seedId('investor_file', o.key)
      const data = (kind: string) =>
        blocks.find((b) => b.investorFileId === fileId && b.kind === kind)?.data ?? {}
      const id = data('identity')
      const card = id.idDocument as Record<string, unknown>
      const address = data('contact').address as Record<string, unknown>
      const c = o.client
      expect([c.civility, c.firstNames, c.lastName, c.birthDate, c.birthPlace], o.key).toEqual([
        id.civility,
        id.firstNames,
        id.lastName,
        id.birthDate,
        id.birthPlace,
      ])
      expect([c.idType ?? 'identity_card', c.idNumber, c.idIssuedOn, c.idExpiresOn], o.key).toEqual(
        [card.type, card.number, card.issuedOn, card.expiresOn],
      )
      expect(c.address, o.key).toEqual({
        line1: address.line1,
        postalCode: address.postalCode,
        city: address.city,
      })
      expect([c.iban, c.bic], o.key).toEqual([data('bank_details').iban, data('bank_details').bic])
      // Its approval validated the blocks (a file reopened since keeps that day on them).
      const approved = blocks.find((b) => b.investorFileId === fileId && b.kind === 'identity')
      expect(o.receivedOn < (approved?.validatedAt?.toISOString().slice(0, 10) ?? ''), o.key).toBe(
        true,
      )
    }
  })
})

describe('the pieces render to the bytes the seed pinned', () => {
  it('for every owner and kind', async () => {
    for (const o of SEED_PIECE_OWNERS) {
      for (const kind of SEED_PIECE_KINDS) {
        const pdf = await piecePdf(kind, o.client, piecesAt(o))
        expect(pinned[pieceName(o.key, kind)], pieceName(o.key, kind)).toEqual({
          sha256: pdf.sha256,
          sizeBytes: pdf.sizeBytes,
          pageCount: pdf.pageCount,
        })
      }
    }
    expect(Object.keys(pinned).length).toBe(SEED_PIECE_OWNERS.length * SEED_PIECE_KINDS.length)
  })

  it('puts a piece in the bucket the first time it is read, and nothing for a wrong digest', async () => {
    const store = memoryStorage()
    const pin = pinned['client-1/identity']
    const key = seedPieceKey('client-1', 'identity', pin?.sha256 ?? '')
    // The demo's store, which production and the database tests' kit both use.
    const bytes = await withDemoStandIns(store).read(key)
    expect(bytes?.length).toBe(pin?.sizeBytes)
    expect(store.objects.has(key)).toBe(true)
    const wrong = seedPieceKey('client-1', 'identity', '0'.repeat(64))
    expect(await withDemoStandIns(store).read(wrong)).toBe(null)
    expect(store.objects.has(wrong)).toBe(false)
  })

  it('keeps its page tree in the clear, where the portal counts the pages (`pagesOf`)', async () => {
    const o = SEED_PIECE_OWNERS[0]
    if (!o) throw new Error('no owner')
    const text = Buffer.from((await piecePdf('identity', o.client, piecesAt(o))).bytes).toString(
      'latin1',
    )
    const counts = [...text.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)/g)].map((m) => m[1])
    expect(counts).toEqual(['1'])
  })
})

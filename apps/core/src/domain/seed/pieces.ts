import { readFileSync } from 'node:fs'
import path from 'node:path'
import {
  idTitle,
  PIECE_CATEGORY,
  PIECE_TITLE,
  type PieceClient,
  type PieceKind,
  piecePdf,
} from '../demo/pieces'
import { dataDir } from './funds'
import { seedId } from './ids'
import { CLIENT_1, FIRM_CLIENTS } from './personas'

/**
 * The pieces of the seed's approved files (#920, INV-A2): an approved file holds what its field
 * rules ask (`files/fields.ts`), the documents its blocks name included, so INV-101 says « À jour »
 * of each card. Each person's identity document, proof of address and bank details are the
 * journeys' sample pieces (`demo/pieces.ts`, marked « Exemple de démonstration »), made for that
 * person as the file holds them, received at the adviser's meeting before the approval.
 */
export const SEED_PIECE_KINDS = ['identity', 'address', 'bank'] as const satisfies PieceKind[]
export type SeedPieceKind = (typeof SEED_PIECE_KINDS)[number]

/** A person of the seed whose approved file names pieces, and what those pieces say. */
export type SeedPieceOwner = {
  key: string
  client: PieceClient
  address: { line1: string; postalCode: string; city: string; country: 'FR' }
  /** The adviser's meeting where the pieces were handed over, and the papers' date. */
  receivedOn: string
}

/** The papers' date: the meeting's morning, in Paris. */
export const piecesAt = (owner: SeedPieceOwner) => new Date(`${owner.receivedOn}T09:00:00Z`)

/** The day a proof of address is dated: twelve days before the meeting (`dayOf(at, 12)`). */
export const proofDate = (owner: SeedPieceOwner) =>
  new Date(piecesAt(owner).getTime() - 12 * 86_400_000).toISOString().slice(0, 10)

const BIC = 'DEMOFRPP'
/** `people.ts`'s `FICTITIOUS_IBAN`, which `pieces.test.ts` holds equal to the blocks'. */
const IBAN = 'FR00 0000 0000 0000 0000 0000 000'
/**
 * The meeting where the pieces were handed over: three weeks before the file's approval
 * (12/03/2026 for most; client 1's attestation is of 20/02/2026). Two files of the firm were
 * approved earlier (`people.ts`, `approvedOn`): their meeting is three weeks before theirs.
 */
const MEETING = '2026-02-20'
const MEETINGS: Record<string, string> = {
  'client-delorme': '2023-10-30',
  'client-vetelay': '2023-12-08',
}
/**
 * The identity document a client's file holds in the end, where `people.ts` changes it after the
 * approval: Thibault Lescure's passport, which ended on 23/11/2026 (scenario 2a, PAR-26).
 */
const DOCUMENTS: Record<string, Pick<PieceClient, 'idType' | 'idIssuedOn' | 'idExpiresOn'>> = {
  'client-lescure': { idType: 'passport', idIssuedOn: '2016-11-24', idExpiresOn: '2026-11-23' },
}

/** Client 1, Camille Vasseur: the identity card pass D2 draws (valid until 14/02/2027). */
export const CLIENT_1_PIECES: SeedPieceOwner = {
  key: CLIENT_1.key,
  address: {
    line1: '12 rue de la Démonstration',
    postalCode: '69002',
    city: 'Lyon',
    country: 'FR',
  },
  receivedOn: MEETING,
  client: {
    civility: CLIENT_1.civility as 'Mme',
    firstNames: CLIENT_1.firstNames,
    lastName: CLIENT_1.lastName,
    birthDate: CLIENT_1.birthDate,
    birthPlace: CLIENT_1.birthPlace,
    address: { line1: '12 rue de la Démonstration', postalCode: '69002', city: 'Lyon' },
    idNumber: 'DEMO00000001',
    idIssuedOn: '2017-02-15',
    idExpiresOn: '2027-02-14',
    iban: IBAN,
    bic: BIC,
  },
}

/**
 * The firm's other subscribers who are persons, by their place in `FIRM_CLIENTS` (their
 * address, birth date and card follow it, as `people.ts` wrote them): an identity card valid
 * past 2030, so no update falls due in the demo's window (PAR-10).
 */
export const FIRM_PIECES: SeedPieceOwner[] = FIRM_CLIENTS.flatMap((c, i) => {
  if (c.kind !== 'person') return []
  const address = {
    line1: `${20 + i} rue de la Démonstration`,
    postalCode: '69006',
    city: 'Lyon',
    country: 'FR' as const,
  }
  return [
    {
      key: c.key,
      address,
      receivedOn: MEETINGS[c.key] ?? MEETING,
      client: {
        civility: c.civility,
        firstNames: c.firstNames,
        lastName: c.lastName,
        birthDate: `${1956 + 2 * i}-0${(i % 9) + 1}-1${i % 10}`,
        birthPlace: 'Lyon',
        address: { line1: address.line1, postalCode: address.postalCode, city: address.city },
        idNumber: `DEMO000000${String(40 + i).padStart(2, '0')}`,
        idIssuedOn: '2021-06-01',
        idExpiresOn: '2031-05-31',
        iban: IBAN,
        bic: BIC,
        ...DOCUMENTS[c.key],
      },
    },
  ]
})

export const SEED_PIECE_OWNERS: readonly SeedPieceOwner[] = [CLIENT_1_PIECES, ...FIRM_PIECES]

/** What `data/seed-pieces.json` pins of a piece: the bytes `piecePdf` renders for it. */
export type PinnedPiece = { sha256: string; sizeBytes: number; pageCount: number }
export type SeedPieceFiles = { pieces: Record<string, PinnedPiece> }

export const pieceName = (key: string, kind: SeedPieceKind) => `${key}/${kind}`

export const loadSeedPieces = (): SeedPieceFiles =>
  JSON.parse(readFileSync(path.join(dataDir, 'seed-pieces.json'), 'utf8')) as SeedPieceFiles

/** Where a piece is kept: rendered into the bucket the first time it is read (`withStandIns`). */
export const seedPieceKey = (key: string, kind: SeedPieceKind, sha256: string) =>
  `seed/pieces/${key}/${kind}-${sha256}.pdf`

export const SEED_PIECE_KEY = /^seed\/pieces\/([a-z0-9-]+)\/([a-z]+)-([0-9a-f]{64})\.pdf$/

/** The owner and kind a key names, when it is a seed piece's. */
export function seedPieceOf(
  key: string,
): { owner: SeedPieceOwner; kind: SeedPieceKind; sha256: string } | null {
  const m = SEED_PIECE_KEY.exec(key)
  if (!m) return null
  const owner = SEED_PIECE_OWNERS.find((o) => o.key === m[1])
  const kind = SEED_PIECE_KINDS.find((k) => k === m[2])
  return owner && kind ? { owner, kind, sha256: m[3] as string } : null
}

export const seedPieceId = (key: string, kind: SeedPieceKind) =>
  seedId('document', `piece:${key}:${kind}`)

/**
 * The document rows of an owner's three pieces, filed in their file by their adviser, the
 * holder's to read; and their ids, which the blocks name.
 */
export function seedPieceRows(
  owner: SeedPieceOwner,
  ids: { holderId: string; fileId: string; uploadedBy: string },
  pinned: SeedPieceFiles = loadSeedPieces(),
) {
  const at = piecesAt(owner)
  return SEED_PIECE_KINDS.map((kind) => {
    const pin = pinned.pieces[pieceName(owner.key, kind)]
    if (!pin) throw new Error(`seed: no pinned piece ${pieceName(owner.key, kind)}`)
    return {
      id: seedPieceId(owner.key, kind),
      class: 'kyc',
      category: PIECE_CATEGORY[kind],
      title: kind === 'identity' ? idTitle(owner.client) : PIECE_TITLE[kind],
      holderId: ids.holderId,
      investorFileId: ids.fileId,
      visibility: 'holder',
      storageKey: seedPieceKey(owner.key, kind, pin.sha256),
      mimeType: 'application/pdf',
      sizeBytes: pin.sizeBytes,
      sha256: pin.sha256,
      pageCount: pin.pageCount,
      source: 'upload',
      uploadedBy: ids.uploadedBy,
      publishedAt: at,
      createdAt: at,
    }
  })
}

/** A seed piece rendered from its key, for the bucket (`withDemoStandIns`). */
export const seedPieceStandIn = async (key: string) => {
  const piece = seedPieceOf(key)
  if (!piece) return null
  const pdf = await piecePdf(piece.kind, piece.owner.client, piecesAt(piece.owner))
  return pdf.sha256 === piece.sha256 ? pdf : null
}

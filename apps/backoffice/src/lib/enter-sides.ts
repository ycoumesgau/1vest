import { TWO_SIDES } from './enter-identity'
import type { Reading } from './enter-reading'

/**
 * BO-21 « Identité et pièce d'identité », a card or a permit received on one side (D3 v137
 * `BO-21-saisir-identite-recto`): the reading says the sides it saw (core #357, `sides`); the
 * other side is dropped as its own piece, which joins the same one on the save (core: the
 * block's `documentId` and `backDocumentId`, each a piece held for it).
 */
export const SIDES = ['front', 'back'] as const
export type Side = (typeof SIDES)[number]

/** The piece's own fields, which a side may carry: the number and its days. */
export const PIECE_FIELDS = ['number', 'issuedOn', 'expiresOn'] as const
export type PieceField = (typeof PIECE_FIELDS)[number]

type IdentityRead = NonNullable<Reading['identity']>

/** The side a card or a permit read on one side misses; none for a passport or both sides. */
export function sideMissing(identity: Pick<IdentityRead, 'type' | 'sides'> | null | undefined) {
  if (!identity?.type || !TWO_SIDES.includes(identity.type)) return null
  if (identity.sides === 'front') return 'back' as const
  if (identity.sides === 'back') return 'front' as const
  return null
}

/** The piece's fields the reading left empty: the side not received carries them. */
export const onOtherSide = (identity: IdentityRead | null | undefined): PieceField[] =>
  sideMissing(identity) && identity ? PIECE_FIELDS.filter((k) => !identity[k]) : []

/**
 * The two sides read as one piece: what the first side gave stands, the second adds what it
 * missed, and `added` counts those values (« Verso, 1 information lue », frames.md 1). The first
 * reading as it is, when either side gave no identity.
 */
export function bothSides(first: Reading, second: Reading): { reading: Reading; added: number } {
  const a = first.identity
  const b = second.identity
  if (!a || !b) return { reading: first, added: 0 }
  const given = (v: unknown) => v !== null && v !== undefined && v !== ''
  const merged = { ...b } as Record<string, unknown>
  for (const [k, v] of Object.entries(a)) if (given(v)) merged[k] = v
  const added = Object.entries(b).filter(
    ([k, v]) => k !== 'sides' && given(v) && !given((a as Record<string, unknown>)[k]),
  ).length
  return { reading: { ...first, identity: { ...(merged as IdentityRead), sides: 'both' } }, added }
}

/**
 * The second side's reading with only what it added to the first: the values the first gave are
 * left out, so filling the fields from it never brings back one the person cleared.
 */
export function addedOf(first: Reading, second: Reading): Reading {
  const a = (first.identity ?? {}) as Record<string, unknown>
  const b = second.identity
  if (!b) return { ...first, identity: null }
  const given = (v: unknown) => v !== null && v !== undefined && v !== ''
  const only = Object.fromEntries(Object.entries(b).map(([k, v]) => [k, given(a[k]) ? null : v]))
  return { ...first, identity: only as IdentityRead }
}

/**
 * « Ouvrir une demande » beside the side missing, for one who may open a request on this order
 * (`request_info`, as the page's own button); none for another.
 */
export const askOther = (s: { id: string; actions: readonly string[] }) =>
  s.actions.includes('request_info') ? `/souscriptions/${encodeURIComponent(s.id)}/demande` : null

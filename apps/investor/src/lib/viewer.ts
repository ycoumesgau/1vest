import { type Fund, type Holder, holderRole, type Position } from './core'

/**
 * INV-21 for who reads a position without signing for its holder (#897, D1 suite v10
 * `PositionLecteur`): neither « Demander un rachat » nor « Transférer des parts », but a quiet
 * line naming who holds the units and who asks. A person's units are asked from her own space;
 * an entity's by a person who signs for it. None for a signatory.
 */
export type ViewerLine = {
  key: 'inv.pos.viewer.person' | 'inv.pos.viewer.entity' | 'inv.pos.viewer.unnamed'
  name: string
}

export function viewerLine(
  holder: Pick<Holder, 'type' | 'person'> & { organisation?: { legalName: string } | null },
  role: string | null,
): ViewerLine | null {
  if (role === 'signatory') return null
  const entity = holder.type === 'legal_entity'
  const name = entity
    ? (holder.organisation?.legalName ?? '').trim()
    : holder.person
      ? `${holder.person.firstNames} ${holder.person.lastName}`.trim()
      : ''
  // No name to give, no line: never « détenues par . ».
  if (!name) return null
  return { key: entity ? 'inv.pos.viewer.entity' : 'inv.pos.viewer.person', name }
}

/**
 * Whether a position's class takes a redemption request today, read as `core`'s `classTerms`
 * opens it (an evergreen fund whose rules give a frequency, from its first day) from the fund's
 * published liquidity, on units held at a known NAV: where a signatory would be offered a request,
 * the reader is told who asks (#897).
 */
export function takesRequests(
  fund: Pick<Fund, 'fundType' | 'liquidity'> | null | undefined,
  p: Pick<Position, 'unitsScaled' | 'nav'>,
  today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date()),
): boolean {
  const from = fund?.liquidity?.from ?? null
  return (
    fund?.fundType === 'evergreen' &&
    Boolean(fund.liquidity?.redemption) &&
    (from === null || from <= today) &&
    p.unitsScaled > 0 &&
    p.nav !== null
  )
}

/**
 * A prepared request to confirm (D1 `RachatConfirmer`): confirmed by a signatory of the holder
 * alone, `core` refusing anyone else (#897). Null for a signatory, who confirms; for a reader the
 * line that names who holds the units and who asks, or, with no name to give, one that names none.
 */
export function confirmsOrReads(
  holder:
    | (Pick<Holder, 'type' | 'person'> & { organisation?: { legalName: string } | null })
    | null,
  role: string | null,
): ViewerLine | null {
  if (role === 'signatory') return null
  return (holder && viewerLine(holder, role)) ?? { key: 'inv.pos.viewer.unnamed', name: '' }
}

/** `confirmsOrReads` for the session, its role on the holder read from `core` (#897). */
export async function readerOf(
  holder:
    | (Pick<Holder, 'type' | 'person'> & { organisation?: { legalName: string } | null })
    | null,
) {
  return confirmsOrReads(holder, await holderRole())
}

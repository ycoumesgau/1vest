// A section's lines as its page draws them (D1 (suite) v29 point 1): « Fournir » on a piece to
// provide, « Remplacer » on one refused or received, to whoever may fill the file; the zone's
// title and hint; the phone only for a piece of a page or two of the file.

import { describe, expect, it, vi } from 'vitest'
import type { EntityFileItem } from './entity-file'

const places: unknown[] = []
vi.mock('@/components/file/capture-actions', () => ({
  openCaptureLink: async (place: unknown) => {
    places.push(place)
    return { ok: false }
  },
  captureLinkState: async () => null,
}))
const { sectionPieces } = await import('./section-pieces')
const { texts } = await import('./text')

const x = texts('fr')
const CAN = { provide: false, replace: false, assign: false, waive: false, write: false }
const item = (over: Partial<EntityFileItem>): EntityFileItem => ({
  id: 'r-1',
  kind: 'articles_of_association',
  on: 'file',
  section: 'identity',
  status: 'requested',
  addressee: null,
  dueOn: null,
  dueWhen: null,
  providedAt: null,
  acceptedAt: null,
  source: 'upload',
  rejection: null,
  messages: 0,
  linksProposed: 0,
  partial: null,
  can: CAN,
  ...over,
})
const FILE = { canFill: true, holderId: 'h-1', fileId: 'f-1' }
const one = (over: Partial<EntityFileItem>, file = FILE) => sectionPieces([item(over)], file, x)[0]

describe('sectionPieces', () => {
  it('offers « Fournir » on a piece to provide, « Remplacer » on one refused or received', () => {
    expect(one({ can: { ...CAN, provide: true } })?.gesture).toBe('provide')
    expect(one({ status: 'refused', can: { ...CAN, replace: true } })?.gesture).toBe('replace')
    expect(one({ status: 'received', can: { ...CAN, replace: true } })?.gesture).toBe('replace')
    // Sent for review: replaced until 1vest accepts it. Accepted, or out of the reader's rights:
    // no gesture.
    expect(one({ status: 'in_review', can: { ...CAN, replace: true } })?.gesture).toBe('replace')
    expect(one({ status: 'accepted' })?.gesture).toBeNull()
    expect(one({ status: 'requested' })?.gesture).toBeNull()
    expect(one({ can: { ...CAN, provide: true } }, { ...FILE, canFill: false })?.gesture).toBeNull()
  })

  it('titles the zone as the frame does, « Signés et datés » for the articles alone', () => {
    const articles = one({ can: { ...CAN, provide: true } })
    expect(articles?.drop).toBe('Glissez ici les statuts à jour')
    expect(articles?.hint).toBe('Signés et datés. PDF, JPEG, PNG ou HEIC, 20 Mo au plus')
    const accounts = one({ kind: 'annual_accounts', can: { ...CAN, provide: true } })
    expect(accounts?.drop).toBe('Glissez ici les comptes annuels complets')
    expect(accounts?.hint).toBe('PDF, JPEG, PNG ou HEIC, 20 Mo au plus')
    // The section's lines of « Détention et contrôle », as v30 2 names them.
    expect(one({ kind: 'ownership_chart', can: { ...CAN, provide: true } })?.title).toBe(
      'Organigramme de détention',
    )
    expect(one({ kind: 'share_register', can: { ...CAN, provide: true } })?.title).toBe(
      'Table de capitalisation',
    )
    expect(one({ kind: 'translations', can: { ...CAN, provide: true } })?.drop).toBe(
      'Glissez ici le document',
    )
  })

  it('offers the phone for a piece of the file of a page or two, as a proof on its item', async () => {
    const articles = one({ can: { ...CAN, provide: true } })
    await articles?.capture?.open()
    expect(places).toEqual([
      { holderId: 'h-1', fileId: 'f-1', category: 'proof', requirementId: 'r-1' },
    ])
    // The annual accounts run to dozens of pages; an item of the order has no file to bind to.
    expect(
      one({ kind: 'annual_accounts', can: { ...CAN, provide: true } })?.capture,
    ).toBeUndefined()
    expect(one({ on: 'order', can: { ...CAN, provide: true } })?.capture).toBeUndefined()
    expect(one({ status: 'accepted' })?.capture).toBeUndefined()
  })

  it('reads the annual accounts of the file once filed, and nothing else (v29 point 1)', () => {
    expect(one({ kind: 'annual_accounts', can: { ...CAN, provide: true } })?.reads).toBe(true)
    expect(one({ can: { ...CAN, provide: true } })?.reads).toBeUndefined()
    expect(
      one({ kind: 'annual_accounts', on: 'order', can: { ...CAN, provide: true } })?.reads,
    ).toBeUndefined()
  })
})

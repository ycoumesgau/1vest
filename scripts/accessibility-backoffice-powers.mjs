/**
 * BO-42 « 4. Pouvoirs » (#1054, D3 v216 `BO-42-pouvoirs-etats`), for the accessibility test: the
 * registers' entity file (Holding Ardoise SAS) with a joint signature rule, Hélène Marvaud's
 * power accepted on the Kbis extract, a representative's power to decide with no document (the
 * panel « Accepter le pouvoir » with a piece to attach), and an authorised signatory to decide;
 * its draft beside, out of review (state 9). The panels are audited open by their address
 * (`POWERS_RECORDS`). Invented people. The shapes are the domain API's
 * (`apps/backoffice/src/lib/powers.ts`).
 */
import { ENTITY_DRAFT_ID, ENTITY_FILE_ID } from './accessibility-backoffice-registers.mjs'

const HELENE = 'a1c3e5f7-0000-4000-8000-0000000000a1'
const MATHIS = 'a1c3e5f7-0000-4000-8000-0000000000a6'
const ODILE = 'a1c3e5f7-0000-4000-8000-0000000000a7'
const COMPLIANCE = { id: 'user-staff-compliance', name: 'Claire Dumontel' }
const KBIS = {
  documentId: 'c3e5a7b9-0000-4000-8000-0000000000c3',
  title: 'Extrait Kbis',
  date: '2026-10-28T09:00:00.000Z',
}
const DELEGATION = {
  documentId: 'c3e5a7b9-0000-4000-8000-0000000000c4',
  title: 'Délégation de pouvoir',
  date: '2026-01-10T09:00:00.000Z',
}
const lid = (n) => `e5a7c9d1-0000-4000-8000-0000000000${n}`

const signatory = (s) => ({
  civility: 'M.',
  role: 'legal_representative',
  roleTitle: null,
  delegate: false,
  document: null,
  decision: 'to_decide',
  decidedBy: null,
  decidedAt: null,
  reason: null,
  cancelled: null,
  addedInBlock1: false,
  ...s,
})

const powers = (decidable) => ({
  decidable,
  rule: 'two_of_n',
  limit: null,
  ruleSource: null,
  ruleMet: false,
  signatories: [
    signatory({
      linkId: lid('01'),
      personId: HELENE,
      name: 'Hélène Marvaud',
      civility: 'Mme',
      document: KBIS,
      decision: 'accepted',
      decidedBy: COMPLIANCE,
      decidedAt: '2026-11-04T10:12:00.000Z',
    }),
    signatory({ linkId: lid('02'), personId: MATHIS, name: 'Mathis Lorrain' }),
    signatory({
      linkId: lid('03'),
      personId: ODILE,
      name: 'Odile Faverne',
      civility: 'Mme',
      role: 'authorised_signatory',
      document: DELEGATION,
    }),
  ],
  pieces: decidable ? [KBIS] : [],
  open: decidable ? 2 : 0,
})

/** The panels of block 4 (D3 v216), each audited open on the file in review. */
export const POWERS_RECORDS = [
  `${ENTITY_FILE_ID}?accepter-pouvoir=${lid('02')}`,
  `${ENTITY_FILE_ID}?refuser-pouvoir=${lid('03')}`,
]

/** Adds block 4 to the stand-in's reads: the file in review, and its draft beside. */
export function withPowersReads(reads) {
  reads[`files/${ENTITY_FILE_ID}/powers`] = powers(true)
  reads[`files/${ENTITY_DRAFT_ID}/powers`] = powers(false)
  // The review's counts, as `core` adds block 4 to them (« Avant la décision »).
  const review = reads[`files/${ENTITY_FILE_ID}`].review
  if (review) {
    review.open = { ...review.open, powers: 2 }
    review.signature = { rule: 'two_of_n', accepted: 1, toDecide: 2, met: false }
  }
}

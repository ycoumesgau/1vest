import type * as t from '../db/schema'

/**
 * INV-71 « Mettre à jour » (D1 v249 `EntitesMiseAJour`, D1 (suite) v52 12, v61 4): the update of
 * an entity's approved file, as a person's (S-E, `files/update.ts`). Opened by the team, or by
 * the review date, the file is `update_due` (`restricted` once its delay passed); its sections
 * are written by the ordinary entity-file writes (« Enregistrer », #1176), each card is confirmed
 * as still exact or changed, and the update leaves for 1vest with its code
 * (`entity-update-service.ts`). Pure here: no database, so the entity-file writes may import it.
 */

type FileStatus = (typeof t.investorFileStatus.enumValues)[number]

/** The statuses of a file whose update is open: written by the team, not yet sent. */
export const UPDATE_OPEN: readonly FileStatus[] = ['update_due', 'restricted']

/** Whether the file's update is open, so that the entity-file writes accept it (#1176). */
export const updateOpen = (file: { status: FileStatus | string | null }): boolean =>
  UPDATE_OPEN.includes(file.status as FileStatus)

/**
 * The statuses in which the team writes in its entity's file: open to it (`OPEN_TO_HOLDER`), or
 * its update open, overdue included (`restricted`: the sections opened from the update write
 * there, #1224). `entity-update.test.ts` holds it to those two lists.
 */
export const TEAM_OPEN: readonly string[] = ['draft', 'info_requested', 'update_due', 'restricted']

/** The cards of the update, in the frame's order (D1 v249 `EntitesMiseAJour`). */
export const CARDS = ['identity', 'ownership', 'people', 'tax', 'funds_and_account'] as const
export type Card = (typeof CARDS)[number]

/** The line « C'est toujours exact » writes on the file, its card named in `after.section`. */
export const CARD_CONFIRMED = 'entity_update.section_confirmed'
/** The line the update was sent with, by a member of the team (never the holder's own). */
export const UPDATE_SENT = 'entity_update.sent'
/** What the update's code is sealed for: never a person's confirmation of her file. */
export const UPDATE_ACT = 'entity_update'

/**
 * The team's lines that change a card, by card: what « Enregistrer » writes in each section of
 * the entity's file. Compliance's own decisions (a link validated, a power accepted) change
 * nothing the team wrote, so they are not here. `file.block_saved` goes by its block's kind
 * (`BLOCK_CARD`) and an item's piece by its kind (`sectionOf`).
 */
export const ACTION_CARD: Readonly<Record<string, Card>> = {
  'entity_file.registry_error_reported': 'identity',
  'entity_file.accounts_read': 'identity',
  'file.link_added': 'ownership',
  'file.link_client_corrected': 'ownership',
  'file.other_means_control_added': 'ownership',
  'entity_file.signature_rule_saved': 'ownership',
  'entity_file.person_added': 'people',
  'entity_file.person_removed': 'people',
  'entity_file.person_restored': 'people',
  'entity_file.person_card_saved': 'people',
  'entity_file.person_piece_withdrawn': 'people',
  'entity_file.new_person_piece_withdrawn': 'people',
  'entity_file.tax_status_confirmed': 'tax',
  'entity_file.tax_status_reopened': 'tax',
  'entity_file.tax_form_sent': 'tax',
  'entity_file.tax_form_signed': 'tax',
  'entity_file.funds_account_saved': 'funds_and_account',
  'entity_file.funds_piece_withdrawn': 'funds_and_account',
}

/**
 * A person's new identity piece (`after.personId`): a piece renewed, which the frame shows on a
 * confirmed card (« Nouvelle pièce d'identité d'… déposée le … », D1 suite v52 12 a), as an
 * item's piece filed: neither changes what the file says.
 */
export const PIECE_RENEWED = 'entity_file.person_identity_saved'

/** The card of a block saved (`file.block_saved`, `after.kind`). */
export const BLOCK_CARD: Readonly<Record<string, Card>> = {
  identity: 'identity',
  tax_residence: 'tax',
  bank_details: 'funds_and_account',
}

/**
 * A card as the page shows it (D1 v249 four states, v52 12 a): `to_confirm` while an item is owed
 * (an expired piece « s'ouvre de lui-même », « Fournir ») or nobody confirmed it and nothing
 * changed; else `changed` once the team wrote in its section since the update opened (« Modifié
 * par vous le … »), or `confirmed` (« C'est toujours exact », or a piece renewed: « Nouvelle pièce
 * … déposée le … »).
 */
export type CardState = 'to_confirm' | 'confirmed' | 'changed' | 'in_progress'

/**
 * `in_progress` (D1 (suite) v61 4 e): « Modifier » opened the card's section, something changed
 * there and nobody saved it yet (« Modification en cours »), whatever the card owes.
 */
export function cardState(input: {
  confirmed: boolean
  changed: boolean
  renewed: boolean
  owed: number
  inProgress?: boolean
}): CardState {
  if (input.inProgress) return 'in_progress'
  if (input.owed > 0) return 'to_confirm'
  if (input.changed) return 'changed'
  return input.confirmed || input.renewed ? 'confirmed' : 'to_confirm'
}

/**
 * « Envoyer à 1vest » opens once every card is confirmed or changed (v52 12 a); a card in
 * progress keeps it closed (« Encore 1 carte à finir », (suite) v61 4 e).
 */
export const sendable = (states: readonly CardState[]): boolean =>
  states.length > 0 && states.every((s) => s === 'confirmed' || s === 'changed')

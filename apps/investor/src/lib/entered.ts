import type { Block } from './core'
import type { Texts } from './text'

type Entered = Pick<Block, 'source' | 'createdAt' | 'replacesIban'>

/**
 * #345: how 1vest received the RIB of an account it entered for her. D3 v133 takes a bank entry
 * from a letter or an e-mail only (no phone), so any other staff source reads as an e-mail.
 */
export const channelOf = (b: Pick<Block, 'source'>) =>
  b.source === 'backoffice_from_post' ? ('post' as const) : ('email' as const)

/** The last four digits of the account it replaces, once `core` names it. */
export const replacedEnd = (b: Pick<Block, 'replacesIban'>) => {
  const compact = (b.replacesIban ?? '').replace(/\s+/g, '')
  return compact ? compact.slice(-4) : null
}

/**
 * The mark under the new IBAN (D1 v233 `DossierCompteSaisi`, `InfosAJourCompteSaisi`, v234
 * `DossierCompteSaisiEmail`): « Saisi par 1vest le …, d'après le RIB reçu par courrier · il
 * remplace le compte se terminant par 0233 ».
 */
export function enteredMark(b: Entered, x: Texts) {
  const mark = x.say(`inv.entered.mark.${channelOf(b)}`, { date: x.day(b.createdAt) })
  const last = replacedEnd(b)
  return last ? x.say('inv.entered.mark.replaces', { mark, last }) : mark
}

const grouped = (iban: string) => iban.replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ')

/**
 * An account 1vest entered is always labelled « (fictif) », as D1 v233 and v234 draw it (an IBAN
 * passing mod 97, D3 v134): `isDemoIban` reads what she types herself, not what staff enter.
 */
export const enteredIban = (b: Pick<Block, 'data'>) =>
  grouped(typeof b.data.iban === 'string' ? b.data.iban : '')

/** INV-50's value for that account (D1 v233 `InfosAJourCompteSaisi`). */
export const enteredValue = (b: Pick<Block, 'data'>, x: Texts) =>
  x.say('inv.entered.info.value', { iban: enteredIban(b) })

/**
 * INV-106's meta for that account (D1 v234 `MiseAJourCompteSaisi`): « Nouveau compte (fictif) …,
 * saisi par 1vest le … d'après le RIB reçu par courrier. Il remplace le compte se terminant par
 * 0233. »
 */
export function enteredMeta(b: Entered & Pick<Block, 'data'>, x: Texts) {
  const account = x.say('inv.entered.update.account', { iban: enteredIban(b) })
  const by = x.say(`inv.entered.update.by.${channelOf(b)}`, { date: x.day(b.createdAt) })
  const last = replacedEnd(b)
  return [`${account}, ${by}`, last ? x.say('inv.entered.update.replaces', { last }) : '']
    .filter(Boolean)
    .join(' ')
}

/**
 * The last sentence of INV-50's banner, by how the order is paid: by transfer (D1 v233), or by
 * direct debit, whose mandate ends at her code (v235 `InfosAJourCompteSaisiPrelevement`).
 */
export const paymentSentence = (method: string | undefined, x: Texts) =>
  x.say(method === 'direct_debit' ? 'inv.entered.info.debit' : 'inv.entered.info.transfer')

/**
 * An account she confirmed that our teams check (D1 v235 `InfosAJourCompteControle`): back on
 * INV-50 from the code, « Confirmé par vous le …, en cours de contrôle ».
 */
export const inChecking = (
  b: Pick<Block, 'kind' | 'status' | 'confirmedByHolderAt' | 'awaitsCode'>,
) =>
  b.kind === 'bank_details' &&
  b.status === 'pending_validation' &&
  Boolean(b.confirmedByHolderAt) &&
  b.awaitsCode !== true

export const checkingMark = (b: Pick<Block, 'confirmedByHolderAt'>, x: Texts) =>
  x.say('inv.entered.info.checking.mark', { date: x.day(b.confirmedByHolderAt ?? '') })

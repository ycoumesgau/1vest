import { keys, t } from '@1vest/i18n'
import { amountOf } from '@1vest/portal/redemptions/figures'
import type { Holder } from './core'
import { longDay } from './dealing'
import { writeHref } from './file-refused'
import type { Texts } from './text'

/**
 * INV-26's server side (lot 7, #439 step 2): the page's texts as templates for its client parts,
 * and the sentences it writes itself from `core`'s dates.
 */

/** Every `inv.rach.*` text in the page's language, as templates. */
export function redemptionTexts(x: Texts): Record<string, string> {
  return Object.fromEntries(
    keys.filter((key) => key.startsWith('inv.rach.')).map((key) => [key, t(key, x.l)]),
  )
}

/** « 126,175 » from a scaled number of units. */
export const scaledText = (scaled: number, decimals: number, x: Texts) =>
  (scaled / 10 ** decimals).toLocaleString(x.l === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: decimals,
  })

/** « 158,51 € », a unit value with its cents, from `core`'s decimal text. */
export const navMoney = (value: string, currency: string, x: Texts) =>
  x.money(amountOf(1, 0, value), currency)

/** « FR76 0000 DEMO 0000 0000 0000 042 », an IBAN by groups of four. */
export const ibanText = (iban: string) => iban.replace(/(.{4})(?=.)/g, '$1 ')

/**
 * Her adviser's name and how to write to them, from her holder: « Écrire à mon conseiller » (D1
 * suite v66, #1258), for an entity « Au nom de » it (3 c); else the address the adviser shows.
 * From an order, « Une souscription » and that order.
 */
export function adviserOf(holder: Holder | null, subscriptionId?: string) {
  const name = holder?.referent?.name ?? null
  const email = holder?.referent?.email
  const form = subscriptionId
    ? writeHref(holder, 'subscription', subscriptionId)
    : writeHref(holder)
  return name
    ? { name, writeHref: form ?? (email ? `mailto:${email}` : '/profil/conseiller') }
    : null
}

/** The dates of a request, written: « Vendredi 31/12/2027 », in a sentence « jeudi 31/12/2026 ». */
export function datesText(dates: { lastDay: string; centralisation: string }, x: Texts) {
  return {
    last: longDay(dates.lastDay, x),
    lastInline: longDay(dates.lastDay, x, false),
    central: longDay(dates.centralisation, x),
    centralInline: longDay(dates.centralisation, x, false),
    centralShort: x.day(dates.centralisation),
  }
}

/** A request that has ended (D1 v250 and v255 `RachatTermineeEtats`): executed, in part or not, or cancelled. */
export const ENDED_STATUSES: readonly string[] = [
  'executed',
  'partly_executed',
  'not_executed',
  'cancelled',
]
export const hasEnded = (status: string) => ENDED_STATUSES.includes(status)

/** Today in Paris, `YYYY-MM-DD` (`en-CA` writes the ISO order). */
export const parisToday = (now: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)

/**
 * Which words say how she confirmed a request (D1 v256 #641): '' for the code by e-mail (or
 * unsaid), `.face` for Face ID, `.face.android` for the fingerprint or face of an Android phone.
 */
export function confirmedBy(
  how: { method: 'email_code' | 'face_id'; platform?: 'ios' | 'android' } | null | undefined,
): '' | '.face' | '.face.android' {
  if (how?.method !== 'face_id') return ''
  return how.platform === 'android' ? '.face.android' : '.face'
}

/**
 * D1 v250 « Faire une nouvelle demande » on an ended request: a signatory's, as INV-21's
 * « Demander un rachat »; `core` refuses a viewer or a preparer the request (#897).
 */
export const againHref = (positionId: string | null, role: string | null): string | null =>
  positionId && role === 'signatory'
    ? `/portefeuille/${encodeURIComponent(positionId)}/rachat`
    : null

import type { Locale } from '@1vest/i18n'
import type { SelectOption } from '@1vest/ui'
import type { ClientLine, Fund, StartOptions } from './core'
import { day, say } from './format'
import { firmClasses } from './fund'

/**
 * PAR-31 step 1 before the click (#897, D2 v197 PAR-avant-clic 1 b and 4): a client whose file is
 * restricted, and a class this subscriber cannot take, stay in their list, greyed, with `core`'s
 * reason in a few words. A class no client of the firm may take now (closed to the firm or to
 * subscription, outside the agreement) is not offered at all: the help says so.
 */

/** The refusals a class is greyed for: they hold for this subscriber, not for every client. */
const GREYED = new Set(['holder_kind', 'professional_only', 'not_eligible'])

/** « Réservée aux compagnies d'assurance », « Pas ouverte aux sociétés »… (rules of 4). */
function holderKindReason(kinds: string[], holderType: string, l: Locale) {
  if (kinds.length > 0 && kinds.every((k) => k === 'insurer'))
    return say('partner.journey.class.insurers', l)
  return holderType === 'person'
    ? say('partner.journey.class.no_persons', l)
    : say('partner.journey.class.no_companies', l)
}

export type ClassOption = SelectOption & { fundId: string }

/**
 * The classes of step 1 for this holder: the firm's classes of the funds open to subscription,
 * each greyed with its reason when `core` would refuse it to this subscriber, and those it would
 * refuse to any client left out. Without `core`'s answer, the firm's classes as before.
 */
export function classOptions(
  funds: Fund[],
  options: StartOptions | null,
  holderType: 'person' | 'legal_entity',
  l: Locale,
): ClassOption[] {
  const refused = new Map(options?.classes.map((c) => [c.shareClassId, c.refused]) ?? [])
  return funds
    .filter((f) => f.openForSubscription)
    .flatMap((f) =>
      firmClasses(f).flatMap((c): ClassOption[] => {
        const why = options ? refused.get(c.id) : null
        // Absent from `core`'s answer, or refused to every client: not offered.
        if (why === undefined || (why !== null && !GREYED.has(why))) return []
        const label = say('partner.journey.fund.class', l, { fund: f.name, code: c.code })
        if (why === null) return [{ value: c.id, label, reason: c.isin ?? undefined, fundId: f.id }]
        const reason =
          why === 'holder_kind'
            ? holderKindReason(c.subscriberKinds, holderType, l)
            : say(`partner.journey.class.${why as 'professional_only' | 'not_eligible'}`, l)
        return [{ value: c.id, label, reason, disabled: true, fundId: f.id }]
      }),
    )
}

/**
 * A client of step 1's list: greyed, with since when, when every file of theirs is restricted;
 * greyed « Dossier refusé le … » once 1vest refused it (#1009, D2 v202 1 b), `core` taking no
 * order then.
 */
export function clientOption(
  line: Pick<ClientLine, 'id' | 'name' | 'type' | 'file'>,
  l: Locale,
): SelectOption {
  if (line.file?.status === 'rejected')
    return {
      value: line.id,
      label: line.name,
      disabled: true,
      reason: rejectedReason(line.file.rejectedOn ?? null, l),
    }
  if (line.file?.status === 'restricted')
    return {
      value: line.id,
      label: line.name,
      disabled: true,
      reason: restrictedReason(line.file.restrictedAt ?? null, l),
    }
  return {
    value: line.id,
    label: line.name,
    reason: say(
      line.type === 'person' ? 'partner.client.person' : 'partner.client.organisation',
      l,
    ),
  }
}

/** « Opérations restreintes depuis le … » (D2 v197 1 b), or without the date when unknown. */
export function restrictedReason(since: string | null, l: Locale) {
  return since
    ? say('partner.journey.client.restricted.since', l, { date: day(since, l) })
    : say('partner.journey.client.restricted', l)
}

/** « Dossier refusé le … » (D2 v202 1 b), or the list's label alone when the day is not read. */
export function rejectedReason(on: string | null, l: Locale) {
  return on
    ? say('partner.journey.client.rejected.since', l, { date: day(on, l) })
    : say('partner.client.file.rejected', l)
}

/**
 * Why a client asked for by URL cannot be chosen, from `core`'s answer (D2 v202 1 c, #897,
 * #1009): refused by 1vest on a day, or restricted since when; the step then opens on no
 * client, this line under the empty field. Null when `core` takes an order for them.
 */
export function askedClientReason(
  options: Pick<
    StartOptions,
    'fileRestricted' | 'restrictedAt' | 'fileRejected' | 'fileRejectedOn'
  > | null,
  name: string,
  l: Locale,
): string | null {
  if (options?.fileRejected)
    return options.fileRejectedOn
      ? say('partner.journey.asked.rejected', l, { name, date: day(options.fileRejectedOn, l) })
      : say('partner.journey.asked.rejected.undated', l, { name })
  if (!options?.fileRestricted) return null
  return options.restrictedAt
    ? say('partner.journey.asked.restricted', l, { name, date: day(options.restrictedAt, l) })
    : say('partner.journey.asked.restricted.undated', l, { name })
}

/** Above this many clients, step 1's client field is one to type in (D2 v211 PAR-31-revue). */
export const MANY_CLIENTS = 15
/** The value of step 1's « Créer un nouveau client » (D2 v211): no holder bears it. */
export const NEW_CLIENT = 'nouveau'

/** Step 1's subscriber card of the client in their own name (D2 v211 `PAR-31-etats`). */
export const OWN = 'own'

/**
 * The part a fund's page gave (`?part=`, D2 v211 PAR-31-revue 2), if the firm may still take it:
 * its fund, by its name and its short name, and its code. Null otherwise: the step opens as from
 * the menu.
 */
export function partFrom(
  funds: Fund[],
  part: string | null,
): { id: string; fundId: string; fund: string; short: string; code: string } | null {
  if (!part) return null
  for (const f of funds) {
    if (!f.openForSubscription) continue
    const c = firmClasses(f).find((k) => k.id === part)
    if (c)
      return { id: c.id, fundId: f.id, fund: f.name, short: f.shortName ?? f.name, code: c.code }
  }
  return null
}

/**
 * « Cette part n'est pas ouverte à [souscripteur] : [raison]. … » (D2 v211 PAR-31-revue 3): the
 * class kept in the field is greyed for this subscriber, with the reason of its option.
 */
export function closedTo(
  option: { disabled?: boolean; reason?: string } | undefined,
  subscriber: string,
  l: Locale,
): string | null {
  if (!option?.disabled || !option.reason) return null
  const reason = `${option.reason.charAt(0).toLocaleLowerCase(l)}${option.reason.slice(1)}`
  return say('partner.journey.class.closed_to', l, { subscriber, reason })
}

const UUID = /^[0-9a-f-]{36}$/i

/**
 * PAR-22 opened from step 1's « Créer un nouveau client » (`back`): step 1 of the new subscription
 * again, the client just created chosen, the part it had, and the toast's mark (D2 v211
 * PAR-31-revue 4). Only ids go in the address, and never another page; null otherwise.
 */
export function subscriptionBack(back: boolean, part: string | null, holderId: string) {
  if (!back || !UUID.test(holderId)) return null
  const keep = part && UUID.test(part) ? `&part=${part}` : ''
  return `/souscriptions/nouvelle?client=${holderId}${keep}&ajout=1`
}

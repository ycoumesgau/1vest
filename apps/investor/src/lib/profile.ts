import type { MessageKey } from '@1vest/i18n'
import { ofName } from '@1vest/ui'
import type { Holder, InvestorFile } from './core'
import type { Dossier } from './dossier'
import type { Texts } from './text'

/** A card of INV-100 (D1 v219 `Profil`): read only, its badge and its lines. */
export type ProfileCard = {
  status: { tone: 'success' | 'warning' | 'info' | 'error'; label: string }
  items: { label: string; value: string }[]
}

export type Profile = {
  name: string
  /** « Cliente d’Hélianthe Patrimoine, avec Julien Abadie », « Cliente en direct, sans conseiller ». */
  subtitle: string | null
  identity: (ProfileCard & { foot: string }) | null
  contact: ProfileCard | null
  /** « Votre espace »: the file in one line, and her adviser. */
  space: { dossier: string; adviser: string }
}

const PIECES = ['identity_card', 'passport', 'residence_permit']

/**
 * The demo's firms whose h is mute, as the canvases write them (« Cliente d’Hélianthe
 * Patrimoine », D1 v227): the spelling does not tell a mute h from an aspirated one, so the
 * elided form is kept with the name rather than guessed by a rule.
 */
const ELIDED = new Set(['Hélianthe Patrimoine'])
const ofFirm = (firm: string, x: Texts) =>
  ELIDED.has(firm) ? x.say('ui.of.vowel', { name: firm }) : ofName(firm, x.l)

/**
 * INV-100 « Profil » from the file INV-101 reads (D1 v219 `Profil`): the identity and the
 * contact details as they stand, without who entered each line, and the space's list.
 */
export function profileOf(
  holder: Holder | null,
  displayName: string,
  file: InvestorFile | null,
  dossier: Dossier | null,
  x: Texts,
): Profile {
  const person = holder?.person
  const name = person ? `${person.firstNames.split(' ')[0]} ${person.lastName}` : displayName
  const adviser = holder?.referent?.name
  const firm = holder?.adviserFirm?.name
  const card = (id: string, keys: MessageKey[]): ProfileCard | null => {
    const found = dossier?.cards.find((c) => c.id === id)
    if (!found) return null
    const labels = keys.map((k) => x.say(k))
    return {
      status: found.status,
      items: labels.flatMap((label) => {
        const item = found.items.find((i) => i.label === label)
        return item ? [{ label, value: item.value }] : []
      }),
    }
  }
  const identity = card('c-identity', ['inv.recap.name', 'inv.recap.born', 'inv.recap.nationality'])
  const piece = file?.blocks.find((b) => b.kind === 'identity')?.data.idDocument
  const type =
    piece && typeof piece === 'object' ? String((piece as { type?: unknown }).type ?? '') : ''
  return {
    name,
    subtitle:
      adviser && firm
        ? x.say(person?.civility === 'Mme' ? 'inv.profile.client.f' : 'inv.profile.client.m', {
            ofFirm: ofFirm(firm, x),
            adviser,
          })
        : // A direct client (D1 v227 `ProfilDirect`); a space without a holder says nothing.
          person
          ? x.say(person.civility === 'Mme' ? 'inv.profile.direct.f' : 'inv.profile.direct.m')
          : null,
    identity: identity && {
      ...identity,
      foot: x.say(
        PIECES.includes(type)
          ? (`inv.profile.identity.foot.${type}` as MessageKey)
          : 'inv.profile.identity.foot',
      ),
    },
    contact: card('c-contact', ['inv.recap.home', 'inv.recap.phone']),
    space: {
      dossier: dossier?.summary ?? '',
      adviser:
        adviser && firm
          ? x.say('inv.profile.space.adviser.value', { adviser, firm })
          : x.say('inv.profile.space.adviser.none'),
    },
  }
}

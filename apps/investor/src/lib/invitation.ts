import type { MessageKey } from '@1vest/i18n'
import type { Landing } from '@1vest/portal/server'

/** What INV-03 shows for a landing (D1 `InvitationConseiller`, `InvitationConseillerPerimee`). */
export type InvitationView =
  | 'open'
  | 'taken'
  | 'expired'
  | 'revoked'
  | 'closed'
  | 'ended'
  | 'stale'
  | 'unknown'
  | 'lp'
  | 'lp_spent'
  | 'lp_ended'
  | 'signature'
  | 'signature_taken'
  | 'signature_signed'
  | 'signature_ended'
  | 'other'

/**
 * A client's invitation by the adviser (E2) in its state: open, taken, expired, withdrawn by the
 * adviser, its order closed (D1 v196), or ended for a reason `core` does not name. An unknown
 * token names no one; one the portal lost, or `core` did not read, is opened again (D1 v197). An
 * LP's start link (E3) asks who completes the file while open (`lp`, D1 v252 `Invitation`), and
 * says the same once it no longer works, whoever took it or the order closed (`lp_spent`,
 * `InvitationEtats`); expired or withdrawn by 1vest, it says so (`lp_ended`, D1 v271). The
 * legal representative's link sent with the tax form (E4, #1152) has its own (`signature…`, D1
 * (suite) v51 4); another colleague's link (E4) has screens of its own (INV-72).
 */
export function invitationView(landing: Landing | null, stale = false): InvitationView {
  if (!landing) return stale ? 'stale' : 'unknown'
  if (landing.kind === 'lp_by_sales') {
    if (landing.state === 'open') return 'lp'
    return landing.state === 'expired' || landing.state === 'revoked' ? 'lp_ended' : 'lp_spent'
  }
  // The legal representative invited with the tax form (#1152, D1 (suite) v51 4): open, taken
  // before or after the signature, or ended (expired, withdrawn) as one page.
  if (landing.signature) {
    if (landing.state === 'open') return 'signature'
    if (landing.state === 'taken')
      return landing.signature.signed ? 'signature_signed' : 'signature_taken'
    return 'signature_ended'
  }
  if (landing.kind !== 'client_by_adviser') return 'other'
  if (landing.state === 'open') return 'open'
  if (landing.state === 'taken') return 'taken'
  if (landing.state === 'expired') return 'expired'
  if (landing.state === 'revoked') return 'revoked'
  return landing.state === 'closed' ? 'closed' : 'ended'
}

/** Who invites, by name: the adviser, or the house when 1vest's staff sent it. */
export const adviserOfLanding = (landing: Landing | null, house: string) =>
  landing?.byHouse ? house : (landing?.invitedBy ?? '')

/**
 * Whether the landing must ask to open the invitation again (D1 v197) rather than say « aucune
 * invitation »: the portal lost it (no token, sent back for it), or `core` did not read it (any
 * answer but the landing or its 404; `0` when it did not answer at all).
 */
export const lostInvitation = (token: string, again: boolean, status: number | null) =>
  (!token && again) || (status !== null && status !== 200 && status !== 404)

type Administrators = NonNullable<Landing['administrators']>

/**
 * Who manages the team, as the texts of « Qui complète le dossier ? » depend on it (D1 v271,
 * v275 `InvitationAdministrateur`): nobody yet, the invited person, or someone else. A landing without
 * the list (an older `core`) keeps v252's texts, those of an administrator.
 */
export function adminCase(admins: Administrators | null | undefined): 'none' | 'you' | 'other' {
  if (!admins) return 'you'
  if (admins.length === 0) return 'none'
  return admins.some((a) => a.you) ? 'you' : 'other'
}

/** The others who manage the team, oldest right first, each name held on one line. */
const others = (admins: Administrators | null | undefined) =>
  (admins ?? []).filter((a) => !a.you).map((a) => oneLine(a.name))

/**
 * The names a sentence about the others who manage the team takes (D1 v275
 * `InvitationAdministrateur`): the first three, and how many they are.
 */
export function managers(admins: Administrators | null | undefined) {
  const [first = '', second = '', third = ''] = others(admins)
  return { first, second, third, count: String(others(admins).length) }
}

/**
 * « Aurélie Montclar gère qui a accès à l'équipe. », two, three, or « A, B et 2 autres personnes
 * gèrent… » from four (D1 v275 `InvitationAdministrateur`): no word agreed on a person (#756).
 */
export function adminsSentence(
  admins: Administrators,
  say: (key: MessageKey, values?: Record<string, string>) => string,
) {
  const names = others(admins)
  if (names.length === 0) return ''
  const { first, second, third } = managers(admins)
  const key: MessageKey =
    names.length === 1
      ? 'inv.lp.admin.one'
      : names.length === 2
        ? 'inv.lp.admin.two'
        : names.length === 3
          ? 'inv.lp.admin.three'
          : 'inv.lp.admin.many'
  return say(key, { first, second, third, count: String(names.length - 2) })
}

/**
 * The texts of « Qui complète le dossier ? » by who manages the team (D1 v275
 * `InvitationAdministrateur`, v270 `InvitationMoi`): « Je m'en occupe », « Je passe la main », and
 * the footnote of « Prendre le dossier ». Without the list (an older `core`), v252's texts.
 */
export function lpChoiceKeys(admins: Administrators | null | undefined): {
  take: MessageKey
  hand: MessageKey
  note: MessageKey
} {
  const who = adminCase(admins)
  return {
    take: !admins
      ? 'inv.lp.take.help'
      : who === 'none'
        ? 'inv.lp.take.help.none'
        : who === 'you'
          ? 'inv.lp.take.help.you'
          : 'inv.lp.take.help.other',
    hand:
      who === 'none'
        ? 'inv.lp.hand.help.none'
        : who === 'other'
          ? 'inv.lp.hand.help.other'
          : 'inv.lp.hand.help',
    note: who === 'other' ? 'inv.lp.take.go.note.other' : 'inv.lp.take.go.note',
  }
}

/**
 * The page after the LP's answer, by who manages the team now, as the tunnel reads it (D1 v275
 * `InvitationAdministrateur`, `InvitationEtats`; #721 point 8). A hand-over: the team is the
 * colleague's once they answer if no one manages it; else the reader keeps a read right, or still
 * manages it. Taking the file: someone else manages it, named in the caption (one to three by
 * name, from four « l'une des 4 personnes… »), or the reader does: « … et vous gérez l'équipe »,
 * true whether they just took it over or already managed it, until the answer says which (#721
 * point 9). Without the list (a reader outside the group, as an outside adviser), or with no one
 * managing after taking, the texts that claim no management, the administrator unnamed.
 */
export function answeredKeys(
  choice: 'take' | 'hand_over',
  admins: Administrators | null | undefined,
): { body: MessageKey; note: MessageKey } {
  const who = admins ? adminCase(admins) : 'other'
  if (choice === 'take') {
    if (who === 'you') return { body: 'inv.lp.taken.body', note: 'inv.lp.taken.note' }
    const n = others(admins).length
    return {
      body: 'inv.lp.taken.body.other',
      note: !admins
        ? 'inv.lp.taken.note.unnamed'
        : n === 0
          ? 'inv.lp.taken.note.none'
          : n === 1
            ? 'inv.lp.taken.note.other'
            : n === 2
              ? 'inv.lp.taken.note.two'
              : n === 3
                ? 'inv.lp.taken.note.three'
                : 'inv.lp.taken.note.many',
    }
  }
  return {
    body:
      who === 'none'
        ? 'inv.lp.handed.body.none'
        : who === 'other'
          ? 'inv.lp.handed.body.other'
          : 'inv.lp.handed.body',
    note: 'inv.lp.handed.note',
  }
}

/** A name held on one line, as the frames write it (« Paul&nbsp;Estève »). */
export const oneLine = (name: string) => name.replace(/ /g, '\u00a0')

/** A fund's name with its last word held to the one before (« Scale-up Fund&nbsp;IV »). */
export const fundLine = (name: string) => name.replace(/ (\S+)$/, '\u00a0$1')

/**
 * `core`'s refused fields as the address carries them back (`champs=name:required,…`), by field;
 * a refusal with none readable still names the choice, as `core` answers when it names none.
 */
export function refusedOf(raw: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const pair of (raw ?? '').split(',')) {
    const [field, reason] = pair.split(':')
    if (field && reason && /^[A-Za-z.]{1,40}$/.test(field) && /^[a-z_]{1,40}$/.test(reason))
      out[field] = reason
  }
  return Object.keys(out).length > 0 ? out : { choice: 'required' }
}

/** The form's fields that can carry a refusal, in the page's order (the first takes the focus). */
export type LpField =
  | 'name'
  | 'position'
  | 'choice'
  | 'inviteeName'
  | 'email'
  | 'endsOn'
  | 'message'
const OF_CORE: Record<string, LpField> = {
  name: 'name',
  position: 'position',
  choice: 'choice',
  'handover.name': 'inviteeName',
  'handover.email': 'email',
  'handover.endsOn': 'endsOn',
  'handover.message': 'message',
}
export const LP_FIELDS: LpField[] = [
  'name',
  'position',
  'choice',
  'inviteeName',
  'email',
  'endsOn',
  'message',
]
/** Its limit in characters (`core`'s `ANSWER_LIMITS.message`), shown with the count. */
export const MESSAGE_LIMIT = 1000

/** JJ/MM/AAAA of a day as `core` reads it (AAAA-MM-DD), else the value as typed. */
export const typedDay = (value: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (value ?? '')
}

/**
 * INV-03's refusals after the code, under each field (D1 v270 `InvitationRefus`): what `core`
 * refused, said with the answer given (the person invited by name, the day typed, the message's
 * length). A last day refused as missing while one was typed was not a day: its format is said.
 */
export function lpFieldErrors(
  refused: Record<string, string>,
  given: {
    handover?: { name?: string; endsOn?: string | null; message?: string | null }
  } | null,
  say: (key: MessageKey, values?: Record<string, string>) => string,
  locale: 'fr' | 'en' = 'fr',
): Partial<Record<LpField, string>> {
  const out: Partial<Record<LpField, string>> = {}
  const invitee = given?.handover?.name?.trim() ?? ''
  const long = (reason: string) => reason === 'too_long'
  for (const [field, reason] of Object.entries(refused)) {
    const at = OF_CORE[field]
    if (!at) continue
    if (at === 'name')
      out.name = say(long(reason) ? 'inv.lp.refused.name.long' : 'inv.lp.refused.name')
    else if (at === 'position')
      out.position = say(long(reason) ? 'inv.lp.refused.position.long' : 'inv.lp.refused.position')
    else if (at === 'choice') out.choice = say('inv.lp.refused.choice')
    else if (at === 'inviteeName')
      out.inviteeName = say(long(reason) ? 'inv.lp.refused.invitee.long' : 'inv.lp.refused.invitee')
    else if (at === 'email')
      out.email = say(
        reason === 'same_person' ? 'inv.lp.refused.email.same' : 'inv.lp.refused.email.outside',
      )
    else if (at === 'endsOn') {
      const typed = given?.handover?.endsOn ?? ''
      out.endsOn =
        reason === 'in_the_past'
          ? say('inv.lp.refused.ends.past', { date: typedDay(typed) })
          : typed
            ? say('inv.lp.refused.ends.format')
            : invitee
              ? say('inv.lp.refused.ends', { name: invitee })
              : say('inv.lp.refused.ends.unnamed')
    } else if (at === 'message') {
      const length = given?.handover?.message?.length ?? 0
      out.message =
        reason === 'too_long' && length > MESSAGE_LIMIT
          ? say('inv.lp.refused.message', {
              over: (length - MESSAGE_LIMIT).toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB'),
            })
          : say('inv.lp.refused.message.carry')
    }
  }
  return out
}

/**
 * « Être mis en relation » in the back office (issue #213, D3 v98: `BO-10-commercial`,
 * `BO-25-relation`, `-proposee`, `-clore`): a direct client asks, from the page of a fund that
 * is subscribed through an adviser, to meet one; sales proposes a partner firm and one of its
 * advisers, or closes the request « sans suite ». The shapes are those the back office reads of
 * `core`'s routes proposed in #253; `core` decides every right and every rule.
 */

/** The five reasons of « Clore sans suite », in the order of D3's list. */
export const CLOSE_REASONS = [
  'unreachable',
  'no_longer_wanted',
  'no_partner_offers_fund',
  'duplicate',
  'other',
] as const
export type CloseReason = (typeof CLOSE_REASONS)[number]

export type RelationStatus =
  | 'requested'
  | 'proposed'
  | 'invited'
  | 'accepted'
  | 'declined'
  | 'closed'

type Who = { id: string; name: string | null } | null

export type RelationFirm = {
  id: string
  name: string
  city: string | null
  clientCount: number | null
  /** The start of the distribution agreement in force that opens the share class. */
  agreementSince: string | null
  /** `gender` from the adviser's civility (D3 v100: « Conseiller », « Conseillère »). */
  advisers: { id: string; name: string; gender?: 'female' | 'male' | null }[]
}

export type AdviserRequest = {
  id: string
  status: RelationStatus
  requestedAt: string
  dueAt: string | null
  holder: {
    id: string
    name: string
    firstName: string | null
    email: string | null
    gender: 'female' | 'male' | null
  }
  /** Null when she asked from « Mon conseiller » (INV-102): no fund, no class. */
  fund: { id: string; name: string; shortName: string | null } | null
  shareClass: { id: string; code: string } | null
  /** The firms whose agreement in force opens the share class; none is chosen by default. */
  firms: RelationFirm[]
  /** Her subscriptions in progress, made directly. */
  directSubscriptions: {
    id: string
    reference: string
    fundShortName: string
    shareClassCode: string
    amount: number
    currency: string
  }[]
  proposal: {
    firmId: string
    firmName: string
    firmCity: string | null
    adviserId: string
    adviserName: string
    adviserGender?: 'female' | 'male' | null
    by: Who
    at: string
    email: { subject: string; message: string } | null
  } | null
  closure: {
    reason: CloseReason
    note: string | null
    by: Who
    at: string
    toldClient: boolean
    /**
     * The e-mail she was sent, with no reason and no fund (D3 v99 `BO-25-relation-close`).
     * `sentAt` is null until the outbox has delivered it: the page then says the closure's time.
     */
    email: { subject: string; message: string; sentAt: string | null } | null
  } | null
  timeline: { kind: RelationStep; at: string; by: Who }[]
}

export type RelationStep =
  | 'requested'
  | 'taken'
  | 'proposed'
  | 'invited'
  | 'accepted'
  | 'declined'
  | 'closed'

/**
 * Whether sales may still propose an adviser: on a new request, and once the client has declined
 * the firm proposed, since the request goes back to the queue (#253, step 5).
 */
export const canPropose = (status: RelationStatus) =>
  status === 'requested' || status === 'declined'

/** The badge of the request's head: its tone, and the key of its words. */
export function relationBadge(status: RelationStatus) {
  const tone = (
    {
      requested: 'info',
      proposed: 'success',
      invited: 'success',
      accepted: 'success',
      declined: 'warning',
      closed: 'plain',
    } as const
  )[status]
  return { tone, key: `bo.rel.status.${status}` }
}

/**
 * The lines of « Suivi » (`BO-25-relation-proposee`): what happened, oldest first, then what
 * comes next while the request waits on the adviser or on the client.
 */
export function followUp(request: Pick<AdviserRequest, 'status' | 'timeline'>) {
  const done = [...request.timeline]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((line) => ({ ...line, done: true as const }))
  const next: RelationStep | null =
    request.status === 'proposed' ? 'invited' : request.status === 'invited' ? 'accepted' : null
  return { done, next }
}

type SayFn = (key: string, values?: Record<string, string | number>) => string

/**
 * « du Cabinet Lormel Conseil », « de VYO », « de Garonne Patrimoine Conseil »: French elides
 * and contracts before a name; English says the name alone, its sentence carries « of ».
 */
export function ofName(name: string, say: SayFn) {
  const key = /^cabinet\s/i.test(name)
    ? 'bo.rel.of.the'
    : /^[aeiouyàâäéèêëîïôöûüœæ]/i.test(name)
      ? 'bo.rel.of.vowel'
      : 'bo.rel.of'
  return say(key, { name })
}

/**
 * The message proposed to the client, from the template (`BO-25-relation`): her first name, the
 * adviser, the firm and its town. No amount and no fund name (rule 9). Gendered by her civility
 * when `core` gives it.
 */
export function proposalMessage(
  request: Pick<AdviserRequest, 'holder'>,
  firm: Pick<RelationFirm, 'name' | 'city'> | undefined,
  adviser: { name: string; gender?: 'female' | 'male' | null } | undefined,
  say: SayFn,
) {
  if (!firm || !adviser) return ''
  // « Il vous écrira » (D3 v98): the adviser's gender from core; the firm when core gives none.
  const writes = say(
    adviser.gender ? `bo.rel.message.writes${genderKey(adviser.gender)}` : 'bo.rel.message.writes',
  )
  const first = request.holder.firstName ?? request.holder.name
  const of = ofName(firm.name, say)
  const where = firm.city ? say('bo.rel.message.city', { of, city: firm.city }) : of
  return say(`bo.rel.message${genderKey(request.holder.gender)}`, {
    first,
    adviser: adviser.name,
    firm: where,
    writes,
  })
}

/**
 * An address the back office may not show (guards ADR, issue #160 point 8): `core` serves it as
 * « •••@domain ». The client read her own address; the page then says « votre adresse e-mail ».
 */
export const maskedAddress = (email: string) => email.startsWith('•••')

/** The key's ending for a client's words: « la cliente » for a woman, else « le client ». */
export const genderKey = (gender: 'female' | 'male' | null | undefined) =>
  gender === 'female' ? '.f' : '.m'

/**
 * The firm she declined (D3 v99 `BO-25-relation-refusee`): still listed, not to be chosen again,
 * with when it was proposed and when she declined. None until she has declined.
 */
export function declinedFirm(request: Pick<AdviserRequest, 'status' | 'proposal' | 'timeline'>) {
  if (request.status !== 'declined' || !request.proposal) return null
  const declined = [...request.timeline]
    .filter((l) => l.kind === 'declined')
    .sort((a, b) => b.at.localeCompare(a.at))[0]
  return {
    firmId: request.proposal.firmId,
    firmName: request.proposal.firmName,
    adviserName: request.proposal.adviserName,
    proposedAt: request.proposal.at,
    declinedAt: declined?.at ?? null,
  }
}

/**
 * The firm card's adviser line (D3 v100): « Conseiller : Benoît Lormel », « Conseillère : Solène
 * Castaing »; a firm of several advisers names them all. None for a firm with no adviser.
 */
export function advisersLine(advisers: RelationFirm['advisers'], say: SayFn) {
  const [only] = advisers
  if (!only) return ''
  if (advisers.length === 1)
    return say(`bo.rel.firm.adviser${genderKey(only.gender)}`, { name: only.name })
  return say('bo.rel.firm.advisers', { names: advisers.map((a) => a.name).join(', ') })
}

/**
 * A reason of « Clore sans suite » as its request says it: « Aucun cabinet partenaire ne propose
 * ce fonds » names a fund, so a request with none says « Aucun cabinet partenaire disponible »
 * (D3 v129 `BO-25-relation-sans-fonds-clore`). `core` keeps one code for both.
 */
export function closeReasonLabel(
  reason: string,
  request: Pick<AdviserRequest, 'fund' | 'holder'>,
  say: SayFn,
) {
  const key = `bo.rel.close.reason.${reason}`
  if (!request.fund && reason === 'no_partner_offers_fund') return say(`${key}.any`)
  return say(`${key}${genderKey(request.holder.gender)}`) || say(key)
}

/**
 * The words that change with where she asked from (D3 v129): the fund's page, or « Mon
 * conseiller » with no fund. Keys, gendered where the client is named.
 */
export function fromKeys(request: Pick<AdviserRequest, 'fund' | 'holder'>) {
  const g = genderKey(request.holder.gender)
  const any = !request.fund
  return {
    /** « Demandée le » : « À 08:52, depuis la page du fonds », or the time alone. */
    requested: any ? 'bo.rel.requested.at' : 'bo.rel.requested.from',
    /** Under « Écrire à la cliente »: where she may ask again. */
    tellHelp: any ? `bo.rel.close.tell.help.any${g}` : `bo.rel.close.tell.help${g}`,
    /** Under « Aucun cabinet partenaire en vigueur » or « Aucun cabinet ne propose cette part ». */
    noFirmNote: any ? `bo.rel.nofirm.note.any${g}` : `bo.rel.nofirm.note${g}`,
    /** The firms: two columns and no adviser line with every firm in force. */
    everyFirm: any,
    /** The facts: « Demandée depuis » « Mon conseiller » in place of the fund and its class. */
    fromAdviser: any,
    /**
     * « Historique » in « La demande »: her record, where the request stays. Only the frames with
     * no fund draw it (D3 v129); the fund's frames (D3 v98, v99) do not.
     */
    historyRow: any,
  }
}

/**
 * A sentence with a link inside (« … sont dans {{link}}. »): the text before and after it, so the
 * link is a component and the sentence a single key. Without the placeholder, all of it before.
 */
export function aroundLink(text: string): [string, string] {
  const at = text.indexOf('{{link}}')
  return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + '{{link}}'.length)]
}

/** When her closure e-mail left: `core` sets `sentAt` once the outbox delivers it, the closure's time until then. */
export const emailedAt = (closure: NonNullable<AdviserRequest['closure']>) =>
  closure.email?.sentAt ?? closure.at

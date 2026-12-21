import { withParam } from './answers'
import type { Payment, Subscription } from './core'

// « Autres actions », the actions off the normal path of a subscription (D3 v111
// `BO-21-hors-parcours`, `BO-21-reprise`, `BO-21-reprise-personne`, v114 `BO-21-annuler`): the
// steps « Reprendre la main » offers, what « Annuler » says of the money received, and what each
// sends `core`. Pure, so that it is tested without a server.

/**
 * `core`'s two paths (`machine.ts`, `RETAIL_PATH` and `INSTITUTIONAL_PATH`), in their order. `core`
 * decides a take-over; these only offer the steps it may accept, and its refusal is said.
 */
const PATHS = {
  retail: [
    'draft',
    'awaiting_investor',
    'awaiting_adviser',
    'awaiting_signature',
    'under_review',
    'info_requested',
    'approved',
    'funded',
    'units_issued',
  ],
  institutional: [
    'initiated',
    'invited',
    'vehicle_selected',
    'kyb_in_progress',
    'compliance_approved',
    'signed',
    'commitment_confirmed',
  ],
} as const

/** Where no take-over leads: a draft is its initiator's (7.1), the last steps and the exits end
 * the order, and « Complément demandé » opens with a request, never by a move. */
const NEVER = ['draft', 'info_requested', 'units_issued', 'commitment_confirmed']

export type TakeOverMode = 'back' | 'person' | 'force'
export const TAKE_OVER_MODES: readonly TakeOverMode[] = ['back', 'person', 'force']

/** The steps a take-over offers from the order's status: before it to send it back, after it
 * to force a passage; none from a status off the path (a refusal, a cancellation). */
export function stepsOf(s: Pick<Subscription, 'channel' | 'status'>, mode: 'back' | 'force') {
  const path: readonly string[] = s.channel === 'institutional' ? PATHS.institutional : PATHS.retail
  const at = path.indexOf(s.status)
  if (at < 0) return []
  const steps = mode === 'back' ? path.slice(0, at) : path.slice(at + 1)
  // A direct order has no adviser to wait on.
  return steps.filter(
    (step) => !NEVER.includes(step) && (step !== 'awaiting_adviser' || s.channel === 'advised'),
  )
}

/** A mode read from the address: the first by default. */
export const modeOf = (value: string | undefined): TakeOverMode =>
  (TAKE_OVER_MODES as readonly string[]).includes(value ?? '') ? (value as TakeOverMode) : 'back'

/** One party the order may wait on, as `core` serves them (`expected-people`). */
export type ExpectedPerson = {
  role: 'middle_office' | 'adviser' | 'investor'
  userId: string | null
  name: string | null
  firmName: string | null
  current: boolean
}

/** A party's value in the form: its role, and the adviser's account when it has one. */
export const personValue = (p: Pick<ExpectedPerson, 'role' | 'userId'>) =>
  p.userId ? `${p.role}:${p.userId}` : p.role

/**
 * What « Reprendre la main » sends `core`'s `take_over`, from the form: a step (`to`) to send the
 * order back or to force it on, or the party it now waits on (`owner`, with the adviser's
 * account), and the reason. `null` when the form misses one: the dialog says which.
 */
export function takeOverBody(form: {
  mode: string
  step: string
  person: string
  reason: string
}):
  | { body: { reason: string; to?: string; owner?: string; ownerUserId?: string } }
  | { error: string } {
  const reason = form.reason.trim()
  if (!reason) return { error: 'invalid.reason_required' }
  if (form.mode === 'person') {
    const [owner, userId] = form.person.split(':')
    if (!owner) return { error: 'invalid.owner.required' }
    return { body: { reason, owner, ...(userId ? { ownerUserId: userId } : {}) } }
  }
  if (form.mode !== 'back' && form.mode !== 'force') return { error: 'invalid' }
  if (!form.step) return { error: 'invalid.to.required' }
  return { body: { reason, to: form.step } }
}

/**
 * The money an order holds, which a cancellation refunds (`core`'s `refundPayments`): what came
 * in and is received, matched or waits for a person, less what surplus refunds already sent back
 * (the outgoing lines refunded, each taken from one of its transfers); and the day it last came.
 */
export function heldOf(payments: readonly Payment[]) {
  const held = payments.filter(
    (p) =>
      (p.direction ?? 'incoming') === 'incoming' &&
      ['received', 'matched', 'mismatch'].includes(p.status) &&
      (p.receivedAmount ?? 0) > 0,
  )
  const back = payments
    .filter((p) => p.direction === 'outgoing' && p.status === 'refunded')
    .reduce((sum, p) => sum + (p.expectedAmount ?? 0), 0)
  const amount = held.reduce((sum, p) => sum + (p.receivedAmount ?? 0), 0) - back
  if (amount <= 0) return null
  const days = held.map((p) => p.receivedAt).filter((d): d is string => !!d)
  return { amount, currency: held[0]?.currency ?? 'EUR', at: days.sort().at(-1) ?? null }
}

/**
 * Where a refused take-over goes back: its dialog, open on what was typed, with `core`'s reason
 * (D3 v109's rule for the dialogs of BO-21).
 */
export function takeOverAgain(
  back: string,
  posted: { mode: string; step: string; person: string; reason: string },
  error: string,
) {
  let path = withParam(back, 'reprendre', posted.mode || 'back')
  if (posted.step) path = withParam(path, 'etape', posted.step)
  if (posted.person) path = withParam(path, 'personne', posted.person)
  if (posted.reason) path = withParam(path, 'motif', posted.reason)
  return withParam(path, 'erreur', error)
}

/** Where a refused cancellation goes back: its dialog, with both reasons typed and `core`'s. */
export function cancelAgain(
  back: string,
  posted: { reason: string; sharedReason: string },
  error: string,
) {
  let path = withParam(back, 'annuler', '1')
  if (posted.reason) path = withParam(path, 'motif', posted.reason)
  if (posted.sharedReason) path = withParam(path, 'partage', posted.sharedReason)
  return withParam(path, 'erreur', error)
}

/** What « Annuler » sends `core`: both reasons, required, the second shown to the client. */
export function cancelBody(form: {
  reason: string
  sharedReason: string
}): { body: { reason: string; sharedReason: string } } | { error: string } {
  const reason = form.reason.trim()
  const sharedReason = form.sharedReason.trim()
  if (!reason) return { error: 'invalid.reason_required' }
  if (!sharedReason) return { error: 'invalid.sharedReason.required' }
  return { body: { reason, sharedReason } }
}

/** An entry of the head's « Autres actions », as the kit's `PageMenuEntry`. */
type MenuEntry =
  | {
      label: string
      href: string
      scroll: false
      icon: 'edit' | 'signature' | 'refresh' | 'cancel'
      danger?: boolean
    }
  | { label: string; icon: 'edit'; unavailable: string }
  | 'separator'

/**
 * « Autres actions » (D3 v111 `BO-21-hors-parcours`, `BO-21-papier-390-actions`, v127): « Saisir
 * pour le compte de » when the holder's file takes an entry, the paper signature while a form
 * waits, « Reprendre la main », then, apart, « Annuler »; each only when `core` offers it to the
 * caller. Each opens its dialog by the page's address.
 */
export function offPathMenu(
  s: Pick<Subscription, 'actions'>,
  links: {
    here: string
    paper: string | null
    /** `held` while a paper form waits. */
    enter: 'open' | 'held' | null
  },
  say: (key: string) => string,
): MenuEntry[] {
  const entries: MenuEntry[] = []
  // « Saisir pour le compte de » first (D3 v127): shown unavailable while a paper form waits,
  // since the form signed is what the order holds (v111 `BO-21-papier-390-actions`).
  if (links.enter)
    entries.push(
      links.enter === 'held'
        ? { label: say('bo.enter.title'), icon: 'edit', unavailable: say('bo.enter.paper') }
        : {
            label: say('bo.enter.title'),
            href: `${links.here}&saisir=1`,
            scroll: false,
            icon: 'edit',
          },
    )
  if (links.paper)
    entries.push({
      label: say('bo.paper.dlg.title'),
      href: links.paper,
      scroll: false,
      icon: 'signature',
    })
  if (s.actions.includes('take_over'))
    entries.push({
      label: say('bo.off.takeover'),
      href: `${links.here}&reprendre=back`,
      scroll: false,
      icon: 'refresh',
    })
  if (s.actions.includes('cancel')) {
    if (entries.length > 0) entries.push('separator')
    entries.push({
      label: say('bo.off.cancel'),
      href: `${links.here}&annuler=1`,
      scroll: false,
      icon: 'cancel',
      danger: true,
    })
  }
  return entries
}

/**
 * The parties « Changer la personne attendue » offers, as the page words them: the team (with
 * the viewer when they are of it), each adviser of the order with their firm, the client.
 */
export function personChoices(
  people: readonly ExpectedPerson[],
  ctx: { me: string | null; she: boolean; holder: string },
  say: (key: string, values?: Record<string, string>) => string,
) {
  return people.map((p) => {
    const choice = choiceOf(p)
    // The party it waits on now is not a change: said, and not offered.
    return p.current
      ? { ...choice, detail: say('bo.off.person.current', { who: choice.detail }), current: true }
      : { ...choice, current: false }
  })

  function choiceOf(p: ExpectedPerson) {
    if (p.role === 'middle_office')
      return {
        value: personValue(p),
        label: say('bo.off.person.middle_office'),
        detail: ctx.me
          ? say('bo.off.person.middle_office.me', { me: ctx.me })
          : say('bo.off.person.middle_office.team'),
        told: say('bo.off.takeover.told.team'),
      }
    if (p.role === 'adviser') {
      const name = p.name ?? ''
      return {
        value: personValue(p),
        label: say('bo.off.person.adviser'),
        detail: p.firmName ? say('bo.off.person.adviser.firm', { name, firm: p.firmName }) : name,
        told: say('bo.off.takeover.told', { name }),
      }
    }
    const name = p.name ?? ctx.holder
    return {
      value: personValue(p),
      label: say(ctx.she ? 'bo.off.person.investor.f' : 'bo.off.person.investor.m'),
      detail: name,
      told: say('bo.off.takeover.told', { name }),
    }
  }
}

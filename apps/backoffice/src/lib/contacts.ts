import type { ContactTask, Holder } from './core'
import type { Say } from './formats'

/**
 * « Demander à être contactée » in the back office (investor PRD 5, core #284; D3 v108
 * `BO-10-contact`, `BO-26-contact`, `BO-26-contact-fait`): the middle office's task, the request it
 * carries, and who closed it. `core` serves the task (`GET tasks/{id}`); kept apart from the page so
 * that it is tested without a server.
 */

export const CONTACT_TASK = 'assisted_contact'

/** The page of a contact request: the task's own address, as BO-25 is the request's. */
export const contactHref = (taskId: string) => `/demandes-de-contact/${encodeURIComponent(taskId)}`

/** Closed once the middle office said it contacted her (`contacted`); open, taken or not, before. */
export const contactClosed = (task: Pick<ContactTask, 'status' | 'doneAt'>) =>
  task.status === 'done' || Boolean(task.doneAt)

/** The key's ending for the client's words: « la cliente » for a woman, else « le client ». */
export const clientKey = (holder: Pick<Holder, 'person'> | null | undefined) =>
  holder?.person?.civility === 'Mme' ? '.f' : '.m'

/** Her case, as the back office names it; one it does not know says the request's title. */
export const caseWords = (say: Say, kase: string | null) =>
  (kase && say(`bo.contact.case.${kase}`)) || say('bo.contact.title')

/**
 * Her ask as the page reads it: the request `core` serves, or, for a task older than her line,
 * only the day the task was opened (no case, no channel, no message).
 */
export const requestOf = (task: Pick<ContactTask, 'request' | 'createdAt'>) =>
  task.request ?? {
    lineId: null,
    case: null,
    channel: null,
    message: null,
    requestedAt: task.createdAt,
    phone: null,
  }

/**
 * « Souscription à deux · Par téléphone · Conseillé, Hélianthe Patrimoine » (BO-10). A task older
 * than her line keeps the firm alone (D3 v113 `BO-26-contact-ancienne`).
 */
export const contactSubject = (
  task: Pick<ContactTask, 'request' | 'createdAt'>,
  origin: string,
  say: Say,
) => {
  if (!task.request) return origin
  const { case: kase, channel } = task.request
  return channel
    ? say('bo.contact.subject', {
        case: caseWords(say, kase),
        channel: say(`bo.contact.channel.${channel}`),
        origin,
      })
    : say('bo.contact.subject.nochannel', { case: caseWords(say, kase), origin })
}

/**
 * The number to call as the frames write it (« 06 39 98 00 01 »): `core` serves a persona's
 * number in the international form; a masked one (« •••42 », an account created by sign-up) is
 * shown as served.
 */
export const phoneWords = (phone: string) => {
  const digits = phone.replace(/[\s.-]/g, '')
  const national = /^\+33\d{9}$/.test(digits) ? `0${digits.slice(3)}` : digits
  return /^0\d{9}$/.test(national) ? (national.match(/\d{2}/g) ?? []).join(' ') : phone
}

/** Whether a number is a persona's, which the page calls « numéro fictif ». */
export const phoneShown = (phone: string) => !phone.includes('•')

/**
 * Who handles her with 1vest, for the lead of « Après l'appel » (D3 v108, v113): nobody for a
 * direct client, her firm when its advisers were told, else her adviser.
 */
export const handledBy = (
  task: Pick<ContactTask, 'told'>,
  direct: boolean,
): 'direct' | 'firm' | 'adviser' =>
  direct ? 'direct' : task.told?.kind === 'firm' ? 'firm' : 'adviser'

/** « Cas prévu, traité avec un conseiller » when an adviser was told, else « par 1vest ». */
export const caseSub = (task: Pick<ContactTask, 'request' | 'told'>) =>
  !task.request
    ? 'bo.contact.case.sub.before'
    : task.told?.kind === 'referent' || task.told?.kind === 'firm'
      ? 'bo.contact.case.sub'
      : 'bo.contact.case.sub.onevest'

/**
 * The two lines of her history this request wrote, newest first (`BO-26-contact-fait`): her ask,
 * then « Cliente contactée » once closed. Who and when come from the task `core` serves.
 */
export function contactLines(task: ContactTask) {
  const asked = { kind: 'asked' as const, at: requestOf(task).requestedAt, by: null }
  if (!contactClosed(task) || !task.doneAt) return [asked]
  return [{ kind: 'done' as const, at: task.doneAt, by: task.doneBy }, asked]
}

/**
 * The second line of her history's rows a contact request wrote (BO-31, ADR assisted-contact):
 * her ask with its case and channel, or the middle office's closing with its note. Another row
 * keeps its own.
 */
export function contactEventDetail(
  line: { action: string; after?: Record<string, unknown> | null; reason?: string | null },
  say: Say,
): string | null {
  if (line.action === 'holder.contact_requested') {
    const kase = typeof line.after?.case === 'string' ? line.after.case : null
    const channel = typeof line.after?.channel === 'string' ? line.after.channel : null
    const situation = kase ? caseWords(say, kase) : say('bo.contact.case.none')
    return channel
      ? say('bo.contact.event.asked', {
          case: situation,
          channel: say(`bo.contact.history.channel.${channel}`),
        })
      : situation
  }
  if (line.action === 'task.done')
    return line.reason
      ? say('bo.contact.event.note', { note: line.reason })
      : say('bo.contact.event.nonote')
  return null
}

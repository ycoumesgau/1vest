import type { DocumentRow, Request } from './core'
import type { RequestThreadRead } from './requests'
import type { Words } from './say'

/**
 * #972 (D3 v209 `BO-21-email-etats`): a request whose piece the holder said sent by e-mail, and
 * the middle office's three answers. What the page shows is read from `core`'s request: said
 * sent (`sentByEmailAt`), or said not found since (`emailNotFoundAt`).
 */

/** The middle office's task « Joindre une pièce reçue par e-mail » (`core`'s kind). */
export const ATTACH_EMAILED_TASK = 'attach_emailed_document'

/** Who is asked on the holder's side: a request to the adviser is never « envoyée par e-mail ». */
const HOLDER_SIDE = ['investor', 'lp_preparer', 'lp_signatory', 'lp_contact']

/** Where an open request stands about its e-mail: said sent, said not found since, or neither. */
export function emailedState(
  r: Pick<Request, 'status' | 'addresseeRole' | 'sentByEmailAt' | 'emailNotFoundAt'>,
): 'emailed' | 'not_found' | null {
  if (r.status !== 'open' || !HOLDER_SIDE.includes(r.addresseeRole ?? '')) return null
  if (r.sentByEmailAt) return 'emailed'
  if (r.emailNotFoundAt) return 'not_found'
  return null
}

/** The badge of a request said sent by e-mail (« Envoyée par e-mail, selon la cliente »). */
export const emailedBadge = (gender: Gender) => ({
  tone: 'info' as const,
  key: `bo.req.state.emailed.${gender}`,
})

export type Gender = 'f' | 'm'

/** The holder's gender for the frames' words: « la cliente » for Mme, « le client » otherwise. */
export const genderOf = (civility: string | null | undefined): Gender =>
  civility === 'Mme' ? 'f' : 'm'

/** The three gestures, as the address opens them under the request (`?joindre=`, …). */
export const GESTURES = {
  attach: 'joindre',
  reply: 'repondre',
  notFound: 'introuvable',
} as const
export type Gesture = keyof typeof GESTURES

/** The gesture the address opens on this request, if any. */
export function gestureOn(
  query: Record<string, string | string[] | undefined>,
  requestId: string,
): Gesture | null {
  for (const [gesture, param] of Object.entries(GESTURES) as [Gesture, string][]) {
    const value = query[param]
    if ((Array.isArray(value) ? value[0] : value) === requestId) return gesture
  }
  return null
}

/** The address of a gesture on a request, from the tab's own address, at its thread. */
export function gestureHref(tab: string, gesture: Gesture, requestId: string) {
  const [base, query = ''] = tab.split('#')[0]?.split('?') ?? ['']
  const params = new URLSearchParams(query)
  for (const p of Object.values(GESTURES)) params.delete(p)
  for (const p of ['fait', 'erreur']) params.delete(p)
  params.set(GESTURES[gesture], requestId)
  return `${base}?${params.toString()}#${threadAnchor(requestId)}`
}

/** The tab's address without any gesture open, at the request's thread. */
export function closedHref(tab: string, requestId?: string) {
  const [base, query = ''] = tab.split('#')[0]?.split('?') ?? ['']
  const params = new URLSearchParams(query)
  for (const p of Object.values(GESTURES)) params.delete(p)
  const q = params.toString()
  return `${base}${q ? `?${q}` : ''}${requestId ? `#${threadAnchor(requestId)}` : ''}`
}

/** The id of a request's thread on BO-21 and BO-41 (« Ouvrir » from the task lands on it). */
export const threadAnchor = (requestId: string) => `bo21q-${requestId}`

/**
 * Where « Ouvrir » of « Joindre une pièce reçue par e-mail » leads (D3 v209 state 1): the
 * request in the « Demandes » tab of its order (BO-21), or of its file (BO-41).
 */
export function emailedTaskHref(task: {
  requestId?: string | null
  subscriptionId: string | null
  investorFileId: string | null
}) {
  const anchor = task.requestId ? `#${threadAnchor(task.requestId)}` : ''
  if (task.subscriptionId) {
    return `/souscriptions/${encodeURIComponent(task.subscriptionId)}?onglet=demandes${anchor}`
  }
  if (task.investorFileId) {
    return `/conformite/dossiers/${encodeURIComponent(task.investorFileId)}?onglet=demandes${anchor}`
  }
  return '/'
}

/**
 * The schedule of an open request's reminders, as words take it: the reminder, the adviser's
 * notice (when one is told), the middle office's task. Null when `core` gave none.
 */
export function scheduleOf(r: Pick<RequestThreadRead, 'reminders'>) {
  const s = r.reminders
  if (!s?.remindOn || !s.officeOn) return null
  return s.adviserOn
    ? { key: 'bo.req.schedule', remind: s.remindOn, adviser: s.adviserOn, office: s.officeOn }
    : { key: 'bo.req.schedule.direct', remind: s.remindOn, adviser: null, office: s.officeOn }
}

/**
 * The line under who sent a request: with its due date, « par défaut » when BO-94's delay gave it
 * (D3 v209 `BO-24-dossier-etats` 5); a typed date has no such word.
 */
export function sentKey(r: Pick<Request, 'dueOn' | 'dueByDefault'>): string {
  if (!r.dueOn) return 'bo.req.sent'
  return r.dueByDefault ? 'bo.req.sent.due.default' : 'bo.req.sent.due'
}

/**
 * A piece's origin, fixed by the system, wherever it is read (D3 v209 `BO-21-email-etats` 4):
 * « Reçu par e-mail et saisi par 1vest, le … » for a piece the middle office attached.
 */
export function originOf(
  doc: Pick<DocumentRow, 'source' | 'publishedAt' | 'addedAt'> | undefined,
  w: Pick<Words, 'say' | 'date'>,
): string | null {
  if (doc?.source !== 'email') return null
  return w.say('bo.req.emailed.origin', { date: w.date(doc.addedAt ?? doc.publishedAt ?? null) })
}

/** `originOf` as the fields of a thread's piece, by the document's id among the holder's. */
export function withOrigin(
  docs: Pick<DocumentRow, 'id' | 'source' | 'publishedAt' | 'addedAt'>[] | null | undefined,
  id: string,
  w: Pick<Words, 'say' | 'date'>,
): { origin?: string } {
  const origin = originOf(
    (docs ?? []).find((d) => d.id === id),
    w,
  )
  return origin ? { origin } : {}
}

/** Today in Paris, as `core` counts a due date's day. */
export const parisToday = (now: Date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(now)

/** An ISO day moved by whole calendar days. */
export function addDaysIso(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * BO-24's refusal of its due date, said under the field rather than above the page (D3 v209
 * `BO-24-dossier-etats` 3), from the page's `erreur` (`invalid.dueOn.<code>`); null otherwise.
 */
export function dueFieldError(
  erreur: string | undefined,
  w: Pick<Words, 'say' | 'date'>,
  now: Date = new Date(),
): string | null {
  if (!erreur?.startsWith('invalid.dueOn.')) return null
  const code = erreur.slice('invalid.dueOn.'.length)
  const today = parisToday(now)
  if (code === 'past') return w.say('bo.compose.due.error.past', { date: w.date(today) })
  if (code === 'too_far')
    return w.say('bo.compose.due.error.too_far', { date: w.date(addDaysIso(today, 365)) })
  return w.say('bo.compose.due.error.invalid')
}

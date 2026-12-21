import { callCore, caller } from '@1vest/portal/server'
import type { Say } from './formats'

/**
 * The compliance copilot's drafts (BO-46, #437), from the portal's server with the caller's
 * session: the draft BO-24 shows, and the person's « Reprendre » or « Écarter », which `core`
 * logs. A draft is its author's own: anyone else's answers 404.
 */
export type DraftSubject =
  | { kind: 'piece'; piece: string }
  | { kind: 'line'; line: number }
  | { kind: 'free'; text: string }

export type CopilotDraft = {
  id: string
  status: 'proposed' | 'accepted' | 'rejected'
  target: 'file' | 'subscription'
  targetId: string
  subject: DraftSubject
  addressee: 'investor' | 'adviser'
  summary: string
  message: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

async function ask(path: string, method: 'GET' | 'POST' = 'GET') {
  const who = await caller()
  const response = await callCore(`backoffice/assistant/proposals/${path}`, { ...who, method })
  const text = await response.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }
  return { status: response.status, body }
}

/**
 * A draft of the caller's about this subject: itself while still to decide, `stale` once taken up
 * or dismissed (BO-24 opens empty under a banner, D3 v149, 7); else null (no draft named, someone
 * else's, or about another subject: the address is not followed).
 */
export async function draftFor(
  id: string | undefined,
  target: 'file' | 'subscription',
  targetId: string,
): Promise<CopilotDraft | 'stale' | null> {
  if (!id || !UUID.test(id)) return null
  const answer = await ask(encodeURIComponent(id))
  if (answer.status !== 200 || !answer.body) return null
  const draft = answer.body as CopilotDraft
  if (draft.target !== target || draft.targetId !== targetId) return null
  return draft.status === 'proposed' ? draft : 'stale'
}

/**
 * The line under a draft in BO-24, from its subject (D3 v145; v149, 8): a control line, a piece
 * of the file, or a free subject, which the conversation gave.
 */
export function draftSource(subject: DraftSubject, say: Say): string {
  if (subject.kind === 'line') return say('bo.copilot.draft.from.line', { n: subject.line })
  if (subject.kind === 'piece')
    return say('bo.copilot.draft.from.piece', { piece: say(`bo.req.kind.${subject.piece}`) })
  return say('bo.copilot.draft.from.conversation')
}

/** The status of a draft of the caller's, or null when `core` does not find it. */
export async function draftStatus(id: string): Promise<CopilotDraft['status'] | null> {
  if (!UUID.test(id)) return null
  const answer = await ask(encodeURIComponent(id))
  return answer.status === 200 ? ((answer.body as CopilotDraft).status ?? null) : null
}

/**
 * « Reprendre ce brouillon » (`accept`) or « Écarter » (`dismiss`): `done` when `core` took it,
 * `decided` when it answered 409 (the draft already taken up or dismissed elsewhere, or the file
 * no longer awaiting a request: D3 v149, 6 sends it to state 7), `failed` otherwise.
 */
export async function decideDraft(
  id: string,
  decision: 'accept' | 'dismiss',
): Promise<'done' | 'decided' | 'failed'> {
  if (!UUID.test(id)) return 'failed'
  const answer = await ask(`${encodeURIComponent(id)}/actions/${decision}`, 'POST')
  return answer.status === 200 ? 'done' : answer.status === 409 ? 'decided' : 'failed'
}

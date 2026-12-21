import type { TimelineLine } from '../../../lib/core'
import type { Say } from '../../../lib/formats'

const DECISIONS = new Set(['copilot.suggestion_accepted', 'copilot.suggestion_dismissed'])

/**
 * A line « Brouillon du copilote repris » or « … écarté » in BO-41's and BO-21's « Historique »
 * (D3 v149 `BO-46-copilote-etats`, state 9): the draft's subject, never its words, and the copilot
 * as its source, « Copilote conformité » on a file, « Copilote middle office » on an order: only
 * compliance drafts on a file and only the middle office on an order (their rights, `file.decide`
 * and `subscription.check`), so the record says whose copilot it was. A free subject is kept by its kind alone (its text is the copilot's words), so it reads with
 * no subject. A line logged before `core` kept the subject reads as before: null.
 */
export function copilotLine(
  line: Pick<TimelineLine, 'action' | 'after'>,
  event: string,
  say: Say,
  file: boolean,
): { event: string; source: string } | null {
  if (!DECISIONS.has(line.action)) return null
  const subject = line.after?.subject as
    | { kind: 'piece'; piece: string }
    | { kind: 'line'; line: number }
    | { kind: 'free' }
    | undefined
  if (!subject || typeof subject !== 'object') return null
  const named =
    subject.kind === 'piece'
      ? say(`bo.req.kind.${subject.piece}`)
      : subject.kind === 'line'
        ? say(`bo.check.${subject.line}`)
        : ''
  const office = file ? 'compliance' : 'middle_office'
  return {
    event: named ? say('bo.event.copilot_draft.about', { event, subject: named }) : event,
    source: say(`assistant.copilot.role.${office}`),
  }
}

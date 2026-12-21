import { isTool, type Part, toolName } from './stream'

// The copilot's drafts (BO-46): what an answer of the copilot beside a file holds for BO-24.

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {})
const s = (v: unknown) => (typeof v === 'string' ? v : null)

/** A request the copilot drafted (`draft_request`), as `core` kept it for BO-24 to open. */
export type Draft = {
  id: string
  target: 'file' | 'subscription'
  targetId: string
  summary: string
}

/** The drafts an answer holds, in order; a refused draft (`error`) holds none. */
export function draftsOf(parts: Part[]): Draft[] {
  return parts
    .filter(isTool)
    .filter((p) => toolName(p) === 'draft_request' && p.state === 'output-available')
    .flatMap((p) => {
      const d = obj(obj(p.output).draft)
      const id = s(d.id)
      const target = s(d.target)
      const targetId = s(d.targetId)
      const summary = s(d.summary)
      if (!id || !targetId || !summary || (target !== 'file' && target !== 'subscription')) {
        return []
      }
      return [{ id, target, targetId, summary }]
    })
}

/** Where a draft opens: BO-24 on its file or its subscription, with the draft named. */
export const draftHref = (d: Draft) =>
  `${d.target === 'file' ? '/conformite/dossiers' : '/souscriptions'}/${d.targetId}/demande?brouillon=${d.id}`

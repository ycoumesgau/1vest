'use client'

import type { MessageKey } from '@1vest/i18n'
import { useEffect, useState } from 'react'
import { isText, isTool, type Part, toolName } from './stream'

/**
 * What Claire is doing during a turn (D0 v124, D1 (suite) v7 §6.176, #870): one line of the
 * waiting bubble, in her first person, one sentence per family of tools, from the tool calls the
 * stream announces (`tool-input-start`). Before her first tool, « Je lis votre question… »; while
 * her words come, « Je rédige ma réponse… »; once they are written, while what comes under them
 * is asked for (#895), and for a turn this page follows without reading it (a reload, another
 * tab), « Je termine ma réponse… ». Several tools: the last one started. A step
 * shorter than 1.5 s does not replace the line; `open_screen` and `suggest_follow_ups` keep it.
 */

export type Step =
  | 'reading'
  | 'portfolio'
  | 'operations'
  | 'funds'
  | 'fund_documents'
  | 'documents'
  | 'lexicon'
  | 'clients'
  | 'file'
  | 'meeting_pack'
  | 'draft'
  | 'view'
  | 'other'
  | 'writing'
  | 'finishing'

/** Each tool's family, as the frame's table names them. */
const FAMILY: Record<string, Step> = {
  get_portfolio: 'portfolio',
  get_positions: 'portfolio',
  get_look_through: 'portfolio',
  get_operations: 'operations',
  get_subscription_status: 'operations',
  list_my_actions: 'operations',
  get_fund: 'funds',
  list_funds: 'funds',
  get_nav_history: 'funds',
  search_fund_documents: 'fund_documents',
  list_documents: 'documents',
  explain_term: 'lexicon',
  list_clients: 'clients',
  get_client_summary: 'clients',
  summarise_investor_file: 'file',
  cross_check_file: 'file',
  explain_screening_hit: 'file',
  prepare_meeting_pack: 'meeting_pack',
  draft_request: 'draft',
  render_view: 'view',
}

/** The tools with no sentence: the line before them stays. */
const SILENT = new Set(['open_screen', 'suggest_follow_ups'])

/** A step shorter than this does not replace the line (no flicker). */
export const STEP_HOLD_MS = 1_500
/** After this long since the question, the bubble's second line. */
export const LATE_AFTER_MS = 30_000

export const stepKey = (step: Step) => `assistant.step.${step}` as MessageKey

/**
 * The step an answer being written stands at, from the parts of its live stream (with the model's
 * steps, `step-start`): its last part decides, a tool by its family, words by « Je rédige ma
 * réponse… »; a silent tool keeps what came before it. Nothing yet: reading. Words before the
 * model's first step are R11, the interface's, not hers. A step after one of words alone (her
 * answer is written: a step that called no tool ends it, `core`'s turn ADR) is what comes under
 * it, « Je termine ma réponse… », until a view is asked for. A view that comes already drawn with
 * her words (a ready view of `core`) is not a step: the line stays.
 */
export function stepOf(parts: Part[]): Step {
  let inStep = false
  let words = false
  let tools = false
  let step: Step = 'reading'
  for (const part of parts) {
    if (part.type === 'step-start') {
      if (words && !tools) step = 'finishing'
      inStep = true
      words = false
      tools = false
    } else if (isText(part)) {
      if (part.text.trim() && inStep) {
        step = 'writing'
        words = true
      }
    } else if (isTool(part)) {
      const name = toolName(part)
      // A view drawn at once with her words (`core`'s ready views): nothing is being prepared.
      if (name === 'render_view' && part.state === 'output-available' && words) continue
      tools = true
      if (!SILENT.has(name)) step = FAMILY[name] ?? 'other'
    }
  }
  return step
}

/**
 * The line shown, from the step the turn stands at (`null`: no turn). The first line of a turn
 * comes at once; a later one only once it has lasted 1.5 s. `since`: when the question was asked
 * (ms), for the line after 30 s.
 */
export function useTurnLine(
  step: Step | null,
  since: number | null,
): { step: Step | null; late: boolean } {
  const [shown, setShown] = useState<Step | null>(step)
  const [late, setLate] = useState(false)
  const on = step !== null
  useEffect(() => {
    if (step === null || shown === null) {
      setShown(step)
      return
    }
    if (step === shown) return
    const timer = window.setTimeout(() => setShown(step), STEP_HOLD_MS)
    return () => window.clearTimeout(timer)
  }, [step, shown])
  useEffect(() => {
    if (!on || since === null) {
      setLate(false)
      return
    }
    const left = since + LATE_AFTER_MS - Date.now()
    if (left <= 0) {
      setLate(true)
      return
    }
    setLate(false)
    const timer = window.setTimeout(() => setLate(true), left)
    return () => window.clearTimeout(timer)
  }, [on, since])
  // A turn's first render, before the effect: its step as it stands.
  return { step: on ? (shown ?? step) : null, late: on && late }
}

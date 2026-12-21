import type { TextKey } from '../texts.js'

/**
 * The step line of a tool, as the chat shows it while Claire works (#870): one per family of
 * tools, in `packages/portal/src/assistant/turn.ts` (`FAMILY`, `SILENT`), copied here because the
 * worker sits outside the workspace; `steps.test.ts` holds the copy to the portal's table.
 */
export const FAMILY: Record<string, string> = {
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

/** The tools with no line. */
export const SILENT = new Set(['open_screen', 'suggest_follow_ups'])

/** The step line of a tool, or null for a silent one; a tool not listed: « Je cherche… ». */
export function stepOf(toolName: string): TextKey | null {
  if (SILENT.has(toolName)) return null
  return `assistant.step.${FAMILY[toolName] ?? 'other'}` as TextKey
}

/** A step line as she says it: the screen's ellipsis (« … ») ends it as a sentence. */
export const spokenStep = (line: string) => `${line.replace(/…$/, '.')} `

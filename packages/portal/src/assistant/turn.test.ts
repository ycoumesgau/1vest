// The step a turn stands at (D0 v124, #870): from the parts of the answer being written.
import { describe, expect, it } from 'vitest'
import type { Part } from './stream'
import { stepOf } from './turn'

const tool = (name: string, id = name): Part => ({
  type: `tool-${name}`,
  toolCallId: id,
  state: 'input-streaming',
})
const words = (text: string): Part => ({ type: 'text', text })
/** A step of the model begins (`start-step`), as a live stream marks it. */
const step: Part = { type: 'step-start' }

describe('stepOf', () => {
  it('reads the question before any tool, and an empty text says nothing', () => {
    expect(stepOf([])).toBe('reading')
    expect(stepOf([step, words('')])).toBe('reading')
  })

  it('names each family of the frame’s table', () => {
    const table: [string, string][] = [
      ['get_portfolio', 'portfolio'],
      ['get_positions', 'portfolio'],
      ['get_look_through', 'portfolio'],
      ['get_operations', 'operations'],
      ['get_subscription_status', 'operations'],
      ['list_my_actions', 'operations'],
      ['get_fund', 'funds'],
      ['list_funds', 'funds'],
      ['get_nav_history', 'funds'],
      ['search_fund_documents', 'fund_documents'],
      ['list_documents', 'documents'],
      ['explain_term', 'lexicon'],
      ['list_clients', 'clients'],
      ['get_client_summary', 'clients'],
      ['summarise_investor_file', 'file'],
      ['cross_check_file', 'file'],
      ['explain_screening_hit', 'file'],
      ['prepare_meeting_pack', 'meeting_pack'],
      ['draft_request', 'draft'],
      ['render_view', 'view'],
      ['a_tool_of_tomorrow', 'other'],
    ]
    for (const [name, step] of table) expect([name, stepOf([tool(name)])]).toEqual([name, step])
  })

  it('names the last tool started, and her words once they come', () => {
    expect(stepOf([tool('get_portfolio'), tool('get_fund')])).toBe('funds')
    expect(stepOf([words('Je suis Claire.'), step, tool('get_operations')])).toBe('operations')
    expect(stepOf([step, tool('get_operations'), step, words('Votre souscription')])).toBe(
      'writing',
    )
  })

  it('finishes once her words are written and a step comes under them, until a view', () => {
    const answered = [step, tool('get_operations'), step, words('Votre souscription.')]
    expect(stepOf(answered)).toBe('writing')
    expect(stepOf([...answered, step])).toBe('finishing')
    expect(stepOf([...answered, step, tool('suggest_follow_ups')])).toBe('finishing')
    expect(stepOf([...answered, step, tool('render_view')])).toBe('view')
    // Words and a read in one step: the next step is still reading, not finishing.
    expect(stepOf([step, words('Je regarde.'), tool('get_fund'), step])).toBe('funds')
    // Words and a silent tool (a screen offered) in one step: her answer goes on.
    expect(stepOf([step, words('Voici.'), tool('open_screen'), step])).toBe('writing')
    // R11, before the model's first step, is not her words, nor after it.
    expect(stepOf([words('Je suis Claire.')])).toBe('reading')
    expect(stepOf([words('Je suis Claire.'), step])).toBe('reading')
    expect(stepOf([words('Je suis Claire.'), step, words('Bonjour.')])).toBe('writing')
  })

  it('finishes under a view drawn at once with her words (a ready view)', () => {
    const ready: Part = {
      type: 'tool-render_view',
      toolCallId: 'ready-1',
      state: 'output-available',
    }
    expect(stepOf([step, words('Votre portefeuille.'), ready, step])).toBe('finishing')
    expect(
      stepOf([step, words('Votre portefeuille.'), ready, step, tool('suggest_follow_ups')]),
    ).toBe('finishing')
    // A view the model asks for is still prepared.
    expect(stepOf([step, words('Votre portefeuille.'), step, tool('render_view')])).toBe('view')
  })

  it('keeps the line before open_screen and suggest_follow_ups', () => {
    expect(stepOf([tool('get_portfolio'), tool('open_screen')])).toBe('portfolio')
    expect(stepOf([step, words('Voilà.'), tool('suggest_follow_ups')])).toBe('writing')
    expect(stepOf([tool('open_screen')])).toBe('reading')
  })
})

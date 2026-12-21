import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { keys as messageKeys } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'

/**
 * Every line `core` writes on an order's timeline has its text in BO-21's « Historique »
 * (`bo.event.` and the action, its dots made underscores): a line with none says its bare
 * status, or its code. The actions are read from `core`'s domain, in the forms it writes them:
 * `action:` followed by `'subscription.…'` literals up to the next property (a ternary names
 * both), or a constant of that value; a move with its own `action: '…'`; and a case of `apply`
 * that moves with `go(…)`, named by its own `action` or else by the case.
 */
const domain = join(import.meta.dirname, '../../../core/src/domain')
const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return sources(full)
    return name.endsWith('.ts') && !name.endsWith('.test.ts') ? [full] : []
  })

export function writtenActions(texts: string[]): string[] {
  const out = new Set<string>()
  for (const text of texts) {
    // `action: cond ? 'subscription.a' : 'subscription.b',`: a property (never a comment's
    // words), up to the next one.
    for (const m of text.matchAll(
      /(?:^[ \t]*|[{,][ \t]*)action:([\s\S]*?)(?:,\s*\n|,\s*[a-zA-Z]+\s*[:,}]|\})/gm,
    ))
      for (const word of (m[1] ?? '').matchAll(/'subscription\.([a-z_]+)'/g))
        out.add(word[1] as string)
    // A line's action named once, as a constant (`PAPER_FILED`).
    for (const m of text.matchAll(/const [A-Z_]+ = 'subscription\.([a-z_]+)'/g))
      out.add(m[1] as string)
    // `move(tx, w, sub, to, { action: … })`: the words up to the next property of the options.
    for (const call of text.matchAll(/\bmove\(tx,([\s\S]*?)\}\)/g)) {
      const named = /\baction:([\s\S]*?)(?:,\s*[a-zA-Z]+\s*[:,}]|,?\s*$)/.exec(call[1] as string)
      for (const word of (named?.[1] ?? '').matchAll(/'([a-z_]+)'/g)) out.add(word[1] as string)
    }
    // `case 'attest': … return go('awaiting_signature')`: the move is named by its case, unless
    // the call names its own (`go('commitment_confirmed', { action: 'commitment_confirmed' })`).
    for (const block of text.split(/\n\s*case '/).slice(1)) {
      const name = /^([a-z_]+)'/.exec(block)?.[1]
      for (const call of block.matchAll(/\bgo\(([^()]*)\)/g)) {
        const own = /\baction:\s*'([a-z_]+)'/.exec(call[1] as string)?.[1]
        if (own) out.add(own)
        else if (name) out.add(name)
      }
    }
  }
  return [...out].sort()
}

describe('the history of a subscription (BO-21)', () => {
  it('has a text for every action core writes on an order', () => {
    const texts = sources(domain).map((path) => readFileSync(path, 'utf8'))
    const actions = writtenActions(texts)
    // The reader finds them: a literal, a move's own name, a ternary, a case.
    for (const known of [
      'paper_form_filed',
      'signed_offline',
      'withdrawn',
      'cancelled',
      'attest',
      'complete',
      'commitment_confirmed',
      'mandate_signed_offline',
    ])
      expect(actions.includes(known), known).toBe(true)
    const keys = new Set<string>(messageKeys)
    const missing = actions.filter((a) => !keys.has(`bo.event.subscription_${a}`))
    expect(missing).toEqual([])
  })

  it('reads the forms core writes', () => {
    const text = `
      action: 'subscription.reminded',
      record(tx, w, {
        action:
          paper
            ? 'subscription.mandate_signed_offline'
            : 'subscription.mandate_signed',
        after: { x: 'subscription.not_an_action' },
      })
      export const PAPER = 'subscription.paper_form_filed'
      return move(tx, w, sub, 'cancelled', {
        action:
          late ? 'withdrawn' : 'cancelled',
        set: { status: 'x' },
      })
      switch (action) {
        case 'attest':
          return go('awaiting_signature')
        case 'complete':
          return go(advised ? 'awaiting_adviser' : 'awaiting_signature')
        case 'confirm_commitment':
          return go('commitment_confirmed', { action: 'commitment_confirmed' })
        case 'sign': {
          return move(tx, w, sub, 'under_review', { action: 'signed', said: 'y' })
        }
      }`
    expect(writtenActions([text])).toEqual([
      'attest',
      'cancelled',
      'commitment_confirmed',
      'complete',
      'mandate_signed',
      'mandate_signed_offline',
      'paper_form_filed',
      'reminded',
      'signed',
      'withdrawn',
    ])
  })
})

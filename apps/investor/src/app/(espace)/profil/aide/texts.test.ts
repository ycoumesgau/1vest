import { describe, expect, it } from 'vitest'
import { texts } from '@/lib/text'
import { demoOf, textsOf } from './texts'

// D1 v281 (#803 point 9): an account born of the sign-up is never told a team received its request.
const x = texts('fr')

describe('the help page’s texts', () => {
  it('for an account whose request reaches 1vest: the team, « envoyée », the caption', () => {
    const t = textsOf(x, false, null, null, true)
    expect(t.lead).toBe(x.say('inv.help.write.lead'))
    expect(t.sentTitle).toBe(x.say('inv.help.sent.title'))
    expect(t.sentBody).toBe(x.say('inv.help.sent.body'))
    expect(t.sentOn).toBe(x.say('inv.help.sent.on'))
    expect(demoOf(x, true)).toBe(x.say('inv.help.demo'))
  })

  it('for an account born of the sign-up: kept, reaching no one, « enregistrée », no caption', () => {
    for (const lp of [false, true]) {
      const t = textsOf(x, lp, lp ? 'SC Montclar Patrimoine' : null, 'Grégoire', false)
      expect(t.lead).toBe(x.say('inv.help.write.lead.trial'))
      expect(t.sentTitle).toBe('Votre demande est enregistrée')
      expect(t.sentBody).toBe(x.say('inv.help.sent.body.trial'))
      expect(t.sentOn).toBe('Enregistrée le')
    }
    expect(demoOf(x, false)).toBe(null)
  })
})

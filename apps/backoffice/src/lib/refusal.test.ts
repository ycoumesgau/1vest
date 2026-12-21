import { describe, expect, it } from 'vitest'
import { refusalText } from './refusal'

describe('what core keeps of a piece’s refusal (D3 v123)', () => {
  const illegible = { value: 'illegible', label: 'Illegible', shared: 'Illisible', message: 'x' }

  it('sends the reason in the investors’ language, then the message when there is one', () => {
    const compose = '{{reason}} : {{message}}'
    expect([
      refusalText(illegible, '  La copie est floue.  ', compose),
      refusalText(illegible, '   ', compose),
      refusalText(illegible, 'Prix: $& {{reason}}', compose),
    ]).toEqual(['Illisible : La copie est floue.', 'Illisible', 'Illisible : Prix: $& {{reason}}'])
  })
})

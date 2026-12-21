import { describe, expect, it } from 'vitest'
import { composeFor } from './compose'

const keys = (o: ReturnType<typeof composeFor>) => o.when.map(([, key]) => key)

describe('BO-24 while a paper form waits (#243, core #289, D3 v112 BO-24-papier)', () => {
  it('sends to the adviser alone, and says the order stays « À signer »', () => {
    const paper = composeFor('subscription', true, true)
    expect(paper.paper).toBe(true)
    expect(paper.investor).toBe(false)
    expect(keys(paper)).toEqual([
      'bo.compose.paper.when.status',
      'bo.compose.paper.when.notice',
      'bo.compose.paper.when.answer',
      'bo.compose.paper.when.closes',
      'bo.compose.paper.when.silence',
    ])
  })
  it('offers both, and says the move, on an order under control', () => {
    const usual = composeFor('subscription', false, true)
    expect(usual.paper).toBe(false)
    expect(usual.investor).toBe(true)
    expect(usual.adviser).toBe(true)
    expect(keys(usual)).toEqual([
      'bo.compose.when.status',
      'bo.compose.when.notice',
      'bo.compose.when.answer',
      'bo.compose.when.silence',
    ])
  })
  it('says the file note on an investor file', () => {
    expect(keys(composeFor('file', false, false))[0]).toBe('bo.compose.when.file')
  })
})

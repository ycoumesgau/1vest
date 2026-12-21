// PAR-22-societe step 5 (#1245): the origin of funds read from and written to the file's block.
import { describe, expect, it } from 'vitest'
import { nextOriginBlock, originOf } from './company-origin'

describe('the company’s origin of funds on its file', () => {
  it('reads the first known origin and a non-empty detail', () => {
    expect(originOf({ sourceOfFunds: ['lottery', 'borrowing'], sourceOfFundsDetail: ' ' })).toEqual(
      { origin: 'borrowing', explanation: null },
    )
    expect(originOf(null)).toEqual({ origin: null, explanation: null })
  })

  it('writes nothing when nothing changes, nor an empty form over no block', () => {
    const data = { sourceOfFunds: ['asset_sale'], sourceOfFundsDetail: 'Vente' }
    expect(nextOriginBlock(data, { origin: 'asset_sale', explanation: ' Vente ' })).toBe(null)
    expect(nextOriginBlock(null, { origin: '', explanation: '' })).toBe(null)
    expect(nextOriginBlock(null, { origin: 'loan', explanation: '' })).toBe(null)
  })

  it('writes the origin chosen, keeping the block’s other origins when it is unchanged', () => {
    const data = { sourceOfFunds: ['asset_sale', 'borrowing'], sourceOfFundsDetail: 'Vente' }
    expect(nextOriginBlock(data, { origin: 'asset_sale', explanation: 'Vente de locaux' })).toEqual(
      { sourceOfFunds: ['asset_sale', 'borrowing'], sourceOfFundsDetail: 'Vente de locaux' },
    )
    expect(nextOriginBlock(data, { origin: 'other', explanation: '' })).toEqual({
      sourceOfFunds: ['other'],
      sourceOfFundsDetail: '',
    })
    expect(nextOriginBlock(null, { origin: 'borrowing', explanation: 'Prêt' })).toEqual({
      sourceOfFunds: ['borrowing'],
      sourceOfFundsDetail: 'Prêt',
    })
  })
})

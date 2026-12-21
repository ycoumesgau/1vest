// Where the adviser takes a company's file up again (D2 v215 `PAR-22-societe-cas` 15).
import { describe, expect, it } from 'vitest'
import { resumeStep } from './company-file'

const done = { tax: true, funds: true }

describe('the step « Reprendre le dossier » leads to', () => {
  it('is the first step the adviser has not finished, numbered as the rail', () => {
    expect(resumeStep({}, { tax: false, funds: false })).toEqual({ key: 'tax', number: 4 })
    expect(resumeStep({}, { tax: true, funds: false })).toEqual({ key: 'funds', number: 5 })
    expect(resumeStep({ people: 'Preuve de la règle de signature' }, done)).toEqual({
      key: 'people',
      number: 3,
    })
    expect(resumeStep({ ownership: 'Statuts' }, { tax: false, funds: false })).toEqual({
      key: 'ownership',
      number: 2,
    })
  })

  it('is the send once nothing is left to the adviser', () => {
    expect(resumeStep({}, done)).toEqual({ key: 'send', number: 6 })
  })
})

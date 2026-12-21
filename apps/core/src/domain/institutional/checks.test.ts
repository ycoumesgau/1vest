import { describe, expect, it } from 'vitest'
import type { Category } from '../files/category'
import { categoryVerdict, INSTITUTIONAL_FILE_CODES, INSTITUTIONAL_FILE_PARAMS } from './checks'

/** A category as `categoryOf` gives it, with only what line 15 reads. */
const category = (over: Partial<Category>): Category =>
  ({
    requested: 'professional',
    regulatedStatus: null,
    retained: null,
    documents: [],
    ...over,
  }) as unknown as Category

const retained = (value: string) => ({ value, at: '2026-12-01T09:00:00.000Z', by: 'u1' })

describe('BO-22 line 15, the category and its evidence (#721 point 29)', () => {
  it('blocks a professional class retained with no accepted piece', () => {
    const l = categoryVerdict(
      category({
        retained: retained('professional') as unknown as Category['retained'],
        documents: [{ kind: 'kbis', status: 'rejected' }] as unknown as Category['documents'],
      }),
      'Agathe Roumier',
    )
    expect([l.result, l.code, l.params.decidedBy]).toEqual([
      'block',
      'no_evidence',
      'Agathe Roumier',
    ])
  })

  it('passes it on an accepted piece, which it names', () => {
    const l = categoryVerdict(
      category({
        retained: retained('professional') as unknown as Category['retained'],
        documents: [
          { kind: 'kbis', status: 'rejected' },
          { kind: 'financial_statements', status: 'accepted' },
        ] as unknown as Category['documents'],
      }),
      null,
    )
    expect([l.result, l.code, l.params.pieces]).toEqual(['ok', 'retained', 'financial_statements'])
  })

  it('passes a retail class with no piece (the appropriateness test, owner 2 December 2026)', () => {
    const l = categoryVerdict(
      category({ retained: retained('retail') as unknown as Category['retained'] }),
      null,
    )
    expect([l.result, l.code]).toEqual(['ok', 'retail'])
  })

  it('passes per se on a confirmed regulated status, and blocks it unconfirmed', () => {
    const asked = { requested: 'per_se_professional' } as Partial<Category>
    const confirmed = categoryVerdict(
      category({
        ...asked,
        regulatedStatus: {
          value: 'insurer',
          decision: 'confirmed',
        } as unknown as Category['regulatedStatus'],
      }),
      null,
    )
    const pending = categoryVerdict(
      category({
        ...asked,
        regulatedStatus: {
          value: 'insurer',
          decision: 'to_confirm',
        } as unknown as Category['regulatedStatus'],
      }),
      null,
    )
    expect([confirmed.code, pending.result, pending.code]).toEqual([
      'per_se',
      'block',
      'not_retained',
    ])
  })
})

describe('line 15 to a role that does not read the file (#1287)', () => {
  it('drops every key the verdict reads from the file, and says the result alone', () => {
    const l = categoryVerdict(
      category({
        retained: retained('professional') as unknown as Category['retained'],
        documents: [{ kind: 'kbis', status: 'accepted' }] as unknown as Category['documents'],
      }),
      'Agathe Roumier',
    )
    const masked = INSTITUTIONAL_FILE_PARAMS[15] ?? []
    const code = INSTITUTIONAL_FILE_CODES[15]
    expect([
      Object.keys(l.params).filter((key) => !masked.includes(key)),
      code?.('ok'),
      code?.('block'),
    ]).toEqual([[], 'recorded', 'pending'])
  })
})

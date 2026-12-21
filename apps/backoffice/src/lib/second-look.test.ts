import { describe, expect, it } from 'vitest'
import { decisionFor } from './second-look'

describe('who may take a file’s decision now (BO-41, #897)', () => {
  const review = { status: 'in_review', approvedBy: null }
  const looked = { status: 'in_review', approvedBy: 'isabelle' }
  const compliance = (id: string) => ({ id, roles: ['compliance'] })

  it('closes the second look to who took the first decision, and opens it to another', () => {
    expect(decisionFor(looked, compliance('isabelle'))).toBe('self')
    expect(decisionFor(looked, compliance('thomas'))).toBe('open')
    expect(decisionFor(review, compliance('isabelle'))).toBe('open')
  })

  it('says to who is not of compliance that the decision is compliance’s', () => {
    expect(decisionFor(review, { id: 'camille', roles: ['admin'] })).toBe('staff')
    expect(decisionFor(looked, { id: 'isabelle', roles: ['admin'] })).toBe('staff')
  })

  it('says nothing of a file not in review', () => {
    expect(decisionFor({ status: 'approved', approvedBy: 'isabelle' }, compliance('x'))).toBe(null)
  })
})

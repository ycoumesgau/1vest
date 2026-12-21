import { describe, expect, it } from 'vitest'
import { NOTICES } from '../write'
import {
  PARTNER_CATEGORIES,
  partnerCategoryOf,
  STAFF_CATEGORIES,
  staffCategoryOf,
} from './categories'

/**
 * The codes no adviser switch governs, the staff's own (BO-10): a task, a late task, what tells
 * a team member, and a link an entity's team corrected, which goes to its refuser in compliance
 * (INV-63, D3 v228).
 */
const NOT_THE_ADVISER = Object.keys(NOTICES).filter(
  (c) => c === 'TASK' || c === 'LINK_CORRECTED' || /^(TASK_|STAFF_)/.test(c),
)

describe('the adviser’s categories (PAR-80)', () => {
  it('give every notice code a category, but the staff’s own', () => {
    const missing = Object.keys(NOTICES).filter(
      (code) => partnerCategoryOf(code) === null && !NOT_THE_ADVISER.includes(code),
    )
    expect(missing).toEqual([])
  })
  it('put a code in one category only', () => {
    const codes = Object.values(PARTNER_CATEGORIES).flat()
    expect(codes.length).toBe(new Set(codes).size)
  })
})

describe('the staff’s categories (BO-10)', () => {
  it('give each of the staff’s own codes, and security, one category', () => {
    expect(NOT_THE_ADVISER.length).toBeGreaterThan(1)
    expect([...NOT_THE_ADVISER, 'N15'].filter((code) => staffCategoryOf(code) === null)).toEqual([])
    const codes = Object.values(STAFF_CATEGORIES).flat()
    expect(codes.length).toBe(new Set(codes).size)
  })
})

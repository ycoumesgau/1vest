import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { formatsOf } from '../../../lib/formats'
import type { Words } from '../../../lib/say'
import { OpsTabs } from './tabs'

const as = (...staffRoles: string[]) =>
  ({ ...formatsOf('fr'), me: { staffRoles } }) as unknown as Words

const hrefs = (w: Words) =>
  (
    OpsTabs({ current: 'pai', toCheck: 0, w }) as ReactElement<{ tabs: { href: string }[] }>
  ).props.tabs.map((tab) => tab.href)

describe('the tabs of « Opérations »', () => {
  it('give « Échéances » to the middle office, whose list it is', () => {
    expect(hrefs(as('middle_office'))).toContain('/operations/echeances')
  })

  it('never give the administrator a link that core refuses (BO-12 shows her the events)', () => {
    expect(hrefs(as('admin'))).not.toContain('/operations/echeances')
    expect(hrefs(as('admin'))).toContain('/operations')
  })
})

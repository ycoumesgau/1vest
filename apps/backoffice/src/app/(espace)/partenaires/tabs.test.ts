import type { ReactElement } from 'react'
import { describe, expect, it } from 'vitest'
import { formatsOf } from '../../../lib/formats'
import type { Words } from '../../../lib/say'
import { PartnerTabs } from './tabs'

const as = (...staffRoles: string[]) =>
  ({ ...formatsOf('fr'), me: { staffRoles } }) as unknown as Words

const hrefs = (w: Words) =>
  (
    PartnerTabs({ current: 'firms', w }) as ReactElement<{ tabs: { href: string }[] }>
  ).props.tabs.map((tab) => tab.href)

describe('the tabs of « Partenaires »', () => {
  it('give « Rétrocessions » and « Attributions » to the middle office', () => {
    expect(hrefs(as('middle_office'))).toEqual([
      '/partenaires',
      '/partenaires/retrocessions',
      '/partenaires/attributions',
    ])
  })

  it('give sales, compliance and the administrator « Cabinets » only, never a link to a 404', () => {
    expect(hrefs(as('sales'))).toEqual(['/partenaires'])
    expect(hrefs(as('compliance'))).toEqual(['/partenaires'])
    expect(hrefs(as('admin'))).toEqual(['/partenaires'])
  })
})

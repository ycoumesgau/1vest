import { keys } from '@1vest/i18n'
import { describe, expect, it } from 'vitest'
import { EVIDENCE_KINDS } from './evidence-reading'

describe('the kinds of evidence a reading names', () => {
  it('are each said by the portals, in both languages', () => {
    const said = new Set<string>(keys)
    const unsaid = EVIDENCE_KINDS.filter((k) => !said.has(`partner.evidence.kind.${k}`))
    expect(unsaid).toEqual([])
  })

  it('are each said by the representative’s marks on a company’s file (#1247)', () => {
    const said = new Set<string>(keys)
    expect(EVIDENCE_KINDS.filter((k) => !said.has(`inv.cf.evidence.kind.${k}`))).toEqual([])
  })
})

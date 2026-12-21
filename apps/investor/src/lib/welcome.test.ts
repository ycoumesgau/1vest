// INV-04's « Continuer »: where `suite` may lead, and nowhere else (no open redirect).

import { describe, expect, it } from 'vitest'
import { resumeOf } from './welcome'

describe('resumeOf', () => {
  const id = '00000000-0000-4000-8000-000000000001'
  it('leads a signatory invited with the tax form on to the form she signs (#1152)', () => {
    const form = `/engagement/${id}/dossier/fiscalite/signer`
    expect(resumeOf(form)).toBe(form)
    // Invited from the entity's own file, outside any order (#1176).
    const own = `/entites/${id}/dossier/fiscalite/signer`
    expect(resumeOf(own)).toBe(own)
  })
  it('leads nowhere else', () => {
    for (const path of [
      `/engagement/${id}/dossier/fiscalite`,
      `/engagement/x/../../dossier/fiscalite/signer`,
      `//evil.test/engagement/${id}/dossier/fiscalite/signer`,
      `https://evil.test/engagement/${id}/dossier/fiscalite/signer`,
      `/entites/${id}/dossier/fiscalite`,
      `/entites/x/../../dossier/fiscalite/signer`,
      `//evil.test/entites/${id}/dossier/fiscalite/signer`,
      null,
    ])
      expect(resumeOf(path)).toBe(null)
  })
})

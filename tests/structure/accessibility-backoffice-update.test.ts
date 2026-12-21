import { describe, expect, it } from 'vitest'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { stepsOf, withId } from '../../scripts/accessibility.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { backofficeRead } from '../../scripts/accessibility-backoffice.mjs'
// @ts-expect-error: a plain ES module of the repository's scripts, with no declarations.
import { DECLARED_FILE_ID, UPDATE_FILE_ID } from '../../scripts/accessibility-backoffice-update.mjs'

type Block = { kind: string; status: string; previous?: unknown; data?: Record<string, unknown> }
type File = {
  update?: { sentAt: string | null; change?: { kind: string } | null }
  blocks: Block[]
  requirements: unknown[]
  residenceProof?: { matches: boolean }
}

/** BO-41 on an update the holder sent, in the accessibility audit (#574, D3 v172). */
describe('BO-41 on an update in the accessibility audit', () => {
  it('audits the file page on the update too, its id in place', () => {
    const pages = (stepsOf('backoffice', '/conformite/dossiers/[id]') as string[]).map(
      (r) => withId('backoffice', r) as string,
    )
    expect(pages.includes(`/conformite/dossiers/${UPDATE_FILE_ID}`)).toBe(true)
    // BO-41's decision tab (#574): the file, the update and the file escalated.
    expect(pages.filter((p) => p.endsWith('?onglet=decision')).length).toBe(3)
    // A new country declared and not sent, with the adviser's proof (D3 v196 state 1).
    expect(pages.includes(`/conformite/dossiers/${DECLARED_FILE_ID}`)).toBe(true)
    expect(pages.length).toBe(6)
  })

  it('draws an update sent, with blocks before and after and blocks unchanged', () => {
    const read = backofficeRead(`/v1/backoffice/files/${UPDATE_FILE_ID}`)
    expect(read.status).toBe(200)
    const file = read.body as File
    expect(Boolean(file.update?.sentAt)).toBe(true)
    const changed = file.blocks.filter((b) => b.status === 'pending_validation' && b.previous)
    expect(changed.map((b) => b.kind).sort()).toEqual(['contact', 'tax_residence'])
    expect(file.blocks.some((b) => b.previous === undefined)).toBe(true)
    expect(file.requirements.length).toBe(1)
    // The adviser's proof, in its gap state, so its box, banner and row are audited (D3 v196).
    expect(file.residenceProof?.matches).toBe(false)
    const declared = backofficeRead(`/v1/backoffice/files/${DECLARED_FILE_ID}`).body as File & {
      status: string
    }
    expect([declared.status, declared.update?.sentAt, Boolean(declared.residenceProof)]).toEqual([
      'update_due',
      null,
      true,
    ])
    // A new country, her block reopened with the certification due, as `core` serves it.
    expect(declared.update?.change?.kind).toBe('country')
    const tax = declared.blocks.find((b) => b.kind === 'tax_residence')
    expect([tax?.data?.certificationDue, Boolean(tax?.previous), tax?.status]).toEqual([
      true,
      true,
      'up_to_date',
    ])
    expect(backofficeRead(`/v1/backoffice/files/${UPDATE_FILE_ID}/timeline`).status).toBe(200)
  })
})

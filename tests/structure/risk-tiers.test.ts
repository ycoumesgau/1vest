import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tierOf } from '../../scripts/risk-tier.mjs'
import { readJson, root } from './helpers'

// The files that decide who may do what take tier 2 and a second pass (AGENTS.md, section 6).
// Each line is a path of the repository; the test fails if a rule stops naming it.
const DECIDE_RIGHTS = [
  'apps/core/src/domain/access/isolation.db.test.ts',
  'apps/core/src/domain/auth/signIn.ts',
  // #611: an accepted invitation grants preparer and team_admin.
  'apps/core/src/domain/invitations/service.ts',
  'apps/core/src/app/v1/[audience]/invitations/accept/route.ts',
  'apps/core/src/domain/db/migrations/0038_meeting_packs.sql',
]

// What binds the project takes tier 2 and a second pass too (AGENTS.md, section 6: the checks,
// CI, this contract, instructions for agents, the product requirements; #259).
const BINDS = [
  'AGENTS.md',
  'CLAUDE.md',
  'apps/investor/AGENTS.md',
  '.claude/agents/reviewer-risk.md',
  'docs/prd/00-foundations.md',
  'docs/prd/10-prd-investor.md',
  'docs/brand/onevest-brand-guide.md',
  '.github/workflows/ci.yml',
  '.claude/settings.json',
  'scripts/verify.mjs',
  'scripts/hooks/no-verify.mjs',
  'scripts/risk-tier.mjs',
  'verify.config.json',
  'risk-tiers.json',
  'biome.json',
  'tests/structure/risk-tiers.test.ts',
  'tests/accessibility/known.json',
  'apps/core/src/domain/db/migrate.ts',
]

describe('the risk tiers', () => {
  it('give tier 2 and a second pass to every file that binds the project (#259)', () => {
    const config = readJson('risk-tiers.json')
    for (const file of BINDS) {
      expect(existsSync(join(root, file)), file).toBe(true)
      const { tier, secondPass } = tierOf([file], config)
      expect(tier, file).toBe(2)
      expect(secondPass.includes(file), file).toBe(true)
    }
  })

  it('give a second pass to every file that decides a right', () => {
    const config = readJson('risk-tiers.json')
    for (const file of DECIDE_RIGHTS) {
      // A renamed file would make the line vacuous.
      expect(existsSync(join(root, file)), file).toBe(true)
      const { tier, secondPass } = tierOf([file], config)
      expect(tier, file).toBe(2)
      expect(secondPass.includes(file), file).toBe(true)
    }
  })
})

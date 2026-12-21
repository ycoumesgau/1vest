// Writes again the digests of every PDF `core` renders and pins (the fund documents' models,
// the stand-in DICs, the seed files' pieces, the seeded orders' notices), after a change of the
// PDF layout, of a text they print or of the seed they read. Each test writes its pin from what
// the code renders, then checks it as usual.
import { spawnSync } from 'node:child_process'

const pins = [
  ['FUND_DOCUMENTS_WRITE', 'apps/core/src/domain/documents/fund-document.test.ts'],
  ['DEMO_KIDS_WRITE', 'apps/core/src/domain/documents/demo-kid.test.ts'],
  // The notices before the pieces, whose module reads the notices' pin.
  ['SEED_NOTICES_WRITE', 'apps/core/src/domain/seed/notices.test.ts'],
  ['SEED_PIECES_WRITE', 'apps/core/src/domain/seed/pieces.test.ts'],
]
let failed = false
for (const [variable, file] of pins) {
  const run = spawnSync('pnpm', ['exec', 'vitest', 'run', '--project', 'core-unit', file], {
    stdio: 'inherit',
    env: { ...process.env, [variable]: '1' },
  })
  failed ||= run.status !== 0
}
process.exit(failed ? 1 : 0)

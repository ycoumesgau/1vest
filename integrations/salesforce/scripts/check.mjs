// The connector's own checks, one command (docs/external-workstreams.md): the scripts' tests,
// the generated metadata, then — when an org answers — a validation deploy that runs every
// local Apex test and enforces Salesforce's 75 % coverage. `--require-org` fails without one.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ensureOrg, ORG, sf, withPullPaused } from './sf.mjs'

const dir = fileURLToPath(new URL('..', import.meta.url))
process.chdir(dir)
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit' })
  if (r.status !== 0) process.exit(r.status ?? 1)
}
run(process.execPath, ['--test', 'scripts/lib.test.mjs', 'scripts/sf.test.mjs'])
run(process.execPath, ['scripts/generate.mjs', '--check'])

if (!ensureOrg()) {
  console.log(`Apex tests: NOT RUN (no org ${ORG}; set SF_AUTH_URL)`)
  process.exit(process.argv.includes('--require-org') ? 1 : 0)
}
withPullPaused(() =>
  sf(
    [
      'project',
      'deploy',
      'validate',
      '--source-dir',
      'force-app',
      '--test-level',
      'RunLocalTests',
      '--coverage-formatters',
      'text-summary',
      '--target-org',
      ORG,
      '--wait',
      '30',
    ],
    { json: false },
  ),
)
console.log('Apex tests: passed, coverage enforced by the validation')

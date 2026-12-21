// Sets up the org from this folder: deploys the metadata with the local Apex tests, assigns
// the permission set to the admin and the sales user, and starts the pull.
//   node scripts/deploy.mjs [--no-start]
import { fileURLToPath } from 'node:url'
import { apex, ensureOrg, ORG, sf } from './sf.mjs'

// From this folder, so the CLI's local config lands in its ignored .sf/.
const dir = fileURLToPath(new URL('..', import.meta.url))
process.chdir(dir)
if (!ensureOrg()) {
  console.error(`No org ${ORG}: set SF_AUTH_URL, or sign in with sf org login web --alias ${ORG}`)
  process.exit(1)
}
// Salesforce refuses to redeploy a class with a scheduled job pending: stop the pull first.
const scheduled = sf([
  'data',
  'query',
  '--target-org',
  ORG,
  '--query',
  "SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name LIKE '1vest core sync%'",
])
if (scheduled.totalSize > 0) {
  apex('CoreSyncScheduler.stop();')
  console.log('the pull is stopped for the deploy')
}
sf(
  [
    'project',
    'deploy',
    'start',
    '--source-dir',
    'force-app',
    '--test-level',
    'RunLocalTests',
    '--target-org',
    ORG,
    '--wait',
    '30',
  ],
  {
    json: false,
  },
)
console.log('deployed, local tests passed')

const users = sf([
  'data',
  'query',
  '--target-org',
  ORG,
  '--query',
  "SELECT Id, Username FROM User WHERE IsActive = true AND (Profile.Name = 'System Administrator' OR Profile.Name = 'Administrateur système' OR Username LIKE '%@1vest.invalid')",
])
const assigned = sf([
  'data',
  'query',
  '--target-org',
  ORG,
  '--query',
  "SELECT AssigneeId FROM PermissionSetAssignment WHERE PermissionSet.Name = 'Onevest_Core_Connector'",
])
const have = new Set(assigned.records.map((r) => r.AssigneeId))
for (const u of users.records.filter((r) => !have.has(r.Id))) {
  sf(
    [
      'org',
      'assign',
      'permset',
      '--name',
      'Onevest_Core_Connector',
      '--on-behalf-of',
      u.Username,
      '--target-org',
      ORG,
    ],
    { quiet: true },
  )
  console.log(`permission set assigned to ${u.Username}`)
}

if (!process.argv.includes('--no-start')) {
  apex('CoreSyncScheduler.start();')
  console.log('the pull runs every 2 minutes')
}

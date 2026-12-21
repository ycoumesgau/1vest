// Creates the invented sales user (rule 9, INV-70: « Votre contact 1vest »), the seed's sales
// persona, at the demo mailbox's alias: never the org's administrator. Idempotent on the username.
// A Salesforce user can be deactivated, never deleted. Needs DEMO_MAILBOX.
import { salesUser } from './lib.mjs'
import { seedSources } from './seed-sources.mjs'
import { ensureOrg, ORG, sf } from './sf.mjs'

if (!process.env.DEMO_MAILBOX) {
  console.error('DEMO_MAILBOX is not set')
  process.exit(1)
}
if (!ensureOrg()) {
  console.error(`No org ${ORG}`)
  process.exit(1)
}
const { personas } = await seedSources()
const user = salesUser(personas.STAFF, process.env.DEMO_MAILBOX)
const found = sf([
  'data',
  'query',
  '--target-org',
  ORG,
  '--query',
  `SELECT Id FROM User WHERE Username = '${user.Username}'`,
])
if (found.totalSize > 0) {
  console.log(`sales user exists: ${user.Username}`)
  process.exit(0)
}
const profile = sf([
  'data',
  'query',
  '--target-org',
  ORG,
  '--query',
  "SELECT Id FROM Profile WHERE Name IN ('Standard User', 'Utilisateur standard') LIMIT 1",
])
if (profile.totalSize === 0) throw new Error('no Standard User profile')
const values = Object.entries({ ...user, ProfileId: profile.records[0].Id })
  .map(([k, v]) => `${k}='${String(v).replaceAll("'", "\\'")}'`)
  .join(' ')
sf(['data', 'create', 'record', '--sobject', 'User', '--values', values, '--target-org', ORG])
console.log(`sales user created: ${user.Username}`)

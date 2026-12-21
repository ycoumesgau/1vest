// Turns on (or off) the pull's reading of the platform's contact requests (INV-105), which
// makes their cases. On only once core serves the route and lists only invented people's
// requests (rule 9, ADR « Contact requests »).
//   node scripts/set-contact-requests.mjs on|off
import { fileURLToPath } from 'node:url'
import { contactRequestsApex, contactRequestsReadBack } from './lib.mjs'
import { apex, ensureOrg, ORG, sf } from './sf.mjs'

const value = process.argv[2]
if (value !== 'on' && value !== 'off') {
  console.error('usage: node scripts/set-contact-requests.mjs on|off')
  process.exit(1)
}
process.chdir(fileURLToPath(new URL('..', import.meta.url)))
if (!ensureOrg()) {
  console.error(`No org ${ORG}: set SF_AUTH_URL`)
  process.exit(1)
}
apex(contactRequestsApex(value))
// Read back, not assumed: this switch alone lets the requests' text leave for the org.
const held = contactRequestsReadBack(
  sf([
    'data',
    'query',
    '--target-org',
    ORG,
    '--query',
    'SELECT SetupOwnerId, Read_Contact_Requests__c FROM Core_Sync_State__c',
  ]).records ?? [],
)
if (held !== value) {
  console.error(`contact requests: asked ${value}, the org holds ${held}`)
  process.exit(1)
}
console.log(`contact requests: ${held}, read back`)

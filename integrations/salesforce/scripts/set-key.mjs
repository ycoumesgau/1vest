// Enters the platform's salesforce service key on the External Credential's principal, from
// SALESFORCE_SERVICE_KEY; never printed, never in metadata, never on a command line.
import { ensureOrg, ORG, sf } from './sf.mjs'

const key = process.env.SALESFORCE_SERVICE_KEY
if (!key) {
  console.error('SALESFORCE_SERVICE_KEY is not set')
  process.exit(1)
}
if (!ensureOrg()) {
  console.error(`No org ${ORG}`)
  process.exit(1)
}
const body = {
  externalCredential: 'Onevest_Core',
  principalName: 'Service',
  principalType: 'NamedPrincipal',
  credentials: { Key: { value: key, encrypted: true } },
}
const path = '/services/data/v64.0/named-credentials/credential'
// PUT replaces a key already entered; POST enters the first one. The body goes through stdin
// (`--body -`): the CLI reads a file only from an `@path`, and stdin leaves no file behind.
for (const method of ['PUT', 'POST']) {
  try {
    sf(['api', 'request', 'rest', path, '--method', method, '--body', '-', '--target-org', ORG], {
      input: JSON.stringify(body),
      quiet: true,
    })
    console.log('service key entered on Onevest_Core / Service')
    process.exit(0)
  } catch (e) {
    if (method === 'POST') throw new Error(e.message.replaceAll(key, '***'))
  }
}

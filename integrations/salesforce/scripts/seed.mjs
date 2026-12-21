// Puts the seed's invented client groups and LP contacts in Salesforce (foundations 13: its
// commercial accounts and contacts before subscription), upserted on Core_Id__c, each group
// owned by the invented sales user. Needs DEMO_MAILBOX; run after create-sales-user.mjs.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { salesUser, seedRows, toCsv } from './lib.mjs'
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
const { seedId, personas } = await seedSources()
const { accounts, contacts } = seedRows(personas, seedId, process.env.DEMO_MAILBOX)
const { Username } = salesUser(personas.STAFF, process.env.DEMO_MAILBOX)
const owner = sf([
  'data',
  'query',
  '--target-org',
  ORG,
  '--query',
  `SELECT Id FROM User WHERE Username = '${Username}'`,
])
if (owner.totalSize === 0) throw new Error('run scripts/create-sales-user.mjs first')
for (const a of accounts) a.OwnerId = owner.records[0].Id

const dir = mkdtempSync(join(tmpdir(), 'sf-seed-'))
try {
  for (const [sobject, rows] of [
    ['Account', accounts],
    ['Contact', contacts],
  ]) {
    const file = join(dir, `${sobject}.csv`)
    writeFileSync(file, toCsv(rows))
    sf([
      'data',
      'upsert',
      'bulk',
      '--sobject',
      sobject,
      '--file',
      file,
      '--external-id',
      'Core_Id__c',
      '--wait',
      '10',
      '--target-org',
      ORG,
    ])
    console.log(`${rows.length} ${sobject} upserted`)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}

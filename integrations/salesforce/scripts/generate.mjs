// Writes the metadata derived from the platform's seed: the picklist of share classes, and the
// record type that offers them. `--check` fails when a committed file differs (scripts/check.mjs
// runs it).
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { lpClasses, recordTypeXml, shareClassFieldXml } from './lib.mjs'
import { seedSources } from './seed-sources.mjs'

const at = (path) =>
  fileURLToPath(new URL(`../force-app/main/default/objects/Opportunity/${path}`, import.meta.url))
const { seedId, funds } = await seedSources()
const classes = lpClasses(funds, seedId)
const files = [
  [at('fields/Share_Class__c.field-meta.xml'), shareClassFieldXml(classes)],
  [at('recordTypes/Institutional_Subscription.recordType-meta.xml'), recordTypeXml(classes)],
]

if (process.argv.includes('--check')) {
  for (const [target, xml] of files) {
    let current = ''
    try {
      current = readFileSync(target, 'utf8')
    } catch {}
    if (current !== xml) {
      console.error(`${target} is out of date: run node scripts/generate.mjs`)
      process.exit(1)
    }
  }
  console.log('generated metadata: up to date')
} else {
  for (const [target, xml] of files) {
    writeFileSync(target, xml)
    console.log(`wrote ${target}`)
  }
}

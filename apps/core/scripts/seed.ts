/**
 * Seeds the domain after the migrations: inserts what is absent, changes nothing that exists
 * (foundations 14); then the CMS's first builder, if the collection is empty, and the e-mail
 * templates and the lexicon's entries that are missing, and the code's interface texts; and the
 * machines' accounts from their keys in the environment (Salesforce ADR: a changed key replaces
 * its digest, nothing lifts a revocation). Run by the production build after
 * `migrate.ts`, and by hand with `--local` (`--reset` also empties the domain first). Any other
 * build skips it, like the migrations.
 */
import { getPayload } from 'payload'
import { Client } from 'pg'
import { ensureDemoCaps } from '../src/cms/caps/ensure'
import { ensureEmailTemplates } from '../src/cms/email/ensureTemplates'
import { ensureFirstBuilder } from '../src/cms/firstBuilder'
import { ensureGlossary } from '../src/cms/glossary/ensure'
import { ensureTexts } from '../src/cms/texts/ensure'
import { connect } from '../src/domain/db/client'
import { MIGRATION_LOCK, migrationMode } from '../src/domain/db/migrate'
import { SESSION_FLAG } from '../src/domain/db/runtime'
import {
  provisionServiceAccount,
  SERVICE_KEY_VARIABLE,
  type ServiceKind,
} from '../src/domain/machine/accounts'
import { reset, seed, seedPlan } from '../src/domain/seed'

if (migrationMode(process.env, process.argv) === 'skip') {
  console.log('seed: skipped, not a production build (pass --local to run it here)')
  process.exit(0)
}

const url = process.env.DATABASE_URL
if (!url) {
  console.error('seed: missing DATABASE_URL')
  process.exit(1)
}
const plan = seedPlan(process.env)

// Payload connects as this script does, through the session pooler, not through the server's
// transaction pooler (`runtime.ts`): its config reads the flag when it is loaded, hence the
// import after it.
process.env[SESSION_FLAG] = 'on'
const { default: config } = await import('../src/payload.config')
if (!plan.people) {
  console.log('seed: DEMO_MAILBOX is not set: fund data only, the people wait for the mailbox')
} else if (!process.env.DEMO_MAILBOX) {
  console.log('seed: DEMO_MAILBOX is not set; personas use the reserved demo@example.test')
}

/**
 * A failure in one line, without the query's parameters (a batch of rows) or anything Payload
 * attaches: the driver's code, constraint and message only.
 */
const describe = (error: unknown): string => {
  const cause = (error as { cause?: unknown })?.cause ?? error
  const { code, constraint, message } = cause as {
    code?: string
    constraint?: string
    message?: string
  }
  if (code)
    return `database error ${code}${constraint ? ` on ${constraint}` : ''}: ${message ?? ''}`
  // The seed's own refusals start with "seed:" and hold no data; any other only its name.
  if (error instanceof Error) return error.message.startsWith('seed: ') ? error.message : error.name
  return 'unknown error'
}

// The migration lock: a seed never runs beside a migration or another seed.
const lock = new Client({ connectionString: url })
await lock.connect().catch((error: Error) => {
  // The driver's message names the host or the user, never the password.
  console.error(`seed: cannot connect: ${error.message}`)
  process.exit(1)
})
await lock.query('SET lock_timeout = 0')
await lock.query('SET statement_timeout = 0')
await lock.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK])
const { pool, db } = connect(url, { options: '-c statement_timeout=120s' })
try {
  const resetFirst = process.argv.includes('--reset') && process.argv.includes('--local')
  const inserted = resetFirst ? await reset(db) : await seed(db, process.env, plan)
  console.log(`seed: ${inserted} rows inserted${resetFirst ? ' after a reset' : ''}`)
  // The machines' accounts from their keys (#390); what was done, never a key.
  for (const kind of process.env.AUTH_SECRET
    ? (Object.keys(SERVICE_KEY_VARIABLE) as ServiceKind[])
    : []) {
    const done = await provisionServiceAccount(
      db,
      process.env.AUTH_SECRET ?? '',
      kind,
      process.env[SERVICE_KEY_VARIABLE[kind]],
    )
    console.log(`seed: service account ${kind}: ${done}`)
  }
  const payload = await getPayload({ config })
  try {
    const builder = await ensureFirstBuilder(payload)
    // Names only, never values.
    if (builder === 'skipped') {
      console.log('seed: no first builder (FIRST_BUILDER_EMAIL or FIRST_BUILDER_PASSWORD unset)')
    } else console.log(`seed: first builder ${builder}`)
    const templates = await ensureEmailTemplates(payload)
    console.log(
      `seed: e-mail templates created: ${templates.created.length > 0 ? templates.created.join(', ') : 'none'}`,
    )
    if (templates.carried.length > 0) {
      console.log(`seed: builders' texts carried into templates: ${templates.carried.join(', ')}`)
    }
    const caps = await ensureDemoCaps(payload)
    console.log(
      `seed: demo caps created: ${caps.created.length > 0 ? caps.created.join(', ') : 'none'}, removed: ${caps.removed.length > 0 ? caps.removed.join(', ') : 'none'}`,
    )
    const terms = await ensureGlossary(payload)
    console.log(`seed: lexicon entries created: ${terms.length}`)
    const texts = await ensureTexts(payload)
    console.log(
      `seed: interface texts created: ${texts.created}, code's texts changed: ${texts.changed}, removed: ${texts.removed}`,
    )
    if (texts.dropped.length > 0) {
      console.warn(
        `seed: builders' texts of e-mail templates removed, not carried (they did not fit): ${texts.dropped.join(', ')}`,
      )
    }
    if (texts.unfit.length > 0) {
      console.warn(
        `seed: replacements that no longer fit the code's text, not shown: ${texts.unfit.join(', ')}`,
      )
    }
  } finally {
    await payload.db.destroy?.()
  }
} catch (error) {
  console.error(`seed: failed: ${describe(error)}`)
  process.exitCode = 1
} finally {
  await pool.end()
  await lock.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK])
  await lock.end()
}
process.exit(process.exitCode ?? 0)

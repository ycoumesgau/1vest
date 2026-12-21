// Runs the Salesforce CLI. Its path: SF_BIN, or `sf` on the PATH. The org: alias SF_ORG
// (default `1vest`), signed in from SF_AUTH_URL when it is set. No value of a secret is
// ever passed on a command line or printed: SF_AUTH_URL goes through stdin.
import { spawnSync } from 'node:child_process'

export const ORG = process.env.SF_ORG || '1vest'
const BIN = process.env.SF_BIN || 'sf'

/** Removes anything shaped like an SFDX auth URL or a bearer token from a message. */
export function redact(text) {
  return String(text)
    .replace(/force:\/\/\S+/g, 'force://[redacted]')
    .replace(/\b00D\w{12,15}![\w.]+/g, '[redacted token]')
    .replace(/\b5Aep\w[\w.]{20,}/g, '[redacted token]')
}

/** Runs `sf …`; answers its parsed `--json` result, or throws with its message. */
export function sf(args, { input, json = true, quiet = false } = {}) {
  const full = json ? [...args, '--json'] : args
  const run = spawnSync(BIN, full, {
    input,
    encoding: 'utf8',
    stdio: [
      input === undefined ? 'inherit' : 'pipe',
      json ? 'pipe' : 'inherit',
      json ? 'pipe' : 'inherit',
    ],
    maxBuffer: 64 * 1024 * 1024,
    // On Windows the CLI is sf.cmd, which only a shell starts.
    shell: process.platform === 'win32',
  })
  if (run.error)
    throw new Error(`sf could not start (${run.error.code}): install @salesforce/cli or set SF_BIN`)
  if (!json) {
    if (run.status !== 0) throw new Error(`sf ${args[0]} ${args[1] ?? ''} failed`)
    return null
  }
  let out
  try {
    // `apex run` from stdin prints its typing prompt before the JSON: read from the first brace.
    const text =
      args[0] === 'apex' ? run.stdout.slice(Math.max(0, run.stdout.indexOf('{'))) : run.stdout
    out = JSON.parse(text)
  } catch {
    throw new Error(`sf ${args.slice(0, 3).join(' ')}: no JSON answer (status ${run.status})`)
  }
  if (out.status !== 0) {
    // Only the redacted message leaves: the CLI's answer can echo its input (a sign-in URL in
    // its suggested actions), so the answer itself is never attached to the error.
    throw new Error(`sf ${args.slice(0, 3).join(' ')}: ${redact(out.message ?? out.name)}`)
  }
  if (!quiet && out.warnings?.length) for (const w of out.warnings) console.warn(`warning: ${w}`)
  return out.result
}

/** True when the org alias answers; signs in from SF_AUTH_URL first when it is set. */
export function ensureOrg() {
  if (process.env.SF_AUTH_URL) {
    sf(['org', 'login', 'sfdx-url', '--sfdx-url-stdin', '-', '--alias', ORG, '--set-default'], {
      input: process.env.SF_AUTH_URL,
      quiet: true,
    })
  }
  try {
    sf(['org', 'display', '--target-org', ORG], { quiet: true })
    return true
  } catch {
    return false
  }
}

/** Runs anonymous Apex from a string (never a secret). */
export function apex(code) {
  const result = sf(['apex', 'run', '--target-org', ORG], { input: code })
  if (!result.success)
    throw new Error(`anonymous Apex failed: ${result.compileProblem || result.exceptionMessage}`)
  return result
}

/**
 * Runs `work` with the pull paused: Salesforce refuses to deploy, even to validate, a class
 * with a scheduled job pending. The pull starts again after `work`, passed or failed, and after
 * an interruption (Ctrl-C, a stop): the signal is held until the restart is done. Only a kill
 * that cannot be caught leaves it stopped; `deploy.mjs` starts it again.
 */
export function withPullPaused(work) {
  const scheduled = sf([
    'data',
    'query',
    '--target-org',
    ORG,
    '--query',
    "SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name LIKE '1vest core sync%'",
  ])
  if (!(scheduled.totalSize > 0)) return work()
  let interrupted = null
  const hold = (signal) => {
    interrupted = signal
  }
  process.on('SIGINT', hold)
  process.on('SIGTERM', hold)
  apex('CoreSyncScheduler.stop();')
  console.log('the pull is paused')
  try {
    return work()
  } finally {
    try {
      apex('CoreSyncScheduler.start();')
      console.log('the pull is started again')
    } catch (e) {
      // Said, never in place of the work's own error.
      console.error(`the pull could not start again: ${e.message}; run node scripts/deploy.mjs`)
    }
    process.off('SIGINT', hold)
    process.off('SIGTERM', hold)
    if (interrupted) process.exit(interrupted === 'SIGINT' ? 130 : 143)
  }
}

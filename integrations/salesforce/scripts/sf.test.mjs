// The sign-in URL's path through sf.mjs, against a fake CLI that echoes it as the real one
// did: on stdin only, never on argv, never in a thrown message.
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

const URL_ = 'force://PlatformCLI::5AepFAKEREFRESHTOKEN0123456789abcdef@example.my.salesforce.com'
const dir = mkdtempSync(join(tmpdir(), 'fake-sf-'))
const log = join(dir, 'calls.jsonl')
const bin = join(dir, 'sf')
writeFileSync(
  bin,
  `#!${process.execPath}
const fs = require('node:fs')
let stdin = ''
// A query and a validation take no stdin: theirs is the terminal's.
if (!['data', 'project'].includes(process.argv[2])) {
  try { stdin = fs.readFileSync(0, 'utf8') } catch {}
}
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ argv: process.argv.slice(2), stdin }) + '\\n')
if (process.argv[2] === 'data') {
  process.stdout.write(JSON.stringify({ status: 0, result: { totalSize: Number(process.env.FAKE_SCHEDULED ?? 0) } }))
  process.exit(0)
}
if (process.argv[2] === 'project') process.exit(Number(process.env.FAKE_VALIDATE ?? 0))
if (process.argv.includes('apex')) {
  process.stdout.write('Start typing Apex code. Press the Enter key after each line, then press CTRL+D when finished.\\n')
  process.stdout.write(JSON.stringify({ status: 0, result: { success: true, compiled: true } }))
  process.exit(0)
}
const echo = stdin + ' ' + process.argv.slice(2).join(' ')
process.stdout.write(JSON.stringify({ status: 1, message: 'Unexpected argument: ' + echo, actions: [echo, '00D000000000001!AQ0Abc.def'] }))
process.exit(1)
`,
)
chmodSync(bin, 0o755)
process.env.SF_BIN = bin
process.env.SF_AUTH_URL = URL_
const { apex, ensureOrg, sf, withPullPaused } = await import('./sf.mjs')
after(() => rmSync(dir, { recursive: true, force: true }))

test('the sign-in URL goes through stdin, never argv, and a refusal never prints it', () => {
  let message = ''
  let error
  try {
    ensureOrg()
  } catch (e) {
    error = e
    message = e.message
  }
  const calls = readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse)
  const login = calls[0]
  assert.equal(login.argv.includes('login'), true)
  assert.equal(login.stdin, URL_)
  assert.equal(login.argv.join(' ').includes('force://'), false)
  assert.equal(message.length > 0, true)
  assert.equal(message.includes('5AepFAKE'), false)
  assert.equal(message.includes('AQ0Abc'), false)
  // Nothing of the CLI's answer rides on the error either.
  assert.equal(JSON.stringify({ ...error }).includes('5AepFAKE'), false)
})

test('anonymous Apex from stdin is read past the prompt the CLI prints first', () => {
  assert.equal(apex('System.debug(1);').success, true)
  const calls = readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse)
  assert.equal(calls.at(-1).stdin, 'System.debug(1);')
})

const calls = () => readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse)
const validate = () => sf(['project', 'deploy', 'validate'], { json: false })

test('a validation pauses a scheduled pull and starts it again, passed or failed', () => {
  process.env.FAKE_SCHEDULED = '1'
  for (const result of ['0', '1']) {
    process.env.FAKE_VALIDATE = result
    const before = calls().length
    let failed = false
    try {
      withPullPaused(validate)
    } catch {
      failed = true
    }
    assert.equal(failed, result === '1')
    const steps = calls()
      .slice(before)
      .map((c) => (c.argv[0] === 'apex' ? c.stdin : c.argv[0]))
    assert.deepEqual(steps, [
      'data',
      'CoreSyncScheduler.stop();',
      'project',
      'CoreSyncScheduler.start();',
    ])
  }
})

test('an unscheduled pull is left alone', () => {
  process.env.FAKE_SCHEDULED = '0'
  process.env.FAKE_VALIDATE = '0'
  const before = calls().length
  withPullPaused(validate)
  assert.deepEqual(
    calls()
      .slice(before)
      .map((c) => c.argv[0]),
    ['data', 'project'],
  )
})

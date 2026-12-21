import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exitCode, FOLDERS, foldersIn, plan, runSteps } from '../../scripts/outside-checks.mjs'
import { manifests, readJson, root } from './helpers'

type Step = { name: string; run: string; group?: string }
type Planned = { dir: string; command: string }
const levels = readJson<{ fast: Step[]; full: Step[] }>('verify.config.json')

describe('the checks of the code outside the workspace', () => {
  it('run on every push (the fast level)', () => {
    expect(levels.fast.some((step) => step.run === 'node scripts/outside-checks.mjs')).toBe(true)
  })

  it('install each folder from its lockfile, frozen, then run its whole check', () => {
    expect(FOLDERS.map((folder) => folder.dir)).toEqual(['mobile', 'agents/video-assistant'])
    expect(FOLDERS.find((f) => f.dir === 'mobile')?.install).toBe(
      'npm ci --ignore-scripts --no-audit --no-fund',
    )
    expect(FOLDERS.find((f) => f.dir === 'agents/video-assistant')?.install).toBe(
      'ONNXRUNTIME_NODE_INSTALL=skip pnpm install --frozen-lockfile --config.confirm-modules-purge=false',
    )
    const steps = plan(
      root,
      () => true,
      () => [],
    ).steps.map((step: Planned) => step.command)
    expect(steps).toEqual(FOLDERS.flatMap((folder) => [folder.install, folder.check]))
  })

  it('skip a folder that is not in the tree, and say so', () => {
    const { steps, skipped } = plan(
      root,
      (path: string) => path.startsWith('mobile'),
      () => [],
    )
    expect(skipped).toEqual(['agents/video-assistant'])
    expect(steps.every((step: Planned) => step.dir === 'mobile')).toBe(true)
  })

  it('refuse a declared folder present without its lockfile, rather than skip it', () => {
    const { steps, skipped, problems } = plan(
      root,
      (path: string) => path !== 'mobile/package-lock.json',
      () => [],
    )
    expect(skipped).toEqual([])
    expect(problems).toEqual(['mobile/ has no package-lock.json: it cannot be installed frozen.'])
    expect(steps.some((step: Planned) => step.dir === 'mobile')).toBe(false)
  })

  it('name a folder outside the workspace that no entry declares', () => {
    const { undeclared } = plan(
      root,
      () => false,
      () => ['agents/video-assistant', 'integrations/salesforce', 'mobile'],
    )
    expect(undeclared).toEqual(['integrations/salesforce'])
  })

  it('fail on the first failing command, and run nothing after it', () => {
    const ran: string[] = []
    const steps = [
      { dir: 'mobile', command: 'install' },
      { dir: 'mobile', command: 'check' },
      { dir: 'agents/video-assistant', command: 'install' },
    ]
    const result = runSteps(steps, (step: Planned) => {
      ran.push(`${step.dir} ${step.command}`)
      return step.command === 'check' ? 1 : 0
    })
    expect(result.ok).toBe(false)
    expect(result.failed).toEqual(steps[1])
    expect(ran).toEqual(['mobile install', 'mobile check'])
    expect(runSteps(steps, () => 0).ok).toBe(true)
  })

  it('exit red on a problem of the plan, or a failed step, and green otherwise', () => {
    expect(exitCode({ problems: ['mobile/ has no package-lock.json'], ok: true })).toBe(1)
    expect(exitCode({ problems: [], ok: false })).toBe(1)
    expect(exitCode({ problems: [], ok: true })).toBe(0)
  })
})

describe('the folders outside the workspace, on a tree that has them', () => {
  const base = mkdtempSync(join(tmpdir(), 'outside-'))
  const write = (path: string, text: string) => {
    mkdirSync(join(base, path, '..'), { recursive: true })
    writeFileSync(join(base, path), text)
  }
  const manifest = (name: string) => JSON.stringify({ name, dependencies: { zod: '4.1.12' } })
  write('package.json', manifest('root'))
  write('apps/core/package.json', manifest('core'))
  write('packages/ui/package.json', manifest('ui'))
  write('mobile/package.json', manifest('mobile'))
  write('agents/video-assistant/package.json', manifest('worker'))
  write('agents/notes/README.md', 'no manifest')
  write('integrations/salesforce/package.json', manifest('salesforce'))

  it('are found under mobile/, agents/ and integrations/, each its own install', () => {
    expect(foldersIn(base)).toEqual(['agents/video-assistant', 'integrations/salesforce', 'mobile'])
    expect(manifests(base).map(({ path, install }) => `${path} ${install}`)).toEqual([
      'package.json workspace',
      'apps/core/package.json workspace',
      'packages/ui/package.json workspace',
      'agents/video-assistant/package.json agents/video-assistant',
      'integrations/salesforce/package.json integrations/salesforce',
      'mobile/package.json mobile',
    ])
    rmSync(base, { recursive: true, force: true })
  })
})

describe('the script itself', () => {
  it('exits red when a declared folder is present without its lockfile', () => {
    const base = mkdtempSync(join(tmpdir(), 'outside-run-'))
    try {
      spawnSync('git', ['init', '-q'], { cwd: base })
      mkdirSync(join(base, 'mobile'))
      writeFileSync(join(base, 'mobile/package.json'), '{"name":"mobile"}')
      const run = spawnSync(process.execPath, [join(root, 'scripts/outside-checks.mjs')], {
        cwd: base,
        encoding: 'utf8',
      })
      expect(run.stderr).toMatch(/mobile\/ has no package-lock\.json/)
      expect(run.status).toBe(1)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})

#!/usr/bin/env node
/**
 * The checks of the code that lives outside the workspace: the mobile shell (`mobile/`) and the
 * video assistant's worker (`agents/video-assistant/`). Each folder has its own lockfile and
 * dependencies, and brings its own checks in one command (`docs/external-workstreams.md`,
 * section 2); this script is how the fast level of `verify.mjs` runs them, on every push: the
 * folder installed from its lockfile, then its whole check (its generated copies of the
 * workspace current, types, tests). A copy another track left stale is seen at that track's push.
 *
 * A declared folder absent from the tree is said and skipped (its workstream has not merged
 * yet); one present without its lockfile fails. A folder outside the workspace that holds a
 * `package.json` and is not declared below is named first: it is checked by nothing until it is.
 *
 * Usage: node scripts/outside-checks.mjs
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The folders outside the workspace, and their commands, run from the folder. */
export const FOLDERS = [
  {
    dir: 'mobile',
    lockfile: 'package-lock.json',
    // No lifecycle script runs: the check needs none, and none runs unreviewed on a push.
    install: 'npm ci --ignore-scripts --no-audit --no-fund',
    check: 'npm run check',
  },
  {
    dir: 'agents/video-assistant',
    lockfile: 'pnpm-lock.yaml',
    // onnxruntime-node's install would fetch a CUDA build (about 300 MB, unhashed) from NuGet;
    // its CPU build ships in the package, and is all the checks need.
    install: 'ONNXRUNTIME_NODE_INSTALL=skip pnpm install --frozen-lockfile --config.confirm-modules-purge=false',
    check: 'pnpm run check',
  },
]

/** Where code outside the workspace may live (`docs/external-workstreams.md`). */
export const OUTSIDE = ['mobile', 'agents', 'integrations']

/** The folders holding a `package.json` outside the workspace, declared or not. */
export const foldersIn = (root) => {
  const found = []
  if (existsSync(join(root, 'mobile/package.json'))) found.push('mobile')
  for (const parent of OUTSIDE.filter((name) => name !== 'mobile')) {
    if (!existsSync(join(root, parent))) continue
    for (const name of readdirSync(join(root, parent))) {
      if (existsSync(join(root, parent, name, 'package.json'))) found.push(`${parent}/${name}`)
    }
  }
  return found.sort()
}

/**
 * What to run: for each declared folder in the tree, its install then its check. A declared
 * folder present without its lockfile is a problem, never a skip.
 */
export const plan = (root, exists = (path) => existsSync(join(root, path)), found = foldersIn) => {
  const declared = FOLDERS.map((folder) => folder.dir)
  const steps = []
  const skipped = []
  const problems = []
  for (const folder of FOLDERS) {
    if (!exists(folder.dir)) {
      skipped.push(folder.dir)
      continue
    }
    if (!exists(join(folder.dir, folder.lockfile))) {
      problems.push(`${folder.dir}/ has no ${folder.lockfile}: it cannot be installed frozen.`)
      continue
    }
    steps.push({ dir: folder.dir, command: folder.install }, { dir: folder.dir, command: folder.check })
  }
  const undeclared = found(root).filter((dir) => !declared.includes(dir))
  return { steps, skipped, problems, undeclared }
}

/** Runs the steps in order and stops at the first failure; `run` answers an exit status. */
export const runSteps = (steps, run) => {
  for (const step of steps) {
    const status = run(step)
    if (status !== 0) return { ok: false, failed: step }
  }
  return { ok: true, failed: null }
}

/** The script's exit status: 1 for a problem of the plan or a failed step, 0 otherwise. */
export const exitCode = ({ problems, ok }) => (problems.length > 0 || !ok ? 1 : 0)

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).stdout.trim() || process.cwd()
  const { steps, skipped, problems, undeclared } = plan(root)
  for (const dir of undeclared) {
    process.stdout.write(`outside-checks: ${dir}/ has a package.json and no declared check: checked by nothing (scripts/outside-checks.mjs).\n`)
  }
  for (const dir of skipped) process.stdout.write(`outside-checks: ${dir}/ is not in this tree, nothing to check.\n`)
  for (const problem of problems) process.stderr.write(`outside-checks: ${problem}\n`)
  const { ok, failed } =
    problems.length > 0
      ? { ok: false, failed: null }
      : runSteps(steps, (step) => {
          process.stdout.write(`outside-checks: (${step.dir}) ${step.command}\n`)
          return spawnSync(step.command, { cwd: join(root, step.dir), shell: true, stdio: 'inherit' }).status ?? 1
        })
  if (failed) process.stderr.write(`outside-checks: "${failed.command}" failed in ${failed.dir}/. Fix it; do not bypass it.\n`)
  process.exit(exitCode({ problems, ok }))
}

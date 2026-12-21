import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { foldersIn } from '../../scripts/outside-checks.mjs'

export const root = join(import.meta.dirname, '..', '..')

export const readJson = <T = Record<string, unknown>>(path: string): T =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as T

export type Manifest = {
  name: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  overrides?: Record<string, unknown>
}

/**
 * Every package.json of the repository: the workspace's (the root, `apps/*`, `packages/*`) and
 * those outside it (`mobile/`, `agents/*`, `integrations/*`, found as `scripts/outside-checks.mjs`
 * finds them). `install` names the install it belongs to: `workspace`, or the outside folder,
 * which has its own lockfile. `base` is the repository by default; a test passes a fixture.
 */
export const manifests = (
  base: string = root,
): { path: string; install: string; manifest: Manifest }[] => {
  const found = [{ path: 'package.json', install: 'workspace' }]
  for (const dir of ['apps', 'packages']) {
    for (const name of readdirSync(join(base, dir)))
      found.push({ path: `${dir}/${name}/package.json`, install: 'workspace' })
  }
  for (const dir of foldersIn(base)) found.push({ path: `${dir}/package.json`, install: dir })
  return found.map(({ path, install }) => ({
    path,
    install,
    manifest: JSON.parse(readFileSync(join(base, path), 'utf8')) as Manifest,
  }))
}

/**
 * Lint one source text as if it were a file in the directory of `path`, with the project's
 * Biome config. The probe file is written next to the real code, so that the overrides that
 * apply to that directory apply to it, and removed afterwards.
 */
export const lint = (path: string, source: string) => {
  const probe = join(dirname(path), `probe-${randomUUID()}${extname(path)}`)
  mkdirSync(join(root, dirname(path)), { recursive: true })
  writeFileSync(join(root, probe), source)
  try {
    const result = spawnSync(
      join(root, 'node_modules/.bin/biome'),
      ['lint', '--vcs-use-ignore-file=false', probe],
      { cwd: root, encoding: 'utf8' },
    )
    const output = `${result.stdout}${result.stderr}`
    // An ignored path exits non-zero too, which would pass a probe for the wrong reason.
    if (/No files were processed|provided but ignored/.test(output)) {
      throw new Error(`Biome ignored the probe ${probe}: ${output}`)
    }
    return { status: result.status, output }
  } finally {
    rmSync(join(root, probe), { force: true })
  }
}

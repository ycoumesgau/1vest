import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { manifests, root } from './helpers'

const exact = /^(\d+\.\d+\.\d+(-[\w.]+)?|workspace:\*)$/

describe('dependencies', () => {
  it('pins every dependency to an exact version', () => {
    const loose: string[] = []
    for (const { path, manifest } of manifests()) {
      for (const deps of [manifest.dependencies, manifest.devDependencies]) {
        for (const [name, version] of Object.entries(deps ?? {})) {
          if (!exact.test(version)) loose.push(`${path}: ${name}@${version}`)
        }
      }
    }
    expect(loose).toEqual([])
  })

  it('pins every override of the root manifest to an exact version', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    const overrides: Record<string, string> = manifest.pnpm?.overrides ?? {}
    expect(Object.entries(overrides).filter(([, version]) => !exact.test(version))).toEqual([])
  })

  // Rule 12 and the dependencies ADR: one version per family in each install. The workspace is
  // one install; a folder outside it (the Expo shell, the video worker) is another, and follows
  // its own platform for React (Expo pins the React its React Native ships). TypeScript is one
  // version across the whole repository.
  it('keeps one version per framework family within each install, and one TypeScript', () => {
    const families: Record<string, RegExp> = {
      next: /^next$/,
      react: /^react(-dom)?$/,
      payload: /^(payload|@payloadcms\/.+)$/,
      typescript: /^typescript$/,
    }
    const versionsOf = (entries: ReturnType<typeof manifests>, pattern: RegExp) => {
      const versions = new Set<string>()
      for (const { manifest } of entries) {
        for (const deps of [manifest.dependencies, manifest.devDependencies]) {
          for (const [name, version] of Object.entries(deps ?? {})) {
            if (pattern.test(name)) versions.add(version)
          }
        }
      }
      return [...versions]
    }
    const all = manifests()
    const installs = [...new Set(all.map(({ install }) => install))]
    expect(installs.includes('workspace')).toBe(true)
    for (const install of installs) {
      const entries = all.filter((entry) => entry.install === install)
      for (const [family, pattern] of Object.entries(families)) {
        expect(versionsOf(entries, pattern).length <= 1, `${install}: ${family}`).toBe(true)
      }
    }
    expect(versionsOf(all, families.typescript as RegExp).length <= 1, 'typescript').toBe(true)
  })

  it('pins every override of a manifest outside the workspace (npm `overrides`)', () => {
    const loose = manifests()
      .filter(({ install }) => install !== 'workspace')
      .flatMap(({ path, manifest }) =>
        Object.entries(manifest.overrides ?? {})
          .filter(([, version]) => typeof version !== 'string' || !exact.test(version))
          .map(([name]) => `${path}: ${name}`),
      )
    expect(loose).toEqual([])
  })

  it('makes pnpm write exact versions and refuse missing peers', () => {
    const npmrc = readFileSync(join(root, '.npmrc'), 'utf8')
    expect(npmrc).toMatch(/^save-exact=true$/m)
    expect(npmrc).toMatch(/^auto-install-peers=false$/m)
  })

  it('makes every install outside the workspace write exact versions too', () => {
    const outside = [...new Set(manifests().map(({ install }) => install))].filter(
      (install) => install !== 'workspace',
    )
    const loose = outside.filter((install) => {
      const path = join(root, install, '.npmrc')
      return !existsSync(path) || !/^save-exact=true$/m.test(readFileSync(path, 'utf8'))
    })
    expect(loose).toEqual([])
  })
})

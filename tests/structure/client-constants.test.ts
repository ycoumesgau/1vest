import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { root } from './helpers'

/**
 * A server module that imports a constant from a `'use client'` module gets a client reference,
 * not the value: INV-23's exports pointed to `/portefeuille/function(){throw Error(…)}` (a 404 in
 * production, 14 December 2026). A constant shared by both lives in a module with no directive.
 * Components (PascalCase) cross the boundary by design; constants (SCREAMING_CASE) never can.
 */
const portals = ['investor', 'partner', 'backoffice']
const SOURCE = /\.(ts|tsx)$/
const isClient = (text: string) => /^\s*['"]use client['"]/.test(text)

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    // A lint probe of another structure test (`helpers.ts`, `lint`) comes and goes meanwhile.
    if (name.startsWith('probe-')) continue
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (SOURCE.test(name) && !/\.test\.tsx?$/.test(name)) yield path
  }
}

function resolve(app: string, from: string, spec: string): string | null {
  const base = spec.startsWith('@/')
    ? join(root, 'apps', app, 'src', spec.slice(2))
    : spec.startsWith('.')
      ? join(from, '..', spec)
      : null
  if (!base) return null
  for (const candidate of [
    `${base}.tsx`,
    `${base}.ts`,
    join(base, 'index.tsx'),
    join(base, 'index.ts'),
  ])
    if (existsSync(candidate)) return candidate
  return null
}

/** The constants a server module of the portals imports from a client module. */
function crossings(): string[] {
  const found: string[] = []
  for (const app of portals) {
    for (const file of files(join(root, 'apps', app, 'src'))) {
      const text = readFileSync(file, 'utf8')
      if (isClient(text)) continue
      for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
        const target = resolve(app, file, m[2])
        if (!target || !isClient(readFileSync(target, 'utf8'))) continue
        const names = m[1]
          .split(',')
          .map(
            (n) =>
              n
                .trim()
                .replace(/^type\s+.*/, '')
                .split(/\s+as\s+/)[0],
          )
          .filter((n) => /^[A-Z][A-Z0-9_]+$/.test(n))
        for (const name of names) found.push(`${file.slice(root.length + 1)}: ${name} from ${m[2]}`)
      }
    }
  }
  return found
}

describe('constants across the client boundary', () => {
  it('no server module of a portal imports a constant from a client module', () => {
    expect(crossings()).toEqual([])
  })
})

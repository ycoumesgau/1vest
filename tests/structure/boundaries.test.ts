import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lint, manifests, root } from './helpers'

const portals = ['investor', 'partner', 'backoffice']

describe('repository shape', () => {
  it('has the four web apps and the shared packages, and no mobile app inside the workspace', () => {
    for (const app of ['core', ...portals]) {
      expect(existsSync(join(root, 'apps', app, 'package.json')), app).toBe(true)
    }
    expect(existsSync(join(root, 'apps', 'mobile'))).toBe(false)
  })

  it('keeps the CMS, the database drivers and the ORMs out of every manifest but core', () => {
    const forbidden =
      /^(payload|@payloadcms\/.+|pg|pg-.+|postgres|drizzle-orm|drizzle-kit|kysely|prisma|@prisma\/.+|@neondatabase\/.+|@vercel\/postgres|@supabase\/.+)$/
    for (const { path, manifest } of manifests()) {
      if (path === 'apps/core/package.json') continue
      const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })
      expect(
        names.filter((name) => forbidden.test(name)),
        path,
      ).toEqual([])
    }
  })
})

describe('import boundary lint', () => {
  for (const app of portals) {
    for (const source of [
      "import 'payload'",
      "import { getPayload } from 'payload'",
      "import { postgresAdapter } from '@payloadcms/db-postgres'",
      "import { Pool } from 'pg'",
      "import { eq } from 'drizzle-orm'",
      "import { pgTable } from 'drizzle-orm/pg-core'",
      "import { createClient } from '@supabase/supabase-js'",
      "import { createServerClient } from '@supabase/ssr'",
      "import Client from 'pg/lib/client'",
      "import { Kysely } from 'kysely'",
      "import { neon } from '@neondatabase/serverless'",
      "import { sql } from '@vercel/postgres'",
    ]) {
      it(`refuses \`${source}\` in ${app}`, () => {
        const result = lint(`apps/${app}/src/probe.ts`, `${source}\nexport {}\n`)
        expect(result.status, result.output).not.toBe(0)
        expect(result.output).toContain('noRestrictedImports')
      })
    }
  }

  it('lets core import the CMS and the database driver', () => {
    const result = lint('apps/core/src/probe.ts', "import 'payload'\nimport 'pg'\nexport {}\n")
    expect(result.status, result.output).toBe(0)
  })
})

describe('text keys', () => {
  it('refuses a text written in JSX', () => {
    const result = lint(
      'apps/partner/src/app/probe.tsx',
      'export const Probe = () => <p>Bonjour</p>\n',
    )
    expect(result.status, result.output).not.toBe(0)
    expect(result.output).toContain('noJsxLiterals')
  })

  it('accepts a text read from a key', () => {
    const result = lint(
      'apps/partner/src/app/probe.tsx',
      "import { t } from '@1vest/i18n'\nexport const Probe = () => <p>{t('demo.banner')}</p>\n",
    )
    expect(result.status, result.output).toBe(0)
  })
})

describe('folders the lint skips', () => {
  // Each skipped folder of core, at the same place in a portal: it must still be linted.
  for (const folder of [
    'src/app/(payload)',
    'src/cms/migrations',
    'src/domain/db/migrations/meta',
  ]) {
    it(`skips ${folder} in core only`, () => {
      const result = lint(`apps/partner/${folder}/probe.ts`, "import 'pg'\nexport {}\n")
      expect(result.status, result.output).not.toBe(0)
      expect(result.output.includes('noRestrictedImports'), result.output).toBe(true)
    })
  }
})

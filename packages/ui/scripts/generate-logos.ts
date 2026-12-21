// Writes src/logos.ts (the two logos of the design system as data URIs). Every app icon is a
// variable of the published sheet since D0 version 23, so no icon file is copied or generated.
// Run with `pnpm --filter @1vest/ui logos`; a test fails when the file differs.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { logosTs } from '../src/logos-source.ts'

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
writeFileSync(
  join(root, 'src/logos.ts'),
  logosTs(
    read('design-system/assets/Logos/onevest-logo.svg'),
    read('design-system/assets/Logos/onevest-logo-white.svg'),
  ),
)

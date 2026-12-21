import path from 'node:path'
import type { Rights } from '../access/authorize'
import { forbidden, type Outcome, ok } from '../outcome'
import { type ApiDescription, describeApi } from './describe'

/** Where the route files are, under the deployment's working folder (traced in `next.config`). */
export const ROUTES_ROOT = path.join('src', 'app', 'v1')

let described: (ApiDescription & { generatedAt: string }) | null = null

/**
 * BO-93 « Documentation de l'API »: the administrator's alone, as BO-93 (foundations, « API
 * documentation »: no access is opened to a partner). Described once per instance, dated by the
 * release's build.
 */
export function readApiDescription(
  rights: Rights,
  root = path.join(process.cwd(), ROUTES_ROOT),
  builtAt = process.env.API_DESCRIBED_AT,
): Outcome<ApiDescription & { generatedAt: string }> {
  if (rights.audience !== 'backoffice' || !rights.staffRoles.includes('admin')) return forbidden()
  // A route folder missing from the deployment is a defect of its build: it fails loudly.
  // The release's build time (`next.config`), the same on every instance; else the first read.
  described ??= { ...describeApi(root), generatedAt: builtAt ?? new Date().toISOString() }
  return ok(described)
}

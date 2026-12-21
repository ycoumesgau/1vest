import type { Payload } from 'payload'
import { TRUSTED_LOADER } from './collections/Builders'

/**
 * Creates the first builder of the CMS when the collection is empty, from
 * `FIRST_BUILDER_EMAIL` and `FIRST_BUILDER_PASSWORD`, both set in the deployment platform. Once
 * a builder exists it changes nothing: the others are invited from the admin.
 */
export async function ensureFirstBuilder(
  payload: Payload,
  env: Record<string, string | undefined> = process.env,
): Promise<'created' | 'present' | 'skipped'> {
  const email = env.FIRST_BUILDER_EMAIL
  const password = env.FIRST_BUILDER_PASSWORD
  if (!email || !password) return 'skipped'
  const { totalDocs } = await payload.count({ collection: 'builders', overrideAccess: true })
  if (totalDocs > 0) return 'present'
  await payload.create({
    collection: 'builders',
    data: { email, password },
    context: { [TRUSTED_LOADER]: true },
    overrideAccess: true,
  })
  return 'created'
}

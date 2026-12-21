import { assertBootEnv } from './boot'
import { runtimeRoute } from './domain/db/runtime'

export function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  assertBootEnv()
  // The migration role's address is for the build (data-and-migrations ADR); Vercel hands it
  // to the functions as well. The server never needs it: it leaves the environment at start.
  delete process.env.MIGRATION_DATABASE_URL
  // The route only, never the address: the log says whether the server pools per transaction.
  console.log(
    `core: the server reaches Postgres through ${runtimeRoute(process.env.DATABASE_URL ?? '')}`,
  )
}

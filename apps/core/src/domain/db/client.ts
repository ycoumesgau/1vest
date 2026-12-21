import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool, type PoolConfig } from 'pg'
import { applyVisitor } from './context'
import * as schema from './schema'

export type Database = ReturnType<typeof connect>['db']

/**
 * The domain's connection, the one way `core` reaches schema `app`. The caller owns the pool:
 * a route reuses the process's pool, a test or a script closes its own.
 */
export const connect = (
  connectionString: string,
  extra: Omit<PoolConfig, 'connectionString'> = {},
) => {
  const pool = new Pool({ max: 5, ...extra, connectionString })
  const db = drizzle({ client: pool, schema, casing: 'snake_case' })
  // Every transaction opened during a request carries its visitor and run (`context.ts`): the
  // marks of what it inserts and the outbox's kept e-mails follow from them, at no insert site.
  const open = db.transaction.bind(db)
  db.transaction = ((fn, config) =>
    open(async (tx) => {
      await applyVisitor(tx)
      return fn(tx)
    }, config)) as typeof db.transaction
  return { pool, db }
}

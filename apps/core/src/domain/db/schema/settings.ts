import { jsonb, text, uuid } from 'drizzle-orm/pg-core'
import { app, at, createdAt } from './_schema'
import { appUser } from './parties'

/** House rules set in BO-94 and per fund in BO-61. A change is logged on the timeline. */
export const parameter = app.table('parameter', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<unknown>().notNull(),
  scope: text('scope').notNull().default('house'),
  updatedBy: uuid('updated_by').references(() => appUser.id),
  updatedAt: at('updated_at').notNull().defaultNow(),
  createdAt: createdAt(),
})

/** Demo checkpoints: the seed plus a prepared state, restored by an administrator. */
export const demoCheckpoint = app.table('demo_checkpoint', {
  key: text('key').primaryKey(),
  label: text('label').notNull(),
  restoredAt: at('restored_at'),
  restoredBy: uuid('restored_by').references(() => appUser.id),
  createdAt: createdAt(),
})

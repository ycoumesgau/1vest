import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

/**
 * The two entries of the builder's signature (D0 v167 BuilderCredit), with the addresses the
 * owner gave on 15 December 2026 as their first values: a builder may change them in the CMS.
 * Its own migration: a value added to an enum cannot be used in the transaction that adds it.
 */
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   INSERT INTO "cms"."app_links" ("platform", "url") VALUES
    ('linkedin', 'https://www.linkedin.com/in/ycoumesgau/'),
    ('website', 'https://yoann.coumes-gauchet.fr')
   ON CONFLICT ("platform") DO NOTHING;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "cms"."app_links" WHERE "platform" IN ('linkedin', 'website');`)
}

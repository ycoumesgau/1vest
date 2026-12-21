import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_app_links_platform" ADD VALUE 'linkedin';
  ALTER TYPE "cms"."enum_app_links_platform" ADD VALUE 'website';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "cms"."app_links" WHERE "platform" IN ('linkedin', 'website');
  ALTER TABLE "cms"."app_links" ALTER COLUMN "platform" SET DATA TYPE text;
  DROP TYPE "cms"."enum_app_links_platform";
  CREATE TYPE "cms"."enum_app_links_platform" AS ENUM('ios', 'android');
  ALTER TABLE "cms"."app_links" ALTER COLUMN "platform" SET DATA TYPE "cms"."enum_app_links_platform" USING "platform"::"cms"."enum_app_links_platform";`)
}

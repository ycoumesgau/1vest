import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E10';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E10.partner';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "cms"."email_templates" WHERE "key"::text IN ('notice.E10', 'notice.E10.partner');
  ALTER TABLE "cms"."email_templates" ALTER COLUMN "key" SET DATA TYPE text;
  DROP TYPE "cms"."enum_email_templates_key";
  CREATE TYPE "cms"."enum_email_templates_key" AS ENUM('sign-in.investor', 'sign-in.partner', 'sign-in.backoffice', 'invitation.E2', 'invitation.E3', 'invitation.E4', 'invitation.E4.partner', 'notice.E5', 'notice.E6', 'notice.E6.partner', 'notice.E7', 'notice.E8', 'notice.E8.partner', 'notice.E9');
  ALTER TABLE "cms"."email_templates" ALTER COLUMN "key" SET DATA TYPE "cms"."enum_email_templates_key" USING "key"::"cms"."enum_email_templates_key";`)
}

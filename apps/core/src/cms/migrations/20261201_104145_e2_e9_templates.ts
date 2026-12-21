import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'invitation.E2';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'invitation.E3';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'invitation.E4';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'invitation.E4.partner';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E5';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E6';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E6.partner';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E7';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E8';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E8.partner';
  ALTER TYPE "cms"."enum_email_templates_key" ADD VALUE 'notice.E9';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "cms"."email_templates" WHERE "key"::text NOT IN ('sign-in.investor', 'sign-in.partner', 'sign-in.backoffice');
  ALTER TABLE "cms"."email_templates" ALTER COLUMN "key" SET DATA TYPE text;
  DROP TYPE "cms"."enum_email_templates_key";
  CREATE TYPE "cms"."enum_email_templates_key" AS ENUM('sign-in.investor', 'sign-in.partner', 'sign-in.backoffice');
  ALTER TABLE "cms"."email_templates" ALTER COLUMN "key" SET DATA TYPE "cms"."enum_email_templates_key" USING "key"::"cms"."enum_email_templates_key";`)
}

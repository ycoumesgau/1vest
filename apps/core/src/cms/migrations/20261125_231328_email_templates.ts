import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_email_templates_key" AS ENUM('sign-in.investor', 'sign-in.partner', 'sign-in.backoffice');
  CREATE TABLE "cms"."email_templates" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" "cms"."enum_email_templates_key" NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."email_templates_locales" (
  	"subject" varchar NOT NULL,
  	"body" varchar NOT NULL,
  	"action" varchar NOT NULL,
  	"footer" varchar NOT NULL,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "cms"."_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "email_templates_id" integer;
  ALTER TABLE "cms"."email_templates_locales" ADD CONSTRAINT "email_templates_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."email_templates"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "email_templates_key_idx" ON "cms"."email_templates" USING btree ("key");
  CREATE INDEX "email_templates_updated_at_idx" ON "cms"."email_templates" USING btree ("updated_at");
  CREATE INDEX "email_templates_created_at_idx" ON "cms"."email_templates" USING btree ("created_at");
  CREATE UNIQUE INDEX "email_templates_locales_locale_parent_id_unique" ON "cms"."email_templates_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "email_templates_locales_parent_id_idx" ON "cms"."email_templates_locales" USING btree ("_parent_id");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_email_templates_fk" FOREIGN KEY ("email_templates_id") REFERENCES "cms"."email_templates"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_email_templates_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("email_templates_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."email_templates" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."email_templates_locales" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."email_templates" CASCADE;
  DROP TABLE "cms"."email_templates_locales" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_email_templates_fk";
  
  DROP INDEX "cms"."payload_locked_documents_rels_email_templates_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "email_templates_id";
  DROP TYPE "cms"."enum_email_templates_key";`)
}

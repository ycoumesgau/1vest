import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_app_links_platform" AS ENUM('ios', 'android');
  CREATE TABLE "cms"."app_links" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"platform" "cms"."enum_app_links_platform" NOT NULL,
  	"url" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "app_links_id" integer;
  CREATE UNIQUE INDEX "app_links_platform_idx" ON "cms"."app_links" USING btree ("platform");
  CREATE INDEX "app_links_updated_at_idx" ON "cms"."app_links" USING btree ("updated_at");
  CREATE INDEX "app_links_created_at_idx" ON "cms"."app_links" USING btree ("created_at");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_app_links_fk" FOREIGN KEY ("app_links_id") REFERENCES "cms"."app_links"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_app_links_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("app_links_id");
  INSERT INTO "cms"."app_links" ("platform") VALUES ('ios'), ('android');`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."app_links" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."app_links" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_app_links_fk";
  
  DROP INDEX "cms"."payload_locked_documents_rels_app_links_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "app_links_id";
  DROP TYPE "cms"."enum_app_links_platform";`)
}

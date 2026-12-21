import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "cms"."demo_caps" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"description" varchar,
  	"standard" numeric NOT NULL,
  	"value" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "demo_caps_id" integer;
  CREATE UNIQUE INDEX "demo_caps_key_idx" ON "cms"."demo_caps" USING btree ("key");
  CREATE INDEX "demo_caps_updated_at_idx" ON "cms"."demo_caps" USING btree ("updated_at");
  CREATE INDEX "demo_caps_created_at_idx" ON "cms"."demo_caps" USING btree ("created_at");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_demo_caps_fk" FOREIGN KEY ("demo_caps_id") REFERENCES "cms"."demo_caps"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_demo_caps_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("demo_caps_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."demo_caps" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."demo_caps" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_demo_caps_fk";
  
  DROP INDEX "cms"."payload_locked_documents_rels_demo_caps_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "demo_caps_id";`)
}

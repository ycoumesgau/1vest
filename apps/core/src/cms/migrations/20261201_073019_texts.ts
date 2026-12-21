import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "cms"."texts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"key" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."texts_locales" (
  	"code" varchar,
  	"text" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "cms"."_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "texts_id" integer;
  ALTER TABLE "cms"."texts_locales" ADD CONSTRAINT "texts_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."texts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "texts_key_idx" ON "cms"."texts" USING btree ("key");
  CREATE INDEX "texts_updated_at_idx" ON "cms"."texts" USING btree ("updated_at");
  CREATE INDEX "texts_created_at_idx" ON "cms"."texts" USING btree ("created_at");
  CREATE UNIQUE INDEX "texts_locales_locale_parent_id_unique" ON "cms"."texts_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "texts_locales_parent_id_idx" ON "cms"."texts_locales" USING btree ("_parent_id");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_texts_fk" FOREIGN KEY ("texts_id") REFERENCES "cms"."texts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_texts_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("texts_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."texts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."texts_locales" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."texts" CASCADE;
  DROP TABLE "cms"."texts_locales" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_texts_fk";
  
  DROP INDEX "cms"."payload_locked_documents_rels_texts_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "texts_id";`)
}

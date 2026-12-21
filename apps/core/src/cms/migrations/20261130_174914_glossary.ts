import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_glossary_audiences" AS ENUM('investor', 'partner', 'backoffice');
  CREATE TABLE "cms"."glossary_aliases" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"_locale" "cms"."_locales" NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"form" varchar NOT NULL
  );
  
  CREATE TABLE "cms"."glossary_audiences" (
  	"order" integer NOT NULL,
  	"parent_id" integer NOT NULL,
  	"value" "cms"."enum_glossary_audiences",
  	"id" serial PRIMARY KEY NOT NULL
  );
  
  CREATE TABLE "cms"."glossary" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"slug" varchar NOT NULL,
  	"source_title" varchar,
  	"source_url" varchar,
  	"source_date" timestamp(3) with time zone,
  	"compliance" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."glossary_locales" (
  	"term" varchar NOT NULL,
  	"short" varchar NOT NULL,
  	"long" varchar,
  	"id" serial PRIMARY KEY NOT NULL,
  	"_locale" "cms"."_locales" NOT NULL,
  	"_parent_id" integer NOT NULL
  );
  
  CREATE TABLE "cms"."glossary_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"glossary_id" integer
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "glossary_id" integer;
  ALTER TABLE "cms"."glossary_aliases" ADD CONSTRAINT "glossary_aliases_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."glossary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."glossary_audiences" ADD CONSTRAINT "glossary_audiences_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "cms"."glossary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."glossary_locales" ADD CONSTRAINT "glossary_locales_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "cms"."glossary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."glossary_rels" ADD CONSTRAINT "glossary_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "cms"."glossary"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."glossary_rels" ADD CONSTRAINT "glossary_rels_glossary_fk" FOREIGN KEY ("glossary_id") REFERENCES "cms"."glossary"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "glossary_aliases_order_idx" ON "cms"."glossary_aliases" USING btree ("_order");
  CREATE INDEX "glossary_aliases_parent_id_idx" ON "cms"."glossary_aliases" USING btree ("_parent_id");
  CREATE INDEX "glossary_aliases_locale_idx" ON "cms"."glossary_aliases" USING btree ("_locale");
  CREATE INDEX "glossary_audiences_order_idx" ON "cms"."glossary_audiences" USING btree ("order");
  CREATE INDEX "glossary_audiences_parent_idx" ON "cms"."glossary_audiences" USING btree ("parent_id");
  CREATE UNIQUE INDEX "glossary_slug_idx" ON "cms"."glossary" USING btree ("slug");
  CREATE INDEX "glossary_updated_at_idx" ON "cms"."glossary" USING btree ("updated_at");
  CREATE INDEX "glossary_created_at_idx" ON "cms"."glossary" USING btree ("created_at");
  CREATE UNIQUE INDEX "glossary_locales_locale_parent_id_unique" ON "cms"."glossary_locales" USING btree ("_locale","_parent_id");
  CREATE INDEX "glossary_locales_parent_id_idx" ON "cms"."glossary_locales" USING btree ("_parent_id");
  CREATE INDEX "glossary_rels_order_idx" ON "cms"."glossary_rels" USING btree ("order");
  CREATE INDEX "glossary_rels_parent_idx" ON "cms"."glossary_rels" USING btree ("parent_id");
  CREATE INDEX "glossary_rels_path_idx" ON "cms"."glossary_rels" USING btree ("path");
  CREATE INDEX "glossary_rels_glossary_id_idx" ON "cms"."glossary_rels" USING btree ("glossary_id");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_glossary_fk" FOREIGN KEY ("glossary_id") REFERENCES "cms"."glossary"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_glossary_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("glossary_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."glossary_aliases" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."glossary_audiences" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."glossary" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."glossary_locales" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."glossary_rels" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."glossary_aliases" CASCADE;
  DROP TABLE "cms"."glossary_audiences" CASCADE;
  DROP TABLE "cms"."glossary" CASCADE;
  DROP TABLE "cms"."glossary_locales" CASCADE;
  DROP TABLE "cms"."glossary_rels" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_glossary_fk";
  
  DROP INDEX "cms"."payload_locked_documents_rels_glossary_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "glossary_id";
  DROP TYPE "cms"."enum_glossary_audiences";`)
}

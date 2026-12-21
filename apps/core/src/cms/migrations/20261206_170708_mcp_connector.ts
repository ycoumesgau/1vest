import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "cms"."enum_mcp_connections_revoked_reason" AS ENUM('refresh_reuse', 'code_reuse');
  CREATE TYPE "cms"."enum_mcp_journal_type" AS ENUM('consent_granted', 'consent_denied', 'token_issued', 'token_refreshed', 'token_refused', 'lineage_revoked', 'tool_call');
  CREATE TABLE "cms"."mcp_connections" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"builder_id" integer,
  	"client_id" varchar NOT NULL,
  	"code_hash" varchar NOT NULL,
  	"refresh_token_hash" varchar,
  	"rotated_refresh_hashes" jsonb,
  	"last_used_at" timestamp(3) with time zone NOT NULL,
  	"revoked_at" timestamp(3) with time zone,
  	"revoked_reason" "cms"."enum_mcp_connections_revoked_reason",
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."mcp_codes" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"code_hash" varchar NOT NULL,
  	"builder_id" integer,
  	"client_id" varchar NOT NULL,
  	"redirect_uri" varchar NOT NULL,
  	"code_challenge" varchar NOT NULL,
  	"resource" varchar,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "cms"."mcp_journal" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"type" "cms"."enum_mcp_journal_type" NOT NULL,
  	"builder_id" integer,
  	"connection" varchar,
  	"client_id" varchar,
  	"tool" varchar,
  	"target" varchar,
  	"is_error" boolean DEFAULT false,
  	"details" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "mcp_connections_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "mcp_codes_id" integer;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD COLUMN "mcp_journal_id" integer;
  ALTER TABLE "cms"."mcp_connections" ADD CONSTRAINT "mcp_connections_builder_id_builders_id_fk" FOREIGN KEY ("builder_id") REFERENCES "cms"."builders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."mcp_codes" ADD CONSTRAINT "mcp_codes_builder_id_builders_id_fk" FOREIGN KEY ("builder_id") REFERENCES "cms"."builders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "cms"."mcp_journal" ADD CONSTRAINT "mcp_journal_builder_id_builders_id_fk" FOREIGN KEY ("builder_id") REFERENCES "cms"."builders"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "mcp_connections_builder_idx" ON "cms"."mcp_connections" USING btree ("builder_id");
  CREATE UNIQUE INDEX "mcp_connections_code_hash_idx" ON "cms"."mcp_connections" USING btree ("code_hash");
  CREATE INDEX "mcp_connections_updated_at_idx" ON "cms"."mcp_connections" USING btree ("updated_at");
  CREATE INDEX "mcp_connections_created_at_idx" ON "cms"."mcp_connections" USING btree ("created_at");
  CREATE UNIQUE INDEX "mcp_codes_code_hash_idx" ON "cms"."mcp_codes" USING btree ("code_hash");
  CREATE INDEX "mcp_codes_builder_idx" ON "cms"."mcp_codes" USING btree ("builder_id");
  CREATE INDEX "mcp_codes_updated_at_idx" ON "cms"."mcp_codes" USING btree ("updated_at");
  CREATE INDEX "mcp_codes_created_at_idx" ON "cms"."mcp_codes" USING btree ("created_at");
  CREATE INDEX "mcp_journal_builder_idx" ON "cms"."mcp_journal" USING btree ("builder_id");
  CREATE INDEX "mcp_journal_updated_at_idx" ON "cms"."mcp_journal" USING btree ("updated_at");
  CREATE INDEX "mcp_journal_created_at_idx" ON "cms"."mcp_journal" USING btree ("created_at");
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_mcp_connections_fk" FOREIGN KEY ("mcp_connections_id") REFERENCES "cms"."mcp_connections"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_mcp_codes_fk" FOREIGN KEY ("mcp_codes_id") REFERENCES "cms"."mcp_codes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "cms"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_mcp_journal_fk" FOREIGN KEY ("mcp_journal_id") REFERENCES "cms"."mcp_journal"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_mcp_connections_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("mcp_connections_id");
  CREATE INDEX "payload_locked_documents_rels_mcp_codes_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("mcp_codes_id");
  CREATE INDEX "payload_locked_documents_rels_mcp_journal_id_idx" ON "cms"."payload_locked_documents_rels" USING btree ("mcp_journal_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "cms"."mcp_connections" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."mcp_codes" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "cms"."mcp_journal" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "cms"."mcp_connections" CASCADE;
  DROP TABLE "cms"."mcp_codes" CASCADE;
  DROP TABLE "cms"."mcp_journal" CASCADE;
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_mcp_connections_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_mcp_codes_fk";
  
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_mcp_journal_fk";
  
  DROP INDEX "cms"."payload_locked_documents_rels_mcp_connections_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_mcp_codes_id_idx";
  DROP INDEX "cms"."payload_locked_documents_rels_mcp_journal_id_idx";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "mcp_connections_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "mcp_codes_id";
  ALTER TABLE "cms"."payload_locked_documents_rels" DROP COLUMN "mcp_journal_id";
  DROP TYPE "cms"."enum_mcp_connections_revoked_reason";
  DROP TYPE "cms"."enum_mcp_journal_type";`)
}

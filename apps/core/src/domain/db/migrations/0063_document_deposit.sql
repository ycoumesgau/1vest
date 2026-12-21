-- BO-71 « Dépôt en masse » (#437 step 4b, D3 v145 and v202): one person's open deposit and its
-- files, kept until published or cancelled; a document row exists only once its file is published.
CREATE TABLE "app"."document_deposit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"touched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "document_deposit_status" CHECK ("app"."document_deposit"."status" IN ('open', 'published', 'cancelled')),
	CONSTRAINT "document_deposit_closed" CHECK (("app"."document_deposit"."status" = 'open') = ("app"."document_deposit"."closed_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."document_deposit_file" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"deposit_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"page_count" bigint,
	"state" text DEFAULT 'expected' NOT NULL,
	"proposal" jsonb,
	"assignment" jsonb,
	"accepted_at" timestamp with time zone,
	"reading_since" timestamp with time zone,
	"document_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_deposit_file_state" CHECK ("app"."document_deposit_file"."state" IN ('expected', 'sent', 'read', 'unread', 'removed', 'published')),
	CONSTRAINT "document_deposit_file_published" CHECK (("app"."document_deposit_file"."state" = 'published') = ("app"."document_deposit_file"."document_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."document_deposit" ADD CONSTRAINT "document_deposit_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_deposit_file" ADD CONSTRAINT "document_deposit_file_deposit_id_document_deposit_id_fk" FOREIGN KEY ("deposit_id") REFERENCES "app"."document_deposit"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_deposit_file" ADD CONSTRAINT "document_deposit_file_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "app"."document"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_deposit_one_open" ON "app"."document_deposit" USING btree ("owner_user_id") WHERE "app"."document_deposit"."status" = 'open';--> statement-breakpoint
CREATE INDEX "document_deposit_file_deposit" ON "app"."document_deposit_file" USING btree ("deposit_id");
CREATE TABLE "app"."document_reading" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"document_id" uuid,
	"version" text NOT NULL,
	"pages" integer NOT NULL,
	"page" integer NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_reading_category" CHECK ("app"."document_reading"."category" IN ('kid', 'regulation', 'subscription_form')),
	CONSTRAINT "document_reading_page" CHECK ("app"."document_reading"."pages" > 0 AND "app"."document_reading"."page" BETWEEN 1 AND "app"."document_reading"."pages"),
	CONSTRAINT "document_reading_done_at_end" CHECK ("app"."document_reading"."read_at" IS NULL OR "app"."document_reading"."page" = "app"."document_reading"."pages")
);
--> statement-breakpoint
CREATE TABLE "app"."signature_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signature_code_purpose" CHECK ("app"."signature_code"."purpose" IN ('sign', 'mandate')),
	CONSTRAINT "signature_code_attempts" CHECK ("app"."signature_code"."attempts" BETWEEN 0 AND 3)
);
--> statement-breakpoint
ALTER TABLE "app"."document_reading" ADD CONSTRAINT "document_reading_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_reading" ADD CONSTRAINT "document_reading_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_reading" ADD CONSTRAINT "document_reading_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_reading_key" ON "app"."document_reading" USING btree ("subscription_id","user_id","category","version");--> statement-breakpoint
CREATE INDEX "signature_code_subscription_idx" ON "app"."signature_code" USING btree ("subscription_id","user_id");
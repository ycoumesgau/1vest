ALTER TABLE "app"."fund" ADD COLUMN "video_title" text;--> statement-breakpoint
ALTER TABLE "app"."nav" ADD COLUMN "source_document_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."nav" ADD COLUMN "entered_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "redemption_rounding" text;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "channels" text[] DEFAULT '{advised,direct}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "payment_methods" text[] DEFAULT '{transfer,direct_debit}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "delivery_days" integer;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "status" text DEFAULT 'published' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."nav" ADD CONSTRAINT "nav_source_document_id_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."nav" ADD CONSTRAINT "nav_entered_by_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_channels" CHECK (cardinality("app"."share_class"."channels") > 0 AND "app"."share_class"."channels" <@ ARRAY['advised', 'direct']::text[]);--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_payment_methods" CHECK ('transfer' = ANY("app"."share_class"."payment_methods") AND "app"."share_class"."payment_methods" <@ ARRAY['transfer', 'direct_debit']::text[]);--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_delivery_days" CHECK ("app"."share_class"."delivery_days" IS NULL OR "app"."share_class"."delivery_days" > 0);--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_status" CHECK ("app"."share_class"."status" IN ('draft', 'published'));--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_redemption_rounding" CHECK ("app"."share_class"."redemption_rounding" IS NULL OR "app"."share_class"."redemption_rounding" IN ('down', 'nearest', 'up'));--> statement-breakpoint
-- VCE 3's rules round a redemption by amount down (foundations 6.6): a database seeded before
-- this column gets what the seed now writes.
UPDATE "app"."share_class" SET "redemption_rounding" = 'down' WHERE "fund_id" = 'f3cb40d9-d86d-5861-b40c-9d7501353109';
ALTER TABLE "app"."file_person" ADD COLUMN "address" jsonb;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD COLUMN "entity_function" text;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD COLUMN "contact" boolean DEFAULT false NOT NULL;
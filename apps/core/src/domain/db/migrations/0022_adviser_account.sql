ALTER TABLE "app"."user" ADD COLUMN "daily_summary_hour" integer;--> statement-breakpoint
ALTER TABLE "app"."user" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "app"."user" ADD COLUMN "contact_email" text;--> statement-breakpoint
ALTER TABLE "app"."user" ADD CONSTRAINT "user_daily_summary_hour" CHECK ("app"."user"."daily_summary_hour" IN (7, 8, 12, 18));
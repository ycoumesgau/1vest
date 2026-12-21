ALTER TABLE "app"."request" ADD COLUMN "due_by_default" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."request" ADD COLUMN "email_not_found_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."request" ADD COLUMN "email_not_found_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_email_not_found_by_user_id_fk" FOREIGN KEY ("email_not_found_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;
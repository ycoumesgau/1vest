ALTER TABLE "app"."request" ADD COLUMN "sent_by_email_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."task" ADD COLUMN "request_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_request_id_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "app"."request"("id") ON DELETE no action ON UPDATE no action;
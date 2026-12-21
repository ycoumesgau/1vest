-- Lot 7, #439 (#841; PRD 5.1 « Redemption confirmation »): a redemption's execution notice is a
-- holder's document tied to the request it notifies, once, so that a firm reads it as it reads the
-- request; and whether its balance counted direct units she hid from her firm (#253), which
-- keeps the firm from reading it until she shows them.
ALTER TABLE "app"."document" ADD COLUMN "redemption_request_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."document" ADD COLUMN "holds_hidden_units" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_redemption_request_id_redemption_request_id_fk" FOREIGN KEY ("redemption_request_id") REFERENCES "app"."redemption_request"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_redemption_request_idx" ON "app"."document" USING btree ("redemption_request_id");--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_redemption_request_personal" CHECK ("app"."document"."redemption_request_id" IS NULL OR "app"."document"."class" = 'personal');
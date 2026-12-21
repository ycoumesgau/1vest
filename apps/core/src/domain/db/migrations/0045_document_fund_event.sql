-- #660: a holder's notice names the fund event it notifies (a call or a distribution), so that
-- its documents read « Tranche 4 · 300 000,00 € » (D1 v257 `PositionInstit`). Added only: the
-- notices filed before it keep none. A fund's own notice is the event's `notice_document_id`.
ALTER TABLE "app"."document" ADD COLUMN "fund_event_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_fund_event_id_fund_event_id_fk" FOREIGN KEY ("fund_event_id") REFERENCES "app"."fund_event"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_fund_event_idx" ON "app"."document" USING btree ("fund_event_id");--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_fund_event_personal" CHECK ("app"."document"."fund_event_id" IS NULL OR "app"."document"."class" = 'personal');
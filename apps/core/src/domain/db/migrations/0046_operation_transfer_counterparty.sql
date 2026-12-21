-- #575 (BO-85): a transfer names how its units changed holder and its other holder, so that « À
-- attribuer » reads « Donation de Maurice Castel, client de … » (D3 v172). Added only: the
-- transfers written before it keep none. Both or neither, on a transfer only, never the line's own
-- holder.
CREATE TYPE "app"."transfer_kind" AS ENUM('donation', 'succession', 'sale');--> statement-breakpoint
ALTER TABLE "app"."operation" ADD COLUMN "transfer_kind" "app"."transfer_kind";--> statement-breakpoint
ALTER TABLE "app"."operation" ADD COLUMN "counterparty_holder_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."operation" ADD CONSTRAINT "operation_counterparty_holder_id_holder_id_fk" FOREIGN KEY ("counterparty_holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."operation" ADD CONSTRAINT "operation_transfer_parts" CHECK (("app"."operation"."transfer_kind" IS NULL AND "app"."operation"."counterparty_holder_id" IS NULL) OR ("app"."operation"."type" = 'transfer' AND "app"."operation"."transfer_kind" IS NOT NULL AND "app"."operation"."counterparty_holder_id" IS NOT NULL AND "app"."operation"."counterparty_holder_id" <> "app"."operation"."holder_id"));
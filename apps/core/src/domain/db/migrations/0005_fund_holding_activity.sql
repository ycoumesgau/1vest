CREATE TYPE "app"."holding_weight_basis" AS ENUM('nav', 'portfolio_value', 'portfolio_cost');--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD COLUMN "weight_basis" "app"."holding_weight_basis";--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD COLUMN "activity" jsonb;--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD CONSTRAINT "fund_holding_weight_basis" CHECK (("app"."fund_holding"."weight_bp" IS NULL) = ("app"."fund_holding"."weight_basis" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD CONSTRAINT "fund_holding_activity" CHECK ("app"."fund_holding"."activity" IS NULL OR (NOT "app"."fund_holding"."is_code_name"
        AND coalesce(jsonb_typeof("app"."fund_holding"."activity" -> 'fr') = 'string' AND btrim("app"."fund_holding"."activity" ->> 'fr') <> '', false)
        AND coalesce(jsonb_typeof("app"."fund_holding"."activity" -> 'en') = 'string' AND btrim("app"."fund_holding"."activity" ->> 'en') <> '', false)));
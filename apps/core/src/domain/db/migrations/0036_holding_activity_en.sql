ALTER TABLE "app"."fund_holding" DROP CONSTRAINT "fund_holding_activity";--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD COLUMN "activity_en_by_hand" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD CONSTRAINT "fund_holding_activity" CHECK (CASE WHEN "app"."fund_holding"."activity" IS NULL THEN NOT "app"."fund_holding"."activity_en_by_hand" ELSE NOT "app"."fund_holding"."is_code_name"
        AND coalesce(jsonb_typeof("app"."fund_holding"."activity" -> 'fr') = 'string' AND btrim("app"."fund_holding"."activity" ->> 'fr') <> '', false)
        AND CASE WHEN "app"."fund_holding"."activity" ? 'en'
          THEN coalesce(jsonb_typeof("app"."fund_holding"."activity" -> 'en') = 'string' AND btrim("app"."fund_holding"."activity" ->> 'en') <> '', false)
          ELSE NOT "app"."fund_holding"."activity_en_by_hand" END END);
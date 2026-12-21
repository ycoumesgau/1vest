ALTER TABLE "app"."redemption_request" DROP CONSTRAINT "redemption_request_executed";--> statement-breakpoint
ALTER TABLE "app"."redemption_run" DROP CONSTRAINT "redemption_run_steps";--> statement-breakpoint
DROP INDEX "app"."redemption_run_fund_date_key";--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD COLUMN "demo_nav" numeric(18, 6);--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD COLUMN "journey" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "redemption_run_fund_date_key" ON "app"."redemption_run" USING btree ("fund_id","centralisation_date",coalesce("visitor_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE NOT "app"."redemption_run"."journey";--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_executed" CHECK (("app"."redemption_request"."status" IN ('executed', 'partly_executed', 'not_executed')) = ("app"."redemption_request"."executed_at" IS NOT NULL)
        AND ("app"."redemption_request"."status" IN ('executed', 'partly_executed')) = ("app"."redemption_request"."operation_id" IS NOT NULL)
        AND ("app"."redemption_request"."operation_id" IS NULL) = ("app"."redemption_request"."paid_amount" IS NULL)
        AND ("app"."redemption_request"."nav_id" IS NULL OR "app"."redemption_request"."operation_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD CONSTRAINT "redemption_run_steps" CHECK (("app"."redemption_run"."status" = 'preparing') = ("app"."redemption_run"."centralised_at" IS NULL)
        AND ("app"."redemption_run"."centralised_at" IS NULL) = ("app"."redemption_run"."centralised_by" IS NULL)
        AND ("app"."redemption_run"."status" = 'executed') = ("app"."redemption_run"."executed_at" IS NOT NULL)
        AND ("app"."redemption_run"."executed_at" IS NULL) = ("app"."redemption_run"."executed_by" IS NULL)
        AND ("app"."redemption_run"."executed_at" IS NULL) = ("app"."redemption_run"."nav_date" IS NULL)
        AND ("app"."redemption_run"."demo_nav" IS NULL OR "app"."redemption_run"."demo_nav" > 0)
        AND ("app"."redemption_run"."journey" OR "app"."redemption_run"."demo_nav" IS NULL)
        AND (NOT "app"."redemption_run"."journey" OR ("app"."redemption_run"."centralised_at" IS NOT NULL AND ("app"."redemption_run"."executed_at" IS NULL) = ("app"."redemption_run"."demo_nav" IS NULL))));
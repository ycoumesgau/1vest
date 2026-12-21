CREATE TYPE "app"."fee_basis" AS ENUM('amount_subscribed', 'net_assets', 'net_asset_increase', 'performance_above_hurdle', 'amount_redeemed');--> statement-breakpoint
CREATE TYPE "app"."fee_kind" AS ENUM('entry', 'management', 'operating', 'performance', 'exit');--> statement-breakpoint
CREATE TYPE "app"."fund_asset_class" AS ENUM('private_equity', 'growth', 'venture', 'private_debt', 'secondaries', 'real_estate');--> statement-breakpoint
CREATE TYPE "app"."fund_frequency" AS ENUM('weekly', 'fortnightly', 'monthly', 'quarterly', 'half_yearly');--> statement-breakpoint
CREATE TABLE "app"."fund_sector" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_id" uuid NOT NULL,
	"as_of" date NOT NULL,
	"label" jsonb NOT NULL,
	"weight_bp" integer NOT NULL,
	"weight_basis" "app"."holding_weight_basis" NOT NULL,
	"position" integer NOT NULL,
	"source_document_id" uuid NOT NULL,
	"source_page" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fund_sector_weight" CHECK ("app"."fund_sector"."weight_bp" BETWEEN 0 AND 10000),
	CONSTRAINT "fund_sector_label" CHECK (coalesce(jsonb_typeof("app"."fund_sector"."label" -> 'fr') = 'string' AND btrim("app"."fund_sector"."label" ->> 'fr') <> '', false)
        AND coalesce(jsonb_typeof("app"."fund_sector"."label" -> 'en') = 'string' AND btrim("app"."fund_sector"."label" ->> 'en') <> '', false))
);
--> statement-breakpoint
CREATE TABLE "app"."share_class_fee" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_class_id" uuid NOT NULL,
	"kind" "app"."fee_kind" NOT NULL,
	"rate_bp" integer NOT NULL,
	"basis" "app"."fee_basis" NOT NULL,
	"hurdle_bp" integer,
	"per_year" boolean NOT NULL,
	"example" boolean DEFAULT false NOT NULL,
	"source_document_id" uuid,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_class_fee_rate" CHECK ("app"."share_class_fee"."rate_bp" BETWEEN 0 AND 10000),
	CONSTRAINT "share_class_fee_hurdle" CHECK (("app"."share_class_fee"."hurdle_bp" IS NOT NULL) = ("app"."share_class_fee"."basis" = 'performance_above_hurdle') AND ("app"."share_class_fee"."hurdle_bp" IS NULL OR "app"."share_class_fee"."hurdle_bp" > 0))
);
--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "lock_up_years" integer;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "asset_class" "app"."fund_asset_class";--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "texts" jsonb;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "valuation_frequency" "app"."fund_frequency";--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "redemption_frequency" "app"."fund_frequency";--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "redemption_cap_bp" integer;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "redemptions_from" date;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "adviser_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "example_fields" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "catalogue_rank" integer;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "video_url" text;--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD COLUMN "position" integer;--> statement-breakpoint
ALTER TABLE "app"."fund_sector" ADD CONSTRAINT "fund_sector_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_sector" ADD CONSTRAINT "fund_sector_source_document_id_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."share_class_fee" ADD CONSTRAINT "share_class_fee_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."share_class_fee" ADD CONSTRAINT "share_class_fee_source_document_id_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fund_sector_fund_date_position_key" ON "app"."fund_sector" USING btree ("fund_id","as_of","position");--> statement-breakpoint
CREATE UNIQUE INDEX "share_class_fee_class_kind_key" ON "app"."share_class_fee" USING btree ("share_class_id","kind");--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_years" CHECK (("app"."fund"."horizon_years" IS NULL OR "app"."fund"."horizon_years" > 0) AND ("app"."fund"."lock_up_years" IS NULL OR "app"."fund"."lock_up_years" > 0));--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_redemption_cap" CHECK ("app"."fund"."redemption_cap_bp" IS NULL OR ("app"."fund"."redemption_cap_bp" BETWEEN 1 AND 10000 AND "app"."fund"."redemption_frequency" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_texts" CHECK ("app"."fund"."texts" IS NULL OR (jsonb_typeof("app"."fund"."texts") = 'object'
        AND "app"."fund"."texts" - 'card' - 'lead' - 'strategy' = '{}'::jsonb
        AND ("app"."fund"."texts" -> 'card' IS NULL OR (
    coalesce(jsonb_typeof("app"."fund"."texts" -> 'card' -> 'fr') = 'string' AND btrim("app"."fund"."texts" -> 'card' ->> 'fr') <> '', false)
    AND coalesce(jsonb_typeof("app"."fund"."texts" -> 'card' -> 'en') = 'string' AND btrim("app"."fund"."texts" -> 'card' ->> 'en') <> '', false))) AND ("app"."fund"."texts" -> 'lead' IS NULL OR (
    coalesce(jsonb_typeof("app"."fund"."texts" -> 'lead' -> 'fr') = 'string' AND btrim("app"."fund"."texts" -> 'lead' ->> 'fr') <> '', false)
    AND coalesce(jsonb_typeof("app"."fund"."texts" -> 'lead' -> 'en') = 'string' AND btrim("app"."fund"."texts" -> 'lead' ->> 'en') <> '', false))) AND ("app"."fund"."texts" -> 'strategy' IS NULL OR (
    coalesce(jsonb_typeof("app"."fund"."texts" -> 'strategy' -> 'fr') = 'string' AND btrim("app"."fund"."texts" -> 'strategy' ->> 'fr') <> '', false)
    AND coalesce(jsonb_typeof("app"."fund"."texts" -> 'strategy' -> 'en') = 'string' AND btrim("app"."fund"."texts" -> 'strategy' ->> 'en') <> '', false)))));--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_video_url" CHECK ("app"."fund"."video_url" IS NULL OR "app"."fund"."video_url" ~ '^https://vimeo\.com/[0-9]+$');--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_example_fields" CHECK ("app"."fund"."example_fields" <@ ARRAY['assetClass', 'riskIndicator', 'horizonYears', 'lockUpYears', 'liquidity', 'texts']::text[]
        AND (cardinality("app"."fund"."example_fields") = 0 OR "app"."fund"."simulated"));
CREATE TYPE "app"."redemption_run_status" AS ENUM('preparing', 'centralised', 'executed');--> statement-breakpoint
ALTER TYPE "app"."redemption_status" ADD VALUE 'draft' BEFORE 'awaiting_confirmation';--> statement-breakpoint
CREATE TABLE "app"."fund_net_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_id" uuid NOT NULL,
	"as_of" date NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fund_net_assets_positive" CHECK ("app"."fund_net_assets"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."redemption_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_id" uuid NOT NULL,
	"centralisation_date" date NOT NULL,
	"status" "app"."redemption_run_status" DEFAULT 'preparing' NOT NULL,
	"cap_ratio_bp" integer,
	"cap_reason" text,
	"cap_set_by" uuid,
	"cap_set_at" timestamp with time zone,
	"centralised_by" uuid,
	"centralised_at" timestamp with time zone,
	"nav_date" date,
	"executed_by" uuid,
	"executed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "redemption_run_cap" CHECK (("app"."redemption_run"."cap_ratio_bp" IS NULL) = ("app"."redemption_run"."cap_reason" IS NULL)
        AND ("app"."redemption_run"."cap_ratio_bp" IS NULL) = ("app"."redemption_run"."cap_set_by" IS NULL)
        AND ("app"."redemption_run"."cap_ratio_bp" IS NULL) = ("app"."redemption_run"."cap_set_at" IS NULL)
        AND ("app"."redemption_run"."cap_ratio_bp" IS NULL OR "app"."redemption_run"."cap_ratio_bp" BETWEEN 0 AND 10000)),
	CONSTRAINT "redemption_run_steps" CHECK (("app"."redemption_run"."status" = 'preparing') = ("app"."redemption_run"."centralised_at" IS NULL)
        AND ("app"."redemption_run"."centralised_at" IS NULL) = ("app"."redemption_run"."centralised_by" IS NULL)
        AND ("app"."redemption_run"."status" = 'executed') = ("app"."redemption_run"."executed_at" IS NOT NULL)
        AND ("app"."redemption_run"."executed_at" IS NULL) = ("app"."redemption_run"."executed_by" IS NULL)
        AND ("app"."redemption_run"."executed_at" IS NULL) = ("app"."redemption_run"."nav_date" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."redemption_request" DROP CONSTRAINT "redemption_request_confirmed";--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "all_units" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "adviser_firm_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "run_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "served_scaled" bigint;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "paid_amount" bigint;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "nav_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "operation_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "executed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."fund_net_assets" ADD CONSTRAINT "fund_net_assets_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD CONSTRAINT "redemption_run_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD CONSTRAINT "redemption_run_cap_set_by_user_id_fk" FOREIGN KEY ("cap_set_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD CONSTRAINT "redemption_run_centralised_by_user_id_fk" FOREIGN KEY ("centralised_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD CONSTRAINT "redemption_run_executed_by_user_id_fk" FOREIGN KEY ("executed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fund_net_assets_fund_date_key" ON "app"."fund_net_assets" USING btree ("fund_id","as_of");--> statement-breakpoint
CREATE UNIQUE INDEX "redemption_run_fund_date_key" ON "app"."redemption_run" USING btree ("fund_id","centralisation_date");--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_run_id_redemption_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "app"."redemption_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_nav_id_nav_id_fk" FOREIGN KEY ("nav_id") REFERENCES "app"."nav"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_operation_id_operation_id_fk" FOREIGN KEY ("operation_id") REFERENCES "app"."operation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "redemption_request_reference_key" ON "app"."redemption_request" USING btree ("reference");--> statement-breakpoint
CREATE UNIQUE INDEX "redemption_request_operation_key" ON "app"."redemption_request" USING btree ("operation_id");--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_all_units" CHECK (NOT "app"."redemption_request"."all_units" OR "app"."redemption_request"."kind" = 'units');--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_prepared" CHECK ("app"."redemption_request"."status"::text NOT IN ('draft', 'awaiting_confirmation') OR "app"."redemption_request"."adviser_firm_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_served" CHECK (("app"."redemption_request"."run_id" IS NULL) = ("app"."redemption_request"."served_scaled" IS NULL)
        AND ("app"."redemption_request"."status" IN ('centralised', 'executed', 'partly_executed', 'not_executed')) = ("app"."redemption_request"."run_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_executed" CHECK (("app"."redemption_request"."status" IN ('executed', 'partly_executed', 'not_executed')) = ("app"."redemption_request"."executed_at" IS NOT NULL)
        AND ("app"."redemption_request"."status" IN ('executed', 'partly_executed')) = ("app"."redemption_request"."operation_id" IS NOT NULL)
        AND ("app"."redemption_request"."operation_id" IS NULL) = ("app"."redemption_request"."paid_amount" IS NULL)
        AND ("app"."redemption_request"."operation_id" IS NULL) = ("app"."redemption_request"."nav_id" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_confirmed" CHECK (("app"."redemption_request"."status"::text IN ('draft', 'awaiting_confirmation')) = ("app"."redemption_request"."confirmed_at" IS NULL)
        OR "app"."redemption_request"."status" = 'cancelled');--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_purpose";--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_subject";--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD COLUMN "holder_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "signature_code_holder_idx" ON "app"."signature_code" USING btree ("holder_id","user_id");--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_purpose" CHECK ("app"."signature_code"."purpose" IN ('sign', 'mandate', 'file', 'billing_account', 'attestation', 'redemption'));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_subject" CHECK (("app"."signature_code"."purpose" = 'file') = ("app"."signature_code"."investor_file_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('billing_account', 'attestation')) = ("app"."signature_code"."adviser_firm_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('sign', 'mandate')) = ("app"."signature_code"."subscription_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" = 'redemption') = ("app"."signature_code"."holder_id" IS NOT NULL));

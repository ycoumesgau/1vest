CREATE TYPE "app"."attribution_reason" AS ENUM('subscription', 'adviser_change', 'transfer', 'conversion', 'manual');--> statement-breakpoint
CREATE TYPE "app"."distribution_terms_status" AS ENUM('draft', 'in_force', 'suspended', 'ended');--> statement-breakpoint
CREATE TYPE "app"."invoice_issuer" AS ENUM('onevest', 'firm');--> statement-breakpoint
CREATE TYPE "app"."invoicing_mode" AS ENUM('self_billing', 'firm_invoice');--> statement-breakpoint
CREATE TYPE "app"."remuneration_model" AS ENUM('retrocession', 'no_retrocession');--> statement-breakpoint
CREATE TYPE "app"."retro_base" AS ENUM('nav_share', 'subscriptions_net', 'min_subscriptions_nav', 'nav_pro_rata_subscriptions');--> statement-breakpoint
CREATE TYPE "app"."retro_hold_reason" AS ENUM('attestation_missing', 'bank_details_unverified', 'agreement_not_in_force', 'firm_not_registered');--> statement-breakpoint
CREATE TYPE "app"."retro_rate_unit" AS ENUM('pct_of_fee', 'pct_of_nav');--> statement-breakpoint
CREATE TYPE "app"."retro_run_status" AS ENUM('preview', 'issued');--> statement-breakpoint
CREATE TYPE "app"."retro_statement_status" AS ENUM('issued', 'invoice_received', 'approved', 'paid');--> statement-breakpoint
ALTER TYPE "app"."document_class" ADD VALUE 'firm';--> statement-breakpoint
CREATE TABLE "app"."distribution_attribution" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"subscription_id" uuid,
	"units_scaled" bigint NOT NULL,
	"amount" bigint NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"reason" "app"."attribution_reason" NOT NULL,
	"evidence_document_id" uuid,
	"author_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_attribution_dates" CHECK ("app"."distribution_attribution"."ends_on" IS NULL OR "app"."distribution_attribution"."ends_on" >= "app"."distribution_attribution"."starts_on"),
	CONSTRAINT "distribution_attribution_units" CHECK ("app"."distribution_attribution"."units_scaled" > 0 AND "app"."distribution_attribution"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."distribution_terms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"signed_on" date NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"status" "app"."distribution_terms_status" NOT NULL,
	"model" "app"."remuneration_model" NOT NULL,
	"frequency" text DEFAULT 'quarterly' NOT NULL,
	"minimum_amount" bigint,
	"invoicing_mode" "app"."invoicing_mode" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_terms_dates" CHECK ("app"."distribution_terms"."ends_on" IS NULL OR "app"."distribution_terms"."ends_on" >= "app"."distribution_terms"."starts_on"),
	CONSTRAINT "distribution_terms_frequency" CHECK ("app"."distribution_terms"."frequency" IN ('quarterly')),
	CONSTRAINT "distribution_terms_version" CHECK ("app"."distribution_terms"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."retro_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"statement_id" uuid,
	"adviser_firm_id" uuid NOT NULL,
	"holder_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"base" "app"."retro_base" NOT NULL,
	"base_amount" bigint NOT NULL,
	"units_scaled" bigint NOT NULL,
	"nav_value" numeric(18, 6),
	"nav_date" date,
	"days" integer NOT NULL,
	"fee_bp" integer NOT NULL,
	"rate_bp" integer NOT NULL,
	"amount" bigint NOT NULL,
	"hold_reason" "app"."retro_hold_reason",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retro_line_days" CHECK ("app"."retro_line"."days" > 0 AND "app"."retro_line"."days" <= 366),
	CONSTRAINT "retro_line_nav" CHECK (("app"."retro_line"."nav_value" IS NULL) = ("app"."retro_line"."nav_date" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."retro_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"status" "app"."retro_run_status" NOT NULL,
	"fund_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"author_user_id" uuid,
	"issued_at" timestamp with time zone,
	"totals" jsonb NOT NULL,
	"anomalies" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retro_run_period" CHECK ("app"."retro_run"."period_end" >= "app"."retro_run"."period_start"),
	CONSTRAINT "retro_run_issued" CHECK (("app"."retro_run"."status" = 'issued') = ("app"."retro_run"."issued_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."retro_statement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"number" text NOT NULL,
	"issued_on" date NOT NULL,
	"status" "app"."retro_statement_status" NOT NULL,
	"hold_reasons" "app"."retro_hold_reason"[] DEFAULT '{}'::app.retro_hold_reason[] NOT NULL,
	"amount_before_tax" bigint NOT NULL,
	"vat_bp" integer NOT NULL,
	"vat" bigint NOT NULL,
	"amount_with_tax" bigint NOT NULL,
	"invoice_number" text NOT NULL,
	"invoice_issuer" "app"."invoice_issuer" DEFAULT 'onevest' NOT NULL,
	"invoice_document_id" uuid,
	"invoice_received_at" timestamp with time zone,
	"invoice_received_by" uuid,
	"approved_at" timestamp with time zone,
	"approved_by" uuid,
	"second_approved_by" uuid,
	"paid_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "retro_statement_line_key" UNIQUE("id","adviser_firm_id","run_id"),
	CONSTRAINT "retro_statement_period" CHECK ("app"."retro_statement"."period_end" >= "app"."retro_statement"."period_start"),
	CONSTRAINT "retro_statement_amounts" CHECK ("app"."retro_statement"."amount_before_tax" >= 0 AND "app"."retro_statement"."vat" >= 0 AND "app"."retro_statement"."amount_with_tax" = "app"."retro_statement"."amount_before_tax" + "app"."retro_statement"."vat"),
	CONSTRAINT "retro_statement_vat" CHECK ("app"."retro_statement"."vat_bp" IN (0, 2000)),
	CONSTRAINT "retro_statement_steps" CHECK (("app"."retro_statement"."status" = 'issued') = ("app"."retro_statement"."invoice_received_at" IS NULL)
        AND ("app"."retro_statement"."status" IN ('approved', 'paid')) = ("app"."retro_statement"."approved_at" IS NOT NULL)
        AND ("app"."retro_statement"."status" = 'paid') = ("app"."retro_statement"."paid_on" IS NOT NULL)),
	CONSTRAINT "retro_statement_hold" CHECK (cardinality("app"."retro_statement"."hold_reasons") = 0 OR "app"."retro_statement"."status" IN ('issued', 'invoice_received')),
	CONSTRAINT "retro_statement_firm_invoice" CHECK ("app"."retro_statement"."invoice_issuer" = 'onevest' OR "app"."retro_statement"."invoice_document_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."share_class_retro_rule" (
	"share_class_id" uuid PRIMARY KEY NOT NULL,
	"base" "app"."retro_base" NOT NULL,
	"fee_bp" integer NOT NULL,
	"unit" "app"."retro_rate_unit" NOT NULL,
	"max_bp" integer NOT NULL,
	"is_maximum" boolean NOT NULL,
	"pure_registered_bp" integer,
	"valid_until" date,
	"lock_up_until" date,
	"source" text NOT NULL,
	CONSTRAINT "share_class_retro_rule_fee" CHECK ("app"."share_class_retro_rule"."fee_bp" BETWEEN 1 AND 10000),
	CONSTRAINT "share_class_retro_rule_rates" CHECK ("app"."share_class_retro_rule"."max_bp" BETWEEN 0 AND 10000 AND ("app"."share_class_retro_rule"."pure_registered_bp" IS NULL OR "app"."share_class_retro_rule"."pure_registered_bp" BETWEEN 0 AND "app"."share_class_retro_rule"."max_bp"))
);
--> statement-breakpoint
ALTER TABLE "app"."document" DROP CONSTRAINT "document_class_attachment";--> statement-breakpoint
ALTER TABLE "app"."document" DROP CONSTRAINT "document_visibility_by_class";--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_purpose";--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_subject";--> statement-breakpoint
ALTER TABLE "app"."payment" DROP CONSTRAINT "payment_one_subject";--> statement-breakpoint
ALTER TABLE "app"."document" ADD COLUMN "adviser_firm_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."distribution_agreement" ADD COLUMN "entry_fee_cap_bp" integer;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "billing_iban" text;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "billing_iban_changed_on" date;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "billing_iban_verified_on" date;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "billing_iban_verified_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "vat_regime" text;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD COLUMN "adviser_firm_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD COLUMN "retro_statement_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD COLUMN "entry_fee_payee_id" uuid GENERATED ALWAYS AS (CASE WHEN channel = 'advised' THEN adviser_firm_id END) STORED;--> statement-breakpoint
ALTER TABLE "app"."distribution_attribution" ADD CONSTRAINT "distribution_attribution_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_attribution" ADD CONSTRAINT "distribution_attribution_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_attribution" ADD CONSTRAINT "distribution_attribution_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_attribution" ADD CONSTRAINT "distribution_attribution_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_attribution" ADD CONSTRAINT "distribution_attribution_evidence_document_id_document_id_fk" FOREIGN KEY ("evidence_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_attribution" ADD CONSTRAINT "distribution_attribution_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_terms" ADD CONSTRAINT "distribution_terms_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_line" ADD CONSTRAINT "retro_line_run_id_retro_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "app"."retro_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_line" ADD CONSTRAINT "retro_line_statement_id_retro_statement_id_fk" FOREIGN KEY ("statement_id") REFERENCES "app"."retro_statement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_line" ADD CONSTRAINT "retro_line_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_line" ADD CONSTRAINT "retro_line_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_line" ADD CONSTRAINT "retro_line_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_line" ADD CONSTRAINT "retro_line_statement_firm_fk" FOREIGN KEY ("statement_id","adviser_firm_id","run_id") REFERENCES "app"."retro_statement"("id","adviser_firm_id","run_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_run" ADD CONSTRAINT "retro_run_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_statement" ADD CONSTRAINT "retro_statement_run_id_retro_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "app"."retro_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_statement" ADD CONSTRAINT "retro_statement_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_statement" ADD CONSTRAINT "retro_statement_invoice_document_id_document_id_fk" FOREIGN KEY ("invoice_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_statement" ADD CONSTRAINT "retro_statement_invoice_received_by_user_id_fk" FOREIGN KEY ("invoice_received_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_statement" ADD CONSTRAINT "retro_statement_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."retro_statement" ADD CONSTRAINT "retro_statement_second_approved_by_user_id_fk" FOREIGN KEY ("second_approved_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."share_class_retro_rule" ADD CONSTRAINT "share_class_retro_rule_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_attribution_subscription_key" ON "app"."distribution_attribution" USING btree ("subscription_id") WHERE "app"."distribution_attribution"."subscription_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "distribution_attribution_holder_idx" ON "app"."distribution_attribution" USING btree ("holder_id","share_class_id");--> statement-breakpoint
CREATE INDEX "distribution_attribution_firm_idx" ON "app"."distribution_attribution" USING btree ("adviser_firm_id");--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_terms_version_key" ON "app"."distribution_terms" USING btree ("adviser_firm_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_terms_in_force_key" ON "app"."distribution_terms" USING btree ("adviser_firm_id") WHERE "app"."distribution_terms"."status" = 'in_force';--> statement-breakpoint
CREATE INDEX "retro_line_run_idx" ON "app"."retro_line" USING btree ("run_id","adviser_firm_id");--> statement-breakpoint
CREATE INDEX "retro_line_holder_idx" ON "app"."retro_line" USING btree ("holder_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retro_run_issued_key" ON "app"."retro_run" USING btree ("period_start","period_end") WHERE "app"."retro_run"."status" = 'issued';--> statement-breakpoint
CREATE UNIQUE INDEX "retro_statement_run_firm_key" ON "app"."retro_statement" USING btree ("run_id","adviser_firm_id");--> statement-breakpoint
CREATE UNIQUE INDEX "retro_statement_number_key" ON "app"."retro_statement" USING btree ("number");--> statement-breakpoint
CREATE UNIQUE INDEX "retro_statement_invoice_document_key" ON "app"."retro_statement" USING btree ("invoice_document_id");--> statement-breakpoint
CREATE INDEX "retro_statement_firm_idx" ON "app"."retro_statement" USING btree ("adviser_firm_id","period_start");--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD CONSTRAINT "organisation_billing_iban_verified_by_user_id_fk" FOREIGN KEY ("billing_iban_verified_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_retro_statement_id_retro_statement_id_fk" FOREIGN KEY ("retro_statement_id") REFERENCES "app"."retro_statement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_firm_idx" ON "app"."document" USING btree ("adviser_firm_id");--> statement-breakpoint
CREATE INDEX "signature_code_firm_idx" ON "app"."signature_code" USING btree ("adviser_firm_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_retro_statement_key" ON "app"."payment" USING btree ("retro_statement_id");--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_class_attachment" CHECK (("app"."document"."adviser_firm_id" IS NULL) = ("app"."document"."class"::text <> 'firm') AND CASE "app"."document"."class"::text
        WHEN 'generic' THEN "app"."document"."fund_id" IS NOT NULL AND "app"."document"."holder_id" IS NULL
        WHEN 'personal' THEN "app"."document"."holder_id" IS NOT NULL
        WHEN 'kyc' THEN "app"."document"."holder_id" IS NOT NULL AND "app"."document"."investor_file_id" IS NOT NULL
        WHEN 'firm' THEN "app"."document"."holder_id" IS NULL AND "app"."document"."fund_id" IS NULL
          AND "app"."document"."subscription_id" IS NULL AND "app"."document"."investor_file_id" IS NULL
        ELSE FALSE END);--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_visibility_by_class" CHECK (CASE "app"."document"."class"::text
        WHEN 'generic' THEN "app"."document"."visibility" IN ('catalogue', 'fund_holders', 'staff_only')
        ELSE "app"."document"."visibility" IN ('holder', 'staff_only') END);--> statement-breakpoint
ALTER TABLE "app"."distribution_agreement" ADD CONSTRAINT "distribution_agreement_entry_fee" CHECK ("app"."distribution_agreement"."entry_fee_cap_bp" IS NULL OR "app"."distribution_agreement"."entry_fee_cap_bp" BETWEEN 0 AND 10000);--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD CONSTRAINT "organisation_vat_regime" CHECK ("app"."organisation"."vat_regime" IS NULL OR "app"."organisation"."vat_regime" IN ('standard', 'franchise'));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_purpose" CHECK ("app"."signature_code"."purpose" IN ('sign', 'mandate', 'file', 'billing_account'));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_subject" CHECK (("app"."signature_code"."purpose" = 'file') = ("app"."signature_code"."investor_file_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" = 'billing_account') = ("app"."signature_code"."adviser_firm_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('sign', 'mandate')) = ("app"."signature_code"."subscription_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_statement_outgoing" CHECK ("app"."payment"."retro_statement_id" IS NULL OR "app"."payment"."direction" = 'outgoing');--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_one_subject" CHECK (num_nonnulls("app"."payment"."subscription_id", "app"."payment"."operation_id", "app"."payment"."retro_statement_id") = 1);--> statement-breakpoint
-- Guards drizzle-kit does not write (lot 8). 1. An attribution is history: the back office
--    closes a row by its last day and writes the next (BO-85); nothing else changes, nothing
--    is deleted. TRUNCATE only under the demo reset.
CREATE FUNCTION app.attribution_close_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'app.distribution_attribution: rows are append-only (DELETE refused)'
      USING ERRCODE = 'P0001';
  END IF;
  IF OLD.ends_on IS NOT NULL OR NEW.ends_on IS NULL
     OR (to_jsonb(NEW) - 'ends_on') IS DISTINCT FROM (to_jsonb(OLD) - 'ends_on') THEN
    RAISE EXCEPTION 'app.distribution_attribution: only an open row''s last day may be set'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER distribution_attribution_close_only
  BEFORE UPDATE OR DELETE ON app.distribution_attribution
  FOR EACH ROW EXECUTE FUNCTION app.attribution_close_only();
--> statement-breakpoint
CREATE TRIGGER distribution_attribution_no_truncate
  BEFORE TRUNCATE ON app.distribution_attribution
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_truncate();
--> statement-breakpoint
-- 2. A firm's rate on a class never exceeds what the class's rules allow (foundations 4.5):
--    the reduced rate of a pure registered holding where the rules set one, else the maximum,
--    as a share of the fee or of the NAV. Checked on both sides, whichever is written last.
CREATE FUNCTION app.retro_rule_cap_bp(r app.share_class_retro_rule) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE r.unit
    WHEN 'pct_of_fee' THEN (coalesce(r.pure_registered_bp, r.max_bp) * r.fee_bp) / 10000
    ELSE coalesce(r.pure_registered_bp, r.max_bp)
  END
$$;
--> statement-breakpoint
CREATE FUNCTION app.agreement_rate_within_rules() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  cap integer;
BEGIN
  IF NEW.retrocession_bp IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT app.retro_rule_cap_bp(r) INTO cap
    FROM app.share_class_retro_rule r WHERE r.share_class_id = NEW.share_class_id;
  IF cap IS NOT NULL AND NEW.retrocession_bp > cap THEN
    RAISE EXCEPTION 'app.distribution_agreement: % bp is above the rules'' % bp',
      NEW.retrocession_bp, cap
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER distribution_agreement_rate_within_rules
  BEFORE INSERT OR UPDATE ON app.distribution_agreement
  FOR EACH ROW EXECUTE FUNCTION app.agreement_rate_within_rules();
--> statement-breakpoint
CREATE FUNCTION app.rule_above_agreements() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  cap integer := app.retro_rule_cap_bp(NEW);
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.distribution_agreement a
     WHERE a.share_class_id = NEW.share_class_id AND a.retrocession_bp > cap
  ) THEN
    RAISE EXCEPTION 'app.share_class_retro_rule: an agreement pays more than % bp', cap
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER share_class_retro_rule_above_agreements
  BEFORE INSERT OR UPDATE ON app.share_class_retro_rule
  FOR EACH ROW EXECUTE FUNCTION app.rule_above_agreements();

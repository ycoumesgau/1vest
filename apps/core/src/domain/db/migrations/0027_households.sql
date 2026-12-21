CREATE TYPE "app"."attestation_status" AS ENUM('draft', 'sent', 'read', 'replaced');--> statement-breakpoint
CREATE TYPE "app"."review_channel" AS ENUM('meeting', 'video', 'phone', 'mail');--> statement-breakpoint
CREATE TYPE "app"."review_outcome" AS ENUM('done', 'offered_declined', 'offered_no_answer');--> statement-breakpoint
CREATE TABLE "app"."client_review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"household_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"reviewed_on" date NOT NULL,
	"outcome" "app"."review_outcome" NOT NULL,
	"channel" "app"."review_channel" NOT NULL,
	"report_document_id" uuid,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_review_year" CHECK ("app"."client_review"."year" = extract(year FROM "app"."client_review"."reviewed_on")::integer)
);
--> statement-breakpoint
CREATE TABLE "app"."household" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"name" text,
	"referent_adviser_id" uuid,
	"main_contact_person_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_firm_key" UNIQUE("id","adviser_firm_id")
);
--> statement-breakpoint
CREATE TABLE "app"."household_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"household_id" uuid NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"started_on" date NOT NULL,
	"ended_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "household_member_key" UNIQUE("household_id","person_id"),
	CONSTRAINT "household_member_dates" CHECK ("app"."household_member"."ended_on" IS NULL OR "app"."household_member"."ended_on" >= "app"."household_member"."started_on")
);
--> statement-breakpoint
CREATE TABLE "app"."quality_attestation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"version" integer NOT NULL,
	"status" "app"."attestation_status" NOT NULL,
	"step" integer DEFAULT 1 NOT NULL,
	"services" jsonb DEFAULT '{"statement":false,"range":false,"other":null}'::jsonb NOT NULL,
	"started_by" uuid NOT NULL,
	"content" jsonb,
	"signed_by" uuid,
	"signed_at" timestamp with time zone,
	"correction_reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quality_attestation_version_key" UNIQUE("adviser_firm_id","year","version"),
	CONSTRAINT "quality_attestation_version" CHECK ("app"."quality_attestation"."version" >= 1),
	CONSTRAINT "quality_attestation_step" CHECK ("app"."quality_attestation"."step" BETWEEN 1 AND 3),
	CONSTRAINT "quality_attestation_signed" CHECK (("app"."quality_attestation"."status" = 'draft') = ("app"."quality_attestation"."signed_at" IS NULL)
        AND ("app"."quality_attestation"."signed_at" IS NULL) = ("app"."quality_attestation"."signed_by" IS NULL)
        AND ("app"."quality_attestation"."signed_at" IS NULL) = ("app"."quality_attestation"."content" IS NULL)),
	CONSTRAINT "quality_attestation_read" CHECK ("app"."quality_attestation"."status" <> 'read' OR "app"."quality_attestation"."reviewed_at" IS NOT NULL),
	CONSTRAINT "quality_attestation_correction" CHECK ("app"."quality_attestation"."version" = 1 OR "app"."quality_attestation"."correction_reason" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_purpose";--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_subject";--> statement-breakpoint
ALTER TABLE "app"."holder" ADD COLUMN "household_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_firm_key" UNIQUE("id","adviser_firm_id");--> statement-breakpoint
ALTER TABLE "app"."client_review" ADD CONSTRAINT "client_review_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."client_review" ADD CONSTRAINT "client_review_household_fk" FOREIGN KEY ("household_id","adviser_firm_id") REFERENCES "app"."household"("id","adviser_firm_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."client_review" ADD CONSTRAINT "client_review_member_fk" FOREIGN KEY ("household_id","person_id") REFERENCES "app"."household_member"("household_id","person_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."client_review" ADD CONSTRAINT "client_review_report_fk" FOREIGN KEY ("report_document_id","adviser_firm_id") REFERENCES "app"."document"("id","adviser_firm_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."household" ADD CONSTRAINT "household_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."household" ADD CONSTRAINT "household_referent_adviser_id_user_id_fk" FOREIGN KEY ("referent_adviser_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."household" ADD CONSTRAINT "household_main_contact_person_id_person_id_fk" FOREIGN KEY ("main_contact_person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."household" ADD CONSTRAINT "household_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."household_member" ADD CONSTRAINT "household_member_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."household_member" ADD CONSTRAINT "household_member_household_fk" FOREIGN KEY ("household_id","adviser_firm_id") REFERENCES "app"."household"("id","adviser_firm_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."quality_attestation" ADD CONSTRAINT "quality_attestation_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."quality_attestation" ADD CONSTRAINT "quality_attestation_started_by_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."quality_attestation" ADD CONSTRAINT "quality_attestation_signed_by_user_id_fk" FOREIGN KEY ("signed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."quality_attestation" ADD CONSTRAINT "quality_attestation_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "client_review_key" ON "app"."client_review" USING btree ("adviser_firm_id","person_id","year");--> statement-breakpoint
CREATE INDEX "client_review_household_idx" ON "app"."client_review" USING btree ("household_id","year");--> statement-breakpoint
CREATE INDEX "household_firm_idx" ON "app"."household" USING btree ("adviser_firm_id");--> statement-breakpoint
CREATE UNIQUE INDEX "household_member_current_key" ON "app"."household_member" USING btree ("person_id","adviser_firm_id") WHERE "app"."household_member"."ended_on" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "quality_attestation_draft_key" ON "app"."quality_attestation" USING btree ("adviser_firm_id","year") WHERE "app"."quality_attestation"."status" = 'draft';--> statement-breakpoint
CREATE UNIQUE INDEX "quality_attestation_current_key" ON "app"."quality_attestation" USING btree ("adviser_firm_id","year") WHERE "app"."quality_attestation"."status" IN ('sent', 'read');--> statement-breakpoint
ALTER TABLE "app"."holder" ADD CONSTRAINT "holder_household_firm_fk" FOREIGN KEY ("household_id","adviser_firm_id") REFERENCES "app"."household"("id","adviser_firm_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "holder_household_idx" ON "app"."holder" USING btree ("household_id");--> statement-breakpoint
ALTER TABLE "app"."holder" ADD CONSTRAINT "holder_household_needs_firm" CHECK ("app"."holder"."household_id" IS NULL OR "app"."holder"."adviser_firm_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_purpose" CHECK ("app"."signature_code"."purpose" IN ('sign', 'mandate', 'file', 'billing_account', 'attestation'));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_subject" CHECK (("app"."signature_code"."purpose" = 'file') = ("app"."signature_code"."investor_file_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('billing_account', 'attestation')) = ("app"."signature_code"."adviser_firm_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('sign', 'mandate')) = ("app"."signature_code"."subscription_id" IS NOT NULL));
--> statement-breakpoint
-- Guards drizzle-kit does not write (households). A sent version of the yearly attestation keeps
-- its content, signature and list (PAR-60 state 4: « Chaque version garde sa liste de foyers »):
-- only 1vest's reading and its replacement by a correction change it; it is never deleted.
CREATE FUNCTION app.attestation_sent_is_kept() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'draft' THEN
    RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'app.quality_attestation: a sent version is kept (DELETE refused)'
      USING ERRCODE = 'P0001';
  END IF;
  IF (to_jsonb(NEW) - '{status,reviewed_by,reviewed_at,result,updated_at}'::text[])
     IS DISTINCT FROM (to_jsonb(OLD) - '{status,reviewed_by,reviewed_at,result,updated_at}'::text[])
     OR NEW.status = 'draft' THEN
    RAISE EXCEPTION 'app.quality_attestation: a sent version is kept as signed'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER quality_attestation_sent_is_kept
  BEFORE UPDATE OR DELETE ON app.quality_attestation
  FOR EACH ROW EXECUTE FUNCTION app.attestation_sent_is_kept();
--> statement-breakpoint
CREATE TRIGGER quality_attestation_no_truncate
  BEFORE TRUNCATE ON app.quality_attestation
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_truncate();

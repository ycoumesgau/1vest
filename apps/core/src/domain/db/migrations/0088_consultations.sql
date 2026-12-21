CREATE TABLE "app"."consultation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_id" uuid NOT NULL,
	"fund_event_id" uuid,
	"status" text DEFAULT 'draft' NOT NULL,
	"opens_on" date,
	"closes_at" timestamp with time zone,
	"commitments_total" bigint,
	"letter_document_id" uuid,
	"example" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"opened_at" timestamp with time zone,
	"opened_by" uuid,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_fund_event_key" UNIQUE("fund_event_id"),
	CONSTRAINT "consultation_status" CHECK ("app"."consultation"."status" IN ('draft', 'open', 'cancelled')),
	CONSTRAINT "consultation_open" CHECK (("app"."consultation"."status" <> 'draft' OR "app"."consultation"."opened_at" IS NULL)
        AND ("app"."consultation"."status" <> 'open' OR "app"."consultation"."opened_at" IS NOT NULL)
        AND ("app"."consultation"."opened_at" IS NULL) = ("app"."consultation"."opens_on" IS NULL)
        AND ("app"."consultation"."opened_at" IS NULL) = ("app"."consultation"."closes_at" IS NULL)
        AND ("app"."consultation"."opened_at" IS NULL) = ("app"."consultation"."commitments_total" IS NULL)
        AND ("app"."consultation"."status" = 'cancelled') = ("app"."consultation"."cancelled_at" IS NOT NULL)),
	CONSTRAINT "consultation_total" CHECK ("app"."consultation"."commitments_total" IS NULL OR "app"."consultation"."commitments_total" > 0),
	CONSTRAINT "consultation_closes_after_opening" CHECK ("app"."consultation"."closes_at" IS NULL OR "app"."consultation"."closes_at" > "app"."consultation"."opens_on"::timestamp AT TIME ZONE 'Europe/Paris')
);
--> statement-breakpoint
CREATE TABLE "app"."consultation_vote" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consultation_id" uuid NOT NULL,
	"resolution_id" uuid NOT NULL,
	"holder_id" uuid NOT NULL,
	"choice" text NOT NULL,
	"voted_by" uuid NOT NULL,
	"voted_at" timestamp with time zone NOT NULL,
	"visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_vote_choice" CHECK ("app"."consultation_vote"."choice" IN ('for', 'against', 'abstain'))
);
--> statement-breakpoint
CREATE TABLE "app"."consultation_voter" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consultation_id" uuid NOT NULL,
	"holder_id" uuid NOT NULL,
	"commitment_amount" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_voter_key" UNIQUE("consultation_id","holder_id"),
	CONSTRAINT "consultation_voter_amount" CHECK ("app"."consultation_voter"."commitment_amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."resolution" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"consultation_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"text_document_id" uuid,
	"majority" text NOT NULL,
	"example_for_bp" integer,
	"example_against_bp" integer,
	"example_abstain_bp" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "resolution_rank_key" UNIQUE("consultation_id","rank"),
	CONSTRAINT "resolution_consultation_key" UNIQUE("id","consultation_id"),
	CONSTRAINT "resolution_rank" CHECK ("app"."resolution"."rank" >= 1),
	CONSTRAINT "resolution_majority" CHECK ("app"."resolution"."majority" IN ('simple', 'two_thirds', 'unanimity')),
	CONSTRAINT "resolution_example" CHECK (("app"."resolution"."example_for_bp" IS NULL AND "app"."resolution"."example_against_bp" IS NULL AND "app"."resolution"."example_abstain_bp" IS NULL)
        OR ("app"."resolution"."example_for_bp" >= 0 AND "app"."resolution"."example_against_bp" >= 0 AND "app"."resolution"."example_abstain_bp" >= 0
          AND "app"."resolution"."example_for_bp" + "app"."resolution"."example_against_bp" + "app"."resolution"."example_abstain_bp" <= 10000))
);
--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_purpose";--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_subject";--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD COLUMN "minutes_document_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD COLUMN "assembly_type" text;--> statement-breakpoint
ALTER TABLE "app"."consultation" ADD CONSTRAINT "consultation_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation" ADD CONSTRAINT "consultation_fund_event_id_fund_event_id_fk" FOREIGN KEY ("fund_event_id") REFERENCES "app"."fund_event"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation" ADD CONSTRAINT "consultation_letter_document_id_document_id_fk" FOREIGN KEY ("letter_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation" ADD CONSTRAINT "consultation_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation" ADD CONSTRAINT "consultation_opened_by_user_id_fk" FOREIGN KEY ("opened_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_vote" ADD CONSTRAINT "consultation_vote_consultation_id_consultation_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "app"."consultation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_vote" ADD CONSTRAINT "consultation_vote_resolution_id_resolution_id_fk" FOREIGN KEY ("resolution_id") REFERENCES "app"."resolution"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_vote" ADD CONSTRAINT "consultation_vote_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_vote" ADD CONSTRAINT "consultation_vote_voted_by_user_id_fk" FOREIGN KEY ("voted_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_vote" ADD CONSTRAINT "consultation_vote_voter_fk" FOREIGN KEY ("consultation_id","holder_id") REFERENCES "app"."consultation_voter"("consultation_id","holder_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_vote" ADD CONSTRAINT "consultation_vote_resolution_fk" FOREIGN KEY ("resolution_id","consultation_id") REFERENCES "app"."resolution"("id","consultation_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_voter" ADD CONSTRAINT "consultation_voter_consultation_id_consultation_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "app"."consultation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."consultation_voter" ADD CONSTRAINT "consultation_voter_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."resolution" ADD CONSTRAINT "resolution_consultation_id_consultation_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "app"."consultation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."resolution" ADD CONSTRAINT "resolution_text_document_id_document_id_fk" FOREIGN KEY ("text_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consultation_fund_idx" ON "app"."consultation" USING btree ("fund_id");--> statement-breakpoint
CREATE UNIQUE INDEX "consultation_vote_key" ON "app"."consultation_vote" USING btree ("resolution_id","holder_id",coalesce("visitor_id", '00000000-0000-0000-0000-000000000000'::uuid));--> statement-breakpoint
CREATE INDEX "consultation_vote_holder_idx" ON "app"."consultation_vote" USING btree ("consultation_id","holder_id");--> statement-breakpoint
CREATE INDEX "consultation_voter_holder_idx" ON "app"."consultation_voter" USING btree ("holder_id");--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_minutes_document_id_document_id_fk" FOREIGN KEY ("minutes_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_minutes" CHECK ("app"."fund_event"."minutes_document_id" IS NULL OR ("app"."fund_event"."kind" = 'assembly' AND "app"."fund_event"."status" = 'held'));--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_assembly_type" CHECK ("app"."fund_event"."assembly_type" IS NULL OR ("app"."fund_event"."kind" = 'assembly' AND "app"."fund_event"."assembly_type" IN ('annual', 'extraordinary')));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_purpose" CHECK ("app"."signature_code"."purpose" IN ('sign', 'mandate', 'file', 'billing_account', 'attestation', 'redemption', 'team', 'vote'));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_subject" CHECK (("app"."signature_code"."purpose" = 'file') = ("app"."signature_code"."investor_file_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('billing_account', 'attestation')) = ("app"."signature_code"."adviser_firm_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('sign', 'mandate')) = ("app"."signature_code"."subscription_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('redemption', 'vote')) = ("app"."signature_code"."holder_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" = 'team') = ("app"."signature_code"."client_group_id" IS NOT NULL));
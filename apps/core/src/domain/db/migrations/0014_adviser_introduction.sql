CREATE TYPE "app"."introduction_closed_reason" AS ENUM('unreachable', 'no_longer_wanted', 'no_partner_offers_fund', 'duplicate', 'other');--> statement-breakpoint
CREATE TYPE "app"."introduction_status" AS ENUM('requested', 'proposed', 'invited', 'accepted', 'declined', 'closed');--> statement-breakpoint
ALTER TYPE "app"."invitation_kind" ADD VALUE 'client_by_introduction';--> statement-breakpoint
CREATE TABLE "app"."adviser_introduction" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"fund_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"status" "app"."introduction_status" DEFAULT 'requested' NOT NULL,
	"adviser_firm_id" uuid,
	"adviser_user_id" uuid,
	"proposed_by" uuid,
	"proposed_at" timestamp with time zone,
	"invitation_id" uuid,
	"closed_reason" "app"."introduction_closed_reason",
	"closed_note" text,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adviser_introduction_proposal_whole" CHECK (("app"."adviser_introduction"."adviser_firm_id" IS NULL) = ("app"."adviser_introduction"."adviser_user_id" IS NULL)
        AND ("app"."adviser_introduction"."adviser_firm_id" IS NULL) = ("app"."adviser_introduction"."proposed_by" IS NULL)
        AND ("app"."adviser_introduction"."adviser_firm_id" IS NULL) = ("app"."adviser_introduction"."proposed_at" IS NULL)),
	CONSTRAINT "adviser_introduction_status_whole" CHECK (("app"."adviser_introduction"."status" IN ('requested', 'closed') OR "app"."adviser_introduction"."adviser_firm_id" IS NOT NULL)
        AND ("app"."adviser_introduction"."status" NOT IN ('invited', 'accepted') OR "app"."adviser_introduction"."invitation_id" IS NOT NULL)),
	CONSTRAINT "adviser_introduction_closure_whole" CHECK (("app"."adviser_introduction"."status" = 'closed') = ("app"."adviser_introduction"."closed_reason" IS NOT NULL)
        AND ("app"."adviser_introduction"."closed_reason" IS NULL) = ("app"."adviser_introduction"."closed_by" IS NULL)
        AND ("app"."adviser_introduction"."closed_reason" IS NULL) = ("app"."adviser_introduction"."closed_at" IS NULL)
        AND ("app"."adviser_introduction"."closed_reason" IS NOT NULL OR "app"."adviser_introduction"."closed_note" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."distribution_agreement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "distribution_agreement_dates" CHECK ("app"."distribution_agreement"."ends_on" IS NULL OR "app"."distribution_agreement"."ends_on" >= "app"."distribution_agreement"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "app"."holder" ADD COLUMN "direct_orders_shown" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."task" ADD COLUMN "adviser_introduction_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_adviser_user_id_user_id_fk" FOREIGN KEY ("adviser_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_proposed_by_user_id_fk" FOREIGN KEY ("proposed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_invitation_id_invitation_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "app"."invitation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD CONSTRAINT "adviser_introduction_closed_by_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_agreement" ADD CONSTRAINT "distribution_agreement_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."distribution_agreement" ADD CONSTRAINT "distribution_agreement_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "adviser_introduction_open_key" ON "app"."adviser_introduction" USING btree ("holder_id","fund_id") WHERE "app"."adviser_introduction"."status" NOT IN ('accepted', 'closed');--> statement-breakpoint
CREATE INDEX "adviser_introduction_firm_idx" ON "app"."adviser_introduction" USING btree ("adviser_firm_id");--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_agreement_key" ON "app"."distribution_agreement" USING btree ("adviser_firm_id","share_class_id","starts_on");--> statement-breakpoint
CREATE INDEX "distribution_agreement_class_idx" ON "app"."distribution_agreement" USING btree ("share_class_id");--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_adviser_introduction_id_adviser_introduction_id_fk" FOREIGN KEY ("adviser_introduction_id") REFERENCES "app"."adviser_introduction"("id") ON DELETE no action ON UPDATE no action;
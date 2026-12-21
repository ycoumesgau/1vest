CREATE TYPE "app"."beneficial_owner_decision_kind" AS ENUM('confirmed', 'set_aside', 'other_means', 'cancelled');--> statement-breakpoint
CREATE TABLE "app"."beneficial_owner_decision" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "app"."beneficial_owner_decision_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"organisation_id" uuid NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"decision" "app"."beneficial_owner_decision_kind" NOT NULL,
	"share_bp" integer,
	"basis" text,
	"link_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"reason" text,
	"decided_by" uuid NOT NULL,
	"decided_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "beneficial_owner_decision_basis" CHECK ("app"."beneficial_owner_decision"."basis" IS NULL OR "app"."beneficial_owner_decision"."basis" IN ('capital', 'votes', 'legal_representative')),
	CONSTRAINT "beneficial_owner_decision_reason" CHECK ("app"."beneficial_owner_decision"."decision" NOT IN ('set_aside', 'other_means') OR "app"."beneficial_owner_decision"."reason" IS NOT NULL),
	CONSTRAINT "beneficial_owner_decision_share" CHECK ("app"."beneficial_owner_decision"."share_bp" IS NULL OR ("app"."beneficial_owner_decision"."share_bp" >= 0 AND "app"."beneficial_owner_decision"."share_bp" <= 10000))
);
--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "proposed_by" text;--> statement-breakpoint
ALTER TABLE "app"."beneficial_owner_decision" ADD CONSTRAINT "beneficial_owner_decision_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."beneficial_owner_decision" ADD CONSTRAINT "beneficial_owner_decision_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."beneficial_owner_decision" ADD CONSTRAINT "beneficial_owner_decision_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."beneficial_owner_decision" ADD CONSTRAINT "beneficial_owner_decision_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "beneficial_owner_decision_person_idx" ON "app"."beneficial_owner_decision" USING btree ("organisation_id","person_id","seq");--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_proposed_by" CHECK ("app"."relationship"."proposed_by" IS NULL OR "app"."relationship"."proposed_by" IN ('reading', 'staff'));--> statement-breakpoint
-- BO-42 block 2 (#889): a decision is a row, never an edit of history.
CREATE TRIGGER beneficial_owner_decision_append_only
  BEFORE UPDATE OR DELETE ON app.beneficial_owner_decision
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change();--> statement-breakpoint
CREATE TRIGGER beneficial_owner_decision_no_truncate
  BEFORE TRUNCATE ON app.beneficial_owner_decision
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_truncate();

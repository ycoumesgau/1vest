-- #572 step 3d, BO-51 « Contrôler par sondage » (D3 v200, D2 v194-v196): a check of a firm's
-- annual attestation; its requests, one per household, name it; the task that closes it.
CREATE TABLE "app"."spot_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"attestation_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"due_on" date NOT NULL,
	"requested_by" uuid NOT NULL,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"reopened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "spot_check_closed" CHECK (("app"."spot_check"."closed_by" IS NULL) = ("app"."spot_check"."closed_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."request" DROP CONSTRAINT "request_has_subject";--> statement-breakpoint
ALTER TABLE "app"."request" ADD COLUMN "spot_check_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."request" ADD COLUMN "household_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."task" ADD COLUMN "spot_check_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."spot_check" ADD CONSTRAINT "spot_check_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."spot_check" ADD CONSTRAINT "spot_check_attestation_id_quality_attestation_id_fk" FOREIGN KEY ("attestation_id") REFERENCES "app"."quality_attestation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."spot_check" ADD CONSTRAINT "spot_check_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."spot_check" ADD CONSTRAINT "spot_check_closed_by_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "spot_check_firm_idx" ON "app"."spot_check" USING btree ("adviser_firm_id","year");--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_spot_check_id_spot_check_id_fk" FOREIGN KEY ("spot_check_id") REFERENCES "app"."spot_check"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_household_id_household_id_fk" FOREIGN KEY ("household_id") REFERENCES "app"."household"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_spot_check_id_spot_check_id_fk" FOREIGN KEY ("spot_check_id") REFERENCES "app"."spot_check"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "request_spot_check_household_key" ON "app"."request" USING btree ("spot_check_id","household_id");--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_spot_check_household" CHECK (("app"."request"."spot_check_id" IS NULL) = ("app"."request"."household_id" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_spot_check_alone" CHECK ("app"."request"."spot_check_id" IS NULL OR ("app"."request"."subscription_id" IS NULL AND "app"."request"."requirement_id" IS NULL AND "app"."request"."investor_file_id" IS NULL AND "app"."request"."addressee_role" = 'firm'));--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_has_subject" CHECK ("app"."request"."subscription_id" IS NOT NULL OR "app"."request"."requirement_id" IS NOT NULL OR "app"."request"."investor_file_id" IS NOT NULL OR "app"."request"."spot_check_id" IS NOT NULL);
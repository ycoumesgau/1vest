-- Lot 6, #146 (foundations 8.2; BO-42 « 3. Registres »): the registers an entity's file is compared
-- with at its sending. The register of beneficial owners is simulated (register_beneficial_owner);
-- each consultation keeps what was declared and registered then (register_check.rows), and each gap
-- is a point compliance closes with an outcome and a reason (register_gap).
CREATE TYPE "app"."register_element" AS ENUM('company', 'legal_name', 'legal_form', 'seat', 'officers', 'share_capital', 'beneficial_owners');--> statement-breakpoint
CREATE TYPE "app"."register_gap_outcome" AS ENUM('corrected', 'explained', 'reported_to_registry');--> statement-breakpoint
CREATE TABLE "app"."register_beneficial_owner" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"percentage_bp" integer,
	"registered_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."register_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"organisation_id" uuid NOT NULL,
	"registration_number" text,
	"consulted_at" timestamp with time zone NOT NULL,
	"found" boolean NOT NULL,
	"rows" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."register_gap" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"check_id" uuid NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"element" "app"."register_element" NOT NULL,
	"outcome" "app"."register_gap_outcome",
	"reason" text,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"request_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "register_gap_closed" CHECK (("app"."register_gap"."closed_at" IS NULL) = ("app"."register_gap"."outcome" IS NULL) AND ("app"."register_gap"."closed_at" IS NULL) = ("app"."register_gap"."reason" IS NULL) AND ("app"."register_gap"."closed_at" IS NULL) = ("app"."register_gap"."closed_by" IS NULL)),
	CONSTRAINT "register_gap_reported" CHECK ("app"."register_gap"."outcome" IS DISTINCT FROM 'reported_to_registry' OR "app"."register_gap"."element" = 'beneficial_owners')
);
--> statement-breakpoint
ALTER TABLE "app"."register_beneficial_owner" ADD CONSTRAINT "register_beneficial_owner_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."register_beneficial_owner" ADD CONSTRAINT "register_beneficial_owner_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."register_check" ADD CONSTRAINT "register_check_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."register_check" ADD CONSTRAINT "register_check_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."register_gap" ADD CONSTRAINT "register_gap_check_id_register_check_id_fk" FOREIGN KEY ("check_id") REFERENCES "app"."register_check"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."register_gap" ADD CONSTRAINT "register_gap_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."register_gap" ADD CONSTRAINT "register_gap_closed_by_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."register_gap" ADD CONSTRAINT "register_gap_request_id_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "app"."request"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "register_beneficial_owner_key" ON "app"."register_beneficial_owner" USING btree ("organisation_id","person_id");--> statement-breakpoint
CREATE INDEX "register_check_file_idx" ON "app"."register_check" USING btree ("investor_file_id","consulted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "register_gap_element_key" ON "app"."register_gap" USING btree ("check_id","element");--> statement-breakpoint
CREATE INDEX "register_gap_file_idx" ON "app"."register_gap" USING btree ("investor_file_id");
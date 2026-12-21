-- #573 (INV-105, D1 v239 `AideContact`; the contract granted on #721, point 11): an investor's
-- request to 1vest's investor relations, its reference given at once, and the Salesforce case the
-- connector makes of it. Added only; no row exists before it.
CREATE TYPE "app"."contact_subject" AS ENUM('investor_file', 'subscription', 'portfolio_documents', 'space_access', 'capital_call_or_distribution', 'meeting_or_vote', 'team_rights', 'entity_file', 'other');--> statement-breakpoint
CREATE TABLE "app"."contact_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"user_id" uuid NOT NULL,
	"person_id" uuid,
	"holder_id" uuid,
	"client_group_id" uuid,
	"subject" "app"."contact_subject" NOT NULL,
	"message" text NOT NULL,
	"attachment_key" text,
	"attachment_name" text,
	"attachment_mime" text,
	"attachment_size" bigint,
	"attachment_sha256" text,
	"salesforce_case_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_request_reference_format" CHECK ("app"."contact_request"."reference" ~ '^DEM-[0-9]{4}-[0-9]{5}$'),
	CONSTRAINT "contact_request_message_length" CHECK (char_length("app"."contact_request"."message") BETWEEN 1 AND 2000),
	CONSTRAINT "contact_request_attachment_whole" CHECK (("app"."contact_request"."attachment_key" IS NULL) = ("app"."contact_request"."attachment_name" IS NULL)
        AND ("app"."contact_request"."attachment_key" IS NULL) = ("app"."contact_request"."attachment_mime" IS NULL)
        AND ("app"."contact_request"."attachment_key" IS NULL) = ("app"."contact_request"."attachment_size" IS NULL)
        AND ("app"."contact_request"."attachment_key" IS NULL) = ("app"."contact_request"."attachment_sha256" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_client_group_id_organisation_id_fk" FOREIGN KEY ("client_group_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contact_request_reference_key" ON "app"."contact_request" USING btree ("reference");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_request_salesforce_case_key" ON "app"."contact_request" USING btree ("salesforce_case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contact_request_attachment_key" ON "app"."contact_request" USING btree ("attachment_key");--> statement-breakpoint
CREATE INDEX "contact_request_user_idx" ON "app"."contact_request" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "contact_request_unlinked_idx" ON "app"."contact_request" USING btree ("created_at") WHERE "app"."contact_request"."salesforce_case_id" IS NULL;
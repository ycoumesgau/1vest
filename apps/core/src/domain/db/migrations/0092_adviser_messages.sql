CREATE TABLE "app"."contact_request_recipient" (
	"contact_request_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "contact_request_recipient_contact_request_id_user_id_pk" PRIMARY KEY("contact_request_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "app"."contact_request" DROP CONSTRAINT "contact_request_subscription_of_adviser";--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD COLUMN "recipient_firm_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."contact_request_recipient" ADD CONSTRAINT "contact_request_recipient_contact_request_id_contact_request_id_fk" FOREIGN KEY ("contact_request_id") REFERENCES "app"."contact_request"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contact_request_recipient" ADD CONSTRAINT "contact_request_recipient_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_request_recipient_user_idx" ON "app"."contact_request_recipient" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_recipient_firm_id_organisation_id_fk" FOREIGN KEY ("recipient_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_request_recipient_firm_idx" ON "app"."contact_request" USING btree ("recipient_firm_id","holder_id");--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_one_direction" CHECK ("app"."contact_request"."adviser_firm_id" IS NULL OR "app"."contact_request"."recipient_firm_id" IS NULL);--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_subscription_of_adviser" CHECK ("app"."contact_request"."subscription_id" IS NULL OR "app"."contact_request"."adviser_firm_id" IS NOT NULL OR "app"."contact_request"."recipient_firm_id" IS NOT NULL);
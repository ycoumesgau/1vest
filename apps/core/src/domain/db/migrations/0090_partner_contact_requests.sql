ALTER TYPE "app"."contact_subject" ADD VALUE 'client';--> statement-breakpoint
ALTER TYPE "app"."contact_subject" ADD VALUE 'fund';--> statement-breakpoint
ALTER TYPE "app"."contact_subject" ADD VALUE 'agreement_and_remuneration';--> statement-breakpoint
ALTER TYPE "app"."contact_subject" ADD VALUE 'partner_space';--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD COLUMN "adviser_firm_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD COLUMN "subscription_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD CONSTRAINT "contact_request_subscription_of_adviser" CHECK ("app"."contact_request"."subscription_id" IS NULL OR "app"."contact_request"."adviser_firm_id" IS NOT NULL);
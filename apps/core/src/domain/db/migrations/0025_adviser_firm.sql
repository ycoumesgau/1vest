ALTER TYPE "app"."invitation_kind" ADD VALUE 'adviser_by_firm_head';--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD COLUMN "adviser_firm_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD COLUMN "firm_role" "app"."firm_role";--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "regulatory_number" text;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "professional_association" text;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "contact_address" text;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD CONSTRAINT "invitation_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD CONSTRAINT "invitation_firm_role" CHECK (("app"."invitation"."adviser_firm_id" IS NULL) = ("app"."invitation"."firm_role" IS NULL));
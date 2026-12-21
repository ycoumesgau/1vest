ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_purpose";--> statement-breakpoint
ALTER TABLE "app"."signature_code" ALTER COLUMN "subscription_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD COLUMN "sent_to_holder_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD COLUMN "sent_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD COLUMN "note_to_compliance" text;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD COLUMN "met_in_person_on" date;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD COLUMN "met_stated_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD COLUMN "met_stated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."user" ADD COLUMN "notice_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD COLUMN "investor_file_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD CONSTRAINT "investor_file_sent_by_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD CONSTRAINT "investor_file_met_stated_by_user_id_fk" FOREIGN KEY ("met_stated_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "signature_code_file_idx" ON "app"."signature_code" USING btree ("investor_file_id","user_id");--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD CONSTRAINT "investor_file_met_stated" CHECK (("app"."investor_file"."met_in_person_on" IS NULL) = ("app"."investor_file"."met_stated_by" IS NULL) AND ("app"."investor_file"."met_stated_by" IS NULL) = ("app"."investor_file"."met_stated_at" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD CONSTRAINT "investor_file_sent" CHECK (("app"."investor_file"."sent_to_holder_at" IS NULL) = ("app"."investor_file"."sent_by" IS NULL));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_subject" CHECK (("app"."signature_code"."purpose" = 'file') = ("app"."signature_code"."investor_file_id" IS NOT NULL) AND ("app"."signature_code"."subscription_id" IS NULL) = ("app"."signature_code"."investor_file_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_purpose" CHECK ("app"."signature_code"."purpose" IN ('sign', 'mandate', 'file'));
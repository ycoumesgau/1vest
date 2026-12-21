ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_purpose";--> statement-breakpoint
ALTER TABLE "app"."signature_code" DROP CONSTRAINT "signature_code_subject";--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD COLUMN "client_group_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_client_group_id_organisation_id_fk" FOREIGN KEY ("client_group_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "signature_code_group_idx" ON "app"."signature_code" USING btree ("client_group_id","user_id");--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_purpose" CHECK ("app"."signature_code"."purpose" IN ('sign', 'mandate', 'file', 'billing_account', 'attestation', 'redemption', 'team'));--> statement-breakpoint
ALTER TABLE "app"."signature_code" ADD CONSTRAINT "signature_code_subject" CHECK (("app"."signature_code"."purpose" = 'file') = ("app"."signature_code"."investor_file_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('billing_account', 'attestation')) = ("app"."signature_code"."adviser_firm_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" IN ('sign', 'mandate')) = ("app"."signature_code"."subscription_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" = 'redemption') = ("app"."signature_code"."holder_id" IS NOT NULL)
        AND ("app"."signature_code"."purpose" = 'team') = ("app"."signature_code"."client_group_id" IS NOT NULL));
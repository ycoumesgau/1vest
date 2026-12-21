ALTER TABLE "app"."signing_challenge" DROP CONSTRAINT "signing_challenge_purpose";--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" DROP CONSTRAINT "signing_challenge_subject";--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD COLUMN "holder_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD COLUMN "act_hash" text;--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD CONSTRAINT "signing_challenge_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD CONSTRAINT "signing_challenge_purpose" CHECK ("app"."signing_challenge"."purpose" IN ('sign', 'mandate', 'file', 'redemption'));--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD CONSTRAINT "signing_challenge_subject" CHECK (("app"."signing_challenge"."purpose" = 'file') = ("app"."signing_challenge"."investor_file_id" IS NOT NULL)
        AND ("app"."signing_challenge"."purpose" IN ('sign', 'mandate')) = ("app"."signing_challenge"."subscription_id" IS NOT NULL)
        AND ("app"."signing_challenge"."purpose" = 'redemption') = ("app"."signing_challenge"."holder_id" IS NOT NULL)
        AND ("app"."signing_challenge"."purpose" = 'redemption') = ("app"."signing_challenge"."act_hash" IS NOT NULL));
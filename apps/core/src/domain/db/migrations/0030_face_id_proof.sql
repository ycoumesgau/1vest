CREATE TABLE "app"."signing_challenge" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"subscription_id" uuid,
	"investor_file_id" uuid,
	"challenge_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signing_challenge_purpose" CHECK ("app"."signing_challenge"."purpose" IN ('sign', 'mandate', 'file')),
	CONSTRAINT "signing_challenge_subject" CHECK (("app"."signing_challenge"."purpose" = 'file') = ("app"."signing_challenge"."investor_file_id" IS NOT NULL)
        AND ("app"."signing_challenge"."purpose" IN ('sign', 'mandate')) = ("app"."signing_challenge"."subscription_id" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."device" ADD COLUMN "signing_key" text;--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD CONSTRAINT "signing_challenge_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD CONSTRAINT "signing_challenge_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "app"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD CONSTRAINT "signing_challenge_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signing_challenge" ADD CONSTRAINT "signing_challenge_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "signing_challenge_hash_key" ON "app"."signing_challenge" USING btree ("challenge_hash");--> statement-breakpoint
CREATE INDEX "signing_challenge_device_idx" ON "app"."signing_challenge" USING btree ("device_id");
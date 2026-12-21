CREATE TABLE "app"."mandate" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"subscription_id" uuid NOT NULL,
	"holder_id" uuid NOT NULL,
	"creditor_id" text NOT NULL,
	"account_iban" text NOT NULL,
	"account_holder" text NOT NULL,
	"signature_id" uuid NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_as" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mandate_ended" CHECK (("app"."mandate"."ended_at" IS NULL AND "app"."mandate"."ended_as" IS NULL) OR ("app"."mandate"."ended_at" IS NOT NULL AND "app"."mandate"."ended_as" IS NOT NULL AND "app"."mandate"."ended_as" IN ('holder_choice', 'threshold', 'debit_rejected', 'account_changed', 'order_ended')))
);
--> statement-breakpoint
ALTER TABLE "app"."payment" ADD COLUMN "planned_on" date;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD COLUMN "clears_on" date;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD COLUMN "rejected_as" text;--> statement-breakpoint
ALTER TABLE "app"."mandate" ADD CONSTRAINT "mandate_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."mandate" ADD CONSTRAINT "mandate_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."mandate" ADD CONSTRAINT "mandate_signature_id_signature_id_fk" FOREIGN KEY ("signature_id") REFERENCES "app"."signature"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mandate_reference_key" ON "app"."mandate" USING btree ("reference");--> statement-breakpoint
CREATE UNIQUE INDEX "mandate_in_force_key" ON "app"."mandate" USING btree ("subscription_id") WHERE "app"."mandate"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "mandate_holder_idx" ON "app"."mandate" USING btree ("holder_id");--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_rejected_as" CHECK ("app"."payment"."rejected_as" IS NULL OR ("app"."payment"."status" = 'rejected' AND "app"."payment"."rejected_as" IN ('sent_back', 'debit_rejected')));
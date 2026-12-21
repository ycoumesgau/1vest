CREATE TYPE "app"."redemption_status" AS ENUM('awaiting_confirmation', 'requested', 'centralised', 'cancelled', 'executed', 'partly_executed', 'not_executed');--> statement-breakpoint
CREATE TABLE "app"."redemption_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"units_scaled" bigint,
	"amount" bigint,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"status" "app"."redemption_status" NOT NULL,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	"cut_off_date" date,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "redemption_request_kind" CHECK (("app"."redemption_request"."kind" = 'units' AND COALESCE("app"."redemption_request"."units_scaled", 0) > 0)
        OR ("app"."redemption_request"."kind" = 'amount' AND COALESCE("app"."redemption_request"."amount", 0) > 0)),
	CONSTRAINT "redemption_request_confirmed" CHECK (("app"."redemption_request"."status" = 'awaiting_confirmation') = ("app"."redemption_request"."confirmed_at" IS NULL)
        OR "app"."redemption_request"."status" = 'cancelled'),
	CONSTRAINT "redemption_request_cancelled" CHECK (("app"."redemption_request"."status" = 'cancelled') = ("app"."redemption_request"."cancelled_at" IS NOT NULL)
        AND ("app"."redemption_request"."cancelled_at" IS NULL) = ("app"."redemption_request"."cancelled_by" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD CONSTRAINT "redemption_request_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "redemption_request_holder_idx" ON "app"."redemption_request" USING btree ("holder_id","requested_at");
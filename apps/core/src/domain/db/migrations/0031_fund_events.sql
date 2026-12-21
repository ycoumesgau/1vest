CREATE TYPE "app"."fund_event_kind" AS ENUM('capital_call', 'distribution', 'assembly');--> statement-breakpoint
CREATE TYPE "app"."fund_event_status" AS ENUM('announced', 'confirmed', 'paid', 'held', 'cancelled');--> statement-breakpoint
ALTER TYPE "app"."payment_status" ADD VALUE 'sent';--> statement-breakpoint
CREATE TABLE "app"."event_entitlement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_event_id" uuid NOT NULL,
	"holder_id" uuid NOT NULL,
	"share_class_id" uuid,
	"origin" text,
	"units_scaled" bigint,
	"commitment_id" uuid,
	"commitment_amount" bigint,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"operation_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_entitlement_line_key" UNIQUE NULLS NOT DISTINCT("fund_event_id","holder_id","share_class_id","origin","commitment_id"),
	CONSTRAINT "event_entitlement_amount" CHECK ("app"."event_entitlement"."amount" > 0),
	CONSTRAINT "event_entitlement_basis" CHECK (("app"."event_entitlement"."share_class_id" IS NOT NULL AND COALESCE("app"."event_entitlement"."units_scaled", 0) > 0
          AND "app"."event_entitlement"."origin" IS NOT NULL AND "app"."event_entitlement"."origin" IN ('direct', 'advised')
          AND "app"."event_entitlement"."commitment_id" IS NULL AND "app"."event_entitlement"."commitment_amount" IS NULL)
        OR ("app"."event_entitlement"."share_class_id" IS NULL AND "app"."event_entitlement"."units_scaled" IS NULL AND "app"."event_entitlement"."origin" IS NULL
          AND "app"."event_entitlement"."commitment_id" IS NOT NULL AND COALESCE("app"."event_entitlement"."commitment_amount", 0) > 0))
);
--> statement-breakpoint
CREATE TABLE "app"."fund_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_id" uuid NOT NULL,
	"share_class_id" uuid,
	"kind" "app"."fund_event_kind" NOT NULL,
	"status" "app"."fund_event_status" DEFAULT 'announced' NOT NULL,
	"announced_on" date NOT NULL,
	"due_date" date NOT NULL,
	"amount_basis" text,
	"per_unit" numeric(18, 6),
	"commitment_share_bp" integer,
	"notice_document_id" uuid,
	"example" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"confirmed_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fund_event_due_after_announced" CHECK ("app"."fund_event"."due_date" >= "app"."fund_event"."announced_on"),
	CONSTRAINT "fund_event_amount" CHECK (("app"."fund_event"."amount_basis" IS NULL AND "app"."fund_event"."per_unit" IS NULL AND "app"."fund_event"."commitment_share_bp" IS NULL)
        OR ("app"."fund_event"."kind" = 'distribution' AND "app"."fund_event"."amount_basis" = 'per_unit' AND "app"."fund_event"."per_unit" > 0 AND "app"."fund_event"."commitment_share_bp" IS NULL)
        OR ("app"."fund_event"."kind" = 'capital_call' AND "app"."fund_event"."amount_basis" = 'commitment_share'
          AND "app"."fund_event"."commitment_share_bp" BETWEEN 1 AND 10000 AND "app"."fund_event"."per_unit" IS NULL)),
	CONSTRAINT "fund_event_confirmed" CHECK (("app"."fund_event"."status" IN ('confirmed', 'paid')) <= ("app"."fund_event"."amount_basis" IS NOT NULL AND "app"."fund_event"."confirmed_at" IS NOT NULL)
        AND ("app"."fund_event"."confirmed_at" IS NULL OR "app"."fund_event"."kind" <> 'assembly')),
	CONSTRAINT "fund_event_status_kind" CHECK (("app"."fund_event"."kind" = 'assembly' AND "app"."fund_event"."status" IN ('announced', 'held', 'cancelled'))
        OR ("app"."fund_event"."kind" <> 'assembly' AND "app"."fund_event"."status" IN ('announced', 'confirmed', 'paid', 'cancelled'))),
	CONSTRAINT "fund_event_closed" CHECK (("app"."fund_event"."status" IN ('paid', 'held')) = ("app"."fund_event"."closed_at" IS NOT NULL)),
	CONSTRAINT "fund_event_cancelled" CHECK (("app"."fund_event"."status" = 'cancelled') = ("app"."fund_event"."cancelled_at" IS NOT NULL)
        AND ("app"."fund_event"."cancelled_at" IS NULL) = ("app"."fund_event"."cancelled_by" IS NULL)
        AND ("app"."fund_event"."cancelled_at" IS NULL) = ("app"."fund_event"."cancel_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "app"."payment" DROP CONSTRAINT "payment_one_subject";--> statement-breakpoint
ALTER TABLE "app"."payment" ADD COLUMN "entitlement_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."event_entitlement" ADD CONSTRAINT "event_entitlement_fund_event_id_fund_event_id_fk" FOREIGN KEY ("fund_event_id") REFERENCES "app"."fund_event"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."event_entitlement" ADD CONSTRAINT "event_entitlement_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."event_entitlement" ADD CONSTRAINT "event_entitlement_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."event_entitlement" ADD CONSTRAINT "event_entitlement_commitment_id_commitment_id_fk" FOREIGN KEY ("commitment_id") REFERENCES "app"."commitment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."event_entitlement" ADD CONSTRAINT "event_entitlement_operation_id_operation_id_fk" FOREIGN KEY ("operation_id") REFERENCES "app"."operation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_notice_document_id_document_id_fk" FOREIGN KEY ("notice_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_event" ADD CONSTRAINT "fund_event_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_entitlement_holder_idx" ON "app"."event_entitlement" USING btree ("holder_id");--> statement-breakpoint
CREATE INDEX "event_entitlement_commitment_idx" ON "app"."event_entitlement" USING btree ("commitment_id");--> statement-breakpoint
CREATE INDEX "fund_event_due_idx" ON "app"."fund_event" USING btree ("due_date");--> statement-breakpoint
CREATE INDEX "fund_event_fund_idx" ON "app"."fund_event" USING btree ("fund_id","due_date");--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_entitlement_id_event_entitlement_id_fk" FOREIGN KEY ("entitlement_id") REFERENCES "app"."event_entitlement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_entitlement_key" ON "app"."payment" USING btree ("entitlement_id");--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_sent" CHECK (("app"."payment"."status"::text = 'sent') = ("app"."payment"."sent_at" IS NOT NULL) AND ("app"."payment"."status"::text <> 'sent' OR "app"."payment"."direction" = 'outgoing'));--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_one_subject" CHECK (num_nonnulls("app"."payment"."subscription_id", "app"."payment"."operation_id", "app"."payment"."retro_statement_id", "app"."payment"."entitlement_id") = 1);
CREATE TABLE "app"."debit_exception" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid NOT NULL,
	"total" bigint NOT NULL,
	"reason" text NOT NULL,
	"asked_by" uuid NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"decision" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	"ended_at" timestamp with time zone,
	"ended_as" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debit_exception_total" CHECK ("app"."debit_exception"."total" > 0),
	CONSTRAINT "debit_exception_decided" CHECK (("app"."debit_exception"."decision" IS NULL AND "app"."debit_exception"."decided_by" IS NULL AND "app"."debit_exception"."decided_at" IS NULL) OR ("app"."debit_exception"."decision" IN ('approved', 'refused') AND "app"."debit_exception"."decided_by" IS NOT NULL AND "app"."debit_exception"."decided_at" IS NOT NULL)),
	CONSTRAINT "debit_exception_other_user" CHECK ("app"."debit_exception"."decided_by" IS NULL OR "app"."debit_exception"."decided_by" <> "app"."debit_exception"."asked_by"),
	CONSTRAINT "debit_exception_ended" CHECK (("app"."debit_exception"."ended_at" IS NULL AND "app"."debit_exception"."ended_as" IS NULL) OR ("app"."debit_exception"."decision" IS DISTINCT FROM 'refused' AND "app"."debit_exception"."ended_at" IS NOT NULL AND "app"."debit_exception"."ended_as" IN ('total_raised', 'order_ended', 'order_funded', 'debit_rejected')))
);
--> statement-breakpoint
ALTER TABLE "app"."debit_exception" ADD CONSTRAINT "debit_exception_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debit_exception" ADD CONSTRAINT "debit_exception_asked_by_user_id_fk" FOREIGN KEY ("asked_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."debit_exception" ADD CONSTRAINT "debit_exception_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "debit_exception_open_key" ON "app"."debit_exception" USING btree ("subscription_id") WHERE "app"."debit_exception"."ended_at" IS NULL AND ("app"."debit_exception"."decision" IS NULL OR "app"."debit_exception"."decision" = 'approved');
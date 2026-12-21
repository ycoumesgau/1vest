-- #574 (D3 v172 BO-44 « Criblage »): the scheduled screening's passes, the provider's failed
-- exchanges, and on each run who asked it, the subscription that triggered it, its pass and the days
-- it waited for. Added only: the runs written before it keep none of these.
CREATE TABLE "app"."screening_failure" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"trigger" text NOT NULL,
	"holder_id" uuid,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "screening_failure_reason" CHECK ("app"."screening_failure"."reason" IN ('timeout', 'unavailable'))
);
--> statement-breakpoint
CREATE TABLE "app"."screening_pass" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"since_days" integer NOT NULL,
	"due" integer NOT NULL,
	"screened" integer NOT NULL,
	"hits" integer NOT NULL,
	"interrupted" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "screening_pass_interrupted" CHECK ("app"."screening_pass"."interrupted" IS NULL OR "app"."screening_pass"."interrupted" IN ('timeout', 'unavailable'))
);
--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD COLUMN "requested_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD COLUMN "subscription_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD COLUMN "pass_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD COLUMN "since_days" integer;--> statement-breakpoint
ALTER TABLE "app"."screening_failure" ADD CONSTRAINT "screening_failure_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD CONSTRAINT "screening_run_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD CONSTRAINT "screening_run_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD CONSTRAINT "screening_run_pass_id_screening_pass_id_fk" FOREIGN KEY ("pass_id") REFERENCES "app"."screening_pass"("id") ON DELETE no action ON UPDATE no action;
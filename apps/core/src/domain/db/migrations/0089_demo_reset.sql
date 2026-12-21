CREATE TABLE "app"."demo_reset" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gesture" text NOT NULL,
	"token_hash" text NOT NULL,
	"visitor_id" uuid,
	"user_id" uuid,
	"run_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "demo_reset_run_at_idx" ON "app"."demo_reset" USING btree ("run_at");
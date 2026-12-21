-- Lot 6, #146: each query sent to a live screening provider, a paid credit, counted by its
-- ceilings (per day, in all, and per account per day: user_id, none for the night's pass). The demo's
-- reset leaves this table out, so that the credits spent stay counted. A spent ceiling is a failure of
-- its own, 'quota'.
CREATE TABLE "app"."screening_call" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."screening_failure" DROP CONSTRAINT "screening_failure_reason";--> statement-breakpoint
ALTER TABLE "app"."screening_pass" DROP CONSTRAINT "screening_pass_interrupted";--> statement-breakpoint
ALTER TABLE "app"."screening_failure" ADD CONSTRAINT "screening_failure_reason" CHECK ("app"."screening_failure"."reason" IN ('timeout', 'unavailable', 'quota'));--> statement-breakpoint
ALTER TABLE "app"."screening_pass" ADD CONSTRAINT "screening_pass_interrupted" CHECK ("app"."screening_pass"."interrupted" IS NULL OR "app"."screening_pass"."interrupted" IN ('timeout', 'unavailable', 'quota'));
ALTER TYPE "app"."requirement_status" ADD VALUE 'waiver_requested';--> statement-breakpoint
ALTER TABLE "app"."requirement" ADD COLUMN "waiver_request_reason" text;--> statement-breakpoint
ALTER TABLE "app"."requirement" ADD CONSTRAINT "requirement_waiver_request_has_reason" CHECK ("app"."requirement"."status"::text <> 'waiver_requested' OR "app"."requirement"."waiver_request_reason" IS NOT NULL);
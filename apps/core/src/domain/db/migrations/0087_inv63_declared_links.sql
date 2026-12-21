ALTER TYPE "app"."relationship_status" ADD VALUE 'declared';--> statement-breakpoint
ALTER TYPE "app"."relationship_status" ADD VALUE 'to_correct';--> statement-breakpoint
ALTER TABLE "app"."relationship" DROP CONSTRAINT "relationship_proposed_by";--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "source_page" integer;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "declared_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "declared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "modified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "refused_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "refused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "refused_reason" text;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_declared_by_user_id_fk" FOREIGN KEY ("declared_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_refused_by_user_id_fk" FOREIGN KEY ("refused_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_source_page" CHECK ("app"."relationship"."source_page" IS NULL OR "app"."relationship"."source_page" > 0);--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_declared" CHECK ("app"."relationship"."status"::text <> 'declared' OR ("app"."relationship"."declared_by" IS NOT NULL AND "app"."relationship"."declared_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_to_correct" CHECK ("app"."relationship"."status"::text <> 'to_correct' OR ("app"."relationship"."refused_by" IS NOT NULL AND "app"."relationship"."refused_at" IS NOT NULL AND "app"."relationship"."refused_reason" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_proposed_by" CHECK ("app"."relationship"."proposed_by" IS NULL OR "app"."relationship"."proposed_by" IN ('reading', 'staff', 'client'));
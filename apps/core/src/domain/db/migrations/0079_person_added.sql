ALTER TABLE "app"."file_person" ADD COLUMN "added_by" uuid;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD COLUMN "added_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD COLUMN "roles" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD CONSTRAINT "file_person_added_by_user_id_fk" FOREIGN KEY ("added_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;
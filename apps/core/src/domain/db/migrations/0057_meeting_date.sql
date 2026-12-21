-- #437 (PAR-71, D2 v182 `PAR-71-date-partage`, the schema granted on #761): « Date du rendez-vous »
-- of a meeting pack, and the annual review recorded from a pack, which follows that date until it
-- is edited elsewhere. A pack already read takes the day it was read, as the review used.
ALTER TABLE "app"."client_review" ADD COLUMN "meeting_pack_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."client_review" ADD COLUMN "follows_meeting" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD COLUMN "meeting_on" date;--> statement-breakpoint
ALTER TABLE "app"."client_review" ADD CONSTRAINT "client_review_meeting_pack_id_meeting_pack_id_fk" FOREIGN KEY ("meeting_pack_id") REFERENCES "app"."meeting_pack"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_review_meeting_pack_idx" ON "app"."client_review" USING btree ("meeting_pack_id");--> statement-breakpoint
ALTER TABLE "app"."client_review" ADD CONSTRAINT "client_review_follows" CHECK (NOT "app"."client_review"."follows_meeting" OR "app"."client_review"."meeting_pack_id" IS NOT NULL);--> statement-breakpoint
UPDATE "app"."meeting_pack" SET "meeting_on" = ("validated_at" AT TIME ZONE 'Europe/Paris')::date WHERE "validated_at" IS NOT NULL;

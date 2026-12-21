CREATE TABLE "app"."appropriateness_draft" (
	"subscription_id" uuid PRIMARY KEY NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"saved_by" uuid NOT NULL,
	"saved_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."appropriateness_draft" ADD CONSTRAINT "appropriateness_draft_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."appropriateness_draft" ADD CONSTRAINT "appropriateness_draft_saved_by_user_id_fk" FOREIGN KEY ("saved_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;
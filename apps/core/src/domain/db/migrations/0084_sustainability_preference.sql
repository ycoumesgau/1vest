CREATE TABLE "app"."sustainability_preference" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"answers" jsonb NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."sustainability_preference" ADD CONSTRAINT "sustainability_preference_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."sustainability_preference" ADD CONSTRAINT "sustainability_preference_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;
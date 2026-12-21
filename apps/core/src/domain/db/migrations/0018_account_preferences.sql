CREATE TABLE "app"."email_change" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email" text NOT NULL,
	"inbox_hash" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_change_attempts" CHECK ("app"."email_change"."attempts" BETWEEN 0 AND 3)
);
--> statement-breakpoint
ALTER TABLE "app"."session" ADD COLUMN "device_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."user" ADD COLUMN "appearance" text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."user" ADD COLUMN "detailed_portfolio" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."email_change" ADD CONSTRAINT "email_change_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_change_user_idx" ON "app"."email_change" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "email_change_inbox_idx" ON "app"."email_change" USING btree ("inbox_hash","created_at");--> statement-breakpoint
ALTER TABLE "app"."session" ADD CONSTRAINT "session_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "app"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."user" ADD CONSTRAINT "user_appearance" CHECK ("app"."user"."appearance" IN ('light', 'dark', 'auto'));
CREATE TABLE "app"."calendar_feed" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"nonce" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	CONSTRAINT "calendar_feed_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "app"."calendar_feed_ended" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"answered_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."calendar_feed_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"feed_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"replaced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_feed_link_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "app"."calendar_feed_read" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"ip_hash" text NOT NULL,
	"known" boolean NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."calendar_feed" ADD CONSTRAINT "calendar_feed_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."calendar_feed_link" ADD CONSTRAINT "calendar_feed_link_feed_id_calendar_feed_id_fk" FOREIGN KEY ("feed_id") REFERENCES "app"."calendar_feed"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."calendar_feed_link" ADD CONSTRAINT "calendar_feed_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_feed_live_idx" ON "app"."calendar_feed" USING btree ("user_id") WHERE "app"."calendar_feed"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "calendar_feed_link_user_idx" ON "app"."calendar_feed_link" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "calendar_feed_read_token_idx" ON "app"."calendar_feed_read" USING btree ("token_hash","at");--> statement-breakpoint
CREATE INDEX "calendar_feed_read_ip_idx" ON "app"."calendar_feed_read" USING btree ("ip_hash","at");--> statement-breakpoint
CREATE INDEX "calendar_feed_read_at_idx" ON "app"."calendar_feed_read" USING btree ("at");
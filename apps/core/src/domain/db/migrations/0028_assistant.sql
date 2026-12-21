ALTER TABLE "app"."ai_message" ADD COLUMN "channel" text DEFAULT 'chat' NOT NULL;--> statement-breakpoint
CREATE INDEX "ai_message_conversation_idx" ON "app"."ai_message" USING btree ("conversation_id","created_at");--> statement-breakpoint
ALTER TABLE "app"."ai_message" ADD CONSTRAINT "ai_message_channel" CHECK ("app"."ai_message"."channel" IN ('chat', 'video'));
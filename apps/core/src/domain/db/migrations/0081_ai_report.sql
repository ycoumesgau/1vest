CREATE TABLE "app"."ai_report" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid,
	"message_id" uuid,
	"audience" "app"."audience" NOT NULL,
	"answer" text NOT NULL,
	"reason" text NOT NULL,
	"details" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_report_reason" CHECK ("app"."ai_report"."reason" IN ('offensive', 'wrong', 'other')),
	CONSTRAINT "ai_report_details" CHECK (char_length("app"."ai_report"."details") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "app"."ai_report" ADD CONSTRAINT "ai_report_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_report" ADD CONSTRAINT "ai_report_conversation_id_ai_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "app"."ai_conversation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_report" ADD CONSTRAINT "ai_report_message_id_ai_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "app"."ai_message"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ai_report_once" ON "app"."ai_report" USING btree ("user_id","message_id");--> statement-breakpoint
CREATE INDEX "ai_report_message_idx" ON "app"."ai_report" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "ai_report_conversation_idx" ON "app"."ai_report" USING btree ("conversation_id");
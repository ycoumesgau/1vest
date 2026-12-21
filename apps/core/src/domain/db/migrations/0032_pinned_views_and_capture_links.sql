CREATE TABLE "app"."capture_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" uuid NOT NULL,
	"holder_id" uuid NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"requirement_id" uuid,
	"category" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"opened_at" timestamp with time zone,
	"upload_key" text,
	"mime_type" text,
	"document_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "capture_link_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "app"."pinned_view" ADD COLUMN "audience" "app"."audience" NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."pinned_view" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."pinned_view" ADD COLUMN "tool_call_id" text;--> statement-breakpoint
ALTER TABLE "app"."capture_link" ADD CONSTRAINT "capture_link_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."capture_link" ADD CONSTRAINT "capture_link_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."capture_link" ADD CONSTRAINT "capture_link_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."capture_link" ADD CONSTRAINT "capture_link_requirement_id_requirement_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "app"."requirement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "capture_link_user_idx" ON "app"."capture_link" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "app"."pinned_view" ADD CONSTRAINT "pinned_view_conversation_id_ai_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "app"."ai_conversation"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pinned_view_user_idx" ON "app"."pinned_view" USING btree ("user_id","audience","created_at");
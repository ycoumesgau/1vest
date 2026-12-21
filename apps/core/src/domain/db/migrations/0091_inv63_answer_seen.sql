CREATE TABLE "app"."ownership_answer_seen" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"answer_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ownership_answer_seen_key_length" CHECK (char_length("app"."ownership_answer_seen"."answer_key") <= 200)
);
--> statement-breakpoint
ALTER TABLE "app"."ownership_answer_seen" ADD CONSTRAINT "ownership_answer_seen_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ownership_answer_seen" ADD CONSTRAINT "ownership_answer_seen_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ownership_answer_seen_once_idx" ON "app"."ownership_answer_seen" USING btree ("user_id","investor_file_id","answer_key");
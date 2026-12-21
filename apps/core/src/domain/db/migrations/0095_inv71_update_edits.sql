CREATE TABLE "app"."entity_update_edit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"card" text NOT NULL,
	"started_by" uuid NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"snapshot" jsonb NOT NULL,
	"closed_by" uuid,
	"closed_at" timestamp with time zone,
	"outcome" text,
	CONSTRAINT "entity_update_edit_card" CHECK ("app"."entity_update_edit"."card" IN ('identity', 'ownership', 'people', 'tax', 'funds_and_account')),
	CONSTRAINT "entity_update_edit_closed" CHECK (("app"."entity_update_edit"."closed_at" IS NULL) = ("app"."entity_update_edit"."outcome" IS NULL) AND ("app"."entity_update_edit"."closed_at" IS NULL) = ("app"."entity_update_edit"."closed_by" IS NULL)),
	CONSTRAINT "entity_update_edit_outcome" CHECK ("app"."entity_update_edit"."outcome" IS NULL OR "app"."entity_update_edit"."outcome" IN ('saved', 'cancelled'))
);
--> statement-breakpoint
ALTER TABLE "app"."entity_update_edit" ADD CONSTRAINT "entity_update_edit_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."entity_update_edit" ADD CONSTRAINT "entity_update_edit_started_by_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."entity_update_edit" ADD CONSTRAINT "entity_update_edit_closed_by_user_id_fk" FOREIGN KEY ("closed_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "entity_update_edit_open_key" ON "app"."entity_update_edit" USING btree ("investor_file_id","card") WHERE "app"."entity_update_edit"."closed_at" IS NULL;
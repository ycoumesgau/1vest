CREATE TABLE "app"."file_person" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"identity" jsonb,
	"id_document" jsonb,
	"public_function" jsonb,
	"sources" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."capture_link" ADD COLUMN "person_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."document" ADD COLUMN "person_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD CONSTRAINT "file_person_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."file_person" ADD CONSTRAINT "file_person_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "file_person_key" ON "app"."file_person" USING btree ("investor_file_id","person_id");--> statement-breakpoint
ALTER TABLE "app"."capture_link" ADD CONSTRAINT "capture_link_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_person_idx" ON "app"."document" USING btree ("person_id");--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_person_kyc" CHECK ("app"."document"."person_id" IS NULL OR "app"."document"."class" = 'kyc');
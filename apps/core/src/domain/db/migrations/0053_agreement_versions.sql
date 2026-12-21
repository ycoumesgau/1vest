-- #572 step 3c (D3 v176 `BO-51-nouvelle-version`): a version signed to follow another is in force
-- from its first day, the one it follows ending the day before; the dates say which runs. One
-- open-ended version in force per firm, and the agreement as signed, one of the firm's own files.
DROP INDEX "app"."distribution_terms_in_force_key";--> statement-breakpoint
ALTER TABLE "app"."distribution_terms" ADD COLUMN "signed_document_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."distribution_terms" ADD CONSTRAINT "distribution_terms_signed_document_fk" FOREIGN KEY ("signed_document_id","adviser_firm_id") REFERENCES "app"."document"("id","adviser_firm_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "distribution_terms_in_force_key" ON "app"."distribution_terms" USING btree ("adviser_firm_id") WHERE "app"."distribution_terms"."status" = 'in_force' AND "app"."distribution_terms"."ends_on" IS NULL;
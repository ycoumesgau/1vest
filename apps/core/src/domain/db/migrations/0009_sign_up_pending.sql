-- Issue #160. A code's count and lock take its inbox (`inbox_hash`): an outside address's
-- inbox, so that its variants share them, the address itself inside the demo mailbox; the
-- code stays tied to the exact address (`email_hash`). A code already written gets its
-- address's digest, which no new key matches: the hour's count starts again at the deploy.
ALTER TABLE "app"."sign_in_code" ADD COLUMN "inbox_hash" text;--> statement-breakpoint
UPDATE "app"."sign_in_code" SET "inbox_hash" = "email_hash";--> statement-breakpoint
ALTER TABLE "app"."sign_in_code" ALTER COLUMN "inbox_hash" SET NOT NULL;--> statement-breakpoint
-- A direct sign-up waits on its code (point 9): the address typed, the names, the phone and the
-- consent's time, sealed by `core` (AES-256-GCM). The account and its person are born only when
-- the code or the link is used; a code never used leaves neither.
ALTER TABLE "app"."sign_in_code" ADD COLUMN "sign_up" text;--> statement-breakpoint
CREATE INDEX "sign_in_code_inbox_idx" ON "app"."sign_in_code" USING btree ("inbox_hash","created_at");

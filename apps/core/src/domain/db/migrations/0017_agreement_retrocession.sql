ALTER TABLE "app"."distribution_agreement" ADD COLUMN "retrocession_bp" integer;--> statement-breakpoint
ALTER TABLE "app"."distribution_agreement" ADD CONSTRAINT "distribution_agreement_retrocession" CHECK ("app"."distribution_agreement"."retrocession_bp" IS NULL OR "app"."distribution_agreement"."retrocession_bp" BETWEEN 0 AND 10000);--> statement-breakpoint
-- The demo's Hélianthe Patrimoine agreement rows, seeded before this column (#305): their rates
-- from D2 v130 `helianthe-positions.md`, as the seed now writes them. A database without them
-- (a fresh one, seeded after) is left as it is.
UPDATE "app"."distribution_agreement" SET "retrocession_bp" = 81 WHERE "id" = 'cc775bc2-3cc6-5c86-8e77-3e0d32ca9505' AND "retrocession_bp" IS NULL;--> statement-breakpoint
UPDATE "app"."distribution_agreement" SET "retrocession_bp" = 80 WHERE "id" = 'cedd0347-4e88-5b98-8414-f68e67b26977' AND "retrocession_bp" IS NULL;--> statement-breakpoint
UPDATE "app"."distribution_agreement" SET "retrocession_bp" = 90 WHERE "id" = 'ea068a58-7c3d-515c-be30-bc4658e09cff' AND "retrocession_bp" IS NULL;

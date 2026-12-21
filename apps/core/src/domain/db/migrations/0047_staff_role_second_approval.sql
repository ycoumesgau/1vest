-- #675 (D3 v167 `BO-90-modifier`): BO-84's second approval of a statement above the threshold
-- becomes a right of one middle office account, held on its `middle_office` row. Added only:
-- every row keeps false until the seed or BO-90's « Modifier » gives it; the demo's Théo M. below.
ALTER TABLE "app"."staff_role" ADD COLUMN "second_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."staff_role" ADD CONSTRAINT "staff_role_second_approval_middle_office" CHECK (NOT "app"."staff_role"."second_approval" OR "app"."staff_role"."role" = 'middle_office');--> statement-breakpoint
-- The demo's Théo M., seeded before this column, holds it as the seed now writes it (D3 v167), so
-- that BO-84 above the threshold works from the deploy. A database without his row is left as it is.
UPDATE "app"."staff_role" SET "second_approval" = true WHERE "id" = '2a51653c-c534-5dd0-974e-1e02cbe77b61' AND "role" = 'middle_office' AND "revoked_at" IS NULL;

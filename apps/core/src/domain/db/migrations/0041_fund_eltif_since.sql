-- #622: the day an ELTIF's rules say it was approved as one (D1 v254 « depuis le 10/04/2025 »).
ALTER TABLE "app"."fund" ADD COLUMN "eltif_since" date;--> statement-breakpoint
-- A database seeded before #619 (the seed only inserts what is absent) gets what the seed now
-- writes: VFC 3, QFC and VFC 2 are ELTIFs (#629), open to retail investors as ELTIFs (0040 derived
-- `retail` while `is_eltif` was still false), with the two weeks of their rules, and the day of
-- approval their rules' covers print. Keyed by the seed's ids; each row once, only where unset.
UPDATE "app"."fund" SET "is_eltif" = true, "investor_access" = 'eltif_retail', "withdrawal_period_days" = 14, "eltif_since" = '2025-04-10' WHERE "id" = '1f5117db-07b8-5b07-b59f-9ac734bdc96f' AND "eltif_since" IS NULL;--> statement-breakpoint
UPDATE "app"."fund" SET "is_eltif" = true, "investor_access" = 'eltif_retail', "withdrawal_period_days" = 14, "eltif_since" = '2020-06-02' WHERE "id" = 'ba8995b0-5efc-5dc8-a82e-d10e566f1e09' AND "eltif_since" IS NULL;--> statement-breakpoint
UPDATE "app"."fund" SET "is_eltif" = true, "investor_access" = 'eltif_retail', "withdrawal_period_days" = 14 WHERE "id" = 'e09a2bc9-4fcd-54e2-8b05-932200109c69' AND "is_eltif" = false;

-- #572 step 3g (D3 v176 `BO-51-profil`): « E-mail du cabinet », the address 1vest writes to an
-- adviser firm at, read by the back office only. Added empty: no firm has one until the seed's.
ALTER TABLE "app"."organisation" ADD COLUMN "contact_email" text;--> statement-breakpoint
-- The demo's firms, seeded before this column and never rewritten by the seed (it inserts and
-- skips a row that exists), get what the seed now writes, so that BO-51 shows them from the
-- deploy: Hélianthe's address, and Grégoire A. (sales) as the « Contact 1vest » of the five
-- seeded firms. A database without these rows, or one whose firm has an owner, is left as it is.
UPDATE "app"."organisation" SET "contact_email" = 'contact@helianthe-patrimoine.example' WHERE "id" = '509d4152-890b-59d9-a946-94a1f184f03e' AND "kind" = 'adviser_firm';--> statement-breakpoint
UPDATE "app"."organisation" SET "owner_user_id" = '99a1f9bf-ae90-578f-9b54-725b54dd0ffb' WHERE "kind" = 'adviser_firm' AND "owner_user_id" IS NULL AND "id" IN ('509d4152-890b-59d9-a946-94a1f184f03e', 'af2cd38d-1932-5119-b83e-091adc128f9f', '1231e8e1-5ea6-52ee-8394-a34588df1ceb', '34dd6886-35ee-5855-9969-70ea59b4e374', '4f7f09ca-38bd-5f4a-a236-db346f2f6bff') AND EXISTS (SELECT 1 FROM "app"."user" WHERE "id" = '99a1f9bf-ae90-578f-9b54-725b54dd0ffb');

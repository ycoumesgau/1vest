ALTER TABLE "app"."fund" ADD COLUMN "investor_access" text;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "subscriber_kinds" text[] DEFAULT '{natural_person,legal_person}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "professional_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "holding_routes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "retrocession_kind" text;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "eligibility_source" text;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "minimum_basis" text;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD COLUMN "minimum_units" integer;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_investor_access" CHECK ("app"."fund"."investor_access" IS NULL OR "app"."fund"."investor_access" IN ('retail', 'eltif_retail', 'professional_fps', 'well_informed_raif'));--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_subscriber_kinds" CHECK (cardinality("app"."share_class"."subscriber_kinds") > 0 AND "app"."share_class"."subscriber_kinds" <@ ARRAY['natural_person', 'legal_person', 'insurer', 'financial_institution', 'management_team']::text[]);--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_holding_routes" CHECK ("app"."share_class"."holding_routes" <@ ARRAY['pure_registered', 'securities_account', 'unit_linked', 'lux_unit_linked', 'pea_pme']::text[]);--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_retrocession_kind" CHECK ("app"."share_class"."retrocession_kind" IS NULL OR "app"."share_class"."retrocession_kind" IN ('standard', 'reduced', 'none'));--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_minimum_basis" CHECK ("app"."share_class"."minimum_basis" IS NULL OR "app"."share_class"."minimum_basis" IN ('initial', 'cumulated'));--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_minimum_units" CHECK ("app"."share_class"."minimum_units" IS NULL OR "app"."share_class"."minimum_units" > 0);--> statement-breakpoint
-- #615 (product owner, 2 December 2026): the listing's word as kinds of subscriber. `retail`:
-- persons and their companies; `insurers`: insurers; `institutional`: legal persons.
UPDATE "app"."share_class" SET "subscriber_kinds" = ARRAY(
  SELECT c.k FROM unnest(ARRAY['natural_person', 'legal_person', 'insurer']) WITH ORDINALITY AS c(k, i)
  WHERE (c.k IN ('natural_person', 'legal_person') AND 'retail' = ANY("eligibility"))
     OR (c.k = 'insurer' AND 'insurers' = ANY("eligibility"))
     OR (c.k = 'legal_person' AND 'institutional' = ANY("eligibility"))
  ORDER BY c.i
);--> statement-breakpoint
-- The fund's access from its legal form (seed/eligibility.ts `investorAccessOf`).
UPDATE "app"."fund" SET "investor_access" = CASE
  WHEN "is_eltif" THEN 'eltif_retail'
  WHEN "legal_form" IN ('FCPR', 'FCPR fiscal', 'FCPI', 'FIP') THEN 'retail'
  WHEN "legal_form" IN ('SLP', 'SCSp/SLP') THEN 'professional_fps'
  WHEN "legal_form" = 'SCSp SICAV-RAIF' THEN 'well_informed_raif'
END;--> statement-breakpoint
-- VCE 3's classes from its rules (art. 6.3, edition of 1 January 2026), E and L from their KIDs
-- of 1 February 2026, as the seed sets them on a new database (seed/eligibility.ts
-- `CLASS_RULES`). Nothing where VCE 3 is not seeded.
UPDATE "app"."share_class" SET "subscriber_kinds" = ARRAY['natural_person', 'legal_person']::text[], "professional_only" = false, "minimum_amount" = 2000000, "holding_routes" = '{}'::text[], "retrocession_kind" = 'standard', "minimum_basis" = 'initial', "eligibility_source" = 'Règlement de VCE 3, art. 6.3, édition du 01/01/2026' WHERE "fund_id" = 'f3cb40d9-d86d-5861-b40c-9d7501353109' AND "code" = 'A';--> statement-breakpoint
UPDATE "app"."share_class" SET "subscriber_kinds" = ARRAY['insurer']::text[], "professional_only" = true, "minimum_amount" = 10000000, "holding_routes" = ARRAY['unit_linked']::text[], "retrocession_kind" = NULL, "minimum_basis" = 'initial', "eligibility_source" = 'Règlement de VCE 3, art. 6.3, édition du 01/01/2026' WHERE "fund_id" = 'f3cb40d9-d86d-5861-b40c-9d7501353109' AND "code" = 'C';--> statement-breakpoint
UPDATE "app"."share_class" SET "subscriber_kinds" = ARRAY['financial_institution', 'natural_person', 'legal_person']::text[], "professional_only" = false, "minimum_amount" = 25000000, "holding_routes" = '{}'::text[], "retrocession_kind" = 'none', "minimum_basis" = 'initial', "eligibility_source" = 'Règlement de VCE 3, art. 6.3, édition du 01/01/2026' WHERE "fund_id" = 'f3cb40d9-d86d-5861-b40c-9d7501353109' AND "code" = 'D';--> statement-breakpoint
UPDATE "app"."share_class" SET "subscriber_kinds" = ARRAY['financial_institution', 'natural_person', 'legal_person']::text[], "professional_only" = false, "minimum_amount" = 2000000, "holding_routes" = '{}'::text[], "retrocession_kind" = 'none', "minimum_basis" = 'initial', "eligibility_source" = 'DIC de la part E de VCE 3 du 01/02/2026, section 5' WHERE "fund_id" = 'f3cb40d9-d86d-5861-b40c-9d7501353109' AND "code" = 'E';--> statement-breakpoint
UPDATE "app"."share_class" SET "subscriber_kinds" = ARRAY['natural_person', 'legal_person']::text[], "professional_only" = false, "minimum_amount" = 2000000, "holding_routes" = '{}'::text[], "retrocession_kind" = NULL, "minimum_basis" = 'initial', "eligibility_source" = 'DIC de la part L de VCE 3 du 01/02/2026, section 5' WHERE "fund_id" = 'f3cb40d9-d86d-5861-b40c-9d7501353109' AND "code" = 'L';--> statement-breakpoint
ALTER TABLE "app"."share_class" DROP CONSTRAINT "share_class_eligibility";--> statement-breakpoint
ALTER TABLE "app"."share_class" DROP COLUMN "eligibility";

CREATE TYPE "app"."company_kind" AS ENUM('operating_company', 'family_holding', 'listed', 'regulated', 'investment_fund', 'association', 'other');--> statement-breakpoint
CREATE TYPE "app"."household_tie" AS ENUM('spouse', 'partner', 'child', 'parent');--> statement-breakpoint
ALTER TABLE "app"."household_member" ADD COLUMN "tie" "app"."household_tie";--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD COLUMN "company_kind" "app"."company_kind";
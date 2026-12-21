ALTER TABLE "app"."fund" ADD COLUMN "redemption_cut_off" jsonb;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "redemption_notice" text;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "redemption_execution" text;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "redemption_payment_months" integer;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD COLUMN "video_poster_document_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_video_poster_document_id_document_id_fk" FOREIGN KEY ("video_poster_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund" ADD CONSTRAINT "fund_redemption_terms" CHECK (("app"."fund"."redemption_cut_off" IS NULL OR (jsonb_typeof("app"."fund"."redemption_cut_off") = 'object'
        AND "app"."fund"."redemption_cut_off" - 'day' - 'time' - 'timeZone' = '{}'::jsonb
        AND "app"."fund"."redemption_cut_off"->>'day' IN ('last_business_day')
        AND "app"."fund"."redemption_cut_off"->>'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND jsonb_typeof("app"."fund"."redemption_cut_off"->'timeZone') = 'string'))
        AND ("app"."fund"."redemption_notice" IS NULL OR "app"."fund"."redemption_notice" IN ('previous_period'))
        AND ("app"."fund"."redemption_execution" IS NULL OR "app"."fund"."redemption_execution" IN ('next_nav'))
        AND ("app"."fund"."redemption_payment_months" IS NULL OR "app"."fund"."redemption_payment_months" BETWEEN 1 AND 12)
        AND ("app"."fund"."redemption_frequency" IS NOT NULL OR ("app"."fund"."redemption_cut_off" IS NULL
          AND "app"."fund"."redemption_notice" IS NULL AND "app"."fund"."redemption_execution" IS NULL
          AND "app"."fund"."redemption_payment_months" IS NULL)));--> statement-breakpoint
-- A base seeded before these columns: VCE 3's terms as the seed gives them (foundations 6.6, the regulation of 20/10/2026), the seed changing nothing that exists.
UPDATE "app"."fund" SET "redemption_cut_off" = '{"day":"last_business_day","time":"17:00","timeZone":"Europe/Paris"}'::jsonb, "redemption_notice" = 'previous_period', "redemption_execution" = 'next_nav', "redemption_payment_months" = 1 WHERE "id" = 'f3cb40d9-d86d-5861-b40c-9d7501353109' AND "redemption_frequency" IS NOT NULL AND "redemption_cut_off" IS NULL;

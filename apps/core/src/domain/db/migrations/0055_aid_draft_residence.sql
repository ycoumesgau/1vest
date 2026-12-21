-- #574 (D2 v184 `PAR-26-aide` 19 a to 19 d): the fiscal residence's drawer keeps a draft too (18 f,
-- « Même fenêtre dans les trois volets »). Widened only; every row still holds.
ALTER TABLE "app"."aid_draft" DROP CONSTRAINT "aid_draft_kind";--> statement-breakpoint
ALTER TABLE "app"."aid_draft" ADD CONSTRAINT "aid_draft_kind" CHECK ("app"."aid_draft"."kind" IN ('identity', 'residence'));
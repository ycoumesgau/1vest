-- Lot 6, #146, issue #808 (D3 v184 `BO-44-etats` states 4 and 15): when the live provider's lists
-- were built, as its catalogue said at the run, so BO-44 says « contre les listes du … ».
ALTER TABLE "app"."screening_run" ADD COLUMN "lists_as_of" timestamp with time zone;
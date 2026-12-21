-- Claire's conversations answer one question at a time (lot 4, #144): when the turn being
-- answered began. A second question meanwhile is refused (409), and the portal shows the answer
-- under way after a reload. Null when no turn runs; past the bound of a turn it holds nothing.
ALTER TABLE "app"."ai_conversation" ADD COLUMN "answering_since" timestamp with time zone;
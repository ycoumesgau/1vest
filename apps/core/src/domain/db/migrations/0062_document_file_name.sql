-- BO-70 (#437 step 4, D3 v160): the name of a file as it was dropped, shown under its title in
-- the back office's library; null for the documents the platform made.
ALTER TABLE "app"."document" ADD COLUMN "file_name" text;
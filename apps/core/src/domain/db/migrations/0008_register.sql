-- The register chained by SHA-256 (foundations 8.5, docs/adr/2026-11-29-register.md). Each row
-- of the timeline gets, on insert, its number in the chain, the hash of the row before it and
-- its own hash: SHA-256 of its content in a written form fixed here, which holds the hash
-- before. Altering, removing or adding a row afterwards breaks every hash after it.
ALTER TABLE "app"."timeline_event" ADD COLUMN "seq" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."timeline_event" ADD COLUMN "prev_hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."timeline_event" ADD COLUMN "hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."timeline_event" ADD COLUMN "form" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
-- 1. The written form: one JSON object of every column but the hash, the time in UTC to the
--    microsecond, as Postgres prints `jsonb` (keys ordered by length, then by byte). An export
--    carries this text as it is, so that a reader recomputes the hash without the database.
--    Each row names its form (`form`), hashed with it: a column added to the table later comes
--    with a new form, and the rows already hashed keep theirs. register.db.test.ts compares
--    the current form with the table's columns.
CREATE FUNCTION app.register_content(e app.timeline_event) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, app AS $$
BEGIN
  IF e.form = 1 THEN
    RETURN jsonb_build_object(
      'form', e.form,
      'seq', e.seq,
      'prev_hash', e.prev_hash,
      'id', e.id,
      'subject_type', e.subject_type,
      'subject_id', e.subject_id,
      'holder_id', e.holder_id,
      'actor_user_id', e.actor_user_id,
      'actor_service_kind', e.actor_service_kind,
      'on_behalf_of_holder_id', e.on_behalf_of_holder_id,
      'source', e.source,
      'action', e.action,
      'before', e.before,
      'after', e.after,
      'reason', e.reason,
      'visible_to_client', e.visible_to_client,
      'occurred_at', to_char(e.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
    )::text;
  END IF;
  -- A form this function does not know gives no content: the check names the row (`content`),
  -- and the export and the archive carry it empty, rather than failing.
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION app.register_hash(e app.timeline_event) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, app AS $$
  SELECT encode(sha256(convert_to(app.register_content(e), 'UTF8')), 'hex')
$$;
--> statement-breakpoint
-- 2. The rows already there are chained once, by `occurred_at` then `id` (rows written in one
--    transaction share their time, so among them the order is the id's), before the guards
--    below exist. Only the three new columns are filled; the append-only trigger is lifted for
--    this statement only (data decision, amended on 29 November 2026).
ALTER TABLE app.timeline_event DISABLE TRIGGER timeline_event_append_only;
--> statement-breakpoint
DO $$
DECLARE
  r app.timeline_event;
  previous text := repeat('0', 64);
  n bigint := 0;
BEGIN
  FOR r IN SELECT * FROM app.timeline_event ORDER BY occurred_at, id LOOP
    n := n + 1;
    r.seq := n;
    r.prev_hash := previous;
    r.form := 1;
    previous := app.register_hash(r);
    UPDATE app.timeline_event SET seq = n, prev_hash = r.prev_hash, hash = previous, form = 1
      WHERE id = r.id;
  END LOOP;
END;
$$;
--> statement-breakpoint
ALTER TABLE app.timeline_event ENABLE TRIGGER timeline_event_append_only;
--> statement-breakpoint
CREATE UNIQUE INDEX "timeline_event_seq_idx" ON "app"."timeline_event" USING btree ("seq");--> statement-breakpoint
ALTER TABLE "app"."timeline_event" ADD CONSTRAINT "timeline_event_chained" CHECK ("app"."timeline_event"."seq" > 0 AND "app"."timeline_event"."prev_hash" ~ '^[0-9a-f]{64}$' AND "app"."timeline_event"."hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
-- 3. One chain for the whole table: each insert waits for the one before it to commit, takes
--    the last row's number and hash, and computes its own in the current form. Whatever the
--    caller passed is replaced. A transaction that rolls back leaves no gap, since nothing is
--    numbered ahead. In a transaction that does not see the last commit (REPEATABLE READ), the
--    unique index refuses the duplicate number rather than fork the chain. The services take
--    the same lock when their transaction starts (`lockRegister`), so that it is never taken
--    after a row lock.
CREATE FUNCTION app.chain_timeline_event() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, app AS $$
DECLARE
  head record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('app.timeline_event.register'));
  SELECT seq, hash INTO head FROM app.timeline_event ORDER BY seq DESC LIMIT 1;
  NEW.seq := coalesce(head.seq, 0) + 1;
  NEW.prev_hash := coalesce(head.hash, repeat('0', 64));
  NEW.form := 1;
  NEW.hash := app.register_hash(NEW);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER timeline_event_chain
  BEFORE INSERT ON app.timeline_event
  FOR EACH ROW EXECUTE FUNCTION app.chain_timeline_event();
--> statement-breakpoint
-- 4. The check walks the chain in order and names the first link that does not hold: a number
--    missing (`gap`), a hash before that is not the one before (`link`), or a content that no
--    longer gives its hash (`content`). It returns the length and the last hash, which an
--    export carries and a later check compares with (point 5 of 8.5).
CREATE FUNCTION app.verify_register()
RETURNS TABLE (entries bigint, last_seq bigint, last_hash text, broken_seq bigint, broken text)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, app AS $$
DECLARE
  r app.timeline_event;
  previous text := repeat('0', 64);
  n bigint := 0;
BEGIN
  entries := 0;
  FOR r IN SELECT * FROM app.timeline_event ORDER BY seq LOOP
    n := n + 1;
    IF broken IS NULL THEN
      IF r.seq <> n THEN
        broken_seq := n; broken := 'gap';
      ELSIF r.prev_hash <> previous THEN
        broken_seq := r.seq; broken := 'link';
      ELSIF app.register_hash(r) IS DISTINCT FROM r.hash THEN
        broken_seq := r.seq; broken := 'content';
      END IF;
    END IF;
    previous := r.hash;
    last_seq := r.seq;
  END LOOP;
  entries := n;
  last_hash := CASE WHEN n = 0 THEN NULL ELSE previous END;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
-- 5. The chains a demo reset closes are kept (owner, 29 November 2026: « L'archiver à part »).
--    The reset copies the closed chain here, entry by entry as it was hashed, before it empties
--    the timeline, and never empties this table: its rows refuse update, delete and TRUNCATE,
--    a reset's included.
CREATE TABLE "app"."register_archive" (
	"chain" integer NOT NULL,
	"seq" bigint NOT NULL,
	"prev_hash" text NOT NULL,
	"hash" text NOT NULL,
	"content" text NOT NULL,
	"archived_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "register_archive_chain_seq_pk" PRIMARY KEY("chain","seq")
);
--> statement-breakpoint
CREATE TRIGGER register_archive_append_only
  BEFORE UPDATE OR DELETE ON app.register_archive
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change();
--> statement-breakpoint
CREATE FUNCTION app.refuse_archive_truncate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, app AS $$
BEGIN
  RAISE EXCEPTION 'app.%: closed chains are kept (TRUNCATE refused)', TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER register_archive_no_truncate
  BEFORE TRUNCATE ON app.register_archive
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_archive_truncate();

-- The demo's reset empties the tables of app (seed/index.ts, BO-94). TRUNCATE ... RESTART
-- IDENTITY needs the ownership of the tables' sequences, which the server's role no longer has
-- once a migration role owns the schemas (data-and-migrations ADR, issue #8). This function
-- runs as its owner, the migration role, and does that one statement only:
-- - inside a demo reset only (SET LOCAL app.reset = 'on' in the same transaction);
-- - on every table of app but the ones the reset keeps: the migration journal, the register's
--   closed chains, the machines' accounts, the screening calls that count against a cap, the
--   visitors and the presenter's attempts. A table added later is emptied too.
-- The server's role holds no TRUNCATE privilege on any table.
CREATE FUNCTION app.reset_truncate() RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE names text;
BEGIN
  IF coalesce(current_setting('app.reset', true), '') <> 'on' THEN
    RAISE EXCEPTION 'app.reset_truncate: only inside a demo reset' USING ERRCODE = 'P0001';
  END IF;
  SELECT string_agg(format('%I.%I', schemaname, tablename), ', ' ORDER BY tablename)
    INTO names
    FROM pg_tables
   WHERE schemaname = 'app'
     AND tablename NOT IN ('migrations', 'register_archive', 'service_account', 'screening_call',
                           'visitor', 'presenter_attempt');
  EXECUTE 'TRUNCATE ' || names || ' RESTART IDENTITY';
END;
$$;
--> statement-breakpoint
-- A routine grants EXECUTE to PUBLIC by default: only the server's role gets it (roles.ts).
REVOKE ALL ON FUNCTION app.reset_truncate() FROM PUBLIC;

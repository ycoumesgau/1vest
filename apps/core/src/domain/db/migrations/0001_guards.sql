-- Guards the schema itself holds (data-and-migrations ADR, security ADR). Row-level security
-- and the API roles' privileges are closed by the migration script after every run.
-- 1. Append-only rows refuse update and delete.
CREATE FUNCTION app.refuse_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'app.%: rows are append-only (% refused)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'P0001';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER timeline_event_append_only
  BEFORE UPDATE OR DELETE ON app.timeline_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change();
--> statement-breakpoint
CREATE TRIGGER signature_append_only
  BEFORE UPDATE OR DELETE ON app.signature
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change();
--> statement-breakpoint
-- 2. An outbox message may change until it is sent; once sent, it is history.
CREATE FUNCTION app.refuse_change_once_sent() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'sent' THEN
    RAISE EXCEPTION 'app.%: a sent message is append-only (% refused)', TG_TABLE_NAME, TG_OP
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER outbox_message_sent_append_only
  BEFORE UPDATE OR DELETE ON app.outbox_message
  FOR EACH ROW EXECUTE FUNCTION app.refuse_change_once_sent();
--> statement-breakpoint
-- 3. Row triggers do not see TRUNCATE. Only the demo reset may empty these tables, and it
--    says so first in its transaction: SET LOCAL app.reset = 'on'. This guards against a
--    mistake, not against the owner role, which could set the same flag.
CREATE FUNCTION app.refuse_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('app.reset', true), '') <> 'on' THEN
    RAISE EXCEPTION 'app.%: rows are append-only (TRUNCATE outside a demo reset refused)',
      TG_TABLE_NAME
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER timeline_event_no_truncate
  BEFORE TRUNCATE ON app.timeline_event
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_truncate();
--> statement-breakpoint
CREATE TRIGGER signature_no_truncate
  BEFORE TRUNCATE ON app.signature
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_truncate();
--> statement-breakpoint
CREATE TRIGGER outbox_message_no_truncate
  BEFORE TRUNCATE ON app.outbox_message
  FOR EACH STATEMENT EXECUTE FUNCTION app.refuse_truncate();

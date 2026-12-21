-- « Supprimer mon compte » (#1105; the owner, 14 December 2026: immediate erasure, the log kept;
-- docs/adr/2026-12-14-account-erasure.md). A sent message stays append-only, but for one change:
-- the erasure of its recipient, in the transaction that erases that very account, which says so
-- first (`SET LOCAL app.erase = <user id>`, `app.erase_address = <the addresses it held, lower
-- case, separated by spaces>`: the current one and any it changed from). It replaces the address
-- by the account's erased one and empties the parameters, and nothing else: on a row of that
-- account, or on the sign-up's first code, which no account named yet, to an address it held.
-- Like `app.reset`, the flags guard against a mistake, not against the owner role.
CREATE OR REPLACE FUNCTION app.refuse_change_once_sent() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  erasing text := coalesce(current_setting('app.erase', true), '');
BEGIN
  IF OLD.status = 'sent' THEN
    IF TG_OP = 'UPDATE'
       AND TG_TABLE_NAME = 'outbox_message'
       AND erasing <> ''
       AND (
         OLD.recipient_user_id::text = erasing
         OR (
           OLD.recipient_user_id IS NULL
           AND lower(OLD.recipient_address) = ANY (
             string_to_array(coalesce(current_setting('app.erase_address', true), ''), ' ')
           )
           AND OLD.recipient_address <> ''
         )
       )
       AND NEW.recipient_address = 'erased-' || erasing || '@erased.invalid'
       AND NEW.params = '{}'::jsonb
       AND (to_jsonb(NEW) - 'recipient_address' - 'params')
         = (to_jsonb(OLD) - 'recipient_address' - 'params') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'app.%: a sent message is append-only (% refused)', TG_TABLE_NAME, TG_OP
      USING ERRCODE = 'P0001';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

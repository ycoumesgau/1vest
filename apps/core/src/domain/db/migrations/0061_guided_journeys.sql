-- The guided journeys in `core` (#824, step G1; docs/adr/2026-12-07-guided-journeys.md). A visitor's
-- mark, the runs and their members, the marks of the rows a visitor makes (a column default read
-- from the transaction's `app.visitor`), the e-mails of a run kept for the demonstration mailbox,
-- which visitor wrote a timeline row (caps per visitor), and the presenter's code's attempts.
CREATE TYPE "app"."journey_run_state" AS ENUM('started', 'ended', 'abandoned');--> statement-breakpoint
ALTER TYPE "app"."outbox_status" ADD VALUE 'kept';--> statement-breakpoint
CREATE TABLE "app"."journey_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"journey" text NOT NULL,
	"entry" text NOT NULL,
	"visitor_id" uuid NOT NULL,
	"state" "app"."journey_run_state" DEFAULT 'started' NOT NULL,
	"step" smallint DEFAULT 1 NOT NULL,
	"holder_id" uuid,
	"client_email" text,
	"share_token_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "journey_run_step" CHECK ("app"."journey_run"."step" BETWEEN 1 AND 12),
	CONSTRAINT "journey_run_ended" CHECK (("app"."journey_run"."state" = 'started') = ("app"."journey_run"."ended_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."journey_run_member" (
	"run_id" uuid NOT NULL,
	"visitor_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."presenter_attempt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" uuid,
	"ip_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."visitor" (
	"id" uuid PRIMARY KEY NOT NULL,
	"done" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"video_seen_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."visitor_action" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"visitor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."contact_request" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."household" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."adviser_introduction" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."user" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."holder" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."redemption_request" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."outbox_message" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."outbox_message" ADD COLUMN "journey_run_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."task" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
ALTER TABLE "app"."journey_run" ADD CONSTRAINT "journey_run_visitor_id_visitor_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "app"."visitor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."journey_run" ADD CONSTRAINT "journey_run_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."journey_run_member" ADD CONSTRAINT "journey_run_member_run_id_journey_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "app"."journey_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "journey_run_visitor_idx" ON "app"."journey_run" USING btree ("visitor_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "journey_run_share_key" ON "app"."journey_run" USING btree ("share_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "journey_run_client_email_key" ON "app"."journey_run" USING btree (lower("client_email"));--> statement-breakpoint
CREATE UNIQUE INDEX "journey_run_one_group_key" ON "app"."journey_run" USING btree ("journey") WHERE "app"."journey_run"."state" = 'started' AND "app"."journey_run"."journey" IN ('J8', 'J9');--> statement-breakpoint
CREATE UNIQUE INDEX "journey_run_member_key" ON "app"."journey_run_member" USING btree ("run_id","visitor_id");--> statement-breakpoint
CREATE INDEX "presenter_attempt_visitor_idx" ON "app"."presenter_attempt" USING btree ("visitor_id","created_at");--> statement-breakpoint
CREATE INDEX "presenter_attempt_ip_idx" ON "app"."presenter_attempt" USING btree ("ip_hash","created_at");--> statement-breakpoint
CREATE INDEX "visitor_action_idx" ON "app"."visitor_action" USING btree ("visitor_id","action","occurred_at");--> statement-breakpoint
CREATE INDEX "outbox_run_idx" ON "app"."outbox_message" USING btree ("journey_run_id","created_at");
--> statement-breakpoint
-- An e-mail or a push of a journey run is kept for the demonstration mailbox and never claimed by
-- the delivery (PRD 50, section 5, point 4): one addressed to a run's client, or written while the
-- transaction carries a run (`app.run`, set by `write()` from the request) to any account but one
-- born of the sign-up. One place, so that none
-- of the paths that write the outbox can send it.
CREATE FUNCTION app.outbox_keep() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, app AS $$
DECLARE
  run uuid;
BEGIN
  IF NEW.status <> 'pending' THEN
    RETURN NEW;
  END IF;
  IF NEW.channel = 'email' THEN
    SELECT r.id INTO run FROM app.journey_run r
     WHERE lower(r.client_email) = lower(NEW.recipient_address)
     LIMIT 1;
  END IF;
  -- Under a run only, never an account born of the sign-up: it keeps its real sending (PRD 50,
  -- section 5, points 4 and 7).
  IF run IS NULL
     AND coalesce(NEW.params->>'origin', '') <> 'sign_up'
     AND NOT EXISTS (
       SELECT 1 FROM app.timeline_event e
        WHERE e.subject_type = 'user' AND e.subject_id = NEW.recipient_user_id
          AND e.action = 'auth.account_created' AND e.after->>'by' = 'sign_up') THEN
    run := nullif(current_setting('app.run', true), '')::uuid;
  END IF;
  IF run IS NOT NULL THEN
    NEW.status := 'kept';
    NEW.journey_run_id := run;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER outbox_message_kept
  BEFORE INSERT ON app.outbox_message
  FOR EACH ROW EXECUTE FUNCTION app.outbox_keep();
--> statement-breakpoint
-- Which visitor's request wrote a timeline row (PRD 50, 6.7: the caps per visitor), beside the
-- timeline so that its written form, which the register hashes, does not change.
CREATE FUNCTION app.timeline_visitor() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, app AS $$
DECLARE
  mark uuid := nullif(current_setting('app.visitor', true), '')::uuid;
BEGIN
  IF mark IS NOT NULL THEN
    INSERT INTO app.visitor_action (event_id, visitor_id, action, occurred_at)
    VALUES (NEW.id, mark, NEW.action, NEW.occurred_at);
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER timeline_event_visitor
  AFTER INSERT ON app.timeline_event
  FOR EACH ROW EXECUTE FUNCTION app.timeline_visitor();
--> statement-breakpoint
-- A redemption run per visitor (PRD 50, 6.2, point 6): each centralises what its screen lists.
DROP INDEX "app"."redemption_run_fund_date_key";--> statement-breakpoint
ALTER TABLE "app"."redemption_run" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
CREATE UNIQUE INDEX "redemption_run_fund_date_key" ON "app"."redemption_run" USING btree ("fund_id","centralisation_date",coalesce("visitor_id", '00000000-0000-0000-0000-000000000000'::uuid));
--> statement-breakpoint
-- The hour's count of sign-in codes per visitor (guided journeys ADR, point D).
ALTER TABLE "app"."sign_in_code" ADD COLUMN "visitor_id" uuid DEFAULT nullif(current_setting('app.visitor', true), '')::uuid;--> statement-breakpoint
CREATE INDEX "sign_in_code_visitor_idx" ON "app"."sign_in_code" USING btree ("visitor_id","created_at");

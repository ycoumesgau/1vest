-- #574 (D2 v184 `PAR-26-aide` 18 f): the adviser's draft of « Aider le client », kept apart from
-- the file the holder reads until it is sent. Added only; no row exists before it.
CREATE TABLE "app"."aid_draft" (
	"investor_file_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"saved_by" uuid NOT NULL,
	"saved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "aid_draft_investor_file_id_kind_pk" PRIMARY KEY("investor_file_id","kind"),
	CONSTRAINT "aid_draft_kind" CHECK ("app"."aid_draft"."kind" IN ('identity'))
);
--> statement-breakpoint
ALTER TABLE "app"."aid_draft" ADD CONSTRAINT "aid_draft_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."aid_draft" ADD CONSTRAINT "aid_draft_saved_by_user_id_fk" FOREIGN KEY ("saved_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;
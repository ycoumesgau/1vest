CREATE TABLE "app"."meeting_pack" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"holder_id" uuid,
	"household_id" uuid,
	"purpose" text NOT NULL,
	"purpose_text" text,
	"language" "app"."locale" DEFAULT 'fr' NOT NULL,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"note_by_hand" boolean DEFAULT false NOT NULL,
	"assembly_requested_at" timestamp with time zone NOT NULL,
	"assembled_at" timestamp with time zone,
	"assembled_by" uuid,
	"assembly_failed_at" timestamp with time zone,
	"meeting_changed_at" timestamp with time zone,
	"validated_at" timestamp with time zone,
	"validated_by" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meeting_pack_for" CHECK (("app"."meeting_pack"."holder_id" IS NULL) <> ("app"."meeting_pack"."household_id" IS NULL)),
	CONSTRAINT "meeting_pack_purpose" CHECK ("app"."meeting_pack"."purpose" IN ('annual_review', 'fund_presentation', 'file_update', 'other')),
	CONSTRAINT "meeting_pack_purpose_text" CHECK (("app"."meeting_pack"."purpose" = 'other') = ("app"."meeting_pack"."purpose_text" IS NOT NULL)
        AND ("app"."meeting_pack"."purpose_text" IS NULL OR char_length("app"."meeting_pack"."purpose_text") BETWEEN 1 AND 120)),
	CONSTRAINT "meeting_pack_validated" CHECK (("app"."meeting_pack"."validated_at" IS NULL) = ("app"."meeting_pack"."validated_by" IS NULL)),
	CONSTRAINT "meeting_pack_assembled" CHECK (("app"."meeting_pack"."assembled_at" IS NULL) = ("app"."meeting_pack"."assembled_by" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."meeting_pack_fund" (
	"meeting_pack_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "meeting_pack_fund_pk" PRIMARY KEY("meeting_pack_id","share_class_id"),
	CONSTRAINT "meeting_pack_fund_position" CHECK ("app"."meeting_pack_fund"."position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD CONSTRAINT "meeting_pack_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD CONSTRAINT "meeting_pack_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD CONSTRAINT "meeting_pack_assembled_by_user_id_fk" FOREIGN KEY ("assembled_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD CONSTRAINT "meeting_pack_validated_by_user_id_fk" FOREIGN KEY ("validated_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD CONSTRAINT "meeting_pack_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack" ADD CONSTRAINT "meeting_pack_household_fk" FOREIGN KEY ("household_id","adviser_firm_id") REFERENCES "app"."household"("id","adviser_firm_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack_fund" ADD CONSTRAINT "meeting_pack_fund_meeting_pack_id_meeting_pack_id_fk" FOREIGN KEY ("meeting_pack_id") REFERENCES "app"."meeting_pack"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."meeting_pack_fund" ADD CONSTRAINT "meeting_pack_fund_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_pack_holder_idx" ON "app"."meeting_pack" USING btree ("holder_id","created_at");--> statement-breakpoint
CREATE INDEX "meeting_pack_household_idx" ON "app"."meeting_pack" USING btree ("household_id","created_at");
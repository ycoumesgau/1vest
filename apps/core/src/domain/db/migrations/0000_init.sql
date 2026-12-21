CREATE SCHEMA IF NOT EXISTS "app";
--> statement-breakpoint
CREATE TYPE "app"."ai_proposal_status" AS ENUM('proposed', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "app"."audience" AS ENUM('investor', 'partner', 'backoffice');--> statement-breakpoint
CREATE TYPE "app"."channel" AS ENUM('direct', 'advised', 'institutional');--> statement-breakpoint
CREATE TYPE "app"."document_class" AS ENUM('generic', 'personal', 'kyc');--> statement-breakpoint
CREATE TYPE "app"."document_visibility" AS ENUM('catalogue', 'fund_holders', 'holder', 'staff_only');--> statement-breakpoint
CREATE TYPE "app"."entry_source" AS ENUM('holder', 'adviser_on_behalf', 'backoffice_from_email', 'registry', 'screening');--> statement-breakpoint
CREATE TYPE "app"."escalation_state" AS ENUM('none', 'investor_reminded', 'adviser_notified', 'operations_restricted', 'compliance_review');--> statement-breakpoint
CREATE TYPE "app"."file_block_kind" AS ENUM('identity', 'contact', 'wealth_and_source_of_funds', 'suitability', 'tax_residence', 'bank_details', 'beneficial_owners', 'pep_status');--> statement-breakpoint
CREATE TYPE "app"."file_block_status" AS ENUM('up_to_date', 'due_soon', 'overdue', 'pending_validation');--> statement-breakpoint
CREATE TYPE "app"."firm_role" AS ENUM('adviser', 'firm_admin');--> statement-breakpoint
CREATE TYPE "app"."fund_status" AS ENUM('open', 'closed', 'pre_liquidation', 'liquidation', 'liquidated');--> statement-breakpoint
CREATE TYPE "app"."fund_type" AS ENUM('evergreen', 'closed_ended');--> statement-breakpoint
CREATE TYPE "app"."grant_role" AS ENUM('viewer', 'preparer', 'signatory', 'team_admin');--> statement-breakpoint
CREATE TYPE "app"."grant_scope" AS ENUM('client_group', 'holder', 'subscription');--> statement-breakpoint
CREATE TYPE "app"."holder_party_role" AS ENUM('sole', 'joint_holder', 'usufructuary', 'bare_owner', 'legal_representative');--> statement-breakpoint
CREATE TYPE "app"."holder_type" AS ENUM('person', 'legal_entity');--> statement-breakpoint
CREATE TYPE "app"."holding_form" AS ENUM('pure_registered', 'administered_registered');--> statement-breakpoint
CREATE TYPE "app"."investor_file_status" AS ENUM('draft', 'submitted', 'in_review', 'info_requested', 'approved', 'update_due', 'restricted', 'rejected');--> statement-breakpoint
CREATE TYPE "app"."invitation_kind" AS ENUM('client_by_adviser', 'lp_by_sales', 'colleague_by_team_admin');--> statement-breakpoint
CREATE TYPE "app"."locale" AS ENUM('fr', 'en');--> statement-breakpoint
CREATE TYPE "app"."mifid_category" AS ENUM('retail', 'professional');--> statement-breakpoint
CREATE TYPE "app"."notification_channel" AS ENUM('in_app', 'email', 'push');--> statement-breakpoint
CREATE TYPE "app"."operation_type" AS ENUM('subscription', 'distribution', 'redemption', 'capital_call', 'transfer');--> statement-breakpoint
CREATE TYPE "app"."organisation_kind" AS ENUM('client_group', 'legal_entity', 'adviser_firm', 'management_company');--> statement-breakpoint
CREATE TYPE "app"."outbox_status" AS ENUM('pending', 'sent', 'failed', 'held');--> statement-breakpoint
CREATE TYPE "app"."owner_role" AS ENUM('initiator', 'investor', 'adviser', 'sales', 'middle_office', 'compliance', 'lp_contact', 'lp_preparer', 'lp_signatory', 'request_addressee', 'none');--> statement-breakpoint
CREATE TYPE "app"."payment_direction" AS ENUM('incoming', 'outgoing');--> statement-breakpoint
CREATE TYPE "app"."payment_method" AS ENUM('transfer', 'direct_debit');--> statement-breakpoint
CREATE TYPE "app"."payment_status" AS ENUM('expected', 'received', 'matched', 'mismatch', 'rejected', 'refunded');--> statement-breakpoint
CREATE TYPE "app"."relationship_status" AS ENUM('proposed', 'validated', 'rejected');--> statement-breakpoint
CREATE TYPE "app"."relationship_type" AS ENUM('owns_capital', 'owns_voting_rights', 'controls', 'legal_representative', 'authorised_signatory', 'usufruct', 'bare_ownership', 'manages', 'beneficial_owner');--> statement-breakpoint
CREATE TYPE "app"."request_status" AS ENUM('open', 'answered', 'closed', 'cancelled');--> statement-breakpoint
CREATE TYPE "app"."requirement_status" AS ENUM('requested', 'received', 'in_review', 'rejected', 'accepted', 'expired', 'waived');--> statement-breakpoint
CREATE TYPE "app"."review_ruleset" AS ENUM('FR', 'LU');--> statement-breakpoint
CREATE TYPE "app"."screening_decision" AS ENUM('pending', 'cleared', 'confirmed');--> statement-breakpoint
CREATE TYPE "app"."service_kind" AS ENUM('salesforce', 'scheduler', 'payment_bank');--> statement-breakpoint
CREATE TYPE "app"."signature_method" AS ENUM('email_code', 'face_id', 'offline_paper');--> statement-breakpoint
CREATE TYPE "app"."signature_rule" AS ENUM('one_of_n', 'two_of_n', 'delegation');--> statement-breakpoint
CREATE TYPE "app"."staff_role_name" AS ENUM('sales', 'middle_office', 'compliance', 'admin');--> statement-breakpoint
CREATE TYPE "app"."subscription_status" AS ENUM('draft', 'awaiting_investor', 'awaiting_adviser', 'awaiting_signature', 'under_review', 'info_requested', 'approved', 'funded', 'units_issued', 'initiated', 'invited', 'vehicle_selected', 'kyb_in_progress', 'compliance_approved', 'signed', 'commitment_confirmed', 'rejected', 'cancelled');--> statement-breakpoint
CREATE TYPE "app"."suitability_result" AS ENUM('appropriate', 'warning', 'blocked', 'attested');--> statement-breakpoint
CREATE TYPE "app"."suitability_type" AS ENUM('appropriateness_test', 'adviser_attestation');--> statement-breakpoint
CREATE TYPE "app"."task_status" AS ENUM('open', 'done', 'cancelled');--> statement-breakpoint
CREATE TYPE "app"."vigilance_level" AS ENUM('simplified', 'standard', 'enhanced');--> statement-breakpoint
CREATE TYPE "app"."write_source" AS ENUM('in_app', 'email', 'post', 'phone', 'import', 'ai_proposal_accepted', 'system');--> statement-breakpoint
CREATE TABLE "app"."ai_conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"context" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"channel" text DEFAULT 'chat' NOT NULL,
	"title" text,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."ai_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" text NOT NULL,
	"parts" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."ai_proposal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid,
	"user_id" uuid NOT NULL,
	"holder_id" uuid,
	"tool" text NOT NULL,
	"content" jsonb NOT NULL,
	"status" "app"."ai_proposal_status" DEFAULT 'proposed' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."pinned_view" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text NOT NULL,
	"specification" jsonb NOT NULL,
	"position" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."device" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"label" text,
	"push_token" text,
	"biometrics_enabled" boolean DEFAULT false NOT NULL,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."invitation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "app"."invitation_kind" NOT NULL,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"holder_id" uuid,
	"client_group_id" uuid,
	"subscription_id" uuid,
	"grant_role" "app"."grant_role",
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."notification_preference" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"category" text NOT NULL,
	"channel" "app"."notification_channel" NOT NULL,
	"enabled" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class" "app"."document_class" NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"fund_id" uuid,
	"share_class_id" uuid,
	"holder_id" uuid,
	"subscription_id" uuid,
	"investor_file_id" uuid,
	"period_end" date,
	"language" "app"."locale" DEFAULT 'fr' NOT NULL,
	"visibility" "app"."document_visibility" NOT NULL,
	"storage_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"page_count" bigint,
	"source" text NOT NULL,
	"source_url" text,
	"text_by_page" jsonb,
	"uploaded_by" uuid,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_class_attachment" CHECK (CASE "app"."document"."class"
        WHEN 'generic' THEN "app"."document"."fund_id" IS NOT NULL AND "app"."document"."holder_id" IS NULL
        WHEN 'personal' THEN "app"."document"."holder_id" IS NOT NULL
        WHEN 'kyc' THEN "app"."document"."holder_id" IS NOT NULL AND "app"."document"."investor_file_id" IS NOT NULL
        ELSE FALSE END),
	CONSTRAINT "document_visibility_by_class" CHECK (CASE "app"."document"."class"
        WHEN 'generic' THEN "app"."document"."visibility" IN ('catalogue', 'fund_holders', 'staff_only')
        ELSE "app"."document"."visibility" IN ('holder', 'staff_only') END)
);
--> statement-breakpoint
CREATE TABLE "app"."document_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"user_id" uuid,
	"purpose" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."file_block" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"investor_file_id" uuid NOT NULL,
	"kind" "app"."file_block_kind" NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"valid_until" date,
	"status" "app"."file_block_status" DEFAULT 'pending_validation' NOT NULL,
	"source" "app"."entry_source" NOT NULL,
	"entered_by" uuid,
	"confirmed_by_holder_at" timestamp with time zone,
	"validated_by" uuid,
	"validated_at" timestamp with time zone,
	"superseded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."investor_file" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"is_current" text,
	"status" "app"."investor_file_status" DEFAULT 'draft' NOT NULL,
	"vigilance_level" "app"."vigilance_level",
	"risk_score" integer,
	"risk_reasons" jsonb,
	"approved_at" timestamp with time zone,
	"approved_by" uuid,
	"second_look_by" uuid,
	"second_look_at" timestamp with time zone,
	"next_review_at" date,
	"review_ruleset" "app"."review_ruleset" DEFAULT 'FR' NOT NULL,
	"escalation_state" "app"."escalation_state" DEFAULT 'none' NOT NULL,
	"rejection_reason_internal" text,
	"rejection_reason_shared" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "investor_file_is_current" CHECK ("app"."investor_file"."is_current" IS NULL OR "app"."investor_file"."is_current" = 'yes'),
	CONSTRAINT "investor_file_second_look_other_user" CHECK ("app"."investor_file"."second_look_by" IS NULL OR "app"."investor_file"."second_look_by" <> "app"."investor_file"."approved_by")
);
--> statement-breakpoint
CREATE TABLE "app"."requirement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"investor_file_id" uuid,
	"subscription_id" uuid,
	"kind" text NOT NULL,
	"rule_code" text,
	"addressee_user_id" uuid,
	"addressee_role" text,
	"status" "app"."requirement_status" DEFAULT 'requested' NOT NULL,
	"rejection_reason" text,
	"waived_reason" text,
	"expires_on" date,
	"document_id" uuid,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requirement_one_subject" CHECK (("app"."requirement"."investor_file_id" IS NULL) <> ("app"."requirement"."subscription_id" IS NULL)),
	CONSTRAINT "requirement_waived_has_reason" CHECK ("app"."requirement"."status" <> 'waived' OR "app"."requirement"."waived_reason" IS NOT NULL),
	CONSTRAINT "requirement_rejected_has_reason" CHECK ("app"."requirement"."status" <> 'rejected' OR "app"."requirement"."rejection_reason" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."screening_hit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"provider_entity_id" text NOT NULL,
	"name" text NOT NULL,
	"score_bp" integer NOT NULL,
	"topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"details" jsonb,
	"decision" "app"."screening_decision" DEFAULT 'pending' NOT NULL,
	"reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."screening_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"person_id" uuid,
	"organisation_id" uuid,
	"investor_file_id" uuid,
	"provider" text NOT NULL,
	"trigger" text NOT NULL,
	"ran_at" timestamp with time zone NOT NULL,
	"hit_count" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "screening_run_one_subject" CHECK (("app"."screening_run"."person_id" IS NULL) <> ("app"."screening_run"."organisation_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."suitability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"type" "app"."suitability_type" NOT NULL,
	"liquidity_profile" text,
	"answers" jsonb,
	"report_document_id" uuid,
	"result" "app"."suitability_result" NOT NULL,
	"warning_acknowledged_at" timestamp with time zone,
	"score" integer,
	"attempt" integer DEFAULT 1 NOT NULL,
	"done_by" uuid,
	"done_at" timestamp with time zone NOT NULL,
	"valid_until" date,
	"subscription_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."commitment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"fund_id" uuid NOT NULL,
	"committed_amount" bigint NOT NULL,
	"called_amount" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"subscription_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commitment_called_not_above" CHECK ("app"."commitment"."called_amount" <= "app"."commitment"."committed_amount")
);
--> statement-breakpoint
CREATE TABLE "app"."fund" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"legal_form" text NOT NULL,
	"status" "app"."fund_status" NOT NULL,
	"strategy" text,
	"sfdr_article" integer,
	"risk_indicator" integer,
	"lock_up" text,
	"horizon_years" integer,
	"depositary" text,
	"fund_type" "app"."fund_type" NOT NULL,
	"is_eltif" boolean DEFAULT false NOT NULL,
	"withdrawal_period_days" integer,
	"dealing_calendar" jsonb,
	"tax_option" text,
	"declarations" jsonb,
	"domicile" text DEFAULT 'FR' NOT NULL,
	"open_for_subscription" boolean DEFAULT false NOT NULL,
	"simulated" boolean DEFAULT false NOT NULL,
	"source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fund_sfdr_article" CHECK ("app"."fund"."sfdr_article" IS NULL OR "app"."fund"."sfdr_article" IN (6, 8, 9)),
	CONSTRAINT "fund_risk_indicator" CHECK ("app"."fund"."risk_indicator" IS NULL OR "app"."fund"."risk_indicator" BETWEEN 1 AND 7)
);
--> statement-breakpoint
CREATE TABLE "app"."fund_holding" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_id" uuid NOT NULL,
	"name" text NOT NULL,
	"weight_bp" integer,
	"amount" bigint,
	"sector" text,
	"country" text,
	"as_of" date NOT NULL,
	"source_document_id" uuid,
	"source_page" integer,
	"is_code_name" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fund_holding_weight_or_amount" CHECK ("app"."fund_holding"."weight_bp" IS NOT NULL OR "app"."fund_holding"."amount" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."nav" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_class_id" uuid NOT NULL,
	"date" date NOT NULL,
	"value" numeric(18, 6) NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."operation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"type" "app"."operation_type" NOT NULL,
	"units_scaled" bigint NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"nav_value" numeric(18, 6),
	"value_date" date NOT NULL,
	"subscription_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."position" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"share_class_id" uuid NOT NULL,
	"units_scaled" bigint NOT NULL,
	"cost" bigint NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."share_class" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fund_id" uuid NOT NULL,
	"code" text NOT NULL,
	"isin" text,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"minimum_amount" bigint,
	"entry_fee_cap_bp" integer,
	"entry_fee_direct_bp" integer,
	"ongoing_costs_bp" integer,
	"eligibility" text[] DEFAULT '{retail}'::text[] NOT NULL,
	"nominal" bigint,
	"unit_decimals" integer DEFAULT 3 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "share_class_id_fund_key" UNIQUE("id","fund_id"),
	CONSTRAINT "share_class_eligibility" CHECK ("app"."share_class"."eligibility" <@ ARRAY['retail', 'insurers', 'institutional']::text[]),
	CONSTRAINT "share_class_unit_decimals" CHECK ("app"."share_class"."unit_decimals" BETWEEN 0 AND 6)
);
--> statement-breakpoint
CREATE TABLE "app"."access_grant" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"scope" "app"."grant_scope" NOT NULL,
	"client_group_id" uuid,
	"holder_id" uuid,
	"subscription_id" uuid,
	"role" "app"."grant_role" NOT NULL,
	"starts_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone,
	"granted_by" uuid,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "access_grant_scope_target" CHECK (CASE "app"."access_grant"."scope"
        WHEN 'client_group' THEN "app"."access_grant"."client_group_id" IS NOT NULL AND "app"."access_grant"."holder_id" IS NULL AND "app"."access_grant"."subscription_id" IS NULL
        WHEN 'holder' THEN "app"."access_grant"."holder_id" IS NOT NULL AND "app"."access_grant"."client_group_id" IS NULL AND "app"."access_grant"."subscription_id" IS NULL
        WHEN 'subscription' THEN "app"."access_grant"."subscription_id" IS NOT NULL AND "app"."access_grant"."client_group_id" IS NULL AND "app"."access_grant"."holder_id" IS NULL
        ELSE FALSE END),
	CONSTRAINT "access_grant_subscription_scope_roles" CHECK ("app"."access_grant"."scope" <> 'subscription' OR "app"."access_grant"."role" IN ('viewer', 'preparer'))
);
--> statement-breakpoint
CREATE TABLE "app"."user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"auth_subject" text,
	"person_id" uuid,
	"audience" "app"."audience" NOT NULL,
	"locale" "app"."locale" DEFAULT 'fr' NOT NULL,
	"display_name" text NOT NULL,
	"disabled_at" timestamp with time zone,
	"last_sign_in_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."firm_membership" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"adviser_firm_id" uuid NOT NULL,
	"role" "app"."firm_role" NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."holder" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type" "app"."holder_type" NOT NULL,
	"person_id" uuid,
	"organisation_id" uuid,
	"mifid_category" "app"."mifid_category" DEFAULT 'retail' NOT NULL,
	"channel_of_origin" "app"."channel" NOT NULL,
	"client_group_id" uuid,
	"adviser_firm_id" uuid,
	"referent_adviser_id" uuid,
	"signature_rule" "app"."signature_rule" DEFAULT 'one_of_n' NOT NULL,
	"signature_limit" bigint,
	"salesforce_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "holder_type_reference" CHECK (CASE "app"."holder"."type" WHEN 'person' THEN "app"."holder"."person_id" IS NOT NULL AND "app"."holder"."organisation_id" IS NULL WHEN 'legal_entity' THEN "app"."holder"."organisation_id" IS NOT NULL AND "app"."holder"."person_id" IS NULL ELSE FALSE END),
	CONSTRAINT "holder_delegation_has_limit" CHECK (("app"."holder"."signature_rule" = 'delegation') = ("app"."holder"."signature_limit" IS NOT NULL)),
	CONSTRAINT "holder_referent_needs_firm" CHECK ("app"."holder"."referent_adviser_id" IS NULL OR "app"."holder"."adviser_firm_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."holder_party" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"holder_id" uuid NOT NULL,
	"person_id" uuid NOT NULL,
	"role" "app"."holder_party_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."organisation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "app"."organisation_kind" NOT NULL,
	"legal_name" text NOT NULL,
	"legal_form" text,
	"registration_number" text,
	"jurisdiction" text,
	"regulated_status" text,
	"lei" text,
	"address" jsonb,
	"branding" jsonb,
	"parent_group_id" uuid,
	"owner_user_id" uuid,
	"salesforce_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."person" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"civility" text,
	"first_names" text NOT NULL,
	"last_name" text NOT NULL,
	"birth_name" text,
	"birth_date" date,
	"birth_place" text,
	"birth_country" text,
	"nationalities" text[] DEFAULT '{}'::text[] NOT NULL,
	"tax_residences" text[] DEFAULT '{}'::text[] NOT NULL,
	"address" jsonb,
	"phone" text,
	"email" text,
	"is_pep" boolean DEFAULT false NOT NULL,
	"salesforce_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."relationship" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_person_id" uuid,
	"from_organisation_id" uuid,
	"to_organisation_id" uuid,
	"to_fund_id" uuid,
	"type" "app"."relationship_type" NOT NULL,
	"percentage_bp" integer,
	"starts_on" date,
	"ends_on" date,
	"source_document_id" uuid,
	"status" "app"."relationship_status" DEFAULT 'proposed' NOT NULL,
	"validated_by" uuid,
	"validated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "relationship_one_from" CHECK (("app"."relationship"."from_person_id" IS NULL) <> ("app"."relationship"."from_organisation_id" IS NULL)),
	CONSTRAINT "relationship_one_to" CHECK (("app"."relationship"."to_organisation_id" IS NULL) <> ("app"."relationship"."to_fund_id" IS NULL)),
	CONSTRAINT "relationship_manages_a_fund" CHECK (("app"."relationship"."type" = 'manages') = ("app"."relationship"."to_fund_id" IS NOT NULL)),
	CONSTRAINT "relationship_percentage_range" CHECK ("app"."relationship"."percentage_bp" IS NULL OR ("app"."relationship"."percentage_bp" >= 0 AND "app"."relationship"."percentage_bp" <= 10000))
);
--> statement-breakpoint
CREATE TABLE "app"."service_account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "app"."service_kind" NOT NULL,
	"name" text NOT NULL,
	"key_hash" text NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."staff_role" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "app"."staff_role_name" NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."demo_checkpoint" (
	"key" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"restored_at" timestamp with time zone,
	"restored_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."parameter" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"scope" text DEFAULT 'house' NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."centralisation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"share_class_id" uuid NOT NULL,
	"cut_off_date" date NOT NULL,
	"nav_id" uuid NOT NULL,
	"run_by" uuid NOT NULL,
	"subscription_ids" uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid,
	"operation_id" uuid,
	"direction" "app"."payment_direction" NOT NULL,
	"expected_amount" bigint NOT NULL,
	"received_amount" bigint,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"method" "app"."payment_method" NOT NULL,
	"reference" text NOT NULL,
	"dedicated_iban" text,
	"mandate" jsonb,
	"payer_name" text,
	"payer_iban" text,
	"status" "app"."payment_status" DEFAULT 'expected' NOT NULL,
	"mismatch_reason" text,
	"matched_by" uuid,
	"received_at" timestamp with time zone,
	"matched_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_one_subject" CHECK (("app"."payment"."subscription_id" IS NULL) <> ("app"."payment"."operation_id" IS NULL)),
	CONSTRAINT "payment_expected_positive" CHECK ("app"."payment"."expected_amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."signature" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid,
	"investor_file_id" uuid,
	"subject" text NOT NULL,
	"signatory_user_id" uuid,
	"signatory_person_id" uuid,
	"method" "app"."signature_method" NOT NULL,
	"device_id" uuid,
	"document_fingerprint" text NOT NULL,
	"recorded_by" uuid,
	"signed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signature_one_subject" CHECK (("app"."signature"."subscription_id" IS NULL) <> ("app"."signature"."investor_file_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "app"."subscription" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"holder_id" uuid,
	"client_group_id" uuid,
	"fund_id" uuid NOT NULL,
	"share_class_id" uuid,
	"channel" "app"."channel" NOT NULL,
	"amount" bigint,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"entry_fee_bp" integer,
	"holding_form" "app"."holding_form" DEFAULT 'pure_registered' NOT NULL,
	"custodian" jsonb,
	"kid_opened_version" text,
	"kid_opened_at" timestamp with time zone,
	"status" "app"."subscription_status" NOT NULL,
	"owner_role" "app"."owner_role" NOT NULL,
	"owner_user_id" uuid,
	"initiator_user_id" uuid NOT NULL,
	"adviser_firm_id" uuid,
	"adviser_user_id" uuid,
	"declarations_accepted" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"investor_file_version_id" uuid,
	"middle_office_checked_at" timestamp with time zone,
	"middle_office_checked_by" uuid,
	"signed_at" timestamp with time zone,
	"withdrawal_ends_at" timestamp with time zone,
	"rejection_reason_internal" text,
	"rejection_reason_shared" text,
	"salesforce_id" text,
	"status_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_holder_and_class" CHECK (CASE WHEN "app"."subscription"."channel" <> 'institutional' THEN "app"."subscription"."holder_id" IS NOT NULL AND "app"."subscription"."share_class_id" IS NOT NULL
        WHEN "app"."subscription"."status" IN ('initiated', 'invited', 'cancelled', 'rejected') THEN "app"."subscription"."client_group_id" IS NOT NULL OR "app"."subscription"."holder_id" IS NOT NULL
        ELSE "app"."subscription"."holder_id" IS NOT NULL AND "app"."subscription"."share_class_id" IS NOT NULL END),
	CONSTRAINT "subscription_amount_positive" CHECK ("app"."subscription"."amount" IS NULL OR "app"."subscription"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "app"."notification" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"code" text NOT NULL,
	"category" text NOT NULL,
	"subject_type" text,
	"subject_id" uuid,
	"target" text,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."outbox_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" "app"."notification_channel" NOT NULL,
	"recipient_user_id" uuid,
	"recipient_address" text NOT NULL,
	"template" text NOT NULL,
	"persona" text,
	"sending_app" text NOT NULL,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notification_id" uuid,
	"status" "app"."outbox_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"provider_message_id" text,
	"sent_at" timestamp with time zone,
	"not_before" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subscription_id" uuid,
	"requirement_id" uuid,
	"investor_file_id" uuid,
	"template_key" text,
	"subject" text NOT NULL,
	"addressee_user_id" uuid,
	"addressee_role" text NOT NULL,
	"created_by" uuid NOT NULL,
	"due_on" date,
	"status" "app"."request_status" DEFAULT 'open' NOT NULL,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "request_has_subject" CHECK ("app"."request"."subscription_id" IS NOT NULL OR "app"."request"."requirement_id" IS NOT NULL OR "app"."request"."investor_file_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."request_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"on_behalf_of_holder_id" uuid,
	"body" text NOT NULL,
	"document_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"subscription_id" uuid,
	"investor_file_id" uuid,
	"payment_id" uuid,
	"role" "app"."staff_role_name",
	"adviser_firm_id" uuid,
	"assignee_user_id" uuid,
	"due_at" timestamp with time zone,
	"status" "app"."task_status" DEFAULT 'open' NOT NULL,
	"done_by" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "task_has_target" CHECK ("app"."task"."role" IS NOT NULL OR "app"."task"."adviser_firm_id" IS NOT NULL OR "app"."task"."assignee_user_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "app"."timeline_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"holder_id" uuid,
	"actor_user_id" uuid,
	"actor_service_kind" text,
	"on_behalf_of_holder_id" uuid,
	"source" "app"."write_source" NOT NULL,
	"action" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"reason" text,
	"visible_to_client" text DEFAULT 'yes' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "timeline_event_actor" CHECK (("app"."timeline_event"."actor_user_id" IS NOT NULL) OR ("app"."timeline_event"."actor_service_kind" IS NOT NULL) OR ("app"."timeline_event"."source" = 'system')),
	CONSTRAINT "timeline_event_visible" CHECK ("app"."timeline_event"."visible_to_client" IN ('yes', 'no'))
);
--> statement-breakpoint
ALTER TABLE "app"."ai_conversation" ADD CONSTRAINT "ai_conversation_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_message" ADD CONSTRAINT "ai_message_conversation_id_ai_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "app"."ai_conversation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_proposal" ADD CONSTRAINT "ai_proposal_conversation_id_ai_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "app"."ai_conversation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_proposal" ADD CONSTRAINT "ai_proposal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_proposal" ADD CONSTRAINT "ai_proposal_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_proposal" ADD CONSTRAINT "ai_proposal_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."pinned_view" ADD CONSTRAINT "pinned_view_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."device" ADD CONSTRAINT "device_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD CONSTRAINT "invitation_invited_by_user_id_fk" FOREIGN KEY ("invited_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD CONSTRAINT "invitation_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD CONSTRAINT "invitation_client_group_id_organisation_id_fk" FOREIGN KEY ("client_group_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD CONSTRAINT "invitation_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invitation" ADD CONSTRAINT "invitation_accepted_by_user_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."notification_preference" ADD CONSTRAINT "notification_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document" ADD CONSTRAINT "document_share_class_in_fund_fk" FOREIGN KEY ("share_class_id","fund_id") REFERENCES "app"."share_class"("id","fund_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_access" ADD CONSTRAINT "document_access_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_access" ADD CONSTRAINT "document_access_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."file_block" ADD CONSTRAINT "file_block_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."file_block" ADD CONSTRAINT "file_block_entered_by_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."file_block" ADD CONSTRAINT "file_block_validated_by_user_id_fk" FOREIGN KEY ("validated_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD CONSTRAINT "investor_file_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD CONSTRAINT "investor_file_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."investor_file" ADD CONSTRAINT "investor_file_second_look_by_user_id_fk" FOREIGN KEY ("second_look_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement" ADD CONSTRAINT "requirement_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement" ADD CONSTRAINT "requirement_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement" ADD CONSTRAINT "requirement_addressee_user_id_user_id_fk" FOREIGN KEY ("addressee_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement" ADD CONSTRAINT "requirement_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement" ADD CONSTRAINT "requirement_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_hit" ADD CONSTRAINT "screening_hit_run_id_screening_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "app"."screening_run"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_hit" ADD CONSTRAINT "screening_hit_decided_by_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD CONSTRAINT "screening_run_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD CONSTRAINT "screening_run_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."screening_run" ADD CONSTRAINT "screening_run_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."suitability" ADD CONSTRAINT "suitability_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."suitability" ADD CONSTRAINT "suitability_report_document_id_document_id_fk" FOREIGN KEY ("report_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."suitability" ADD CONSTRAINT "suitability_done_by_user_id_fk" FOREIGN KEY ("done_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."suitability" ADD CONSTRAINT "suitability_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."commitment" ADD CONSTRAINT "commitment_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."commitment" ADD CONSTRAINT "commitment_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."commitment" ADD CONSTRAINT "commitment_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD CONSTRAINT "fund_holding_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."fund_holding" ADD CONSTRAINT "fund_holding_source_document_id_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."nav" ADD CONSTRAINT "nav_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."operation" ADD CONSTRAINT "operation_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."operation" ADD CONSTRAINT "operation_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."operation" ADD CONSTRAINT "operation_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."position" ADD CONSTRAINT "position_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."position" ADD CONSTRAINT "position_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."share_class" ADD CONSTRAINT "share_class_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."access_grant" ADD CONSTRAINT "access_grant_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."access_grant" ADD CONSTRAINT "access_grant_client_group_id_organisation_id_fk" FOREIGN KEY ("client_group_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."access_grant" ADD CONSTRAINT "access_grant_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."access_grant" ADD CONSTRAINT "access_grant_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."access_grant" ADD CONSTRAINT "access_grant_granted_by_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."user" ADD CONSTRAINT "user_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."firm_membership" ADD CONSTRAINT "firm_membership_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."firm_membership" ADD CONSTRAINT "firm_membership_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."holder" ADD CONSTRAINT "holder_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."holder" ADD CONSTRAINT "holder_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."holder" ADD CONSTRAINT "holder_client_group_id_organisation_id_fk" FOREIGN KEY ("client_group_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."holder" ADD CONSTRAINT "holder_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."holder" ADD CONSTRAINT "holder_referent_adviser_id_user_id_fk" FOREIGN KEY ("referent_adviser_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."holder_party" ADD CONSTRAINT "holder_party_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."holder_party" ADD CONSTRAINT "holder_party_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD CONSTRAINT "organisation_parent_group_id_organisation_id_fk" FOREIGN KEY ("parent_group_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."organisation" ADD CONSTRAINT "organisation_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_from_person_id_person_id_fk" FOREIGN KEY ("from_person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_from_organisation_id_organisation_id_fk" FOREIGN KEY ("from_organisation_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_to_organisation_id_organisation_id_fk" FOREIGN KEY ("to_organisation_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_to_fund_id_fund_id_fk" FOREIGN KEY ("to_fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_source_document_id_document_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "app"."document"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."relationship" ADD CONSTRAINT "relationship_validated_by_user_id_fk" FOREIGN KEY ("validated_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."staff_role" ADD CONSTRAINT "staff_role_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."demo_checkpoint" ADD CONSTRAINT "demo_checkpoint_restored_by_user_id_fk" FOREIGN KEY ("restored_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."parameter" ADD CONSTRAINT "parameter_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."centralisation" ADD CONSTRAINT "centralisation_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."centralisation" ADD CONSTRAINT "centralisation_nav_id_nav_id_fk" FOREIGN KEY ("nav_id") REFERENCES "app"."nav"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."centralisation" ADD CONSTRAINT "centralisation_run_by_user_id_fk" FOREIGN KEY ("run_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_operation_id_operation_id_fk" FOREIGN KEY ("operation_id") REFERENCES "app"."operation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_matched_by_user_id_fk" FOREIGN KEY ("matched_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature" ADD CONSTRAINT "signature_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature" ADD CONSTRAINT "signature_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature" ADD CONSTRAINT "signature_signatory_user_id_user_id_fk" FOREIGN KEY ("signatory_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature" ADD CONSTRAINT "signature_signatory_person_id_person_id_fk" FOREIGN KEY ("signatory_person_id") REFERENCES "app"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature" ADD CONSTRAINT "signature_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "app"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."signature" ADD CONSTRAINT "signature_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_client_group_id_organisation_id_fk" FOREIGN KEY ("client_group_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_fund_id_fund_id_fk" FOREIGN KEY ("fund_id") REFERENCES "app"."fund"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_share_class_id_share_class_id_fk" FOREIGN KEY ("share_class_id") REFERENCES "app"."share_class"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_initiator_user_id_user_id_fk" FOREIGN KEY ("initiator_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_adviser_user_id_user_id_fk" FOREIGN KEY ("adviser_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_investor_file_version_id_investor_file_id_fk" FOREIGN KEY ("investor_file_version_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_middle_office_checked_by_user_id_fk" FOREIGN KEY ("middle_office_checked_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_share_class_in_fund_fk" FOREIGN KEY ("share_class_id","fund_id") REFERENCES "app"."share_class"("id","fund_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."notification" ADD CONSTRAINT "notification_recipient_user_id_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."outbox_message" ADD CONSTRAINT "outbox_message_recipient_user_id_user_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."outbox_message" ADD CONSTRAINT "outbox_message_notification_id_notification_id_fk" FOREIGN KEY ("notification_id") REFERENCES "app"."notification"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_requirement_id_requirement_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "app"."requirement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_addressee_user_id_user_id_fk" FOREIGN KEY ("addressee_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request" ADD CONSTRAINT "request_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request_message" ADD CONSTRAINT "request_message_request_id_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "app"."request"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request_message" ADD CONSTRAINT "request_message_author_user_id_user_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."request_message" ADD CONSTRAINT "request_message_on_behalf_of_holder_id_holder_id_fk" FOREIGN KEY ("on_behalf_of_holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "app"."subscription"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_investor_file_id_investor_file_id_fk" FOREIGN KEY ("investor_file_id") REFERENCES "app"."investor_file"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "app"."payment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_adviser_firm_id_organisation_id_fk" FOREIGN KEY ("adviser_firm_id") REFERENCES "app"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_assignee_user_id_user_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."task" ADD CONSTRAINT "task_done_by_user_id_fk" FOREIGN KEY ("done_by") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."timeline_event" ADD CONSTRAINT "timeline_event_holder_id_holder_id_fk" FOREIGN KEY ("holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."timeline_event" ADD CONSTRAINT "timeline_event_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "app"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."timeline_event" ADD CONSTRAINT "timeline_event_on_behalf_of_holder_id_holder_id_fk" FOREIGN KEY ("on_behalf_of_holder_id") REFERENCES "app"."holder"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_conversation_user_idx" ON "app"."ai_conversation" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "device_user_idx" ON "app"."device" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invitation_token_hash_key" ON "app"."invitation" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_preference_key" ON "app"."notification_preference" USING btree ("user_id","category","channel");--> statement-breakpoint
CREATE INDEX "document_fund_idx" ON "app"."document" USING btree ("fund_id");--> statement-breakpoint
CREATE INDEX "document_holder_idx" ON "app"."document" USING btree ("holder_id");--> statement-breakpoint
CREATE UNIQUE INDEX "file_block_kind_version_key" ON "app"."file_block" USING btree ("investor_file_id","kind","version");--> statement-breakpoint
CREATE INDEX "file_block_current_idx" ON "app"."file_block" USING btree ("investor_file_id","kind","superseded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "investor_file_holder_version_key" ON "app"."investor_file" USING btree ("holder_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "investor_file_current_key" ON "app"."investor_file" USING btree ("holder_id","is_current");--> statement-breakpoint
CREATE INDEX "requirement_file_idx" ON "app"."requirement" USING btree ("investor_file_id");--> statement-breakpoint
CREATE INDEX "requirement_subscription_idx" ON "app"."requirement" USING btree ("subscription_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fund_code_key" ON "app"."fund" USING btree ("code");--> statement-breakpoint
CREATE INDEX "fund_holding_fund_idx" ON "app"."fund_holding" USING btree ("fund_id","as_of");--> statement-breakpoint
CREATE UNIQUE INDEX "nav_share_class_date_key" ON "app"."nav" USING btree ("share_class_id","date");--> statement-breakpoint
CREATE INDEX "operation_holder_idx" ON "app"."operation" USING btree ("holder_id","value_date");--> statement-breakpoint
CREATE UNIQUE INDEX "position_holder_share_class_key" ON "app"."position" USING btree ("holder_id","share_class_id");--> statement-breakpoint
CREATE UNIQUE INDEX "share_class_fund_code_key" ON "app"."share_class" USING btree ("fund_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "share_class_isin_key" ON "app"."share_class" USING btree ("isin");--> statement-breakpoint
CREATE INDEX "access_grant_user_idx" ON "app"."access_grant" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_email_audience_key" ON "app"."user" USING btree (lower("email"),"audience");--> statement-breakpoint
CREATE UNIQUE INDEX "user_auth_subject_key" ON "app"."user" USING btree ("auth_subject");--> statement-breakpoint
CREATE UNIQUE INDEX "firm_membership_user_firm_key" ON "app"."firm_membership" USING btree ("user_id","adviser_firm_id");--> statement-breakpoint
CREATE INDEX "holder_adviser_firm_idx" ON "app"."holder" USING btree ("adviser_firm_id");--> statement-breakpoint
CREATE INDEX "holder_client_group_idx" ON "app"."holder" USING btree ("client_group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "holder_party_holder_person_role_key" ON "app"."holder_party" USING btree ("holder_id","person_id","role");--> statement-breakpoint
CREATE INDEX "organisation_kind_idx" ON "app"."organisation" USING btree ("kind");--> statement-breakpoint
CREATE UNIQUE INDEX "organisation_salesforce_id_key" ON "app"."organisation" USING btree ("salesforce_id");--> statement-breakpoint
CREATE INDEX "person_last_name_idx" ON "app"."person" USING btree ("last_name");--> statement-breakpoint
CREATE INDEX "relationship_to_idx" ON "app"."relationship" USING btree ("to_organisation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_account_name_key" ON "app"."service_account" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "staff_role_user_role_key" ON "app"."staff_role" USING btree ("user_id","role");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_reference_key" ON "app"."payment" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "signature_subscription_idx" ON "app"."signature" USING btree ("subscription_id");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_reference_key" ON "app"."subscription" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "subscription_holder_idx" ON "app"."subscription" USING btree ("holder_id");--> statement-breakpoint
CREATE INDEX "subscription_status_idx" ON "app"."subscription" USING btree ("status","owner_role");--> statement-breakpoint
CREATE INDEX "subscription_firm_idx" ON "app"."subscription" USING btree ("adviser_firm_id");--> statement-breakpoint
CREATE INDEX "notification_recipient_idx" ON "app"."notification" USING btree ("recipient_user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "app"."outbox_message" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "request_subscription_idx" ON "app"."request" USING btree ("subscription_id");--> statement-breakpoint
CREATE INDEX "task_queue_idx" ON "app"."task" USING btree ("status","role","created_at");--> statement-breakpoint
CREATE INDEX "timeline_event_subject_idx" ON "app"."timeline_event" USING btree ("subject_type","subject_id","occurred_at");
import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { app, at, createdAt, id, updatedAt, visitorMark } from './_schema'
import { document } from './documents'
import {
  audience,
  channel,
  companyKind,
  firmRole,
  grantRole,
  grantScope,
  holderPartyRole,
  holderType,
  locale,
  mifidCategory,
  mifidClass,
  organisationKind,
  relationshipStatus,
  relationshipType,
  serviceKind,
  signatureRule,
  staffRoleName,
} from './enums'
import { fund } from './funds'
import { household } from './households'
import { subscription } from './subscriptions'

export type Address = {
  line1: string
  line2?: string
  postalCode: string
  city: string
  country: string // ISO 3166-1 alpha-2
}

/** A person's identity document on an entity's card (INV-64): its INV-41 fields and its faces. */
export type PersonIdDocument = {
  type: string
  number: string
  expiresOn: string | null
  /** The front side, or the passport's page. */
  documentId: string
  /** The back of an identity card or a residence permit, when given apart. */
  backDocumentId?: string | null
}

/** Where a part of a person's card came from. */
export type PersonSource = 'document' | 'cap_table' | 'register' | 'team'
export type PersonSources = Partial<
  Record<'identity' | 'birth' | 'residence' | 'idDocument' | 'publicFunction', PersonSource>
>

/** A public function held, the person's own or a relative's (INV-64, (suite) v31 point 12). */
export type PepFunction = {
  function: string | null
  country: string | null
  startsOn: string | null
  /** Null while still held (« Toujours en fonction »). */
  endsOn: string | null
}
/** A relative or close associate who holds a public function (« Ce proche »). */
export type PepRelative = PepFunction & { name: string | null; link: string | null }
/** The answer « Fonction publique importante » on a card, with its details once « Oui ». */
export type PersonPublicFunction = {
  isPep: boolean
  closeToPep: boolean
  own?: PepFunction | null
  relatives?: PepRelative[]
}

/** A natural person. May exist without a user: a beneficial owner, a signatory. */
export const person = app.table(
  'person',
  {
    id: id(),
    civility: text('civility'),
    firstNames: text('first_names').notNull(),
    lastName: text('last_name').notNull(),
    birthName: text('birth_name'),
    birthDate: date('birth_date'),
    birthPlace: text('birth_place'),
    birthCountry: text('birth_country'),
    nationalities: text('nationalities').array().notNull().default(sql`'{}'::text[]`),
    taxResidences: text('tax_residences').array().notNull().default(sql`'{}'::text[]`),
    address: jsonb('address').$type<Address>(),
    phone: text('phone'),
    email: text('email'),
    isPep: boolean('is_pep').notNull().default(false),
    /** The Salesforce contact, for signatories and beneficial owners sent back (foundations 13). */
    salesforceId: text('salesforce_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('person_last_name_idx').on(t.lastName)],
)

/** A legal person or a commercial grouping. */
export const organisation = app.table(
  'organisation',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): a client group created in BO-23. */
    visitorId: visitorMark(),
    kind: organisationKind('kind').notNull(),
    legalName: text('legal_name').notNull(),
    legalForm: text('legal_form'),
    /**
     * A company client's kind (« Nature de la société », investor PRD INV-60 `vehicle.kind`), as
     * PAR-21-foyer prints it: « Holding patrimoniale » (D2 v148); seeded.
     */
    companyKind: companyKind('company_kind'),
    registrationNumber: text('registration_number'),
    jurisdiction: text('jurisdiction'),
    regulatedStatus: text('regulated_status'),
    /**
     * A client entity's regulated status as it declares it (BO-42 block 5, D3 v186; #889):
     * `regulatedStatus` holds the confirmed one only, which the rules read. Compliance confirms
     * it (copied over) or sets it aside (left null); the declaration is never erased.
     */
    declaredRegulatedStatus: text('declared_regulated_status'),
    lei: text('lei'),
    address: jsonb('address').$type<Address>(),
    /**
     * PAR-60, an adviser firm's own words, which its head edits: its registration number (ORIAS),
     * its professional association, and the address, phone and site its clients read. Printed in
     * the partner footer with the legal name and `regulatedStatus` (partner PRD, section 6).
     */
    regulatoryNumber: text('regulatory_number'),
    professionalAssociation: text('professional_association'),
    contactAddress: text('contact_address'),
    phone: text('phone'),
    website: text('website'),
    /**
     * BO-51 « E-mail du cabinet » (D3 v176 `BO-51-profil`): the address 1vest writes to the
     * firm at, beside its advisers' own; read by the back office only. Visibly fictitious in the
     * seed (a reserved domain, RFC 2606), and never sent to.
     */
    contactEmail: text('contact_email'),
    /**
     * An adviser firm's billing details (foundations 4.5, D2 PAR-60 « Facturation »): the account
     * its statements are paid to, visibly fictitious; when 1vest last checked it; its VAT regime
     * (« Assujetti, 20 % » or « Franchise en base »).
     */
    billingIban: text('billing_iban'),
    /** The day the head last changed it (« Le compte à créditer a changé le … », PAR-52). */
    billingIbanChangedOn: date('billing_iban_changed_on'),
    billingIbanVerifiedOn: date('billing_iban_verified_on'),
    /** Who at 1vest checked it last (foundations 4.5); null for the seed's check. */
    billingIbanVerifiedBy: uuid('billing_iban_verified_by').references(
      (): AnyPgColumn => appUser.id,
    ),
    vatRegime: text('vat_regime'),
    /**
     * Adviser firm co-branding (PAR-61, `domain/firm/brand.ts`): the colours (`accent`, made
     * readable, and the `original` given), the logo's Storage key, what the site's reading
     * prepared.
     */
    branding: jsonb('branding').$type<{
      logoKey?: string
      colors?: Record<string, string>
      logo?: {
        key: string
        type: 'image/svg+xml' | 'image/png' | 'image/jpeg'
        name: string
        hash: string
        rasterKey?: string
        rasterHash?: string
      }
      site?: { logo?: boolean; accent?: boolean; at: string }
      savedAt?: string
    }>(),
    parentGroupId: uuid('parent_group_id').references((): AnyPgColumn => organisation.id),
    /**
     * The sales user who owns a client group: sales read all groups, edit their own (foundations
     * 16, point 7). On an adviser firm, its « Contact 1vest » (D3 v176 `BO-51-profil`), read by
     * the back office only; it gives no right.
     */
    ownerUserId: uuid('owner_user_id').references((): AnyPgColumn => appUser.id),
    /**
     * A client group's « Contact 1vest » as staff corrected it (D3 v226 `BO-32-groupe-etats`
     * 3): who the client's card names instead of the owner Salesforce gives, and who corrected
     * it, when. Null: the owner's own values (« Reprendre les valeurs de Salesforce »).
     */
    onevestContact: jsonb('onevest_contact').$type<{
      name: string
      position: string | null
      email: string
      phone: string | null
      by: string
      at: string
    }>(),
    salesforceId: text('salesforce_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('organisation_kind_idx').on(t.kind),
    check(
      'organisation_declared_regulated_status',
      sql`${t.declaredRegulatedStatus} IS NULL OR ${t.declaredRegulatedStatus} IN ('aif')`,
    ),
    check(
      'organisation_vat_regime',
      sql`${t.vatRegime} IS NULL OR ${t.vatRegime} IN ('standard', 'franchise')`,
    ),
    uniqueIndex('organisation_salesforce_id_key').on(t.salesforceId),
  ],
)

/** What subscriptions, positions, documents and investor files attach to. */
export const holder = app.table(
  'holder',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    type: holderType('type').notNull(),
    personId: uuid('person_id').references(() => person.id),
    organisationId: uuid('organisation_id').references(() => organisation.id),
    mifidCategory: mifidCategory('mifid_category').notNull().default('retail'),
    /** Retained by compliance in BO-42 (#889); null, the category stays what the file declared. */
    mifidClass: mifidClass('mifid_class'),
    channelOfOrigin: channel('channel_of_origin').notNull(),
    clientGroupId: uuid('client_group_id').references(() => organisation.id),
    adviserFirmId: uuid('adviser_firm_id').references(() => organisation.id),
    referentAdviserId: uuid('referent_adviser_id').references((): AnyPgColumn => appUser.id),
    /** Its household (« Foyer »), always one of its own firm (foundations 4.6). */
    householdId: uuid('household_id'),
    /**
     * « Montrer mes souscriptions directes à mon conseiller » (#253, D1 v189): the client's own
     * switch, off by default and off again when her firm changes. On, her firm reads her direct
     * orders, read only; off, it reads none of them.
     */
    directOrdersShown: boolean('direct_orders_shown').notNull().default(false),
    signatureRule: signatureRule('signature_rule').notNull().default('one_of_n'),
    /** Minor units: the amount up to which a delegated signatory signs alone (INV-64). */
    signatureLimit: bigint('signature_limit', { mode: 'number' }),
    /**
     * The justification of the signature rule (BO-42 « Justificatif de la règle », D3 v216): the
     * holder's document that sets it (statutes, a delegation of powers) and where in it (« article
     * 14 », « signée par Hugues Montclar »). Unset, the rule is the entity's own declaration. No
     * check ties the reference to the document: a document's deletion sets the id to null, and a
     * reference with no document is never read.
     */
    signatureRuleDocumentId: uuid('signature_rule_document_id').references(
      (): AnyPgColumn => document.id,
      { onDelete: 'set null' },
    ),
    signatureRuleReference: text('signature_rule_reference'),
    /**
     * The people the rule names (INV-64 « Règle de signature », D1 (suite) v31 point 14), among
     * those with the signatory role, as the entity's team chose them. Unset, the rule names every
     * signatory and is not the team's own (the register's, the seed's).
     */
    signatureRulePeople: uuid('signature_rule_people').array(),
    salesforceId: text('salesforce_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'holder_type_reference',
      sql`CASE ${t.type} WHEN 'person' THEN ${t.personId} IS NOT NULL AND ${t.organisationId} IS NULL WHEN 'legal_entity' THEN ${t.organisationId} IS NOT NULL AND ${t.personId} IS NULL ELSE FALSE END`,
    ),
    // A retained class and the category the rules read never disagree (#889).
    check(
      'holder_mifid_class_matches_category',
      sql`${t.mifidClass} IS NULL OR (${t.mifidCategory} = 'professional') = (${t.mifidClass} IN ('per_se_professional', 'elective_professional'))`,
    ),
    check(
      'holder_delegation_has_limit',
      sql`(${t.signatureRule} = 'delegation') = (${t.signatureLimit} IS NOT NULL)`,
    ),
    check(
      'holder_referent_needs_firm',
      sql`${t.referentAdviserId} IS NULL OR ${t.adviserFirmId} IS NOT NULL`,
    ),
    // A household is a firm's: a holder with no firm has none (the FK below is not checked on a
    // NULL firm).
    check(
      'holder_household_needs_firm',
      sql`${t.householdId} IS NULL OR ${t.adviserFirmId} IS NOT NULL`,
    ),
    // A holder joins only a household of its own firm; a change of firm (BO-85) leaves it.
    foreignKey({
      name: 'holder_household_firm_fk',
      columns: [t.householdId, t.adviserFirmId],
      foreignColumns: [household.id, household.adviserFirmId],
    }),
    index('holder_household_idx').on(t.householdId),
    index('holder_adviser_firm_idx').on(t.adviserFirmId),
    index('holder_client_group_idx').on(t.clientGroupId),
  ],
)

/** Who stands behind a holder of type `person`. */
export const holderParty = app.table(
  'holder_party',
  {
    id: id(),
    holderId: uuid('holder_id')
      .notNull()
      .references(() => holder.id),
    personId: uuid('person_id')
      .notNull()
      .references(() => person.id),
    role: holderPartyRole('role').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('holder_party_holder_person_role_key').on(t.holderId, t.personId, t.role)],
)

/** Someone who signs in. The session carries this identity only; rights come from the rows below. */
export const appUser = app.table(
  'user',
  {
    id: id(),
    /** The visitor whose request made it (PRD 50, 6.2): the display filter's key. */
    visitorId: visitorMark(),
    email: text('email').notNull(),
    /** Identity of the sign-in mechanism (foundations 4.1); set by the sign-in lot. */
    authSubject: text('auth_subject'),
    personId: uuid('person_id').references(() => person.id),
    audience: audience('audience').notNull(),
    locale: locale('locale').notNull().default('fr'),
    displayName: text('display_name').notNull(),
    disabledAt: at('disabled_at'),
    lastSignInAt: at('last_sign_in_at'),
    /** INV-04: when the investor accepted the retail-client notice, once (the owner, 2026-11-30). */
    noticeAcceptedAt: at('notice_accepted_at'),
    /** INV-103 « Apparence »: kept on the account, so it follows the person to another device. */
    appearance: text('appearance').notNull().default('auto'),
    /** INV-103 « Vue détaillée » of the portfolio. */
    detailedPortfolio: boolean('detailed_portfolio').notNull().default(false),
    /**
     * PAR-80 « Résumé quotidien par e-mail »: the hour, Paris time, of an adviser's summary on
     * each working day (7, 8, 12 or 18); null when switched off.
     */
    dailySummaryHour: integer('daily_summary_hour'),
    /**
     * PAR-80 « Coordonnées vues par vos clients »: the phone and the firm's address an adviser
     * shows on the clients' « Votre conseiller » card; null shows the sign-in address, no phone.
     */
    contactPhone: text('contact_phone'),
    contactEmail: text('contact_email'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('user_email_audience_key').on(sql`lower(${t.email})`, t.audience),
    uniqueIndex('user_auth_subject_key').on(t.authSubject),
    check('user_appearance', sql`${t.appearance} IN ('light', 'dark', 'auto')`),
    check('user_daily_summary_hour', sql`${t.dailySummaryHour} IN (7, 8, 12, 18)`),
  ],
)

/** Investor-side rights. A retail investor has a full grant on their own holder. */
export const accessGrant = app.table(
  'access_grant',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    scope: grantScope('scope').notNull(),
    clientGroupId: uuid('client_group_id').references(() => organisation.id),
    holderId: uuid('holder_id').references(() => holder.id),
    subscriptionId: uuid('subscription_id').references((): AnyPgColumn => subscription.id),
    role: grantRole('role').notNull(),
    startsAt: at('starts_at').notNull().defaultNow(),
    endsAt: at('ends_at'),
    grantedBy: uuid('granted_by').references(() => appUser.id),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'access_grant_scope_target',
      sql`CASE ${t.scope}
        WHEN 'client_group' THEN ${t.clientGroupId} IS NOT NULL AND ${t.holderId} IS NULL AND ${t.subscriptionId} IS NULL
        WHEN 'holder' THEN ${t.holderId} IS NOT NULL AND ${t.clientGroupId} IS NULL AND ${t.subscriptionId} IS NULL
        WHEN 'subscription' THEN ${t.subscriptionId} IS NOT NULL AND ${t.clientGroupId} IS NULL AND ${t.holderId} IS NULL
        ELSE FALSE END`,
    ),
    check(
      'access_grant_subscription_scope_roles',
      sql`${t.scope} <> 'subscription' OR ${t.role} IN ('viewer', 'preparer')`,
    ),
    index('access_grant_user_idx').on(t.userId),
  ],
)

/** Partner-side rights. */
export const firmMembership = app.table(
  'firm_membership',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    adviserFirmId: uuid('adviser_firm_id')
      .notNull()
      .references(() => organisation.id),
    role: firmRole('role').notNull(),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('firm_membership_user_firm_key').on(t.userId, t.adviserFirmId)],
)

/**
 * Back-office rights. A staff user can hold several roles. `second_approval` is BO-84's second
 * approval of a statement above the threshold, a right of one middle office account (D3 v167
 * `BO-90-modifier`, #675): meaningful on a `middle_office` row only.
 */
export const staffRole = app.table(
  'staff_role',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => appUser.id),
    role: staffRoleName('role').notNull(),
    secondApproval: boolean('second_approval').notNull().default(false),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('staff_role_user_role_key').on(t.userId, t.role),
    check(
      'staff_role_second_approval_middle_office',
      sql`NOT ${t.secondApproval} OR ${t.role} = 'middle_office'`,
    ),
  ],
)

/**
 * The ownership and control graph. From a person or an organisation, to an organisation, or to
 * a fund for `manages` (management company to fund).
 */
export const relationship = app.table(
  'relationship',
  {
    id: id(),
    fromPersonId: uuid('from_person_id').references(() => person.id),
    fromOrganisationId: uuid('from_organisation_id').references(() => organisation.id),
    toOrganisationId: uuid('to_organisation_id').references(() => organisation.id),
    toFundId: uuid('to_fund_id').references((): AnyPgColumn => fund.id),
    type: relationshipType('type').notNull(),
    /** Basis points: 2500 is 25 %. */
    percentageBp: integer('percentage_bp'),
    startsOn: date('starts_on'),
    endsOn: date('ends_on'),
    sourceDocumentId: uuid('source_document_id').references((): AnyPgColumn => document.id),
    /** The page of that document the team cited (INV-63); a reading's page is its proposal's. */
    sourcePage: integer('source_page'),
    status: relationshipStatus('status').notNull().default('proposed'),
    /**
     * Who proposed the link when it was not the entity's own declaration (BO-42 block 1, #889):
     * `reading`, the automatic reading of a document, which writes `proposed` only, never
     * `validated`; `staff`, compliance adding it in the review, validated at once; `client`, the
     * entity's team adding it in its space (INV-63), `declared`. Null: from the register, or
     * seeded.
     */
    proposedBy: text('proposed_by'),
    validatedBy: uuid('validated_by').references(() => appUser.id),
    validatedAt: at('validated_at'),
    /** The team's declaration (INV-63): who validated or added the link in its space, and when. */
    declaredBy: uuid('declared_by').references(() => appUser.id),
    declaredAt: at('declared_at'),
    /** The team's last change to a link it added or corrected (« modifié le … »). */
    modifiedAt: at('modified_at'),
    /** Compliance's refusal of a declaration (`to_correct`), with the reason the team reads. */
    refusedBy: uuid('refused_by').references(() => appUser.id),
    refusedAt: at('refused_at'),
    refusedReason: text('refused_reason'),
    /** The team set the link aside (a proposal discarded, its own link removed): restorable. */
    removedAt: at('removed_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      'relationship_one_from',
      sql`(${t.fromPersonId} IS NULL) <> (${t.fromOrganisationId} IS NULL)`,
    ),
    check('relationship_one_to', sql`(${t.toOrganisationId} IS NULL) <> (${t.toFundId} IS NULL)`),
    check(
      'relationship_manages_a_fund',
      sql`(${t.type} = 'manages') = (${t.toFundId} IS NOT NULL)`,
    ),
    check(
      'relationship_percentage_range',
      sql`${t.percentageBp} IS NULL OR (${t.percentageBp} >= 0 AND ${t.percentageBp} <= 10000)`,
    ),
    index('relationship_to_idx').on(t.toOrganisationId),
    check('relationship_source_page', sql`${t.sourcePage} IS NULL OR ${t.sourcePage} > 0`),
    // A declared link names who declared it and when; one refused, who, when and why (#721). The
    // status is read as text: a value added in this migration cannot be named in it as an enum.
    check(
      'relationship_declared',
      sql`${t.status}::text <> 'declared' OR (${t.declaredBy} IS NOT NULL AND ${t.declaredAt} IS NOT NULL)`,
    ),
    check(
      'relationship_to_correct',
      sql`${t.status}::text <> 'to_correct' OR (${t.refusedBy} IS NOT NULL AND ${t.refusedAt} IS NOT NULL AND ${t.refusedReason} IS NOT NULL)`,
    ),
    check(
      'relationship_proposed_by',
      sql`${t.proposedBy} IS NULL OR ${t.proposedBy} IN ('reading', 'staff', 'client')`,
    ),
  ],
)

/** One account per machine consumer, scoped by kind. */
export const serviceAccount = app.table(
  'service_account',
  {
    id: id(),
    kind: serviceKind('kind').notNull(),
    name: text('name').notNull(),
    keyHash: text('key_hash').notNull(),
    revokedAt: at('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('service_account_name_key').on(t.name)],
)

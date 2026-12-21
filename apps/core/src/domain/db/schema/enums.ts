import { app } from './_schema'

// Parties and access (foundations 4.1, 5.2)
export const organisationKind = app.enum('organisation_kind', [
  'client_group',
  'legal_entity',
  'adviser_firm',
  'management_company',
])
/**
 * A company client's kind, « Nature de la société » (investor PRD INV-60 `vehicle.kind`, D2 v101
 * PAR-22-societe), as PAR-21-foyer prints it under its name (« Holding patrimoniale », D2 v148).
 */
export const companyKind = app.enum('company_kind', [
  'operating_company',
  'family_holding',
  'listed',
  'regulated',
  'investment_fund',
  'association',
  'other',
])
export const holderType = app.enum('holder_type', ['person', 'legal_entity'])
export const mifidCategory = app.enum('mifid_category', ['retail', 'professional'])
/**
 * The category compliance retains in BO-42 « 5. Catégorie d'investisseur » (MiFID II, annex II):
 * a professional client per se, one treated as professional on request, or a retail client.
 * `mifid_category` stays what the rules read; it follows the class once retained (#889).
 */
export const mifidClass = app.enum('mifid_class', [
  'per_se_professional',
  'elective_professional',
  'retail',
])
export const channel = app.enum('channel', ['direct', 'advised', 'institutional'])
export const holderPartyRole = app.enum('holder_party_role', [
  'sole',
  'joint_holder',
  'usufructuary',
  'bare_owner',
  'legal_representative',
])
export const audience = app.enum('audience', ['investor', 'partner', 'backoffice'])
export const locale = app.enum('locale', ['fr', 'en'])
export const grantScope = app.enum('grant_scope', ['client_group', 'holder', 'subscription'])
export const grantRole = app.enum('grant_role', ['viewer', 'preparer', 'signatory', 'team_admin'])
export const firmRole = app.enum('firm_role', ['adviser', 'firm_admin'])
export const staffRoleName = app.enum('staff_role_name', [
  'sales',
  'middle_office',
  'compliance',
  'admin',
])
export const relationshipType = app.enum('relationship_type', [
  'owns_capital',
  'owns_voting_rights',
  'controls',
  'legal_representative',
  'authorised_signatory',
  'usufruct',
  'bare_ownership',
  'manages',
  'beneficial_owner',
])
/**
 * `declared`: validated or added by the entity's own team (INV-63), a declaration compliance
 * still decides (#721, 13/12). `to_correct`: a declaration compliance refused, back with the team.
 */
export const relationshipStatus = app.enum('relationship_status', [
  'proposed',
  'validated',
  'rejected',
  'declared',
  'to_correct',
])
export const signatureRule = app.enum('signature_rule', ['one_of_n', 'two_of_n', 'delegation'])
export const serviceKind = app.enum('service_kind', ['salesforce', 'scheduler', 'payment_bank'])

// Funds (foundations 4.2)
export const fundStatus = app.enum('fund_status', [
  'open',
  'closed',
  'pre_liquidation',
  'liquidation',
  'liquidated',
])
export const fundType = app.enum('fund_type', ['evergreen', 'closed_ended'])
/**
 * What a holding's printed weight is a share of: the fund's NAV (« % de la NAV »), the value of
 * its portfolio of companies (« % du portefeuille » of the FCPI), or the amount it invested in
 * them (QFC's « % du portefeuille », which its figures show to be a share of cost).
 */
export const holdingWeightBasis = app.enum('holding_weight_basis', [
  'nav',
  'portfolio_value',
  'portfolio_cost',
])
/**
 * A fund's asset class, the first word of its card (INV-30): « Private Equity », « Capital-
 * croissance », « Capital-innovation », « Dette privée », « Secondaire », « Immobilier ». From the asset class and
 * strategy its fund page publishes (issue 238).
 */
export const fundAssetClass = app.enum('fund_asset_class', [
  'private_equity',
  'growth',
  'venture',
  'private_debt',
  'secondaries',
  'real_estate',
])
/** How often a fund values its units, or opens a redemption window (issue 238). */
export const fundFrequency = app.enum('fund_frequency', [
  'weekly',
  'fortnightly',
  'monthly',
  'quarterly',
  'half_yearly',
])
/** The kinds of fee of a share class (INV-31, « Frais de la part »). */
export const feeKind = app.enum('fee_kind', [
  'entry',
  'management',
  'operating',
  'performance',
  'exit',
])
/**
 * What a fee is a share of: the amount subscribed (entry), the net assets (management,
 * operating), the yearly increase of the net assets or the performance above a hurdle
 * (performance), the amount redeemed (exit).
 */
export const feeBasis = app.enum('fee_basis', [
  'amount_subscribed',
  'net_assets',
  'net_asset_increase',
  'performance_above_hurdle',
  'amount_redeemed',
])
export const operationType = app.enum('operation_type', [
  'subscription',
  'distribution',
  'redemption',
  'capital_call',
  'transfer',
])
/**
 * How a transfer's units changed holder (BO-85, D3 v172 « Donation de … »): a gift, an
 * inheritance, or a sale between two holders.
 */
export const transferKind = app.enum('transfer_kind', ['donation', 'succession', 'sale'])

// Subscriptions (foundations 6.1, 6.2)
export const subscriptionStatus = app.enum('subscription_status', [
  // retail
  'draft',
  'awaiting_investor',
  'awaiting_adviser',
  'awaiting_signature',
  'under_review',
  'info_requested',
  'approved',
  'funded',
  'units_issued',
  // institutional
  'initiated',
  'invited',
  'vehicle_selected',
  'kyb_in_progress',
  'compliance_approved',
  'signed',
  'commitment_confirmed',
  // terminal
  'rejected',
  'cancelled',
])
export const ownerRole = app.enum('owner_role', [
  'initiator',
  'investor',
  'adviser',
  'sales',
  'middle_office',
  'compliance',
  'lp_contact',
  'lp_preparer',
  'lp_signatory',
  'request_addressee',
  'none',
])
export const holdingForm = app.enum('holding_form', ['pure_registered', 'administered_registered'])
export const signatureMethod = app.enum('signature_method', [
  'email_code',
  'face_id',
  'offline_paper',
])

// Investor file (foundations 4.3, 6.3, 8.4)
export const investorFileStatus = app.enum('investor_file_status', [
  'draft',
  'submitted',
  'in_review',
  'info_requested',
  'approved',
  'update_due',
  'restricted',
  'rejected',
])
export const vigilanceLevel = app.enum('vigilance_level', ['simplified', 'standard', 'enhanced'])
export const reviewRuleset = app.enum('review_ruleset', ['FR', 'LU'])
export const escalationState = app.enum('escalation_state', [
  'none',
  'investor_reminded',
  'adviser_notified',
  'operations_restricted',
  'compliance_review',
])
export const fileBlockKind = app.enum('file_block_kind', [
  'identity',
  'contact',
  'wealth_and_source_of_funds',
  'suitability',
  'tax_residence',
  'bank_details',
  'beneficial_owners',
  'pep_status',
])
export const fileBlockStatus = app.enum('file_block_status', [
  'up_to_date',
  'due_soon',
  'overdue',
  'pending_validation',
])
export const entrySource = app.enum('entry_source', [
  'holder',
  'adviser_on_behalf',
  'backoffice_from_email',
  'registry',
  'screening',
  // D3 BO-21-saisir-envoye: what reached the back office by post or by phone.
  'backoffice_from_post',
  'backoffice_from_phone',
])
export const requirementStatus = app.enum('requirement_status', [
  'requested',
  'received',
  'in_review',
  'rejected',
  'accepted',
  'expired',
  'waived',
  // INV-61 « Non applicable » (#721 point 28.3): the team asked 1vest to waive it.
  'waiver_requested',
])
export const suitabilityType = app.enum('suitability_type', [
  'appropriateness_test',
  'adviser_attestation',
])
export const suitabilityResult = app.enum('suitability_result', [
  'appropriate',
  'warning',
  'blocked',
  'attested',
])
export const screeningDecision = app.enum('screening_decision', ['pending', 'cleared', 'confirmed'])

// Payments (foundations 6.4, 9)
export const paymentStatus = app.enum('payment_status', [
  'expected',
  'received',
  'matched',
  'mismatch',
  'rejected',
  'refunded',
  'cancelled',
  // An outgoing payment once sent (a distribution, a redemption, a statement paid; issue #74).
  'sent',
])
export const paymentDirection = app.enum('payment_direction', ['incoming', 'outgoing'])
export const paymentMethod = app.enum('payment_method', ['transfer', 'direct_debit'])

// Documents (foundations 10)
/** `firm`: an adviser firm's own file (its invoice, its RIB, D2 PAR-53 and PAR-60), its head's only. */
export const documentClass = app.enum('document_class', ['generic', 'personal', 'kyc', 'firm'])
export const documentVisibility = app.enum('document_visibility', [
  'catalogue',
  'fund_holders',
  'holder',
  'staff_only',
])

// Work, trail, messages (foundations 4.3, 7, 12)
export const requestStatus = app.enum('request_status', ['open', 'answered', 'closed', 'cancelled'])
export const taskStatus = app.enum('task_status', ['open', 'done', 'cancelled'])
export const writeSource = app.enum('write_source', [
  'in_app',
  'email',
  'post',
  'phone',
  'import',
  'ai_proposal_accepted',
  'system',
  // A piece the adviser received outside the app (#183, PAR-33): handed at a meeting, or left by
  // the client at the firm; e-mail and post as above.
  'meeting',
  'dropped_off',
])
export const notificationChannel = app.enum('notification_channel', ['in_app', 'email', 'push'])
/** `kept`: an e-mail of a journey run, kept for the demonstration mailbox and never sent (PRD 50, 5). */
export const outboxStatus = app.enum('outbox_status', ['pending', 'sent', 'failed', 'held', 'kept'])
export const invitationKind = app.enum('invitation_kind', [
  'client_by_adviser',
  'lp_by_sales',
  'colleague_by_team_admin',
  // « Être mis en relation » (#253): a firm's adviser invites a client who has an account.
  'client_by_introduction',
  // PAR-60 « Inviter un conseiller »: a firm head invites an adviser or another firm head; the
  // account is born in the partner portal and the membership comes when the invitation is taken.
  'adviser_by_firm_head',
])
export const aiProposalStatus = app.enum('ai_proposal_status', ['proposed', 'accepted', 'rejected'])

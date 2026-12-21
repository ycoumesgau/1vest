// Default French values (brand guide: R10 for the banner, section 9 for the app names).
// Foundations section 2 puts the values in the CMS: a text collection in `core`, owed by lot 0,
// will be seeded from these files and read by the apps; until it exists the apps read these.

import { accountEraseFr } from './account-erase'
import { adviserMessagesFr } from './adviser-messages'
import { assemblyPapersFr } from './assembly-papers'
import { assistantFr } from './assistant'
import { assistantReportFr } from './assistant-report'
import { attestationFr } from './attestation'
import { attributionsFr } from './attributions'
import { auditFr } from './audit'
import { boFr } from './backoffice'
import { backofficeAccountFr } from './backoffice-account'
import { backofficeAgreementVersionFr } from './backoffice-agreement-version'
import { boApiDocsFr } from './backoffice-api-docs'
import { backofficeBeforeFr } from './backoffice-before'
import { boCategoryTeamFr } from './backoffice-category-team'
import { backofficeCeilingFr } from './backoffice-ceiling'
import { boClassReportFr } from './backoffice-class-report'
import { boClientGroupFr } from './backoffice-client-group'
import { complianceParamsFr } from './backoffice-compliance-params'
import { boDeclaredReportsFr } from './backoffice-declared-reports'
import { boDepositFr } from './backoffice-deposit'
import { emailedFr } from './backoffice-emailed'
import { boEntityOwnershipFr } from './backoffice-entity-ownership'
import { boEntityPowersFr } from './backoffice-entity-powers'
import { boEntityRecordFr } from './backoffice-entity-record'
import { boEntityReviewFr } from './backoffice-entity-review'
import { boEventsFr } from './backoffice-events'
import { boEventStatesFr } from './backoffice-events-states'
import { boEventsV156Fr } from './backoffice-events-v156'
import { backofficeFirmHistoryFr } from './backoffice-firm-history'
import { backofficeFirmRemunerationFr } from './backoffice-firm-remuneration'
import { backofficeFirmTabsFr } from './backoffice-firm-tabs'
import { backofficeFirmsFr } from './backoffice-firms'
import { boFundListFr } from './backoffice-fund-list'
import { boFundsFr } from './backoffice-funds'
import { boFundsWhoFr } from './backoffice-funds-who'
import { boInstitutionalSubscriptionFr } from './backoffice-institutional-subscription'
import { boIntegrationsFr } from './backoffice-integrations'
import { boLibraryFr } from './backoffice-library'
import { boLinkReportsFr } from './backoffice-link-reports'
import { boLpInvitationsFr } from './backoffice-lp-invitations'
import { orderSimulateFr } from './backoffice-order-simulate'
import { boOutgoingFr } from './backoffice-outgoing'
import { backofficePaperHeldFr } from './backoffice-paper-held'
import { boPersonReportsFr } from './backoffice-person-reports'
import { refusalParamsFr } from './backoffice-refusal-params'
import { boRegistersFr } from './backoffice-registers'
import { backofficeResidenceProofFr } from './backoffice-residence-proof'
import { boReviewsFr } from './backoffice-reviews'
import { backofficeRibReadFr } from './backoffice-rib-read'
import { backofficeRiskFr } from './backoffice-risk'
import { boScreeningFr } from './backoffice-screening'
import { boSearchFr } from './backoffice-search'
import { boSteeringFr } from './backoffice-steering'
import { backofficeUpdateFr } from './backoffice-update'
import { backofficeVotesFr } from './backoffice-votes'
import { backofficeWaiverFr } from './backoffice-waiver'
import { boWithdrawFr } from './backoffice-withdraw'
import { bankAccountFr } from './bank-account'
import { calendarFeedFr } from './calendar-feed'
import { calendarWindowFr } from './calendar-window'
import { captureFr } from './capture'
import { chatTurnFr } from './chat-turn'
import { clientMessagesFr } from './client-messages'
import { cmsConnectorFr } from './cms-connector'
import { companyReviewFr } from './company-review'
import { contactFr } from './contact'
import { copilotFr } from './copilot'
import { demoJourneyGroupFr } from './demo-journey-group'
import { demoJourneyJ7Fr } from './demo-journey-j7'
import { demoJourneyStepsFr } from './demo-journey-steps'
import { demoJourneysFr } from './demo-journeys'
import { demoKidFr } from './demo-kid'
import { demoProfileFreeFr } from './demo-profile-free'
import { demoResetFr } from './demo-reset'
import { enterFr } from './enter'
import { enterIdentityFr } from './enter-identity'
import { enterPieceFr } from './enter-piece'
import { entityMessagesFr } from './entity-messages'
import { formFr } from './form'
import { fundDocumentFr } from './fund-document'
import { historyFr } from './history'
import { holdingsFr } from './holdings'
import { holdingsImportFr } from './holdings-import'
import { investorFr } from './investor'
import { investorAccessFr } from './investor-access'
import { investorAdviserFr } from './investor-adviser'
import { investorAmountFr } from './investor-amount'
import { investorBeforeFr } from './investor-before'
import { investorCalendarFr } from './investor-calendar'
import { investorCatalogueFr } from './investor-catalogue'
import { invCategoryDecidedFr } from './investor-category-decided'
import { investorCommitmentFr } from './investor-commitment'
import { investorCompanyFileFr } from './investor-company-file'
import { investorConfirmFr } from './investor-confirm'
import { investorContactFr } from './investor-contact'
import { investorDocumentsFr } from './investor-documents'
import { investorDossierFr } from './investor-dossier'
import { investorDossierHeldFr } from './investor-dossier-held'
import { investorDraftFr } from './investor-draft'
import { investorEmailedFr } from './investor-emailed'
import { investorEnteredFr } from './investor-entered'
import { investorEntitiesFr } from './investor-entities'
import { investorEntityFileFr } from './investor-entity-file'
import { investorEntityFundsFr } from './investor-entity-funds'
import { investorEntityFundsPageFr } from './investor-entity-funds-page'
import { investorEntityIdentityFr } from './investor-entity-identity'
import { investorEntityNatureFr } from './investor-entity-nature'
import { investorEntityOwnershipFr } from './investor-entity-ownership'
import { investorEntityPeopleFr } from './investor-entity-people'
import { investorEntitySectionFr } from './investor-entity-section'
import { investorEntitySpaceFr } from './investor-entity-space'
import { investorEntityTaxFr } from './investor-entity-tax'
import { investorEntityTaxInviteFr } from './investor-entity-tax-invite'
import { investorEntityTaxPageFr } from './investor-entity-tax-page'
import { investorEntityUpdateEditFr } from './investor-entity-update-edit'
import { investorFaceIdFr } from './investor-face-id'
import { investorFileFr } from './investor-file'
import { investorFileAsksFr } from './investor-file-asks'
import { investorFileReadingFr } from './investor-file-reading'
import { investorFileRefusedFr } from './investor-file-refused'
import { investorFirmInvitationFr } from './investor-firm-invitation'
import { investorFundFr } from './investor-fund'
import { investorGroupFr } from './investor-group'
import { investorHelpFr } from './investor-help'
import { investorLexiconFr } from './investor-lexicon'
import { investorLinkReportFr } from './investor-link-report'
import { investorLpAnswerFr } from './investor-lp-answer'
import { investorLpHomeFr } from './investor-lp-home'
import { investorOperationsFr } from './investor-operations'
import { investorOwnershipAnswersFr } from './investor-ownership-answers'
import { investorPersonReportsFr } from './investor-person-reports'
import { investorProfileFr } from './investor-profile'
import { investorSecurityFr } from './investor-security'
import { investorSignaturesFr } from './investor-signatures'
import { investorSustainabilityFr } from './investor-sustainability'
import { investorTaxEditFr } from './investor-tax-edit'
import { investorTeamFr } from './investor-team'
import { investorTestFr } from './investor-test'
import { investorTunnelFr } from './investor-tunnel'
import { investorUpdateFr } from './investor-update'
import { investorUpdateOpenFr } from './investor-update-open'
import { investorUploadCapFr } from './investor-upload-cap'
import { investorVehicleSearchFr } from './investor-vehicle-search'
import { investorVotesFr } from './investor-votes'
import { legalFr } from './legal'
import { mailsFr } from './mails'
import { meetingPackFr } from './meeting-pack'
import { meetingPackPageFr } from './meeting-pack-page'
import { minimumInUnitsFr } from './minimum-in-units'
import { mobileFr } from './mobile'
import { navPendingFr } from './nav-pending'
import { offpathFr } from './offpath'
import { operationsFr } from './operations'
import { paperFr } from './paper'
import { parametersFr } from './parameters'
import { partnerFr } from './partner'
import { partnerAccountFr } from './partner-account'
import { partnerAgendaFr } from './partner-agenda'
import { partnerAgreementPdfFr } from './partner-agreement-pdf'
import { partnerAidCompanyFr } from './partner-aid-company'
import { partnerAidIdentityFr } from './partner-aid-identity'
import { partnerAidKbisFr } from './partner-aid-kbis'
import { partnerAidResidenceFr } from './partner-aid-residence'
import { partnerBeforeFr } from './partner-before'
import { partnerBrandFr } from './partner-brand'
import { partnerBrandLightFr } from './partner-brand-light'
import { partnerCompanyFr } from './partner-company'
import { partnerCompanyEditFr } from './partner-company-edit'
import { partnerCompanyReportsFr } from './partner-company-reports'
import { partnerDirectFr } from './partner-direct'
import { partnerDocumentsFr } from './partner-documents'
import { partnerEvidenceFr } from './partner-evidence'
import { partnerFeesToldFr } from './partner-fees-told'
import { partnerFileFr } from './partner-file'
import { partnerFileReadingFr } from './partner-file-reading'
import { partnerFileRefusedFr } from './partner-file-refused'
import { partnerFirmFr } from './partner-firm'
import { partnerFirmDocumentsFr } from './partner-firm-documents'
import { partnerFundFr } from './partner-fund'
import { partnerHelpFr } from './partner-help'
import { householdFr } from './partner-household'
import { partnerJoinFr } from './partner-join'
import { partnerJourneyCompanyFr } from './partner-journey-company'
import { partnerLiquidationFr } from './partner-liquidation'
import { partnerPaperFr } from './partner-paper'
import { partnerPayFr } from './partner-pay'
import { partnerPrefillFr } from './partner-prefill'
import { refusalsFr } from './partner-refusals'
import { partnerRelationFr } from './partner-relation'
import { investorFirmPayFr, partnerRemunerationShownFr } from './partner-remuneration-shown'
import { partnerStartFromFr } from './partner-start-from'
import { partnerUpdatesFr } from './partner-updates'
import { portalFr } from './portal'
import { portfolioStatementFr } from './portfolio-statement'
import { pushFr } from './push'
import { readyViewsFr } from './ready-views'
import { receivedLineFr } from './received-line'
import { recordsFr } from './records'
import { redemptionBackofficeFr } from './redemption-backoffice'
import { redemptionInvestorFr } from './redemption-investor'
import { redemptionJourneyFr } from './redemption-journey'
import { redemptionNoticesFr } from './redemption-notices'
import { redemptionPartnerFr } from './redemption-partner'
import { registryFr } from './registry'
import { relationsFr } from './relations'
import { resizeFr } from './resize'
import { retrocessionRunFr } from './retrocession-run'
import { retrocessionsFr } from './retrocessions'
import { ribFr } from './rib'
import { screeningListsFr } from './screening-lists'
import { signInHelpFr } from './sign-in-help'
import { simulatedFundDocumentsFr } from './simulated-fund-documents'
import { simulatedFundTermsFr } from './simulated-fund-terms'
import { spotCheckFr } from './spot-check'
import { staffAdminFr } from './staff-admin'
import { statementFr } from './statement'
import { subscribersFr } from './subscribers'
import { subscriptionNoticeFr } from './subscription-notice'
import { threadsFr } from './threads'
import { uiFr } from './ui'
import { uiAssistantFr } from './ui-assistant'
import { uiCrmfeedFr } from './ui-crmfeed'
import { uiDocPanelFr } from './ui-docpanel'
import { uiEntryFr } from './ui-entry'
import { uiFieldsRequiredFr } from './ui-fields-required'
import { uiGuideFr } from './ui-guide'
import { uiIdentityFr } from './ui-identity'
import { uiMonthFr } from './ui-month'
import { uiPhoneFr } from './ui-phone'
import { uiRefusalFr } from './ui-refusal'
import { videoAssistantFr } from './video-assistant'
import { videoCallFr } from './video-call'
import { viewPdfFr } from './view-pdf'

export const fr = {
  'demo.banner':
    'Démonstration. Données fictives, aucune opération réelle. 1vest est une société fictive.',
  'app.investor.name': 'Espace investisseurs',
  'app.partner.name': 'Espace partenaires',
  'app.backoffice.name': 'Back-office',
  // BO-94's checkpoints (D3 design, « Points de reprise »).
  'demo.checkpoint.retail_to_check': 'Souscription de particulier à contrôler',
  'demo.checkpoint.retail_to_check.description':
    'Une souscription signée, dans le statut « À contrôler ». Les deux validations restent à faire : dossier investisseur et souscription.',
  'demo.checkpoint.retail_funded': 'Fonds reçus, prête pour la centralisation',
  'demo.checkpoint.retail_funded.description':
    'La même souscription, les deux validations faites et le paiement rapproché. Elle est dans le statut « À centraliser ».',
  'demo.checkpoint.institutional_in_progress': 'Dossier institutionnel en cours',
  'demo.checkpoint.institutional_in_progress.description':
    'Le dossier d’une entité en cours de revue, avec son graphe de détention proposé et à valider.',
  // The sign-in e-mail (E1), defaults of the CMS's templates (brand guide 6.1: the request is
  // named with its date and device, the code is offered beside the link, R12 and R10 close it).
  'email.sign_in.investor.subject': 'Votre lien de connexion à l’espace investisseur',
  'email.sign_in.investor.body':
    'Vous venez de demander à vous connecter à l’espace investisseur, le {{date}} à {{time}} (appareil : {{device}}). Ce lien est valable {{validMinutes}} minutes et ne fonctionne qu’une fois.\n\nSi vous préférez ne pas cliquer, ouvrez l’espace investisseur vous-même et saisissez ce code\u00a0:\n\n{{code}}',
  'email.sign_in.partner.subject': 'Votre lien de connexion à l’espace partenaires',
  'email.sign_in.partner.body':
    'Vous venez de demander à vous connecter à l’espace partenaires, le {{date}} à {{time}} (appareil : {{device}}). Ce lien est valable {{validMinutes}} minutes et ne fonctionne qu’une fois.\n\nSi vous préférez ne pas cliquer, ouvrez l’espace partenaires vous-même et saisissez ce code\u00a0:\n\n{{code}}',
  'email.sign_in.backoffice.subject': 'Votre lien de connexion au back-office',
  'email.sign_in.backoffice.body':
    'Vous venez de demander à vous connecter au back-office, le {{date}} à {{time}} (appareil : {{device}}). Ce lien est valable {{validMinutes}} minutes et ne fonctionne qu’une fois.\n\nSi vous préférez ne pas cliquer, ouvrez le back-office vous-même et saisissez ce code\u00a0:\n\n{{code}}',
  'email.sign_in.action': 'Me connecter',
  'email.footer':
    'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.\n\n1vest ne vous demandera jamais vos coordonnées bancaires ou vos identifiants par e-mail ou par téléphone. Les adresses de nos collaborateurs se terminent exclusivement par @1vest.app. Cet e-mail part de demo@1vest.app, l’adresse de la démonstration.\n\nDémonstration. Données fictives, aucune opération réelle. 1vest est une société fictive.',
  'email.device_unknown': 'non identifié',
  // The notices' e-mails (foundations 12, E1 for N15 and E5 to E9) and the sender of each app
  // (brand guide 6.2, with « Démo » in the name, foundations 12). Nothing confidential: no
  // amount, holding, fund or document name (brand guide 6.1, rule 6).
  'email.sender.investor': '1vest · Espace investisseurs · Démo',
  'email.sender.partner': '1vest · Espace partenaires · Démo',
  'email.sender.backoffice': '1vest · Back-office · Démo',
  'email.signature.investor': 'L’équipe 1vest',
  'email.signature.partner': 'L’équipe 1vest',
  'email.signature.backoffice': 'Le back-office de la démonstration',
  'email.signature.institutional': 'L’équipe Investor Relations',
  'email.notice.E6.partner.subject': 'Une opération d’un de vos clients a changé de statut',
  'email.notice.E6.partner.body':
    'Le statut d’une opération d’un de vos clients a changé. Ouvrez votre espace pour voir le détail.',
  'email.notice.E8.partner.subject': 'Le dossier d’un de vos clients doit être mis à jour',
  'email.notice.E8.partner.body':
    'Des informations du dossier d’un de vos clients doivent être vérifiées ou mises à jour. Ouvrez votre espace pour les voir.',
  // The demo mailbox's labels (build plan 9): its own names, in French in both catalogues.
  'email.label.persona': 'Persona / ',
  'email.sign_in_help.subject': 'Aide à la connexion : un message',
  'email.sign_in_help.lead':
    'Message envoyé depuis « Aide à la connexion » de {{portal}}, le {{date}} à {{time}}.',
  'email.sign_in_help.from': 'Adresse saisie : {{from}}. Aucune réponse ne lui est envoyée.',
  'email.sign_in_help.portal.investor': 'l’espace investisseur',
  'email.sign_in_help.portal.partner': 'l’espace partenaires',
  'email.sign_in_help.portal.backoffice': 'le back-office',
  'email.label.app.investor': 'App / investisseur',
  'email.label.app.partner': 'App / partenaire',
  'email.label.app.backoffice': 'App / back-office',
  'email.notice.E1.subject': 'Une activité de sécurité sur votre compte',
  'email.notice.E1.body':
    'Une connexion depuis un nouvel appareil, ou un changement de compte bancaire ou de droits, vient d’avoir lieu sur votre compte. Si vous n’en êtes pas à l’origine, prévenez votre interlocuteur habituel.',
  'email.notice.E5.subject': 'Une action vous attend dans votre espace',
  'email.notice.E5.body':
    'Une démarche vous attend dans votre espace : une souscription, une signature ou une demande dont vous êtes désormais le responsable. Le détail est visible une fois connecté.',
  'email.notice.E6.subject': 'Une de vos opérations a changé de statut',
  'email.notice.E6.body':
    'Le statut d’une de vos opérations a changé. Ouvrez votre espace pour voir le détail.',
  'email.notice.E7.subject': 'Un nouveau document est disponible',
  'email.notice.E7.body': 'Un nouveau document est disponible dans votre espace.',
  'email.notice.E8.subject': 'Votre dossier doit être mis à jour',
  'email.notice.E8.body':
    'Des informations de votre dossier doivent être vérifiées ou mises à jour. Ouvrez votre espace pour les voir.',
  'email.notice.E9.subject': 'Rappel : une action vous attend',
  'email.notice.E9.body':
    'Une action attendue de votre part n’est pas encore faite. Ouvrez votre espace pour la reprendre.',
  'email.notice.E10.subject': 'Du nouveau sur l’un de vos placements',
  'email.notice.E10.body':
    'Une échéance de l’un de vos fonds, appel de fonds, distribution ou assemblée, vient d’être annoncée, confirmée ou annulée, ou l’une de vos demandes de rachat a avancé. Ouvrez votre espace pour voir le détail.',
  'email.notice.E10.partner.subject': 'Du nouveau sur un placement d’un de vos clients',
  'email.notice.E10.partner.body':
    'Une échéance d’un fonds détenu par l’un de vos clients vient d’être annoncée, confirmée ou annulée, ou une demande de rachat d’un de vos clients a avancé. Ouvrez votre espace pour voir le détail.',
  'email.notice.action': 'Ouvrir mon espace',
  'email.notice.own_way':
    'Vous pouvez aussi ouvrir votre espace vous-même, sans ce lien : la connexion se fait toujours par un code envoyé à votre adresse.',
  'email.invitation.E2.subject': 'Votre conseiller vous invite à ouvrir votre espace',
  'email.invitation.E2.body':
    'Votre conseiller vient de vous inviter, le {{date}} à {{time}}, à ouvrir votre espace investisseur pour préparer votre souscription.\n\nLe lien ci-dessous est valable {{days}} jours. Un code vous sera envoyé à cette adresse pour confirmer qu’il s’agit bien de vous.',
  'email.invitation.E2.action': 'Ouvrir mon invitation',
  'email.invitation.E3.subject': 'Vous êtes invité à souscrire',
  'email.invitation.E3.body':
    'Votre interlocuteur chez 1vest vient de vous inviter, le {{date}} à {{time}}, à compléter une souscription pour votre organisation. Vous pourrez la compléter vous-même ou la confier à un collègue ou à un conseiller externe.\n\nLe lien ci-dessous est valable {{days}} jours. Un code vous sera envoyé à cette adresse pour confirmer qu’il s’agit bien de vous.',
  'email.invitation.E3.action': 'Ouvrir mon invitation',
  'email.invitation.E4.subject': 'Vous êtes invité à rejoindre une équipe',
  'email.invitation.E4.body':
    'Un membre de votre organisation vient de vous inviter, le {{date}} à {{time}}, à rejoindre son espace investisseur.\n\nLe lien ci-dessous est valable {{days}} jours. Un code vous sera envoyé à cette adresse pour confirmer qu’il s’agit bien de vous.',
  'email.invitation.E4.action': 'Ouvrir mon invitation',
  // #1152: E4 to the legal representative the tax form is sent to; it names the entity, never an
  // answer, an amount or an attachment (foundations 12). The log reads the subject without it.
  'email.invitation.E4.signatory.subject': 'Une signature vous est demandée pour {{entity}}',
  'email.invitation.E4.signatory.log': 'Une signature demandée à un représentant légal',
  'email.invitation.E4.signatory.body':
    'Un membre de votre organisation vous demande, le {{date}} à {{time}}, de signer l’auto-certification fiscale de {{entity}}, comme représentant légal.\n\nLe lien ci-dessous est valable {{days}} jours. Un code vous sera envoyé à cette adresse pour confirmer qu’il s’agit bien de vous, puis vous lirez le formulaire avant de le signer.',
  'email.invitation.E4.signatory.action': 'Ouvrir le formulaire',
  // PAR-60: a firm head invites an adviser to the firm's partner space (E4 of the partner portal,
  // D2 v145 state 2 c, « X, dirigeante d'Y » written « X, qui dirige Y »: the e-mail reads the head's name, not a civility, and « de » or « d' » before a firm's name varies): names, never an amount or a client. The log reads the subject without them.
  'email.invitation.E4.partner.subject': '{{inviter}} vous invite dans l’espace partenaires',
  'email.invitation.E4.partner.log': 'Invitation d’un conseiller dans l’espace partenaires',
  'email.invitation.E4.partner.greeting': 'Bonjour {{invitee}},',
  'email.invitation.E4.partner.body':
    '{{inviter}}, qui dirige {{firm}}, vous invite à rejoindre l’espace partenaires de 1vest comme {{role}} du cabinet.',
  'email.invitation.E4.partner.role.adviser': 'conseiller',
  'email.invitation.E4.partner.role.firm_admin': 'dirigeant',
  'email.invitation.E4.partner.action': 'Accepter l’invitation',
  'email.invitation.E4.partner.small':
    'Vous vous connecterez avec un code envoyé à cette adresse. Si vous ne connaissez pas ce cabinet, ignorez cet e-mail : aucun compte ne sera créé.',
  'email.invitation.E4.partner.sent':
    'Invitation envoyée le {{date}} à {{time}}. Le lien est valable {{days}} jours.',
  'email.notice.footer':
    '1vest ne vous demandera jamais vos coordonnées bancaires ou vos identifiants par e-mail ou par téléphone. Les adresses de nos collaborateurs se terminent exclusivement par @1vest.app. Cet e-mail part de demo@1vest.app, l’adresse de la démonstration.\n\nDémonstration. Données fictives, aucune opération réelle. 1vest est une société fictive.',
  // « Être mis en relation » (#253): to the client, when an adviser is proposed (the message is
  // sales's own) and when her request is closed; neither a reason, an amount nor a fund name.
  'email.introduction.proposed.subject': 'Votre demande de mise en relation avec un conseiller',
  'email.introduction.closed.subject': 'Votre demande de mise en relation',
  'email.introduction.closed.body':
    'Bonjour {{firstName}},\n\nNous avons clos votre demande de mise en relation avec un conseiller. Si vous le souhaitez, vous pouvez en faire une nouvelle depuis votre espace.',
  // The status of a subscription as each audience reads it (foundations 7.1 and 7.2).
  'status.investor.draft': 'Brouillon',
  'status.investor.awaiting_investor': 'À compléter',
  'status.investor.awaiting_adviser': 'Votre conseiller vérifie votre dossier',
  'status.investor.awaiting_signature': 'À signer',
  'status.investor.under_review': 'Nos équipes vérifient votre dossier',
  'status.investor.info_requested': 'Un élément vous est demandé',
  'status.investor.approved': 'Validée, en attente de votre règlement',
  'status.investor.funded': 'Fonds reçus, parts émises à la prochaine date de prise en compte',
  'status.investor.units_issued': 'Parts émises',
  'status.investor.rejected': 'Refusée',
  'status.investor.cancelled': 'Annulée',
  'status.investor.invited': 'Entité à choisir',
  'status.investor.vehicle_selected': 'Constituez le dossier de l’entité',
  'status.investor.kyb_in_progress': 'Dossier en cours',
  'status.investor.compliance_approved': 'À signer',
  'status.investor.signed': 'Signée, en attente d’acceptation',
  'status.investor.commitment_confirmed': 'Engagement confirmé',
  'status.partner.draft': 'Brouillon',
  'status.partner.awaiting_investor': 'En attente du client',
  'status.partner.awaiting_adviser': 'À valider',
  'status.partner.awaiting_signature': 'En attente de signature',
  'status.partner.under_review': 'En contrôle chez 1vest',
  'status.partner.info_requested': 'Élément demandé',
  'status.partner.approved': 'Validée, en attente des fonds',
  'status.partner.funded': 'Fonds reçus',
  'status.partner.units_issued': 'Parts émises',
  'status.partner.rejected': 'Refusée',
  'status.partner.cancelled': 'Annulée',
  'status.backoffice.draft': 'Brouillon',
  'status.backoffice.awaiting_investor': 'En attente du client',
  'status.backoffice.awaiting_adviser': 'En attente du conseiller',
  'status.backoffice.awaiting_signature': 'En attente de signature',
  'status.backoffice.under_review': 'À contrôler',
  'status.backoffice.info_requested': 'En attente d’un élément',
  'status.backoffice.approved': 'En attente des fonds',
  'status.backoffice.funded': 'À centraliser',
  'status.backoffice.units_issued': 'Terminée',
  'status.backoffice.rejected': 'Refusée',
  'status.backoffice.cancelled': 'Annulée',
  'status.backoffice.initiated': 'À inviter',
  'status.backoffice.invited': 'Invitation envoyée',
  'status.backoffice.lp_started': 'Lancée par le client',
  'status.backoffice.vehicle_selected': 'Véhicule choisi',
  'status.backoffice.kyb_in_progress': 'Dossier en cours',
  'status.backoffice.compliance_approved': 'En attente de signature',
  'status.backoffice.signed': 'À accepter',
  'status.backoffice.commitment_confirmed': 'Confirmée',
  'register.file': 'registre',
  'register.firm_file': 'historique',
  'register.sheet.entries': 'Registre',
  'register.sheet.integrity': 'Intégrité',
  'register.column.seq': 'N°',
  'register.column.occurred_at': 'Date (UTC)',
  'register.column.actor': 'Auteur',
  'register.column.on_behalf_of': 'Pour le compte de',
  'register.column.source': 'Origine',
  'register.column.subject': 'Objet',
  'register.column.action': 'Action',
  'register.column.before': 'Avant',
  'register.column.after': 'Après',
  'register.column.reason': 'Motif',
  'register.column.prev_hash': 'Empreinte précédente',
  'register.column.hash': 'Empreinte',
  'register.column.content': 'Contenu chaîné',
  'register.integrity.method': 'Méthode',
  'register.integrity.method_text':
    "Empreinte d'une ligne = SHA-256 de son contenu chaîné (UTF-8), écrite en hexadécimal. Le contenu chaîné reprend l'empreinte de la ligne précédente ; celle de la première ligne est faite de 64 zéros. Un contenu trop long pour une cellule continue dans les cellules suivantes de la ligne ; une colonne de lecture trop longue est coupée et finit par « … ».",
  'register.integrity.entries': 'Nombre de lignes',
  'register.integrity.last_seq': 'Dernier numéro',
  'register.integrity.last_hash': 'Dernière empreinte',
  'register.integrity.entries.register': 'Lignes du registre',
  'register.integrity.last_seq.register': 'Dernier numéro du registre',
  'register.integrity.last_hash.register': 'Dernière empreinte du registre',
  'register.integrity.verified_at': 'Vérifiée le (UTC)',
  'register.integrity.result': 'Résultat',
  'register.integrity.intact': 'Chaîne intacte',
  'register.integrity.broken': 'Chaîne rompue au numéro',
  'register.integrity.kind.gap': 'numéro manquant',
  'register.integrity.kind.link': 'empreinte précédente différente',
  'register.integrity.kind.content': 'contenu modifié',
  'register.integrity.kind.opening': 'première ligne qui ne nomme pas la chaîne archivée',
  'register.integrity.kind.witness': "empreinte d'un export antérieur différente",
  'register.integrity.whole': 'Étendue',
  'register.integrity.firm_text':
    'Toutes les lignes du cabinet que vous lisez, depuis son ouverture, quels que soient les filtres de l’écran : sans accès à la rémunération, ses relevés et ses attestations n’y sont pas. Les lignes du cabinet ne se suivent pas dans le registre : les numéros ont des trous, et seul l’export du journal d’audit entier prouve qu’il ne manque rien. La chaîne entière a été vérifiée à l’export, qui s’inscrit lui-même au registre.',
  'register.integrity.whole_text':
    'Le registre entier, sans filtre. La dernière ligne est cet export lui-même : gardez sa dernière empreinte : un export suivant de la même chaîne doit la porter au même numéro. Une réinitialisation de la démo ouvre une nouvelle chaîne, qui repart au n° 1 et nomme la précédente.',
  ...uiFr,
  ...uiMonthFr,
  ...uiDocPanelFr,
  ...uiIdentityFr,
  ...uiPhoneFr,
  ...uiGuideFr,
  ...uiCrmfeedFr,
  ...uiRefusalFr,
  ...demoJourneysFr,
  ...uiEntryFr,
  ...demoJourneyStepsFr,
  ...demoProfileFreeFr,
  ...navPendingFr,
  ...chatTurnFr,
  ...resizeFr,
  ...uiAssistantFr,
  ...readyViewsFr,
  ...legalFr,
  ...portalFr,
  ...partnerFr,
  ...partnerFileFr,
  ...partnerRelationFr,
  ...partnerUpdatesFr,
  ...adviserMessagesFr,
  ...entityMessagesFr,
  ...clientMessagesFr,
  ...partnerAidIdentityFr,
  ...partnerAidCompanyFr,
  ...partnerAidKbisFr,
  ...investorCompanyFileFr,
  ...partnerAidResidenceFr,
  ...partnerDirectFr,
  ...investorFr,
  ...investorAccessFr,
  ...investorFileFr,
  ...investorFileReadingFr,
  ...investorTestFr,
  ...investorSustainabilityFr,
  ...investorContactFr,
  ...investorFaceIdFr,
  ...investorCatalogueFr,
  ...investorConfirmFr,
  ...partnerEvidenceFr,
  ...partnerFileReadingFr,
  ...backofficeRibReadFr,
  ...partnerFundFr,
  ...partnerBeforeFr,
  ...partnerCompanyFr,
  ...partnerJourneyCompanyFr,
  ...partnerCompanyEditFr,
  ...partnerRemunerationShownFr,
  ...investorFirmPayFr,
  ...backofficeBeforeFr,
  ...investorBeforeFr,
  ...partnerLiquidationFr,
  ...partnerDocumentsFr,
  ...partnerFirmDocumentsFr,
  ...partnerAgreementPdfFr,
  ...partnerJoinFr,
  ...partnerAccountFr,
  ...partnerBrandFr,
  ...partnerFirmFr,
  ...partnerHelpFr,
  ...partnerPayFr,
  ...partnerPaperFr,
  ...partnerPrefillFr,
  ...investorFundFr,
  ...investorAmountFr,
  ...investorDraftFr,
  ...assistantFr,
  ...copilotFr,
  ...meetingPackFr,
  ...meetingPackPageFr,
  ...holdingsFr,
  ...holdingsImportFr,
  ...investorOperationsFr,
  ...investorDossierFr,
  ...investorDossierHeldFr,
  ...investorFileRefusedFr,
  ...investorUploadCapFr,
  ...signInHelpFr,
  ...partnerFeesToldFr,
  ...partnerStartFromFr,
  ...partnerBrandLightFr,
  ...backofficeAccountFr,
  ...uiFieldsRequiredFr,
  ...investorLpAnswerFr,
  ...backofficePaperHeldFr,
  ...backofficeWaiverFr,
  ...partnerFileRefusedFr,
  ...investorFileAsksFr,
  ...investorEmailedFr,
  ...investorUpdateOpenFr,
  ...investorEnteredFr,
  ...investorProfileFr,
  ...investorHelpFr,
  ...investorLpHomeFr,
  ...investorVehicleSearchFr,
  ...investorUpdateFr,
  ...investorTaxEditFr,
  ...investorCalendarFr,
  ...calendarFeedFr,
  ...calendarWindowFr,
  ...demoKidFr,
  ...fundDocumentFr,
  ...simulatedFundDocumentsFr,
  ...simulatedFundTermsFr,
  ...redemptionNoticesFr,
  ...redemptionInvestorFr,
  ...subscriptionNoticeFr,
  ...redemptionPartnerFr,
  ...redemptionBackofficeFr,
  ...redemptionJourneyFr,
  ...demoResetFr,
  ...demoJourneyGroupFr,
  ...demoJourneyJ7Fr,
  ...partnerAgendaFr,
  ...investorAdviserFr,
  ...investorFirmInvitationFr,
  ...investorSecurityFr,
  ...accountEraseFr,
  ...assistantReportFr,
  ...investorDocumentsFr,
  ...investorLexiconFr,
  ...mobileFr,
  ...captureFr,
  ...statementFr,
  ...operationsFr,
  ...investorGroupFr,
  ...investorTeamFr,
  ...investorEntitiesFr,
  ...investorVotesFr,
  ...backofficeVotesFr,
  ...assemblyPapersFr,
  ...investorTunnelFr,
  ...investorEntityFileFr,
  ...investorEntityIdentityFr,
  ...investorEntityNatureFr,
  ...investorEntityTaxFr,
  ...companyReviewFr,
  ...partnerCompanyReportsFr,
  ...investorEntityFundsFr,
  ...investorEntityFundsPageFr,
  ...investorEntityOwnershipFr,
  ...investorLinkReportFr,
  ...investorOwnershipAnswersFr,
  ...investorEntityTaxPageFr,
  ...investorEntityTaxInviteFr,
  ...investorEntitySectionFr,
  ...investorEntitySpaceFr,
  ...investorEntityUpdateEditFr,
  ...investorEntityPeopleFr,
  ...investorPersonReportsFr,
  ...investorCommitmentFr,
  ...investorSignaturesFr,
  ...viewPdfFr,
  ...bankAccountFr,
  ...attestationFr,
  ...householdFr,
  ...refusalsFr,
  ...boFr,
  ...boOutgoingFr,
  ...boFundsFr,
  ...boFundsWhoFr,
  ...backofficeCeilingFr,
  ...boFundListFr,
  ...boSearchFr,
  ...boLibraryFr,
  ...boDepositFr,
  ...boWithdrawFr,
  ...boClassReportFr,
  ...boReviewsFr,
  ...boScreeningFr,
  ...boRegistersFr,
  ...boEntityReviewFr,
  ...boCategoryTeamFr,
  ...boLinkReportsFr,
  ...boDeclaredReportsFr,
  ...boPersonReportsFr,
  ...invCategoryDecidedFr,
  ...boEntityOwnershipFr,
  ...boInstitutionalSubscriptionFr,
  ...boLpInvitationsFr,
  ...boEntityPowersFr,
  ...boClientGroupFr,
  ...screeningListsFr,
  ...backofficeResidenceProofFr,
  ...backofficeUpdateFr,
  ...backofficeRiskFr,
  ...complianceParamsFr,
  ...spotCheckFr,
  ...emailedFr,
  ...orderSimulateFr,
  ...refusalParamsFr,
  ...subscribersFr,
  ...minimumInUnitsFr,
  ...boEventsFr,
  ...boEventStatesFr,
  ...boEventsV156Fr,
  ...boSteeringFr,
  ...boIntegrationsFr,
  ...boApiDocsFr,
  ...boEntityRecordFr,
  ...recordsFr,
  ...relationsFr,
  ...parametersFr,
  ...paperFr,
  ...contactFr,
  ...mailsFr,
  ...historyFr,
  ...ribFr,
  ...formFr,
  ...portfolioStatementFr,
  ...threadsFr,
  ...offpathFr,
  ...enterFr,
  ...enterIdentityFr,
  ...videoAssistantFr,
  ...videoCallFr,
  ...enterPieceFr,
  ...retrocessionsFr,
  ...retrocessionRunFr,
  ...attributionsFr,
  ...receivedLineFr,
  ...auditFr,
  ...staffAdminFr,
  ...backofficeFirmsFr,
  ...backofficeFirmTabsFr,
  ...backofficeAgreementVersionFr,
  ...registryFr,
  ...backofficeFirmRemunerationFr,
  ...backofficeFirmHistoryFr,
  ...pushFr,
  ...cmsConnectorFr,
} as const

export type MessageKey = keyof typeof fr

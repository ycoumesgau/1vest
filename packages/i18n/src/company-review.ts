// #1247: a firm's company's file, confirmed and signed by its legal representative (D1 (suite)
// v64 `SocieteDossier`), and the reports its adviser answers (D2 v212 `PAR-societe-signalement`).
// The core's own texts: the beneficial owners' declaration (`company-owners-form.ts`), the
// notifications, the audit log's lines. The screens' texts come with their screens.
export const companyReviewFr = {
  'form.owners.title': 'Déclaration des bénéficiaires effectifs',
  'form.owners.subtitle':
    'Pour {{entity}}. Les personnes physiques qui détiennent, directement ou indirectement, plus de 25 % du capital ou des droits de vote, ou qui exercent un contrôle sur la société.',
  'form.owners.document_title': 'Déclaration des bénéficiaires effectifs, {{entity}}',
  'form.owners.running': 'Déclaration des bénéficiaires effectifs, {{entity}}',
  'form.owners.list': 'Bénéficiaires effectifs',
  'form.owners.name': 'Nom',
  'form.owners.share': 'Part',
  'form.owners.basis': 'Au titre de',
  'form.owners.basis.capital': 'Détention du capital',
  'form.owners.basis.votes': 'Détention des droits de vote',
  'form.owners.basis.legal_representative': 'Représentation légale, à défaut d’un autre',
  'form.owners.none': 'Aucun bénéficiaire effectif déclaré.',
  'form.owners.certification': 'Certification',
  'form.owners.certification.text':
    'Le signataire certifie, au nom de la société, que ces informations sont exactes et complètes, et s’engage à signaler tout changement.',
  'form.owners.signature': 'Signature',
  'form.owners.signature.done':
    'Signé électroniquement par {{name}} au nom de la société, {{capacity}}, le {{date}} à {{time}}.',
  'form.owners.capacity.legal_representative': 'au titre de sa présidence',
  'form.owners.capacity.authorised_signatory': 'au titre de ses pouvoirs de signataire',
  'form.owners.signature.pending': 'À signer au nom de la société.',
  'portal.notif.COMPANY_FILE_TO_CONFIRM':
    'Le dossier d’une de vos sociétés est à confirmer et signer.',
  'portal.notif.COMPANY_FILE_CORRECTED':
    'Le dossier d’une de vos sociétés est à confirmer de nouveau.',
  'portal.notif.COMPANY_FILE_REPORTED': 'Une erreur est signalée dans le dossier d’une société.',
  'portal.notif.COMPANY_FILE_ANSWERED': 'Votre conseiller a répondu à votre signalement.',
  'portal.panel.company_answered': '{{adviser}} a répondu à votre signalement',
  'partner.notif.COMPANY_FILE_TO_CONFIRM': 'Le dossier de {{company}} est à confirmer',
  'partner.notif.COMPANY_FILE_CORRECTED': 'Le dossier de {{company}} est à confirmer de nouveau',
  'partner.notif.COMPANY_FILE_ANSWERED': 'Le dossier de {{company}} a reçu une réponse à confirmer',
  'partner.notif.COMPANY_FILE_REPORTED':
    '{{client}} signale une erreur dans le dossier de {{company}}',
  'bo.audit.action.company_file.section_confirmed': 'Bloc du dossier de la société confirmé',
  'bo.audit.action.company_file.section_reported': 'Erreur signalée à la personne qui conseille',
  'bo.audit.action.company_file.report_answered': 'Réponse sans correction au signalement',
  'bo.audit.action.company_file.report_resent': 'Renvoyé au représentant pour confirmation',
  'bo.audit.action.company_file.report_transmitted': 'Signalement transmis à 1vest',
  'bo.audit.action.company_file.document_read': 'Document de la société lu',
  'bo.audit.action.company_file.document_signed': 'Document signé pour la société',
  'bo.audit.action.company_file.update_confirmed': 'Mise à jour confirmée pour la société',
} as const

export const companyReviewEn = {
  'form.owners.title': 'Declaration of beneficial owners',
  'form.owners.subtitle':
    'For {{entity}}. The natural persons who hold, directly or indirectly, more than 25% of the capital or voting rights, or who control the company.',
  'form.owners.document_title': 'Declaration of beneficial owners, {{entity}}',
  'form.owners.running': 'Declaration of beneficial owners, {{entity}}',
  'form.owners.list': 'Beneficial owners',
  'form.owners.name': 'Name',
  'form.owners.share': 'Share',
  'form.owners.basis': 'As',
  'form.owners.basis.capital': 'Holding of the capital',
  'form.owners.basis.votes': 'Holding of the voting rights',
  'form.owners.basis.legal_representative': 'Legal representative, failing any other',
  'form.owners.none': 'No beneficial owner declared.',
  'form.owners.certification': 'Certification',
  'form.owners.certification.text':
    'The signatory certifies, on behalf of the company, that this information is accurate and complete, and undertakes to report any change.',
  'form.owners.signature': 'Signature',
  'form.owners.signature.done':
    'Signed electronically by {{name}} on behalf of the company, {{capacity}}, on {{date}} at {{time}}.',
  'form.owners.capacity.legal_representative': 'as its president',
  'form.owners.capacity.authorised_signatory': 'under signing powers',
  'form.owners.signature.pending': 'To sign on behalf of the company.',
  'portal.notif.COMPANY_FILE_TO_CONFIRM':
    'The file of one of your companies is ready to confirm and sign.',
  'portal.notif.COMPANY_FILE_CORRECTED': 'The file of one of your companies is to confirm again.',
  'portal.notif.COMPANY_FILE_REPORTED': 'An error is reported in the file of a company.',
  'portal.notif.COMPANY_FILE_ANSWERED': 'Your adviser answered your report.',
  'portal.panel.company_answered': '{{adviser}} answered your report',
  'partner.notif.COMPANY_FILE_TO_CONFIRM': 'The file of {{company}} is to confirm',
  'partner.notif.COMPANY_FILE_CORRECTED': 'The file of {{company}} is to confirm again',
  'partner.notif.COMPANY_FILE_ANSWERED': 'The file of {{company}} has an answer to confirm',
  'partner.notif.COMPANY_FILE_REPORTED': '{{client}} reports an error in the file of {{company}}',
  'bo.audit.action.company_file.section_confirmed': 'Company file block confirmed',
  'bo.audit.action.company_file.section_reported': 'Error reported to the advising person',
  'bo.audit.action.company_file.report_answered': 'Answer to the report, without a correction',
  'bo.audit.action.company_file.report_resent': 'Sent back to the representative for confirmation',
  'bo.audit.action.company_file.report_transmitted': 'Report passed to 1vest',
  'bo.audit.action.company_file.document_read': 'Company document read',
  'bo.audit.action.company_file.document_signed': 'Document signed for the company',
  'bo.audit.action.company_file.update_confirmed': 'Update confirmed for the company',
} as const

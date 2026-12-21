// The states every section page of INV-61's file shares (INV-62 to INV-66, #573 phase 2): D1
// (suite) v29 `SectionEntiteEtats` (#1069 points 1 to 3). A piece deposited on its line, the
// section read by who may not change it, the file gone whole to 1vest. Texts as the frame writes
// them; a value in braces is filled by the screen. A drop zone's title the frame does not write is
// worded as the two it does (« Glissez ici les statuts à jour »).
export const investorEntitySectionFr = {
  'inv.es.provide': 'Fournir',
  'inv.es.replace': 'Remplacer',
  'inv.es.drop.articles_of_association': 'Glissez ici les statuts à jour',
  'inv.es.drop.annual_accounts': 'Glissez ici les comptes annuels complets',
  'inv.es.drop.registration_extract': 'Glissez ici l’extrait d’immatriculation',
  'inv.es.drop.proof_of_listing': 'Glissez ici le justificatif de cotation',
  'inv.es.drop.proof_of_authorisation': 'Glissez ici le justificatif d’agrément',
  'inv.es.drop.other': 'Glissez ici le document',
  // The lines of « Détention et contrôle » (D1 (suite) v30 2), shorter than the file's.
  'inv.es.title.ownership_chart': 'Organigramme de détention',
  'inv.es.title.share_register': 'Table de capitalisation',
  'inv.es.drop.ownership_chart': 'Glissez ici l’organigramme',
  'inv.es.drop.share_register': 'Glissez ici la table de capitalisation',
  'inv.es.hint.ownership_chart':
    'Le schéma du groupe, jusqu’aux personnes physiques. PDF, JPEG ou PNG, 20 Mo au plus',
  'inv.es.hint.share_register':
    'De chaque société du groupe, à jour. PDF, JPEG ou PNG, 20 Mo au plus',
  'inv.es.drop.over': 'Déposez le document pour l’envoyer',
  'inv.es.hint': 'PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
  'inv.es.hint.signed': 'Signés et datés. PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
  'inv.es.phone': 'Prendre la photo avec mon téléphone',
  'inv.es.camera': 'Prendre une photo',
  'inv.es.refused.type':
    '{{name}} n’a pas été accepté : son contenu n’est pas un PDF, un JPEG, un PNG ou un HEIC. Choisissez un autre fichier.',
  'inv.es.refused.size': '{{name}} pèse {{size}} : 20 Mo au plus. Choisissez un autre fichier.',
  'inv.es.refused.cut':
    '{{name}} n’a pas été reçu : l’envoi s’est interrompu. Choisissez de nouveau le fichier.',
  'inv.es.size.mb': '{{n}}\u00a0Mo',
  'inv.es.refused.cap':
    'Votre compte a fait les dépôts permis par jour dans cette démonstration. Ils reprennent demain.',
  'inv.es.registry.note': 'Registre national des entreprises, consulté le {{date}}.',
  'inv.es.registry.note.typed': 'Informations saisies, non reprises du registre.',
  'inv.es.reader.note': 'Vous pouvez lire cette section.',
  'inv.es.reader.note.named':
    'Vous pouvez lire cette section. {{name}}, qui prépare le dossier, y répond et dépose les pièces.',
  'inv.es.reader.answers': 'Réponses de l’entité',
  'inv.es.reader.badge': 'En préparation',
  'inv.es.unanswered': 'Pas encore répondu',
  'inv.es.sent.badge': 'Envoyé à 1vest',
  'inv.es.sent.title': 'Dossier envoyé à 1vest le {{date}}',
  'inv.es.sent.title.undated': 'Dossier envoyé à 1vest',
  'inv.es.sent.body':
    '1vest revoit l’ensemble du dossier. Les réponses ne se modifient plus : si l’une est à revoir, 1vest vous écrit ici.',
} as const

export const investorEntitySectionEn: Record<keyof typeof investorEntitySectionFr, string> = {
  'inv.es.provide': 'Provide',
  'inv.es.replace': 'Replace',
  'inv.es.drop.articles_of_association': 'Drop the up-to-date articles of association here',
  'inv.es.drop.annual_accounts': 'Drop the complete annual accounts here',
  'inv.es.drop.registration_extract': 'Drop the registration extract here',
  'inv.es.drop.proof_of_listing': 'Drop the evidence of listing here',
  'inv.es.drop.proof_of_authorisation': 'Drop the evidence of authorisation here',
  'inv.es.drop.other': 'Drop the document here',
  'inv.es.title.ownership_chart': 'Ownership chart',
  'inv.es.title.share_register': 'Capitalisation table',
  'inv.es.drop.ownership_chart': 'Drop the ownership chart here',
  'inv.es.drop.share_register': 'Drop the capitalisation table here',
  'inv.es.hint.ownership_chart':
    'The group’s chart, up to the natural persons. PDF, JPEG or PNG, 20 MB at most',
  'inv.es.hint.share_register':
    'Of each company of the group, up to date. PDF, JPEG or PNG, 20 MB at most',
  'inv.es.drop.over': 'Drop the document to send it',
  'inv.es.hint': 'PDF, JPEG, PNG or HEIC, 20 MB at most',
  'inv.es.hint.signed': 'Signed and dated. PDF, JPEG, PNG or HEIC, 20 MB at most',
  'inv.es.phone': 'Take the photo with my phone',
  'inv.es.camera': 'Take a photo',
  'inv.es.refused.type':
    '{{name}} was not accepted: its content is not a PDF, a JPEG, a PNG or a HEIC. Choose another file.',
  'inv.es.refused.size': '{{name}} weighs {{size}}: 20 MB at most. Choose another file.',
  'inv.es.refused.cut': '{{name}} was not received: the upload stopped. Choose the file again.',
  'inv.es.size.mb': '{{n}}\u00a0MB',
  'inv.es.refused.cap':
    'Your account has made the uploads allowed per day in this demonstration. They resume tomorrow.',
  'inv.es.registry.note': 'National register of companies, consulted on {{date}}.',
  'inv.es.registry.note.typed': 'Information typed, not taken from the register.',
  'inv.es.reader.note': 'You can read this section.',
  'inv.es.reader.note.named':
    'You can read this section. {{name}}, who prepares the file, answers it and uploads the documents.',
  'inv.es.reader.answers': 'The entity’s answers',
  'inv.es.reader.badge': 'Being prepared',
  'inv.es.unanswered': 'Not answered yet',
  'inv.es.sent.badge': 'Sent to 1vest',
  'inv.es.sent.title': 'File sent to 1vest on {{date}}',
  'inv.es.sent.title.undated': 'File sent to 1vest',
  'inv.es.sent.body':
    '1vest reviews the whole file. The answers can no longer be changed: if one needs another look, 1vest writes to you here.',
}

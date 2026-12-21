// INV-61 to INV-66 outside any order (#1176, D1 (suite) v61 `DossierEntiteHorsSouscription`,
// #1214): the entity's file opened from INV-71 « Entités », in the space's shell. Texts as the
// frame writes them; a value in braces is filled by the screen. The toast after a send names its
// section (« {Section} envoyée à 1vest pour revue. »), agreed in gender with each.
export const investorEntitySpaceFr = {
  'inv.ex.back.entities': 'Entités',
  'inv.ex.back.update': 'Mise à jour du dossier',
  'inv.ex.phone': 'Dossier de l’entité',
  'inv.ex.meta.update': '{{name}} · mise à jour du dossier',
  'inv.ex.badge.draft': 'À compléter',
  'inv.ex.badge.info_requested': 'À corriger',
  'inv.ex.badge.review': 'En revue par 1vest',
  'inv.ex.badge.rejected': 'Non validé',
  'inv.ex.badge.approved': 'À jour',
  'inv.ex.foot.entities': 'Revenir aux entités',
  'inv.ex.foot.update': 'Mettre à jour',
  'inv.ex.foot.back.update': 'Revenir à la mise à jour',
  'inv.ex.review.title': 'Le dossier est en revue chez 1vest depuis le {{date}}',
  'inv.ex.review.title.undated': 'Le dossier est en revue chez 1vest',
  'inv.ex.review.body':
    'Pendant la revue, il ne se modifie pas. Une information a changé entre-temps ? Écrivez-le à 1vest, qui en tient compte.',
  'inv.ex.rejected.title': '1vest n’a pas validé ce dossier',
  'inv.ex.rejected.on': 'Le {{date}}.',
  'inv.ex.rejected.body':
    'Aucune souscription ne peut être signée pour cette entité. Pour en savoir plus, écrivez à 1vest.',
  'inv.ex.write': 'Écrire à 1vest',
  'inv.ex.correct.title': '1vest demande une correction',
  'inv.ex.correct': 'Corriger',
  'inv.ex.approved.next': 'Prochaine revue avant le {{date}}.',
  'inv.ex.approved.body':
    'Rien n’est à fournir : le dossier se confirme à la prochaine souscription de l’entité, sans être ressaisi.',
  'inv.ex.help.body': 'Une question sur ce dossier ? Votre contact chez 1vest vous répond.',
  'inv.ex.account.title': 'Compte de l’entité',
  'inv.ex.account.lead':
    'Le compte de l’entité, qui paiera ses engagements et recevra ses versements.',
  'inv.ex.sent.identity': 'Identité de l’entité envoyée à 1vest pour revue.',
  'inv.ex.sent.people': 'Personnes envoyées à 1vest pour revue.',
  'inv.ex.sent.tax': 'Auto-certification fiscale envoyée à 1vest pour revue.',
  'inv.ex.sent.funds_and_account': 'Compte de l’entité envoyé à 1vest pour revue.',
} as const

export const investorEntitySpaceEn: Record<keyof typeof investorEntitySpaceFr, string> = {
  'inv.ex.back.entities': 'Entities',
  'inv.ex.back.update': 'File update',
  'inv.ex.phone': 'Entity’s file',
  'inv.ex.meta.update': '{{name}} · file update',
  'inv.ex.badge.draft': 'To complete',
  'inv.ex.badge.info_requested': 'To correct',
  'inv.ex.badge.review': 'Under review by 1vest',
  'inv.ex.badge.rejected': 'Not validated',
  'inv.ex.badge.approved': 'Up to date',
  'inv.ex.foot.entities': 'Back to the entities',
  'inv.ex.foot.update': 'Update',
  'inv.ex.foot.back.update': 'Back to the update',
  'inv.ex.review.title': 'The file has been under review at 1vest since {{date}}',
  'inv.ex.review.title.undated': 'The file is under review at 1vest',
  'inv.ex.review.body':
    'During the review, it cannot be changed. Has something changed in the meantime? Write to 1vest, who will take it into account.',
  'inv.ex.rejected.title': '1vest did not validate this file',
  'inv.ex.rejected.on': 'On {{date}}.',
  'inv.ex.rejected.body':
    'No subscription can be signed for this entity. To find out more, write to 1vest.',
  'inv.ex.write': 'Write to 1vest',
  'inv.ex.correct.title': '1vest asks for a correction',
  'inv.ex.correct': 'Correct',
  'inv.ex.approved.next': 'Next review before {{date}}.',
  'inv.ex.approved.body':
    'Nothing is to be provided: the file is confirmed at the entity’s next subscription, without being entered again.',
  'inv.ex.help.body': 'A question about this file? Your contact at 1vest answers.',
  'inv.ex.account.title': 'The entity’s account',
  'inv.ex.account.lead':
    'The entity’s account, which will pay its commitments and receive its payments.',
  'inv.ex.sent.identity': 'Entity’s identity sent to 1vest for review.',
  'inv.ex.sent.people': 'People sent to 1vest for review.',
  'inv.ex.sent.tax': 'Tax self-certification sent to 1vest for review.',
  'inv.ex.sent.funds_and_account': 'The entity’s account sent to 1vest for review.',
}

// INV-101 « Mon dossier investisseur » while 1vest holds the file (D1 suite v11
// `DossierEnRevue`, `MDossierRevueDemande`; #938): sent or in review, or not approved. No button
// is offered: one banner says why, and when editing returns.

export const investorDossierHeldFr = {
  'inv.dossier.held.review': 'En revue par 1vest',
  'inv.dossier.held.sent': 'envoyé le {{date}}',
  'inv.dossier.held.decided': 'décision de 1vest du {{date}}',
  'inv.dossier.held.then': 'Ensuite',
  'inv.dossier.held.then.answer': 'La réponse de 1vest',
  'inv.dossier.held.then.answer.f': 'vous êtes prévenue ici',
  'inv.dossier.held.then.answer.m': 'vous êtes prévenu ici',
  'inv.dossier.held.then.adviser': 'Votre conseiller',
  'inv.dossier.held.then.adviser.small': 'vous explique la suite',
  'inv.dossier.held.then.write': 'Écrire à 1vest',
  'inv.dossier.held.then.write.small': 'pour en savoir plus',
  'inv.dossier.held.badge': 'En revue',
  'inv.dossier.held.done': 'Envoyé pour revue le {{date}}',
  'inv.dossier.held.title': 'Votre dossier est en revue chez 1vest depuis le {{date}}',
  'inv.dossier.held.title.undated': 'Votre dossier est en revue chez 1vest',
  'inv.dossier.held.body':
    'Pendant la revue, il ne se modifie pas : vous pourrez le modifier une fois la revue terminée. Une information a changé entre-temps ? Écrivez-le à 1vest, qui en tient compte.',
  'inv.dossier.held.write': 'Écrire à 1vest',
  'inv.dossier.rejected.title': '1vest n’a pas validé votre dossier',
  'inv.dossier.rejected.on': 'Décision du {{date}}.',
  'inv.dossier.rejected.adviser':
    'Votre conseiller, {{name}}, vous explique la suite. Le dossier ne se modifie plus.',
  'inv.dossier.rejected.adviser.unnamed':
    'Votre conseiller vous explique la suite. Le dossier ne se modifie plus.',
  'inv.dossier.rejected.direct':
    'Pour en savoir plus, écrivez à 1vest. Le dossier ne se modifie plus.',
  // Elsewhere while it is held (D1 suite v12 `DossierRevueAppels`, #963).
  'inv.dossier.summary.held': 'En revue chez 1vest depuis le {{date}}.',
  'inv.dossier.summary.held.undated': 'En revue chez 1vest.',
  'inv.home.file': 'Votre dossier',
  'inv.home.id.held.card':
    'Votre dossier est en revue chez 1vest : vous déposerez la nouvelle pièce une fois la revue terminée. Votre carte reste valable jusqu’à cette date.',
  'inv.home.id.held.passport':
    'Votre dossier est en revue chez 1vest : vous déposerez la nouvelle pièce une fois la revue terminée. Votre passeport reste valable jusqu’à cette date.',
  'inv.profile.contact.held':
    'Votre dossier est en revue chez 1vest depuis le {{date}} : vos coordonnées se modifient une fois la revue terminée.',
  'inv.profile.contact.held.undated':
    'Votre dossier est en revue chez 1vest : vos coordonnées se modifient une fois la revue terminée.',
  'inv.profile.contact.held.rejected':
    '1vest n’a pas validé votre dossier : il ne se modifie plus.',
  'inv.info.by.held':
    'Votre conseiller, {{name}}, a préparé cette souscription le {{date}}. Vos informations sont celles de votre dossier, en revue chez 1vest.',
  'inv.info.card.held': 'Vos informations, envoyées pour revue le {{date}}',
  'inv.info.held':
    'Votre dossier est en revue chez 1vest depuis le {{date}} : ces informations ne se modifient pas pendant la revue. Une information a changé ? Écrivez-le à 1vest, qui en tient compte.',
  'inv.info.held.undated':
    'Votre dossier est en revue chez 1vest : ces informations ne se modifient pas pendant la revue. Une information a changé ? Écrivez-le à 1vest, qui en tient compte.',
  'inv.info.id.expires.held':
    'Elle reste valable pour cette souscription. Vous la remplacerez une fois la revue de votre dossier terminée.',
  'inv.info.edit.held': 'Pendant la revue de votre dossier',
  'inv.info.edit.held.meta':
    'Votre dossier est déjà en revue : vous pouvez continuer votre souscription pendant ce temps.',
}

export const investorDossierHeldEn: Record<keyof typeof investorDossierHeldFr, string> = {
  'inv.dossier.held.review': 'Under review by 1vest',
  'inv.dossier.held.sent': 'sent on {{date}}',
  'inv.dossier.held.decided': '1vest’s decision of {{date}}',
  'inv.dossier.held.then': 'Next',
  'inv.dossier.held.then.answer': '1vest’s answer',
  'inv.dossier.held.then.answer.f': 'you are told here',
  'inv.dossier.held.then.answer.m': 'you are told here',
  'inv.dossier.held.then.adviser': 'Your adviser',
  'inv.dossier.held.then.adviser.small': 'explains what comes next',
  'inv.dossier.held.then.write': 'Write to 1vest',
  'inv.dossier.held.then.write.small': 'to find out more',
  'inv.dossier.held.badge': 'Under review',
  'inv.dossier.held.done': 'Sent for review on {{date}}',
  'inv.dossier.held.title': 'Your file has been under review by 1vest since {{date}}',
  'inv.dossier.held.title.undated': 'Your file is under review by 1vest',
  'inv.dossier.held.body':
    'During the review it cannot be changed: you can change it once the review is over. Has a detail changed in the meantime? Write it to 1vest, who takes it into account.',
  'inv.dossier.held.write': 'Write to 1vest',
  'inv.dossier.rejected.title': '1vest has not approved your file',
  'inv.dossier.rejected.on': 'Decision of {{date}}.',
  'inv.dossier.rejected.adviser':
    'Your adviser, {{name}}, explains what comes next. The file can no longer be changed.',
  'inv.dossier.rejected.adviser.unnamed':
    'Your adviser explains what comes next. The file can no longer be changed.',
  'inv.dossier.rejected.direct':
    'To find out more, write to 1vest. The file can no longer be changed.',
  'inv.dossier.summary.held': 'Under review by 1vest since {{date}}.',
  'inv.dossier.summary.held.undated': 'Under review by 1vest.',
  'inv.home.file': 'Your file',
  'inv.home.id.held.card':
    'Your file is under review by 1vest: you will upload the new document once the review is over. Your card remains valid until that date.',
  'inv.home.id.held.passport':
    'Your file is under review by 1vest: you will upload the new document once the review is over. Your passport remains valid until that date.',
  'inv.profile.contact.held':
    'Your file has been under review by 1vest since {{date}}: your contact details can be changed once the review is over.',
  'inv.profile.contact.held.undated':
    'Your file is under review by 1vest: your contact details can be changed once the review is over.',
  'inv.profile.contact.held.rejected':
    '1vest has not approved your file: it can no longer be changed.',
  'inv.info.by.held':
    'Your adviser, {{name}}, prepared this subscription on {{date}}. Your information is that of your file, under review by 1vest.',
  'inv.info.card.held': 'Your information, sent for review on {{date}}',
  'inv.info.held':
    'Your file has been under review by 1vest since {{date}}: this information cannot be changed during the review. Has a detail changed? Write it to 1vest, who takes it into account.',
  'inv.info.held.undated':
    'Your file is under review by 1vest: this information cannot be changed during the review. Has a detail changed? Write it to 1vest, who takes it into account.',
  'inv.info.id.expires.held':
    'It stays valid for this subscription. You will replace it once the review of your file is over.',
  'inv.info.edit.held': 'While your file is under review',
  'inv.info.edit.held.meta':
    'Your file is already under review: you can go on with your subscription meanwhile.',
}

// INV-10 and the order's page once 1vest has refused the file (D1 suite v18
// `DossierRefuseAppels`, #981): nothing leads to a change or a signature, the reason of the
// decision is never written, and « Voir mon dossier » opens INV-101.

export const investorFileRefusedFr = {
  // INV-10, the card « Votre dossier ».
  'inv.home.rejected.adviser': 'Votre conseiller, {{name}}, vous explique la suite.',
  'inv.home.rejected.adviser.unnamed': 'Votre conseiller vous explique la suite.',
  'inv.home.rejected.direct': 'Pour en savoir plus, écrivez à 1vest.',
  'inv.home.rejected.frozen': 'Le dossier ne se modifie plus.',
  'inv.home.rejected.frozen.one':
    'Le dossier ne se modifie plus, et votre souscription en attente ne peut pas être signée.',
  'inv.home.rejected.frozen.many':
    'Le dossier ne se modifie plus, et vos souscriptions en attente ne peuvent pas être signées.',
  // The order's page (the rule of INV-50).
  'inv.track.refused.body': 'Cette souscription ne peut pas être signée.',
  'inv.track.refused.adviser':
    'Décision du {{date}} : votre conseiller, {{name}}, vous explique la suite.',
  'inv.track.refused.adviser.unnamed':
    'Décision du {{date}} : votre conseiller vous explique la suite.',
  'inv.track.refused.direct': 'Décision du {{date}}. Pour en savoir plus, écrivez à 1vest.',
  'inv.track.refused.step': 'Impossible tant que votre dossier n’est pas validé',
  'inv.track.refused.form':
    'Le bulletin ne vous est pas proposé tant que votre dossier n’est pas validé.',
  // INV-31 and INV-30 (D1 suite v23 `FondsRefuse`, #1009): « Souscrire » gives way to the banner.
  'inv.fp.rejected.body': 'Vous ne pouvez pas souscrire à ce fonds.',
  'inv.catalogue.rejected.body':
    'Vous ne pouvez pas souscrire. Les fiches des fonds restent consultables.',
  // INV-68 (D1 suite v23 `SignaturesEntiteRefuse`, #1009): the entity file refused.
  'inv.signatures.who.none': 'Personne n’a d’action à faire sur cette souscription.',
  'inv.signatures.badge.not_offered': 'Non proposée',
  'inv.lp.sign.impossible': 'Signature impossible',
  'inv.lp.sign.impossible.reason': 'dossier de l’entité refusé',
  'inv.signatures.refused.title': 'Cette souscription ne peut pas être signée',
  'inv.signatures.refused.body':
    'La conformité de 1vest a refusé le dossier de {{entity}} le {{date}}.',
  'inv.signatures.refused.body.undated':
    'La conformité de 1vest a refusé le dossier de {{entity}}.',
  'inv.signatures.refused.contact': 'Votre contact chez 1vest, {{name}}, vous en dit plus.',
  'inv.signatures.refused.preparer':
    'L’engagement et les déclarations restent lisibles ; plus rien ne s’y modifie.',
}

export const investorFileRefusedEn: Record<keyof typeof investorFileRefusedFr, string> = {
  'inv.home.rejected.adviser': 'Your adviser, {{name}}, will explain what comes next.',
  'inv.home.rejected.adviser.unnamed': 'Your adviser will explain what comes next.',
  'inv.home.rejected.direct': 'To learn more, write to 1vest.',
  'inv.home.rejected.frozen': 'Your file can no longer be changed.',
  'inv.home.rejected.frozen.one':
    'Your file can no longer be changed, and your pending subscription cannot be signed.',
  'inv.home.rejected.frozen.many':
    'Your file can no longer be changed, and your pending subscriptions cannot be signed.',
  'inv.track.refused.body': 'This subscription cannot be signed.',
  'inv.track.refused.adviser':
    'Decision of {{date}}: your adviser, {{name}}, will explain what comes next.',
  'inv.track.refused.adviser.unnamed':
    'Decision of {{date}}: your adviser will explain what comes next.',
  'inv.track.refused.direct': 'Decision of {{date}}. To learn more, write to 1vest.',
  'inv.track.refused.step': 'Not possible until your file is approved',
  'inv.track.refused.form': 'The subscription form is not offered until your file is approved.',
  'inv.fp.rejected.body': 'You cannot subscribe to this fund.',
  'inv.catalogue.rejected.body': 'You cannot subscribe. The fund pages remain available to read.',
  'inv.signatures.who.none': 'Nobody has anything to do on this subscription.',
  'inv.signatures.badge.not_offered': 'Not offered',
  'inv.lp.sign.impossible': 'Cannot be signed',
  'inv.lp.sign.impossible.reason': 'the entity’s file refused',
  'inv.signatures.refused.title': 'This subscription cannot be signed',
  'inv.signatures.refused.body': '1vest’s compliance refused the file of {{entity}} on {{date}}.',
  'inv.signatures.refused.body.undated': '1vest’s compliance refused the file of {{entity}}.',
  'inv.signatures.refused.contact': 'Your contact at 1vest, {{name}}, will tell you more.',
  'inv.signatures.refused.preparer':
    'The commitment and the declarations remain readable; nothing in them can be changed any more.',
}

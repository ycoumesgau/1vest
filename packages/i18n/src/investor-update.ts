// INV-100 « Modifier vos coordonnées » and INV-106 « Mise à jour de vos informations » (S-E; D1
// v228 `ProfilCoordonnees`, `MiseAJour`, `MiseAJourCode`, `MiseAJourEnvoyee`, `MiseAJourRevue`,
// `AccueilRevue`, `AccueilRestreinte`, `CatalogueRestreinte`, and their phone frames).

export const investorUpdateFr = {
  'inv.country.the.la': 'la {{name}}',
  'inv.country.the.le': 'le {{name}}',
  'inv.country.the.l': 'l’{{name}}',
  'inv.country.the.les': 'les {{name}}',
  'inv.country.the.bare': '{{name}}',
  'inv.country.the.the': 'the {{name}}',
  'inv.country.the.plain': '{{name}}',

  'inv.change.title': 'Modifier vos coordonnées',
  'inv.change.legend': 'Qu’est-ce qui change ?',
  'inv.change.address': 'Mon adresse, en France',
  'inv.change.address.desc':
    'Vous déposez un justificatif de domicile à la nouvelle adresse : nous y lisons l’adresse.',
  'inv.change.country': 'Je m’installe dans un autre pays',
  'inv.change.country.desc': 'Adresse et résidence fiscale changent ensemble.',
  'inv.change.where': 'Dans quel pays ?',
  'inv.change.where.help':
    'Votre résidence fiscale change aussi : une nouvelle auto-certification vous sera demandée, signée par vous.',
  'inv.change.where.same': 'C’est le pays où vous résidez déjà.',
  'inv.change.where.pick': 'Choisissez un pays dans la liste.',
  'inv.change.phone': 'Mon numéro de téléphone seulement',
  'inv.change.phone.desc': 'Vous le modifiez ici, sans justificatif.',
  'inv.change.phone.field': 'Nouveau numéro de téléphone mobile',
  'inv.change.phone.invalid':
    'Saisissez un numéro de mobile valide, avec l’indicatif du pays si ce n’est pas la France.',
  'inv.change.note':
    'Vos distributions et vos relevés continuent normalement pendant la mise à jour.',
  'inv.change.continue': 'Continuer',
  'inv.change.failed': 'Votre changement n’a pas pu être enregistré. Réessayez.',
  'inv.change.phone.done': 'Votre numéro de téléphone est modifié.',

  'inv.update.title': 'Mise à jour de vos informations',
  'inv.update.head.country': 'Vous avez changé de pays. Deux blocs sont à mettre à jour.',
  'inv.update.lead.country':
    'Vous nous avez signalé le {{date}} votre départ pour {{country}}. Le reste de votre dossier ne change pas.',
  'inv.update.head.address': 'Vous avez changé d’adresse. Un bloc est à mettre à jour.',
  'inv.update.lead.address':
    'Vous nous avez signalé le {{date}} un déménagement en France. Le reste de votre dossier ne change pas.',
  'inv.update.head.ready': 'Tout est prêt. Il reste à signer l’envoi.',
  'inv.update.answer': 'Réponse attendue avant le {{date}}',
  'inv.update.answer.country':
    'Un changement de pays de résidence demande une nouvelle auto-certification fiscale, signée par vous. Vos distributions et vos relevés continuent normalement.',
  'inv.update.answer.address':
    'Une nouvelle adresse demande un justificatif de domicile. Vos distributions et vos relevés continuent normalement.',
  'inv.update.head.review.id':
    'Votre carte d’identité expire bientôt. Déposez la nouvelle, et confirmez le reste.',
  'inv.update.head.review.passport':
    'Votre passeport expire bientôt. Déposez le nouveau, et confirmez le reste.',
  'inv.update.lead.review.id':
    'Elle expire le {{date}}. Pour les autres parties de votre dossier, une confirmation suffit si rien n’a changé.',
  'inv.update.lead.review.passport':
    'Il expire le {{date}}. Pour les autres parties de votre dossier, une confirmation suffit si rien n’a changé.',
  'inv.update.answer.review':
    'Votre dossier doit contenir une pièce d’identité valable. Vos distributions et vos relevés continuent normalement.',

  'inv.update.todo': 'À compléter',
  'inv.update.confirm.state': 'À confirmer',
  'inv.update.done': 'À jour',
  'inv.update.inReview': 'En revue',
  'inv.update.contact': 'Coordonnées',
  'inv.update.proof.drop': 'Déposez un justificatif de domicile à votre nouvelle adresse',
  'inv.update.proof.hint':
    'Nous y lisons votre nouvelle adresse : vous n’avez plus qu’à la vérifier. De moins de trois mois. PDF, JPEG, PNG ou HEIC, 20 Mo au plus par fichier',
  'inv.update.proof.choose': 'Choisir un fichier',
  'inv.update.proof.phone': 'Prendre la photo avec mon téléphone',
  'inv.update.proof.reading': 'Nous lisons votre justificatif…',
  'inv.update.proof.unread':
    'Nous n’avons pas pu lire l’adresse sur ce justificatif. Saisissez-la, elle est vérifiée par nos équipes.',
  'inv.update.home': 'Adresse de résidence',
  'inv.update.home.pending': 'Lue sur votre justificatif, une fois déposé',
  'inv.update.home.replaces': 'Remplacera {{address}}',
  'inv.update.home.read': 'Lu sur votre justificatif',
  'inv.update.home.check': 'Vérifiez l’adresse lue sur votre justificatif',
  'inv.update.home.save': 'Valider l’adresse',
  'inv.update.proof': 'Justificatif de domicile',
  'inv.update.proof.of': '{{type}} du {{date}}',
  'inv.update.proof.by': 'Déposé par vous',
  'inv.update.tax': 'Adresse fiscale',
  'inv.update.tax.same': 'La même',
  'inv.update.phone': 'Téléphone mobile',
  'inv.update.by.you': 'Saisi par vous',
  'inv.update.by.you.on': 'Saisi par vous, le {{date}}',
  'inv.update.checked.now': 'Vérifié par vous à l’instant',
  'inv.update.sent.on': 'Envoyé par vous le {{date}}',
  'inv.update.taxBlock': 'Résidence fiscale et statut',
  'inv.update.taxBlock.opened':
    'Ce bloc s’est ouvert parce que votre pays de résidence a changé. Votre déclaration précédente indiquait {{previous}}.',
  'inv.update.taxBlock.previous': '{{country}}, numéro fiscal {{tin}}',
  'inv.update.taxBlock.country': 'Pays de résidence fiscale',
  'inv.update.taxBlock.tin': 'Numéro fiscal',
  'inv.update.taxBlock.us.f': 'Citoyenne ou résidente fiscale des États-Unis',
  'inv.update.taxBlock.us.m': 'Citoyen ou résident fiscal des États-Unis',
  'inv.update.taxBlock.signed': 'Auto-certification signée par vous le {{date}}',
  'inv.update.rest': 'Le reste de votre dossier',
  'inv.update.rest.identity': 'Identité',
  'inv.update.rest.situation': 'Situation professionnelle et financière',
  'inv.update.rest.bank': 'Coordonnées bancaires',
  'inv.update.rest.contact': 'Coordonnées',
  'inv.update.rest.tax': 'Résidence fiscale et statut',
  'inv.update.rest.confirm': 'Confirmer',
  'inv.update.rest.edit': 'Modifier',
  'inv.update.rest.now.f': 'Confirmée par vous à l’instant',
  'inv.update.rest.now.m': 'Confirmé par vous à l’instant',
  'inv.update.rest.now.p': 'Confirmées par vous à l’instant',
  'inv.update.rest.on.f': 'Confirmée par vous le {{date}}',
  'inv.update.rest.on.m': 'Confirmé par vous le {{date}}',
  'inv.update.rest.on.p': 'Confirmées par vous le {{date}}',
  'inv.update.rest.declared': 'Revenus, patrimoine et placements déclarés le {{date}}',
  'inv.update.rest.id': '{{name}} · {{piece}} valable jusqu’au {{date}}',
  'inv.update.rest.iban': 'IBAN (fictif) {{iban}}',
  'inv.update.rest.failed': 'Votre confirmation n’a pas pu être enregistrée. Réessayez.',
  // An update she opened to change her situation (#958, D1 suite v12 `MiseAJourSituation`).
  'inv.update.head.edit.situation': 'Vous modifiez votre situation professionnelle et financière.',
  'inv.update.lead.edit':
    'Seules les parties que vous modifiez repassent en revue chez 1vest. Le reste de votre dossier reste valable : rien n’est à confirmer.',
  'inv.update.lead.edit.id':
    'Votre carte d’identité expire aussi le {{date}} : déposez la nouvelle avec cette modification. Le reste de votre dossier reste valable.',
  'inv.update.lead.edit.passport':
    'Votre passeport expire aussi le {{date}} : déposez le nouveau avec cette modification. Le reste de votre dossier reste valable.',
  'inv.update.edit.badge': 'En modification',
  'inv.update.edit.by.holder':
    'Vous modifiez ce bloc. Votre déclaration précédente date du {{date}}, saisie par vous : changez seulement ce qui a changé.',
  'inv.update.edit.by.adviser':
    'Vous modifiez ce bloc. Votre déclaration précédente date du {{date}}, saisie par votre conseiller : changez seulement ce qui a changé.',
  'inv.update.edit.by.staff':
    'Vous modifiez ce bloc. Votre déclaration précédente date du {{date}}, saisie par 1vest : changez seulement ce qui a changé.',
  'inv.update.rest.settled':
    'Ces parties restent valables : rien n’est à confirmer. Si l’une a changé, « Modifier » l’ouvre : l’identité ici, les autres sur leur page, d’où vous revenez ici.',
  'inv.update.rest.id.valid': '{{name}} · pièce d’identité valable',
  'inv.update.next.you.edit.situation': 'Vous modifiez votre situation',
  'inv.update.next.you.edit.meta': 'Votre dossier reste valable pendant ce temps.',
  'inv.update.next.team.edit.situation': 'Nos équipes revoient votre nouvelle situation',
  'inv.update.next.team.edit.meta': 'Le reste de votre dossier ne change pas.',

  'inv.update.next': 'Et ensuite ?',
  'inv.update.next.you': 'Vous complétez et signez',
  'inv.update.next.you.done': 'Vous avez complété et signé',
  'inv.update.next.you.review': 'Vous déposez la pièce et confirmez le reste',
  'inv.update.next.before': 'Avant le {{date}}',
  'inv.update.next.on': 'Le {{date}}',
  'inv.update.next.team': 'Nos équipes revoient les éléments modifiés',
  'inv.update.next.team.review': 'Nos équipes vérifient votre nouvelle pièce',
  'inv.update.next.team.meta': 'Les parties que vous confirmez sans changement restent à jour.',
  'inv.update.next.team.sent.country':
    'Votre adresse et votre résidence fiscale. Les parties confirmées sans changement sont déjà à jour.',
  'inv.update.next.team.sent.address':
    'Votre adresse. Les parties confirmées sans changement sont déjà à jour.',
  'inv.update.next.done': 'Votre dossier est à jour',
  'inv.update.next.done.meta.f': 'Vous êtes prévenue, et votre conseiller aussi.',
  'inv.update.next.done.meta.m': 'Vous êtes prévenu, et votre conseiller aussi.',
  'inv.update.next.done.meta.direct.f': 'Vous êtes prévenue dès que c’est fait.',
  'inv.update.next.done.meta.direct.m': 'Vous êtes prévenu dès que c’est fait.',
  'inv.update.silent': 'Sans réponse de votre part',
  'inv.update.silent.body':
    'Nous vous relançons, puis nous prévenons votre conseiller. Après le {{date}}, les nouvelles souscriptions ne vous sont plus proposées tant que la mise à jour n’est pas faite.',
  'inv.update.silent.body.direct':
    'Nous vous relançons. Après le {{date}}, les nouvelles souscriptions ne vous sont plus proposées tant que la mise à jour n’est pas faite.',
  'inv.update.late': 'Mise à jour attendue depuis le {{date}}',
  'inv.update.late.body':
    'Les nouvelles souscriptions sont suspendues en attendant, et une souscription préparée ne peut pas être signée. Une fois la mise à jour envoyée, vous pourrez souscrire de nouveau. Vos distributions et vos relevés continuent normalement.',
  'inv.update.late.since': 'Attendue depuis le {{date}}',
  'inv.update.silent.late.f':
    'Nous vous avons relancée, puis nous avons prévenu votre conseiller. Depuis le {{date}}, les nouvelles souscriptions ne vous sont plus proposées tant que la mise à jour n’est pas faite.',
  'inv.update.silent.late.m':
    'Nous vous avons relancé, puis nous avons prévenu votre conseiller. Depuis le {{date}}, les nouvelles souscriptions ne vous sont plus proposées tant que la mise à jour n’est pas faite.',
  'inv.update.silent.late.direct.f':
    'Nous vous avons relancée. Depuis le {{date}}, les nouvelles souscriptions ne vous sont plus proposées tant que la mise à jour n’est pas faite.',
  'inv.update.silent.late.direct.m':
    'Nous vous avons relancé. Depuis le {{date}}, les nouvelles souscriptions ne vous sont plus proposées tant que la mise à jour n’est pas faite.',
  'inv.update.taxBlock.certText':
    'Cette déclaration vaut auto-certification de votre résidence fiscale. Vous la signez avec un code, au moment de l’envoi.',
  'inv.update.taxBlock.tinPlaceholder': 'Numéro fiscal {in}',
  'inv.update.review.reading': 'Nous lisons votre pièce…',
  'inv.update.review.check': 'Vérifiez les informations lues sur votre pièce',
  'inv.update.review.save': 'Confirmer',
  'inv.update.review.unread':
    'Nous n’avons pas pu lire votre pièce. Vérifiez ou saisissez vos informations ci-dessous.',
  'inv.update.sent.lead.country.direct':
    'Nos équipes revoient votre nouvelle adresse et votre auto-certification fiscale. Vous êtes {{informed}} dès que c’est fait.',
  'inv.update.sent.lead.address.direct':
    'Nos équipes revoient votre nouvelle adresse. Vous êtes {{informed}} dès que c’est fait.',
  'inv.update.us.none.f': 'ni citoyenne ni résidente fiscale des États-Unis',
  'inv.update.us.none.m': 'ni citoyen ni résident fiscal des États-Unis',
  'inv.update.us.yes.f': 'citoyenne ou résidente fiscale des États-Unis',
  'inv.update.us.yes.m': 'citoyen ou résident fiscal des États-Unis',
  'inv.update.send': 'Envoyer la mise à jour',
  'inv.update.send.hint': 'Vous pouvez envoyer votre mise à jour.',
  'inv.update.code.title': 'Envoyer votre mise à jour',
  'inv.update.code.lead': 'Votre signature.',
  'inv.update.code.country':
    'Ce code signe votre auto-certification fiscale pour {{country}} et l’envoi de votre mise à jour.',
  'inv.update.code.plain': 'Ce code signe l’envoi de votre mise à jour.',
  'inv.update.code.label': 'Code reçu par e-mail',
  'inv.update.code.sent': 'Code envoyé à {{to}}, valable 10 minutes. Trois essais.',
  'inv.update.failed': 'Votre mise à jour n’a pas pu être envoyée. Réessayez.',
  'inv.update.review.all': 'Rien n’a changé ?',
  'inv.update.review.all.body': '« Tout est exact » confirme ces {{n}} parties, ensemble.',
  'inv.update.review.all.body.one': '« Tout est exact » confirme cette partie.',
  'inv.update.review.exact': 'Tout est exact',
  'inv.update.review.idTitle': 'Déposez votre nouvelle pièce d’identité',
  'inv.update.review.idHint':
    'Carte nationale d’identité ou passeport, recto et verso. Nous y lisons vos informations : vous n’avez plus qu’à les vérifier. PDF, JPEG, PNG ou HEIC, 20 Mo au plus par fichier',
  'inv.update.review.name': 'Nom et prénoms',
  'inv.update.review.birth': 'Naissance',
  'inv.update.review.read': 'Lu sur un document',
  'inv.update.review.piece': 'Pièce actuelle',
  'inv.update.review.piece.value': '{{piece}} n° {{number}}, valable jusqu’au {{date}}',
  'inv.update.review.expiring': 'Expire dans moins de trois mois',
  'inv.update.review.idNote':
    'Votre nom, votre naissance et votre nationalité sont lus sur la nouvelle pièce. Vous les vérifiez avant l’envoi.',

  'inv.update.sent.title': 'Votre mise à jour est envoyée',
  'inv.update.sent.lead.country':
    'Nos équipes revoient votre nouvelle adresse et votre auto-certification fiscale. Vous êtes {{informed}}, et votre conseiller aussi, dès que c’est fait.',
  'inv.update.sent.lead.address':
    'Nos équipes revoient votre nouvelle adresse. Vous êtes {{informed}}, et votre conseiller aussi, dès que c’est fait.',
  'inv.update.sent.lead.plain':
    'Nos équipes revoient les éléments modifiés. Vous êtes {{informed}} dès que c’est fait.',
  'inv.update.sent.informed.f': 'prévenue',
  'inv.update.sent.informed.m': 'prévenu',
  'inv.update.sent.nothing': 'Rien d’autre à faire de votre part',
  'inv.update.sent.nothing.body':
    'Envoyée et signée le {{date}}. Vos placements, vos distributions et vos relevés continuent normalement.',
  'inv.update.sent.home': 'Revenir à l’accueil',

  'inv.home.update.review.title': 'Votre mise à jour est en revue',
  'inv.home.update.review.country':
    'Envoyée le {{date}}. Nos équipes revoient votre nouvelle adresse et votre auto-certification fiscale : rien d’autre à faire de votre part.',
  'inv.home.update.review.address':
    'Envoyée le {{date}}. Nos équipes revoient votre nouvelle adresse : rien d’autre à faire de votre part.',
  'inv.home.update.review.plain':
    'Envoyée le {{date}}. Nos équipes la revoient : rien d’autre à faire de votre part.',
  'inv.home.update.see': 'Voir la mise à jour',
  'inv.home.update.todo': 'Mettre à jour votre dossier',
  'inv.home.update.todo.country':
    'Votre nouvelle adresse et votre auto-certification fiscale, attendues depuis le {{date}}',
  'inv.home.update.todo.address': 'Votre nouvelle adresse, attendue depuis le {{date}}',
  'inv.home.update.todo.plain': 'Attendue depuis le {{date}}',
  'inv.home.update.todo.go': 'Mettre à jour',
  'inv.home.update.late.title': 'Mise à jour attendue depuis le {{date}}',
  'inv.home.update.late.body':
    'Les nouvelles souscriptions sont suspendues en attendant. Vos distributions et vos relevés continuent normalement.',
  'inv.home.update.late.go': 'Faire la mise à jour',
  'inv.home.update.due.country':
    'Votre nouvelle adresse et votre auto-certification fiscale, à faire avant le {{date}}',
  'inv.home.update.due.address': 'Votre nouvelle adresse, à faire avant le {{date}}',
  'inv.home.update.due.plain': 'À faire avant le {{date}}',
  'inv.home.update.due.title': 'Mise à jour attendue avant le {{date}}',
  'inv.home.update.due.body.country':
    'Vous avez déclaré votre déménagement {{country}}. Finissez la mise à jour avant cette date pour continuer à souscrire.',
  'inv.home.update.due.body.address':
    'Vous avez déclaré un déménagement en France. Finissez la mise à jour avant cette date pour continuer à souscrire.',
  'inv.home.update.due.body.plain':
    'Vérifiez vos informations bloc par bloc. Finissez la mise à jour avant cette date pour continuer à souscrire.',
  'inv.fp.restricted.title': 'Les nouvelles souscriptions sont suspendues',
  'inv.fp.restricted.body':
    'La mise à jour de votre dossier attendue avant le {{date}} n’est pas faite.',
  'inv.fp.restricted.go': 'Faire la mise à jour',
  'inv.fp.restricted.caption':
    'Vous pourrez souscrire à ce fonds une fois la mise à jour envoyée. Vos placements, vos distributions et vos relevés continuent normalement.',
  'inv.home.sign.suspended': 'Signature suspendue, en attente de votre mise à jour',
  'inv.catalogue.restricted.title': 'Les nouvelles souscriptions sont suspendues',
  'inv.catalogue.restricted.body':
    'La mise à jour de votre dossier attendue avant le {{date}} n’est pas faite. Les fiches des fonds restent consultables ; vous pourrez souscrire de nouveau une fois la mise à jour envoyée.',
  'inv.catalogue.restricted.go': 'Faire la mise à jour',
}

export const investorUpdateEn: Record<keyof typeof investorUpdateFr, string> = {
  'inv.country.the.la': '{{name}}',
  'inv.country.the.le': '{{name}}',
  'inv.country.the.l': '{{name}}',
  'inv.country.the.les': '{{name}}',
  'inv.country.the.bare': '{{name}}',
  'inv.country.the.the': 'the {{name}}',
  'inv.country.the.plain': '{{name}}',

  'inv.change.title': 'Change your contact details',
  'inv.change.legend': 'What is changing?',
  'inv.change.address': 'My address, in France',
  'inv.change.address.desc':
    'You upload a proof of address at the new address: we read the address on it.',
  'inv.change.country': 'I am moving to another country',
  'inv.change.country.desc': 'Your address and your tax residence change together.',
  'inv.change.where': 'Which country?',
  'inv.change.where.help':
    'Your tax residence changes too: you will be asked for a new self-certification, signed by you.',
  'inv.change.where.same': 'This is the country you already live in.',
  'inv.change.where.pick': 'Choose a country from the list.',
  'inv.change.phone': 'My phone number only',
  'inv.change.phone.desc': 'You change it here, with no proof.',
  'inv.change.phone.field': 'New mobile phone number',
  'inv.change.phone.invalid':
    'Enter a valid mobile number, with the country code if it is not France.',
  'inv.change.note': 'Your distributions and your statements carry on as usual during the update.',
  'inv.change.continue': 'Continue',
  'inv.change.failed': 'Your change could not be saved. Try again.',
  'inv.change.phone.done': 'Your phone number is changed.',

  'inv.update.title': 'Update of your information',
  'inv.update.head.country': 'You have moved country. Two sections need updating.',
  'inv.update.lead.country':
    'On {{date}} you told us you were moving to {{country}}. The rest of your file does not change.',
  'inv.update.head.address': 'You have moved. One section needs updating.',
  'inv.update.lead.address':
    'On {{date}} you told us about a move within France. The rest of your file does not change.',
  'inv.update.head.ready': 'All set. Only the signature of the update is left.',
  'inv.update.answer': 'Answer expected before {{date}}',
  'inv.update.answer.country':
    'A change of country of residence asks for a new tax self-certification, signed by you. Your distributions and your statements carry on as usual.',
  'inv.update.answer.address':
    'A new address asks for a proof of address. Your distributions and your statements carry on as usual.',
  'inv.update.head.review.id':
    'Your identity card expires soon. Upload the new one, and confirm the rest.',
  'inv.update.head.review.passport':
    'Your passport expires soon. Upload the new one, and confirm the rest.',
  'inv.update.lead.review.id':
    'It expires on {{date}}. For the other parts of your file, a confirmation is enough if nothing has changed.',
  'inv.update.lead.review.passport':
    'It expires on {{date}}. For the other parts of your file, a confirmation is enough if nothing has changed.',
  'inv.update.answer.review':
    'Your file must hold a valid identity document. Your distributions and your statements carry on as usual.',

  'inv.update.todo': 'To complete',
  'inv.update.confirm.state': 'To confirm',
  'inv.update.done': 'Up to date',
  'inv.update.inReview': 'In review',
  'inv.update.contact': 'Contact details',
  'inv.update.proof.drop': 'Upload a proof of address at your new address',
  'inv.update.proof.hint':
    'We read your new address on it: you only need to check it. Less than three months old. PDF, JPEG, PNG or HEIC, 20 MB at most per file',
  'inv.update.proof.choose': 'Choose a file',
  'inv.update.proof.phone': 'Take the photo with my phone',
  'inv.update.proof.reading': 'We are reading your proof…',
  'inv.update.proof.unread':
    'We could not read the address on this proof. Type it: our teams check it.',
  'inv.update.home': 'Home address',
  'inv.update.home.pending': 'Read on your proof, once uploaded',
  'inv.update.home.replaces': 'Will replace {{address}}',
  'inv.update.home.read': 'Read on your proof',
  'inv.update.home.check': 'Check the address read on your proof',
  'inv.update.home.save': 'Confirm the address',
  'inv.update.proof': 'Proof of address',
  'inv.update.proof.of': '{{type}} of {{date}}',
  'inv.update.proof.by': 'Uploaded by you',
  'inv.update.tax': 'Tax address',
  'inv.update.tax.same': 'The same',
  'inv.update.phone': 'Mobile phone',
  'inv.update.by.you': 'Entered by you',
  'inv.update.by.you.on': 'Entered by you on {{date}}',
  'inv.update.checked.now': 'Checked by you just now',
  'inv.update.sent.on': 'Sent by you on {{date}}',
  'inv.update.taxBlock': 'Tax residence and status',
  'inv.update.taxBlock.opened':
    'This section opened because your country of residence changed. Your previous declaration gave {{previous}}.',
  'inv.update.taxBlock.previous': '{{country}}, tax number {{tin}}',
  'inv.update.taxBlock.country': 'Country of tax residence',
  'inv.update.taxBlock.tin': 'Tax number',
  'inv.update.taxBlock.us.f': 'US citizen or tax resident',
  'inv.update.taxBlock.us.m': 'US citizen or tax resident',
  'inv.update.taxBlock.signed': 'Self-certification signed by you on {{date}}',
  'inv.update.rest': 'The rest of your file',
  'inv.update.rest.identity': 'Identity',
  'inv.update.rest.situation': 'Occupation and finances',
  'inv.update.rest.bank': 'Bank details',
  'inv.update.rest.contact': 'Contact details',
  'inv.update.rest.tax': 'Tax residence and status',
  'inv.update.rest.confirm': 'Confirm',
  'inv.update.rest.edit': 'Edit',
  'inv.update.rest.now.f': 'Confirmed by you just now',
  'inv.update.rest.now.m': 'Confirmed by you just now',
  'inv.update.rest.now.p': 'Confirmed by you just now',
  'inv.update.rest.on.f': 'Confirmed by you on {{date}}',
  'inv.update.rest.on.m': 'Confirmed by you on {{date}}',
  'inv.update.rest.on.p': 'Confirmed by you on {{date}}',
  'inv.update.rest.declared': 'Income, wealth and investments declared on {{date}}',
  'inv.update.rest.id': '{{name}} · {{piece}} valid until {{date}}',
  'inv.update.rest.iban': 'IBAN (fictitious) {{iban}}',
  'inv.update.rest.failed': 'Your confirmation could not be saved. Try again.',
  'inv.update.head.edit.situation': 'You are changing your occupation and finances.',
  'inv.update.lead.edit':
    'Only the parts you change go back to review at 1vest. The rest of your file stays valid: nothing needs confirming.',
  'inv.update.lead.edit.id':
    'Your identity card also expires on {{date}}: upload the new one with this change. The rest of your file stays valid.',
  'inv.update.lead.edit.passport':
    'Your passport also expires on {{date}}: upload the new one with this change. The rest of your file stays valid.',
  'inv.update.edit.badge': 'Being changed',
  'inv.update.edit.by.holder':
    'You are changing this block. Your previous declaration dates from {{date}}, entered by you: change only what has changed.',
  'inv.update.edit.by.adviser':
    'You are changing this block. Your previous declaration dates from {{date}}, entered by your adviser: change only what has changed.',
  'inv.update.edit.by.staff':
    'You are changing this block. Your previous declaration dates from {{date}}, entered by 1vest: change only what has changed.',
  'inv.update.rest.settled':
    'These parts stay valid: nothing needs confirming. If one has changed, « Edit » opens it: your identity here, the others on their page, which brings you back here.',
  'inv.update.rest.id.valid': '{{name}} · valid identity document',
  'inv.update.next.you.edit.situation': 'You change your situation',
  'inv.update.next.you.edit.meta': 'Your file stays valid meanwhile.',
  'inv.update.next.team.edit.situation': 'Our teams review your new situation',
  'inv.update.next.team.edit.meta': 'The rest of your file does not change.',

  'inv.update.next': 'What happens next?',
  'inv.update.next.you': 'You complete and sign',
  'inv.update.next.you.done': 'You completed and signed',
  'inv.update.next.you.review': 'You upload the document and confirm the rest',
  'inv.update.next.before': 'Before {{date}}',
  'inv.update.next.on': 'On {{date}}',
  'inv.update.next.team': 'Our teams review what changed',
  'inv.update.next.team.review': 'Our teams check your new document',
  'inv.update.next.team.meta': 'The parts you confirm unchanged stay up to date.',
  'inv.update.next.team.sent.country':
    'Your address and your tax residence. The parts confirmed unchanged are already up to date.',
  'inv.update.next.team.sent.address':
    'Your address. The parts confirmed unchanged are already up to date.',
  'inv.update.next.done': 'Your file is up to date',
  'inv.update.next.done.meta.f': 'You are told, and so is your adviser.',
  'inv.update.next.done.meta.m': 'You are told, and so is your adviser.',
  'inv.update.next.done.meta.direct.f': 'You are told as soon as it is done.',
  'inv.update.next.done.meta.direct.m': 'You are told as soon as it is done.',
  'inv.update.silent': 'If you do not answer',
  'inv.update.silent.body':
    'We remind you, then we tell your adviser. After {{date}}, new subscriptions are no longer offered to you until the update is done.',
  'inv.update.silent.body.direct':
    'We remind you. After {{date}}, new subscriptions are no longer offered to you until the update is done.',
  'inv.update.late': 'Update expected since {{date}}',
  'inv.update.late.body':
    'New subscriptions are suspended meanwhile, and a prepared subscription cannot be signed. Once the update is sent, you can subscribe again. Your distributions and statements continue as usual.',
  'inv.update.late.since': 'Expected since {{date}}',
  'inv.update.silent.late.f':
    'We reminded you, then told your adviser. Since {{date}}, new subscriptions are no longer offered to you until the update is done.',
  'inv.update.silent.late.m':
    'We reminded you, then told your adviser. Since {{date}}, new subscriptions are no longer offered to you until the update is done.',
  'inv.update.silent.late.direct.f':
    'We reminded you. Since {{date}}, new subscriptions are no longer offered to you until the update is done.',
  'inv.update.silent.late.direct.m':
    'We reminded you. Since {{date}}, new subscriptions are no longer offered to you until the update is done.',
  'inv.update.taxBlock.certText':
    'This statement is the self-certification of your tax residence. You sign it with a code when you send the update.',
  'inv.update.taxBlock.tinPlaceholder': 'Tax number {in}',
  'inv.update.review.reading': 'We are reading your document…',
  'inv.update.review.check': 'Check the details read on your document',
  'inv.update.review.save': 'Confirm',
  'inv.update.review.unread': 'We could not read your document. Check or enter your details below.',
  'inv.update.sent.lead.country.direct':
    'Our teams review your new address and your tax self-certification. You are {{informed}} as soon as it is done.',
  'inv.update.sent.lead.address.direct':
    'Our teams review your new address. You are {{informed}} as soon as it is done.',
  'inv.update.us.none.f': 'neither a citizen nor a tax resident of the United States',
  'inv.update.us.none.m': 'neither a citizen nor a tax resident of the United States',
  'inv.update.us.yes.f': 'a citizen or tax resident of the United States',
  'inv.update.us.yes.m': 'a citizen or tax resident of the United States',
  'inv.update.send': 'Send the update',
  'inv.update.send.hint': 'You can send your update.',
  'inv.update.code.title': 'Send your update',
  'inv.update.code.lead': 'Your signature.',
  'inv.update.code.country':
    'This code signs your tax self-certification for {{country}} and the sending of your update.',
  'inv.update.code.plain': 'This code signs the sending of your update.',
  'inv.update.code.label': 'Code received by e-mail',
  'inv.update.code.sent': 'Code sent to {{to}}, valid for 10 minutes. Three attempts.',
  'inv.update.failed': 'Your update could not be sent. Try again.',
  'inv.update.review.all': 'Nothing has changed?',
  'inv.update.review.all.body': '« Everything is correct » confirms these {{n}} parts, together.',
  'inv.update.review.all.body.one': '« Everything is correct » confirms this part.',
  'inv.update.review.exact': 'Everything is correct',
  'inv.update.review.idTitle': 'Upload your new identity document',
  'inv.update.review.idHint':
    'National identity card or passport, front and back. We read your information on it: you only need to check it. PDF, JPEG, PNG or HEIC, 20 MB at most per file',
  'inv.update.review.name': 'Full name',
  'inv.update.review.birth': 'Birth',
  'inv.update.review.read': 'Read on a document',
  'inv.update.review.piece': 'Current document',
  'inv.update.review.piece.value': '{{piece}} no. {{number}}, valid until {{date}}',
  'inv.update.review.expiring': 'Expires in less than three months',
  'inv.update.review.idNote':
    'Your name, your birth and your nationality are read on the new document. You check them before sending.',

  'inv.update.sent.title': 'Your update is sent',
  'inv.update.sent.lead.country':
    'Our teams review your new address and your tax self-certification. You are {{informed}}, and so is your adviser, as soon as it is done.',
  'inv.update.sent.lead.address':
    'Our teams review your new address. You are {{informed}}, and so is your adviser, as soon as it is done.',
  'inv.update.sent.lead.plain':
    'Our teams review what changed. You are {{informed}} as soon as it is done.',
  'inv.update.sent.informed.f': 'told',
  'inv.update.sent.informed.m': 'told',
  'inv.update.sent.nothing': 'Nothing else to do on your side',
  'inv.update.sent.nothing.body':
    'Sent and signed on {{date}}. Your investments, your distributions and your statements carry on as usual.',
  'inv.update.sent.home': 'Back to the home page',

  'inv.home.update.review.title': 'Your update is in review',
  'inv.home.update.review.country':
    'Sent on {{date}}. Our teams review your new address and your tax self-certification: nothing else to do on your side.',
  'inv.home.update.review.address':
    'Sent on {{date}}. Our teams review your new address: nothing else to do on your side.',
  'inv.home.update.review.plain':
    'Sent on {{date}}. Our teams review it: nothing else to do on your side.',
  'inv.home.update.see': 'See the update',
  'inv.home.update.todo': 'Update your file',
  'inv.home.update.todo.country':
    'Your new address and your tax self-certification, expected since {{date}}',
  'inv.home.update.todo.address': 'Your new address, expected since {{date}}',
  'inv.home.update.todo.plain': 'Expected since {{date}}',
  'inv.home.update.todo.go': 'Update',
  'inv.home.update.late.title': 'Update expected since {{date}}',
  'inv.home.update.late.body':
    'New subscriptions are suspended until then. Your distributions and your statements carry on as usual.',
  'inv.home.update.late.go': 'Do the update',
  'inv.home.update.due.country':
    'Your new address and your tax self-certification, to do before {{date}}',
  'inv.home.update.due.address': 'Your new address, to do before {{date}}',
  'inv.home.update.due.plain': 'To do before {{date}}',
  'inv.home.update.due.title': 'Update expected before {{date}}',
  'inv.home.update.due.body.country':
    'You told us you are moving to {{country}}. Finish the update before this date to keep subscribing.',
  'inv.home.update.due.body.address':
    'You told us about a move within France. Finish the update before this date to keep subscribing.',
  'inv.home.update.due.body.plain':
    'Check your information block by block. Finish the update before this date to keep subscribing.',
  'inv.fp.restricted.title': 'New subscriptions are on hold',
  'inv.fp.restricted.body': 'The update of your file expected before {{date}} has not been done.',
  'inv.fp.restricted.go': 'Do the update',
  'inv.fp.restricted.caption':
    'You can subscribe to this fund again once the update is sent. Your investments, distributions and statements carry on as usual.',
  'inv.home.sign.suspended': 'Signature suspended, waiting for your update',
  'inv.catalogue.restricted.title': 'New subscriptions are suspended',
  'inv.catalogue.restricted.body':
    'The update of your file expected before {{date}} is not done. The fund pages stay open; you can subscribe again once the update is sent.',
  'inv.catalogue.restricted.go': 'Do the update',
}

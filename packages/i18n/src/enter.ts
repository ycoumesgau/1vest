// Texts of BO-21's « Saisir pour le compte de », what the middle office enters in the holder's
// file from what reached it (D3 v127 `BO-21-saisir-depot`, `-lecture`, `-envoye`, `-echec`,
// `-indispo`, `-liste`, `-enregistree`; v128 address labels).
export const enterFr = {
  'bo.enter.title': 'Saisir pour le compte de',
  'bo.enter.paper': 'Bulletin papier déposé',
  'bo.enter.what': 'Ce que vous saisissez',
  'bo.enter.what.help.f':
    'Tout le dossier de {{name}}, et toute pièce reçue. Jamais ce que seule la cliente fait (signature, déclarations, auto-certification fiscale), ni la personne politiquement exposée, que seuls la cliente et son conseiller renseignent.',
  'bo.enter.what.help.m':
    'Tout le dossier de {{name}}, et toute pièce reçue. Jamais ce que seul le client fait (signature, déclarations, auto-certification fiscale), ni la personne politiquement exposée, que seuls le client et son conseiller renseignent.',
  'bo.enter.what.help.f.direct':
    'Tout le dossier de {{name}}, et toute pièce reçue. Jamais ce que seule la cliente fait (signature, déclarations, auto-certification fiscale), ni la personne politiquement exposée, que seule la cliente renseigne.',
  'bo.enter.what.help.m.direct':
    'Tout le dossier de {{name}}, et toute pièce reçue. Jamais ce que seul le client fait (signature, déclarations, auto-certification fiscale), ni la personne politiquement exposée, que seul le client renseigne.',
  'bo.enter.entry.residence': 'Adresse de résidence',
  'bo.enter.entry.tax_address': 'Adresse fiscale',
  'bo.enter.source': 'Source',
  'bo.enter.source.email': 'E-mail',
  'bo.enter.source.post': 'Courrier',
  'bo.enter.source.phone': 'Téléphone',
  'bo.enter.callee': 'Au téléphone avec',
  'bo.enter.callee.adviser': '{{adviser}}, son conseiller',
  'bo.enter.called.on': 'Appel du',
  'bo.enter.called.at': 'À',
  'bo.enter.called.at.placeholder': 'hh:mm',
  'bo.enter.call':
    'Sans pièce : la saisie s’appuie sur l’appel, noté dans l’historique avec la personne, le jour et l’heure. Rien n’est joint au dossier.',
  'bo.enter.help.call': 'Saisi à la main par vous, pendant l’appel.',
  'bo.error.invalid.callee.required': 'Choisissez avec qui vous étiez au téléphone.',
  'bo.error.invalid.calledAt.required': 'Saisissez l’heure de l’appel.',
  'bo.error.invalid.calledAt.invalid': 'Saisissez l’heure de l’appel au format hh:mm.',
  'bo.error.invalid.calledAt.future': 'L’heure de l’appel n’est pas encore passée.',
  'bo.error.invalid.calledOn.required': 'Saisissez le jour de l’appel.',
  'bo.error.invalid.calledOn.invalid': 'Saisissez le jour de l’appel au format jj/mm/aaaa.',
  'bo.error.invalid.calledOn.future': 'Le jour de l’appel ne peut pas être après aujourd’hui.',
  'bo.enter.drop.email': 'Déposez l’e-mail reçu ici',
  'bo.enter.drop.post': 'Déposez le courrier reçu ici',
  'bo.enter.drop.over': 'Déposez le document pour l’ajouter',
  'bo.enter.drop.hint.email':
    'PDF, JPEG, PNG ou HEIC, 10 Mo au plus. Enregistrez l’e-mail en PDF depuis votre messagerie.',
  'bo.enter.drop.hint.post': 'PDF, JPEG, PNG ou HEIC, 10 Mo au plus.',
  'bo.enter.file.read.both': '1 adresse et 1 date lues, reprises ci-dessous',
  'bo.enter.file.read.address': '1 adresse lue, reprise ci-dessous',
  'bo.enter.file.read.date': '1 date lue, reprise ci-dessous',
  'bo.enter.file.read.address.proof':
    '1 adresse et 1 justificatif de domicile lus, repris ci-dessous',
  'bo.enter.file.read.both.proof':
    '1 adresse, 1 justificatif de domicile et 1 date lus, repris ci-dessous',
  'bo.enter.file.read.date.proof': '1 justificatif de domicile et 1 date lus, repris ci-dessous',
  'bo.enter.file.read.proof': '1 justificatif de domicile lu, repris ci-dessous',
  'bo.enter.file.contents': '{{n}} pages : {{parts}}. {{read}}',
  'bo.enter.file.contents.one': '1 page : {{parts}}. {{read}}',
  'bo.enter.file.contents.none': '{{parts}}. {{read}}',
  'bo.enter.file.part.letter': 'une lettre',
  'bo.enter.file.part.invoice': 'une facture',
  'bo.enter.file.part.tax_notice': 'un avis d’imposition',
  'bo.enter.file.part.insurance_certificate': 'une attestation d’assurance',
  'bo.enter.file.part.identity': 'une pièce d’identité',
  'bo.enter.file.part.rib': 'un RIB',
  'bo.enter.file.part.other': 'une autre pièce',
  'bo.enter.file.filed': 'Déposé par vous',
  'bo.enter.file.filing': 'Dépôt du document…',
  'bo.enter.remove.reason':
    'Retiré de « Saisir pour le compte de » avant l’enregistrement de la saisie.',
  'bo.enter.file.view': 'Voir',
  'bo.enter.file.error.daily_cap':
    'Les dépôts du jour de ce compte sont épuisés : ils reprennent demain.',
  'bo.enter.file.error.content':
    'Ce fichier n’est pas accepté : déposez un PDF, un JPEG, un PNG ou un HEIC de 10 Mo au plus.',
  'bo.enter.file.error.failed': 'Le document n’a pas pu être déposé. Réessayez.',
  'bo.enter.file.error.removed': 'Le document n’a pas pu être retiré. Réessayez.',
  'bo.enter.read.title.email': 'Lu dans l’e-mail',
  'bo.enter.read.title.post': 'Lu dans le courrier',
  'bo.enter.read.address': 'Nouvelle adresse : {{address}}.',
  'bo.enter.read.sent.email': 'Envoyé le {{date}}.',
  'bo.enter.read.sent.post': 'Daté du {{date}}.',
  'bo.enter.read.source': 'Repris dans les champs ci-dessous, à vérifier.',
  // D3 v137 `BO-21-saisir-*`: « Lu dans … » for each entry (core #344).
  'bo.enter.read.proof': 'Justificatif de domicile : {{proof}}.',
  'bo.enter.read.proof.energy_bill': 'facture d’électricité ou de gaz',
  'bo.enter.read.proof.water_bill': 'facture d’eau',
  'bo.enter.read.proof.internet_or_landline_bill': 'facture d’internet ou de téléphone fixe',
  'bo.enter.read.proof.tax_notice': 'avis d’imposition',
  'bo.enter.read.proof.home_insurance': 'attestation d’assurance habitation',
  'bo.enter.read.proof.on': 'du {{date}}',
  'bo.enter.read.proof.name': 'au nom de {{name}}',
  'bo.enter.read.proof.here': 'à cette adresse',
  'bo.enter.read.proof.name.other': 'à un autre nom',
  'bo.enter.read.proof.here.other': 'à une autre adresse',
  'bo.enter.read.proof.here.read': 'au {{address}}',
  'bo.enter.read.title.piece': 'Lu sur la pièce',
  'bo.enter.read.title.front': 'Lu sur le recto',
  'bo.enter.read.title.back': 'Lu sur le verso',
  'bo.enter.read.title.rib': 'Lu sur le RIB',
  'bo.enter.read.title.notice': 'Lu sur l’avis d’imposition',
  'bo.enter.file.read.n.one': '1 information lue, reprise ci-dessous',
  'bo.enter.file.read.n.many': '{{n}} informations lues, reprises ci-dessous',
  'bo.enter.file.read.sides': '{{sides}}, {{read}}',
  'bo.enter.file.side.two': 'Recto et verso',
  'bo.enter.file.side.one': 'Page d’identité',
  // A card or a permit received on one side (D3 v137 `BO-21-saisir-identite-recto`).
  'bo.enter.file.side.front': 'Recto seulement',
  'bo.enter.file.side.back': 'Verso seulement',
  'bo.enter.side.missing.back.identity_card': 'Le verso de la carte manque',
  'bo.enter.side.missing.front.identity_card': 'Le recto de la carte manque',
  'bo.enter.side.missing.back.residence_permit': 'Le verso du titre de séjour manque',
  'bo.enter.side.missing.front.residence_permit': 'Le recto du titre de séjour manque',
  'bo.enter.side.text.back.identity_card':
    'Le dossier garde les deux faces de la carte. Déposez le verso s’il est arrivé à part, ou demandez-le à {{name}}',
  'bo.enter.side.text.front.identity_card':
    'Le dossier garde les deux faces de la carte. Déposez le recto s’il est arrivé à part, ou demandez-le à {{name}}',
  'bo.enter.side.text.back.residence_permit':
    'Le dossier garde les deux faces du titre de séjour. Déposez le verso s’il est arrivé à part, ou demandez-le à {{name}}',
  'bo.enter.side.text.front.residence_permit':
    'Le dossier garde les deux faces du titre de séjour. Déposez le recto s’il est arrivé à part, ou demandez-le à {{name}}',
  'bo.enter.side.ask': ' : ',
  'bo.enter.side.stop': '.',
  'bo.enter.side.drop.back': 'Déposez le verso ici',
  'bo.enter.side.drop.front': 'Déposez le recto ici',
  'bo.enter.side.hint': 'PDF, JPEG, PNG ou HEIC, 10 Mo au plus. Il rejoint la même pièce.',
  'bo.enter.side.pending.back': 'Au verso, pas encore reçu.',
  'bo.enter.side.pending.front': 'Au recto, pas encore reçu.',
  // D3 frames.md `-identite-recto` 1 to 3: the other side filed, read or not, or the same again.
  'bo.enter.side.face.front': 'Recto',
  'bo.enter.side.face.back': 'Verso',
  'bo.enter.side.filed.front': 'Recto. Déposé par vous',
  'bo.enter.side.filed.back': 'Verso. Déposé par vous',
  'bo.enter.side.unread.back.number': 'Au verso : saisissez-le en le regardant.',
  'bo.enter.side.unread.back.issuedOn': 'Au verso : saisissez-la en le regardant.',
  'bo.enter.side.unread.back.expiresOn': 'Au verso : saisissez-la en le regardant.',
  'bo.enter.side.unread.front.number': 'Au recto : saisissez-le en le regardant.',
  'bo.enter.side.unread.front.issuedOn': 'Au recto : saisissez-la en le regardant.',
  'bo.enter.side.unread.front.expiresOn': 'Au recto : saisissez-la en le regardant.',
  'bo.enter.side.again.back': 'Ce fichier montre encore le recto : déposez le verso.',
  'bo.enter.side.again.front': 'Ce fichier montre encore le verso : déposez le recto.',
  'bo.enter.side.why.back.identity_card':
    'Il manque le verso de la carte : déposez-le pour enregistrer la saisie.',
  'bo.enter.side.why.front.identity_card':
    'Il manque le recto de la carte : déposez-le pour enregistrer la saisie.',
  'bo.enter.side.why.back.residence_permit':
    'Il manque le verso du titre de séjour : déposez-le pour enregistrer la saisie.',
  'bo.enter.side.why.front.residence_permit':
    'Il manque le recto du titre de séjour : déposez-le pour enregistrer la saisie.',
  'bo.enter.read.sent.at.email': 'Envoyé le {{date}} à {{time}}.',
  'bo.enter.read.quote': '« {{quote}} »',
  'bo.enter.read.means.incomeBand': 'revenus du foyer {{band}}',
  'bo.enter.read.means.netWealthBand': 'patrimoine net {{band}}',
  'bo.enter.read.means.financialAssetsBand': 'dont placements financiers {{band}}',
  'bo.enter.read.means.debtServiceBand': 'remboursements d’emprunts {{band}}',
  'bo.enter.read.means.debt.none': 'aucun emprunt',
  'bo.enter.read.tax': 'résidence fiscale {{in}}, numéro fiscal {{tin}}',
  'bo.enter.read.tax.none': 'résidence fiscale {{in}}',
  'bo.enter.read.tax.notice': 'Avis de {{notice}} sur les revenus de {{income}}.',
  'bo.enter.read.id.piece': '{{type}} n° {{number}}',
  'bo.enter.read.id.issued.f': 'délivrée par {{by}}',
  'bo.enter.read.id.issued.m': 'délivré par {{by}}',
  'bo.enter.read.id.on': 'le {{date}}',
  'bo.enter.read.id.issued.on.f': 'délivrée le {{date}}',
  'bo.enter.read.id.issued.on.m': 'délivré le {{date}}',
  'bo.enter.read.id.expires': 'valable jusqu’au {{date}}',
  'bo.enter.read.id.other.back.number': 'Numéro : au verso',
  'bo.enter.read.id.other.back.issuedOn': 'Date de délivrance : au verso',
  'bo.enter.read.id.other.back.expiresOn': 'Date d’expiration : au verso',
  'bo.enter.read.id.other.front.number': 'Numéro : au recto',
  'bo.enter.read.id.other.front.issuedOn': 'Date de délivrance : au recto',
  'bo.enter.read.id.other.front.expiresOn': 'Date d’expiration : au recto',
  'bo.enter.read.id.born.f': 'née le {{date}}',
  'bo.enter.read.id.born.m': 'né le {{date}}',
  'bo.enter.read.id.at': 'à {{place}}',
  'bo.enter.read.id.nationality': 'de nationalité {{nationality}}',
  'bo.enter.read.iban': 'IBAN {{iban}}',
  'bo.enter.read.bic': 'BIC {{bic}}',
  'bo.enter.read.holder': 'au nom de {{holder}}',
  'bo.enter.read.empty': 'La lecture automatique n’a rien pu lire',
  'bo.enter.read.empty.text':
    'Le document est gardé. Saisissez les champs en le regardant : « Voir » l’ouvre en grand.',
  'bo.enter.read.unavailable': 'La lecture automatique est indisponible pour le moment',
  'bo.enter.read.unavailable.text':
    'Le document est gardé. Saisissez les champs en le regardant : rien n’attend la lecture.',
  'bo.enter.legend.residence': 'Nouvelle adresse de résidence',
  'bo.enter.legend.tax_address': 'Nouvelle adresse fiscale',
  'bo.enter.today': 'Adresse du dossier aujourd’hui : {{address}}.',
  'bo.enter.today.none': 'Aucune adresse dans le dossier aujourd’hui.',
  'bo.enter.today.same': 'Dans le dossier aujourd’hui : la même que l’adresse de résidence.',
  'bo.enter.line1': 'Adresse',
  'bo.enter.line1.placeholder': 'Numéro et voie',
  'bo.enter.line2': 'Complément d’adresse',
  'bo.enter.line2.placeholder': 'Bâtiment, étage, lieu-dit',
  'bo.enter.postalCode': 'Code postal',
  'bo.enter.city': 'Ville',
  'bo.enter.country': 'Pays',
  'bo.enter.help.drop':
    'La lecture du document remplit ces champs, pour que vous les vérifiiez. Vous pouvez aussi les saisir.',
  'bo.enter.help.reading':
    'Les champs se remplissent à la fin de la lecture. Vous pouvez aussi les saisir sans attendre.',
  'bo.enter.help.hand': 'Saisi à la main par vous.',
  'bo.enter.tax.f':
    'La cliente certifie seule ses informations fiscales : à sa confirmation, elle signe de nouveau l’auto-certification dans son espace.',
  'bo.enter.tax.m':
    'Le client certifie seul ses informations fiscales : à sa confirmation, il signe de nouveau l’auto-certification dans son espace.',
  'bo.enter.received': 'Reçu le',
  'bo.enter.received.placeholder': 'jj/mm/aaaa',
  'bo.enter.reason': 'Motif',
  'bo.enter.reason.help':
    'Obligatoire. Il reste dans l’historique avec votre nom, la source et le jour de réception.',
  'bo.enter.note.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera l’adresse dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera l’adresse dans son espace.',
  'bo.enter.note.residence.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. Sans justificatif de domicile reçu à la nouvelle adresse, {{name}} en déposera un en la confirmant dans son espace ; la ligne 12 du contrôle l’attend. Un e-mail, une lettre ou un appel n’en est pas un.',
  'bo.enter.note.residence':
    'L’ordre est déjà envoyé : la souscription garde son statut. Sans justificatif de domicile reçu à la nouvelle adresse, {{name}} en déposera un en la confirmant dans son espace. Un e-mail, une lettre ou un appel n’en est pas un.',
  'bo.enter.proof.legend': 'Justificatif de domicile',
  'bo.enter.proof.today': 'Justificatif du dossier aujourd’hui : à l’ancienne adresse, {{line1}}.',
  'bo.enter.proof.today.none': 'Le dossier n’a pas de justificatif de domicile aujourd’hui.',
  'bo.enter.proof.today.some': 'Justificatif du dossier aujourd’hui : à l’ancienne adresse.',
  'bo.enter.proof.type': 'Type de justificatif',
  'bo.enter.proof.type.choose': 'Choisir',
  'bo.enter.proof.type.help':
    'Cinq types, comme dans son espace. De moins de {{months}} mois, sauf l’avis d’imposition : le dernier reçu, quelle que soit sa date.',
  'bo.enter.proof.type.help.insurance':
    'Cinq types, comme dans son espace. De moins de {{months}} mois, {{insurance}} pour l’attestation d’assurance habitation, sauf l’avis d’imposition : le dernier reçu, quelle que soit sa date.',
  'bo.enter.proof.date': 'Date du justificatif',
  'bo.enter.proof.date.valid': 'De moins de {{months}} mois : valable.',
  'bo.enter.proof.date.old': 'Du {{date}} : plus de {{months}} mois à sa réception.',
  'bo.enter.proof.date.any': 'Le dernier avis reçu : valable quelle que soit sa date.',
  'bo.enter.proof.old.control':
    'Ce justificatif ne prouve plus l’adresse. Il reste dans ses documents, mais {{name}} en déposera un récent en confirmant sa nouvelle adresse dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.proof.old':
    'Ce justificatif ne prouve plus l’adresse. Il reste dans ses documents, mais {{name}} en déposera un récent en confirmant sa nouvelle adresse dans son espace.',
  'bo.enter.proof.matches': 'Le nom et l’adresse {{of}} sont ceux saisis ci-dessus.',
  'bo.enter.proof.of.bill': 'de la facture',
  'bo.enter.proof.of.notice': 'de l’avis',
  'bo.enter.proof.of.certificate': 'de l’attestation',
  'bo.enter.proof.on.bill': 'sur la facture',
  'bo.enter.proof.on.notice': 'sur l’avis',
  'bo.enter.proof.on.certificate': 'sur l’attestation',
  'bo.enter.proof.name.false.f':
    'Le nom lu {{on}} n’est pas celui de la cliente. Vérifiez sur la pièce. Vous pouvez enregistrer : le point lui sera montré à sa confirmation et repris dans la revue du dossier.',
  'bo.enter.proof.name.false.m':
    'Le nom lu {{on}} n’est pas celui du client. Vérifiez sur la pièce. Vous pouvez enregistrer : le point lui sera montré à sa confirmation et repris dans la revue du dossier.',
  'bo.enter.proof.name.false.read.f':
    'Le nom lu {{on}}, « {{name}} », n’est pas celui de la cliente. Vérifiez sur la pièce. Vous pouvez enregistrer : le point lui sera montré à sa confirmation et repris dans la revue du dossier.',
  'bo.enter.proof.name.false.read.m':
    'Le nom lu {{on}}, « {{name}} », n’est pas celui du client. Vérifiez sur la pièce. Vous pouvez enregistrer : le point lui sera montré à sa confirmation et repris dans la revue du dossier.',
  'bo.enter.proof.address.false':
    'L’adresse lue {{on}} diffère de celle saisie ci-dessus. Corrigez l’une ou l’autre, ou enregistrez : le point lui sera montré à sa confirmation et repris dans la revue du dossier.',
  'bo.enter.proof.address.false.read':
    'L’adresse lue {{on}}, « {{address}} », diffère de celle saisie ci-dessus. Corrigez l’une ou l’autre, ou enregistrez : le point lui sera montré à sa confirmation et repris dans la revue du dossier.',
  'bo.enter.proof.none':
    'La lecture n’a pas pu comparer le nom et l’adresse {{of}} à ceux saisis ci-dessus : vérifiez-les sur la pièce.',
  'bo.enter.proof.name.only.f':
    'Le nom {{of}} est celui de la cliente. L’adresse n’a pas pu être comparée : vérifiez-la sur la pièce.',
  'bo.enter.proof.name.only.m':
    'Le nom {{of}} est celui du client. L’adresse n’a pas pu être comparée : vérifiez-la sur la pièce.',
  'bo.enter.proof.address.only':
    'L’adresse {{of}} est celle saisie ci-dessus. Le nom n’a pas pu être comparé : vérifiez-le sur la pièce.',
  'bo.enter.proof.name.unknown': 'Le nom n’a pas pu être comparé : vérifiez-le sur la pièce.',
  'bo.enter.proof.address.unknown':
    'L’adresse n’a pas pu être comparée : vérifiez-la sur la pièce.',
  'bo.enter.note.residence.proof.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. Ce justificatif remplace celui de l’ancienne adresse : {{name}} n’aura qu’à confirmer l’adresse dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.residence.proof':
    'L’ordre est déjà envoyé : la souscription garde son statut. Ce justificatif remplace celui de l’ancienne adresse : {{name}} n’aura qu’à confirmer l’adresse dans son espace.',
  'bo.enter.note.residence.proof.new.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. Ce justificatif prouve la nouvelle adresse : {{name}} n’aura qu’à la confirmer dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.residence.proof.new':
    'L’ordre est déjà envoyé : la souscription garde son statut. Ce justificatif prouve la nouvelle adresse : {{name}} n’aura qu’à la confirmer dans son espace.',
  'bo.enter.why':
    'Avec la source « E-mail » ou « Courrier », la pièce reçue est obligatoire : déposez-la d’abord.',
  'bo.enter.submit': 'Enregistrer la saisie',
  'bo.enter.done.residence': 'Adresse de résidence enregistrée',
  'bo.enter.done.tax_address': 'Adresse fiscale enregistrée',
  'bo.enter.done.text.f':
    'Pour le compte de {{name}}. Elle la confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.m':
    'Pour le compte de {{name}}. Il la confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.residence.f':
    'Pour le compte de {{name}}. Elle la confirmera dans son espace, avec un justificatif de domicile ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.residence.m':
    'Pour le compte de {{name}}. Il la confirmera dans son espace, avec un justificatif de domicile ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.residence.proof.f':
    'Pour le compte de {{name}}, avec le justificatif reçu. Elle n’aura qu’à confirmer l’adresse dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.residence.proof.m':
    'Pour le compte de {{name}}, avec le justificatif reçu. Il n’aura qu’à confirmer l’adresse dans son espace ; la souscription reste « {{status}} ».',
  'bo.off.legend.enter': 'Saisir pour le compte de',
  'bo.off.legend.enter.effect':
    'Tout champ ou document, avec sa source (e-mail, courrier, téléphone) et sa date. Les données déclaratives sont ensuite confirmées par le porteur.',
  'bo.error.invalid.source.required': 'Choisissez la source.',
  'bo.error.invalid.document.required':
    'Avec la source « E-mail » ou « Courrier », la pièce reçue est obligatoire : déposez-la d’abord.',
  'bo.error.invalid.receivedAt.required': 'Saisissez le jour de réception.',
  'bo.error.invalid.receivedAt.invalid': 'Saisissez le jour de réception au format jj/mm/aaaa.',
  'bo.error.invalid.receivedAt.future': 'Le jour de réception ne peut pas être après aujourd’hui.',
  'bo.error.invalid.line1.required': 'Saisissez l’adresse.',
  'bo.error.invalid.proof.type.required': 'Choisissez le type de justificatif.',
  'bo.error.invalid.proof.date.required': 'Saisissez la date du justificatif.',
  'bo.error.invalid.proof.date.invalid': 'Saisissez la date du justificatif au format jj/mm/aaaa.',
  'bo.error.invalid.proof.date.future':
    'La date du justificatif ne peut pas être après aujourd’hui.',
  'bo.error.invalid.proof.date.received':
    'La date du justificatif ne peut pas être après sa réception (« Reçu le »).',
  'bo.error.invalid.postalCode.required': 'Saisissez le code postal.',
  'bo.error.invalid.city.required': 'Saisissez la ville.',
  'bo.error.invalid.country.required': 'Choisissez le pays.',
  // D3 v128: the mobile, the situation, the income and wealth, the origin of wealth.
  'bo.enter.entry.phone': 'Téléphone mobile',
  'bo.enter.entry.work': 'Situation professionnelle',
  'bo.enter.entry.means': 'Revenus et patrimoine',
  'bo.enter.entry.origin': 'Origine du patrimoine',
  'bo.enter.legend.phone': 'Téléphone mobile',
  'bo.enter.legend.work': 'Situation professionnelle',
  'bo.enter.legend.means': 'Revenus et patrimoine',
  'bo.enter.legend.origin': 'D’où vient principalement son patrimoine ?',
  'bo.enter.today.phone': 'Dans le dossier aujourd’hui : {{phone}}.',
  'bo.enter.today.phone.none': 'Aucun numéro dans le dossier aujourd’hui.',
  'bo.enter.today.work':
    'Dans le dossier aujourd’hui : {{status}}, {{profession}}, secteur « {{sector}} ».',
  'bo.enter.today.work.nosector': 'Dans le dossier aujourd’hui : {{status}}, {{profession}}.',
  'bo.enter.today.work.none': 'Aucune situation dans le dossier aujourd’hui.',
  'bo.enter.today.band': 'Aujourd’hui : {{band}}.',
  'bo.enter.today.band.same': 'Aujourd’hui : inchangé.',
  'bo.enter.today.band.none': 'Aujourd’hui : non renseigné.',
  'bo.enter.today.origin':
    'Plusieurs réponses possibles. Dans le dossier aujourd’hui : {{origins}}.',
  'bo.enter.today.origin.none':
    'Plusieurs réponses possibles. Aucune réponse dans le dossier aujourd’hui.',
  'bo.enter.work.hint':
    '« Entreprise » n’apparaît que pour « {{executive}} » ; le secteur disparaît pour « {{notWorking}} » et « {{student}} ».',
  'bo.enter.means.hint':
    'Six tranches par question, réglées dans les paramètres (BO-94). Ces réponses servent aussi aux lignes 10 et 11 du contrôle : elles se recalculent à l’enregistrement.',
  'bo.enter.origin.hint.f':
    '« Autre » ouvre un champ pour préciser. Un justificatif n’est demandé qu’en vigilance renforcée, par une demande à la cliente.',
  'bo.enter.origin.hint.m':
    '« Autre » ouvre un champ pour préciser. Un justificatif n’est demandé qu’en vigilance renforcée, par une demande au client.',
  'bo.enter.phone.hint.f':
    'L’e-mail de connexion ne se change pas ici : la cliente le change dans son profil.',
  'bo.enter.phone.hint.m':
    'L’e-mail de connexion ne se change pas ici : le client le change dans son profil.',
  'bo.enter.entry.tax': 'Résidence fiscale et numéro fiscal',
  'bo.enter.legend.tax': 'Résidence fiscale',
  'bo.enter.today.tax':
    'Dans le dossier aujourd’hui : {{residences}}. Tous les pays du dossier sont repris ici.',
  'bo.enter.today.tax.none': 'Aucune résidence fiscale dans le dossier aujourd’hui.',
  'bo.enter.today.tax.tin': '{{country}}, numéro fiscal {{tin}}',
  'bo.enter.today.tax.notin': '{{country}}, sans numéro fiscal (« {{reason}} »)',
  'bo.enter.today.tax.and': ' ; ',
  'bo.enter.tax.rank.1': 'Premier pays',
  'bo.enter.tax.rank.2': 'Deuxième pays',
  'bo.enter.tax.rank.3': 'Troisième pays',
  'bo.enter.tax.rank.4': 'Quatrième pays',
  'bo.enter.tax.rank.5': 'Cinquième pays',
  'bo.enter.tax.remove': 'Retirer ce pays',
  'bo.enter.tax.country': 'Pays',
  'bo.enter.tax.tin': 'Numéro fiscal',
  'bo.enter.tax.tin.has': 'Avec un numéro',
  'bo.enter.tax.tin.none': 'Sans numéro',
  'bo.enter.tax.tin.in': 'Numéro fiscal {{in}}',
  'bo.enter.tax.tin.fr': '13 chiffres pour la France.',
  'bo.enter.tax.reason': 'Raison',
  'bo.enter.tax.reason.not_issued': 'Ce pays ne délivre pas de numéro fiscal',
  'bo.enter.tax.reason.not_yet_received': 'Pas encore reçu',
  'bo.enter.tax.reason.other': 'Autre raison',
  'bo.enter.tax.reason.detail': 'Précisez la raison',
  'bo.enter.tax.add': 'Ajouter un autre pays',
  'bo.enter.tax.count': 'Jusqu’à 5 pays. {{count}} sur 5.',
  'bo.enter.tax.elsewhere': '{{country}} n’est pas le pays de son adresse fiscale',
  'bo.enter.tax.elsewhere.plural': '{{country}} ne sont pas le pays de son adresse fiscale',
  'bo.enter.tax.elsewhere.f':
    'Son adresse fiscale est {{here}}. Vérifiez avec elle : une adresse fiscale {{there}} se saisit dans « Adresse fiscale ».',
  'bo.enter.tax.elsewhere.m':
    'Son adresse fiscale est {{here}}. Vérifiez avec lui : une adresse fiscale {{there}} se saisit dans « Adresse fiscale ».',
  'bo.enter.tax.hint.f':
    'La cliente certifie seule ses informations fiscales : à sa confirmation, elle signe de nouveau l’auto-certification dans son espace. Être citoyenne ou résidente fiscale des États-Unis ne se saisit pas ici.',
  'bo.enter.tax.hint.m':
    'Le client certifie seul ses informations fiscales : à sa confirmation, il signe de nouveau l’auto-certification dans son espace. Être citoyen ou résident fiscal des États-Unis ne se saisit pas ici.',
  'bo.enter.note.tax.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera ces informations dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.tax':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera ces informations dans son espace.',
  'bo.enter.done.tax': 'Résidence fiscale enregistrée',
  'bo.error.invalid.residences.required': 'Ajoutez au moins un pays de résidence fiscale.',
  'bo.error.invalid.residences.too_many': 'Cinq pays au plus.',
  'bo.error.invalid.residence.country.required': 'Choisissez le pays de chaque résidence fiscale.',
  'bo.error.invalid.residence.country.duplicate': 'Chaque pays ne figure qu’une fois.',
  'bo.error.invalid.residence.tin.required':
    'Saisissez le numéro fiscal, ou choisissez « Sans numéro ».',
  'bo.error.invalid.residence.tin.format': 'Le numéro fiscal français compte 13 chiffres.',
  'bo.error.invalid.residence.reason.required':
    'Choisissez la raison de l’absence de numéro fiscal.',
  'bo.error.invalid.residence.other.required': 'Précisez la raison de l’absence de numéro fiscal.',
  'bo.enter.means.hint.any':
    'Tranches réglées dans les paramètres (BO-94). Ces réponses servent aussi aux lignes 10 et 11 du contrôle : elles se recalculent à l’enregistrement.',
  'bo.enter.note.phone.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera le numéro dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.phone':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera le numéro dans son espace.',
  'bo.enter.note.work.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera sa situation dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.work':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera sa situation dans son espace.',
  'bo.enter.note.means.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera ces réponses dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.means':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera ces réponses dans son espace.',
  'bo.enter.note.origin.control':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera cette réponse dans son espace ; la ligne 12 du contrôle l’attend.',
  'bo.enter.note.origin':
    'L’ordre est déjà envoyé : la souscription garde son statut. {{name}} confirmera cette réponse dans son espace.',
  'bo.enter.done.phone': 'Téléphone mobile enregistré',
  'bo.enter.done.work': 'Situation professionnelle enregistrée',
  'bo.enter.done.means': 'Revenus et patrimoine enregistrés',
  'bo.enter.done.origin': 'Origine du patrimoine enregistrée',
  'bo.enter.done.text.phone.f':
    'Pour le compte de {{name}}. Elle le confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.phone.m':
    'Pour le compte de {{name}}. Il le confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.means.f':
    'Pour le compte de {{name}}. Elle les confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.enter.done.text.means.m':
    'Pour le compte de {{name}}. Il les confirmera dans son espace ; la souscription reste « {{status}} ».',
  'bo.error.invalid.phone.required': 'Saisissez le numéro de mobile.',
  'bo.error.invalid.phone.invalid':
    'Saisissez un numéro de mobile valide, avec l’indicatif du pays si ce n’est pas la France.',
  'bo.error.invalid.phone.masked': 'Saisissez le nouveau numéro en entier.',
  'bo.error.invalid.sector.unknown_choice':
    'Ce secteur n’est plus dans les paramètres (BO-94) : choisissez-en un autre.',
  'bo.error.invalid.incomeBand.unknown_choice':
    'Cette tranche n’est plus dans les paramètres (BO-94) : choisissez-en une autre.',
  'bo.error.invalid.netWealthBand.unknown_choice':
    'Cette tranche n’est plus dans les paramètres (BO-94) : choisissez-en une autre.',
  'bo.error.invalid.financialAssetsBand.unknown_choice':
    'Cette tranche n’est plus dans les paramètres (BO-94) : choisissez-en une autre.',
  'bo.error.invalid.debtServiceBand.unknown_choice':
    'Cette tranche n’est plus dans les paramètres (BO-94) : choisissez-en une autre.',
  'bo.error.invalid.professionalStatus.required': 'Choisissez la situation professionnelle.',
  'bo.error.invalid.profession.required': 'Saisissez la profession.',
  'bo.error.invalid.sector.required': 'Choisissez le secteur d’activité.',
  'bo.error.invalid.company.required': 'Saisissez l’entreprise.',
  'bo.error.invalid.incomeBand.required': 'Choisissez les revenus annuels du foyer.',
  'bo.error.invalid.netWealthBand.required': 'Choisissez le patrimoine net.',
  'bo.error.invalid.financialAssetsBand.required': 'Choisissez les placements financiers.',
  'bo.error.invalid.debtServiceBand.required': 'Choisissez les remboursements d’emprunts par an.',
  'bo.error.invalid.sourceOfFunds.required': 'Cochez au moins une origine du patrimoine.',
  'bo.error.invalid.sourceOfFundsDetail.required': 'Précisez l’autre origine du patrimoine.',
} as const

export const enterEn: Record<keyof typeof enterFr, string> = {
  'bo.enter.title': 'Enter on behalf of',
  'bo.enter.paper': 'Paper form filed',
  'bo.enter.what': 'What you enter',
  'bo.enter.what.help.f':
    'All of {{name}}’s file, and any piece received. Never what only the client does (signature, declarations, tax self-certification), nor the politically exposed person, which only the client and her adviser fill in.',
  'bo.enter.what.help.m':
    'All of {{name}}’s file, and any piece received. Never what only the client does (signature, declarations, tax self-certification), nor the politically exposed person, which only the client and his adviser fill in.',
  'bo.enter.what.help.f.direct':
    'All of {{name}}’s file, and any piece received. Never what only the client does (signature, declarations, tax self-certification), nor the politically exposed person, which only the client fills in.',
  'bo.enter.what.help.m.direct':
    'All of {{name}}’s file, and any piece received. Never what only the client does (signature, declarations, tax self-certification), nor the politically exposed person, which only the client fills in.',
  'bo.enter.entry.residence': 'Residence address',
  'bo.enter.entry.tax_address': 'Tax address',
  'bo.enter.source': 'Source',
  'bo.enter.source.email': 'E-mail',
  'bo.enter.source.post': 'Post',
  'bo.enter.source.phone': 'Phone',
  'bo.enter.callee': 'On the phone with',
  'bo.enter.callee.adviser': '{{adviser}}, their adviser',
  'bo.enter.called.on': 'Call of',
  'bo.enter.called.at': 'At',
  'bo.enter.called.at.placeholder': 'hh:mm',
  'bo.enter.call':
    'No piece: the entry rests on the call, kept in the history with the person, the day and the hour. Nothing is added to the file.',
  'bo.enter.help.call': 'Typed by you, during the call.',
  'bo.error.invalid.callee.required': 'Choose whom you were on the phone with.',
  'bo.error.invalid.calledAt.required': 'Enter the hour of the call.',
  'bo.error.invalid.calledAt.invalid': 'Enter the hour of the call as hh:mm.',
  'bo.error.invalid.calledAt.future': 'The hour of the call has not come yet.',
  'bo.error.invalid.calledOn.required': 'Enter the day of the call.',
  'bo.error.invalid.calledOn.invalid': 'Enter the day of the call as dd/mm/yyyy.',
  'bo.error.invalid.calledOn.future': 'The day of the call cannot be after today.',
  'bo.enter.drop.email': 'Drop the e-mail received here',
  'bo.enter.drop.post': 'Drop the letter received here',
  'bo.enter.drop.over': 'Drop the document to add it',
  'bo.enter.drop.hint.email':
    'PDF, JPEG, PNG or HEIC, 10 MB at most. Save the e-mail as a PDF from your mailbox.',
  'bo.enter.drop.hint.post': 'PDF, JPEG, PNG or HEIC, 10 MB at most.',
  'bo.enter.file.read.both': '1 address and 1 date read, copied below',
  'bo.enter.file.read.address': '1 address read, copied below',
  'bo.enter.file.read.date': '1 date read, copied below',
  'bo.enter.file.read.address.proof': '1 address and 1 proof of address read, copied below',
  'bo.enter.file.read.both.proof': '1 address, 1 proof of address and 1 date read, copied below',
  'bo.enter.file.read.date.proof': '1 proof of address and 1 date read, copied below',
  'bo.enter.file.read.proof': '1 proof of address read, copied below',
  'bo.enter.file.contents': '{{n}} pages: {{parts}}. {{read}}',
  'bo.enter.file.contents.one': '1 page: {{parts}}. {{read}}',
  'bo.enter.file.contents.none': '{{parts}}. {{read}}',
  'bo.enter.file.part.letter': 'a letter',
  'bo.enter.file.part.invoice': 'a bill',
  'bo.enter.file.part.tax_notice': 'a tax notice',
  'bo.enter.file.part.insurance_certificate': 'an insurance certificate',
  'bo.enter.file.part.identity': 'an identity document',
  'bo.enter.file.part.rib': 'a bank details slip',
  'bo.enter.file.part.other': 'another piece',
  'bo.enter.file.filed': 'Filed by you',
  'bo.enter.file.filing': 'Filing the document…',
  'bo.enter.remove.reason': 'Removed from “Enter on behalf of” before the entry was saved.',
  'bo.enter.file.view': 'View',
  'bo.enter.file.error.daily_cap':
    'This account’s uploads for the day are spent: they resume tomorrow.',
  'bo.enter.file.error.content':
    'This file is not accepted: drop a PDF, a JPEG, a PNG or a HEIC of 10 MB at most.',
  'bo.enter.file.error.failed': 'The document could not be filed. Try again.',
  'bo.enter.file.error.removed': 'The document could not be removed. Try again.',
  'bo.enter.read.title.email': 'Read in the e-mail',
  'bo.enter.read.title.post': 'Read in the letter',
  'bo.enter.read.address': 'New address: {{address}}.',
  'bo.enter.read.sent.email': 'Sent on {{date}}.',
  'bo.enter.read.sent.post': 'Dated {{date}}.',
  'bo.enter.read.source': 'Copied into the fields below, to check.',
  'bo.enter.read.proof': 'Proof of address: {{proof}}.',
  'bo.enter.read.proof.energy_bill': 'electricity or gas bill',
  'bo.enter.read.proof.water_bill': 'water bill',
  'bo.enter.read.proof.internet_or_landline_bill': 'internet or landline bill',
  'bo.enter.read.proof.tax_notice': 'tax notice',
  'bo.enter.read.proof.home_insurance': 'home insurance certificate',
  'bo.enter.read.proof.on': 'dated {{date}}',
  'bo.enter.read.proof.name': 'in the name of {{name}}',
  'bo.enter.read.proof.here': 'at this address',
  'bo.enter.read.proof.name.other': 'in another name',
  'bo.enter.read.proof.here.other': 'at another address',
  'bo.enter.read.proof.here.read': 'at {{address}}',
  'bo.enter.read.title.piece': 'Read on the identity document',
  'bo.enter.read.title.front': 'Read on the front',
  'bo.enter.read.title.back': 'Read on the back',
  'bo.enter.read.title.rib': 'Read on the bank details',
  'bo.enter.read.title.notice': 'Read on the tax notice',
  'bo.enter.file.read.n.one': '1 item read, copied below',
  'bo.enter.file.read.n.many': '{{n}} items read, copied below',
  'bo.enter.file.read.sides': '{{sides}}, {{read}}',
  'bo.enter.file.side.two': 'Front and back',
  'bo.enter.file.side.one': 'Identity page',
  'bo.enter.file.side.front': 'Front only',
  'bo.enter.file.side.back': 'Back only',
  'bo.enter.side.missing.back.identity_card': 'The back of the card is missing',
  'bo.enter.side.missing.front.identity_card': 'The front of the card is missing',
  'bo.enter.side.missing.back.residence_permit': 'The back of the residence permit is missing',
  'bo.enter.side.missing.front.residence_permit': 'The front of the residence permit is missing',
  'bo.enter.side.text.back.identity_card':
    'The file keeps both sides of the card. Drop the back if it came separately, or ask {{name}} for it',
  'bo.enter.side.text.front.identity_card':
    'The file keeps both sides of the card. Drop the front if it came separately, or ask {{name}} for it',
  'bo.enter.side.text.back.residence_permit':
    'The file keeps both sides of the residence permit. Drop the back if it came separately, or ask {{name}} for it',
  'bo.enter.side.text.front.residence_permit':
    'The file keeps both sides of the residence permit. Drop the front if it came separately, or ask {{name}} for it',
  'bo.enter.side.ask': ': ',
  'bo.enter.side.stop': '.',
  'bo.enter.side.drop.back': 'Drop the back here',
  'bo.enter.side.drop.front': 'Drop the front here',
  'bo.enter.side.hint': 'PDF, JPEG, PNG or HEIC, 10 MB at most. It joins the same document.',
  'bo.enter.side.pending.back': 'On the back, not received yet.',
  'bo.enter.side.pending.front': 'On the front, not received yet.',
  'bo.enter.side.face.front': 'Front',
  'bo.enter.side.face.back': 'Back',
  'bo.enter.side.filed.front': 'Front. Filed by you',
  'bo.enter.side.filed.back': 'Back. Filed by you',
  'bo.enter.side.unread.back.number': 'On the back: type it from the document.',
  'bo.enter.side.unread.back.issuedOn': 'On the back: type it from the document.',
  'bo.enter.side.unread.back.expiresOn': 'On the back: type it from the document.',
  'bo.enter.side.unread.front.number': 'On the front: type it from the document.',
  'bo.enter.side.unread.front.issuedOn': 'On the front: type it from the document.',
  'bo.enter.side.unread.front.expiresOn': 'On the front: type it from the document.',
  'bo.enter.side.again.back': 'This file shows the front again: drop the back.',
  'bo.enter.side.again.front': 'This file shows the back again: drop the front.',
  'bo.enter.side.why.back.identity_card':
    'The back of the card is missing: drop it to save the entry.',
  'bo.enter.side.why.front.identity_card':
    'The front of the card is missing: drop it to save the entry.',
  'bo.enter.side.why.back.residence_permit':
    'The back of the residence permit is missing: drop it to save the entry.',
  'bo.enter.side.why.front.residence_permit':
    'The front of the residence permit is missing: drop it to save the entry.',
  'bo.enter.read.sent.at.email': 'Sent on {{date}} at {{time}}.',
  'bo.enter.read.quote': '“{{quote}}”',
  'bo.enter.read.means.incomeBand': 'household income {{band}}',
  'bo.enter.read.means.netWealthBand': 'net wealth {{band}}',
  'bo.enter.read.means.financialAssetsBand': 'of which financial assets {{band}}',
  'bo.enter.read.means.debtServiceBand': 'loan repayments {{band}}',
  'bo.enter.read.means.debt.none': 'no loan',
  'bo.enter.read.tax': 'tax resident {{in}}, tax number {{tin}}',
  'bo.enter.read.tax.none': 'tax resident {{in}}',
  'bo.enter.read.tax.notice': 'Notice of {{notice}} on the income of {{income}}.',
  'bo.enter.read.id.piece': '{{type}} no. {{number}}',
  'bo.enter.read.id.issued.f': 'issued by {{by}}',
  'bo.enter.read.id.issued.m': 'issued by {{by}}',
  'bo.enter.read.id.on': 'on {{date}}',
  'bo.enter.read.id.issued.on.f': 'issued on {{date}}',
  'bo.enter.read.id.issued.on.m': 'issued on {{date}}',
  'bo.enter.read.id.expires': 'valid until {{date}}',
  'bo.enter.read.id.other.back.number': 'Number: on the back',
  'bo.enter.read.id.other.back.issuedOn': 'Issue date: on the back',
  'bo.enter.read.id.other.back.expiresOn': 'Expiry date: on the back',
  'bo.enter.read.id.other.front.number': 'Number: on the front',
  'bo.enter.read.id.other.front.issuedOn': 'Issue date: on the front',
  'bo.enter.read.id.other.front.expiresOn': 'Expiry date: on the front',
  'bo.enter.read.id.born.f': 'born on {{date}}',
  'bo.enter.read.id.born.m': 'born on {{date}}',
  'bo.enter.read.id.at': 'in {{place}}',
  'bo.enter.read.id.nationality': 'of {{nationality}} nationality',
  'bo.enter.read.iban': 'IBAN {{iban}}',
  'bo.enter.read.bic': 'BIC {{bic}}',
  'bo.enter.read.holder': 'in the name of {{holder}}',
  'bo.enter.read.empty': 'The automatic reading could read nothing',
  'bo.enter.read.empty.text':
    'The document is kept. Fill in the fields while looking at it: “View” opens it in full.',
  'bo.enter.read.unavailable': 'The automatic reading is unavailable for now',
  'bo.enter.read.unavailable.text':
    'The document is kept. Fill in the fields while looking at it: nothing waits for the reading.',
  'bo.enter.legend.residence': 'New residence address',
  'bo.enter.legend.tax_address': 'New tax address',
  'bo.enter.today': 'Address in the file today: {{address}}.',
  'bo.enter.today.none': 'No address in the file today.',
  'bo.enter.today.same': 'In the file today: the same as the residence address.',
  'bo.enter.line1': 'Address',
  'bo.enter.line1.placeholder': 'Number and street',
  'bo.enter.line2': 'Address line 2',
  'bo.enter.line2.placeholder': 'Building, floor, locality',
  'bo.enter.postalCode': 'Postcode',
  'bo.enter.city': 'City',
  'bo.enter.country': 'Country',
  'bo.enter.help.drop':
    'The reading of the document fills in these fields, for you to check. You can also type them.',
  'bo.enter.help.reading':
    'The fields fill in when the reading ends. You can also type them without waiting.',
  'bo.enter.help.hand': 'Typed by hand by you.',
  'bo.enter.tax.f':
    'The client alone certifies her tax information: when she confirms, she signs the self-certification again in her space.',
  'bo.enter.tax.m':
    'The client alone certifies his tax information: when he confirms, he signs the self-certification again in his space.',
  'bo.enter.received': 'Received on',
  'bo.enter.received.placeholder': 'dd/mm/yyyy',
  'bo.enter.reason': 'Reason',
  'bo.enter.reason.help':
    'Required. It stays in the history with your name, the source and the day received.',
  'bo.enter.note.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the address in their space; line 12 of the control waits for it.',
  'bo.enter.note':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the address in their space.',
  'bo.enter.note.residence.control':
    'The order is already sent: the subscription keeps its status. With no proof of address received at the new address, {{name}} will deposit one when confirming it in their space; line 12 of the control waits for it. An e-mail, a letter or a call is not one.',
  'bo.enter.note.residence':
    'The order is already sent: the subscription keeps its status. With no proof of address received at the new address, {{name}} will deposit one when confirming it in their space. An e-mail, a letter or a call is not one.',
  'bo.enter.proof.legend': 'Proof of address',
  'bo.enter.proof.today': 'Proof on the file today: at the former address, {{line1}}.',
  'bo.enter.proof.today.none': 'The file has no proof of address today.',
  'bo.enter.proof.today.some': 'Proof on the file today: at the former address.',
  'bo.enter.proof.type': 'Type of proof',
  'bo.enter.proof.type.choose': 'Choose',
  'bo.enter.proof.type.help':
    'Five types, as in their space. Less than {{months}} months old, except the tax notice: the latest received, whatever its date.',
  'bo.enter.proof.type.help.insurance':
    'Five types, as in their space. Less than {{months}} months old, {{insurance}} for the home insurance certificate, except the tax notice: the latest received, whatever its date.',
  'bo.enter.proof.date': 'Date of the proof',
  'bo.enter.proof.date.valid': 'Less than {{months}} months old: valid.',
  'bo.enter.proof.date.old': 'Dated {{date}}: more than {{months}} months old when received.',
  'bo.enter.proof.date.any': 'The latest notice received: valid whatever its date.',
  'bo.enter.proof.old.control':
    'This proof no longer proves the address. It stays in their documents, but {{name}} will deposit a recent one when confirming the new address in their space; line 12 of the control waits for it.',
  'bo.enter.proof.old':
    'This proof no longer proves the address. It stays in their documents, but {{name}} will deposit a recent one when confirming the new address in their space.',
  'bo.enter.proof.matches': 'The name and the address {{of}} are those entered above.',
  'bo.enter.proof.of.bill': 'on the bill',
  'bo.enter.proof.of.notice': 'on the notice',
  'bo.enter.proof.of.certificate': 'on the certificate',
  'bo.enter.proof.on.bill': 'on the bill',
  'bo.enter.proof.on.notice': 'on the notice',
  'bo.enter.proof.on.certificate': 'on the certificate',
  'bo.enter.proof.name.false.f':
    'The name read {{on}} is not the client’s. Check it on the piece. You may save: the point will be shown to her when she confirms and taken up in the file review.',
  'bo.enter.proof.name.false.m':
    'The name read {{on}} is not the client’s. Check it on the piece. You may save: the point will be shown to him when he confirms and taken up in the file review.',
  'bo.enter.proof.name.false.read.f':
    'The name read {{on}}, “{{name}}”, is not the client’s. Check it on the piece. You may save: the point will be shown to her when she confirms and taken up in the file review.',
  'bo.enter.proof.name.false.read.m':
    'The name read {{on}}, “{{name}}”, is not the client’s. Check it on the piece. You may save: the point will be shown to him when he confirms and taken up in the file review.',
  'bo.enter.proof.address.false':
    'The address read {{on}} differs from the one entered above. Correct either, or save: the point will be shown when the client confirms and taken up in the file review.',
  'bo.enter.proof.address.false.read':
    'The address read {{on}}, “{{address}}”, differs from the one entered above. Correct either, or save: the point will be shown when the client confirms and taken up in the file review.',
  'bo.enter.proof.none':
    'The reading could not compare the name and the address {{of}} with those entered above: check them on the piece.',
  'bo.enter.proof.name.only.f':
    'The name {{of}} is the client’s. The address could not be compared: check it on the piece.',
  'bo.enter.proof.name.only.m':
    'The name {{of}} is the client’s. The address could not be compared: check it on the piece.',
  'bo.enter.proof.address.only':
    'The address {{of}} is the one entered above. The name could not be compared: check it on the piece.',
  'bo.enter.proof.name.unknown': 'The name could not be compared: check it on the piece.',
  'bo.enter.proof.address.unknown': 'The address could not be compared: check it on the piece.',
  'bo.enter.note.residence.proof.control':
    'The order is already sent: the subscription keeps its status. This proof replaces the former address’s: {{name}} will only have to confirm the address in their space; line 12 of the control waits for it.',
  'bo.enter.note.residence.proof':
    'The order is already sent: the subscription keeps its status. This proof replaces the former address’s: {{name}} will only have to confirm the address in their space.',
  'bo.enter.note.residence.proof.new.control':
    'The order is already sent: the subscription keeps its status. This proof proves the new address: {{name}} will only have to confirm it in their space; line 12 of the control waits for it.',
  'bo.enter.note.residence.proof.new':
    'The order is already sent: the subscription keeps its status. This proof proves the new address: {{name}} will only have to confirm it in their space.',
  'bo.enter.why':
    'With the source “E-mail” or “Post”, the piece received is required: drop it first.',
  'bo.enter.submit': 'Save the entry',
  'bo.enter.done.residence': 'Residence address saved',
  'bo.enter.done.tax_address': 'Tax address saved',
  'bo.enter.done.text.f':
    'On behalf of {{name}}. She will confirm it in her space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.m':
    'On behalf of {{name}}. He will confirm it in his space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.residence.f':
    'On behalf of {{name}}. She will confirm it in her space, with a proof of address; the subscription stays “{{status}}”.',
  'bo.enter.done.text.residence.m':
    'On behalf of {{name}}. He will confirm it in his space, with a proof of address; the subscription stays “{{status}}”.',
  'bo.enter.done.text.residence.proof.f':
    'On behalf of {{name}}, with the proof received. She will only have to confirm the address in her space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.residence.proof.m':
    'On behalf of {{name}}, with the proof received. He will only have to confirm the address in his space; the subscription stays “{{status}}”.',
  'bo.off.legend.enter': 'Enter on behalf of',
  'bo.off.legend.enter.effect':
    'Any field or document, with its source (e-mail, post, phone) and its date. Declarative data are then confirmed by the holder.',
  'bo.error.invalid.source.required': 'Choose the source.',
  'bo.error.invalid.document.required':
    'With the source “E-mail” or “Post”, the piece received is required: drop it first.',
  'bo.error.invalid.receivedAt.required': 'Enter the day it was received.',
  'bo.error.invalid.receivedAt.invalid': 'Enter the day it was received as dd/mm/yyyy.',
  'bo.error.invalid.receivedAt.future': 'The day received cannot be after today.',
  'bo.error.invalid.line1.required': 'Enter the address.',
  'bo.error.invalid.proof.type.required': 'Choose the type of proof.',
  'bo.error.invalid.proof.date.required': 'Enter the date of the proof.',
  'bo.error.invalid.proof.date.invalid': 'Enter the date of the proof as dd/mm/yyyy.',
  'bo.error.invalid.proof.date.future': 'The date of the proof cannot be after today.',
  'bo.error.invalid.proof.date.received':
    'The date of the proof cannot be after it was received (« Received on »).',
  'bo.error.invalid.postalCode.required': 'Enter the postcode.',
  'bo.error.invalid.city.required': 'Enter the city.',
  'bo.error.invalid.country.required': 'Choose the country.',
  'bo.enter.entry.phone': 'Mobile phone',
  'bo.enter.entry.work': 'Employment status',
  'bo.enter.entry.means': 'Income and wealth',
  'bo.enter.entry.origin': 'Origin of wealth',
  'bo.enter.legend.phone': 'Mobile phone',
  'bo.enter.legend.work': 'Employment status',
  'bo.enter.legend.means': 'Income and wealth',
  'bo.enter.legend.origin': 'Where does their wealth mainly come from?',
  'bo.enter.today.phone': 'In the file today: {{phone}}.',
  'bo.enter.today.phone.none': 'No number in the file today.',
  'bo.enter.today.work': 'In the file today: {{status}}, {{profession}}, sector “{{sector}}”.',
  'bo.enter.today.work.nosector': 'In the file today: {{status}}, {{profession}}.',
  'bo.enter.today.work.none': 'No employment status in the file today.',
  'bo.enter.today.band': 'Today: {{band}}.',
  'bo.enter.today.band.same': 'Today: unchanged.',
  'bo.enter.today.band.none': 'Today: not given.',
  'bo.enter.today.origin': 'Several answers possible. In the file today: {{origins}}.',
  'bo.enter.today.origin.none': 'Several answers possible. No answer in the file today.',
  'bo.enter.work.hint':
    '“Company” appears only for “{{executive}}”; the sector goes for “{{notWorking}}” and “{{student}}”.',
  'bo.enter.means.hint':
    'Six bands per question, set in the parameters (BO-94). These answers also feed lines 10 and 11 of the control: they are computed again on saving.',
  'bo.enter.origin.hint.f':
    '“Other” opens a field to say what. A proof is asked only under enhanced due diligence, by a request to the client.',
  'bo.enter.origin.hint.m':
    '“Other” opens a field to say what. A proof is asked only under enhanced due diligence, by a request to the client.',
  'bo.enter.phone.hint.f':
    'The sign-in e-mail is not changed here: the client changes it in their profile.',
  'bo.enter.phone.hint.m':
    'The sign-in e-mail is not changed here: the client changes it in their profile.',
  'bo.enter.entry.tax': 'Tax residence and tax number',
  'bo.enter.legend.tax': 'Tax residence',
  'bo.enter.today.tax':
    'In the file today: {{residences}}. Every country of the file is listed here.',
  'bo.enter.today.tax.none': 'No tax residence in the file today.',
  'bo.enter.today.tax.tin': '{{country}}, tax number {{tin}}',
  'bo.enter.today.tax.notin': '{{country}}, no tax number (“{{reason}}”)',
  'bo.enter.today.tax.and': '; ',
  'bo.enter.tax.rank.1': 'First country',
  'bo.enter.tax.rank.2': 'Second country',
  'bo.enter.tax.rank.3': 'Third country',
  'bo.enter.tax.rank.4': 'Fourth country',
  'bo.enter.tax.rank.5': 'Fifth country',
  'bo.enter.tax.remove': 'Remove this country',
  'bo.enter.tax.country': 'Country',
  'bo.enter.tax.tin': 'Tax number',
  'bo.enter.tax.tin.has': 'With a number',
  'bo.enter.tax.tin.none': 'No number',
  'bo.enter.tax.tin.in': 'Tax number {{in}}',
  'bo.enter.tax.tin.fr': '13 digits for France.',
  'bo.enter.tax.reason': 'Reason',
  'bo.enter.tax.reason.not_issued': 'This country does not issue tax numbers',
  'bo.enter.tax.reason.not_yet_received': 'Not received yet',
  'bo.enter.tax.reason.other': 'Another reason',
  'bo.enter.tax.reason.detail': 'Give the reason',
  'bo.enter.tax.add': 'Add another country',
  'bo.enter.tax.count': 'Up to 5 countries. {{count}} of 5.',
  'bo.enter.tax.elsewhere': '{{country}} is not the country of their tax address',
  'bo.enter.tax.elsewhere.plural': '{{country}} are not the country of their tax address',
  'bo.enter.tax.elsewhere.f':
    'Their tax address is {{here}}. Check with them: a tax address {{there}} is entered under “Tax address”.',
  'bo.enter.tax.elsewhere.m':
    'Their tax address is {{here}}. Check with them: a tax address {{there}} is entered under “Tax address”.',
  'bo.enter.tax.hint.f':
    'The client alone certifies their tax information: on confirming, they sign the self-certification again in their space. Being a United States citizen or tax resident is not entered here.',
  'bo.enter.tax.hint.m':
    'The client alone certifies their tax information: on confirming, they sign the self-certification again in their space. Being a United States citizen or tax resident is not entered here.',
  'bo.enter.note.tax.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm this information in their space; line 12 of the control waits for it.',
  'bo.enter.note.tax':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm this information in their space.',
  'bo.enter.done.tax': 'Tax residence saved',
  'bo.error.invalid.residences.required': 'Add at least one country of tax residence.',
  'bo.error.invalid.residences.too_many': 'Five countries at most.',
  'bo.error.invalid.residence.country.required': 'Choose the country of each tax residence.',
  'bo.error.invalid.residence.country.duplicate': 'Each country appears once only.',
  'bo.error.invalid.residence.tin.required': 'Enter the tax number, or choose “No number”.',
  'bo.error.invalid.residence.tin.format': 'A French tax number has 13 digits.',
  'bo.error.invalid.residence.reason.required': 'Choose why there is no tax number.',
  'bo.error.invalid.residence.other.required': 'Give the reason there is no tax number.',
  'bo.enter.means.hint.any':
    'Bands set in the parameters (BO-94). These answers also feed lines 10 and 11 of the control: they are computed again on saving.',
  'bo.enter.note.phone.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the number in their space; line 12 of the control waits for it.',
  'bo.enter.note.phone':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm the number in their space.',
  'bo.enter.note.work.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm their employment status in their space; line 12 of the control waits for it.',
  'bo.enter.note.work':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm their employment status in their space.',
  'bo.enter.note.means.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm these answers in their space; line 12 of the control waits for it.',
  'bo.enter.note.means':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm these answers in their space.',
  'bo.enter.note.origin.control':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm this answer in their space; line 12 of the control waits for it.',
  'bo.enter.note.origin':
    'The order is already sent: the subscription keeps its status. {{name}} will confirm this answer in their space.',
  'bo.enter.done.phone': 'Mobile phone saved',
  'bo.enter.done.work': 'Employment status saved',
  'bo.enter.done.means': 'Income and wealth saved',
  'bo.enter.done.origin': 'Origin of wealth saved',
  'bo.enter.done.text.phone.f':
    'On behalf of {{name}}. She will confirm it in her space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.phone.m':
    'On behalf of {{name}}. He will confirm it in his space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.means.f':
    'On behalf of {{name}}. She will confirm them in her space; the subscription stays “{{status}}”.',
  'bo.enter.done.text.means.m':
    'On behalf of {{name}}. He will confirm them in his space; the subscription stays “{{status}}”.',
  'bo.error.invalid.phone.required': 'Enter the mobile number.',
  'bo.error.invalid.phone.invalid':
    'Enter a valid mobile number, with the country code if it is not France.',
  'bo.error.invalid.phone.masked': 'Enter the new number in full.',
  'bo.error.invalid.sector.unknown_choice':
    'This sector is no longer in the parameters (BO-94): choose another.',
  'bo.error.invalid.incomeBand.unknown_choice':
    'This band is no longer in the parameters (BO-94): choose another.',
  'bo.error.invalid.netWealthBand.unknown_choice':
    'This band is no longer in the parameters (BO-94): choose another.',
  'bo.error.invalid.financialAssetsBand.unknown_choice':
    'This band is no longer in the parameters (BO-94): choose another.',
  'bo.error.invalid.debtServiceBand.unknown_choice':
    'This band is no longer in the parameters (BO-94): choose another.',
  'bo.error.invalid.professionalStatus.required': 'Choose the employment status.',
  'bo.error.invalid.profession.required': 'Enter the profession.',
  'bo.error.invalid.sector.required': 'Choose the business sector.',
  'bo.error.invalid.company.required': 'Enter the company.',
  'bo.error.invalid.incomeBand.required': 'Choose the annual household income.',
  'bo.error.invalid.netWealthBand.required': 'Choose the net wealth.',
  'bo.error.invalid.financialAssetsBand.required': 'Choose the financial investments.',
  'bo.error.invalid.debtServiceBand.required': 'Choose the loan repayments per year.',
  'bo.error.invalid.sourceOfFunds.required': 'Tick at least one origin of wealth.',
  'bo.error.invalid.sourceOfFundsDetail.required': 'Describe the other origin of wealth.',
}

/**
 * PAR-22 « Dossier de la société », the adviser's entry (D2 v215 `PAR-22-societe-saisie` and
 * `PAR-22-societe-cas`, #1290): the graph's links, the register compared, the people and the
 * signature rule, what is left before sending, an American person, a company already followed.
 */
export const partnerCompanyEditFr = {
  // Step 1: a company already followed (12).
  'partner.company.find.refused.other_firm':
    'Cette société a déjà un dossier chez 1vest, suivi par un autre cabinet. Elle ne peut pas être ajoutée ici. Si elle change de cabinet, son représentant légal le demande depuis son espace ; 1vest vous la rattache ensuite.',
  'partner.company.find.followed':
    'Déjà suivie par votre cabinet, dans le foyer {{household}}, par {{adviser}}.',
  'partner.company.find.followed.you': 'Déjà suivie par vous, dans le foyer {{household}}.',
  'partner.company.find.followed.you.plain': 'Déjà suivie par vous.',
  'partner.company.find.followed.adviser': 'Déjà suivie par votre cabinet, par {{adviser}}.',
  'partner.company.find.followed.household':
    'Déjà suivie par votre cabinet, dans le foyer {{household}}.',
  'partner.company.find.followed.plain': 'Déjà suivie par votre cabinet.',
  'partner.company.find.followed.open': 'Ouvrir la fiche de {{name}}',
  'partner.company.find.followed.open.vowel': 'Ouvrir la fiche d’{{name}}',
  'partner.company.find.followed.own': 'Ouvrir sa fiche',

  // Step 2: the register compared (2, 3).
  'partner.company.edit.register.who.alone': '{{name}} seul',
  'partner.company.edit.register.who.alone.share': '{{name}} seul, avec {{share}} du capital',
  'partner.company.edit.register.gap':
    'Votre déclaration diffère du registre des bénéficiaires effectifs. Le registre indique {{who}}. Vérifiez les statuts ; si votre déclaration est la bonne, continuez : la conformité de 1vest traitera l’écart.',
  'partner.company.edit.register.unavailable':
    'Le registre des bénéficiaires effectifs ne répond pas. Votre déclaration est enregistrée ; elle sera comparée au registre dès qu’il répondra, et un écart vous serait signalé ici et par notification. Vous pouvez continuer.',
  'partner.company.edit.register.none':
    'Aucune inscription au registre pour {{company}}. Une société doit déclarer ses bénéficiaires effectifs au registre. Continuez avec votre déclaration et les statuts ; la conformité de 1vest demandera la preuve du dépôt au représentant légal.',
  'partner.company.edit.register.line.named': 'qui le nomme bénéficiaire effectif',
  'partner.company.edit.register.line':
    'Écart avec le registre des bénéficiaires effectifs, {{said}}',
  'partner.company.edit.register.line.share': 'qui indique {{share}}',
  'partner.company.edit.register.line.on':
    'Écart avec le registre des bénéficiaires effectifs, {{said}} au {{date}}',
  'partner.company.edit.register.line.absent':
    'Écart avec le registre des bénéficiaires effectifs, qui ne le nomme pas',
  'partner.company.edit.gap': 'Écart',

  // Step 2: the lines under the graph (2).
  'partner.company.edit.share.owns_capital': '{{percent}} du capital',
  'partner.company.edit.share.owns_capital.bare': 'du capital',
  'partner.company.edit.share.owns_voting_rights': '{{percent}} des droits de vote',
  'partner.company.edit.share.owns_voting_rights.bare': 'des droits de vote',
  'partner.company.edit.share.usufruct': 'usufruit de {{percent}}',
  'partner.company.edit.share.usufruct.bare': 'usufruit',
  'partner.company.edit.share.bare_ownership': 'nue-propriété de {{percent}}',
  'partner.company.edit.share.bare_ownership.bare': 'nue-propriété',
  'partner.company.edit.share.controls': 'contrôle par un autre moyen',
  'partner.company.edit.share.controls.bare': 'contrôle par un autre moyen',
  'partner.company.edit.line.proposed': 'Proposé, à valider · lu sur {{source}}',
  'partner.company.edit.line.proposed.bare': 'Proposé, à valider',
  'partner.company.edit.line.yours': 'Saisi par vous',
  'partner.company.edit.line.yours.from': 'Saisi par vous, d’après {{source}}',
  'partner.company.edit.line.below': 'sous 25 % : pas bénéficiaire effectif',
  'partner.company.edit.legend.yours': 'Saisi par vous, à confirmer',
  'partner.company.edit.legend.ubo': 'Bénéficiaire effectif et sa chaîne',
  'partner.company.edit.verify': 'Vérifier',
  'partner.company.edit.to_verify': 'À vérifier',
  'partner.company.edit.back_to_client': 'Retour à la fiche client',

  // Step 2: nothing declared (4).
  'partner.company.edit.empty':
    'Aucun détenteur déclaré. Commencez par les statuts : leur lecture propose les associés.',
  'partner.company.edit.empty.held':
    'Déclarez au moins un détenteur ou une personne qui contrôle la société.',

  // Step 2: the articles dropped and read (9).
  'partner.company.edit.articles.drop': 'Déposez les statuts à jour de la société',
  'partner.company.edit.articles.hint': 'PDF · signés et certifiés conformes · 20 Mo au plus',
  'partner.company.edit.articles.reading':
    'Lecture automatique en cours… vous pouvez continuer à remplir',
  'partner.company.edit.articles.read': 'Lus automatiquement · {{count}} liens à vérifier',
  'partner.company.edit.articles.read.one': 'Lus automatiquement · 1 lien à vérifier',
  'partner.company.edit.articles.read.none': 'Lus automatiquement · rien à vérifier',

  // The link panel (1, 1 b).
  'partner.company.edit.panel.lead': 'D’abord, le document qui le prouve',
  'partner.company.edit.panel.doc.articles': 'Statuts à jour',
  'partner.company.edit.panel.doc.extract': 'Extrait du registre du {{date}}',
  'partner.company.edit.panel.doc.extract.why': 'Il ne donne pas la répartition du capital',
  'partner.company.edit.panel.doc.add': 'Ajouter un document (table de capitalisation, pacte)',
  'partner.company.edit.panel.read': 'Lu sur {{source}}',
  'partner.company.edit.panel.read.page': 'Lu sur {{source}}, page {{page}}',
  'partner.company.edit.panel.failed': 'L’enregistrement n’a pas pu se faire. Réessayez.',
  'partner.company.edit.panel.invalid': 'Cette valeur n’est pas reconnue.',
  'partner.company.edit.panel.type.required': 'Choisissez la nature du lien.',
  'partner.company.edit.panel.since': 'Depuis le (facultatif)',
  'partner.company.edit.panel.note':
    'Le lien entre dans le graphe avec « Saisi par vous ». {{name}} le confirme avec le dossier ; la conformité de 1vest le compare au registre. Sa fiche se complète à l’étape 3 « Personnes ».',
  'partner.company.edit.panel.verify': 'Valider le lien lu',
  'partner.company.edit.panel.validate': 'Valider',
  'partner.company.edit.panel.remove': 'Retirer le lien',
  'partner.company.edit.panel.discard': 'Écarter la proposition',
  'partner.company.edit.panel.find': 'Numéro SIREN ou nom de l’entité',
  'partner.company.edit.panel.find.help':
    'Une société française se retrouve au registre national des entreprises, comme à l’étape 1 : sa carte donne SIREN, siège et dirigeants.',
  'partner.company.edit.panel.find.go': 'Rechercher',
  'partner.company.edit.panel.find.none':
    'Aucune entité de la démonstration ne répond à cette recherche.',
  'partner.company.edit.panel.find.legend': 'Entités trouvées',
  'partner.company.edit.panel.foreign': 'Saisir une entité étrangère',
  'partner.company.edit.panel.foreign.note':
    'Une entité étrangère se saisit à la main : nom, pays, numéro d’immatriculation, avec un extrait de son registre à déposer.',

  // Step 3: the people (5, 6, 7, 13).
  'partner.company.edit.person.add': 'Ajouter une personne',
  'partner.company.edit.person.add.submit': 'Ajouter la personne',
  'partner.company.edit.person.edit': 'Modifier {{name}}',
  'partner.company.edit.person.save': 'Enregistrer',
  'partner.company.edit.person.remove': 'Retirer',
  'partner.company.edit.person.fn': 'Fonction dans la société',
  'partner.company.edit.person.fn.register': 'Lu sur l’extrait du registre',
  'partner.company.edit.person.birth': 'Date de naissance',
  'partner.company.edit.person.roles': 'Rôles',
  'partner.company.edit.person.role.representative': 'Représentant légal · d’après le registre',
  'partner.company.edit.person.role.signatory': 'Signataire',
  'partner.company.edit.person.role.signatory.register': 'D’après le registre',
  'partner.company.edit.person.role.owner': 'Bénéficiaire effectif · calculé d’après le graphe',
  'partner.company.edit.person.role.owner.share':
    'Bénéficiaire effectif · calculé d’après le graphe ({{share}})',
  'partner.company.edit.person.error.birth':
    'Saisissez une date de naissance au format JJ/MM/AAAA.',
  'partner.company.edit.person.error.roles': 'Cochez au moins un rôle.',
  'partner.company.edit.person.from_client': 'Reprise de son dossier de client',
  'partner.company.edit.person.answered': 'Répondu par lui dans son dossier',
  'partner.company.edit.person.locked':
    'Ces deux valeurs viennent de son dossier de client : elles ne se changent pas ici.',
  'partner.company.edit.person.locked.end': ' ; la société reprend la nouvelle valeur.',
  'partner.company.edit.person.update': 'Mettre à jour le dossier de {{name}}',
  'partner.company.edit.person.update.vowel': 'Mettre à jour le dossier d’{{name}}',
  'partner.company.edit.person.piece.drop': 'Déposez la pièce d’identité de {{name}}',
  'partner.company.edit.person.piece.this': 'cette personne',
  'partner.company.edit.person.piece.hint': 'PDF, JPEG ou PNG · recto et verso · 20 Mo au plus',
  'partner.company.edit.person.piece.read':
    'Lu automatiquement : nom, prénoms, date de naissance, numéro, validité',
  'partner.company.edit.person.piece.unread': 'Déposée · rien n’a pu être lu, saisissez les champs',
  'partner.company.edit.person.piece.replace': 'Remplacer {{name}}',
  'partner.company.edit.person.piece.number': 'Numéro de la pièce',
  'partner.company.edit.person.piece.valid': 'Valide jusqu’au',
  'partner.company.edit.person.piece.mark': 'Lue sur la pièce déposée par vous',
  'partner.company.edit.person.piece.checked': '{{id}} · champs vérifiés par vous',
  'partner.company.edit.person.piece.without': 'Si vous ne l’avez pas',
  'partner.company.edit.person.piece.now': 'Je la dépose maintenant',
  'partner.company.edit.person.piece.rep': '{{name}} la fournira',
  'partner.company.edit.person.piece.rep.desc':
    'Elle sera demandée avec le dossier de la société, dans son espace',
  'partner.company.edit.person.piece.by': 'À fournir par {{name}}',
  'partner.company.edit.person.pep.by': 'À déclarer par {{name}} en confirmant le dossier',
  'partner.company.edit.person.direct': '{{share}}, en direct',
  'partner.company.edit.person.nationality': 'Nationalité',
  'partner.company.edit.person.note':
    '{{name}} n’a pas de compte et ne reçoit rien. La question « fonction publique importante » est posée à {{rep}}, qui y répond en confirmant le dossier.',
  'partner.company.edit.us.badge': 'Personne américaine (US person)',
  'partner.company.edit.us.banner':
    'Cette situation est prévue. Avec une personne américaine parmi ses signataires ou ses bénéficiaires effectifs, la souscription de la société ne peut pas se poursuivre en ligne : elle est traitée avec l’équipe de 1vest. Vous pouvez finir et envoyer le dossier.',

  // Step 3: the signature rule (8).
  'partner.company.edit.rule.title': 'Règle de signature de la société',
  'partner.company.edit.rule.save': 'Enregistrer',
  'partner.company.edit.rule.one': 'Un signataire seul',
  'partner.company.edit.rule.one.desc': 'Le président engage seul la société.',
  'partner.company.edit.rule.two': 'Deux signataires ensemble',
  'partner.company.edit.rule.two.desc': 'D’après les statuts ou une délégation.',
  'partner.company.edit.rule.who.one': 'Qui signe',
  'partner.company.edit.rule.who.two': 'Qui signe ensemble',
  'partner.company.edit.rule.two.few':
    'Il faut au moins deux personnes marquées « Signataire » : ajoutez-en une, ou cochez le rôle sur sa carte.',
  'partner.company.edit.rule.proof': 'Ce qui le prévoit',
  'partner.company.edit.rule.clause': 'Une clause des statuts',
  'partner.company.edit.rule.clause.desc': 'Indiquez l’article',
  'partner.company.edit.rule.clause.none': 'Déposez d’abord les statuts à l’étape 2',
  'partner.company.edit.rule.delegation': 'Une délégation de pouvoirs',
  'partner.company.edit.rule.delegation.desc': 'Déposez-la : 1vest la vérifie',
  'partner.company.edit.rule.delegation.drop': 'Déposez la délégation de pouvoirs',
  'partner.company.edit.rule.delegation.filed': 'Déposée',
  'partner.company.edit.rule.article': 'Article de {{title}}',
  'partner.company.edit.rule.note':
    'Sans clause ni délégation, la règle est « Saisie par vous » et sa preuve reste à donner avant l’envoi. 1vest accepte les pouvoirs de chaque signataire.',
  'partner.company.edit.rule.error.one_of_n': 'Choisissez la personne qui signe.',
  'partner.company.edit.rule.error.two_of_n': 'Choisissez deux personnes qui signent ensemble.',
  'partner.company.edit.rule.error.not_signatory':
    'Une des personnes choisies n’est plus signataire. Rechargez la page.',
  'partner.company.edit.rule.from.clause': 'D’après les statuts, {{article}}',
  'partner.company.edit.rule.from.delegation': 'D’après la délégation déposée le {{date}}',
  'partner.company.edit.rule.from.delegation.plain': 'D’après la délégation déposée',
  'partner.company.edit.rule.from.yours': 'Saisi par vous',

  // What is left (10, 10 b, 10 c).
  'partner.company.edit.todo.articles.meta': 'Étape 2 · à déposer',
  'partner.company.edit.todo.rule': 'Preuve de la règle de signature',
  'partner.company.edit.todo.rule.meta': 'Étape 3 · {{rule}}, sans clause ni délégation lue',
  'partner.company.edit.todo.rule.one_of_n': 'un signataire seul',
  'partner.company.edit.todo.rule.two_of_n': 'deux signataires ensemble',
  'partner.company.edit.todo.rule.delegation': 'une délégation de pouvoirs',
  'partner.company.edit.todo.piece': 'Pièce d’identité de {{name}}',
  'partner.company.edit.todo.left.people': 'Étape 3 · laissée au représentant légal',
  'partner.company.edit.todo.left.identity': 'Étape 1 · laissée au représentant légal',
  'partner.company.edit.todo.left.ownership': 'Étape 2 · laissée au représentant légal',
  'partner.company.edit.todo.left.funds': 'Étape 5 · laissée au représentant légal',
  'partner.company.edit.todo.rail': 'À compléter : {{what}}',
  'partner.company.edit.todo.rail.articles': 'statuts à déposer',
  'partner.company.edit.todo.rail.rule': 'preuve de la règle de signature',
  'partner.company.edit.send.lead':
    'Encore {{count}} éléments à donner de votre côté avant l’envoi.',
  'partner.company.edit.send.lead.one': 'Encore 1 élément à donner de votre côté avant l’envoi.',
  'partner.company.edit.send.held': 'Encore {{count}} éléments à donner : {{what}}.',
  'partner.company.edit.send.held.one': 'Encore 1 élément à donner : {{what}}.',
  'partner.company.edit.send.you': 'À vous',
  'partner.company.edit.send.drop': 'Déposer',
  'partner.company.edit.send.complete': 'Compléter',
  'partner.company.edit.closed.sent':
    'Dossier envoyé à {{name}} le {{date}}. Il le confirme dans son espace. Vous ne pouvez plus le modifier ; s’il signale une erreur, vous la corrigez depuis sa fiche (« Erreur signalée »).',
  'partner.company.edit.closed.sent.f':
    'Dossier envoyé à {{name}} le {{date}}. Elle le confirme dans son espace. Vous ne pouvez plus le modifier ; si elle signale une erreur, vous la corrigez depuis sa fiche (« Erreur signalée »).',
  'partner.company.edit.closed.review':
    'En vérification chez 1vest depuis le {{date}}. Rien ne se modifie pendant la vérification. Si 1vest demande un élément, il vous est demandé ici et sur la fiche du client.',
  // The file sent, on a phone (11).
  'partner.company.edit.sent.bar': 'Dossier envoyé',

  // Step 5: the RIB read (9).
  'partner.company.edit.rib.unreadable': 'Lu automatiquement · aucun IBAN valide trouvé',
  'partner.company.edit.rib.other': 'Lu automatiquement · {{iban}} (fictif)',
  'partner.company.edit.rib.replace': 'Remplacer',
  'partner.company.edit.rib.badge.unreadable': 'Illisible',
  'partner.company.edit.rib.badge.other': 'Autre titulaire',
  'partner.company.edit.rib.unreadable.banner':
    'Aucun IBAN valide n’a été lu sur ce relevé. Déposez un relevé d’identité bancaire lisible, au nom de la société : la page entière, sans recadrage.',
  'partner.company.edit.rib.other.banner':
    'Ce compte est au nom de {{name}}, pas de la société. {{company}} paie depuis un compte à son nom. Déposez le relevé d’identité bancaire de la société.',
  'partner.company.edit.rib.other.banner.vowel':
    'Ce compte est au nom d’{{name}}, pas de la société. {{company}} paie depuis un compte à son nom. Déposez le relevé d’identité bancaire de la société.',
  'partner.company.edit.rib.held':
    'Déposez un relevé d’identité bancaire lisible de la société pour continuer.',
  // PAR-31 by a company (D2 v215 `PAR-22-societe-cas` 14 to 17).
  'partner.journey.company.card.at_rep':
    'dossier chez {{name}}, à confirmer : la souscription peut se préparer en parallèle',
  'partner.journey.company.card.us': 'traitée avec l’équipe de 1vest',
  'partner.journey.company.card.complete': 'Compléter le dossier de {{company}}',
  'partner.journey.company.card.complete.vowel': 'Compléter le dossier d’{{company}}',
  'partner.journey.company.todo.finish': 'Terminer et envoyer le dossier de la société',
  'partner.journey.company.todo.finish.meta': 'Étape {{step}} sur 6 · enregistré le {{date}}',
  'partner.journey.company.todo.finish.meta.plain': 'Étape {{step}} sur 6',
  'partner.journey.company.todo.finish.action': 'Reprendre le dossier',
  'partner.journey.company.todo.after': 'Après votre envoi',
  'partner.journey.company.todo.done': 'Fait',
  'partner.journey.company.todo.by': 'Par {{name}}, le {{date}}',
  'partner.journey.company.held.unsent': 'Envoyez d’abord le dossier de la société.',
  'partner.journey.company.banner.details': 'Détails',
  'partner.journey.company.banner.line': '{{company}} · signataire {{name}}',
  'partner.journey.company.followed_by': '{{signer}} · suivi par {{adviser}}',
  'partner.journey.company.card.at_rep.short': 'dossier chez lui, à confirmer',
  'partner.journey.company.card.at_rep.short.f': 'dossier chez elle, à confirmer',
  'partner.journey.company.signer.none.short': 'Signataire à désigner',
  'partner.journey.company.kind.short.operating_company': 'société opérationnelle',
  'partner.journey.company.kind.short.family_holding': 'holding',
  'partner.journey.company.kind.short.listed': 'société cotée',
  'partner.journey.company.kind.short.regulated': 'entité régulée',
  'partner.journey.company.kind.short.investment_fund': 'fonds',
  'partner.journey.company.kind.short.association': 'association',
  'partner.journey.company.kind.short.other': 'société',
  'partner.journey.company.banner.at_rep': 'Chez {{name}}, à confirmer',
  'partner.journey.company.banner.file': 'Dossier de la société',
  'partner.journey.subscriber.self_signs': '{{file}} · signe lui-même',
  'partner.journey.subscriber.self_signs.f': '{{file}} · signe elle-même',
  'partner.journey.company.fixed': 'Fixé par le brouillon',
}

export const partnerCompanyEditEn: Record<keyof typeof partnerCompanyEditFr, string> = {
  'partner.company.find.refused.other_firm':
    'This company already has a file with 1vest, followed by another firm. It cannot be added here. If it changes firm, its legal representative asks from their space; 1vest then links it to you.',
  'partner.company.find.followed':
    'Already followed by your firm, in the {{household}} household, by {{adviser}}.',
  'partner.company.find.followed.you': 'Already followed by you, in the {{household}} household.',
  'partner.company.find.followed.you.plain': 'Already followed by you.',
  'partner.company.find.followed.adviser': 'Already followed by your firm, by {{adviser}}.',
  'partner.company.find.followed.household':
    'Already followed by your firm, in the {{household}} household.',
  'partner.company.find.followed.plain': 'Already followed by your firm.',
  'partner.company.find.followed.open': 'Open {{name}}’s client record',
  'partner.company.find.followed.open.vowel': 'Open {{name}}’s client record',
  'partner.company.find.followed.own': 'Open their client record',

  'partner.company.edit.register.who.alone': '{{name}} alone',
  'partner.company.edit.register.who.alone.share': '{{name}} alone, with {{share}} of the capital',
  'partner.company.edit.register.gap':
    'Your declaration differs from the register of beneficial owners. The register shows {{who}}. Check the articles; if your declaration is right, continue: 1vest’s compliance will handle the gap.',
  'partner.company.edit.register.unavailable':
    'The register of beneficial owners is not answering. Your declaration is saved; it will be compared with the register as soon as it answers, and a gap would be shown here and by notification. You can continue.',
  'partner.company.edit.register.none':
    'No entry in the register for {{company}}. A company must declare its beneficial owners to the register. Continue with your declaration and the articles; 1vest’s compliance will ask the legal representative for proof of filing.',
  'partner.company.edit.register.line.named': 'which names them a beneficial owner',
  'partner.company.edit.register.line': 'Gap with the register of beneficial owners, {{said}}',
  'partner.company.edit.register.line.share': 'which shows {{share}}',
  'partner.company.edit.register.line.on':
    'Gap with the register of beneficial owners, {{said}} on {{date}}',
  'partner.company.edit.register.line.absent':
    'Gap with the register of beneficial owners, which does not name them',
  'partner.company.edit.gap': 'Gap',

  'partner.company.edit.share.owns_capital': '{{percent}} of the capital',
  'partner.company.edit.share.owns_capital.bare': 'of the capital',
  'partner.company.edit.share.owns_voting_rights': '{{percent}} of the voting rights',
  'partner.company.edit.share.owns_voting_rights.bare': 'of the voting rights',
  'partner.company.edit.share.usufruct': 'usufruct of {{percent}}',
  'partner.company.edit.share.usufruct.bare': 'usufruct',
  'partner.company.edit.share.bare_ownership': 'bare ownership of {{percent}}',
  'partner.company.edit.share.bare_ownership.bare': 'bare ownership',
  'partner.company.edit.share.controls': 'control by other means',
  'partner.company.edit.share.controls.bare': 'control by other means',
  'partner.company.edit.line.proposed': 'Proposed, to validate · read on {{source}}',
  'partner.company.edit.line.proposed.bare': 'Proposed, to validate',
  'partner.company.edit.line.yours': 'Entered by you',
  'partner.company.edit.line.yours.from': 'Entered by you, from {{source}}',
  'partner.company.edit.line.below': 'under 25%: not a beneficial owner',
  'partner.company.edit.legend.yours': 'Entered by you, to confirm',
  'partner.company.edit.legend.ubo': 'Beneficial owner and their chain',
  'partner.company.edit.verify': 'Check',
  'partner.company.edit.to_verify': 'To check',
  'partner.company.edit.back_to_client': 'Back to the client record',

  'partner.company.edit.empty':
    'No holder declared. Start with the articles: reading them proposes the shareholders.',
  'partner.company.edit.empty.held':
    'Declare at least one holder or one person who controls the company.',

  'partner.company.edit.articles.drop': 'Drop the company’s up-to-date articles',
  'partner.company.edit.articles.hint': 'PDF · signed and certified true · 20 MB at most',
  'partner.company.edit.articles.reading': 'Reading automatically… you can keep filling in',
  'partner.company.edit.articles.read': 'Read automatically · {{count}} links to check',
  'partner.company.edit.articles.read.one': 'Read automatically · 1 link to check',
  'partner.company.edit.articles.read.none': 'Read automatically · nothing to check',

  'partner.company.edit.panel.lead': 'First, the document that proves it',
  'partner.company.edit.panel.doc.articles': 'Up-to-date articles',
  'partner.company.edit.panel.doc.extract': 'Register extract of {{date}}',
  'partner.company.edit.panel.doc.extract.why': 'It does not give the split of the capital',
  'partner.company.edit.panel.doc.add': 'Add a document (cap table, shareholders’ agreement)',
  'partner.company.edit.panel.read': 'Read on {{source}}',
  'partner.company.edit.panel.read.page': 'Read on {{source}}, page {{page}}',
  'partner.company.edit.panel.failed': 'It could not be saved. Try again.',
  'partner.company.edit.panel.invalid': 'This value is not recognised.',
  'partner.company.edit.panel.type.required': 'Choose the nature of the link.',
  'partner.company.edit.panel.since': 'Since (optional)',
  'partner.company.edit.panel.note':
    'The link enters the graph marked « Entered by you ». {{name}} confirms it with the file; 1vest’s compliance compares it with the register. Their card is completed at step 3 « People ».',
  'partner.company.edit.panel.verify': 'Validate the link read',
  'partner.company.edit.panel.validate': 'Validate',
  'partner.company.edit.panel.remove': 'Remove the link',
  'partner.company.edit.panel.discard': 'Discard the proposal',
  'partner.company.edit.panel.find': 'SIREN number or name of the entity',
  'partner.company.edit.panel.find.help':
    'A French company is found in the national business register, as at step 1: its card gives SIREN, registered office and officers.',
  'partner.company.edit.panel.find.go': 'Search',
  'partner.company.edit.panel.find.none': 'No entity of the demonstration matches this search.',
  'partner.company.edit.panel.find.legend': 'Entities found',
  'partner.company.edit.panel.foreign': 'Enter a foreign entity',
  'partner.company.edit.panel.foreign.note':
    'A foreign entity is entered by hand: name, country, registration number, with an extract of its register to drop.',

  'partner.company.edit.person.add': 'Add a person',
  'partner.company.edit.person.add.submit': 'Add the person',
  'partner.company.edit.person.edit': 'Edit {{name}}',
  'partner.company.edit.person.save': 'Save',
  'partner.company.edit.person.remove': 'Remove',
  'partner.company.edit.person.fn': 'Role in the company',
  'partner.company.edit.person.fn.register': 'Read on the register extract',
  'partner.company.edit.person.birth': 'Date of birth',
  'partner.company.edit.person.roles': 'Roles',
  'partner.company.edit.person.role.representative': 'Legal representative · from the register',
  'partner.company.edit.person.role.signatory': 'Signatory',
  'partner.company.edit.person.role.signatory.register': 'From the register',
  'partner.company.edit.person.role.owner': 'Beneficial owner · computed from the graph',
  'partner.company.edit.person.role.owner.share':
    'Beneficial owner · computed from the graph ({{share}})',
  'partner.company.edit.person.error.birth': 'Enter a date of birth as DD/MM/YYYY.',
  'partner.company.edit.person.error.roles': 'Tick at least one role.',
  'partner.company.edit.person.from_client': 'Taken from their client file',
  'partner.company.edit.person.answered': 'Answered by them in their file',
  'partner.company.edit.person.locked':
    'These two values come from their client file: they are not changed here.',
  'partner.company.edit.person.locked.end': '; the company takes the new value.',
  'partner.company.edit.person.update': 'Update {{name}}’s file',
  'partner.company.edit.person.update.vowel': 'Update {{name}}’s file',
  'partner.company.edit.person.piece.drop': 'Drop {{name}}’s identity document',
  'partner.company.edit.person.piece.this': 'this person',
  'partner.company.edit.person.piece.hint': 'PDF, JPEG or PNG · front and back · 20 MB at most',
  'partner.company.edit.person.piece.read':
    'Read automatically: surname, first names, date of birth, number, validity',
  'partner.company.edit.person.piece.unread': 'Dropped · nothing could be read, enter the fields',
  'partner.company.edit.person.piece.replace': 'Replace {{name}}',
  'partner.company.edit.person.piece.number': 'Document number',
  'partner.company.edit.person.piece.valid': 'Valid until',
  'partner.company.edit.person.piece.mark': 'Read on the document you dropped',
  'partner.company.edit.person.piece.checked': '{{id}} · fields checked by you',
  'partner.company.edit.person.piece.without': 'If you do not have it',
  'partner.company.edit.person.piece.now': 'I drop it now',
  'partner.company.edit.person.piece.rep': '{{name}} will give it',
  'partner.company.edit.person.piece.rep.desc':
    'It will be asked for with the company’s file, in their space',
  'partner.company.edit.person.piece.by': 'To be given by {{name}}',
  'partner.company.edit.person.pep.by': 'To be declared by {{name}} when confirming the file',
  'partner.company.edit.person.direct': '{{share}}, directly',
  'partner.company.edit.person.nationality': 'Nationality',
  'partner.company.edit.person.note':
    '{{name}} has no account and receives nothing. The question « prominent public function » is asked of {{rep}}, who answers it when confirming the file.',
  'partner.company.edit.us.badge': 'US person',
  'partner.company.edit.us.banner':
    'This situation is expected. With a US person among its signatories or beneficial owners, the company’s subscription cannot continue online: it is handled with 1vest’s team. You can finish and send the file.',

  'partner.company.edit.rule.title': 'Signature rule of the company',
  'partner.company.edit.rule.save': 'Save',
  'partner.company.edit.rule.one': 'One signatory alone',
  'partner.company.edit.rule.one.desc': 'The president binds the company alone.',
  'partner.company.edit.rule.two': 'Two signatories together',
  'partner.company.edit.rule.two.desc': 'Under the articles or a delegation.',
  'partner.company.edit.rule.who.one': 'Who signs',
  'partner.company.edit.rule.who.two': 'Who signs together',
  'partner.company.edit.rule.two.few':
    'At least two people marked « Signatory » are needed: add one, or tick the role on their card.',
  'partner.company.edit.rule.proof': 'What provides for it',
  'partner.company.edit.rule.clause': 'A clause of the articles',
  'partner.company.edit.rule.clause.desc': 'Give the article',
  'partner.company.edit.rule.clause.none': 'Drop the articles at step 2 first',
  'partner.company.edit.rule.delegation': 'A delegation of powers',
  'partner.company.edit.rule.delegation.desc': 'Drop it: 1vest checks it',
  'partner.company.edit.rule.delegation.drop': 'Drop the delegation of powers',
  'partner.company.edit.rule.delegation.filed': 'Dropped',
  'partner.company.edit.rule.article': 'Article of {{title}}',
  'partner.company.edit.rule.note':
    'Without a clause or a delegation, the rule is « Entered by you » and its proof is still to give before sending. 1vest accepts each signatory’s powers.',
  'partner.company.edit.rule.error.one_of_n': 'Choose the person who signs.',
  'partner.company.edit.rule.error.two_of_n': 'Choose two people who sign together.',
  'partner.company.edit.rule.error.not_signatory':
    'One of the people chosen is no longer a signatory. Reload the page.',
  'partner.company.edit.rule.from.clause': 'Under the articles, {{article}}',
  'partner.company.edit.rule.from.delegation': 'Under the delegation dropped on {{date}}',
  'partner.company.edit.rule.from.delegation.plain': 'Under the delegation dropped',
  'partner.company.edit.rule.from.yours': 'Entered by you',

  'partner.company.edit.todo.articles.meta': 'Step 2 · to drop',
  'partner.company.edit.todo.rule': 'Proof of the signature rule',
  'partner.company.edit.todo.rule.meta': 'Step 3 · {{rule}}, with no clause or delegation read',
  'partner.company.edit.todo.rule.one_of_n': 'one signatory alone',
  'partner.company.edit.todo.rule.two_of_n': 'two signatories together',
  'partner.company.edit.todo.rule.delegation': 'a delegation of powers',
  'partner.company.edit.todo.piece': 'Identity document of {{name}}',
  'partner.company.edit.todo.left.people': 'Step 3 · left to the legal representative',
  'partner.company.edit.todo.left.identity': 'Step 1 · left to the legal representative',
  'partner.company.edit.todo.left.ownership': 'Step 2 · left to the legal representative',
  'partner.company.edit.todo.left.funds': 'Step 5 · left to the legal representative',
  'partner.company.edit.todo.rail': 'To complete: {{what}}',
  'partner.company.edit.todo.rail.articles': 'articles to drop',
  'partner.company.edit.todo.rail.rule': 'proof of the signature rule',
  'partner.company.edit.send.lead': '{{count}} more items to give on your side before sending.',
  'partner.company.edit.send.lead.one': '1 more item to give on your side before sending.',
  'partner.company.edit.send.held': '{{count}} more items to give: {{what}}.',
  'partner.company.edit.send.held.one': '1 more item to give: {{what}}.',
  'partner.company.edit.send.you': 'Your turn',
  'partner.company.edit.send.drop': 'Drop',
  'partner.company.edit.send.complete': 'Complete',
  'partner.company.edit.closed.sent':
    'File sent to {{name}} on {{date}}. He confirms it in his space. You can no longer change it; if he reports an error, you correct it from his record (« Error reported »).',
  'partner.company.edit.closed.sent.f':
    'File sent to {{name}} on {{date}}. She confirms it in her space. You can no longer change it; if she reports an error, you correct it from her record (« Error reported »).',
  'partner.company.edit.closed.review':
    'Being checked by 1vest since {{date}}. Nothing changes during the check. If 1vest asks for an item, it is asked of you here and on the client’s record.',
  'partner.company.edit.sent.bar': 'File sent',
  'partner.company.edit.rib.unreadable': 'Read automatically · no valid IBAN found',
  'partner.company.edit.rib.other': 'Read automatically · {{iban}} (fictitious)',
  'partner.company.edit.rib.replace': 'Replace',
  'partner.company.edit.rib.badge.unreadable': 'Unreadable',
  'partner.company.edit.rib.badge.other': 'Other holder',
  'partner.company.edit.rib.unreadable.banner':
    'No valid IBAN was read on this statement. Drop a legible bank details statement in the company’s name: the whole page, uncropped.',
  'partner.company.edit.rib.other.banner':
    'This account is in the name of {{name}}, not the company’s. {{company}} pays from an account in its own name. Drop the company’s bank details statement.',
  'partner.company.edit.rib.other.banner.vowel':
    'This account is in the name of {{name}}, not the company’s. {{company}} pays from an account in its own name. Drop the company’s bank details statement.',
  'partner.company.edit.rib.held':
    'Drop a legible bank details statement of the company to continue.',
  'partner.journey.company.card.at_rep':
    'file with {{name}}, to confirm: the subscription can be prepared meanwhile',
  'partner.journey.company.card.us': 'handled with 1vest’s team',
  'partner.journey.company.card.complete': 'Complete {{company}}’s file',
  'partner.journey.company.card.complete.vowel': 'Complete {{company}}’s file',
  'partner.journey.company.todo.finish': 'Finish and send the company’s file',
  'partner.journey.company.todo.finish.meta': 'Step {{step}} of 6 · saved on {{date}}',
  'partner.journey.company.todo.finish.meta.plain': 'Step {{step}} of 6',
  'partner.journey.company.todo.finish.action': 'Resume the file',
  'partner.journey.company.todo.after': 'After you send it',
  'partner.journey.company.todo.done': 'Done',
  'partner.journey.company.todo.by': 'By {{name}}, on {{date}}',
  'partner.journey.company.held.unsent': 'Send the company’s file first.',
  'partner.journey.company.banner.details': 'Details',
  'partner.journey.company.banner.line': '{{company}} · signatory {{name}}',
  'partner.journey.company.followed_by': '{{signer}} · followed by {{adviser}}',
  'partner.journey.company.card.at_rep.short': 'file with him, to be confirmed',
  'partner.journey.company.card.at_rep.short.f': 'file with her, to be confirmed',
  'partner.journey.company.signer.none.short': 'Signatory to be named',
  'partner.journey.company.kind.short.operating_company': 'operating company',
  'partner.journey.company.kind.short.family_holding': 'holding',
  'partner.journey.company.kind.short.listed': 'listed company',
  'partner.journey.company.kind.short.regulated': 'regulated entity',
  'partner.journey.company.kind.short.investment_fund': 'fund',
  'partner.journey.company.kind.short.association': 'association',
  'partner.journey.company.kind.short.other': 'company',
  'partner.journey.company.banner.at_rep': 'With {{name}}, to be confirmed',
  'partner.journey.company.banner.file': 'Company’s file',
  'partner.journey.subscriber.self_signs': '{{file}} · signs himself',
  'partner.journey.subscriber.self_signs.f': '{{file}} · signs herself',
  'partner.journey.company.fixed': 'Set by the draft',
}

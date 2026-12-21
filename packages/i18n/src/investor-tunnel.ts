// An institutional subscription's tunnel (investor PRD 10, #573): its five phases and their
// locked sentences (10.1, the owner's wordings of 27 November 2026), INV-60 « Entité qui
// souscrit » (D1 v236 `Vehicule`), and INV-03 on an LP's start link (D1 v252 `Invitation`,
// `InvitationEtats`). Texts as the frames write them; a value in braces is filled by the screen.
export const investorTunnelFr = {
  'inv.tunnel.phase.vehicle': 'Entité qui souscrit',
  'inv.tunnel.phase.entity_file': 'Dossier de l’entité',
  'inv.tunnel.phase.commitment': 'Engagement',
  'inv.tunnel.phase.signatures': 'Signatures',
  'inv.tunnel.phase.acceptance': 'Acceptation par 1vest',
  'inv.tunnel.locked.entity_file':
    'Le dossier de l’entité s’ouvre une fois l’entité qui souscrit choisie.',
  'inv.tunnel.locked.commitment':
    'L’engagement s’ouvre une fois que vous aurez choisi l’entité qui souscrit.',
  'inv.tunnel.locked.file_approval':
    'Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.',
  'inv.tunnel.locked.commitment_missing': 'Les signatures s’ouvrent une fois l’engagement complet.',
  'inv.tunnel.locked.signatures':
    '1vest examine votre engagement une fois toutes les signatures nécessaires recueillies.',
  'inv.tunnel.you.vehicle': '1 entité à choisir',
  // The line « qui doit agir » (D1 v236 `AccueilInstit`, v247 to v249)
  'inv.tunnel.items.toReplace.one': '1 pièce à remplacer',
  'inv.tunnel.items.toConfirm.one': '1 montant à confirmer',
  'inv.tunnel.items.toConfirm.other': '{{n}} montants à confirmer',
  'inv.tunnel.items.toReplace.other': '{{n}} pièces à remplacer',
  'inv.tunnel.items.toProvide.one': '1 pièce à fournir',
  'inv.tunnel.items.toProvide.other': '{{n}} pièces à fournir',
  'inv.tunnel.items.linksToValidate.one': '1 lien à valider',
  'inv.tunnel.items.linksToValidate.other': '{{n}} liens à valider',
  'inv.tunnel.items.toOpen.one': '1 document à ouvrir',
  'inv.tunnel.items.toOpen.other': '{{n}} documents à ouvrir',
  'inv.tunnel.items.toRead.one': '1 document à lire',
  'inv.tunnel.items.toRead.other': '{{n}} documents à lire',
  'inv.tunnel.items.declarations.one': '1 groupe de déclarations à accepter',
  'inv.tunnel.items.declarations.other': '{{n}} groupes de déclarations à accepter',
  'inv.tunnel.items.signature.one': '1 signature à donner',
  'inv.tunnel.items.signature.other': '{{n}} signatures à donner',
  'inv.tunnel.onevest.compliance': 'En revue par la conformité de 1vest',
  'inv.tunnel.onevest.middle_office': '1vest examine votre engagement',
  // INV-60
  'inv.vehicle.legend': 'Quelle entité souscrit ?',
  'inv.vehicle.legend.help':
    'Les entités de votre groupe déjà connues de 1vest. Une entité dont le dossier est validé et à jour est confirmée, pas ressaisie.',
  'inv.vehicle.file.to_complete': 'À compléter',
  'inv.vehicle.form.sas': 'SAS',
  'inv.vehicle.file.review': 'Dossier validé le\u00a0{{date}}, à revoir avant le\u00a0{{next}}',
  'inv.vehicle.file.approved': 'Dossier validé le\u00a0{{date}}',
  'inv.vehicle.file.to_constitute': 'Dossier à constituer',
  'inv.vehicle.registration': 'Forme et immatriculation',
  'inv.vehicle.registered': '{{form}}, immatriculée le {{date}}',
  'inv.vehicle.seat': 'Siège',
  'inv.vehicle.officers': 'Dirigeants',
  'inv.vehicle.officer': '{{name}}, {{role}}',
  'inv.vehicle.registry': 'Repris du registre public',
  'inv.vehicle.role.president.m': 'président',
  'inv.vehicle.role.president.f': 'présidente',
  'inv.vehicle.role.chief_executive.m': 'directeur général',
  'inv.vehicle.role.chief_executive.f': 'directrice générale',
  'inv.vehicle.role.manager.m': 'gérant',
  'inv.vehicle.role.manager.f': 'gérante',
  'inv.vehicle.kind': 'Nature de l’entité',
  'inv.vehicle.kind.operating': 'Société opérationnelle',
  'inv.vehicle.kind.holding': 'Holding patrimoniale ou familiale',
  'inv.vehicle.kind.listed': 'Société cotée ou filiale',
  'inv.vehicle.kind.regulated': 'Entité régulée',
  'inv.vehicle.kind.investment_fund': 'Fonds d’investissement',
  'inv.vehicle.kind.association': 'Association ou fondation',
  'inv.vehicle.kind.other': 'Autre',
  'inv.vehicle.fund': 'Quel type de fonds\u00a0?',
  'inv.vehicle.fund.help':
    'Le minimum de certaines parts en dépend. 1vest le vérifie avec les pièces du fonds, à la revue du dossier.',
  'inv.vehicle.fund.aif': 'Fonds d’investissement alternatif (FIA)',
  'inv.vehicle.fund.aif.help':
    'Relève de la directive AIFM\u00a0: par exemple un FPCI, un FCPR, une société de libre partenariat, une SCSp ou un RAIF.',
  'inv.vehicle.fund.ucits': 'OPCVM',
  'inv.vehicle.fund.ucits.help': 'Fonds conforme à la directive OPCVM.',
  'inv.vehicle.fund.other': 'Autre fonds',
  'inv.vehicle.fund.other.help':
    'Ni FIA ni OPCVM. Votre contact chez 1vest vous dit quelles pièces fournir.',
  'inv.vehicle.fund.declared': 'Déclarée par vous, à vérifier par 1vest à la revue du dossier',
  'inv.vehicle.proposed.holding_activity':
    'Proposé à partir du registre : activité de holding. À confirmer par vous.',
  'inv.vehicle.proposed.regulated':
    'Proposé à partir du registre : entité régulée. À confirmer par vous.',
  'inv.vehicle.kind.note':
    'La nature de l’entité détermine la liste des pièces demandées dans le dossier. Votre choix est transmis à votre contact chez 1vest.',
  'inv.vehicle.special.title': 'Un cas particulier ?',
  'inv.vehicle.special.body':
    'Trust ou fiducie, chaîne d’entités étrangères, souscription pour le compte de tiers : ces situations sont prévues. Elles sont traitées avec votre contact chez 1vest.',
  'inv.vehicle.failed': 'Votre choix n’a pas pu être enregistré. Réessayez dans un instant.',
  // INV-60's other states (D1 v271 `VehiculeEtats`, `VehiculeLecture`; v275 « qui gère l’équipe »)
  'inv.vehicle.file.in_review': 'En cours de revue',
  'inv.vehicle.file.sent': 'Dossier envoyé le\u00a0{{date}}, en revue par la conformité de 1vest',
  'inv.vehicle.file.info_requested': 'Informations demandées',
  'inv.vehicle.file.info_requested.meta':
    '1vest attend des compléments au dossier. Vous y répondez à l’étape suivante.',
  'inv.vehicle.file.update_due': 'Revue à faire',
  'inv.vehicle.file.update_due.meta':
    'Revue dépassée depuis le\u00a0{{date}}. La mise à jour se fait à l’étape suivante, avant les signatures.',
  'inv.vehicle.file.restricted': 'Restreinte',
  'inv.vehicle.file.restricted.meta':
    'Nouvelles souscriptions suspendues par 1vest. Votre contact chez 1vest vous en dit plus.',
  'inv.vehicle.file.rejected': 'Dossier refusé',
  'inv.vehicle.file.rejected.meta':
    'La conformité de 1vest a refusé le dossier de cette entité le\u00a0{{date}}. Elle ne peut pas souscrire. Votre contact chez 1vest vous en dit plus.',
  'inv.vehicle.kind.confirmed': 'Confirmée au dossier validé le\u00a0{{date}}',
  'inv.vehicle.kind.from_file':
    'Ces informations viennent du dossier de l’entité. Pour les changer, mettez à jour le dossier (Entités).',
  'inv.vehicle.saved': 'Choix enregistré à\u00a0{{time}}',
  'inv.vehicle.read': 'En lecture',
  'inv.vehicle.read.help':
    '{{name}} choisit l’entité qui souscrit. Vous verrez son choix ici, sans pouvoir le modifier.',
  'inv.vehicle.read.help.many':
    '{{name}} choisissent l’entité qui souscrit. Vous verrez leur choix ici, sans pouvoir le modifier.',
  'inv.vehicle.taken.title': 'Votre choix n’est pas enregistré',
  'inv.vehicle.taken.body':
    '{{by}} a choisi {{entity}} à\u00a0{{time}}, juste avant vous. Votre choix reste affiché, mais il n’est pas enregistré. Pour en changer, voyez avec {{by}}.',
  'inv.vehicle.taken.see': 'Voir le choix enregistré',
  'inv.vehicle.lost.title': 'Vous ne pouvez plus choisir l’entité',
  'inv.vehicle.lost.body.one':
    'Votre accès à cette souscription a changé\u00a0: le choix n’est pas enregistré. Pour retrouver cet accès, écrivez à {{first}}, qui gère l’équipe.',
  'inv.vehicle.lost.body.two':
    'Votre accès à cette souscription a changé\u00a0: le choix n’est pas enregistré. Pour retrouver cet accès, écrivez à {{first}} ou à {{second}}, qui gèrent l’équipe.',
  'inv.vehicle.lost.body.three':
    'Votre accès à cette souscription a changé\u00a0: le choix n’est pas enregistré. Pour retrouver cet accès, écrivez à {{first}}, à {{second}} ou à {{third}}, qui gèrent l’équipe.',
  'inv.vehicle.lost.body.many':
    'Votre accès à cette souscription a changé\u00a0: le choix n’est pas enregistré. Pour retrouver cet accès, écrivez à l’une des {{count}} personnes qui gèrent l’équipe, par exemple {{first}} ou {{second}}.',
  'inv.vehicle.lost.body.unnamed':
    'Votre accès à cette souscription a changé\u00a0: le choix n’est pas enregistré. Pour retrouver cet accès, écrivez à l’administrateur de votre équipe.',
  'inv.vehicle.lost.home': 'Revenir à l’accueil',
  'inv.vehicle.help.title': 'Besoin d’aide ?',
  'inv.vehicle.help.body':
    'Une question sur cette souscription ? Votre contact chez 1vest vous répond.',
  // INV-03, an LP's start link
  'inv.lp.title': 'Vous êtes invité à souscrire',
  'inv.lp.lead':
    'Votre contact chez 1vest a ouvert pour {{group}} un dossier de souscription à {{fund}}. Dites-nous qui va le compléter.',
  'inv.lp.group.named': 'le {{group}}',
  'inv.lp.you': 'Vous',
  'inv.lp.name': 'Votre nom',
  'inv.lp.name.help': 'Repris de l’invitation. Corrigez-le s’il est inexact.',
  'inv.lp.position': 'Votre fonction',
  'inv.lp.who': 'Qui complète le dossier ?',
  'inv.lp.take': 'Je m’en occupe',
  'inv.lp.take.help':
    'Vous préparez le dossier de l’entité et vous gérez l’équipe. Vous pourrez inviter d’autres personnes ensuite.',
  'inv.lp.hand': 'Je passe la main',
  'inv.lp.hand.help':
    'À un collaborateur ou à un conseil externe. Cette personne prépare le dossier. Vous gérez toujours l’équipe : vous suivez l’avancement et vous décidez qui y a accès.',
  'inv.lp.invitee': 'Personne à inviter',
  'inv.lp.invitee.name': 'Nom',
  'inv.lp.invitee.email': 'Adresse e-mail',
  'inv.lp.message': 'Message',
  'inv.lp.message.help': 'Le message est joint à l’invitation. N’y mettez ni montant ni document.',
  'inv.lp.send': 'Envoyer l’invitation',
  'inv.lp.send.note':
    'Ce lien fonctionne sans compte. Il cesse de fonctionner dès qu’une personne a pris le dossier.',
  'inv.lp.needs': 'Ce que demande le dossier',
  'inv.lp.needs.entity': 'L’entité qui souscrit.',
  'inv.lp.needs.entity.text': ' Ce que le registre public connaît est repris, pas ressaisi.',
  'inv.lp.needs.documents': 'Ses documents.',
  'inv.lp.needs.documents.text':
    ' Extrait d’immatriculation de moins de trois mois, statuts à jour, derniers comptes annuels, organigramme de détention.',
  'inv.lp.needs.people': 'Ses personnes.',
  'inv.lp.needs.people.text':
    ' Représentants légaux, signataires et bénéficiaires effectifs, avec une pièce d’identité.',
  'inv.lp.needs.signatures': 'Les signatures.',
  'inv.lp.needs.signatures.text': ' Elles s’ouvrent une fois le dossier validé par 1vest.',
  'inv.lp.needs.time':
    'Plusieurs personnes peuvent y travailler en parallèle, dans l’ordre qui leur convient. Tout est enregistré au fur et à mesure.',
  // INV-03 after the answer (D1 v252 `InvitationEtats`)
  'inv.lp.handed.title': 'Invitation envoyée à {{name}}',
  'inv.lp.handed.body':
    '{{name}} prépare le dossier de souscription à {{fund}}. Vous gérez toujours l’équipe : vous suivez l’avancement et vous décidez qui y a accès, sans rien avoir à faire avant les signatures.',
  'inv.lp.handed.go': 'Ouvrir l’espace',
  'inv.lp.handed.note':
    'Vous vous connectez avec votre adresse e-mail : un code vous y est envoyé. Ce lien de démarrage ne fonctionne plus.',
  'inv.lp.taken.title': 'Le dossier est à vous',
  'inv.lp.taken.body':
    'Vous préparez le dossier de souscription à {{fund}} et vous gérez l’équipe. Première étape : choisir l’entité qui souscrit.',
  'inv.lp.taken.go': 'Commencer',
  'inv.lp.taken.note':
    'Pour revenir plus tard, connectez-vous avec votre adresse e-mail : un code vous y est envoyé. Vous pouvez inviter d’autres personnes dans Équipe et droits.',
  // After the answer, by who manages the team now (D1 v271, v275 `InvitationAdministrateur`)
  'inv.lp.handed.body.none':
    '{{name}} prépare le dossier de souscription à {{fund}}. Dès sa réponse, la gestion de l’équipe lui revient. Vous gardez un accès en lecture pour suivre l’avancement, sans rien avoir à faire avant les signatures.',
  'inv.lp.handed.body.other':
    '{{name}} prépare le dossier de souscription à {{fund}}. Vous gardez un accès en lecture pour suivre l’avancement, sans rien avoir à faire avant les signatures.',
  'inv.lp.taken.body.other':
    'Vous préparez le dossier de souscription à {{fund}}. Première étape : choisir l’entité qui souscrit.',
  'inv.lp.taken.note.other':
    'Pour revenir plus tard, connectez-vous avec votre adresse e-mail : un code vous y est envoyé. Pour inviter d’autres personnes, demandez à {{first}}, qui gère l’équipe.',
  'inv.lp.taken.note.two':
    'Pour revenir plus tard, connectez-vous avec votre adresse e-mail : un code vous y est envoyé. Pour inviter d’autres personnes, demandez à {{first}} ou à {{second}}, qui gèrent l’équipe.',
  'inv.lp.taken.note.three':
    'Pour revenir plus tard, connectez-vous avec votre adresse e-mail : un code vous y est envoyé. Pour inviter d’autres personnes, demandez à {{first}}, à {{second}} ou à {{third}}, qui gèrent l’équipe.',
  'inv.lp.taken.note.many':
    'Pour revenir plus tard, connectez-vous avec votre adresse e-mail : un code vous y est envoyé. Pour inviter d’autres personnes, demandez à l’une des {{count}} personnes qui gèrent l’équipe, par exemple {{first}} ou {{second}}.',
  'inv.lp.taken.note.none':
    'Pour revenir plus tard, connectez-vous avec votre adresse e-mail : un code vous y est envoyé.',
  'inv.lp.taken.note.unnamed':
    'Pour revenir plus tard, connectez-vous avec votre adresse e-mail : un code vous y est envoyé. Pour inviter d’autres personnes, demandez à l’administrateur de votre équipe.',
  'inv.lp.spent.title': 'Ce lien ne fonctionne plus',
  'inv.lp.spent.body':
    'Une personne de votre groupe a déjà pris ce dossier. Si vous devez y travailler, demandez-lui de vous inviter dans l’équipe, ou écrivez à votre contact chez 1vest.',
  'inv.lp.spent.go': 'Se connecter',
  'inv.lp.spent.note': 'Vous avez déjà un accès ? Connectez-vous avec votre adresse e-mail.',
  'inv.lp.take.help.none':
    'Vous préparez le dossier de l’entité, et vous gérez l’équipe : vous pourrez inviter d’autres personnes.',
  'inv.lp.take.help.you': 'Vous préparez le dossier de l’entité. Vous gérez toujours l’équipe.',
  'inv.lp.take.help.other': 'Vous préparez le dossier de l’entité. {{admins}}',
  'inv.lp.hand.help.none':
    'À un collaborateur ou à un conseil externe. Cette personne prépare le dossier. Un collaborateur gère aussi l’équipe dès sa réponse, et vous gardez un accès en lecture. Avec un conseil externe, c’est vous qui gérez l’équipe.',
  'inv.lp.hand.help.other':
    'À un collaborateur ou à un conseil externe. Cette personne prépare le dossier. Vous gardez un accès en lecture pour suivre l’avancement.',
  'inv.lp.admin.many':
    '{{first}}, {{second}} et {{count}} autres personnes gèrent qui a accès à l’équipe.',
  'inv.lp.admin.one': '{{first}} gère qui a accès à l’équipe.',
  'inv.lp.admin.two': '{{first}} et {{second}} gèrent qui a accès à l’équipe.',
  'inv.lp.admin.three': '{{first}}, {{second}} et {{third}} gèrent qui a accès à l’équipe.',
  'inv.lp.take.go': 'Prendre le dossier',
  'inv.lp.take.go.note':
    'Ce lien de démarrage cesse alors de fonctionner pour les autres personnes du groupe. Vous pourrez les inviter ensuite.',
  'inv.lp.take.go.note.other':
    'Ce lien de démarrage cesse alors de fonctionner pour les autres personnes du groupe.',
  'inv.lp.invitee.email.help':
    'Démonstration : l’invitation part seulement vers la boîte de démo, avec un nom après « + ».',
  'inv.lp.ended.title': 'Ce lien n’est plus valable',
  'inv.lp.ended.body':
    'Il a expiré, ou 1vest l’a retiré. Pour en recevoir un nouveau, écrivez à votre contact chez 1vest.',
} as const

export const investorTunnelEn: Record<keyof typeof investorTunnelFr, string> = {
  'inv.tunnel.phase.vehicle': 'Subscribing entity',
  'inv.tunnel.phase.entity_file': 'Entity file',
  'inv.tunnel.phase.commitment': 'Commitment',
  'inv.tunnel.phase.signatures': 'Signatures',
  'inv.tunnel.phase.acceptance': 'Acceptance by 1vest',
  'inv.tunnel.locked.entity_file': 'The entity file opens once the subscribing entity is chosen.',
  'inv.tunnel.locked.commitment':
    'The commitment opens once you have chosen the subscribing entity.',
  'inv.tunnel.locked.file_approval':
    'Signatures open once 1vest’s compliance team has approved the entity file.',
  'inv.tunnel.locked.commitment_missing': 'Signatures open once the commitment is complete.',
  'inv.tunnel.locked.signatures':
    '1vest reviews your commitment once all the required signatures are collected.',
  'inv.tunnel.you.vehicle': '1 entity to choose',
  'inv.tunnel.items.toReplace.one': '1 document to replace',
  'inv.tunnel.items.toConfirm.one': '1 amount to confirm',
  'inv.tunnel.items.toConfirm.other': '{{n}} amounts to confirm',
  'inv.tunnel.items.toReplace.other': '{{n}} documents to replace',
  'inv.tunnel.items.toProvide.one': '1 document to provide',
  'inv.tunnel.items.toProvide.other': '{{n}} documents to provide',
  'inv.tunnel.items.linksToValidate.one': '1 link to confirm',
  'inv.tunnel.items.linksToValidate.other': '{{n}} links to confirm',
  'inv.tunnel.items.toOpen.one': '1 document to open',
  'inv.tunnel.items.toOpen.other': '{{n}} documents to open',
  'inv.tunnel.items.toRead.one': '1 document to read',
  'inv.tunnel.items.toRead.other': '{{n}} documents to read',
  'inv.tunnel.items.declarations.one': '1 group of declarations to accept',
  'inv.tunnel.items.declarations.other': '{{n}} groups of declarations to accept',
  'inv.tunnel.items.signature.one': '1 signature to give',
  'inv.tunnel.items.signature.other': '{{n}} signatures to give',
  'inv.tunnel.onevest.compliance': 'Under review by 1vest’s compliance',
  'inv.tunnel.onevest.middle_office': '1vest is reviewing your commitment',
  'inv.vehicle.legend': 'Which entity subscribes?',
  'inv.vehicle.legend.help':
    'The entities of your group 1vest already knows. An entity whose file is approved and up to date is confirmed, not entered again.',
  'inv.vehicle.file.to_complete': 'To complete',
  'inv.vehicle.form.sas': 'SAS',
  'inv.vehicle.file.review': 'File approved on {{date}}, to review before {{next}}',
  'inv.vehicle.file.approved': 'File approved on {{date}}',
  'inv.vehicle.file.to_constitute': 'File to put together',
  'inv.vehicle.registration': 'Form and registration',
  'inv.vehicle.registered': '{{form}}, registered on {{date}}',
  'inv.vehicle.seat': 'Registered office',
  'inv.vehicle.officers': 'Officers',
  'inv.vehicle.officer': '{{name}}, {{role}}',
  'inv.vehicle.registry': 'From the public register',
  'inv.vehicle.role.president.m': 'president',
  'inv.vehicle.role.president.f': 'president',
  'inv.vehicle.role.chief_executive.m': 'chief executive',
  'inv.vehicle.role.chief_executive.f': 'chief executive',
  'inv.vehicle.role.manager.m': 'manager',
  'inv.vehicle.role.manager.f': 'manager',
  'inv.vehicle.kind': 'Type of entity',
  'inv.vehicle.kind.operating': 'Operating company',
  'inv.vehicle.kind.holding': 'Family or personal holding company',
  'inv.vehicle.kind.listed': 'Listed company or subsidiary',
  'inv.vehicle.kind.regulated': 'Regulated entity',
  'inv.vehicle.kind.investment_fund': 'Investment fund',
  'inv.vehicle.kind.association': 'Association or foundation',
  'inv.vehicle.kind.other': 'Other',
  'inv.vehicle.fund': 'What type of fund?',
  'inv.vehicle.fund.help':
    'The minimum of some classes depends on it. 1vest checks it against the fund’s documents when it reviews the file.',
  'inv.vehicle.fund.aif': 'Alternative investment fund (AIF)',
  'inv.vehicle.fund.aif.help':
    'Within the AIFM directive: for instance an FPCI, an FCPR, a société de libre partenariat, an SCSp or a RAIF.',
  'inv.vehicle.fund.ucits': 'UCITS',
  'inv.vehicle.fund.ucits.help': 'A fund that complies with the UCITS directive.',
  'inv.vehicle.fund.other': 'Other fund',
  'inv.vehicle.fund.other.help':
    'Neither an AIF nor a UCITS. Your contact at 1vest tells you which documents to provide.',
  'inv.vehicle.fund.declared': 'Declared by you, to be checked by 1vest when it reviews the file',
  'inv.vehicle.proposed.holding_activity':
    'Proposed from the register: holding activity. For you to confirm.',
  'inv.vehicle.proposed.regulated':
    'Proposed from the register: regulated entity. For you to confirm.',
  'inv.vehicle.kind.note':
    'The type of entity sets the list of documents the file asks for. Your choice is sent to your contact at 1vest.',
  'inv.vehicle.special.title': 'A special case?',
  'inv.vehicle.special.body':
    'A trust, a chain of foreign entities, a subscription on behalf of others: these situations are provided for. They are handled with your contact at 1vest.',
  'inv.vehicle.failed': 'Your choice could not be saved. Try again in a moment.',
  // INV-60's other states (D1 v271 `VehiculeEtats`, `VehiculeLecture`; v275)
  'inv.vehicle.file.in_review': 'Under review',
  'inv.vehicle.file.sent': 'File sent on {{date}}, under review by 1vest’s compliance',
  'inv.vehicle.file.info_requested': 'Information requested',
  'inv.vehicle.file.info_requested.meta':
    '1vest is waiting for more on the file. You answer at the next step.',
  'inv.vehicle.file.update_due': 'Review due',
  'inv.vehicle.file.update_due.meta':
    'Review overdue since {{date}}. The update is made at the next step, before the signatures.',
  'inv.vehicle.file.restricted': 'Restricted',
  'inv.vehicle.file.restricted.meta':
    'New subscriptions suspended by 1vest. Your contact at 1vest tells you more.',
  'inv.vehicle.file.rejected': 'File refused',
  'inv.vehicle.file.rejected.meta':
    '1vest’s compliance refused this entity’s file on {{date}}. It cannot subscribe. Your contact at 1vest tells you more.',
  'inv.vehicle.kind.confirmed': 'Confirmed in the file approved on {{date}}',
  'inv.vehicle.kind.from_file':
    'This information comes from the entity’s file. To change it, update the file (Entities).',
  'inv.vehicle.saved': 'Choice saved at {{time}}',
  'inv.vehicle.read': 'Read only',
  'inv.vehicle.read.help':
    '{{name}} chooses the entity that subscribes. You will see the choice here, without being able to change it.',
  'inv.vehicle.read.help.many':
    '{{name}} choose the entity that subscribes. You will see their choice here, without being able to change it.',
  'inv.vehicle.taken.title': 'Your choice is not saved',
  'inv.vehicle.taken.body':
    '{{by}} chose {{entity}} at {{time}}, just before you. Your choice is still shown, but it is not saved. To change it, see {{by}}.',
  'inv.vehicle.taken.see': 'See the saved choice',
  'inv.vehicle.lost.title': 'You can no longer choose the entity',
  'inv.vehicle.lost.body.one':
    'Your access to this subscription has changed: the choice is not saved. To get this access back, write to {{first}}, who manages the team.',
  'inv.vehicle.lost.body.two':
    'Your access to this subscription has changed: the choice is not saved. To get this access back, write to {{first}} or {{second}}, who manage the team.',
  'inv.vehicle.lost.body.three':
    'Your access to this subscription has changed: the choice is not saved. To get this access back, write to {{first}}, {{second}} or {{third}}, who manage the team.',
  'inv.vehicle.lost.body.many':
    'Your access to this subscription has changed: the choice is not saved. To get this access back, write to one of the {{count}} people who manage the team, for instance {{first}} or {{second}}.',
  'inv.vehicle.lost.body.unnamed':
    'Your access to this subscription has changed: the choice is not saved. To get this access back, write to your team’s administrator.',
  'inv.vehicle.lost.home': 'Back to the home page',
  'inv.vehicle.help.title': 'Need help?',
  'inv.vehicle.help.body': 'A question about this subscription? Your contact at 1vest answers.',
  'inv.lp.title': 'You are invited to subscribe',
  'inv.lp.lead':
    'Your contact at 1vest has opened a subscription file to {{fund}} for {{group}}. Tell us who will complete it.',
  'inv.lp.group.named': '{{group}}',
  'inv.lp.you': 'You',
  'inv.lp.name': 'Your name',
  'inv.lp.name.help': 'From the invitation. Correct it if it is wrong.',
  'inv.lp.position': 'Your position',
  'inv.lp.who': 'Who completes the file?',
  'inv.lp.take': 'I will do it',
  'inv.lp.take.help':
    'You prepare the entity’s file and you manage the team. You can invite other people afterwards.',
  'inv.lp.hand': 'I hand it over',
  'inv.lp.hand.help':
    'To a colleague or an outside adviser. This person prepares the file. You still manage the team: you follow the progress and you decide who has access.',
  'inv.lp.invitee': 'Person to invite',
  'inv.lp.invitee.name': 'Name',
  'inv.lp.invitee.email': 'E-mail address',
  'inv.lp.message': 'Message',
  'inv.lp.message.help':
    'The message comes with the invitation. Put no amount and no document in it.',
  'inv.lp.send': 'Send the invitation',
  'inv.lp.send.note':
    'This link works without an account. It stops working as soon as someone has taken the file.',
  'inv.lp.needs': 'What the file asks for',
  'inv.lp.needs.entity': 'The subscribing entity.',
  'inv.lp.needs.entity.text': ' What the public register knows is taken over, not entered again.',
  'inv.lp.needs.documents': 'Its documents.',
  'inv.lp.needs.documents.text':
    ' A registration extract less than three months old, up-to-date articles of association, the latest annual accounts, an ownership chart.',
  'inv.lp.needs.people': 'Its people.',
  'inv.lp.needs.people.text':
    ' Legal representatives, signatories and beneficial owners, with an identity document.',
  'inv.lp.needs.signatures': 'The signatures.',
  'inv.lp.needs.signatures.text': ' They open once 1vest has approved the file.',
  'inv.lp.needs.time':
    'Several people can work on it at the same time, in the order that suits them. Everything is saved as you go.',
  'inv.lp.handed.title': 'Invitation sent to {{name}}',
  'inv.lp.handed.body':
    '{{name}} prepares the subscription file to {{fund}}. You still manage the team: you follow the progress and you decide who has access, with nothing to do before the signatures.',
  'inv.lp.handed.go': 'Open the space',
  'inv.lp.handed.note':
    'You sign in with your e-mail address: a code is sent to it. This start link no longer works.',
  'inv.lp.taken.title': 'The file is yours',
  'inv.lp.taken.body':
    'You prepare the subscription file to {{fund}} and you manage the team. First step: choose the subscribing entity.',
  'inv.lp.taken.go': 'Start',
  'inv.lp.taken.note':
    'To come back later, sign in with your e-mail address: a code is sent to it. You can invite other people in Team and access.',
  'inv.lp.handed.body.none':
    '{{name}} prepares the subscription file to {{fund}}. Once they answer, managing the team is theirs. You keep read access to follow the progress, with nothing to do before the signatures.',
  'inv.lp.handed.body.other':
    '{{name}} prepares the subscription file to {{fund}}. You keep read access to follow the progress, with nothing to do before the signatures.',
  'inv.lp.taken.body.other':
    'You prepare the subscription file to {{fund}}. First step: choose the subscribing entity.',
  'inv.lp.taken.note.other':
    'To come back later, sign in with your e-mail address: a code is sent to it. To invite other people, ask {{first}}, who manages the team.',
  'inv.lp.taken.note.two':
    'To come back later, sign in with your e-mail address: a code is sent to it. To invite other people, ask {{first}} or {{second}}, who manage the team.',
  'inv.lp.taken.note.three':
    'To come back later, sign in with your e-mail address: a code is sent to it. To invite other people, ask {{first}}, {{second}} or {{third}}, who manage the team.',
  'inv.lp.taken.note.many':
    'To come back later, sign in with your e-mail address: a code is sent to it. To invite other people, ask one of the {{count}} people who manage the team, for instance {{first}} or {{second}}.',
  'inv.lp.taken.note.none':
    'To come back later, sign in with your e-mail address: a code is sent to it.',
  'inv.lp.taken.note.unnamed':
    'To come back later, sign in with your e-mail address: a code is sent to it. To invite other people, ask your team’s administrator.',
  'inv.lp.spent.title': 'This link no longer works',
  'inv.lp.spent.body':
    'Someone in your group has already taken this file. If you need to work on it, ask them to invite you to the team, or write to your contact at 1vest.',
  'inv.lp.spent.go': 'Sign in',
  'inv.lp.spent.note': 'Already have access? Sign in with your e-mail address.',
  'inv.lp.take.help.none':
    'You prepare the entity’s file, and you manage the team: you can invite other people.',
  'inv.lp.take.help.you': 'You prepare the entity’s file. You still manage the team.',
  'inv.lp.take.help.other': 'You prepare the entity’s file. {{admins}}',
  'inv.lp.hand.help.none':
    'To a colleague or an outside adviser. This person prepares the file. A colleague also manages the team once they answer, and you keep read access. With an outside adviser, you manage the team.',
  'inv.lp.hand.help.other':
    'To a colleague or an outside adviser. This person prepares the file. You keep read access to follow the progress.',
  'inv.lp.admin.many':
    '{{first}}, {{second}} and {{count}} other people manage who has access to the team.',
  'inv.lp.admin.one': '{{first}} manages who has access to the team.',
  'inv.lp.admin.two': '{{first}} and {{second}} manage who has access to the team.',
  'inv.lp.admin.three': '{{first}}, {{second}} and {{third}} manage who has access to the team.',
  'inv.lp.take.go': 'Take the file',
  'inv.lp.take.go.note':
    'This start link then stops working for the other people of the group. You can invite them afterwards.',
  'inv.lp.take.go.note.other':
    'This start link then stops working for the other people of the group.',
  'inv.lp.invitee.email.help':
    'Demonstration: the invitation only goes to the demo mailbox, with a name after “+”.',
  'inv.lp.ended.title': 'This link is no longer valid',
  'inv.lp.ended.body':
    'It has expired, or 1vest has withdrawn it. To receive a new one, write to your contact at 1vest.',
}

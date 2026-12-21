// An LP team's entry, D1 v270 (#723 points 5 to 7). « Qui doit agir » on the team's subscription
// card and under the tunnel's bar, in the cases `AccueilInstitCarteEtats` draws: the entity line
// before the entity is chosen, a colleague's phase named by its action, three people or more, and
// the sales contact before the file is sent. INV-33's row of an LP order (D1 (suite) v11
// `EntiteAChoisir`): its origin in the caption, « À Paul Estève ». `BienvenueInstit`: INV-04 for a member of an LP team,
// without the retail-client notice; `BienvenueInstitPerimetre` (D1 (suite) v4, v6, v11): an outside
// adviser and a member of entities only.

export const investorLpHomeFr = {
  'inv.tunnel.group.to_choose': '{{group}}, entité à choisir',
  'inv.tunnel.colleague.entity_file': 'compléter le dossier de l’entité',
  'inv.tunnel.colleague.commitment': 'remplir l’engagement',
  'inv.tunnel.names.two': '{{first}} et {{second}}',
  'inv.tunnel.names.more': '{{first}} et {{n}} autres personnes',
  'inv.tunnel.sales.who': '{{name}}, 1vest',
  'inv.tunnel.sales.send': 'envoyer le dossier',
  'inv.subs.lp.started.you': 'lancée par vous',
  'inv.subs.lp.started.by': 'lancée par {{name}}',
  'inv.subs.lp.proposed': 'proposée par 1vest',
  'inv.subs.lp.owner': 'À {{name}}',
  'inv.welcome.lp.lead': 'Votre compte est créé. Voici ce que contient l’espace du {{group}}.',
  'inv.welcome.lp.entities': 'Les entités du groupe et leur dossier, constitué une seule fois.',
  'inv.welcome.lp.subscriptions': 'Les souscriptions en cours et leurs signatures.',
  'inv.welcome.lp.commitments': 'Les engagements, appels de fonds et documents de chaque entité.',
  'inv.welcome.lp.continue': 'Continuer',
  'inv.welcome.lp.resumes':
    '« Continuer » reprend là où vous alliez : la première étape du dossier.',
  'inv.welcome.lp.adviser.lead':
    'Votre compte est créé. {{setBy}} vous a ouvert une souscription du {{group}}, jusqu’au {{date}}.',
  'inv.welcome.lp.adviser.lead.open':
    'Votre compte est créé. {{setBy}} vous a ouvert une souscription du {{group}}.',
  'inv.welcome.lp.adviser.lead.nobody':
    'Votre compte est créé. Une souscription du {{group}} vous est ouverte, jusqu’au {{date}}.',
  'inv.welcome.lp.adviser.lead.nobody.open':
    'Votre compte est créé. Une souscription du {{group}} vous est ouverte.',
  'inv.welcome.lp.adviser.order': 'La souscription de {{entity}} à {{fund}} : {{role}}',
  'inv.welcome.lp.adviser.order.group':
    'La souscription du {{group}} à {{fund}}, entité à choisir : {{role}}',
  'inv.welcome.lp.adviser.role.preparer': 'vous la préparez, sans la signer.',
  'inv.welcome.lp.adviser.role.viewer': 'vous la consultez.',
  'inv.welcome.lp.adviser.role.signatory': 'vous la préparez et la signez.',
  'inv.welcome.lp.adviser.pieces':
    'Les pièces demandées pour cette souscription, que vous pouvez déposer.',
  'inv.welcome.lp.adviser.pieces.read':
    'Les pièces demandées pour cette souscription, que vous pouvez lire.',
  'inv.welcome.lp.adviser.ends': 'Votre accès prend fin le {{date}}.',
  'inv.welcome.lp.adviser.caption': '« Continuer » ouvre la souscription.',
  'inv.welcome.lp.entity.lead':
    'Votre compte est créé. Voici ce que contient l’espace de {{entity}}.',
  'inv.welcome.lp.entities.lead':
    'Votre compte est créé. Voici ce que contient votre espace : {{entities}}.',
  'inv.welcome.lp.entity.file': 'Le dossier de l’entité, constitué une seule fois.',
  'inv.welcome.lp.entity.subscriptions': 'Ses souscriptions, en cours et passées.',
  'inv.welcome.lp.entity.commitments': 'Ses engagements, appels de fonds et documents.',
  'inv.welcome.lp.entities.file': 'Le dossier de chaque entité, constitué une seule fois.',
  'inv.welcome.lp.entities.subscriptions': 'Leurs souscriptions, en cours et passées.',
  'inv.welcome.lp.entities.commitments': 'Leurs engagements, appels de fonds et documents.',
  'inv.welcome.lp.entity.viewer': 'Vous y avez accès en lecture.',
  'inv.welcome.lp.entity.preparer':
    'Vous préparez ses dossiers et ses souscriptions, sans les signer.',
  'inv.welcome.lp.entity.signatory': 'Vous préparez et signez pour l’entité.',
  'inv.welcome.lp.entities.viewer': 'Vous y avez accès en lecture.',
  'inv.welcome.lp.entities.preparer':
    'Vous préparez leurs dossiers et leurs souscriptions, sans les signer.',
  'inv.welcome.lp.entities.signatory': 'Vous préparez et signez pour ces entités.',
  'inv.welcome.lp.admins.one': 'Pour un autre accès, voyez avec {{first}}, qui gère l’équipe.',
  'inv.welcome.lp.admins.two':
    'Pour un autre accès, voyez avec {{first}} ou {{second}}, qui gèrent l’équipe.',
  'inv.welcome.lp.admins.three':
    'Pour un autre accès, voyez avec {{first}}, {{second}} ou {{third}}, qui gèrent l’équipe.',
  'inv.welcome.lp.admins.many':
    'Pour un autre accès, voyez avec l’une des {{count}} personnes qui gèrent l’équipe, par exemple {{first}} ou {{second}}.',
  'inv.welcome.lp.admins.none': 'Pour un autre accès, écrivez à 1vest depuis Aide et contact.',
  'inv.welcome.lp.mixed.signatory': 'Vous préparez et signez pour {{entities}}.',
  'inv.welcome.lp.mixed.preparer':
    'Vous préparez les dossiers et les souscriptions de {{entities}}, sans les signer.',
  'inv.welcome.lp.mixed.viewer': 'Vous consultez {{entities}}.',
  'inv.welcome.lp.entity.caption': '« Continuer » ouvre l’accueil de l’espace.',
} as const

export const investorLpHomeEn: Record<keyof typeof investorLpHomeFr, string> = {
  'inv.tunnel.group.to_choose': '{{group}}, entity to choose',
  'inv.tunnel.colleague.entity_file': 'complete the entity’s file',
  'inv.tunnel.colleague.commitment': 'fill in the commitment',
  'inv.tunnel.names.two': '{{first}} and {{second}}',
  'inv.tunnel.names.more': '{{first}} and {{n}} other people',
  'inv.tunnel.sales.who': '{{name}}, 1vest',
  'inv.tunnel.sales.send': 'send the file',
  'inv.subs.lp.started.you': 'started by you',
  'inv.subs.lp.started.by': 'started by {{name}}',
  'inv.subs.lp.proposed': 'proposed by 1vest',
  'inv.subs.lp.owner': '{{name}}',
  'inv.welcome.lp.lead': 'Your account is created. Here is what the {{group}} space holds.',
  'inv.welcome.lp.entities': 'The group’s entities and their file, put together once.',
  'inv.welcome.lp.subscriptions': 'The subscriptions in progress and their signatures.',
  'inv.welcome.lp.commitments': 'The commitments, capital calls and documents of each entity.',
  'inv.welcome.lp.continue': 'Continue',
  'inv.welcome.lp.resumes': '“Continue” picks up where you were going: the first step of the file.',
  'inv.welcome.lp.adviser.lead':
    'Your account is created. {{setBy}} opened a subscription of the {{group}} to you, until {{date}}.',
  'inv.welcome.lp.adviser.lead.open':
    'Your account is created. {{setBy}} opened a subscription of the {{group}} to you.',
  'inv.welcome.lp.adviser.lead.nobody':
    'Your account is created. A subscription of the {{group}} is open to you, until {{date}}.',
  'inv.welcome.lp.adviser.lead.nobody.open':
    'Your account is created. A subscription of the {{group}} is open to you.',
  'inv.welcome.lp.adviser.order': 'The subscription of {{entity}} to {{fund}}: {{role}}',
  'inv.welcome.lp.adviser.order.group':
    'The subscription of the {{group}} to {{fund}}, entity to choose: {{role}}',
  'inv.welcome.lp.adviser.role.preparer': 'you prepare it, without signing it.',
  'inv.welcome.lp.adviser.role.viewer': 'you read it.',
  'inv.welcome.lp.adviser.role.signatory': 'you prepare and sign it.',
  'inv.welcome.lp.adviser.pieces':
    'The documents requested for this subscription, which you can upload.',
  'inv.welcome.lp.adviser.pieces.read':
    'The documents requested for this subscription, which you can read.',
  'inv.welcome.lp.adviser.ends': 'Your access ends on {{date}}.',
  'inv.welcome.lp.adviser.caption': '“Continue” opens the subscription.',
  'inv.welcome.lp.entity.lead':
    'Your account is created. Here is what the space of {{entity}} holds.',
  'inv.welcome.lp.entities.lead':
    'Your account is created. Here is what your space holds: {{entities}}.',
  'inv.welcome.lp.entity.file': 'The entity’s file, put together once.',
  'inv.welcome.lp.entity.subscriptions': 'Its subscriptions, in progress and past.',
  'inv.welcome.lp.entity.commitments': 'Its commitments, capital calls and documents.',
  'inv.welcome.lp.entities.file': 'The file of each entity, put together once.',
  'inv.welcome.lp.entities.subscriptions': 'Their subscriptions, in progress and past.',
  'inv.welcome.lp.entities.commitments': 'Their commitments, capital calls and documents.',
  'inv.welcome.lp.entity.viewer': 'You have read access.',
  'inv.welcome.lp.entity.preparer':
    'You prepare its files and subscriptions, without signing them.',
  'inv.welcome.lp.entity.signatory': 'You prepare and sign for the entity.',
  'inv.welcome.lp.entities.viewer': 'You have read access.',
  'inv.welcome.lp.entities.preparer':
    'You prepare their files and subscriptions, without signing them.',
  'inv.welcome.lp.entities.signatory': 'You prepare and sign for these entities.',
  'inv.welcome.lp.admins.one': 'For other access, see {{first}}, who manages the team.',
  'inv.welcome.lp.admins.two':
    'For other access, see {{first}} or {{second}}, who manage the team.',
  'inv.welcome.lp.admins.three':
    'For other access, see {{first}}, {{second}} or {{third}}, who manage the team.',
  'inv.welcome.lp.admins.many':
    'For other access, see one of the {{count}} people who manage the team, for example {{first}} or {{second}}.',
  'inv.welcome.lp.admins.none': 'For other access, write to 1vest from Help and contact.',
  'inv.welcome.lp.mixed.signatory': 'You prepare and sign for {{entities}}.',
  'inv.welcome.lp.mixed.preparer':
    'You prepare the files and subscriptions of {{entities}}, without signing them.',
  'inv.welcome.lp.mixed.viewer': 'You read {{entities}}.',
  'inv.welcome.lp.entity.caption': '“Continue” opens the space’s home.',
}

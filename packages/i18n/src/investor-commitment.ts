// INV-67 « Engagement », phase 3 of an institutional subscription (investor PRD 10.1, D1 v248
// `Engagement` and `EngagementEtats`, answer 6.137): the fund and the amount, the fund's
// documents, the six groups of declarations accepted on behalf of the entity, where the file
// stands, and the foot. Texts as the frames write them; a value in braces is filled by the screen.
export const investorCommitmentFr = {
  'inv.commitment.fund.title': 'Fonds et montant',
  'inv.commitment.fund': 'Fonds',
  'inv.commitment.class': 'Part',
  'inv.commitment.class.code': 'Part {{code}}',
  'inv.commitment.by_onevest': 'Indiqué par 1vest',
  'inv.commitment.by_onevest.confirmed': 'Indiqué par 1vest, confirmé par {{name}} le {{date}}',
  'inv.commitment.by_onevest.confirmed.plain': 'Indiqué par 1vest, confirmé le {{date}}',
  'inv.commitment.by_onevest.to_confirm': 'Indiqué par 1vest, à confirmer',
  'inv.commitment.by_onevest.to_confirm.by': 'Indiqué par 1vest, à confirmer par {{name}}',
  'inv.commitment.amount.confirm': 'Je confirme ce montant au nom de l’entité.',
  'inv.commitment.amount.confirm.failed': 'Votre choix n’a pas été enregistré. Réessayez.',
  'inv.commitment.amount.confirmed.by': 'Confirmé par {{name}} le {{date}} à {{time}}',
  'inv.commitment.amount.confirmed.at': 'Confirmé le {{date}} à {{time}}',
  'inv.commitment.amount.changed':
    'Modifié par {{name}} le {{date}}, au lieu de {{amount}} indiqués par 1vest',
  'inv.commitment.amount.changed.plain': 'Modifié, au lieu de {{amount}} indiqués par 1vest',
  'inv.commitment.by_onevest.f': 'Indiquée par 1vest',
  'inv.commitment.amount': 'Montant de l’engagement',
  'inv.commitment.amount.aif':
    'Pas de minimum pour cette part : l’entité est déclarée fonds d’investissement alternatif (FIA). Si 1vest ne le confirme pas, le minimum de la part s’applique et votre contact vous le dit avant les signatures.',
  'inv.commitment.amount.help':
    'Un changement de montant est signalé à votre contact 1vest, {{name}}.',
  'inv.commitment.amount.help.unnamed':
    'Un changement de montant est signalé à votre contact 1vest.',
  'inv.commitment.amount.missing': 'Saisissez le montant de l’engagement.',
  'inv.commitment.amount.below': 'Le montant est en dessous du minimum de la part {{code}}.',
  'inv.commitment.amount.above': 'Le montant dépasse le maximum de la part {{code}}.',
  'inv.commitment.amount.unknown':
    'Le minimum de la part {{code}} n’est pas encore connu : le montant ne peut pas être vérifié pour l’instant.',
  'inv.commitment.amount.no_class':
    'La part de l’engagement n’est pas encore fixée : le montant s’indique ensuite.',
  'inv.commitment.amount.frozen':
    'Le montant ne peut plus changer : l’engagement a déjà été signé.',
  'inv.commitment.docs.title': 'Les documents du fonds',
  'inv.commitment.doc.opened': 'Ouvert',
  'inv.commitment.doc.opened.at': 'Ouvert le {{date}} à {{time}}',
  'inv.commitment.doc.open': 'Ouvrir',
  'inv.commitment.doc.reopen': 'Relire',
  'inv.commitment.docs.kid':
    'Le document d’informations clés est remis parce que la catégorie proposée est « Non professionnel ».',
  'inv.commitment.docs.recorded': 'Chaque ouverture est enregistrée avec sa date et son heure.',
  'inv.commitment.doc.unavailable':
    'Pas encore disponible ici : {{docs}}. Les déclarations sur les documents s’acceptent une fois le document ouvert.',
  'inv.commitment.doc.failed':
    'L’ouverture du document n’a pas pu être enregistrée. Réessayez dans un instant.',
  'inv.commitment.decl.title': 'Les déclarations',
  'inv.commitment.decl.intro':
    'Six groupes, à lire et à accepter au nom de l’entité. Les signataires les confirment en signant.',
  'inv.commitment.decl.risks': '1. Risques et durée',
  'inv.commitment.decl.risks.summary':
    'Le risque de perte en capital, l’illiquidité des parts et la durée du fonds.',
  'inv.commitment.decl.documents': '2. Documents',
  'inv.commitment.decl.documents.summary':
    'Le règlement du fonds et le document d’informations clés reçus et lus, l’adhésion au règlement.',
  'inv.commitment.decl.documents.summary.rules':
    'Le règlement du fonds reçu et lu, l’adhésion au règlement.',
  'inv.commitment.decl.capital_calls': '3. Appels de fonds',
  'inv.commitment.decl.capital_calls.summary':
    'L’engagement est appelé en plusieurs fois, à la demande de la société de gestion. Un appel payé en retard expose l’entité aux conséquences prévues par le règlement.',
  'inv.commitment.decl.tax': '4. Fiscalité',
  'inv.commitment.decl.tax.summary':
    'L’auto-certification fiscale de l’entité est exacte, et l’entité signale tout changement.',
  'inv.commitment.decl.source_of_funds': '5. Origine des fonds',
  'inv.commitment.decl.source_of_funds.summary':
    'Les fonds viennent de l’origine déclarée dans le dossier.',
  'inv.commitment.decl.source_of_funds.summary.named':
    'Les fonds viennent de l’origine déclarée dans le dossier : {{origins}}.',
  'inv.commitment.decl.source_of_funds.summary.named.other':
    'Les fonds viennent des origines déclarées dans le dossier : {{origins}}.',
  'inv.commitment.origin.operating_cash': 'Trésorerie d’exploitation',
  'inv.commitment.origin.asset_sale': 'Cession d’actif',
  'inv.commitment.origin.shareholder_contribution': 'Apport des associés',
  'inv.commitment.origin.subsidiary_dividends': 'Dividendes de filiales',
  'inv.commitment.origin.borrowing': 'Emprunt',
  'inv.commitment.origin.other': 'Autre',
  'inv.commitment.decl.investor_category': '6. Catégorie d’investisseur',
  'inv.commitment.decl.investor_category.summary':
    'La catégorie proposée, non professionnel, et les protections qui s’y attachent. 1vest la confirme à la revue du dossier.',
  'inv.commitment.decl.investor_category.summary.any':
    'La catégorie proposée et les protections qui s’y attachent. 1vest la confirme à la revue du dossier.',
  'inv.commitment.decl.accept': 'J’ai lu ces déclarations et je les accepte au nom de l’entité.',
  'inv.commitment.decl.accepted': 'Accepté',
  'inv.commitment.decl.todo': 'À accepter',
  'inv.commitment.decl.by': 'Accepté par {{name}} le {{date}} à {{time}}',
  'inv.commitment.decl.at': 'Accepté le {{date}} à {{time}}',
  'inv.commitment.decl.documents.first': 'Ouvrez d’abord les documents du fonds.',
  'inv.commitment.decl.documents.go': 'Voir les documents',
  'inv.commitment.decl.failed':
    'Votre acceptation n’a pas pu être enregistrée. Réessayez dans un instant.',
  'inv.commitment.status.title': 'Où en est le dossier',
  'inv.commitment.status.body':
    'L’engagement se remplit pendant la revue. Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.',
  'inv.commitment.status.file': 'Voir le dossier de l’entité',
  'inv.commitment.first': 'Voir le premier',
  'inv.commitment.next': 'Aller aux signatures',
  'inv.commitment.left.one': 'Reste {{what}}',
  'inv.commitment.left.amount': 'le montant à indiquer',
  'inv.commitment.left.confirm': '1 montant à confirmer',
  'inv.commitment.left.share_class': 'la part à fixer',
  'inv.commitment.left.docs.one': '1 document à ouvrir',
  'inv.commitment.left.docs.other': '{{n}} documents à ouvrir',
  'inv.commitment.left.groups.one': '1 groupe de déclarations',
  'inv.commitment.left.groups.other': '{{n}} groupes de déclarations',
  'inv.commitment.complete.title': 'Engagement complet',
  'inv.commitment.complete.review':
    'Les six groupes sont acceptés et les documents ouverts. Les signatures s’ouvrent une fois le dossier de l’entité approuvé par la conformité de 1vest.',
  'inv.commitment.complete.approved':
    '1vest a approuvé le dossier de l’entité le {{date}}. Les signatures sont ouvertes : chaque signataire reçoit une invitation et signe sur son appareil.',
} as const

export const investorCommitmentEn: Record<keyof typeof investorCommitmentFr, string> = {
  'inv.commitment.fund.title': 'Fund and amount',
  'inv.commitment.fund': 'Fund',
  'inv.commitment.class': 'Class',
  'inv.commitment.class.code': 'Class {{code}}',
  'inv.commitment.by_onevest': 'Set by 1vest',
  'inv.commitment.by_onevest.confirmed': 'Set by 1vest, confirmed by {{name}} on {{date}}',
  'inv.commitment.by_onevest.confirmed.plain': 'Set by 1vest, confirmed on {{date}}',
  'inv.commitment.by_onevest.to_confirm': 'Set by 1vest, to be confirmed',
  'inv.commitment.by_onevest.to_confirm.by': 'Set by 1vest, to be confirmed by {{name}}',
  'inv.commitment.amount.confirm': 'I confirm this amount on behalf of the entity.',
  'inv.commitment.amount.confirm.failed': 'Your choice was not recorded. Try again.',
  'inv.commitment.amount.confirmed.by': 'Confirmed by {{name}} on {{date}} at {{time}}',
  'inv.commitment.amount.confirmed.at': 'Confirmed on {{date}} at {{time}}',
  'inv.commitment.amount.changed':
    'Changed by {{name}} on {{date}}, instead of the {{amount}} set by 1vest',
  'inv.commitment.amount.changed.plain': 'Changed, instead of the {{amount}} set by 1vest',
  'inv.commitment.by_onevest.f': 'Set by 1vest',
  'inv.commitment.amount': 'Commitment amount',
  'inv.commitment.amount.aif':
    'No minimum for this class: the entity is declared an alternative investment fund (AIF). If 1vest does not confirm it, the class’s minimum applies and your contact tells you before the signatures.',
  'inv.commitment.amount.help': 'A change of amount is reported to your 1vest contact, {{name}}.',
  'inv.commitment.amount.help.unnamed': 'A change of amount is reported to your 1vest contact.',
  'inv.commitment.amount.missing': 'Enter the amount of the commitment.',
  'inv.commitment.amount.below': 'The amount is below the minimum of class {{code}}.',
  'inv.commitment.amount.above': 'The amount is above the maximum of class {{code}}.',
  'inv.commitment.amount.unknown':
    'The minimum of class {{code}} is not known yet: the amount cannot be checked for now.',
  'inv.commitment.amount.no_class':
    'The class of the commitment is not set yet: the amount is entered afterwards.',
  'inv.commitment.amount.frozen':
    'The amount can no longer change: the commitment is already signed.',
  'inv.commitment.docs.title': 'The fund’s documents',
  'inv.commitment.doc.opened': 'Opened',
  'inv.commitment.doc.opened.at': 'Opened on {{date}} at {{time}}',
  'inv.commitment.doc.open': 'Open',
  'inv.commitment.doc.reopen': 'Read again',
  'inv.commitment.docs.kid':
    'The key information document is provided because the proposed category is “Non-professional”.',
  'inv.commitment.docs.recorded': 'Each opening is recorded with its date and time.',
  'inv.commitment.doc.unavailable':
    'Not available here yet: {{docs}}. The declarations on the documents are accepted once the document is open.',
  'inv.commitment.doc.failed':
    'The opening of the document could not be recorded. Try again in a moment.',
  'inv.commitment.decl.title': 'The declarations',
  'inv.commitment.decl.intro':
    'Six groups, to read and accept on behalf of the entity. The signatories confirm them when they sign.',
  'inv.commitment.decl.risks': '1. Risks and term',
  'inv.commitment.decl.risks.summary':
    'The risk of capital loss, the illiquidity of the units and the term of the fund.',
  'inv.commitment.decl.documents': '2. Documents',
  'inv.commitment.decl.documents.summary':
    'The fund rules and the key information document received and read, adherence to the rules.',
  'inv.commitment.decl.documents.summary.rules':
    'The fund rules received and read, adherence to the rules.',
  'inv.commitment.decl.capital_calls': '3. Capital calls',
  'inv.commitment.decl.capital_calls.summary':
    'The commitment is called in several instalments, at the management company’s request. A call paid late exposes the entity to the consequences the rules provide for.',
  'inv.commitment.decl.tax': '4. Tax',
  'inv.commitment.decl.tax.summary':
    'The entity’s tax self-certification is accurate, and the entity reports any change.',
  'inv.commitment.decl.source_of_funds': '5. Source of funds',
  'inv.commitment.decl.source_of_funds.summary':
    'The funds come from the source declared in the file.',
  'inv.commitment.decl.source_of_funds.summary.named':
    'The funds come from the source declared in the file: {{origins}}.',
  'inv.commitment.decl.source_of_funds.summary.named.other':
    'The funds come from the sources declared in the file: {{origins}}.',
  'inv.commitment.origin.operating_cash': 'Operating cash',
  'inv.commitment.origin.asset_sale': 'Asset sale',
  'inv.commitment.origin.shareholder_contribution': 'Shareholder contribution',
  'inv.commitment.origin.subsidiary_dividends': 'Subsidiary dividends',
  'inv.commitment.origin.borrowing': 'Borrowing',
  'inv.commitment.origin.other': 'Other',
  'inv.commitment.decl.investor_category': '6. Investor category',
  'inv.commitment.decl.investor_category.summary':
    'The proposed category, non-professional, and the protections that come with it. 1vest confirms it when reviewing the file.',
  'inv.commitment.decl.investor_category.summary.any':
    'The proposed category and the protections that come with it. 1vest confirms it when reviewing the file.',
  'inv.commitment.decl.accept':
    'I have read these declarations and accept them on behalf of the entity.',
  'inv.commitment.decl.accepted': 'Accepted',
  'inv.commitment.decl.todo': 'To accept',
  'inv.commitment.decl.by': 'Accepted by {{name}} on {{date}} at {{time}}',
  'inv.commitment.decl.at': 'Accepted on {{date}} at {{time}}',
  'inv.commitment.decl.documents.first': 'Open the fund’s documents first.',
  'inv.commitment.decl.documents.go': 'See the documents',
  'inv.commitment.decl.failed': 'Your acceptance could not be recorded. Try again in a moment.',
  'inv.commitment.status.title': 'Where the file stands',
  'inv.commitment.status.body':
    'The commitment is filled in during the review. Signatures open once 1vest’s compliance has approved the entity’s file.',
  'inv.commitment.status.file': 'See the entity’s file',
  'inv.commitment.first': 'See the first one',
  'inv.commitment.next': 'Go to signatures',
  'inv.commitment.left.one': '{{what}} left',
  'inv.commitment.left.amount': 'the amount to enter',
  'inv.commitment.left.confirm': '1 amount to confirm',
  'inv.commitment.left.share_class': 'the class to set',
  'inv.commitment.left.docs.one': '1 document to open',
  'inv.commitment.left.docs.other': '{{n}} documents to open',
  'inv.commitment.left.groups.one': '1 group of declarations',
  'inv.commitment.left.groups.other': '{{n}} groups of declarations',
  'inv.commitment.complete.title': 'Commitment complete',
  'inv.commitment.complete.review':
    'The six groups are accepted and the documents opened. Signatures open once 1vest’s compliance has approved the entity’s file.',
  'inv.commitment.complete.approved':
    '1vest approved the entity’s file on {{date}}. Signatures are open: each signatory receives an invitation and signs on their device.',
}

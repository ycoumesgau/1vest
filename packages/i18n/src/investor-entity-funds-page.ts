// INV-66 « Origine des fonds et compte », the page (investor PRD 10, #573 phase 2): D1 v269
// `OrigineFonds`, `OrigineFondsEtats`, (suite) v29 (#1069 points 22 to 25), v46 (#1131 states 1 and
// 2). Texts as the frames write them; a value in braces is filled by the screen. The section's
// common words (the bar, the send, the review) are INV-62's (`inv.ei.*`, `inv.es.*`).
export const investorEntityFundsPageFr = {
  'inv.eo.title': 'Origine des fonds et compte',
  'inv.eo.lead':
    'Pour cet engagement : d’où vient l’argent, et le compte de l’entité qui paiera et recevra les versements.',
  'inv.eo.origin.title': 'Origine des fonds',
  'inv.eo.origin.legend': 'D’où viennent les fonds de cet engagement ?',
  'inv.eo.origin.operating_cash': 'Trésorerie d’exploitation',
  'inv.eo.origin.asset_sale': 'Cession d’actif',
  'inv.eo.origin.partner_contribution': 'Apport des associés',
  'inv.eo.origin.subsidiary_dividends': 'Dividendes de filiales',
  'inv.eo.origin.loan': 'Emprunt',
  'inv.eo.origin.other': 'Autre',
  'inv.eo.explanation': 'Précisions',
  'inv.eo.explanation.help': 'Quelle opération, à quelle date, pour quel montant.',
  'inv.eo.evidence': 'Justificatif',
  'inv.eo.evidence.drop': 'Glissez ici le justificatif',
  'inv.eo.evidence.hint':
    'Un document qui montre d’où vient l’argent : l’exemple s’adapte à l’origine choisie.',
  'inv.eo.evidence.example.operating_cash':
    'Par exemple les derniers comptes annuels ou un relevé du compte de l’entité.',
  'inv.eo.evidence.example.asset_sale':
    'Par exemple l’acte de cession ou le relevé qui montre le prix reçu.',
  'inv.eo.evidence.example.partner_contribution':
    'Par exemple le procès-verbal de l’augmentation de capital ou la convention d’avance en compte courant.',
  'inv.eo.evidence.example.subsidiary_dividends':
    'Par exemple le procès-verbal de l’assemblée qui a voté les dividendes.',
  'inv.eo.evidence.example.loan': 'Par exemple le contrat de prêt ou l’offre de prêt signée.',
  'inv.eo.evidence.example.other': 'Un document qui établit l’origine des fonds.',
  'inv.eo.filed': 'Déposé le {{date}}',
  'inv.eo.account.title': 'Compte de l’entité',
  'inv.eo.rib': 'Le RIB de l’entité',
  'inv.eo.rib.drop': 'Glissez ici le RIB',
  'inv.eo.rib.why':
    'Il prouve que le compte est au nom de l’entité. Il doit être tenu dans l’Union européenne ou l’Espace économique européen.',
  'inv.eo.rib.first':
    'L’IBAN, le BIC et le titulaire sont lus sur le RIB : vous les vérifiez ensuite.',
  'inv.eo.rib.unread':
    'Le RIB est bien reçu, mais nous n’avons pas pu le lire. Saisissez l’IBAN et le titulaire comme ils y figurent : nos équipes les comparent ensuite au document.',
  'inv.eo.rib.read.one': '1 information lue, à accepter',
  'inv.eo.rib.read.other': '{{n}} informations lues, à accepter une par une',
  'inv.eo.rib.accepted': '{{n}} informations lues, acceptées',
  'inv.eo.rib.reading': 'Lecture du document…',
  'inv.eo.rib.reading.sr': 'Lecture du RIB en cours',
  'inv.eo.rib.read.plain.one': '1 information lue',
  'inv.eo.rib.read.plain.other': '{{n}} informations lues',
  'inv.eo.iban': 'IBAN',
  'inv.eo.iban.fictitious': 'Banque de démonstration, France. IBAN fictif.',
  'inv.eo.iban.placeholder': 'FR76 …',
  'inv.eo.bic': 'BIC',
  'inv.eo.bic.help': 'Déduit de l’IBAN.',
  'inv.eo.holder': 'Titulaire du compte',
  'inv.eo.holder.help': 'Comme sur le RIB.',
  'inv.eo.outside':
    'Ce compte est tenu {{where}}, hors de l’Union européenne et de l’Espace économique européen. Il est enregistré : vous pouvez finir le dossier, mais l’engagement ne peut pas se poursuivre en ligne avec ce compte. Votre contact 1vest reprend ce point avec vous.',
  'inv.eo.holder.other':
    'Ce compte est au nom de {{holder}}, pas de {{entity}}. Les distributions sont versées sur un compte de l’entité : déposez son RIB.',
  'inv.eo.holder.payer':
    'Une autre entité du groupe paiera les appels de fonds ? Déclarez-le plus bas : le compte de l’entité reste demandé pour les distributions.',
  'inv.eo.piece.replace': 'Remplacer {{name}}',
  'inv.eo.piece.remove': 'Retirer {{name}}',
  'inv.eo.remove.rib.title': 'Retirer ce RIB ?',
  'inv.eo.remove.rib.body':
    'L’IBAN, le BIC et le titulaire lus sur ce document sont effacés avec lui. Déposez ensuite le RIB du compte à utiliser.',
  'inv.eo.remove.rib.keep': 'Garder ce RIB',
  'inv.eo.remove.evidence.title': 'Retirer ce justificatif ?',
  'inv.eo.remove.evidence.body': 'Le document est retiré de la section.',
  'inv.eo.remove.evidence.keep': 'Garder ce justificatif',
  'inv.eo.remove.go': 'Retirer',
  'inv.eo.removed.rib': 'RIB retiré.',
  'inv.eo.removed.evidence': 'Justificatif retiré.',
  'inv.eo.remove.failed': 'Le document n’est pas retiré. Réessayez dans un instant.',
  'inv.eo.account.failed': 'Le compte n’est pas enregistré. Réessayez dans un instant.',
  'inv.eo.payer.check': 'Les fonds viendront d’une autre entité du groupe',
  'inv.eo.payer.help': 'Déclarez-le ici : le paiement venant d’elle ne sera pas bloqué.',
  'inv.eo.payer.legend': 'Quelle entité paiera ?',
  'inv.eo.payer.mark': 'Les entités du graphe de détention aux liens validés',
  'inv.eo.payer.revalidate': 'Lien à valider de nouveau',
  'inv.eo.payer.reason': 'Pourquoi ?',
  'inv.eo.payer.reason_help':
    'Le lien entre les deux entités et ce que l’autre entité paiera. Par exemple : « La société civile, actionnaire à 80 %, réglera les appels de fonds. »',
  'inv.eo.payer.note':
    'L’entité qui paie doit figurer dans le graphe de détention. Ses paiements seront rapprochés de cet engagement sans alerte.',
  'inv.eo.payer.none':
    'Le graphe de détention ne compte pas d’autre entité du groupe. Ajoutez-la d’abord dans Détention et contrôle : elle apparaîtra ici.',
  'inv.eo.payer.not_validated':
    'Le graphe de détention n’est pas encore validé : les entités du groupe apparaissent ici une fois leurs liens validés.',
  'inv.eo.payer.graph': 'Ouvrir Détention et contrôle',
  'inv.eo.payer.left.title': '{{name}} n’est plus dans le graphe de détention',
  'inv.eo.payer.left.body':
    'Elle n’en fait plus partie depuis le {{date}} : elle ne peut plus payer cet engagement. Choisissez une autre entité du groupe, ou décochez la case si {{entity}} paie elle-même.',
  'inv.eo.payer.unvalidated.title': 'Le lien de {{name}} n’est plus validé',
  'inv.eo.payer.unvalidated.body':
    'Son lien avec l’entité est revenu à valider dans Détention et contrôle le {{date}} : tant qu’il ne l’est pas de nouveau, elle ne peut pas payer cet engagement. Validez ce lien, ou choisissez une autre entité du groupe.',
  'inv.eo.know.title': 'À savoir',
  'inv.eo.know.body':
    'Les appels de fonds se paient depuis ce compte, et les distributions y sont versées. Plus tard, un changement de compte sera confirmé par un code et vérifié par 1vest.',
  // The bar (v46 1 a, 1 b, 2; (suite) v29 22 to 24).
  'inv.eo.count.answers.one': '1 réponse',
  'inv.eo.count.answers.other': '{{n}} réponses',
  'inv.eo.count.pieces.one': '1 pièce',
  'inv.eo.count.pieces.other': '{{n}} pièces',
  'inv.eo.and': '{{a}} et {{b}}',
  'inv.eo.left': 'Encore {{what}} : {{list}}',
  'inv.eo.replace': '1 pièce à remplacer : {{list}}',
  'inv.eo.to_review': '1 réponse à revoir : {{list}}',
  'inv.eo.sentence': '{{s}}.',
  'inv.eo.missing.origin': 'origine des fonds',
  'inv.eo.missing.explanation': 'précisions',
  'inv.eo.missing.payer': 'entité qui paiera',
  'inv.eo.missing.payer_reason': 'motif du paiement',
  'inv.eo.missing.evidence': 'justificatif',
  'inv.eo.missing.rib': 'RIB de l’entité',
  // The answers as a list, once sent (v29 point 7, v248's box).
  'inv.eo.summary.account': 'Compte de l’entité',
  'inv.eo.summary.payer': 'Entité qui paie',
  'inv.eo.summary.self': '{{entity}}, elle-même',
  'inv.eo.summary.none': 'Pas encore répondu',
}

export const investorEntityFundsPageEn: Record<keyof typeof investorEntityFundsPageFr, string> = {
  'inv.eo.title': 'Source of funds and account',
  'inv.eo.lead':
    'For this commitment: where the money comes from, and the account of the entity that will pay and receive the payments.',
  'inv.eo.origin.title': 'Source of funds',
  'inv.eo.origin.legend': 'Where does the money for this commitment come from?',
  'inv.eo.origin.operating_cash': 'Operating cash',
  'inv.eo.origin.asset_sale': 'Sale of an asset',
  'inv.eo.origin.partner_contribution': 'Shareholders’ contribution',
  'inv.eo.origin.subsidiary_dividends': 'Dividends from subsidiaries',
  'inv.eo.origin.loan': 'Loan',
  'inv.eo.origin.other': 'Other',
  'inv.eo.explanation': 'Details',
  'inv.eo.explanation.help': 'Which transaction, on what date, for what amount.',
  'inv.eo.evidence': 'Evidence',
  'inv.eo.evidence.drop': 'Drop the evidence here',
  'inv.eo.evidence.hint':
    'A document that shows where the money comes from: the example follows the origin you choose.',
  'inv.eo.evidence.example.operating_cash':
    'For example the latest annual accounts or a statement of the entity’s account.',
  'inv.eo.evidence.example.asset_sale':
    'For example the deed of sale or the statement showing the price received.',
  'inv.eo.evidence.example.partner_contribution':
    'For example the minutes of the capital increase or the shareholder loan agreement.',
  'inv.eo.evidence.example.subsidiary_dividends':
    'For example the minutes of the meeting that voted the dividends.',
  'inv.eo.evidence.example.loan': 'For example the loan agreement or the signed loan offer.',
  'inv.eo.evidence.example.other': 'A document that establishes the source of funds.',
  'inv.eo.filed': 'Filed on {{date}}',
  'inv.eo.account.title': 'Entity’s account',
  'inv.eo.rib': 'The entity’s bank details',
  'inv.eo.rib.drop': 'Drop the bank details here',
  'inv.eo.rib.why':
    'They prove the account is in the entity’s name. It must be held in the European Union or the European Economic Area.',
  'inv.eo.rib.first':
    'The IBAN, the BIC and the holder are read from the bank details: you check them afterwards.',
  'inv.eo.rib.unread':
    'The bank details are received, but we could not read them. Enter the IBAN and the holder as they appear: our teams then compare them with the document.',
  'inv.eo.rib.read.one': '1 detail read, to accept',
  'inv.eo.rib.read.other': '{{n}} details read, to accept one by one',
  'inv.eo.rib.accepted': '{{n}} details read, accepted',
  'inv.eo.rib.reading': 'Reading the document…',
  'inv.eo.rib.reading.sr': 'Reading the bank details',
  'inv.eo.rib.read.plain.one': '1 detail read',
  'inv.eo.rib.read.plain.other': '{{n}} details read',
  'inv.eo.iban': 'IBAN',
  'inv.eo.iban.fictitious': 'Demonstration bank, France. Fictitious IBAN.',
  'inv.eo.iban.placeholder': 'FR76 …',
  'inv.eo.bic': 'BIC',
  'inv.eo.bic.help': 'Deduced from the IBAN.',
  'inv.eo.holder': 'Account holder',
  'inv.eo.holder.help': 'As on the bank details.',
  'inv.eo.outside':
    'This account is held {{where}}, outside the European Union and the European Economic Area. It is saved: you can finish the file, but the commitment cannot go on online with this account. Your 1vest contact takes this point up with you.',
  'inv.eo.holder.other':
    'This account is in the name of {{holder}}, not {{entity}}. Distributions are paid to an account of the entity: drop its bank details.',
  'inv.eo.holder.payer':
    'Another group entity will pay the capital calls? Declare it below: the entity’s account is still needed for distributions.',
  'inv.eo.piece.replace': 'Replace {{name}}',
  'inv.eo.piece.remove': 'Remove {{name}}',
  'inv.eo.remove.rib.title': 'Remove these bank details?',
  'inv.eo.remove.rib.body':
    'The IBAN, the BIC and the holder read on this document are erased with it. Then drop the bank details of the account to use.',
  'inv.eo.remove.rib.keep': 'Keep these bank details',
  'inv.eo.remove.evidence.title': 'Remove this evidence?',
  'inv.eo.remove.evidence.body': 'The document is removed from the section.',
  'inv.eo.remove.evidence.keep': 'Keep this evidence',
  'inv.eo.remove.go': 'Remove',
  'inv.eo.removed.rib': 'Bank details removed.',
  'inv.eo.removed.evidence': 'Evidence removed.',
  'inv.eo.remove.failed': 'The document was not removed. Try again in a moment.',
  'inv.eo.account.failed': 'The account was not saved. Try again in a moment.',
  'inv.eo.payer.check': 'The money will come from another group entity',
  'inv.eo.payer.help': 'Declare it here: the payment coming from it will not be held.',
  'inv.eo.payer.legend': 'Which entity will pay?',
  'inv.eo.payer.mark': 'Group entities whose links are validated',
  'inv.eo.payer.revalidate': 'Link to validate again',
  'inv.eo.payer.reason': 'Why?',
  'inv.eo.payer.reason_help':
    'The link between the two entities and what the other entity will pay. For example: “The non-trading company, an 80% shareholder, will pay the capital calls.”',
  'inv.eo.payer.note':
    'The paying entity must be in the holding graph. Its payments will be matched to this commitment with no alert.',
  'inv.eo.payer.none':
    'The holding graph has no other group entity. Add it first in Holding and control: it will appear here.',
  'inv.eo.payer.not_validated':
    'The holding graph is not validated yet: the group’s entities appear here once their links are validated.',
  'inv.eo.payer.graph': 'Open Holding and control',
  'inv.eo.payer.left.title': '{{name}} is no longer in the holding graph',
  'inv.eo.payer.left.body':
    'It has not been part of it since {{date}}: it can no longer pay this commitment. Choose another group entity, or untick the box if {{entity}} pays itself.',
  'inv.eo.payer.unvalidated.title': '{{name}}’s link is no longer validated',
  'inv.eo.payer.unvalidated.body':
    'Its link with the entity went back to be validated in Holding and control on {{date}}: until it is validated again, it cannot pay this commitment. Validate this link, or choose another group entity.',
  'inv.eo.know.title': 'Good to know',
  'inv.eo.know.body':
    'Capital calls are paid from this account, and distributions are paid into it. Later, a change of account will be confirmed by a code and checked by 1vest.',
  'inv.eo.count.answers.one': '1 answer',
  'inv.eo.count.answers.other': '{{n}} answers',
  'inv.eo.count.pieces.one': '1 document',
  'inv.eo.count.pieces.other': '{{n}} documents',
  'inv.eo.and': '{{a}} and {{b}}',
  'inv.eo.left': '{{what}} more: {{list}}',
  'inv.eo.replace': '1 document to replace: {{list}}',
  'inv.eo.to_review': '1 answer to review: {{list}}',
  'inv.eo.sentence': '{{s}}.',
  'inv.eo.missing.origin': 'source of funds',
  'inv.eo.missing.explanation': 'details',
  'inv.eo.missing.payer': 'paying entity',
  'inv.eo.missing.payer_reason': 'reason for the payment',
  'inv.eo.missing.evidence': 'evidence',
  'inv.eo.missing.rib': 'entity’s bank details',
  'inv.eo.summary.account': 'Entity’s account',
  'inv.eo.summary.payer': 'Paying entity',
  'inv.eo.summary.self': '{{entity}}, itself',
  'inv.eo.summary.none': 'Not answered yet',
}

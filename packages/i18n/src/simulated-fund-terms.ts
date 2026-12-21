// The rules and the key information documents of the simulated institutional funds (owner,
// 14 December 2026: simulated documents for these funds): without them an LP team's commitment
// (INV-67) and its signatures wait on documents nobody can open. Each page says what it is and
// holds no figure of the fund.

export const simulatedFundTermsFr = {
  'simterms.regulation.row': 'Règlement du fonds, document de démonstration',
  'simterms.kid.row': 'Document d’informations clés de démonstration · part {{code}}',
  'simterms.regulation.file': 'Reglement-demonstration-{{fund}}.pdf',
  'simterms.kid.file': 'DIC-demonstration-{{fund}}-{{code}}.pdf',
  'simterms.header': 'Document de démonstration\nFonds simulé',
  'simterms.regulation.heading': 'Règlement du fonds',
  'simterms.kid.heading': 'Document d’informations clés',
  'simterms.banner.title': 'Fonds simulé : ce document n’est pas celui du fonds',
  'simterms.banner.regulation':
    'Ce fonds est simulé pour la démonstration. Cette page tient lieu de son règlement pour que l’engagement et sa signature puissent se poursuivre. Elle ne contient aucune clause ni aucune donnée du fonds.',
  'simterms.banner.kid':
    'Ce fonds est simulé pour la démonstration. Cette page tient lieu du document d’informations clés de la part pour que l’engagement et sa signature puissent se poursuivre. Elle ne contient aucune donnée du fonds.',
  'simterms.product': 'Produit',
  'simterms.classes': 'Parts',
  'simterms.isin': 'Code ISIN',
  'simterms.regulation.what.items':
    'L’objet, la stratégie et les restrictions d’investissement du fonds|Les catégories de parts, les investisseurs qui peuvent les souscrire et les montants minimums|Les appels de fonds, les distributions et les conséquences d’un défaut de paiement|La durée du fonds, les rachats et les cessions de parts|Les frais, la commission de performance et la gouvernance (comité consultatif, assemblées)',
  'simterms.where':
    'Le document officiel est remis par la société de gestion avant toute souscription réelle. Avant toute décision réelle, lisez-le en entier.',
} as const

export const simulatedFundTermsEn: Record<keyof typeof simulatedFundTermsFr, string> = {
  'simterms.regulation.row': 'Fund rules, demonstration document',
  'simterms.kid.row': 'Demonstration key information document · class {{code}}',
  'simterms.regulation.file': 'Rules-demonstration-{{fund}}.pdf',
  'simterms.kid.file': 'KID-demonstration-{{fund}}-{{code}}.pdf',
  'simterms.header': 'Demonstration document\nSimulated fund',
  'simterms.regulation.heading': 'Fund rules',
  'simterms.kid.heading': 'Key information document',
  'simterms.banner.title': 'Simulated fund: this is not the fund’s document',
  'simterms.banner.regulation':
    'This fund is simulated for the demonstration. This page stands in for its rules so that the commitment and its signature can go on. It holds no clause and no data of the fund.',
  'simterms.banner.kid':
    'This fund is simulated for the demonstration. This page stands in for the class’s key information document so that the commitment and its signature can go on. It holds no data of the fund.',
  'simterms.product': 'Product',
  'simterms.classes': 'Classes',
  'simterms.isin': 'ISIN code',
  'simterms.regulation.what.items':
    'The fund’s object, strategy and investment restrictions|The classes of units, who may subscribe to them and the minimum amounts|Capital calls, distributions and the consequences of a default|The fund’s term, redemptions and transfers of units|The fees, the carried interest and the governance (advisory committee, meetings)',
  'simterms.where':
    'The official document is given by the management company before any real subscription. Before any real decision, read it in full.',
}

// The stand-in for a key information document 1vest has not published (owner, 7 December
// 2026): a page that says what it is, so that the journey of INV-51 can go on in the demo. It
// holds no figure of the fund: none is published.

export const demoKidFr = {
  'demo_kid.title': 'Document de démonstration, DIC non publié · part {{code}}',
  'demo_kid.document_title':
    'Document d’informations clés de démonstration · {{fund}} · part {{code}}',
  'demo_kid.header': 'Document de démonstration\nDIC non publié',
  'demo_kid.heading': 'Document d’informations clés',
  'demo_kid.tag': 'Exemple de démonstration',
  'demo_kid.watermark': 'DÉMONSTRATION',
  'demo_kid.banner.title': 'Ce document n’est pas le DIC du fonds',
  'demo_kid.banner.text':
    '1vest n’a pas publié de document d’informations clés pour cette part à la date de la démonstration. Cette page le remplace pour que le parcours de souscription puisse se poursuivre. Elle ne contient aucune donnée du fonds.',
  'demo_kid.product': 'Produit',
  'demo_kid.fund': 'Fonds',
  'demo_kid.class': 'Part',
  'demo_kid.isin': 'Code ISIN',
  'demo_kid.manufacturer': 'Initiateur',
  'demo_kid.what.heading': 'Ce que contiendrait le vrai document',
  'demo_kid.what.items':
    'Les objectifs et la stratégie du fonds|L’indicateur de risque, de 1 à 7, et les scénarios de performance|Les coûts, ponctuels et récurrents, et leur effet sur le rendement|La durée de détention recommandée et les conditions de sortie|La procédure de réclamation',
  'demo_kid.where':
    'Le document d’informations clés officiel est remis par 1vest ou par votre conseiller dès sa publication. Avant toute décision réelle, lisez-le, ainsi que le règlement du fonds.',
  'demo_kid.page': 'Page {{n}} sur {{total}}',
} as const

export const demoKidEn: Record<keyof typeof demoKidFr, string> = {
  'demo_kid.title': 'Demonstration document, KID not published · class {{code}}',
  'demo_kid.document_title': 'Demonstration key information document · {{fund}} · class {{code}}',
  'demo_kid.header': 'Demonstration document\nKID not published',
  'demo_kid.heading': 'Key information document',
  'demo_kid.tag': 'Demonstration example',
  'demo_kid.watermark': 'DEMONSTRATION',
  'demo_kid.banner.title': 'This document is not the fund’s KID',
  'demo_kid.banner.text':
    '1vest had not published a key information document for this class on the day of the demonstration. This page stands in for it so that the subscription journey can go on. It holds no data of the fund.',
  'demo_kid.product': 'Product',
  'demo_kid.fund': 'Fund',
  'demo_kid.class': 'Class',
  'demo_kid.isin': 'ISIN code',
  'demo_kid.manufacturer': 'Manufacturer',
  'demo_kid.what.heading': 'What the real document would hold',
  'demo_kid.what.items':
    'The fund’s objectives and strategy|The risk indicator, from 1 to 7, and the performance scenarios|The costs, one-off and recurring, and their effect on the return|The recommended holding period and how to exit|How to complain',
  'demo_kid.where':
    'The official key information document is given by 1vest or by your adviser once published. Before any real decision, read it, and the fund’s rules.',
  'demo_kid.page': 'Page {{n}} of {{total}}',
}

// The bank details of an order as a PDF (#1264, D0 v107 `RibPdf-souscription`, #478): what
// « Télécharger le RIB » gives on INV-57 while a transfer is awaited. The IBAN is the order's
// own, visibly fictitious (rule 9); R8 and R10 are the keys `ui.footer.legal` and `demo.banner`.
export const ribFr = {
  'rib.document_title': 'Relevé d’identité bancaire, {{reference}}',
  'rib.filename': 'onevest-rib-souscription-{{reference}}.pdf',
  'rib.head': 'Coordonnées de règlement · Espace investisseur · {{holder}}',
  'rib.running': 'Relevé d’identité bancaire {{reference}}',
  'rib.title': 'Relevé d’identité bancaire',
  'rib.operation': 'Souscription · {{fund}}',
  'rib.issued': 'Émis le {{date}}.',
  'rib.beneficiary': 'Bénéficiaire et coordonnées bancaires',
  'rib.fake.title': 'IBAN fictif.',
  'rib.fake': 'Document de démonstration : n’envoyez aucun virement vers ces coordonnées.',
  'rib.holder': 'Titulaire du compte',
  'rib.iban': 'IBAN (fictif)',
  'rib.bic': 'BIC (fictif)',
  'rib.bank': 'Banque',
  'rib.bank.name': 'Banque de démonstration (fictive)',
  'rib.reference': 'Référence à indiquer',
  'rib.reference.why':
    'Indiquez-la telle quelle dans le libellé ou la référence du virement : c’est elle qui rattache votre paiement à cette souscription.',
  'rib.amount': 'Montant',
  'rib.amount.due': 'Montant à régler',
  'rib.amount.rest': 'Reste à régler',
  'rib.signed': 'Bulletin signé le',
  'rib.how': 'Comment régler',
  'rib.how.account':
    'Par virement en euros, depuis un compte à votre nom, ouvert dans une banque de l’Union européenne ou de l’Espace économique européen. Un virement venant d’un autre compte sera vérifié.',
  'rib.how.fraud':
    'Ces coordonnées sont celles affichées dans votre espace. Avant de faire le virement, comparez-les avec l’écran : 1vest ne change jamais de coordonnées bancaires par e-mail ni par téléphone.',
  'rib.foot':
    'Relevé d’identité bancaire du bénéficiaire, tiré de votre espace le {{date}}. Il ne vaut pas preuve de paiement.',
  'rib.page': 'Page {{n}} sur {{total}}',
}

export const ribEn: Record<keyof typeof ribFr, string> = {
  'rib.document_title': 'Bank details, {{reference}}',
  'rib.filename': 'onevest-bank-details-subscription-{{reference}}.pdf',
  'rib.head': 'Payment details · Investor space · {{holder}}',
  'rib.running': 'Bank details {{reference}}',
  'rib.title': 'Bank details',
  'rib.operation': 'Subscription · {{fund}}',
  'rib.issued': 'Issued on {{date}}.',
  'rib.beneficiary': 'Beneficiary and bank details',
  'rib.fake.title': 'Fictitious IBAN.',
  'rib.fake': 'Demonstration document: send no transfer to these details.',
  'rib.holder': 'Account holder',
  'rib.iban': 'IBAN (fictitious)',
  'rib.bic': 'BIC (fictitious)',
  'rib.bank': 'Bank',
  'rib.bank.name': 'Demonstration bank (fictitious)',
  'rib.reference': 'Reference to quote',
  'rib.reference.why':
    'Quote it as it is in the transfer’s label or reference: it is what links your payment to this subscription.',
  'rib.amount': 'Amount',
  'rib.amount.due': 'Amount to pay',
  'rib.amount.rest': 'Remaining to pay',
  'rib.signed': 'Form signed on',
  'rib.how': 'How to pay',
  'rib.how.account':
    'By transfer in euros, from an account in your name, held at a bank of the European Union or the European Economic Area. A transfer from another account will be checked.',
  'rib.how.fraud':
    'These details are those shown in your space. Before the transfer, compare them with the screen: 1vest never changes its bank details by e-mail or phone.',
  'rib.foot':
    'Beneficiary’s bank details, taken from your space on {{date}}. They are no proof of payment.',
  'rib.page': 'Page {{n}} of {{total}}',
}

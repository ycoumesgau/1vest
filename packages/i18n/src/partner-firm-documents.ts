// PAR-51 « Documents du cabinet » (lot 8, #575): D2 v172, board `PAR-51`, a section of PAR-50
// « Documents ». Texts as the frames write them.
export const partnerFirmDocumentsFr = {
  'partner.docs.firm.head.f': 'Réservé à la dirigeante du cabinet',
  'partner.docs.firm.head.m': 'Réservé au dirigeant du cabinet',
  'partner.docs.firm.agreement': 'Convention de distribution',
  'partner.docs.firm.agreement.amendment': 'Avenant n° {{n}} à la convention de distribution',
  'partner.docs.firm.agreement.amendment.download': 'Télécharger l’avenant n° {{n}}',
  'partner.docs.firm.agreement.signed': 'Signée le {{date}}',
  'partner.docs.firm.agreement.signed.by': 'Signée le {{date}} par {{name}} et 1vest',
  'partner.docs.firm.agreement.amendment.signed': 'Signé le {{date}}',
  'partner.docs.firm.agreement.amendment.signed.by': 'Signé le {{date}} par {{name}} et 1vest',
  'partner.docs.firm.agreement.until': 'valable jusqu’au {{date}}',
  'partner.docs.firm.agreement.since.until':
    'en vigueur depuis le {{date}}, valable jusqu’au {{until}}',
  'partner.docs.firm.agreement.current': 'en vigueur',
  'partner.docs.firm.agreement.replaced':
    'en vigueur jusqu’au {{date}}, remplacée par l’avenant n° {{n}}',
  'partner.docs.firm.agreement.amendment.replaced':
    'en vigueur jusqu’au {{date}}, remplacé par l’avenant n° {{n}}',
  'partner.docs.firm.agreement.ended': 'échue le {{date}}',
  'partner.docs.firm.agreement.in_force': 'En vigueur',
  'partner.docs.firm.agreement.one':
    'Aucune version antérieure. Une version remplacée reste ici, avec ses dates.',
  'partner.docs.firm.agreement.none': 'Aucune convention de distribution n’est enregistrée.',
  'partner.docs.firm.agreement.download': 'Télécharger la convention de distribution',
  // A version signed, to come (D2 v188 `PAR-51-a-venir`, #798).
  'partner.docs.firm.agreement.upcoming': 'À venir',
  'partner.docs.firm.agreement.from': 'en vigueur à partir du {{date}}',
  'partner.docs.firm.agreement.from.until':
    'en vigueur à partir du {{date}}, valable jusqu’au {{until}}',
  'partner.docs.firm.agreement.replaced.on':
    'en vigueur jusqu’au {{date}}, remplacée par l’avenant n° {{n}} le {{starts}}',
  'partner.docs.firm.agreement.amendment.replaced.on':
    'en vigueur jusqu’au {{date}}, remplacé par l’avenant n° {{n}} le {{starts}}',
  'partner.docs.firm.agreement.download.of': 'Télécharger la convention du {{date}}',
  'partner.docs.firm.agreement.amendment.short': 'Avenant n° {{n}} à la convention',
  'partner.docs.firm.agreement.narrow.signed': 'signée le {{date}}',
  'partner.docs.firm.agreement.amendment.narrow.signed': 'signé le {{date}}',
  'partner.docs.firm.agreement.narrow.until': 'jusqu’au {{date}}',
  'partner.docs.firm.agreement.narrow.replaced':
    'jusqu’au {{date}}, remplacée par l’avenant n° {{n}}',
  'partner.docs.firm.agreement.amendment.narrow.replaced':
    'jusqu’au {{date}}, remplacé par l’avenant n° {{n}}',
  'partner.docs.firm.agreement.next.note':
    'Jusqu’au {{date}}, les parts ouvertes au cabinet et leurs taux restent ceux de {{current}}. {{next}} s’applique aux souscriptions envoyées à partir du {{starts}}.',
  'partner.docs.firm.agreement.next.note.short': 'Jusqu’au {{date}}, {{current}} s’applique.',
  'partner.docs.firm.agreement.the': 'la convention du {{date}}',
  'partner.docs.firm.agreement.amendment.the': 'l’avenant n° {{n}} du {{date}}',
  'partner.docs.firm.agreement.next': 'L’avenant n° {{n}}',
  'partner.docs.firm.agreement.first.note':
    'Aucune part n’est ouverte au cabinet avant le {{date}} : les fonds s’afficheront ouverts à la souscription ce jour-là.',
  'partner.docs.firm.none.first':
    'Aucun relevé émis. Le premier suit le premier trimestre de la convention : il est émis le {{date}}.',
  'partner.docs.firm.statements': 'Relevés de rétrocessions et factures d’autofacturation',
  'partner.docs.firm.statements.short': 'Relevés et factures',
  'partner.docs.firm.statements.caption': 'Relevés et factures par trimestre',
  'partner.docs.firm.col.quarter': 'Trimestre',
  'partner.docs.firm.col.issued': 'Émis le',
  'partner.docs.firm.col.amount': 'Montant HT',
  'partner.docs.firm.col.statement': 'Relevé',
  'partner.docs.firm.col.invoice': 'Facture d’autofacturation',
  'partner.docs.firm.col.payment': 'Paiement',
  'partner.docs.firm.statement': 'Relevé',
  'partner.docs.firm.invoice': 'Facture',
  'partner.docs.firm.of': ', {{quarter}}',
  'partner.docs.firm.invoice.validate': 'À valider dans Rémunération',
  'partner.docs.firm.invoice.validate.short': 'Facture à valider',
  'partner.docs.firm.paid': 'Payé le {{date}}',
  'partner.docs.firm.waiting': 'En attente',
  'partner.docs.firm.issued': 'Émis le {{date}} · {{amount}} HT',
  'partner.docs.firm.none':
    'Aucun relevé émis. Le premier suit la fin du trimestre : il est émis le {{date}}.',
  'partner.docs.firm.note':
    'Les documents tels qu’émis. Pour vérifier un relevé ou valider sa facture, ouvrez {{link}}.',
  'partner.docs.firm.note.link': 'Rémunération',
}

export const partnerFirmDocumentsEn: Record<keyof typeof partnerFirmDocumentsFr, string> = {
  'partner.docs.firm.head.f': 'Reserved for the firm’s head',
  'partner.docs.firm.head.m': 'Reserved for the firm’s head',
  'partner.docs.firm.agreement': 'Distribution agreement',
  'partner.docs.firm.agreement.amendment': 'Amendment no. {{n}} to the distribution agreement',
  'partner.docs.firm.agreement.amendment.download': 'Download amendment no. {{n}}',
  'partner.docs.firm.agreement.signed': 'Signed on {{date}}',
  'partner.docs.firm.agreement.signed.by': 'Signed on {{date}} by {{name}} and 1vest',
  'partner.docs.firm.agreement.amendment.signed': 'Signed on {{date}}',
  'partner.docs.firm.agreement.amendment.signed.by': 'Signed on {{date}} by {{name}} and 1vest',
  'partner.docs.firm.agreement.until': 'valid until {{date}}',
  'partner.docs.firm.agreement.since.until': 'in force since {{date}}, valid until {{until}}',
  'partner.docs.firm.agreement.current': 'in force',
  'partner.docs.firm.agreement.replaced':
    'in force until {{date}}, replaced by amendment no. {{n}}',
  'partner.docs.firm.agreement.amendment.replaced':
    'in force until {{date}}, replaced by amendment no. {{n}}',
  'partner.docs.firm.agreement.ended': 'ended on {{date}}',
  'partner.docs.firm.agreement.in_force': 'In force',
  'partner.docs.firm.agreement.one':
    'No earlier version. A version that is replaced stays here, with its dates.',
  'partner.docs.firm.agreement.none': 'No distribution agreement is recorded.',
  'partner.docs.firm.agreement.download': 'Download the distribution agreement',
  'partner.docs.firm.agreement.upcoming': 'Upcoming',
  'partner.docs.firm.agreement.from': 'in force from {{date}}',
  'partner.docs.firm.agreement.from.until': 'in force from {{date}}, valid until {{until}}',
  'partner.docs.firm.agreement.replaced.on':
    'in force until {{date}}, replaced by amendment no. {{n}} on {{starts}}',
  'partner.docs.firm.agreement.amendment.replaced.on':
    'in force until {{date}}, replaced by amendment no. {{n}} on {{starts}}',
  'partner.docs.firm.agreement.download.of': 'Download the agreement of {{date}}',
  'partner.docs.firm.agreement.amendment.short': 'Amendment no. {{n}} to the agreement',
  'partner.docs.firm.agreement.narrow.signed': 'signed on {{date}}',
  'partner.docs.firm.agreement.amendment.narrow.signed': 'signed on {{date}}',
  'partner.docs.firm.agreement.narrow.until': 'until {{date}}',
  'partner.docs.firm.agreement.narrow.replaced': 'until {{date}}, replaced by amendment no. {{n}}',
  'partner.docs.firm.agreement.amendment.narrow.replaced':
    'until {{date}}, replaced by amendment no. {{n}}',
  'partner.docs.firm.agreement.next.note':
    'Until {{date}}, the share classes open to the firm and their rates remain those of {{current}}. {{next}} applies to subscriptions sent from {{starts}}.',
  'partner.docs.firm.agreement.next.note.short': 'Until {{date}}, {{current}} applies.',
  'partner.docs.firm.agreement.the': 'the agreement of {{date}}',
  'partner.docs.firm.agreement.amendment.the': 'amendment no. {{n}} of {{date}}',
  'partner.docs.firm.agreement.next': 'Amendment no. {{n}}',
  'partner.docs.firm.agreement.first.note':
    'No share class is open to the firm before {{date}}: the funds will show as open for subscription that day.',
  'partner.docs.firm.none.first':
    'No statement issued. The first follows the agreement’s first quarter: it is issued on {{date}}.',
  'partner.docs.firm.statements': 'Retrocession statements and self-billed invoices',
  'partner.docs.firm.statements.short': 'Statements and invoices',
  'partner.docs.firm.statements.caption': 'Statements and invoices by quarter',
  'partner.docs.firm.col.quarter': 'Quarter',
  'partner.docs.firm.col.issued': 'Issued on',
  'partner.docs.firm.col.amount': 'Amount excl. VAT',
  'partner.docs.firm.col.statement': 'Statement',
  'partner.docs.firm.col.invoice': 'Self-billed invoice',
  'partner.docs.firm.col.payment': 'Payment',
  'partner.docs.firm.statement': 'Statement',
  'partner.docs.firm.invoice': 'Invoice',
  'partner.docs.firm.of': ', {{quarter}}',
  'partner.docs.firm.invoice.validate': 'To validate in Remuneration',
  'partner.docs.firm.invoice.validate.short': 'Invoice to validate',
  'partner.docs.firm.paid': 'Paid on {{date}}',
  'partner.docs.firm.waiting': 'Pending',
  'partner.docs.firm.issued': 'Issued on {{date}} · {{amount}} excl. VAT',
  'partner.docs.firm.none':
    'No statement issued. The first follows the end of the quarter: it is issued on {{date}}.',
  'partner.docs.firm.note':
    'The documents as issued. To check a statement or validate its invoice, open {{link}}.',
  'partner.docs.firm.note.link': 'Remuneration',
}

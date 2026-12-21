// What a firm head reads once 1vest refused the firm's new account (D2 v152
// `PAR-60-facturation-etats`) or the invoice the firm deposited (D2 v153 `PAR-53-refus-etats`).
export const refusalsFr = {
  // PAR-60 « Facturation »
  'partner.refused.account.badge': 'Refusé',
  'partner.refused.account.todo': 'À vérifier',
  'partner.refused.account.not_yet': 'Pas encore',
  'partner.refused.account.title': '1vest a refusé le nouveau compte le {{date}}.',
  'partner.refused.account.text':
    'Motif : « {{reason}} » Aucun paiement ne part avant qu’un compte soit vérifié.',
  'partner.refused.account.text.none': 'Aucun paiement ne part avant qu’un compte soit vérifié.',
  'partner.refused.account.label': 'Compte refusé',
  'partner.refused.account.changed.me': 'Changé le {{date}} par vous, refusé le {{refused}}',
  'partner.refused.account.changed.by': 'Changé le {{date}} par {{name}}, refusé le {{refused}}',
  'partner.refused.account.changed.code.me':
    'Changé le {{date}} par vous, confirmé par un code reçu par e-mail',
  'partner.refused.account.changed.code.by':
    'Changé le {{date}} par {{name}}, confirmé par un code reçu par e-mail',
  'partner.refused.account.previous': 'Ancien compte',
  'partner.refused.account.previous.value': '{{country}}•• •••• •••• {{end}}',
  'partner.refused.account.previous.replaced': 'Plus utilisé : vous l’avez remplacé',
  'partner.refused.account.previous.not_back':
    'Plus utilisé : vous l’avez remplacé. Il n’est pas repris de lui-même.',
  'partner.refused.account.payments': 'Paiements',
  'partner.refused.account.payments.value': 'En attente d’un compte vérifié',
  'partner.refused.account.can': 'Ce que vous pouvez faire',
  'partner.refused.account.can.other':
    'Déposer un autre RIB, qui répond au motif. Un code par e-mail le confirme, puis 1vest le vérifie.',
  'partner.refused.account.can.back':
    'Revenir à l’ancien compte : déposez son RIB. Il est vérifié à nouveau, comme un nouveau compte.',
  'partner.refused.account.can.ask': 'Une question sur le motif : votre interlocuteur 1vest.',
  'partner.refused.account.other': 'Déposer un autre RIB',
  'partner.refused.account.waiting':
    '1vest vérifie le nouveau compte avant tout paiement. Les relevés émis attendent cette vérification ; rien n’est perdu.',
  'partner.refused.account.note': 'Compte précédent refusé le {{date}} : « {{reason}} »',
  'partner.refused.account.note.none': 'Compte précédent refusé le {{date}}.',
  // PAR-53, « Paiement »
  'partner.refused.payment.note':
    '1vest a refusé ce compte le {{date}}. Le relevé reste en attente jusqu’à la vérification d’un autre compte.',
  'partner.refused.payment.hold':
    'Le compte à créditer a été refusé par 1vest ; aucun paiement ne part avant qu’un autre compte soit vérifié.',
  // PAR-53 « Facture refusée »
  'partner.refused.invoice.badge': 'Facture refusée',
  'partner.refused.invoice.title': '1vest a refusé votre facture {{number}} le {{date}}.',
  'partner.refused.invoice.title.nonumber': '1vest a refusé votre facture le {{date}}.',
  'partner.refused.invoice.reason': 'Motif : « {{reason}} »',
  'partner.refused.invoice.back':
    'Le relevé revient à « Émis » : il attend une facture, rien n’est perdu.',
  'partner.refused.invoice.actions':
    'Déposez une facture corrigée, ou validez celle que 1vest a établie au nom de votre cabinet. Une question sur le motif : votre interlocuteur 1vest.',
  'partner.refused.invoice.validate': 'Valider la facture de 1vest',
  'partner.refused.invoice.deposit': 'Déposer une autre facture',
  'partner.refused.invoice.yours': 'Facture {{number}}, la vôtre',
  'partner.refused.invoice.yours.nonumber': 'Votre facture',
  'partner.refused.invoice.yours.meta':
    'Déposée par {{name}} le {{date}} · refusée par 1vest le {{refused}}',
  'partner.refused.invoice.yours.meta.nobody': 'Refusée par 1vest le {{refused}}',
  'partner.refused.invoice.yours.badge': 'Refusée',
  'partner.refused.invoice.ours.meta': '{{amount}} · établie par 1vest au nom {{of}}, à valider',
  'partner.refused.invoice.kept':
    'La facture refusée reste visible, avec son motif sur le relevé. Elle ne compte plus : une nouvelle facture ou la validation de celle de 1vest fait passer le relevé à « Facture reçue ».',
  'partner.refused.invoice.note': 'Facture {{number}} refusée le {{date}} : « {{reason}} »',
  'partner.refused.invoice.note.nonumber': 'Facture refusée le {{date}} : « {{reason}} »',
  'partner.refused.invoice.number_used':
    'Ce numéro a déjà été utilisé pour une facture de votre cabinet.',
  // PAR-52, the statement's line
  'partner.refused.invoice.row': 'Le {{date}} : une autre facture est attendue',
}

export const refusalsEn: Record<keyof typeof refusalsFr, string> = {
  'partner.refused.account.badge': 'Refused',
  'partner.refused.account.todo': 'To be checked',
  'partner.refused.account.not_yet': 'Not yet',
  'partner.refused.account.title': '1vest refused the new account on {{date}}.',
  'partner.refused.account.text':
    'Reason: “{{reason}}” No payment is made until an account is checked.',
  'partner.refused.account.text.none': 'No payment is made until an account is checked.',
  'partner.refused.account.label': 'Account refused',
  'partner.refused.account.changed.me': 'Changed on {{date}} by you, refused on {{refused}}',
  'partner.refused.account.changed.by': 'Changed on {{date}} by {{name}}, refused on {{refused}}',
  'partner.refused.account.changed.code.me':
    'Changed on {{date}} by you, confirmed by a code received by e-mail',
  'partner.refused.account.changed.code.by':
    'Changed on {{date}} by {{name}}, confirmed by a code received by e-mail',
  'partner.refused.account.previous': 'Former account',
  'partner.refused.account.previous.value': '{{country}}•• •••• •••• {{end}}',
  'partner.refused.account.previous.replaced': 'No longer used: you replaced it',
  'partner.refused.account.previous.not_back':
    'No longer used: you replaced it. It is not taken back by itself.',
  'partner.refused.account.payments': 'Payments',
  'partner.refused.account.payments.value': 'Waiting for a checked account',
  'partner.refused.account.can': 'What you can do',
  'partner.refused.account.can.other':
    'Upload other bank details (RIB) that answer the reason. A code by e-mail confirms them, then 1vest checks them.',
  'partner.refused.account.can.back':
    'Go back to the former account: upload its bank details (RIB). It is checked again, as a new account.',
  'partner.refused.account.can.ask': 'A question about the reason: your 1vest contact.',
  'partner.refused.account.other': 'Upload other bank details (RIB)',
  'partner.refused.account.waiting':
    '1vest checks the new account before any payment. Issued statements wait for this check; nothing is lost.',
  'partner.refused.account.note': 'Previous account refused on {{date}}: “{{reason}}”',
  'partner.refused.account.note.none': 'Previous account refused on {{date}}.',
  'partner.refused.payment.note':
    '1vest refused this account on {{date}}. The statement waits until another account is checked.',
  'partner.refused.payment.hold':
    '1vest refused the account to be credited; no payment is made until another account is checked.',
  'partner.refused.invoice.badge': 'Invoice refused',
  'partner.refused.invoice.title': '1vest refused your invoice {{number}} on {{date}}.',
  'partner.refused.invoice.title.nonumber': '1vest refused your invoice on {{date}}.',
  'partner.refused.invoice.reason': 'Reason: “{{reason}}”',
  'partner.refused.invoice.back':
    'The statement is back to “Issued”: it waits for an invoice, nothing is lost.',
  'partner.refused.invoice.actions':
    'Upload a corrected invoice, or validate the one 1vest drew up in your firm’s name. A question about the reason: your 1vest contact.',
  'partner.refused.invoice.validate': 'Validate 1vest’s invoice',
  'partner.refused.invoice.deposit': 'Upload another invoice',
  'partner.refused.invoice.yours': 'Invoice {{number}}, yours',
  'partner.refused.invoice.yours.nonumber': 'Your invoice',
  'partner.refused.invoice.yours.meta':
    'Uploaded by {{name}} on {{date}} · refused by 1vest on {{refused}}',
  'partner.refused.invoice.yours.meta.nobody': 'Refused by 1vest on {{refused}}',
  'partner.refused.invoice.yours.badge': 'Refused',
  'partner.refused.invoice.ours.meta':
    '{{amount}} · drawn up by 1vest in the name {{of}}, to validate',
  'partner.refused.invoice.kept':
    'The refused invoice stays visible, with its reason on the statement. It no longer counts: a new invoice, or validating 1vest’s, moves the statement to “Invoice received”.',
  'partner.refused.invoice.note': 'Invoice {{number}} refused on {{date}}: “{{reason}}”',
  'partner.refused.invoice.note.nonumber': 'Invoice refused on {{date}}: “{{reason}}”',
  'partner.refused.invoice.number_used':
    'This number was already used for an invoice of your firm.',
  'partner.refused.invoice.row': 'On {{date}}: another invoice is awaited',
}

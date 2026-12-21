// « Je l'ai envoyé par e-mail » and « Pièce introuvable » for the holder (D1 suite v18
// `DossierEnvoyeEmail`, `MDossierEnvoyeEmail`; #985): the answer page, INV-101 and the home.
// The fixed sentence of « Pièce introuvable » is `request.email_not_found` (core's decision).

export const investorEmailedFr = {
  'inv.ask.emailed.go': 'Je l’ai envoyé par e-mail',
  'inv.ask.emailed.failed': 'Votre réponse n’a pas pu être enregistrée. Réessayez.',
  'inv.ask.emailed.title': 'Vous l’avez envoyé par e-mail le {{date}}',
  'inv.ask.emailed.body':
    'Nos équipes le cherchent et le joignent à votre dossier : vous n’avez rien d’autre à faire, et nous ne vous relançons plus. Si nous ne le trouvons pas, nous vous le disons ici.',
  'inv.ask.emailed.thread':
    'Vous pouvez aussi le joindre, ou écrire un message, dans les échanges ci-dessous.',
  'inv.ask.emailed.answer': 'Votre réponse',
  'inv.ask.emailed.answer.value': 'Envoyée par e-mail',
  'inv.ask.emailed.answer.small': 'indiqué par vous le {{date}}',
  'inv.ask.emailed.meta': 'Envoyé par e-mail le {{date}}, d’après vous.',
  'inv.ask.emailed.state': 'Envoyé par e-mail',
  'inv.ask.notfound.title': 'Document introuvable',
  'inv.asks.emailed.title': 'Vous avez envoyé le document par e-mail',
  'inv.asks.emailed.body':
    '{{title}}, que vous avez envoyé le {{date}}. Nos équipes le joignent à votre dossier, puis reprennent la revue. Le reste de votre dossier ne se modifie pas pendant la revue.',
  'inv.asks.emailed.body.free':
    '{{title}}, que vous avez envoyé le {{date}}. Nos équipes le joignent à votre dossier.',
  'inv.asks.emailed.see': 'Voir la demande',
  'inv.asks.emailed.badge': 'Envoyé par e-mail',
  'inv.asks.emailed.card': 'Document envoyé par e-mail le {{date}}',
  'inv.asks.emailed.card.proof_of_address':
    'Justificatif de domicile envoyé par e-mail le {{date}}',
  'inv.asks.emailed.card.identity_document': 'Pièce d’identité envoyée par e-mail le {{date}}',
  'inv.asks.emailed.card.second_identity_document':
    'Seconde pièce d’identité envoyée par e-mail le {{date}}',
  'inv.asks.emailed.card.bank_statement_header':
    'Relevé d’identité bancaire envoyé par e-mail le {{date}}',
  'inv.asks.emailed.card.wealth_origin_evidence':
    'Justificatif d’origine du patrimoine envoyé par e-mail le {{date}}',
  'inv.asks.emailed.card.source_of_funds_statement':
    'Justificatif d’origine des fonds envoyé par e-mail le {{date}}',
  'inv.asks.emailed.since': 'un élément demandé le {{date}}',
  'inv.asks.emailed.then.value': '1vest la joint',
  'inv.asks.emailed.then.small': 'la revue reprend ensuite',
  'inv.asks.notfound.body': '{{title}}. {{sentence}}',
  'inv.asks.notfound.body.held':
    '{{title}}. {{sentence}} Le reste de votre dossier ne se modifie pas pendant la revue.',
  'inv.asks.notfound.meta': '{{title}} · nous n’avons pas retrouvé votre e-mail',
  'inv.home.emailed.title': 'Document envoyé par e-mail',
  'inv.home.emailed.body':
    '{{title}}, le {{date}}. Nos équipes le joignent à votre dossier : rien n’est attendu de vous.',
}

export const investorEmailedEn: Record<keyof typeof investorEmailedFr, string> = {
  'inv.ask.emailed.go': 'I sent it by e-mail',
  'inv.ask.emailed.failed': 'Your answer could not be saved. Try again.',
  'inv.ask.emailed.title': 'You sent it by e-mail on {{date}}',
  'inv.ask.emailed.body':
    'Our teams look for it and add it to your file: you have nothing else to do, and we no longer remind you. If we cannot find it, we tell you here.',
  'inv.ask.emailed.thread': 'You can also attach it, or write a message, in the exchanges below.',
  'inv.ask.emailed.answer': 'Your answer',
  'inv.ask.emailed.answer.value': 'Sent by e-mail',
  'inv.ask.emailed.answer.small': 'as you said on {{date}}',
  'inv.ask.emailed.meta': 'Sent by e-mail on {{date}}, as you said.',
  'inv.ask.emailed.state': 'Sent by e-mail',
  'inv.ask.notfound.title': 'Document not found',
  'inv.asks.emailed.title': 'You sent the document by e-mail',
  'inv.asks.emailed.body':
    '{{title}}, which you sent on {{date}}. Our teams add it to your file, then resume the review. The rest of your file cannot be changed during the review.',
  'inv.asks.emailed.body.free':
    '{{title}}, which you sent on {{date}}. Our teams add it to your file.',
  'inv.asks.emailed.see': 'See the request',
  'inv.asks.emailed.badge': 'Sent by e-mail',
  'inv.asks.emailed.card': 'Document sent by e-mail on {{date}}',
  'inv.asks.emailed.card.proof_of_address': 'Proof of address sent by e-mail on {{date}}',
  'inv.asks.emailed.card.identity_document': 'Identity document sent by e-mail on {{date}}',
  'inv.asks.emailed.card.second_identity_document':
    'Second identity document sent by e-mail on {{date}}',
  'inv.asks.emailed.card.bank_statement_header':
    'Bank details statement sent by e-mail on {{date}}',
  'inv.asks.emailed.card.wealth_origin_evidence':
    'Evidence of the origin of wealth sent by e-mail on {{date}}',
  'inv.asks.emailed.card.source_of_funds_statement':
    'Evidence of the source of funds sent by e-mail on {{date}}',
  'inv.asks.emailed.since': 'an item requested on {{date}}',
  'inv.asks.emailed.then.value': '1vest adds it',
  'inv.asks.emailed.then.small': 'the review resumes then',
  'inv.asks.notfound.body': '{{title}}. {{sentence}}',
  'inv.asks.notfound.body.held':
    '{{title}}. {{sentence}} The rest of your file cannot be changed during the review.',
  'inv.asks.notfound.meta': '{{title}} · we could not find your e-mail',
  'inv.home.emailed.title': 'Document sent by e-mail',
  'inv.home.emailed.body':
    '{{title}}, on {{date}}. Our teams add it to your file: nothing is expected of you.',
}

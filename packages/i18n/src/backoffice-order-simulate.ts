// BO-80 « Simuler un virement reçu » from an order's panel (D3 v214 `BO-80-ordre-simuler`,
// `BO-80-ordre-simuler-fenetre`, `BO-80-ordre-paye`): the action of an order waiting for its
// transfer, the dialog opened with that order chosen, and the order once paid in full. Texts as
// the frames write them.
export const orderSimulateFr = {
  'bo.pay.panel.simulate.note':
    'Démonstration : « Simuler un virement reçu » fait arriver le reste attendu comme par le connecteur bancaire. Aucun virement réel n’est émis.',
  'bo.pay.panel.paid.one':
    'Payé en entier le {{date}} : {{amount}} reçus en un virement. La souscription attend la prochaine centralisation du fonds.',
  'bo.pay.panel.paid.many':
    'Payé en entier le {{date}} : {{amount}} reçus en {{n}} virements. La souscription attend la prochaine centralisation du fonds.',
  'bo.pay.panel.centralisations': 'Voir les centralisations du fonds',
  'bo.sim.expected.help.order':
    'Choisi depuis l’ordre ouvert. Seuls les ordres qui attendent un virement sont proposés.',
  'bo.sim.amount.help.order': 'Le reste attendu, proposé. Une partie, le reste exact, ou plus.',
  'bo.sim.payer.help.order':
    'Le nom du porteur par défaut. Un autre nom envoie le virement à la conformité.',
  'bo.sim.exact.order':
    'Le reste exact : ce virement sera rapproché de lui-même et l’ordre sera payé en entier.',
  'bo.sim.toast.title': 'Virement simulé',
  'bo.sim.toast.paid': '{{amount}} reçus et rapprochés : l’ordre de {{name}} est payé en entier.',
}

export const orderSimulateEn: Record<keyof typeof orderSimulateFr, string> = {
  'bo.pay.panel.simulate.note':
    'Demonstration: « Simulate a transfer received » brings in the remaining amount as the bank connector would. No real transfer is made.',
  'bo.pay.panel.paid.one':
    'Paid in full on {{date}}: {{amount}} received in one transfer. The subscription awaits the fund’s next centralisation.',
  'bo.pay.panel.paid.many':
    'Paid in full on {{date}}: {{amount}} received in {{n}} transfers. The subscription awaits the fund’s next centralisation.',
  'bo.pay.panel.centralisations': 'See the fund’s centralisations',
  'bo.sim.expected.help.order':
    'Chosen from the open order. Only orders waiting for a transfer are offered.',
  'bo.sim.amount.help.order':
    'The remaining amount, proposed. Part of it, the exact remainder, or more.',
  'bo.sim.payer.help.order':
    'The holder’s name by default. Another name sends the transfer to compliance.',
  'bo.sim.exact.order':
    'The exact remainder: this transfer will be matched by itself and the order paid in full.',
  'bo.sim.toast.title': 'Transfer simulated',
  'bo.sim.toast.paid': '{{amount}} received and matched: {{name}}’s order is paid in full.',
}

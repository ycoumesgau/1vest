/**
 * PAR-31 step 1 from a fund's page and « Créer un nouveau client » (D2 v211 PAR-31-revue,
 * states 1 to 5): the part chosen before the client, a part not open to the subscriber, and
 * PAR-22's way back to the subscription.
 */
export const partnerStartFromFr = {
  'partner.journey.client.create': 'Créer un nouveau client',
  'partner.journey.client.create.meta': 'Le client est ajouté, puis vous revenez ici',
  'partner.journey.client.none': 'Aucun client ne correspond.',
  'partner.journey.client.for_part': 'Le client pour qui vous souscrivez cette part.',
  'partner.journey.client.added': '{{name}} est ajouté à vos clients.',
  'partner.journey.client.added.f': '{{name}} est ajoutée à vos clients.',
  'partner.journey.subscriber.to_complete':
    'Dossier à compléter : le client le termine dans son parcours de souscription',
  'partner.journey.subscriber.to_complete.f':
    'Dossier à compléter : la cliente le termine dans son parcours de souscription',
  'partner.journey.from_fund.before': 'Nouvelle souscription à ',
  'partner.journey.from_fund.part': '{{fund}}, part {{code}}',
  'partner.journey.from_fund.after': ', depuis sa fiche.',
  'partner.journey.title.part': 'Souscription à {{fund}}, part {{code}}',
  'partner.journey.class.from_fund': 'Choisi depuis la fiche du fonds. Vous pouvez le changer.',
  'partner.journey.class.closed_to':
    'Cette part n’est pas ouverte à {{subscriber}} : {{reason}}. Choisissez une autre part, ou un autre souscripteur.',
  'partner.new.back.part':
    'Une fois le client créé, vous revenez à la nouvelle souscription à {{part}}.',
  'partner.new.back': 'Une fois le client créé, vous revenez à la nouvelle souscription.',
  'partner.new.back.link': 'Revenir sans créer de client',
  'partner.new.start.back': 'Créer le client et revenir à la souscription',
  'partner.new.invite.send.back': 'Envoyer l’invitation et revenir à la souscription',
  'partner.fund.panel.title': 'Fiche du fonds',
  'partner.fund.panel.open': 'Ouvrir la fiche dans un nouvel onglet',
  'partner.fund.panel.back': 'Revenir à la souscription',
  'partner.track.left': 'Il lui reste :',
  'partner.track.left.tax': 'Son régime fiscal',
  'partner.track.left.tax.discuss': 'À discuter avec vous',
  'partner.track.step.tax_chosen': 'Régime fiscal choisi par le client',
  'partner.track.step.tax_chosen.f': 'Régime fiscal choisi par la cliente',
} as const

export const partnerStartFromEn: Record<keyof typeof partnerStartFromFr, string> = {
  'partner.journey.client.create': 'Create a new client',
  'partner.journey.client.create.meta': 'The client is added, then you come back here',
  'partner.journey.client.none': 'No client matches.',
  'partner.journey.client.for_part': 'The client you subscribe this class for.',
  'partner.journey.client.added': '{{name}} is added to your clients.',
  'partner.journey.client.added.f': '{{name}} is added to your clients.',
  'partner.journey.subscriber.to_complete':
    'File to complete: the client finishes it in their subscription journey',
  'partner.journey.subscriber.to_complete.f':
    'File to complete: the client finishes it in their subscription journey',
  'partner.journey.from_fund.before': 'New subscription to ',
  'partner.journey.from_fund.part': '{{fund}}, class {{code}}',
  'partner.journey.from_fund.after': ', from its page.',
  'partner.journey.title.part': 'Subscription to {{fund}}, class {{code}}',
  'partner.journey.class.from_fund': 'Chosen from the fund’s page. You can change it.',
  'partner.journey.class.closed_to':
    'This class is not open to {{subscriber}}: {{reason}}. Choose another class, or another subscriber.',
  'partner.new.back.part':
    'Once the client is created, you come back to the new subscription to {{part}}.',
  'partner.new.back': 'Once the client is created, you come back to the new subscription.',
  'partner.new.back.link': 'Go back without creating a client',
  'partner.new.start.back': 'Create the client and go back to the subscription',
  'partner.new.invite.send.back': 'Send the invitation and go back to the subscription',
  'partner.fund.panel.title': 'Fund sheet',
  'partner.fund.panel.open': 'Open the sheet in a new tab',
  'partner.fund.panel.back': 'Go back to the subscription',
  'partner.track.left': 'Still to do:',
  'partner.track.left.tax': 'Their tax regime',
  'partner.track.left.tax.discuss': 'To discuss with you',
  'partner.track.step.tax_chosen': 'Tax regime chosen by the client',
  'partner.track.step.tax_chosen.f': 'Tax regime chosen by the client',
}

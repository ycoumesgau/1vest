// « Écrire à mon conseiller » (#1258): the investor's message to her adviser (D1 (suite) v66
// `EcrireConseiller`, `EcrireConseillerEtats`, `MEcrireConseiller`) and its reception by the
// adviser (D2 v214 `PAR-messages-client`): the e-mail, the bell's line, the category.

export const adviserMessagesFr = {
  // D2 v214 state 4: the e-mail names no client, subject, text or attachment (foundations 12).
  'email.client_message.subject': 'Un client vous a écrit dans l’espace partenaires',
  'email.client_message.body':
    'Un de vos clients vous a envoyé un message dans l’espace partenaires de 1vest. Pour le lire, connectez-vous : il est sur la fiche du client, onglet « Messages ».',
  'email.client_message.action': 'Lire le message',
  'email.summary.client_messages.one': '{{n}} message de client non lu',
  'email.summary.client_messages.many': '{{n}} messages de clients non lus',
  // D2 v214 states 2, 3, 5.
  'partner.notif.CLIENT_MESSAGE': '{{client}} vous a écrit : « {{subject}} »',
  'portal.notif.CLIENT_MESSAGE': 'Un client vous a écrit.',
  'portal.panel.client_message': '{{client}} vous a écrit : « {{subject}} »',
  'portal.panel.client_message.kind': 'Message de client',
  'portal.panel.client_message.for': '{{client}} vous a écrit : « {{subject}} », pour {{company}}',
  'portal.panel.client_message.member': '{{writer}} ({{company}}) vous a écrit : « {{subject}} »',
  'partner.notif.CLIENT_MESSAGE.for': '{{client}} vous a écrit : « {{subject}} », pour {{company}}',
  'partner.notif.CLIENT_MESSAGE.member': '{{writer}} ({{company}}) vous a écrit : « {{subject}} »',
  'partner.notif.group.client_messages': 'Messages de clients',
  'partner.acc.cat.client_messages': 'Messages de clients',
  'partner.acc.cat.client_messages.body': 'Un client vous a écrit depuis son espace',
  // The three subjects, as the client chose them (D1 v66 point 1).
  'adviser_message.subject.investor_file': 'Mon dossier investisseur',
  'adviser_message.subject.subscription': 'Une souscription',
  'adviser_message.subject.other': 'Autre chose',
  'bo.audit.action.contact_request.attachment_read': 'Pièce jointe d’un message de client ouverte',
  // D1 (suite) v66 `EcrireConseiller`, `EcrireConseillerEtats`, `MEcrireConseiller` (#1258).
  'inv.adv.msg.title': 'Écrire à mon conseiller',
  'inv.adv.msg.lead':
    'Votre message va à {{name}}, de {{firm}}, qui le lit dans son espace et vous répond par téléphone ou par e-mail.',
  'inv.adv.msg.lead.vowel':
    'Votre message va à {{name}}, d’{{firm}}, qui le lit dans son espace et vous répond par téléphone ou par e-mail.',
  'inv.adv.msg.lead.entity':
    'Votre message va à {{name}}, de {{firm}}, qui conseille l’entité choisie. Vos collègues de l’équipe le voient.',
  'inv.adv.msg.lead.entity.vowel':
    'Votre message va à {{name}}, d’{{firm}}, qui conseille l’entité choisie. Vos collègues de l’équipe le voient.',
  'inv.adv.msg.lead.one':
    'Votre message va à {{name}}, de {{firm}}, qui conseille {{entity}}. Vos collègues de l’équipe le voient.',
  'inv.adv.msg.lead.one.vowel':
    'Votre message va à {{name}}, d’{{firm}}, qui conseille {{entity}}. Vos collègues de l’équipe le voient.',
  'inv.adv.msg.about.help.entity':
    'Les souscriptions en cours de l’entité choisie, avec ou sans {{name}}.',
  'inv.adv.msg.subject': 'Votre message porte sur',
  'inv.adv.msg.about': 'Souscription concernée',
  'inv.adv.msg.about.help': 'Vos souscriptions en cours, avec ou sans {{name}}.',
  'inv.adv.msg.about.placeholder': 'Nom du fonds ou référence',
  'inv.adv.msg.about.required': 'Choisissez la souscription concernée.',
  'inv.adv.msg.about.gone':
    'Cette souscription n’est plus en cours. Choisissez-en une autre, ou un autre sujet.',
  'inv.adv.msg.about.prepared': '{{status}} · préparée le {{date}}',
  'inv.adv.msg.about.signed': '{{status}} · signé le {{date}}',
  'inv.adv.msg.about.entry': '{{fund}}, part {{code}}',
  'inv.adv.msg.placeholder': 'Écrivez votre question',
  'inv.adv.msg.send': 'Envoyer à {{name}}',
  'inv.adv.msg.down.title': 'Votre message n’est pas parti',
  'inv.adv.msg.capped.body':
    'La démonstration a atteint sa limite de messages pour aujourd’hui. Réessayez demain : votre message reste sur cette page tant que vous ne la quittez pas.',
  'inv.adv.msg.capped.reason': 'Limite du jour atteinte : l’envoi reprend demain.',
  'inv.adv.msg.error.subject': 'Choisissez le sujet de votre message.',
  'inv.adv.msg.sent.title': 'Votre message est envoyé',
  'inv.adv.msg.sent.body':
    '{{name}} le voit dans son espace et vous répond par téléphone ou par e-mail.',
  'inv.adv.msg.sent.on': 'Envoyé le',
  'inv.adv.msg.to': 'À',
  'inv.adv.msg.see_all': 'Voir mes messages',
  'inv.adv.msg.again': 'Écrire un autre message',
  'inv.adv.msg.gone.title': '{{name}} ne vous suit plus',
  'inv.adv.msg.gone.body':
    'Vous n’avez plus de conseiller dans cet espace depuis le {{date}} : votre message n’est pas parti. Il reste sur cette page. Vous pouvez l’envoyer à 1vest à la place.',
  'inv.adv.msg.gone.action': 'Écrire à 1vest avec ce message',
  'inv.adv.msg.gone.reason': 'Plus de conseiller : ce message ne peut plus partir vers {{name}}.',
  'inv.adv.msg.changed.title': '{{name}} suit désormais votre dossier',
  'inv.adv.msg.changed.title.firm': '{{name}}, de {{firm}}, suit désormais votre dossier',
  'inv.adv.msg.changed.title.firm.vowel': '{{name}}, d’{{firm}}, suit désormais votre dossier',
  'inv.adv.msg.changed.body':
    '{{former}} ne vous suit plus. Votre message n’est pas parti : relisez-le, il partira vers {{name}} quand vous appuierez sur le bouton.',
  'inv.adv.msg.demo':
    'Démonstration : {{name}} est un conseiller fictif. Votre message est enregistré et montré dans son espace, mais personne n’y répond réellement.',
  'inv.adv.msg.side':
    '{{name}} vous répond par téléphone ou par e-mail, comme d’habitude. Vos messages restent lisibles dans « Mon conseiller ».',
  'inv.adv.msg.entry': 'Écrire à mon conseiller',
  // D1 v66 2 b and 4 a: « Vos messages à … » under the card, « Vos anciens messages » without one.
  'inv.adv.msgs.title': 'Vos messages à {{name}}',
  'inv.adv.msgs.former': 'Vos anciens messages',
  'inv.adv.msgs.write': 'Écrire un message',
  'inv.adv.msgs.list': 'Vos messages',
  'inv.adv.msgs.line': '{{about}} · envoyé le {{date}} à {{time}} · {{reference}} (fictif)',
  'inv.adv.msgs.no_subscription': 'Sans souscription',
  'inv.adv.msgs.foot':
    'Les plus récents d’abord. {{name}} répond par téléphone ou par e-mail : ses réponses ne s’affichent pas ici.',
  'inv.adv.msgs.foot.former':
    'Les plus récents d’abord. Les réponses de votre ancien conseiller ne s’affichent pas ici.',
} as const

export const adviserMessagesEn: Record<keyof typeof adviserMessagesFr, string> = {
  'email.client_message.subject': 'A client wrote to you in the partner space',
  'email.client_message.body':
    'One of your clients sent you a message in 1vest’s partner space. To read it, sign in: it is on the client’s page, « Messages » tab.',
  'email.client_message.action': 'Read the message',
  'email.summary.client_messages.one': '{{n}} unread client message',
  'email.summary.client_messages.many': '{{n}} unread client messages',
  'partner.notif.CLIENT_MESSAGE': '{{client}} wrote to you: « {{subject}} »',
  'portal.notif.CLIENT_MESSAGE': 'A client wrote to you.',
  'portal.panel.client_message': '{{client}} wrote to you: « {{subject}} »',
  'portal.panel.client_message.kind': 'Client message',
  'portal.panel.client_message.for': '{{client}} wrote to you: « {{subject}} », for {{company}}',
  'portal.panel.client_message.member': '{{writer}} ({{company}}) wrote to you: « {{subject}} »',
  'partner.notif.CLIENT_MESSAGE.for': '{{client}} wrote to you: « {{subject}} », for {{company}}',
  'partner.notif.CLIENT_MESSAGE.member': '{{writer}} ({{company}}) wrote to you: « {{subject}} »',
  'partner.notif.group.client_messages': 'Client messages',
  'partner.acc.cat.client_messages': 'Client messages',
  'partner.acc.cat.client_messages.body': 'A client wrote to you from their space',
  'adviser_message.subject.investor_file': 'My investor file',
  'adviser_message.subject.subscription': 'A subscription',
  'adviser_message.subject.other': 'Something else',
  'bo.audit.action.contact_request.attachment_read': 'A client message’s attachment opened',
  'inv.adv.msg.title': 'Write to my adviser',
  'inv.adv.msg.lead':
    'Your message goes to {{name}}, from {{firm}}, who reads it in their space and answers you by phone or e-mail.',
  'inv.adv.msg.lead.vowel':
    'Your message goes to {{name}}, from {{firm}}, who reads it in their space and answers you by phone or e-mail.',
  'inv.adv.msg.lead.entity':
    'Your message goes to {{name}}, from {{firm}}, who advises the chosen entity. Your colleagues on the team see it.',
  'inv.adv.msg.lead.entity.vowel':
    'Your message goes to {{name}}, from {{firm}}, who advises the chosen entity. Your colleagues on the team see it.',
  'inv.adv.msg.lead.one':
    'Your message goes to {{name}}, from {{firm}}, who advises {{entity}}. Your colleagues on the team see it.',
  'inv.adv.msg.lead.one.vowel':
    'Your message goes to {{name}}, from {{firm}}, who advises {{entity}}. Your colleagues on the team see it.',
  'inv.adv.msg.about.help.entity':
    'The chosen entity’s subscriptions in progress, with or without {{name}}.',
  'inv.adv.msg.subject': 'Your message is about',
  'inv.adv.msg.about': 'Subscription concerned',
  'inv.adv.msg.about.help': 'Your subscriptions in progress, with or without {{name}}.',
  'inv.adv.msg.about.placeholder': 'Fund name or reference',
  'inv.adv.msg.about.required': 'Choose the subscription concerned.',
  'inv.adv.msg.about.gone':
    'This subscription is no longer in progress. Choose another one, or another subject.',
  'inv.adv.msg.about.prepared': '{{status}} · prepared on {{date}}',
  'inv.adv.msg.about.signed': '{{status}} · signed on {{date}}',
  'inv.adv.msg.about.entry': '{{fund}}, class {{code}}',
  'inv.adv.msg.placeholder': 'Write your question',
  'inv.adv.msg.send': 'Send to {{name}}',
  'inv.adv.msg.down.title': 'Your message was not sent',
  'inv.adv.msg.capped.body':
    'The demonstration has reached its limit of messages for today. Try again tomorrow: your message stays on this page as long as you do not leave it.',
  'inv.adv.msg.capped.reason': 'Daily limit reached: sending resumes tomorrow.',
  'inv.adv.msg.error.subject': 'Choose the subject of your message.',
  'inv.adv.msg.sent.title': 'Your message is sent',
  'inv.adv.msg.sent.body': '{{name}} sees it in their space and answers you by phone or by e-mail.',
  'inv.adv.msg.sent.on': 'Sent on',
  'inv.adv.msg.to': 'To',
  'inv.adv.msg.see_all': 'See my messages',
  'inv.adv.msg.again': 'Write another message',
  'inv.adv.msg.gone.title': '{{name}} no longer follows you',
  'inv.adv.msg.gone.body':
    'You have had no adviser in this space since {{date}}: your message was not sent. It stays on this page. You can send it to 1vest instead.',
  'inv.adv.msg.gone.action': 'Write to 1vest with this message',
  'inv.adv.msg.gone.reason': 'No adviser: this message can no longer go to {{name}}.',
  'inv.adv.msg.changed.title': '{{name}} now looks after your file',
  'inv.adv.msg.changed.title.firm': '{{name}}, from {{firm}}, now looks after your file',
  'inv.adv.msg.changed.title.firm.vowel': '{{name}}, from {{firm}}, now looks after your file',
  'inv.adv.msg.changed.body':
    '{{former}} no longer advises you. Your message was not sent: read it again, it will go to {{name}} when you press the button.',
  'inv.adv.msg.demo':
    'Demonstration: {{name}} is a fictitious adviser. Your message is kept and shown in their space, but nobody really answers it.',
  'inv.adv.msg.side':
    '{{name}} answers you by phone or by e-mail, as usual. Your messages stay readable in « My adviser ».',
  'inv.adv.msg.entry': 'Write to my adviser',
  'inv.adv.msgs.title': 'Your messages to {{name}}',
  'inv.adv.msgs.former': 'Your past messages',
  'inv.adv.msgs.write': 'Write a message',
  'inv.adv.msgs.list': 'Your messages',
  'inv.adv.msgs.line': '{{about}} · sent on {{date}} at {{time}} · {{reference}} (fictitious)',
  'inv.adv.msgs.no_subscription': 'No subscription',
  'inv.adv.msgs.foot':
    'Newest first. {{name}} answers by phone or by e-mail: their answers do not show here.',
  'inv.adv.msgs.foot.former': 'Newest first. Your former adviser’s answers do not show here.',
}

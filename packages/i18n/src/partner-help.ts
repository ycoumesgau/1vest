// PAR-80 « Aide » (D2 `PAR-80-aide`, `PAR-80-aide-etats`; #1241, the owner on 15/12: what is
// drawn is built): « Écrire à 1vest », « Votre contact 1vest » and the lexicon.
// `partner.help.subject.*` is also the French text `core` gives the Salesforce case.

export const partnerHelpFr = {
  'partner.help.lead': 'Écrivez à 1vest, ou retrouvez le sens d’un mot des documents des fonds.',
  'partner.help.write.title': 'Écrire à 1vest',
  'partner.help.write.lead':
    'Votre message arrive chez votre contact 1vest, {{name}}, qui vous rappelle ou vous écrit ; rien de confidentiel n’est envoyé par e-mail.',
  'partner.help.write.lead.team':
    'Votre message arrive chez l’équipe Relations partenaires de 1vest, qui vous rappelle ou vous écrit ; rien de confidentiel n’est envoyé par e-mail.',
  'partner.help.write.lead.trial':
    'Votre compte a été créé pour essayer la démonstration : votre message y est enregistré, mais il n’est transmis à personne.',
  'partner.help.subject': 'Sujet',
  'partner.help.subject.subscription': 'Une souscription',
  'partner.help.subject.client': 'Un client',
  'partner.help.subject.fund': 'Un fonds',
  'partner.help.subject.agreement_and_remuneration': 'Convention et rémunération',
  'partner.help.subject.partner_space': 'L’espace partenaires',
  'partner.help.subject.other': 'Autre chose',
  'partner.help.about.subscription': 'Souscription concernée',
  'partner.help.about.subscription.help':
    'Les souscriptions que vous suivez, en cours ou terminées.',
  'partner.help.about.subscription.placeholder': 'Nom du client ou référence',
  'partner.help.about.subscription.gone':
    'Cette souscription n’est plus dans votre liste. Choisissez-en une autre, ou envoyez sans elle.',
  'partner.help.about.client': 'Client concerné',
  'partner.help.about.client.help': 'Les clients que vous suivez.',
  'partner.help.about.client.placeholder': 'Nom du client',
  'partner.help.about.client.gone':
    'Ce client n’est plus dans votre liste. Choisissez-en un autre, ou envoyez sans lui.',
  'partner.help.message': 'Votre message',
  'partner.help.message.placeholder': 'Votre question, avec ce qui aide à y répondre',
  'partner.help.message.help': '2 000 caractères au plus.',
  'partner.help.attachment': 'Pièce jointe (facultatif)',
  'partner.help.attachment.sent': 'Pièce jointe',
  'partner.help.drop.title': 'Déposez un fichier ici',
  'partner.help.drop.hint': 'PDF, JPEG ou PNG, 20 Mo au plus',
  'partner.help.drop.refused':
    '{{name}} n’a pas été accepté : son contenu n’est pas un PDF, un JPEG ou un PNG. Choisissez un autre fichier, ou envoyez sans pièce jointe.',
  'partner.help.send': 'Envoyer',
  'partner.help.foot': 'Votre message crée une demande suivie chez 1vest, avec un numéro.',
  'partner.help.sent.title': 'Votre message est envoyé',
  'partner.help.sent.body':
    'Demande n° {{reference}}, envoyée le {{date}} à {{time}}. {{name}} vous rappelle ou vous écrit.',
  'partner.help.sent.body.team':
    'Demande n° {{reference}}, envoyée le {{date}} à {{time}}. L’équipe Relations partenaires vous rappelle ou vous écrit.',
  'partner.help.sent.title.trial': 'Votre message est enregistré',
  'partner.help.sent.body.trial':
    'Demande n° {{reference}}, enregistrée le {{date}} à {{time}}. Votre compte a été créé pour essayer la démonstration : le message n’est transmis à personne.',
  'partner.help.again': 'Écrire un autre message',
  'partner.help.down.title': 'Votre message n’est pas parti',
  'partner.help.down.body':
    'La connexion à 1vest a échoué. Votre texte est gardé : réessayez dans un instant.',
  'partner.help.capped.body':
    'La démonstration a atteint sa limite de messages pour aujourd’hui. Réessayez demain : votre texte reste sur cette page tant que vous ne la quittez pas.',
  'partner.help.error.subject': 'Choisissez le sujet de votre message.',
  'partner.help.error.message': 'Écrivez votre message.',
  'partner.help.contact.role': 'Relations partenaires, 1vest',
  'partner.help.contact.team': 'Relations partenaires',
  'partner.help.contact.team.role': '1vest',
  'partner.help.lexicon.title': 'Lexique',
  'partner.help.lexicon.lead': 'Les mots des documents des fonds, expliqués simplement.',
  'partner.help.lexicon.often': 'Souvent consultés',
  'partner.help.lexicon.all.one': 'Voir tout le lexique, {{count}} terme',
  'partner.help.lexicon.all.many': 'Voir tout le lexique, {{count}} termes',
  'partner.help.lexicon.count.one': '{{count}} terme',
  'partner.help.lexicon.count.many': '{{count}} termes',
} as const

export const partnerHelpEn: Record<keyof typeof partnerHelpFr, string> = {
  'partner.help.lead': 'Write to 1vest, or find what a word of the funds’ documents means.',
  'partner.help.write.title': 'Write to 1vest',
  'partner.help.write.lead':
    'Your message reaches your 1vest contact, {{name}}, who calls or writes back; nothing confidential is sent by e-mail.',
  'partner.help.write.lead.team':
    'Your message reaches 1vest’s partner relations team, who call or write back; nothing confidential is sent by e-mail.',
  'partner.help.write.lead.trial':
    'Your account was created to try the demonstration: your message is kept there, but it is passed on to no one.',
  'partner.help.subject': 'Subject',
  'partner.help.subject.subscription': 'A subscription',
  'partner.help.subject.client': 'A client',
  'partner.help.subject.fund': 'A fund',
  'partner.help.subject.agreement_and_remuneration': 'Agreement and remuneration',
  'partner.help.subject.partner_space': 'The partner space',
  'partner.help.subject.other': 'Something else',
  'partner.help.about.subscription': 'Subscription concerned',
  'partner.help.about.subscription.help': 'The subscriptions you follow, in progress or completed.',
  'partner.help.about.subscription.placeholder': 'Client name or reference',
  'partner.help.about.subscription.gone':
    'This subscription is no longer in your list. Choose another one, or send without it.',
  'partner.help.about.client': 'Client concerned',
  'partner.help.about.client.help': 'The clients you follow.',
  'partner.help.about.client.placeholder': 'Client name',
  'partner.help.about.client.gone':
    'This client is no longer in your list. Choose another one, or send without them.',
  'partner.help.message': 'Your message',
  'partner.help.message.placeholder': 'Your question, with what helps answer it',
  'partner.help.message.help': '2,000 characters at most.',
  'partner.help.attachment': 'Attachment (optional)',
  'partner.help.attachment.sent': 'Attachment',
  'partner.help.drop.title': 'Drop a file here',
  'partner.help.drop.hint': 'PDF, JPEG or PNG, 20 MB at most',
  'partner.help.drop.refused':
    '{{name}} was not accepted: its content is not a PDF, a JPEG or a PNG. Choose another file, or send without an attachment.',
  'partner.help.send': 'Send',
  'partner.help.foot': 'Your message opens a request followed at 1vest, with a number.',
  'partner.help.sent.title': 'Your message is sent',
  'partner.help.sent.body':
    'Request no. {{reference}}, sent on {{date}} at {{time}}. {{name}} calls or writes back.',
  'partner.help.sent.body.team':
    'Request no. {{reference}}, sent on {{date}} at {{time}}. The partner relations team calls or writes back.',
  'partner.help.sent.title.trial': 'Your message is kept',
  'partner.help.sent.body.trial':
    'Request no. {{reference}}, kept on {{date}} at {{time}}. Your account was created to try the demonstration: the message is passed on to no one.',
  'partner.help.again': 'Write another message',
  'partner.help.down.title': 'Your message did not go',
  'partner.help.down.body':
    'The connection to 1vest failed. Your text is kept: try again in a moment.',
  'partner.help.capped.body':
    'The demonstration has reached its limit of messages for today. Try again tomorrow: your text stays on this page as long as you do not leave it.',
  'partner.help.error.subject': 'Choose the subject of your message.',
  'partner.help.error.message': 'Write your message.',
  'partner.help.contact.role': 'Partner relations, 1vest',
  'partner.help.contact.team': 'Partner relations',
  'partner.help.contact.team.role': '1vest',
  'partner.help.lexicon.title': 'Glossary',
  'partner.help.lexicon.lead': 'The words of the funds’ documents, explained simply.',
  'partner.help.lexicon.often': 'Often looked up',
  'partner.help.lexicon.all.one': 'See the whole glossary, {{count}} term',
  'partner.help.lexicon.all.many': 'See the whole glossary, {{count}} terms',
  'partner.help.lexicon.count.one': '{{count}} term',
  'partner.help.lexicon.count.many': '{{count}} terms',
} as const

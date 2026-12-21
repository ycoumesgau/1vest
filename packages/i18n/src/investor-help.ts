// INV-105 « Aide et contact » (D1 v239 `Profil`, `AideContact`, `AideContactEtats`,
// `AideContactInstit`, `MAideContact`; #396): « Écrire à 1vest », its states, and the LP's form.
// `inv.help.subject.*` is also the French text `core` gives the Salesforce case (#721, point 11).

export const investorHelpFr = {
  'inv.help.row': 'Aide et contact',
  'inv.help.row.value': 'Écrire à 1vest, le lexique',
  'inv.help.title': 'Aide et contact',
  'inv.help.write.title': 'Écrire à 1vest',
  'inv.help.write.lead':
    'Votre demande est transmise à l’équipe Relations investisseurs de 1vest, qui revient vers vous.',
  'inv.help.write.lead.lp':
    'Votre demande est transmise à votre contact 1vest. Elle est rattachée à l’entité choisie, et vos collègues de l’équipe la voient.',
  'inv.help.on_behalf': 'Au nom de',
  'inv.help.subject': 'Votre demande porte sur',
  'inv.help.subject.investor_file': 'Mon dossier investisseur',
  'inv.help.subject.subscription': 'Une souscription en cours',
  'inv.help.subject.portfolio_documents': 'Mon portefeuille et mes documents',
  'inv.help.subject.space_access': 'Mon accès à l’espace',
  'inv.help.subject.capital_call_or_distribution': 'Un appel de fonds ou une distribution',
  'inv.help.subject.meeting_or_vote': 'Une assemblée ou un vote',
  'inv.help.subject.team_rights': 'L’équipe et ses droits',
  'inv.help.subject.entity_file': 'Le dossier d’une entité',
  'inv.help.subject.other': 'Autre chose',
  'inv.help.message': 'Votre message',
  'inv.help.message.placeholder': 'Décrivez votre question',
  'inv.help.attachment': 'Pièce jointe (facultatif)',
  'inv.help.attachment.sent': 'Pièce jointe',
  'inv.help.drop.title': 'Glissez ici un document',
  'inv.help.drop.hint': 'Un fichier, PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
  'inv.help.drop.progress': '{{size}}, {{pct}} %',
  'inv.help.size': '{{n}} Mo',
  'inv.help.drop.too_heavy':
    '{{name}} pèse {{size}} : 20 Mo au plus. Choisissez un autre fichier, ou envoyez sans pièce jointe.',
  'inv.help.note':
    'Une pièce d’identité ou un RIB se dépose dans votre dossier investisseur, pas ici.',
  'inv.help.note.lp':
    'Une pièce d’identité ou un RIB se dépose dans le dossier de l’entité, pas ici.',
  'inv.help.send': 'Envoyer',
  'inv.help.sending': 'Envoi en cours',
  'inv.help.retry': 'Réessayer',
  'inv.help.demo':
    'Démonstration : votre demande est enregistrée dans l’outil de suivi de 1vest, mais personne n’y répond réellement.',
  'inv.help.sent.title': 'Votre demande est envoyée',
  'inv.help.sent.body': 'L’équipe Relations investisseurs de 1vest l’a reçue et revient vers vous.',
  'inv.help.sent.reference': 'Référence',
  'inv.help.sent.fictive': '(fictif)',
  'inv.help.sent.on': 'Envoyée le',
  'inv.help.sent.at': '{{date}} à {{time}}',
  'inv.help.again': 'Écrire une autre demande',
  'inv.help.down.title': 'Votre demande n’est pas partie',
  'inv.help.down.body':
    'Le service est momentanément indisponible. Votre message et votre pièce jointe restent sur cette page : réessayez dans un instant.',
  'inv.help.adviser.note':
    'Pour une question sur vos placements ou votre situation, votre conseiller reste votre premier contact.',
  'inv.help.contact.forwarded': 'Votre demande lui est transmise.',
  'inv.help.lexicon.title': 'Le lexique',
  'inv.help.lexicon.lead': 'Les termes de vos documents et de votre espace, expliqués simplement.',
  // D1 v280 (#803): the form's errors, a chosen file, the day's limit, an LP's request.
  'inv.help.error.subject': 'Choisissez le sujet de votre demande.',
  'inv.help.error.message': 'Écrivez votre message.',
  'inv.help.error.on_behalf': 'Choisissez au nom de qui vous écrivez.',
  'inv.help.error.too_long':
    'Votre message dépasse 2 000 caractères. Raccourcissez-le de {{n}} caractères.',
  'inv.help.counter': '{{n}} caractères sur 2 000',
  'inv.help.file.replace': 'Remplacer',
  'inv.help.file.remove': 'Retirer {{name}}',
  'inv.help.capped.body':
    'La démonstration a atteint sa limite de demandes pour aujourd’hui. Réessayez demain : votre message reste sur cette page tant que vous ne la quittez pas.',
  'inv.help.group.desc': 'Tout le groupe',
  'inv.help.write.lead.one':
    'Votre demande est transmise à votre contact 1vest. Elle est rattachée à {{name}}, et vos collègues de l’équipe la voient.',
  'inv.help.sent.body.lp':
    'Votre contact 1vest, {{name}}, l’a reçue et revient vers vous. Vos collègues de l’équipe la voient.',
  'inv.help.sent.body.lp_unnamed':
    'Votre contact 1vest l’a reçue et revient vers vous. Vos collègues de l’équipe la voient.',
  'inv.help.sent.none': 'Aucune',
  // D1 v281 (#803): a file refused after « Envoyer » or by its name; an account born of the sign-up.
  'inv.help.drop.refused':
    '{{name}} n’a pas été accepté : son contenu n’est pas un PDF, un JPEG, un PNG ou un HEIC. Choisissez un autre fichier, ou envoyez sans pièce jointe.',
  'inv.help.drop.name_too_long':
    'Le nom de ce fichier dépasse 200 caractères. Renommez-le, puis choisissez-le à nouveau, ou envoyez sans pièce jointe.',
  'inv.help.write.lead.trial':
    'Votre compte a été créé pour essayer la démonstration : votre demande y est enregistrée, mais elle n’est transmise à personne.',
  'inv.help.sent.title.trial': 'Votre demande est enregistrée',
  'inv.help.sent.body.trial':
    'Votre compte a été créé pour essayer la démonstration : la demande n’est transmise à personne, et personne n’y répond.',
  'inv.help.sent.on.trial': 'Enregistrée le',
  // BO-91 « Journal d'audit »: the codes INV-105 writes on the timeline.
  'bo.audit.action.contact_request.created': 'Demande de contact envoyée',
  'bo.audit.action.salesforce.contact_requests_read': 'Demandes de contact lues par Salesforce',
} as const

export const investorHelpEn: Record<keyof typeof investorHelpFr, string> = {
  'inv.help.row': 'Help and contact',
  'inv.help.row.value': 'Write to 1vest, the glossary',
  'inv.help.title': 'Help and contact',
  'inv.help.write.title': 'Write to 1vest',
  'inv.help.write.lead':
    'Your request goes to 1vest’s Investor Relations team, who will get back to you.',
  'inv.help.write.lead.lp':
    'Your request goes to your 1vest contact. It is attached to the entity you choose, and your colleagues in the team can see it.',
  'inv.help.on_behalf': 'On behalf of',
  'inv.help.subject': 'Your request is about',
  'inv.help.subject.investor_file': 'My investor file',
  'inv.help.subject.subscription': 'A subscription in progress',
  'inv.help.subject.portfolio_documents': 'My portfolio and my documents',
  'inv.help.subject.space_access': 'My access to the space',
  'inv.help.subject.capital_call_or_distribution': 'A capital call or a distribution',
  'inv.help.subject.meeting_or_vote': 'A meeting or a vote',
  'inv.help.subject.team_rights': 'The team and its rights',
  'inv.help.subject.entity_file': 'An entity’s file',
  'inv.help.subject.other': 'Something else',
  'inv.help.message': 'Your message',
  'inv.help.message.placeholder': 'Describe your question',
  'inv.help.attachment': 'Attachment (optional)',
  'inv.help.attachment.sent': 'Attachment',
  'inv.help.drop.title': 'Drop a document here',
  'inv.help.drop.hint': 'One file, PDF, JPEG, PNG or HEIC, 20 MB at most',
  'inv.help.drop.progress': '{{size}}, {{pct}}%',
  'inv.help.size': '{{n}} MB',
  'inv.help.drop.too_heavy':
    '{{name}} weighs {{size}}: 20 MB at most. Choose another file, or send without an attachment.',
  'inv.help.note': 'An identity document or bank details go in your investor file, not here.',
  'inv.help.note.lp': 'An identity document or bank details go in the entity’s file, not here.',
  'inv.help.send': 'Send',
  'inv.help.sending': 'Sending',
  'inv.help.retry': 'Try again',
  'inv.help.demo':
    'Demonstration: your request is recorded in 1vest’s tracking tool, but nobody actually answers it.',
  'inv.help.sent.title': 'Your request has been sent',
  'inv.help.sent.body': '1vest’s Investor Relations team has received it and will get back to you.',
  'inv.help.sent.reference': 'Reference',
  'inv.help.sent.fictive': '(fictitious)',
  'inv.help.sent.on': 'Sent on',
  'inv.help.sent.at': '{{date}} at {{time}}',
  'inv.help.again': 'Write another request',
  'inv.help.down.title': 'Your request was not sent',
  'inv.help.down.body':
    'The service is temporarily unavailable. Your message and your attachment stay on this page: try again in a moment.',
  'inv.help.adviser.note':
    'For a question about your investments or your situation, your adviser remains your first contact.',
  'inv.help.contact.forwarded': 'Your request is passed on to them.',
  'inv.help.lexicon.title': 'The glossary',
  'inv.help.lexicon.lead': 'The terms of your documents and of your space, explained simply.',
  'inv.help.error.subject': 'Choose the subject of your request.',
  'inv.help.error.message': 'Write your message.',
  'inv.help.error.on_behalf': 'Choose on whose behalf you are writing.',
  'inv.help.error.too_long':
    'Your message is over 2,000 characters. Shorten it by {{n}} characters.',
  'inv.help.counter': '{{n}} characters of 2,000',
  'inv.help.file.replace': 'Replace',
  'inv.help.file.remove': 'Remove {{name}}',
  'inv.help.capped.body':
    'The demonstration has reached its limit of requests for today. Try again tomorrow: your message stays on this page as long as you do not leave it.',
  'inv.help.group.desc': 'The whole group',
  'inv.help.write.lead.one':
    'Your request is passed on to your 1vest contact. It is attached to {{name}}, and your colleagues in the team can see it.',
  'inv.help.sent.body.lp':
    'Your 1vest contact, {{name}}, has received it and will get back to you. Your colleagues in the team can see it.',
  'inv.help.sent.body.lp_unnamed':
    'Your 1vest contact has received it and will get back to you. Your colleagues in the team can see it.',
  'inv.help.sent.none': 'None',
  // D1 v281 (#803): a file refused after « Envoyer » or by its name; an account born of the sign-up.
  'inv.help.drop.refused':
    '{{name}} was not accepted: its content is not a PDF, a JPEG, a PNG or a HEIC. Choose another file, or send without an attachment.',
  'inv.help.drop.name_too_long':
    'This file’s name is over 200 characters. Rename it, then choose it again, or send without an attachment.',
  'inv.help.write.lead.trial':
    'Your account was created to try the demonstration: your request is saved in it, but it goes to no one.',
  'inv.help.sent.title.trial': 'Your request has been saved',
  'inv.help.sent.body.trial':
    'Your account was created to try the demonstration: the request goes to no one, and no one answers it.',
  'inv.help.sent.on.trial': 'Saved on',
  'bo.audit.action.contact_request.created': 'Contact request sent',
  'bo.audit.action.salesforce.contact_requests_read': 'Contact requests read by Salesforce',
}

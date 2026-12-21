// Texts of « Demander à être contactée » in the back office (investor PRD 5, core #284), from pass
// D3 v108 (`BO-10-contact`, `BO-26-contact`, `BO-26-contact-fait`) and v113 (`BO-26-contact-email`,
// `-cabinet`, `-ancienne`, and the labels of the cases). A key that ends in `.f` speaks of a woman
// client, `.m` of a man; `knows.text.A.B`: the adviser's (A) and the client's (B).
export const contactFr = {
  // BO-10: the task and its line (D3 v108 `BO-10-contact`)
  'bo.task.assisted_contact': 'Demande de contact',
  'bo.age.nodue': 'Sans échéance',
  'bo.contact.subject': '{{case}} · {{channel}} · {{origin}}',
  'bo.contact.subject.nochannel': '{{case}} · {{origin}}',
  // BO-26: the head
  'bo.contact.back': 'File de travail',
  'bo.contact.title': 'Demande de contact',
  'bo.contact.unavailable': 'Cette demande n’est pas disponible pour le moment.',
  'bo.contact.status.open': 'À traiter',
  'bo.contact.status.done.f': 'Cliente contactée',
  'bo.contact.status.done.m': 'Client contacté',
  'bo.contact.client.f': 'Cliente',
  'bo.contact.client.m': 'Client',
  'bo.contact.client.advised.f': 'Conseillée, {{firm}}',
  'bo.contact.client.advised.m': 'Conseillé, {{firm}}',
  'bo.contact.client.direct.f': 'Cliente directe, sans cabinet',
  'bo.contact.client.direct.m': 'Client direct, sans cabinet',
  'bo.contact.case': 'Sa situation',
  'bo.contact.case.sub': 'Cas prévu, traité avec un conseiller',
  'bo.contact.case.sub.onevest': 'Cas prévu, traité par 1vest',
  'bo.contact.case.none': 'Non précisée',
  'bo.contact.case.sub.before': 'Demande faite avant que la situation soit enregistrée',
  'bo.contact.case.joint': 'Souscription à deux',
  'bo.contact.case.minor': 'Souscription pour un mineur',
  'bo.contact.case.protected_adult': 'Majeur protégé',
  'bo.contact.case.dismemberment': 'Démembrement de propriété',
  'bo.contact.case.company': 'Souscription par une société',
  'bo.contact.case.administered': 'Parts tenues par une banque ou un courtier',
  'bo.contact.case.us_person': 'Lien avec les États-Unis',
  'bo.contact.case.outside_eea': 'Compte hors de l’Union européenne',
  'bo.contact.case.not_suitable': 'Investissement jugé non adapté',
  'bo.contact.case.transfer': 'Transfert de parts',
  'bo.contact.case.trust': 'Trust',
  'bo.contact.case.foreign_chain': 'Chaîne d’entités étrangères',
  'bo.contact.case.us_entity': 'Entité américaine',
  'bo.contact.case.nominee': 'Détention pour le compte d’un tiers',
  'bo.contact.case.investment_fund': 'Fonds d’investissement',
  'bo.contact.channel.f': 'Être contactée',
  'bo.contact.channel.m': 'Être contacté',
  'bo.contact.channel.phone': 'Par téléphone',
  'bo.contact.channel.email': 'Par e-mail',
  'bo.contact.channel.none': 'Non précisé',
  'bo.contact.channel.none.sub': 'Voir les coordonnées de son dossier',
  'bo.contact.phone.sub': '{{phone}}, numéro fictif',
  'bo.contact.phone.masked': '{{phone}}',
  'bo.contact.email.sub': 'À l’adresse de son dossier',
  'bo.contact.requested': 'Demandée le',
  'bo.contact.requested.sub': 'À {{time}}, depuis son espace. Sans échéance',
  'bo.contact.requested.sub.before': 'Date de création de la tâche. Sans échéance',
  // BO-26: her message
  'bo.contact.message': 'Son message',
  'bo.contact.message.hidden': 'Pas montré au cabinet',
  'bo.contact.message.none.f': 'Aucun message : elle a seulement demandé à être contactée.',
  'bo.contact.message.none.m': 'Aucun message : il a seulement demandé à être contacté.',
  'bo.contact.message.none.before': 'Aucun message enregistré pour cette demande.',
  'bo.contact.message.note.f':
    'Lu par 1vest seulement. Son cabinet ne voit ni ce message ni sa situation. Un numéro ou une adresse écrits dans le message sont masqués.',
  'bo.contact.message.note.m':
    'Lu par 1vest seulement. Son cabinet ne voit ni ce message ni sa situation. Un numéro ou une adresse écrits dans le message sont masqués.',
  'bo.contact.message.note.direct.f':
    'Lu par 1vest seulement. Un numéro ou une adresse écrits dans le message sont masqués.',
  'bo.contact.message.note.direct.m':
    'Lu par 1vest seulement. Un numéro ou une adresse écrits dans le message sont masqués.',
  // BO-26: after the call
  'bo.contact.after': 'Après l’appel',
  'bo.contact.after.email': 'Après votre réponse',
  'bo.contact.lead.phone.f':
    'Appelez la cliente, ou laissez son conseiller le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.phone.m':
    'Appelez le client, ou laissez son conseiller le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.phone.firm.f':
    'Appelez la cliente, ou laissez son cabinet le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.phone.firm.m':
    'Appelez le client, ou laissez son cabinet le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.phone.direct.f':
    'Appelez la cliente, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.phone.direct.m':
    'Appelez le client, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.email.f':
    'Écrivez à la cliente, ou laissez son conseiller le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.email.m':
    'Écrivez au client, ou laissez son conseiller le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.email.firm.f':
    'Écrivez à la cliente, ou laissez son cabinet le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.email.firm.m':
    'Écrivez au client, ou laissez son cabinet le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.email.direct.f':
    'Écrivez à la cliente, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.email.direct.m':
    'Écrivez au client, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.none.f':
    'Contactez la cliente par les coordonnées de son dossier, ou laissez son conseiller le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.none.m':
    'Contactez le client par les coordonnées de son dossier, ou laissez son conseiller le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.none.firm.f':
    'Contactez la cliente par les coordonnées de son dossier, ou laissez son cabinet le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.none.firm.m':
    'Contactez le client par les coordonnées de son dossier, ou laissez son cabinet le faire, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.none.direct.f':
    'Contactez la cliente par les coordonnées de son dossier, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.lead.none.direct.m':
    'Contactez le client par les coordonnées de son dossier, puis fermez la tâche. Toute personne du middle office peut la fermer.',
  'bo.contact.note': 'Note',
  'bo.contact.note.help.f':
    'Lue par 1vest seulement. Elle reste dans l’historique de la cliente, avec votre nom.',
  'bo.contact.note.help.m':
    'Lue par 1vest seulement. Elle reste dans l’historique du client, avec votre nom.',
  'bo.contact.cancel': 'Annuler',
  // BO-26: closed (D3 v108 `BO-26-contact-fait`)
  'bo.contact.closed.title.f': 'Tâche fermée : cliente contactée',
  'bo.contact.closed.title.m': 'Tâche fermée : client contacté',
  'bo.contact.closed.text.me.f':
    'Par vous, le {{date}} à {{time}}. {{name}} peut de nouveau demander à être contactée.',
  'bo.contact.closed.text.me.m':
    'Par vous, le {{date}} à {{time}}. {{name}} peut de nouveau demander à être contacté.',
  'bo.contact.closed.text.f':
    'Par {{by}}, le {{date}} à {{time}}. {{name}} peut de nouveau demander à être contactée.',
  'bo.contact.closed.text.m':
    'Par {{by}}, le {{date}} à {{time}}. {{name}} peut de nouveau demander à être contacté.',
  'bo.contact.closed.by': 'Fermée par',
  'bo.contact.closed.by.value': '{{name}}, middle office',
  'bo.contact.closed.at': 'Le {{date}} à {{time}}',
  'bo.contact.closed.note': 'Note',
  'bo.contact.closed.note.none': 'Aucune note.',
  'bo.contact.history.f': 'Dans l’historique de la cliente',
  'bo.contact.history.m': 'Dans l’historique du client',
  'bo.contact.history.sub':
    'Les deux lignes de cette demande. L’historique complet est sur sa fiche.',
  'bo.contact.history.col.at': 'Le',
  'bo.contact.history.col.event': 'Événement',
  'bo.contact.history.col.by': 'Par',
  'bo.contact.history.done.f': 'Cliente contactée',
  'bo.event.task_done': 'Demande de contact traitée',
  'bo.contact.history.done.m': 'Client contacté',
  'bo.contact.history.done.note': 'Avec la note ci-dessus',
  'bo.contact.history.done.nonote': 'Sans note',
  'bo.contact.history.team': 'Middle office',
  'bo.contact.history.asked.f': 'Demande à être contactée',
  'bo.contact.history.asked.m': 'Demande à être contacté',
  'bo.contact.history.asked.sub': '{{case}}, {{channel}}, avec son message',
  'bo.contact.history.asked.sub.none': '{{case}}, {{channel}}, sans message',
  'bo.contact.history.channel.phone': 'par téléphone',
  'bo.contact.history.channel.email': 'par e-mail',
  'bo.contact.history.space': 'Son espace',
  // BO-26: the side
  'bo.contact.side': 'La cliente et son conseiller',
  'bo.contact.side.m': 'Le client et son conseiller',
  'bo.contact.adviser': 'Son conseiller',
  'bo.contact.referent.f': 'Conseillère référente',
  'bo.contact.referent.m': 'Conseiller référent',
  'bo.contact.referent.value': '{{name}}, {{firm}}',
  'bo.contact.knows.f': 'Ce qu’elle sait',
  'bo.contact.knows.m': 'Ce qu’il sait',
  'bo.contact.knows.text.f.f':
    'Prévenue dans l’application que {{name}} demande à être contactée. Ni la situation ni le message ne lui sont montrés.',
  'bo.contact.knows.text.f.m':
    'Prévenue dans l’application que {{name}} demande à être contacté. Ni la situation ni le message ne lui sont montrés.',
  'bo.contact.knows.text.m.f':
    'Prévenu dans l’application que {{name}} demande à être contactée. Ni la situation ni le message ne lui sont montrés.',
  'bo.contact.knows.text.m.m':
    'Prévenu dans l’application que {{name}} demande à être contacté. Ni la situation ni le message ne lui sont montrés.',
  'bo.contact.client.box.f': 'La cliente',
  'bo.contact.client.box.m': 'Le client',
  'bo.contact.file': 'Dossier investisseur',
  'bo.contact.file.approved': 'Validé, jusqu’au {{date}}',
  'bo.contact.subs': 'Souscriptions',
  'bo.contact.subs.none': 'Aucune',
  'bo.contact.subs.n': '{{n}}, en nom propre',
  'bo.contact.subs.line': '{{reference}}, {{fund}}',
  'bo.contact.adviser.label': 'Conseiller',
  'bo.contact.adviser.none.f': 'Aucun. Cliente directe, sans cabinet',
  'bo.contact.adviser.none.m': 'Aucun. Client direct, sans cabinet',
  'bo.contact.referent': 'Conseiller référent',
  'bo.contact.referent.none': 'Aucun',
  'bo.contact.referent.then': 'Aucun le jour de sa demande',
  'bo.contact.told': 'Personne prévenue',
  'bo.contact.told.firm': 'Prévenus',
  'bo.contact.told.firm.text':
    'Les conseillers de {{firm}}, dans l’application, le {{date}}. Ni la situation ni le message ne leur sont montrés.',
  'bo.contact.told.none.f': 'Aucun conseiller n’a été prévenu : 1vest la contacte.',
  'bo.contact.told.none.m': 'Aucun conseiller n’a été prévenu : 1vest le contacte.',
  'bo.contact.told.unknown': 'Non enregistré pour cette demande.',
  'bo.contact.subs.direct.f': 'Faites seule, en direct',
  'bo.contact.subs.direct.m': 'Faites seul, en direct',
  'bo.contact.subs.more': 'Et {{n}} autres, sur sa fiche',
  'bo.event.holder_contact_requested': 'Demande de contact',
  'bo.contact.event.asked': '{{case}}, {{channel}}',
  'bo.contact.event.note': 'Note : {{note}}',
  'bo.contact.event.nonote': 'Sans note',
} as const

export const contactEn: Record<keyof typeof contactFr, string> = {
  'bo.task.assisted_contact': 'Contact request',
  'bo.age.nodue': 'No due date',
  'bo.contact.subject': '{{case}} · {{channel}} · {{origin}}',
  'bo.contact.subject.nochannel': '{{case}} · {{origin}}',
  'bo.contact.back': 'Work queue',
  'bo.contact.title': 'Contact request',
  'bo.contact.unavailable': 'This request is not available at the moment.',
  'bo.contact.status.open': 'To handle',
  'bo.contact.status.done.f': 'Client contacted',
  'bo.contact.status.done.m': 'Client contacted',
  'bo.contact.client.f': 'Client',
  'bo.contact.client.m': 'Client',
  'bo.contact.client.advised.f': 'Advised, {{firm}}',
  'bo.contact.client.advised.m': 'Advised, {{firm}}',
  'bo.contact.client.direct.f': 'Direct client, no firm',
  'bo.contact.client.direct.m': 'Direct client, no firm',
  'bo.contact.case': 'Their situation',
  'bo.contact.case.sub': 'A case the platform holds, handled with an adviser',
  'bo.contact.case.sub.onevest': 'A case the platform holds, handled by 1vest',
  'bo.contact.case.none': 'Not given',
  'bo.contact.case.sub.before': 'Asked before the situation was recorded',
  'bo.contact.case.joint': 'Subscription by two',
  'bo.contact.case.minor': 'Subscription for a minor',
  'bo.contact.case.protected_adult': 'Protected adult',
  'bo.contact.case.dismemberment': 'Split ownership',
  'bo.contact.case.company': 'Subscription by a company',
  'bo.contact.case.administered': 'Units held at a bank or a broker',
  'bo.contact.case.us_person': 'Ties to the United States',
  'bo.contact.case.outside_eea': 'Account outside the European Union',
  'bo.contact.case.not_suitable': 'Investment judged not suitable',
  'bo.contact.case.transfer': 'Transfer of units',
  'bo.contact.case.trust': 'Trust',
  'bo.contact.case.foreign_chain': 'Chain of foreign entities',
  'bo.contact.case.us_entity': 'US entity',
  'bo.contact.case.nominee': 'Held on behalf of a third party',
  'bo.contact.case.investment_fund': 'Investment fund',
  'bo.contact.channel.f': 'To be contacted',
  'bo.contact.channel.m': 'To be contacted',
  'bo.contact.channel.phone': 'By phone',
  'bo.contact.channel.email': 'By e-mail',
  'bo.contact.channel.none': 'Not given',
  'bo.contact.channel.none.sub': 'See the contact details of their file',
  'bo.contact.phone.sub': '{{phone}}, fictitious number',
  'bo.contact.phone.masked': '{{phone}}',
  'bo.contact.email.sub': 'At their file’s address',
  'bo.contact.requested': 'Asked on',
  'bo.contact.requested.sub': 'At {{time}}, from their space. No due date',
  'bo.contact.requested.sub.before': 'Date the task was created. No due date',
  'bo.contact.message': 'Their message',
  'bo.contact.message.hidden': 'Not shown to the firm',
  'bo.contact.message.none.f': 'No message: they only asked to be contacted.',
  'bo.contact.message.none.m': 'No message: they only asked to be contacted.',
  'bo.contact.message.none.before': 'No message recorded for this request.',
  'bo.contact.message.note.f':
    'Read by 1vest only. Their firm sees neither this message nor their situation. A number or an address written in the message is masked.',
  'bo.contact.message.note.m':
    'Read by 1vest only. Their firm sees neither this message nor their situation. A number or an address written in the message is masked.',
  'bo.contact.message.note.direct.f':
    'Read by 1vest only. A number or an address written in the message is masked.',
  'bo.contact.message.note.direct.m':
    'Read by 1vest only. A number or an address written in the message is masked.',
  'bo.contact.after': 'After the call',
  'bo.contact.after.email': 'After your reply',
  'bo.contact.lead.phone.f':
    'Call the client, or let their adviser do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.phone.m':
    'Call the client, or let their adviser do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.phone.firm.f':
    'Call the client, or let their firm do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.phone.firm.m':
    'Call the client, or let their firm do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.phone.direct.f':
    'Call the client, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.phone.direct.m':
    'Call the client, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.email.f':
    'Write to the client, or let their adviser do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.email.m':
    'Write to the client, or let their adviser do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.email.firm.f':
    'Write to the client, or let their firm do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.email.firm.m':
    'Write to the client, or let their firm do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.email.direct.f':
    'Write to the client, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.email.direct.m':
    'Write to the client, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.none.f':
    'Contact the client by their file’s details, or let their adviser do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.none.m':
    'Contact the client by their file’s details, or let their adviser do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.none.firm.f':
    'Contact the client by their file’s details, or let their firm do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.none.firm.m':
    'Contact the client by their file’s details, or let their firm do it, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.none.direct.f':
    'Contact the client by their file’s details, then close the task. Anyone in the middle office may close it.',
  'bo.contact.lead.none.direct.m':
    'Contact the client by their file’s details, then close the task. Anyone in the middle office may close it.',
  'bo.contact.note': 'Note',
  'bo.contact.note.help.f': 'Read by 1vest only. It stays in the client’s history, with your name.',
  'bo.contact.note.help.m': 'Read by 1vest only. It stays in the client’s history, with your name.',
  'bo.contact.cancel': 'Cancel',
  'bo.contact.closed.title.f': 'Task closed: client contacted',
  'bo.contact.closed.title.m': 'Task closed: client contacted',
  'bo.contact.closed.text.me.f':
    'By you, on {{date}} at {{time}}. {{name}} may ask to be contacted again.',
  'bo.contact.closed.text.me.m':
    'By you, on {{date}} at {{time}}. {{name}} may ask to be contacted again.',
  'bo.contact.closed.text.f':
    'By {{by}}, on {{date}} at {{time}}. {{name}} may ask to be contacted again.',
  'bo.contact.closed.text.m':
    'By {{by}}, on {{date}} at {{time}}. {{name}} may ask to be contacted again.',
  'bo.contact.closed.by': 'Closed by',
  'bo.contact.closed.by.value': '{{name}}, middle office',
  'bo.contact.closed.at': 'On {{date}} at {{time}}',
  'bo.contact.closed.note': 'Note',
  'bo.contact.closed.note.none': 'No note.',
  'bo.contact.history.f': 'In the client’s history',
  'bo.contact.history.m': 'In the client’s history',
  'bo.contact.history.sub': 'The two lines of this request. The full history is on their record.',
  'bo.contact.history.col.at': 'On',
  'bo.contact.history.col.event': 'Event',
  'bo.contact.history.col.by': 'By',
  'bo.contact.history.done.f': 'Client contacted',
  'bo.event.task_done': 'Contact request handled',
  'bo.contact.history.done.m': 'Client contacted',
  'bo.contact.history.done.note': 'With the note above',
  'bo.contact.history.done.nonote': 'No note',
  'bo.contact.history.team': 'Middle office',
  'bo.contact.history.asked.f': 'Asks to be contacted',
  'bo.contact.history.asked.m': 'Asks to be contacted',
  'bo.contact.history.asked.sub': '{{case}}, {{channel}}, with a message',
  'bo.contact.history.asked.sub.none': '{{case}}, {{channel}}, no message',
  'bo.contact.history.channel.phone': 'by phone',
  'bo.contact.history.channel.email': 'by e-mail',
  'bo.contact.history.space': 'Their space',
  'bo.contact.side': 'The client and their adviser',
  'bo.contact.side.m': 'The client and their adviser',
  'bo.contact.adviser': 'Their adviser',
  'bo.contact.referent.f': 'Referent adviser',
  'bo.contact.referent.m': 'Referent adviser',
  'bo.contact.referent.value': '{{name}}, {{firm}}',
  'bo.contact.knows.f': 'What she knows',
  'bo.contact.knows.m': 'What he knows',
  'bo.contact.knows.text.f.f':
    'Told in the app that {{name}} asks to be contacted. Neither the situation nor the message is shown to her.',
  'bo.contact.knows.text.f.m':
    'Told in the app that {{name}} asks to be contacted. Neither the situation nor the message is shown to her.',
  'bo.contact.knows.text.m.f':
    'Told in the app that {{name}} asks to be contacted. Neither the situation nor the message is shown to him.',
  'bo.contact.knows.text.m.m':
    'Told in the app that {{name}} asks to be contacted. Neither the situation nor the message is shown to him.',
  'bo.contact.client.box.f': 'The client',
  'bo.contact.client.box.m': 'The client',
  'bo.contact.file': 'Investor file',
  'bo.contact.file.approved': 'Approved, until {{date}}',
  'bo.contact.subs': 'Subscriptions',
  'bo.contact.subs.none': 'None',
  'bo.contact.subs.n': '{{n}}, in their own name',
  'bo.contact.subs.line': '{{reference}}, {{fund}}',
  'bo.contact.adviser.label': 'Adviser',
  'bo.contact.adviser.none.f': 'None. Direct client, no firm',
  'bo.contact.adviser.none.m': 'None. Direct client, no firm',
  'bo.contact.referent': 'Referent adviser',
  'bo.contact.referent.none': 'None',
  'bo.contact.referent.then': 'None on the day of the request',
  'bo.contact.told': 'Who was told',
  'bo.contact.told.firm': 'Told',
  'bo.contact.told.firm.text':
    'The advisers of {{firm}}, in the app, on {{date}}. Neither the situation nor the message is shown to them.',
  'bo.contact.told.none.f': 'No adviser was told: 1vest contacts the client.',
  'bo.contact.told.none.m': 'No adviser was told: 1vest contacts the client.',
  'bo.contact.told.unknown': 'Not recorded for this request.',
  'bo.contact.subs.direct.f': 'Made alone, directly',
  'bo.contact.subs.direct.m': 'Made alone, directly',
  'bo.contact.subs.more': 'And {{n}} more, on their record',
  'bo.event.holder_contact_requested': 'Contact request',
  'bo.contact.event.asked': '{{case}}, {{channel}}',
  'bo.contact.event.note': 'Note: {{note}}',
  'bo.contact.event.nonote': 'No note',
}

// Texts of « Être mis en relation » in the back office (issue #213, lot 2), from pass D3 v98:
// `BO-10-commercial`, `BO-25-relation`, `BO-25-relation-proposee`, `BO-25-relation-clore`. A key
// that ends in `.f` speaks of a woman client, `.m` of a man. English beside every French text.
export const relationsFr = {
  // BO-10
  'bo.task.adviser_request': 'Proposer un conseiller',
  'bo.rel.subject': 'Demande de mise en relation',
  'bo.rel.subject.direct': 'Direct, sans conseiller',
  // D3 BO-10-commercial-sans-fonds, BO-31-historique-relation: asked from « Mon conseiller ».
  'bo.rel.subject.adviser': 'Depuis «\u00a0Mon conseiller\u00a0», sans fonds',
  'bo.rel.legend.title': 'Proposer un conseiller.',
  'bo.rel.legend':
    'Un client direct a demandé à être mis en relation avec un conseiller partenaire, depuis la page d’un fonds qui se souscrit avec un conseiller ou depuis «\u00a0Mon conseiller\u00a0» dans son espace. Le sujet dit d’où. La tâche arrive au rôle commercial.',
  // Names in a sentence
  'bo.rel.of': 'de {{name}}',
  'bo.rel.of.vowel': 'd’{{name}}',
  'bo.rel.of.the': 'du {{name}}',
  // BO-25, the head
  'bo.rel.back': 'File de travail',
  'bo.rel.title': 'Mise en relation avec un conseiller',
  'bo.rel.unavailable': 'Cette demande n’est pas disponible pour le moment.',
  'bo.rel.status.requested': 'Demandée',
  'bo.rel.status.proposed': 'Conseiller proposé',
  'bo.rel.status.invited': 'Invitation envoyée',
  'bo.rel.status.accepted': 'Acceptée',
  'bo.rel.status.declined': 'Invitation refusée',
  'bo.rel.status.closed': 'Close sans suite',
  'bo.rel.client.f': 'Cliente',
  'bo.rel.client.m': 'Client',
  'bo.rel.client.direct.f': 'Cliente directe, sans conseiller',
  'bo.rel.client.direct.m': 'Client direct, sans conseiller',
  'bo.rel.fund': 'Fonds consulté',
  'bo.rel.fund.class': 'Part {{code}}. Se souscrit avec un conseiller',
  'bo.rel.requested': 'Demandée le',
  'bo.rel.requested.from': 'À {{time}}, depuis la page du fonds',
  // D3 v129 `BO-25-relation-sans-fonds`: asked from « Mon conseiller », no fund.
  'bo.rel.requested.at': 'À {{time}}',
  'bo.rel.from': 'Demandée depuis',
  'bo.rel.from.adviser': '«\u00a0Mon conseiller\u00a0»',
  'bo.rel.from.adviser.space': 'Son espace, aucun fonds',
  'bo.rel.due': 'Échéance',
  'bo.rel.due.from': 'Selon les paramètres',
  'bo.rel.proposed.adviser': 'Conseiller proposé',
  'bo.rel.proposed.firm': '{{firm}}, {{city}}',
  'bo.rel.proposed.on': 'Proposé le',
  'bo.rel.proposed.by': 'À {{time}}, par {{name}}',
  // BO-25, the form
  'bo.rel.propose': 'Proposer un conseiller',
  'bo.rel.firm': 'Cabinet partenaire',
  'bo.rel.firm.help':
    'Les cabinets dont la convention en vigueur ouvre {{fund}}, part {{code}}. Aucun n’est choisi d’office.',
  'bo.rel.firm.help.any':
    'La demande ne vise aucun fonds\u00a0: tous les cabinets dont la convention est en vigueur, quelles que soient les parts qu’elle ouvre. Par ordre alphabétique. Aucun n’est choisi d’office.',
  'bo.rel.firm.any.note':
    'Sans fonds consulté, rien ne restreint le choix. Ce que chaque cabinet propose est dans sa convention, depuis {{link}}.',
  'bo.rel.firm.any.link': 'Partenaires',
  'bo.rel.firm.desc': '{{city}} · {{n}} clients',
  'bo.rel.firm.desc.one': '{{city}} · 1 client',
  'bo.rel.firm.since': 'Convention en vigueur depuis le {{date}}',
  'bo.rel.firm.adviser.m': 'Conseiller\u00a0: {{name}}',
  'bo.rel.firm.adviser.f': 'Conseillère\u00a0: {{name}}',
  'bo.rel.firm.advisers': 'Conseillers\u00a0: {{names}}',
  'bo.rel.adviser': 'Conseiller',
  'bo.rel.adviser.choose': 'Choisir un conseiller',
  'bo.rel.adviser.help': 'Les conseillers {{of}}. Aucun n’est choisi d’office.',
  'bo.rel.message.label.f': 'Message à la cliente',
  'bo.rel.message.label.m': 'Message au client',
  'bo.rel.message.help.wait':
    'Le modèle se remplit une fois le conseiller choisi, puis reste modifiable. L’e-mail ne cite ni montant ni nom de fonds.',
  'bo.rel.message.help':
    'Texte du modèle, modifiable. L’e-mail ne cite ni montant ni nom de fonds.',
  'bo.rel.message.f':
    'Bonjour {{first}},\n\nVous avez demandé à être mise en relation avec un conseiller en gestion de patrimoine. Nous vous proposons {{adviser}}, {{firm}}. {{writes}} dans les prochains jours.\n\nRien ne vous engage : vous pouvez nous répondre si vous préférez un autre conseiller.',
  'bo.rel.message.m':
    'Bonjour {{first}},\n\nVous avez demandé à être mis en relation avec un conseiller en gestion de patrimoine. Nous vous proposons {{adviser}}, {{firm}}. {{writes}} dans les prochains jours.\n\nRien ne vous engage : vous pouvez nous répondre si vous préférez un autre conseiller.',
  'bo.rel.message.city': '{{of}}, à {{city}}',
  'bo.rel.message.writes.f': 'Elle vous écrira',
  'bo.rel.message.writes.m': 'Il vous écrira',
  'bo.rel.message.writes': 'Le cabinet vous écrira',
  'bo.rel.submit': 'Proposer ce conseiller',
  'bo.rel.cancel': 'Annuler',
  'bo.rel.missing.firm': 'Choisissez un cabinet.',
  'bo.rel.missing.adviser': 'Choisissez un conseiller.',
  'bo.rel.missing.message': 'Il manque le message.',
  // BO-25, the side
  'bo.rel.side': 'La demande et ce qui se passe ensuite',
  'bo.rel.side.follow': 'Suivi de la demande',
  'bo.rel.request': 'La demande',
  'bo.rel.read.f': 'Ce que la cliente a lu',
  'bo.rel.read.m': 'Ce que le client a lu',
  'bo.rel.read.text':
    '« Demande envoyée. Notre équipe vous écrira à {{email}} pour vous proposer un conseiller. Rien ne vous engage. »',
  'bo.rel.read.text.masked':
    '« Demande envoyée. Notre équipe vous écrira à votre adresse e-mail pour vous proposer un conseiller. Rien ne vous engage. »',
  'bo.rel.email': 'Adresse e-mail',
  'bo.rel.subs': 'Souscriptions',
  'bo.rel.subs.none': 'Aucune en cours',
  'bo.rel.subs.one': '1 en cours, en direct',
  'bo.rel.subs.many': '{{n}} en cours, en direct',
  'bo.rel.subs.line': '{{reference}}, {{fund}}, part {{code}}, {{amount}}',
  'bo.rel.history': 'Historique',
  'bo.rel.history.link': 'Fiche {{of}}',
  'bo.rel.when': 'Quand vous proposez',
  'bo.rel.when.mail.f':
    'La cliente reçoit votre message par e-mail, avec le nom du conseiller et de son cabinet.',
  'bo.rel.when.mail.m':
    'Le client reçoit votre message par e-mail, avec le nom du conseiller et de son cabinet.',
  'bo.rel.when.firm.f':
    'Le cabinet est prévenu, avec le nom de la cliente et son adresse e-mail. Il lui écrit, puis son conseiller l’invite dans son espace.',
  'bo.rel.when.firm.m':
    'Le cabinet est prévenu, avec le nom du client et son adresse e-mail. Il lui écrit, puis son conseiller l’invite dans son espace.',
  'bo.rel.when.task.f': 'La tâche se ferme. La demande reste dans l’historique de la cliente.',
  'bo.rel.when.task.m': 'La tâche se ferme. La demande reste dans l’historique du client.',
  'bo.rel.when.close.f':
    'Sans cabinet à proposer, ou si la cliente ne répond plus, « Clore sans suite » ferme la tâche avec un motif.',
  'bo.rel.when.close.m':
    'Sans cabinet à proposer, ou si le client ne répond plus, « Clore sans suite » ferme la tâche avec un motif.',
  'bo.rel.when.client.f':
    'La cliente devient cliente du cabinet quand elle accepte l’invitation, pas avant.',
  'bo.rel.when.client.m':
    'Le client devient client du cabinet quand il accepte l’invitation, pas avant.',
  // BO-25-relation-proposee
  'bo.rel.proposed.title': 'Conseiller proposé',
  'bo.rel.proposed.text.f':
    '{{name}} a reçu l’e-mail ci-dessous. {{firm}} est prévenu, avec le nom de la cliente et son adresse e-mail. La tâche est fermée.',
  'bo.rel.proposed.text.m':
    '{{name}} a reçu l’e-mail ci-dessous. {{firm}} est prévenu, avec le nom du client et son adresse e-mail. La tâche est fermée.',
  'bo.rel.sent.f': 'E-mail envoyé à la cliente',
  'bo.rel.sent.m': 'E-mail envoyé au client',
  'bo.rel.sent.at': 'Le {{date}} à {{time}}',
  'bo.rel.sent.to': 'À',
  'bo.rel.sent.subject': 'Objet',
  'bo.rel.sent.message': 'Message',
  'bo.rel.follow': 'Suivi',
  'bo.rel.tl.requested': 'Demandée',
  'bo.rel.tl.taken': 'Prise',
  'bo.rel.tl.proposed': 'Conseiller proposé',
  'bo.rel.tl.invited.f': 'Invitée par le conseiller',
  'bo.rel.tl.invited.m': 'Invité par le conseiller',
  'bo.rel.tl.accepted': 'Invitation acceptée',
  'bo.rel.tl.declined': 'Invitation refusée',
  'bo.rel.tl.closed': 'Close sans suite',
  'bo.rel.tl.at': 'Le {{date}} à {{time}}',
  'bo.rel.tl.at.by': 'Le {{date}} à {{time}}, par {{name}}',
  'bo.rel.tl.requested.meta.f': 'Le {{date}} à {{time}}, par la cliente, depuis la page {{of}}',
  'bo.rel.tl.requested.meta.m': 'Le {{date}} à {{time}}, par le client, depuis la page {{of}}',
  'bo.rel.tl.requested.adviser.f':
    'Le {{date}} à {{time}}, par la cliente, depuis «\u00a0Mon conseiller\u00a0», sans fonds',
  'bo.rel.tl.requested.adviser.m':
    'Le {{date}} à {{time}}, par le client, depuis «\u00a0Mon conseiller\u00a0», sans fonds',
  'bo.rel.tl.proposed.meta': 'Le {{date}} à {{time}}. {{adviser}}, {{firm}}',
  'bo.rel.tl.next.invited.f': 'Quand elle accepte l’invitation, elle devient cliente du cabinet',
  'bo.rel.tl.next.invited.m': 'Quand il accepte l’invitation, il devient client du cabinet',
  'bo.rel.tl.next.accepted.f': 'Quand elle accepte, elle devient cliente du cabinet',
  'bo.rel.tl.next.accepted.m': 'Quand il accepte, il devient client du cabinet',
  // BO-25-relation-clore
  'bo.rel.close': 'Clore sans suite',
  'bo.rel.partners': 'Voir les cabinets partenaires',
  'bo.rel.close.lead':
    'Demande de mise en relation {{of}}, du {{date}}. Aucun conseiller ne lui est proposé.',
  'bo.rel.close.reason': 'Motif',
  'bo.rel.close.reason.choose': 'Choisir un motif',
  'bo.rel.close.reason.unreachable.f': 'Cliente injoignable',
  'bo.rel.close.reason.unreachable.m': 'Client injoignable',
  'bo.rel.close.reason.no_longer_wanted.f': 'La cliente ne souhaite plus de conseiller',
  'bo.rel.close.reason.no_longer_wanted.m': 'Le client ne souhaite plus de conseiller',
  'bo.rel.close.reason.no_partner_offers_fund': 'Aucun cabinet partenaire ne propose ce fonds',
  // The same reason on a request with no fund (D3 v129 `BO-25-relation-sans-fonds-clore`).
  'bo.rel.close.reason.no_partner_offers_fund.any': 'Aucun cabinet partenaire disponible',
  'bo.rel.close.reason.duplicate': 'Demande en double',
  'bo.rel.close.reason.other': 'Autre motif',
  'bo.rel.close.reason.help.f':
    'Obligatoire. Il reste dans l’historique de la cliente, qui ne le voit pas.',
  'bo.rel.close.reason.help.m':
    'Obligatoire. Il reste dans l’historique du client, qui ne le voit pas.',
  'bo.rel.close.note': 'Précision',
  'bo.rel.close.note.help': 'Pour vos collègues : ce que vous avez tenté, et quand.',
  'bo.rel.close.tell.f': 'Écrire à la cliente que sa demande est close',
  'bo.rel.close.tell.m': 'Écrire au client que sa demande est close',
  'bo.rel.close.tell.help.f':
    'Un e-mail sans motif ni nom de fonds. Elle peut refaire une demande depuis la page du fonds.',
  'bo.rel.close.tell.help.m':
    'Un e-mail sans motif ni nom de fonds. Il peut refaire une demande depuis la page du fonds.',
  'bo.rel.close.tell.help.any.f':
    'Un e-mail sans motif ni nom de fonds. Elle peut refaire une demande depuis son espace.',
  'bo.rel.close.tell.help.any.m':
    'Un e-mail sans motif ni nom de fonds. Il peut refaire une demande depuis son espace.',
  'bo.rel.close.missing': 'Il manque le motif.',
  'bo.rel.close.keep': 'Garder la demande',
  // Outcomes
  'bo.done.relation.closed': 'Demande close sans suite. La tâche est fermée.',
  'bo.error.invalid.reason.required': 'Il manque le motif.',
  'bo.error.invalid.adviserFirmId.required': 'Il manque le cabinet.',
  'bo.error.invalid.adviserUserId.required': 'Il manque le conseiller.',
  'bo.error.invalid.message.required': 'Il manque le message.',
  'bo.error.invalid.adviserFirmId.declined':
    'La cliente a déjà refusé ce cabinet. Proposez-en un autre.',
  'bo.error.invalid.message.holds_an_amount':
    'Le message cite un montant. Un e-mail n’en cite jamais\u00a0: retirez-le.',
  'bo.error.invalid.message.names_a_fund':
    'Le message nomme un fonds. Un e-mail n’en nomme jamais\u00a0: retirez-le.',
  'bo.error.invalid.message.holds_a_holding':
    'Le message cite un nombre de parts. Un e-mail n’en cite jamais\u00a0: retirez-le.',
  'bo.error.conflict.gate.has_adviser':
    'La cliente a déjà accepté un cabinet. Cette demande est close.',
  // D3 v99: the declined, closed and no-firm states of BO-25-relation
  'bo.rel.prepare.f':
    'Le conseiller et le message à la cliente se préparent une fois le cabinet choisi.',
  'bo.rel.prepare.m':
    'Le conseiller et le message au client se préparent une fois le cabinet choisi.',
  'bo.rel.prepare.again.f':
    'Le conseiller et le message à la cliente se préparent une fois le cabinet choisi, comme pour la première proposition.',
  'bo.rel.prepare.again.m':
    'Le conseiller et le message au client se préparent une fois le cabinet choisi, comme pour la première proposition.',
  'bo.rel.propose.again': 'Proposer un autre conseiller',
  'bo.rel.firm.declined.f':
    'Proposé le {{proposed}}, invitation refusée par la cliente le {{declined}}',
  'bo.rel.firm.declined.m':
    'Proposé le {{proposed}}, invitation refusée par le client le {{declined}}',
  'bo.rel.declined.title.f': 'Invitation refusée par la cliente',
  'bo.rel.declined.title.m': 'Invitation refusée par le client',
  'bo.rel.declined.text':
    'Le {{date}}, {{name}} a refusé l’invitation de {{adviser}}, {{firm}}. La demande vous revient\u00a0: proposez un autre cabinet, ou utilisez «\u00a0Clore sans suite\u00a0».',
  'bo.rel.tl.declined.meta.f': 'Le {{date}}, par la cliente, depuis son espace',
  'bo.rel.tl.declined.meta.m': 'Le {{date}}, par le client, depuis son espace',
  'bo.rel.tl.again': 'Proposer un autre conseiller',
  'bo.rel.tl.again.meta': 'À\u00a0vous depuis le {{date}}',
  'bo.rel.tl.again.meta.team': 'Au commercial depuis le {{date}}',
  'bo.rel.tl.closed.meta': 'Le {{date}} à {{time}}, par {{name}} {{reason}}',
  'bo.rel.closed.on': 'Close le',
  // D3 v173 `BO-25-relation-acceptee` (#708): she accepted, what changes for her.
  'bo.rel.accepted.title.f': 'Acceptée par la cliente',
  'bo.rel.accepted.title.m': 'Accepté par le client',
  'bo.rel.accepted.text.f':
    '{{name}} a accepté l’invitation de {{adviser}} le {{date}}. Elle est cliente {{of}} depuis cette date. La demande est terminée\u00a0: rien à faire ici.',
  'bo.rel.accepted.text.m':
    '{{name}} a accepté l’invitation de {{adviser}} le {{date}}. Il est client {{of}} depuis cette date. La demande est terminée\u00a0: rien à faire ici.',
  'bo.rel.client.since.f': 'Cliente {{of}} depuis le {{date}}',
  'bo.rel.client.since.m': 'Client {{of}} depuis le {{date}}',
  'bo.rel.adviser.of.f': 'Sa conseillère',
  'bo.rel.adviser.of.m': 'Son conseiller',
  'bo.rel.accepted.on': 'Acceptée le',
  'bo.rel.accepted.by.f': 'À {{time}}, par la cliente',
  'bo.rel.accepted.by.m': 'À {{time}}, par le client',
  'bo.rel.change.title.f': 'Ce qui change pour la cliente',
  'bo.rel.change.title.m': 'Ce qui change pour le client',
  'bo.rel.change.since': 'Depuis le {{date}}',
  'bo.rel.change.channel': 'Canal',
  'bo.rel.change.channel.now.f': 'Conseillée',
  'bo.rel.change.channel.now.m': 'Conseillé',
  'bo.rel.change.channel.before.f': 'Directe jusqu’au {{date}}',
  'bo.rel.change.channel.before.m': 'Direct jusqu’au {{date}}',
  'bo.rel.change.adviser.f': 'Conseillère',
  'bo.rel.change.adviser.m': 'Conseiller',
  'bo.rel.change.adviser.name': '{{adviser}}, {{firm}}',
  'bo.rel.change.follows.f':
    'Elle suit son dossier et peut lui proposer des souscriptions depuis son portail',
  'bo.rel.change.follows.m':
    'Il suit son dossier et peut lui proposer des souscriptions depuis son portail',
  'bo.rel.change.follows':
    'Le cabinet suit son dossier et peut lui proposer des souscriptions depuis son portail',
  'bo.rel.change.follows.class': '{{follows}}, dont la part\u00a0{{code}} {{of}}',
  'bo.rel.change.direct.one': 'Souscription en direct',
  'bo.rel.change.direct.many': 'Souscriptions en direct',
  'bo.rel.change.direct.keep.one.f':
    'Reste «\u00a0Souscrite en direct\u00a0», sans rétrocession au cabinet. Le cabinet ne la voit que si la cliente choisit de la lui montrer, dans son espace.',
  'bo.rel.change.direct.keep.one.m':
    'Reste «\u00a0Souscrite en direct\u00a0», sans rétrocession au cabinet. Le cabinet ne la voit que si le client choisit de la lui montrer, dans son espace.',
  'bo.rel.change.direct.keep.many.f':
    'Restent «\u00a0Souscrites en direct\u00a0», sans rétrocession au cabinet. Le cabinet ne les voit que si la cliente choisit de les lui montrer, dans son espace.',
  'bo.rel.change.direct.keep.many.m':
    'Restent «\u00a0Souscrites en direct\u00a0», sans rétrocession au cabinet. Le cabinet ne les voit que si le client choisit de les lui montrer, dans son espace.',
  'bo.rel.change.record': 'Voir sa fiche',
  'bo.rel.tl.accepted.on': 'Acceptée le {{date}}',
  'bo.rel.tl.accepted.meta.f': 'À {{time}}, par la cliente. Elle devient cliente {{of}}',
  'bo.rel.tl.accepted.meta.m': 'À {{time}}, par le client. Il devient client {{of}}',
  'bo.rel.closure': 'Clôture',
  'bo.rel.readonly': 'Lecture seule',
  'bo.rel.closure.reason': 'Motif',
  'bo.rel.closure.hidden.f': 'La cliente ne le voit pas.',
  'bo.rel.closure.hidden.m': 'Le client ne le voit pas.',
  'bo.rel.closure.note': 'Précision',
  'bo.rel.closure.note.by': 'Pour les collègues. Saisie par {{name}}',
  'bo.rel.closure.told.f': 'Cliente prévenue',
  'bo.rel.closure.told.m': 'Client prévenu',
  'bo.rel.closure.told.yes': 'Oui, par e-mail le {{date}} à {{time}}',
  'bo.rel.closure.told.no': 'Non',
  'bo.rel.closure.final.f':
    'Une demande close ne se rouvre pas\u00a0: elle reste dans l’historique de la cliente. Si elle en fait une nouvelle, celle-ci arrive comme une nouvelle tâche.',
  'bo.rel.closure.final.m':
    'Une demande close ne se rouvre pas\u00a0: elle reste dans l’historique du client. S’il en fait une nouvelle, celle-ci arrive comme une nouvelle tâche.',
  'bo.rel.nofirm.title': 'Aucun cabinet ne propose cette part',
  'bo.rel.nofirm.title.any': 'Aucun cabinet partenaire en vigueur',
  'bo.rel.nofirm.text':
    'Aucune convention en vigueur n’ouvre {{fund}}, part\u00a0{{code}}. Un cabinet apparaît ici dès que la part est ajoutée à sa convention.',
  'bo.rel.nofirm.text.any':
    'Aucune convention de distribution n’est en vigueur aujourd’hui. Un cabinet apparaît ici dès que la sienne entre en vigueur.',
  'bo.rel.nofirm.note.f':
    'Si aucun cabinet ne l’ouvre avant l’échéance, utilisez «\u00a0Clore sans suite\u00a0» avec le motif «\u00a0Aucun cabinet partenaire ne propose ce fonds\u00a0». La cliente peut être prévenue.',
  'bo.rel.nofirm.note.m':
    'Si aucun cabinet ne l’ouvre avant l’échéance, utilisez «\u00a0Clore sans suite\u00a0» avec le motif «\u00a0Aucun cabinet partenaire ne propose ce fonds\u00a0». Le client peut être prévenu.',
  'bo.rel.nofirm.note.any.f':
    'Si aucune convention n’entre en vigueur avant l’échéance, utilisez «\u00a0Clore sans suite\u00a0» avec le motif «\u00a0Aucun cabinet partenaire disponible\u00a0». La cliente peut être prévenue.',
  'bo.rel.nofirm.note.any.m':
    'Si aucune convention n’entre en vigueur avant l’échéance, utilisez «\u00a0Clore sans suite\u00a0» avec le motif «\u00a0Aucun cabinet partenaire disponible\u00a0». Le client peut être prévenu.',
} as const

export const relationsEn: Record<keyof typeof relationsFr, string> = {
  'bo.task.adviser_request': 'Propose an adviser',
  'bo.rel.subject': 'Request to meet an adviser',
  'bo.rel.subject.direct': 'Direct, no adviser',
  'bo.rel.subject.adviser': 'From “My adviser”, no fund',
  'bo.rel.legend.title': 'Propose an adviser.',
  'bo.rel.legend':
    'A direct client asked to meet a partner adviser, from the page of a fund subscribed through an adviser or from “My adviser” in their space. The subject says from where. The task goes to the sales role.',
  'bo.rel.of': '{{name}}',
  'bo.rel.of.vowel': '{{name}}',
  'bo.rel.of.the': '{{name}}',
  'bo.rel.back': 'Work queue',
  'bo.rel.title': 'Introduction to an adviser',
  'bo.rel.unavailable': 'This request is not available at the moment.',
  'bo.rel.status.requested': 'Requested',
  'bo.rel.status.proposed': 'Adviser proposed',
  'bo.rel.status.invited': 'Invitation sent',
  'bo.rel.status.accepted': 'Accepted',
  'bo.rel.status.declined': 'Invitation declined',
  'bo.rel.status.closed': 'Closed with no follow-up',
  'bo.rel.client.f': 'Client',
  'bo.rel.client.m': 'Client',
  'bo.rel.client.direct.f': 'Direct client, no adviser',
  'bo.rel.client.direct.m': 'Direct client, no adviser',
  'bo.rel.fund': 'Fund viewed',
  'bo.rel.fund.class': 'Class {{code}}. Subscribed through an adviser',
  'bo.rel.requested': 'Requested on',
  'bo.rel.requested.from': 'At {{time}}, from the fund’s page',
  'bo.rel.requested.at': 'At {{time}}',
  'bo.rel.from': 'Asked from',
  'bo.rel.from.adviser': '“My adviser”',
  'bo.rel.from.adviser.space': 'The client’s space, no fund',
  'bo.rel.due': 'Due date',
  'bo.rel.due.from': 'From the settings',
  'bo.rel.proposed.adviser': 'Adviser proposed',
  'bo.rel.proposed.firm': '{{firm}}, {{city}}',
  'bo.rel.proposed.on': 'Proposed on',
  'bo.rel.proposed.by': 'At {{time}}, by {{name}}',
  'bo.rel.propose': 'Propose an adviser',
  'bo.rel.firm': 'Partner firm',
  'bo.rel.firm.help':
    'The firms whose agreement in force opens {{fund}}, class {{code}}. None is chosen by default.',
  'bo.rel.firm.help.any':
    'The request names no fund: every firm whose agreement is in force, whatever the classes it opens. In alphabetical order. None is chosen by default.',
  'bo.rel.firm.any.note':
    'With no fund viewed, nothing narrows the choice. What each firm offers is in its agreement, from {{link}}.',
  'bo.rel.firm.any.link': 'Partners',
  'bo.rel.firm.desc': '{{city}} · {{n}} clients',
  'bo.rel.firm.desc.one': '{{city}} · 1 client',
  'bo.rel.firm.since': 'Agreement in force since {{date}}',
  'bo.rel.firm.adviser.m': 'Adviser: {{name}}',
  'bo.rel.firm.adviser.f': 'Adviser: {{name}}',
  'bo.rel.firm.advisers': 'Advisers: {{names}}',
  'bo.rel.adviser': 'Adviser',
  'bo.rel.adviser.choose': 'Choose an adviser',
  'bo.rel.adviser.help': 'The advisers of {{of}}. None is chosen for you.',
  'bo.rel.message.label.f': 'Message to the client',
  'bo.rel.message.label.m': 'Message to the client',
  'bo.rel.message.help.wait':
    'The template fills in once the adviser is chosen, and stays editable. The e-mail names no amount and no fund.',
  'bo.rel.message.help': 'Template text, editable. The e-mail names no amount and no fund.',
  'bo.rel.message.f':
    'Dear {{first}},\n\nYou asked to meet a wealth adviser. We propose {{adviser}}, of {{firm}}. {{writes}} in the coming days.\n\nNothing commits you: you may reply to us if you would prefer another adviser.',
  'bo.rel.message.m':
    'Dear {{first}},\n\nYou asked to meet a wealth adviser. We propose {{adviser}}, of {{firm}}. {{writes}} in the coming days.\n\nNothing commits you: you may reply to us if you would prefer another adviser.',
  'bo.rel.message.city': '{{of}}, in {{city}}',
  'bo.rel.message.writes.f': 'She will write to you',
  'bo.rel.message.writes.m': 'He will write to you',
  'bo.rel.message.writes': 'The firm will write to you',
  'bo.rel.submit': 'Propose this adviser',
  'bo.rel.cancel': 'Cancel',
  'bo.rel.missing.firm': 'Choose a firm.',
  'bo.rel.missing.adviser': 'Choose an adviser.',
  'bo.rel.missing.message': 'The message is missing.',
  'bo.rel.side': 'The request and what happens next',
  'bo.rel.side.follow': 'Follow-up of the request',
  'bo.rel.request': 'The request',
  'bo.rel.read.f': 'What the client read',
  'bo.rel.read.m': 'What the client read',
  'bo.rel.read.text':
    '“Request sent. Our team will write to you at {{email}} to propose an adviser. Nothing commits you.”',
  'bo.rel.read.text.masked':
    '“Request sent. Our team will write to you at your e-mail address to propose an adviser. Nothing commits you.”',
  'bo.rel.email': 'E-mail address',
  'bo.rel.subs': 'Subscriptions',
  'bo.rel.subs.none': 'None in progress',
  'bo.rel.subs.one': '1 in progress, direct',
  'bo.rel.subs.many': '{{n}} in progress, direct',
  'bo.rel.subs.line': '{{reference}}, {{fund}}, class {{code}}, {{amount}}',
  'bo.rel.history': 'History',
  'bo.rel.history.link': 'Record of {{of}}',
  'bo.rel.when': 'When you propose',
  'bo.rel.when.mail.f':
    'The client receives your message by e-mail, with the name of the adviser and of the firm.',
  'bo.rel.when.mail.m':
    'The client receives your message by e-mail, with the name of the adviser and of the firm.',
  'bo.rel.when.firm.f':
    'The firm is told, with the client’s name and e-mail address. It writes to her, then its adviser invites her to their space.',
  'bo.rel.when.firm.m':
    'The firm is told, with the client’s name and e-mail address. It writes to him, then its adviser invites him to their space.',
  'bo.rel.when.task.f': 'The task closes. The request stays in the client’s history.',
  'bo.rel.when.task.m': 'The task closes. The request stays in the client’s history.',
  'bo.rel.when.close.f':
    'With no firm to propose, or if the client no longer answers, “Close with no follow-up” closes the task with a reason.',
  'bo.rel.when.close.m':
    'With no firm to propose, or if the client no longer answers, “Close with no follow-up” closes the task with a reason.',
  'bo.rel.when.client.f':
    'The client becomes a client of the firm when she accepts the invitation, not before.',
  'bo.rel.when.client.m':
    'The client becomes a client of the firm when he accepts the invitation, not before.',
  'bo.rel.proposed.title': 'Adviser proposed',
  'bo.rel.proposed.text.f':
    '{{name}} received the e-mail below. {{firm}} is told, with the client’s name and e-mail address. The task is closed.',
  'bo.rel.proposed.text.m':
    '{{name}} received the e-mail below. {{firm}} is told, with the client’s name and e-mail address. The task is closed.',
  'bo.rel.sent.f': 'E-mail sent to the client',
  'bo.rel.sent.m': 'E-mail sent to the client',
  'bo.rel.sent.at': 'On {{date}} at {{time}}',
  'bo.rel.sent.to': 'To',
  'bo.rel.sent.subject': 'Subject',
  'bo.rel.sent.message': 'Message',
  'bo.rel.follow': 'Follow-up',
  'bo.rel.tl.requested': 'Requested',
  'bo.rel.tl.taken': 'Taken',
  'bo.rel.tl.proposed': 'Adviser proposed',
  'bo.rel.tl.invited.f': 'Invited by the adviser',
  'bo.rel.tl.invited.m': 'Invited by the adviser',
  'bo.rel.tl.accepted': 'Invitation accepted',
  'bo.rel.tl.declined': 'Invitation declined',
  'bo.rel.tl.closed': 'Closed with no follow-up',
  'bo.rel.tl.at': 'On {{date}} at {{time}}',
  'bo.rel.tl.at.by': 'On {{date}} at {{time}}, by {{name}}',
  'bo.rel.tl.requested.meta.f': 'On {{date}} at {{time}}, by the client, from the page of {{of}}',
  'bo.rel.tl.requested.meta.m': 'On {{date}} at {{time}}, by the client, from the page of {{of}}',
  'bo.rel.tl.requested.adviser.f':
    'On {{date}} at {{time}}, by the client, from “My adviser”, no fund',
  'bo.rel.tl.requested.adviser.m':
    'On {{date}} at {{time}}, by the client, from “My adviser”, no fund',
  'bo.rel.tl.proposed.meta': 'On {{date}} at {{time}}. {{adviser}}, {{firm}}',
  'bo.rel.tl.next.invited.f': 'When she accepts the invitation, she becomes a client of the firm',
  'bo.rel.tl.next.invited.m': 'When he accepts the invitation, he becomes a client of the firm',
  'bo.rel.tl.next.accepted.f': 'When she accepts, she becomes a client of the firm',
  'bo.rel.tl.next.accepted.m': 'When he accepts, he becomes a client of the firm',
  'bo.rel.close': 'Close with no follow-up',
  'bo.rel.partners': 'See the partner firms',
  'bo.rel.close.lead':
    'Request to meet an adviser from {{of}}, of {{date}}. No adviser is proposed to the client.',
  'bo.rel.close.reason': 'Reason',
  'bo.rel.close.reason.choose': 'Choose a reason',
  'bo.rel.close.reason.unreachable.f': 'Client unreachable',
  'bo.rel.close.reason.unreachable.m': 'Client unreachable',
  'bo.rel.close.reason.no_longer_wanted.f': 'The client no longer wants an adviser',
  'bo.rel.close.reason.no_longer_wanted.m': 'The client no longer wants an adviser',
  'bo.rel.close.reason.no_partner_offers_fund': 'No partner firm offers this fund',
  'bo.rel.close.reason.no_partner_offers_fund.any': 'No partner firm available',
  'bo.rel.close.reason.duplicate': 'Duplicate request',
  'bo.rel.close.reason.other': 'Another reason',
  'bo.rel.close.reason.help.f':
    'Required. It stays in the client’s history, which she does not see.',
  'bo.rel.close.reason.help.m':
    'Required. It stays in the client’s history, which he does not see.',
  'bo.rel.close.note': 'Detail',
  'bo.rel.close.note.help': 'For your colleagues: what you tried, and when.',
  'bo.rel.close.tell.f': 'Write to the client that her request is closed',
  'bo.rel.close.tell.m': 'Write to the client that his request is closed',
  'bo.rel.close.tell.help.f':
    'An e-mail with no reason and no fund name. She may ask again from the fund’s page.',
  'bo.rel.close.tell.help.m':
    'An e-mail with no reason and no fund name. He may ask again from the fund’s page.',
  'bo.rel.close.tell.help.any.f':
    'An e-mail with no reason and no fund name. She may ask again from her space.',
  'bo.rel.close.tell.help.any.m':
    'An e-mail with no reason and no fund name. He may ask again from his space.',
  'bo.rel.close.missing': 'The reason is missing.',
  'bo.rel.close.keep': 'Keep the request',
  'bo.done.relation.closed': 'Request closed with no follow-up. The task is closed.',
  'bo.error.invalid.reason.required': 'The reason is missing.',
  'bo.error.invalid.adviserFirmId.required': 'The firm is missing.',
  'bo.error.invalid.adviserUserId.required': 'The adviser is missing.',
  'bo.error.invalid.message.required': 'The message is missing.',
  'bo.error.invalid.adviserFirmId.declined':
    'The client has already declined this firm. Propose another one.',
  'bo.error.invalid.message.holds_an_amount':
    'The message mentions an amount. An e-mail never does: remove it.',
  'bo.error.invalid.message.names_a_fund':
    'The message names a fund. An e-mail never does: remove it.',
  'bo.error.invalid.message.holds_a_holding':
    'The message mentions a number of units. An e-mail never does: remove it.',
  'bo.error.conflict.gate.has_adviser':
    'The client has already accepted a firm. This request is closed.',
  'bo.rel.prepare.f':
    'The adviser and the message to the client are prepared once the firm is chosen.',
  'bo.rel.prepare.m':
    'The adviser and the message to the client are prepared once the firm is chosen.',
  'bo.rel.prepare.again.f':
    'The adviser and the message to the client are prepared once the firm is chosen, as for the first proposal.',
  'bo.rel.prepare.again.m':
    'The adviser and the message to the client are prepared once the firm is chosen, as for the first proposal.',
  'bo.rel.propose.again': 'Propose another adviser',
  'bo.rel.firm.declined.f':
    'Proposed on {{proposed}}, invitation declined by the client on {{declined}}',
  'bo.rel.firm.declined.m':
    'Proposed on {{proposed}}, invitation declined by the client on {{declined}}',
  'bo.rel.declined.title.f': 'Invitation declined by the client',
  'bo.rel.declined.title.m': 'Invitation declined by the client',
  'bo.rel.declined.text':
    'On {{date}}, {{name}} declined the invitation of {{adviser}}, {{firm}}. The request comes back to you: propose another firm, or use “Close with no follow-up”.',
  'bo.rel.tl.declined.meta.f': 'On {{date}}, by the client, from her space',
  'bo.rel.tl.declined.meta.m': 'On {{date}}, by the client, from his space',
  'bo.rel.tl.again': 'Propose another adviser',
  'bo.rel.tl.again.meta': 'Yours since {{date}}',
  'bo.rel.tl.again.meta.team': 'With sales since {{date}}',
  'bo.rel.tl.closed.meta': 'On {{date}} at {{time}}, by {{name}} {{reason}}',
  'bo.rel.closed.on': 'Closed on',
  'bo.rel.accepted.title.f': 'Accepted by the client',
  'bo.rel.accepted.title.m': 'Accepted by the client',
  'bo.rel.accepted.text.f':
    '{{name}} accepted {{adviser}}’s invitation on {{date}}. She has been a client of {{of}} since that day. The request is over: nothing to do here.',
  'bo.rel.accepted.text.m':
    '{{name}} accepted {{adviser}}’s invitation on {{date}}. He has been a client of {{of}} since that day. The request is over: nothing to do here.',
  'bo.rel.client.since.f': 'Client of {{of}} since {{date}}',
  'bo.rel.client.since.m': 'Client of {{of}} since {{date}}',
  'bo.rel.adviser.of.f': 'Adviser',
  'bo.rel.adviser.of.m': 'Adviser',
  'bo.rel.accepted.on': 'Accepted on',
  'bo.rel.accepted.by.f': 'At {{time}}, by the client',
  'bo.rel.accepted.by.m': 'At {{time}}, by the client',
  'bo.rel.change.title.f': 'What changes for the client',
  'bo.rel.change.title.m': 'What changes for the client',
  'bo.rel.change.since': 'Since {{date}}',
  'bo.rel.change.channel': 'Channel',
  'bo.rel.change.channel.now.f': 'Advised',
  'bo.rel.change.channel.now.m': 'Advised',
  'bo.rel.change.channel.before.f': 'Direct until {{date}}',
  'bo.rel.change.channel.before.m': 'Direct until {{date}}',
  'bo.rel.change.adviser.f': 'Adviser',
  'bo.rel.change.adviser.m': 'Adviser',
  'bo.rel.change.adviser.name': '{{adviser}}, {{firm}}',
  'bo.rel.change.follows.f':
    'She follows the client’s file and may offer subscriptions from her portal',
  'bo.rel.change.follows.m':
    'He follows the client’s file and may offer subscriptions from his portal',
  'bo.rel.change.follows':
    'The firm follows the client’s file and may offer subscriptions from its portal',
  'bo.rel.change.follows.class': '{{follows}}, among them class\u00a0{{code}} of {{of}}',
  'bo.rel.change.direct.one': 'Direct subscription',
  'bo.rel.change.direct.many': 'Direct subscriptions',
  'bo.rel.change.direct.keep.one.f':
    'Stays « Subscribed directly », with no retrocession to the firm. The firm sees it only if the client chooses to show it, from her space.',
  'bo.rel.change.direct.keep.one.m':
    'Stays « Subscribed directly », with no retrocession to the firm. The firm sees it only if the client chooses to show it, from his space.',
  'bo.rel.change.direct.keep.many.f':
    'Stay « Subscribed directly », with no retrocession to the firm. The firm sees them only if the client chooses to show them, from her space.',
  'bo.rel.change.direct.keep.many.m':
    'Stay « Subscribed directly », with no retrocession to the firm. The firm sees them only if the client chooses to show them, from his space.',
  'bo.rel.change.record': 'See the client’s record',
  'bo.rel.tl.accepted.on': 'Accepted on {{date}}',
  'bo.rel.tl.accepted.meta.f': 'At {{time}}, by the client. She becomes a client of {{of}}',
  'bo.rel.tl.accepted.meta.m': 'At {{time}}, by the client. He becomes a client of {{of}}',
  'bo.rel.closure': 'Closure',
  'bo.rel.readonly': 'Read only',
  'bo.rel.closure.reason': 'Reason',
  'bo.rel.closure.hidden.f': 'The client does not see it.',
  'bo.rel.closure.hidden.m': 'The client does not see it.',
  'bo.rel.closure.note': 'Detail',
  'bo.rel.closure.note.by': 'For colleagues. Entered by {{name}}',
  'bo.rel.closure.told.f': 'Client told',
  'bo.rel.closure.told.m': 'Client told',
  'bo.rel.closure.told.yes': 'Yes, by e-mail on {{date}} at {{time}}',
  'bo.rel.closure.told.no': 'No',
  'bo.rel.closure.final.f':
    'A closed request is not reopened: it stays in the client’s history. If she makes a new one, it arrives as a new task.',
  'bo.rel.closure.final.m':
    'A closed request is not reopened: it stays in the client’s history. If he makes a new one, it arrives as a new task.',
  'bo.rel.nofirm.title': 'No firm offers this class',
  'bo.rel.nofirm.title.any': 'No partner firm in force',
  'bo.rel.nofirm.text':
    'No agreement in force opens {{fund}}, class\u00a0{{code}}. A firm appears here as soon as the class is added to its agreement.',
  'bo.rel.nofirm.text.any':
    'No distribution agreement is in force today. A firm appears here as soon as its own comes into force.',
  'bo.rel.nofirm.note.f':
    'If no firm opens it before the due date, use “Close with no follow-up” with the reason “No partner firm offers this fund”. The client may be told.',
  'bo.rel.nofirm.note.m':
    'If no firm opens it before the due date, use “Close with no follow-up” with the reason “No partner firm offers this fund”. The client may be told.',
  'bo.rel.nofirm.note.any.f':
    'If no agreement comes into force before the due date, use “Close with no follow-up” with the reason “No partner firm available”. The client may be told.',
  'bo.rel.nofirm.note.any.m':
    'If no agreement comes into force before the due date, use “Close with no follow-up” with the reason “No partner firm available”. The client may be told.',
}

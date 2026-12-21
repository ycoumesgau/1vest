// INV-65's legal representative with no access, invited by the form's send (#1152): D1 (suite)
// v50 `FiscaliteEnvoiEtats` (1 b, 1 d, 2, 3 a, 3 b) and v51 `FiscaliteInvitation` (1 to 4), the
// line of the form, the foot, « Modifier » in review, and the page the link opens. Texts as the
// frames write them; a value in braces is filled by the screen.
export const investorEntityTaxInviteFr = {
  // « de Hugues Montclar », « d’Aurélie Montclar »: French elides « de » before a vowel.
  'inv.et.of.de': 'de {{name}}',
  'inv.et.of.d': 'd’{{name}}',
  // The choice card's state of her powers (v51 1 and 2).
  'inv.et.powers.in_review': 'pouvoirs en vérification par 1vest',
  'inv.et.powers.to_correct': 'pouvoirs à corriger',
  'inv.et.powers.validated': 'pouvoirs validés, pas encore d’accès à l’espace',
  'inv.et.invite.send': 'Inviter {{name}} et envoyer pour signature',
  'inv.et.invite.review':
    '{{name}} n’a pas encore d’accès à l’espace. Avant de l’inviter à signer, 1vest vérifie ses pouvoirs de représentant légal, dans Détention et contrôle. Une fois validés, ce bouton s’ouvre ici.',
  'inv.et.invite.review.other':
    '{{name}} n’a pas encore d’accès à l’espace. Avant de l’inviter à signer, 1vest vérifie ses pouvoirs de représentant légal, dans Détention et contrôle. Une fois validés, ce bouton s’ouvre ici ; {{other}}, qui a déjà un accès, peut signer sans attendre.',
  'inv.et.invite.correct':
    '1vest n’a pas validé les pouvoirs {{ofName}} : le lien de représentant légal est à corriger dans Détention et contrôle.',
  'inv.et.invite.correct.other':
    '1vest n’a pas validé les pouvoirs {{ofName}} : le lien de représentant légal est à corriger dans Détention et contrôle. Vous pouvez aussi choisir {{other}}.',
  'inv.et.invite.email': 'Adresse e-mail {{ofName}}',
  'inv.et.invite.email.help':
    'Pour l’invitation. Démonstration : l’invitation part seulement vers la boîte de démo, avec un nom après « + ».',
  'inv.et.invite.email.invalid':
    'Saisissez une adresse e-mail complète, par exemple nom@domaine.fr.',
  'inv.et.invite.email.required': 'Saisissez l’adresse e-mail {{ofName}}.',
  // The investor space's words (D1 (suite) v54 1 b), with « Utiliser … » under the help.
  'inv.et.invite.email.outside':
    'Cette adresse est hors de la boîte de démo : l’invitation et le formulaire ne sont pas partis.',
  'inv.et.invite.email.use': 'Utiliser {{address}}',
  // An address already another person's or an account's (needs-design #1158).
  'inv.et.invite.email.taken': 'Cette adresse est déjà utilisée. Saisissez l’adresse {{ofName}}.',
  // BO-34 rule 2: an address on file is the only one, a line with no field (D1 (suite) v54 2).
  'inv.et.invite.email.own': 'L’invitation part à l’adresse {{ofName}} déjà connue : {{email}}.',
  'inv.et.invite.ready':
    'Toutes les réponses sont données et 1vest a validé les pouvoirs {{ofName}}. L’invitation part avec le formulaire : son lien vaut 14 jours et mène droit au formulaire. Cet accès lui donne le rôle de signataire sur cette entité : préparer son dossier et signer.',
  'inv.et.invite.toast': 'Invitation et formulaire envoyés à {{name}}.',
  'inv.et.invite.sent': 'Invitation envoyée, en attente de signature',
  'inv.et.invite.sent.line':
    'Invitation et formulaire envoyés le {{date}} à {{time}} à {{email}}. Le lien vaut jusqu’au {{until}}.',
  'inv.et.invite.sent.note':
    '« Annuler l’envoi » retire aussi l’invitation : son lien ne fonctionne plus. Changer une réponse de la section annule l’envoi et l’invitation ; le formulaire repart avec une nouvelle invitation une fois les réponses données.',
  'inv.et.invite.opened':
    'Envoyé à {{name}} le {{date}} à {{time}}. Accès ouvert le {{openedDate}} à {{openedTime}}.',
  'inv.et.invite.expired': 'Invitation expirée',
  'inv.et.invite.expired.line':
    'Le lien envoyé le {{date}} a expiré le {{until}}, sans signature. Le formulaire n’a pas changé.',
  'inv.et.invite.resend': 'Renvoyer l’invitation',
  // The foot while the form waits ((suite) v50 2, v51 1 to 3).
  'inv.et.bar.to_send': 'Le formulaire est à envoyer pour signature',
  'inv.et.bar.to_send.next': 'le formulaire à signer',
  'inv.et.bar.powers': 'Le formulaire attend la validation des pouvoirs {{ofName}}',
  'inv.et.bar.powers.correct': 'Le formulaire attend des pouvoirs validés {{ofName}}',
  'inv.et.bar.waiting': 'Le formulaire attend la signature {{ofName}}',
  'inv.et.bar.expired': 'L’invitation {{ofName}} a expiré',
  'inv.et.bar.signed': 'Toutes les réponses sont données et le formulaire est signé',
  // « Modifier » in review ((suite) v50 3 a and 3 b).
  'inv.et.editing.title': 'Section en cours de modification',
  'inv.et.editing.body':
    'Envoyée pour revue le {{date}}, elle repart en revue quand vous la renvoyez. Tant qu’aucune réponse ne change, rien ne part : quitter la page la laisse en revue, avec le formulaire signé.',
  'inv.et.editing.changed':
    'Envoyée pour revue le {{date}}. Une réponse a changé : le formulaire signé n’est plus valable. Envoyez-le de nouveau pour signature, puis renvoyez la section.',
  'inv.et.editing.bar': 'Aucune réponse changée : la section reste en revue',
  'inv.et.resend': 'Renvoyer pour revue',
  'inv.et.form.signed.editing':
    'Une réponse changée rouvre le formulaire : il est à signer de nouveau.',
  'inv.et.form.resign': 'À signer de nouveau',
  'inv.et.form.resign.line':
    'Une réponse a changé le {{date}}. Le formulaire signé le {{signed}} reste dans l’historique de la section, sans valeur.',
  // The page the link opens (v51 4).
  'inv.sig.title': 'Une signature vous est demandée',
  'inv.sig.lead':
    '{{inviter}}, de votre équipe, vous demande de signer l’auto-certification fiscale de {{entity}}, comme représentant légal.',
  'inv.sig.steps': 'Ce que vous allez faire',
  'inv.sig.step.code': 'Confirmer qu’il s’agit bien de vous, avec un code reçu par e-mail.',
  'inv.sig.step.read': 'Lire le formulaire.',
  'inv.sig.step.sign': 'Le signer, avec un nouveau code.',
  'inv.sig.go': 'Recevoir mon code',
  'inv.sig.go.note':
    'Le code part à {{email}}, l’adresse de l’invitation. Ce lien fonctionne sans compte et vaut jusqu’au {{date}}.',
  'inv.sig.side.title': 'Ce que vous signez',
  'inv.sig.side.document': 'Document',
  'inv.sig.side.entity': 'Entité',
  'inv.sig.side.by': 'Préparé par',
  'inv.sig.side.by.value': '{{inviter}}, d’après les réponses de l’entité',
  'inv.sig.side.note':
    'Votre accès vous donne le rôle de signataire sur cette entité : préparer son dossier et signer.',
  'inv.sig.code.lead':
    'Un e-mail vient de vous être envoyé. Il contient un code et un lien : les deux ouvrent le formulaire à signer.',
  'inv.sig.taken.title': 'Votre accès est déjà ouvert',
  'inv.sig.taken.body':
    'Ce lien a déjà servi. Connectez-vous avec votre adresse e-mail : un code vous y est envoyé, et le formulaire à signer vous attend dans votre espace.',
  'inv.sig.signed.title': 'Ce lien ne fonctionne plus',
  'inv.sig.signed.body':
    'Ce lien a déjà servi. Connectez-vous avec votre adresse e-mail pour retrouver le formulaire et ce que vous avez signé.',
  'inv.sig.ended.title': 'Ce lien n’est plus valable',
  'inv.sig.ended.body':
    'Il a expiré, ou votre équipe a annulé la demande de signature. Pour en recevoir un nouveau, demandez-le à la personne qui prépare le dossier de votre entité, ou à qui gère votre équipe.',
  'inv.sig.signin': 'Se connecter',
  'inv.sig.account': 'Vous avez déjà un accès ? Connectez-vous avec votre adresse e-mail.',
  // The audit log's line when the typed address becomes hers.
  'bo.audit.action.person.email_for_invitation': 'Adresse e-mail enregistrée pour une invitation',
} as const

export const investorEntityTaxInviteEn: Record<keyof typeof investorEntityTaxInviteFr, string> = {
  'inv.et.of.de': 'of {{name}}',
  'inv.et.of.d': 'of {{name}}',
  'inv.et.powers.in_review': 'powers being checked by 1vest',
  'inv.et.powers.to_correct': 'powers to correct',
  'inv.et.powers.validated': 'powers validated, no access to the space yet',
  'inv.et.invite.send': 'Invite {{name}} and send for signature',
  'inv.et.invite.review':
    '{{name}} has no access to the space yet. Before inviting them to sign, 1vest checks their powers as legal representative, in Holding and control. Once validated, this button opens here.',
  'inv.et.invite.review.other':
    '{{name}} has no access to the space yet. Before inviting them to sign, 1vest checks their powers as legal representative, in Holding and control. Once validated, this button opens here; {{other}}, who already has access, can sign without waiting.',
  'inv.et.invite.correct':
    '1vest has not validated the powers {{ofName}}: the legal representative link is to correct in Holding and control.',
  'inv.et.invite.correct.other':
    '1vest has not validated the powers {{ofName}}: the legal representative link is to correct in Holding and control. You can also choose {{other}}.',
  'inv.et.invite.email': 'E-mail address {{ofName}}',
  'inv.et.invite.email.help':
    'For the invitation. Demonstration: the invitation only goes to the demo mailbox, with a name after “+”.',
  'inv.et.invite.email.invalid': 'Enter a complete e-mail address, for example name@domain.com.',
  'inv.et.invite.email.required': 'Enter the e-mail address {{ofName}}.',
  'inv.et.invite.email.outside':
    'This address is outside the demo mailbox: the invitation and the form were not sent.',
  'inv.et.invite.email.use': 'Use {{address}}',
  'inv.et.invite.email.taken': 'This address is already in use. Enter the address {{ofName}}.',
  'inv.et.invite.email.own': 'The invitation goes to {{name}}’s address already known: {{email}}.',
  'inv.et.invite.ready':
    'Every answer is given and 1vest has validated the powers {{ofName}}. The invitation goes with the form: its link is valid for 14 days and leads straight to the form. This access gives them the signatory role on this entity: preparing its file and signing.',
  'inv.et.invite.toast': 'Invitation and form sent to {{name}}.',
  'inv.et.invite.sent': 'Invitation sent, awaiting signature',
  'inv.et.invite.sent.line':
    'Invitation and form sent on {{date}} at {{time}} to {{email}}. The link is valid until {{until}}.',
  'inv.et.invite.sent.note':
    '“Cancel the sending” also withdraws the invitation: its link no longer works. Changing an answer of the section cancels the sending and the invitation; the form leaves again with a new invitation once the answers are given.',
  'inv.et.invite.opened':
    'Sent to {{name}} on {{date}} at {{time}}. Access opened on {{openedDate}} at {{openedTime}}.',
  'inv.et.invite.expired': 'Invitation expired',
  'inv.et.invite.expired.line':
    'The link sent on {{date}} expired on {{until}}, without signature. The form has not changed.',
  'inv.et.invite.resend': 'Resend the invitation',
  'inv.et.bar.to_send': 'The form is to send for signature',
  'inv.et.bar.to_send.next': 'the form to sign',
  'inv.et.bar.powers': 'The form awaits the validation of the powers {{ofName}}',
  'inv.et.bar.powers.correct': 'The form awaits validated powers {{ofName}}',
  'inv.et.bar.waiting': 'The form awaits the signature {{ofName}}',
  'inv.et.bar.expired': 'The invitation {{ofName}} has expired',
  'inv.et.bar.signed': 'Every answer is given and the form is signed',
  'inv.et.editing.title': 'Section being changed',
  'inv.et.editing.body':
    'Sent for review on {{date}}, it goes back to review when you send it again. As long as no answer changes, nothing leaves: leaving the page keeps it in review, with the signed form.',
  'inv.et.editing.changed':
    'Sent for review on {{date}}. An answer has changed: the signed form is no longer valid. Send it again for signature, then send the section again.',
  'inv.et.editing.bar': 'No answer changed: the section stays in review',
  'inv.et.resend': 'Send for review again',
  'inv.et.form.signed.editing': 'A changed answer reopens the form: it is to sign again.',
  'inv.et.form.resign': 'To sign again',
  'inv.et.form.resign.line':
    'An answer changed on {{date}}. The form signed on {{signed}} stays in the section’s history, without value.',
  'inv.sig.title': 'Your signature is requested',
  'inv.sig.lead':
    '{{inviter}}, of your team, asks you to sign the tax self-certification of {{entity}}, as legal representative.',
  'inv.sig.steps': 'What you will do',
  'inv.sig.step.code': 'Confirm that it is you, with a code received by e-mail.',
  'inv.sig.step.read': 'Read the form.',
  'inv.sig.step.sign': 'Sign it, with a new code.',
  'inv.sig.go': 'Get my code',
  'inv.sig.go.note':
    'The code goes to {{email}}, the invitation’s address. This link works without an account and is valid until {{date}}.',
  'inv.sig.side.title': 'What you sign',
  'inv.sig.side.document': 'Document',
  'inv.sig.side.entity': 'Entity',
  'inv.sig.side.by': 'Prepared by',
  'inv.sig.side.by.value': '{{inviter}}, from the entity’s answers',
  'inv.sig.side.note':
    'Your access gives you the signatory role on this entity: preparing its file and signing.',
  'inv.sig.code.lead':
    'An e-mail has just been sent to you. It holds a code and a link: both open the form to sign.',
  'inv.sig.taken.title': 'Your access is already open',
  'inv.sig.taken.body':
    'This link has already been used. Sign in with your e-mail address: a code is sent to it, and the form to sign awaits you in your space.',
  'inv.sig.signed.title': 'This link no longer works',
  'inv.sig.signed.body':
    'This link has already been used. Sign in with your e-mail address to find the form and what you signed.',
  'inv.sig.ended.title': 'This link is no longer valid',
  'inv.sig.ended.body':
    'It has expired, or your team cancelled the signature request. To receive a new one, ask the person preparing your entity’s file, or whoever manages your team.',
  'inv.sig.signin': 'Sign in',
  'inv.sig.account': 'Already have access? Sign in with your e-mail address.',
  'bo.audit.action.person.email_for_invitation': 'E-mail address recorded for an invitation',
}

// BO-41 « Pièces » (back office): a waiver the entity's team asked (D3 v210
// `BO-42-dispense-etats`, #1000), and a piece whose INV-66 section the client reviews (D3 v227
// `BO-41-piece-section-revue-etats`, #1192).

export const backofficeWaiverFr = {
  // #1000, 2: the piece asked in waiver, and its decision.
  'bo.waiver.asked.title': 'Aucune pièce : dispense demandée',
  'bo.waiver.asked.badge': 'Dispense demandée',
  'bo.waiver.asked.by': 'Demandée par',
  'bo.waiver.asked.who': '{{name}}, le {{date}} à {{time}}',
  'bo.waiver.asked.who.preparer':
    '{{name}}, préparateur de l’équipe de {{entity}}, le {{date}} à {{time}}',
  'bo.waiver.asked.reason': 'Motif de l’équipe',
  'bo.waiver.asked.reason.text': '« Non applicable ». {{reason}}',
  'bo.waiver.decision': 'Décision',
  'bo.waiver.task.one': '{{piece}} · dispense demandée par {{name}} le {{date}}',
  'bo.waiver.task.many': '{{n}} dispenses demandées',
  'bo.waiver.nofile': 'Aucun fichier',
  'bo.waiver.panel.message.short': 'Obligatoire, 2\u00a0000 caractères au plus.',
  'bo.piece.state.asked_again': 'Demandée',
  'bo.waiver.decision.lead':
    'Pas de pièce à accepter : l’équipe dit que cette pièce ne s’applique pas à l’entité.',
  'bo.waiver.give': 'Dispenser',
  'bo.waiver.refuse': 'Refuser la dispense',
  'bo.waiver.note':
    '« Dispenser » dispense la pièce, avec votre motif. « Refuser la dispense » la redemande à l’équipe, avec un message.',
  'bo.waiver.not_mine': 'La décision revient à la conformité.',
  // #1000, 3 and 4: the panels.
  'bo.waiver.panel.sub': '{{piece}}, {{entity}}',
  'bo.waiver.panel.request': 'Demande de l’équipe',
  'bo.waiver.panel.request.text': '{{name}}, le {{date}} : {{reason}}',
  'bo.waiver.panel.reason': 'Motif de la dispense',
  'bo.waiver.panel.reason.help':
    'Obligatoire, 2 000 caractères au plus. Il reste au dossier, avec votre nom et la date.',
  'bo.waiver.panel.give.after':
    'La pièce passe à « Dispensée ». L’équipe voit la pièce dispensée sur le dossier de l’entité.',
  'bo.waiver.panel.message': 'Message à l’équipe',
  'bo.waiver.panel.message.help':
    'Obligatoire, 2 000 caractères au plus. {{name}} le lit dans le fil de la pièce, sur le dossier de l’entité, et reçoit l’e-mail habituel : un élément est attendu, jamais lequel.',
  'bo.waiver.panel.refuse.after':
    'La pièce redevient « Demandée » : l’équipe peut la déposer, ou répondre dans le fil.',
  // #1000, 5: the errors.
  'bo.waiver.error.reason': 'Saisissez le motif de la dispense.',
  'bo.waiver.error.message': 'Écrivez le message à l’équipe : il dit ce qui est attendu.',
  'bo.waiver.error.long': '2 000 caractères au plus',
  // #1000, 6: after the decision.
  'bo.done.requirement.waiver_given': 'Pièce dispensée.',
  'bo.done.requirement.waiver_refused': 'Dispense refusée : la pièce est demandée de nouveau.',
  'bo.waiver.waived.title': 'Pièce dispensée',
  'bo.waiver.waived.badge': 'Dispensée',
  'bo.waiver.step': '{{name}}, le {{date}} à {{time}} : {{reason}}',
  'bo.waiver.waived.by': 'Dispensée par',
  'bo.waiver.waived.who': '{{name}}, le {{date}} à {{time}}',
  'bo.waiver.waived.reason': 'Motif',
  'bo.waiver.waived.done.me':
    'Dispensée par vous le {{date}}. Rien d’autre à faire sur cette pièce.',
  'bo.waiver.waived.done':
    'Dispensée par {{name}} le {{date}}. Rien d’autre à faire sur cette pièce.',
  'bo.waiver.again.title': 'Pièce demandée de nouveau',
  'bo.waiver.again.badge': 'Demandée',
  'bo.waiver.again.asked': 'Dispense demandée',
  'bo.waiver.again.asked.text': 'Par {{name}}, le {{date}} à {{time}} : {{reason}}',
  'bo.waiver.again.refused': 'Dispense refusée',
  'bo.waiver.again.refused.text': 'Par {{name}}, le {{date}} à {{time}}',
  'bo.waiver.again.thread': 'Message à l’équipe',
  'bo.waiver.again.at': '{{date}}, {{time}}',
  'bo.waiver.again.wait': 'En attente de l’équipe. Sans réponse, rappels selon les paramètres.',
  'bo.waiver.again.decision':
    'La pièce attend l’équipe. Quand elle la dépose, elle revient ici à contrôler.',
  // #1000, 6: the history.
  'bo.event.requirement_waiver_requested': 'Dispense demandée',
  'bo.event.requirement_waived': 'Pièce dispensée',
  'bo.event.requirement_waiver_refused': 'Dispense refusée',
  // #1192: a piece of the section the client reviews.
  'bo.piece.state.held': 'Le client revoit la section',
  'bo.held.todo.one':
    '1 pièce attend le client, qui revoit la section Origine des fonds et compte : la décision sur le dossier attend son retour.',
  'bo.held.todo.many':
    '{{n}} pièces attendent le client, qui revoit la section Origine des fonds et compte : la décision sur le dossier attend leur retour.',
  'bo.held.todo.after': '{{parts}}. {{held}}',
  'bo.held.todo.alone': '{{held}}',
  'bo.held.title': 'Le client revoit la section Origine des fonds et compte.',
  'bo.held.text': 'La pièce revient en revue à son prochain envoi.',
  'bo.held.reason.left':
    'Motif : {{payer}}, l’entité qui paie, n’est plus dans la détention validée depuis le {{date}}.',
  'bo.held.reason.unvalidated':
    'Motif : le lien entre {{payer}} et {{entity}} n’est plus validé (repassé « à corriger » le {{date}}).',
  'bo.held.link': 'Voir la détention',
  'bo.held.left.one': '1 pièce sur {{total}} reste à contrôler.',
  'bo.held.left.many': '{{n}} pièces sur {{total}} restent à contrôler.',
  'bo.held.wait.one':
    '1 pièce attend le client ; elle revient à contrôler à son prochain envoi de la section.',
  'bo.held.wait.many':
    '{{n}} pièces attendent le client ; elles reviennent à contrôler à son prochain envoi de la section.',
  'bo.held.conflict.title': 'La pièce n’est plus à décider.',
  'bo.held.conflict.text':
    'Le client revoit la section Origine des fonds et compte depuis {{since}}. Rien n’a été enregistré ; la pièce revient en revue à son prochain envoi.',
  'bo.held.conflict.text.now':
    'Le client revoit la section Origine des fonds et compte. Rien n’a été enregistré ; la pièce revient en revue à son prochain envoi.',
  'bo.held.since.day': 'le {{date}}',
  // Sent again (D3 v227 4, #1192).
  'bo.piece.state.returned': 'À contrôler · renvoyée le {{date}}',
  'bo.event.entity_file_funds_section_withdrawn':
    'Section Origine des fonds et compte repassée à revoir',
  'bo.event.entity_file_funds_section_returned':
    'Section Origine des fonds et compte renvoyée par le client',
  'bo.event.funds_section.left.one':
    '{{payer}} n’est plus dans la détention validée. 1 pièce retirée de la revue.',
  'bo.event.funds_section.left.many':
    '{{payer}} n’est plus dans la détention validée. {{n}} pièces retirées de la revue.',
  'bo.event.funds_section.unvalidated.one':
    'Le lien entre {{payer}} et {{entity}} n’est plus validé. 1 pièce retirée de la revue.',
  'bo.event.funds_section.unvalidated.many':
    'Le lien entre {{payer}} et {{entity}} n’est plus validé. {{n}} pièces retirées de la revue.',
  'bo.event.funds_section.returned.one': '1 pièce revient à contrôler.',
  'bo.event.funds_section.returned.many': '{{n}} pièces reviennent à contrôler.',
  'bo.audit.action.entity_file.funds_section_withdrawn':
    'Section Origine des fonds et compte repassée à revoir',
  'bo.audit.action.entity_file.funds_section_returned':
    'Section Origine des fonds et compte renvoyée par le client',
} as const

export const backofficeWaiverEn = {
  'bo.waiver.asked.title': 'No document: waiver asked',
  'bo.waiver.asked.badge': 'Waiver asked',
  'bo.waiver.asked.by': 'Asked by',
  'bo.waiver.asked.who': '{{name}}, on {{date}} at {{time}}',
  'bo.waiver.asked.who.preparer':
    '{{name}}, preparer in the team of {{entity}}, on {{date}} at {{time}}',
  'bo.waiver.asked.reason': 'The team’s reason',
  'bo.waiver.asked.reason.text': '“Not applicable”. {{reason}}',
  'bo.waiver.decision': 'Decision',
  'bo.waiver.task.one': '{{piece}} · waiver asked by {{name}} on {{date}}',
  'bo.waiver.task.many': '{{n}} waivers asked',
  'bo.waiver.nofile': 'No file',
  'bo.waiver.panel.message.short': 'Required, 2,000 characters at most.',
  'bo.piece.state.asked_again': 'Requested',
  'bo.waiver.decision.lead':
    'No document to accept: the team says this document does not apply to the entity.',
  'bo.waiver.give': 'Waive',
  'bo.waiver.refuse': 'Refuse the waiver',
  'bo.waiver.note':
    '“Waive” waives the document, with your reason. “Refuse the waiver” asks the team for it again, with a message.',
  'bo.waiver.not_mine': 'The decision is compliance’s.',
  'bo.waiver.panel.sub': '{{piece}}, {{entity}}',
  'bo.waiver.panel.request': 'The team’s request',
  'bo.waiver.panel.request.text': '{{name}}, on {{date}}: {{reason}}',
  'bo.waiver.panel.reason': 'Reason for the waiver',
  'bo.waiver.panel.reason.help':
    'Required, 2,000 characters at most. It stays in the file, with your name and the date.',
  'bo.waiver.panel.give.after':
    'The document becomes “Waived”. The team sees it waived in the entity’s file.',
  'bo.waiver.panel.message': 'Message to the team',
  'bo.waiver.panel.message.help':
    'Required, 2,000 characters at most. {{name}} reads it in the document’s thread, in the entity’s file, and gets the usual e-mail: an item is expected, never which one.',
  'bo.waiver.panel.refuse.after':
    'The document is “Requested” again: the team can upload it, or answer in the thread.',
  'bo.waiver.error.reason': 'Enter the reason for the waiver.',
  'bo.waiver.error.message': 'Write the message to the team: it says what is expected.',
  'bo.waiver.error.long': '2,000 characters at most',
  'bo.done.requirement.waiver_given': 'Document waived.',
  'bo.done.requirement.waiver_refused': 'Waiver refused: the document is requested again.',
  'bo.waiver.waived.title': 'Document waived',
  'bo.waiver.waived.badge': 'Waived',
  'bo.waiver.step': '{{name}}, on {{date}} at {{time}}: {{reason}}',
  'bo.waiver.waived.by': 'Waived by',
  'bo.waiver.waived.who': '{{name}}, on {{date}} at {{time}}',
  'bo.waiver.waived.reason': 'Reason',
  'bo.waiver.waived.done.me': 'Waived by you on {{date}}. Nothing else to do on this document.',
  'bo.waiver.waived.done': 'Waived by {{name}} on {{date}}. Nothing else to do on this document.',
  'bo.waiver.again.title': 'Document requested again',
  'bo.waiver.again.badge': 'Requested',
  'bo.waiver.again.asked': 'Waiver asked',
  'bo.waiver.again.asked.text': 'By {{name}}, on {{date}} at {{time}}: {{reason}}',
  'bo.waiver.again.refused': 'Waiver refused',
  'bo.waiver.again.refused.text': 'By {{name}}, on {{date}} at {{time}}',
  'bo.waiver.again.thread': 'Message to the team',
  'bo.waiver.again.at': '{{date}}, {{time}}',
  'bo.waiver.again.wait': 'Waiting for the team. Without an answer, reminders as set.',
  'bo.waiver.again.decision':
    'The document waits for the team. Once uploaded, it comes back here to check.',
  'bo.event.requirement_waiver_requested': 'Waiver asked',
  'bo.event.requirement_waived': 'Document waived',
  'bo.event.requirement_waiver_refused': 'Waiver refused',
  'bo.piece.state.held': 'The client reviews the section',
  'bo.held.todo.one':
    '1 document waits for the client, who reviews the section Source of funds and account: the decision on the file waits for its return.',
  'bo.held.todo.many':
    '{{n}} documents wait for the client, who reviews the section Source of funds and account: the decision on the file waits for their return.',
  'bo.held.todo.after': '{{parts}}. {{held}}',
  'bo.held.todo.alone': '{{held}}',
  'bo.held.title': 'The client reviews the section Source of funds and account.',
  'bo.held.text': 'The document comes back to review when the section is next sent.',
  'bo.held.reason.left':
    'Reason: {{payer}}, the paying entity, is no longer in the validated ownership since {{date}}.',
  'bo.held.reason.unvalidated':
    'Reason: the link between {{payer}} and {{entity}} is no longer validated (back to “to correct” on {{date}}).',
  'bo.held.link': 'See the ownership',
  'bo.held.left.one': '1 document of {{total}} is left to check.',
  'bo.held.left.many': '{{n}} documents of {{total}} are left to check.',
  'bo.held.wait.one':
    '1 document waits for the client; it comes back to check when the section is next sent.',
  'bo.held.wait.many':
    '{{n}} documents wait for the client; they come back to check when the section is next sent.',
  'bo.held.conflict.title': 'The document is no longer to decide.',
  'bo.held.conflict.text':
    'The client has been reviewing the section Source of funds and account since {{since}}. Nothing was saved; the document comes back to review when the section is next sent.',
  'bo.held.conflict.text.now':
    'The client reviews the section Source of funds and account. Nothing was saved; the document comes back to review when the section is next sent.',
  'bo.held.since.day': '{{date}}',
  'bo.piece.state.returned': 'To check · sent again on {{date}}',
  'bo.event.entity_file_funds_section_withdrawn':
    'Section Source of funds and account back to review',
  'bo.event.entity_file_funds_section_returned':
    'Section Source of funds and account sent again by the client',
  'bo.event.funds_section.left.one':
    '{{payer}} is no longer in the validated ownership. 1 piece withdrawn from review.',
  'bo.event.funds_section.left.many':
    '{{payer}} is no longer in the validated ownership. {{n}} pieces withdrawn from review.',
  'bo.event.funds_section.unvalidated.one':
    'The link between {{payer}} and {{entity}} is no longer validated. 1 piece withdrawn from review.',
  'bo.event.funds_section.unvalidated.many':
    'The link between {{payer}} and {{entity}} is no longer validated. {{n}} pieces withdrawn from review.',
  'bo.event.funds_section.returned.one': '1 piece is back to check.',
  'bo.event.funds_section.returned.many': '{{n}} pieces are back to check.',
  'bo.audit.action.entity_file.funds_section_withdrawn':
    'Section Source of funds and account back to review',
  'bo.audit.action.entity_file.funds_section_returned':
    'Section Source of funds and account sent again by the client',
} as const

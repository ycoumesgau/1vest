/**
 * The back office's actions said before the click (#897, D3 v205): another payer accepted with a
 * document of the holder or refused by compliance and sent back by the middle office, the
 * second look, the simulated debit, publishing a class.
 */
export const backofficeBeforeFr = {
  'bo.payer.title.check': '{{name}} : payeur à vérifier',
  'bo.payer.title.refused': '{{name}} : payeur refusé',
  'bo.payer.title.return': '{{name}} : virement à renvoyer',
  'bo.payer.badge.check': 'À vérifier',
  'bo.payer.badge.refused': 'Payeur refusé',
  'bo.payer.owner.compliance': 'Conformité',
  'bo.payer.owner.middle': 'Middle office',
  'bo.payer.subscription': 'Souscription',
  'bo.payer.subscription.line': '{{reference}}, {{fund}}',
  'bo.payer.payer': 'Payeur du virement',
  'bo.payer.received': 'Montant reçu',
  'bo.payer.received.on': '{{amount}}, le {{date}}',
  'bo.payer.reason.help':
    'Obligatoire, pour accepter comme pour refuser le payeur. Lu par 1vest seulement.',
  'bo.payer.evidence': 'Pièce qui justifie le payeur',
  'bo.payer.evidence.help': 'Une pièce du dossier de {{name}} qui lie le payeur au porteur.',
  'bo.payer.evidence.item': '{{category}}. Déposée le {{date}}',
  'bo.payer.evidence.none': 'Le dossier de {{name}} n’a aucune pièce qui lie le payeur au porteur.',
  'bo.payer.ask': 'Demander une pièce au client',
  'bo.payer.accept': 'Accepter le payeur',
  'bo.payer.refuse': 'Refuser le payeur',
  'bo.payer.accept.why': 'Écrivez le motif et choisissez la pièce pour accepter le payeur.',
  'bo.payer.accept.why.reason': 'Écrivez le motif pour accepter le payeur.',
  'bo.payer.accept.why.evidence': 'Choisissez la pièce pour accepter le payeur.',
  'bo.payer.accept.why.none':
    'Accepter le payeur attend une pièce de son dossier : demandez-la au client. La pièce reçue s’ajoute à la liste.',
  'bo.payer.note':
    'Vous acceptez le payeur, jamais le montant. Accepté, ce virement du montant attendu est rapproché et la souscription passe à « À centraliser ». Refusé, le virement passe au middle office, qui le renvoie en entier à son payeur : le renvoi revient au middle office, pas à la conformité. Le renvoi est simulé dans cette démonstration.',
  'bo.payer.decision': 'Décision',
  'bo.payer.decision.refused': 'Payeur refusé par {{name}} le {{date}} à {{time}}',
  'bo.payer.decision.reason': 'Motif',
  'bo.payer.next': 'Suite',
  'bo.payer.next.refused':
    'Le middle office renvoie le virement : tâche « Renvoyer un virement » créée.',
  'bo.payer.refused.line': 'Par {{name}} le {{date}} à {{time}}. Motif : {{reason}}',
  'bo.payer.return': 'Renvoyer le virement',
  'bo.payer.held':
    'La souscription n’est plus approuvée : la décision sur ce virement reprend quand elle l’est à nouveau.',
  'bo.payer.return.wait':
    'La conformité vérifie le payeur depuis le {{date}}. Le renvoi s’ouvre si elle le refuse ; accepté, le virement est rapproché.',
  'bo.payer.return.what':
    'Les {{amount}} sont rendus en entier à {{payer}}. La souscription revient à « À payer ». Renvoi simulé dans cette démonstration.',
  'bo.payer.return.reason': 'Payeur refusé par la conformité',
  'bo.task.return_transfer': 'Renvoyer un virement',
  'bo.queue.for_other': 'Pour une autre personne de la conformité',
  'bo.sim.debit.planned.collected':
    'Le prélèvement est encaissé à sa date, le {{date}} ; le délai de 5 jours ouvrés commence.',
  'bo.sim.debit.planned.cleared':
    'Pas encore prélevé : prévu le {{date}}. Ce choix s’ouvre une fois le prélèvement encaissé.',
  'bo.sim.debit.planned.rejected': 'Le prélèvement revient impayé à sa date.',
  'bo.sim.debit.collected.collected':
    'Déjà encaissé le {{date}}. L’ordre attend la fin du délai de 5 jours ouvrés.',
  'bo.sim.debit.nothing': 'Aucun prélèvement prévu ni en cours de délai : rien à simuler.',
  'bo.look.self.title': 'Le second regard revient à une autre personne de la conformité',
  'bo.look.self.text':
    'Vous avez pris la décision du {{date}} : une autre personne de la conformité la confirme ou la renvoie.',
  'bo.look.admin': 'La décision revient à la conformité.',
  'bo.look.admin.decision': 'Vous voyez le dossier, ses points et son risque en lecture seule.',
  'bo.look.admin.second':
    'Le second regard est fait par une personne de la conformité qui n’a pas pris la décision.',
  'bo.done.payment.refuse_payer': 'Payeur refusé. Le middle office renvoie le virement.',
} as const

export const backofficeBeforeEn: Record<keyof typeof backofficeBeforeFr, string> = {
  'bo.payer.title.check': '{{name}}: payer to check',
  'bo.payer.title.refused': '{{name}}: payer refused',
  'bo.payer.title.return': '{{name}}: transfer to send back',
  'bo.payer.badge.check': 'To check',
  'bo.payer.badge.refused': 'Payer refused',
  'bo.payer.owner.compliance': 'Compliance',
  'bo.payer.owner.middle': 'Middle office',
  'bo.payer.subscription': 'Subscription',
  'bo.payer.subscription.line': '{{reference}}, {{fund}}',
  'bo.payer.payer': 'Payer of the transfer',
  'bo.payer.received': 'Amount received',
  'bo.payer.received.on': '{{amount}}, on {{date}}',
  'bo.payer.reason.help': 'Required, to accept as to refuse the payer. Read by 1vest only.',
  'bo.payer.evidence': 'Document that justifies the payer',
  'bo.payer.evidence.help': 'A document of {{name}}’s file that links the payer to the holder.',
  'bo.payer.evidence.item': '{{category}}. Filed on {{date}}',
  'bo.payer.evidence.none': '{{name}}’s file holds no document that links the payer to the holder.',
  'bo.payer.ask': 'Ask the client for a document',
  'bo.payer.accept': 'Accept the payer',
  'bo.payer.refuse': 'Refuse the payer',
  'bo.payer.accept.why': 'Write the reason and choose the document to accept the payer.',
  'bo.payer.accept.why.reason': 'Write the reason to accept the payer.',
  'bo.payer.accept.why.evidence': 'Choose the document to accept the payer.',
  'bo.payer.accept.why.none':
    'Accepting the payer needs a document of their file: ask the client for it. The document received joins the list.',
  'bo.payer.note':
    'You accept the payer, never the amount. Accepted, this transfer of the expected amount is matched and the subscription moves to “To centralise”. Refused, the transfer goes to the middle office, which sends it back whole to its payer: sending back is the middle office’s, not compliance’s. Sending back is simulated in this demonstration.',
  'bo.payer.decision': 'Decision',
  'bo.payer.decision.refused': 'Payer refused by {{name}} on {{date}} at {{time}}',
  'bo.payer.decision.reason': 'Reason',
  'bo.payer.next': 'Next',
  'bo.payer.next.refused':
    'The middle office sends the transfer back: task “Send back a transfer” created.',
  'bo.payer.refused.line': 'By {{name}} on {{date}} at {{time}}. Reason: {{reason}}',
  'bo.payer.return': 'Send back the transfer',
  'bo.payer.held':
    'The subscription is no longer approved: the decision on this transfer resumes once it is approved again.',
  'bo.payer.return.wait':
    'Compliance has been checking the payer since {{date}}. Sending back opens if it refuses it; accepted, the transfer is matched.',
  'bo.payer.return.what':
    'The {{amount}} are returned whole to {{payer}}. The subscription goes back to “To pay”. Sending back simulated in this demonstration.',
  'bo.payer.return.reason': 'Payer refused by compliance',
  'bo.task.return_transfer': 'Send back a transfer',
  'bo.queue.for_other': 'For another person of compliance',
  'bo.sim.debit.planned.collected':
    'The debit is collected on its date, {{date}}; the 5 working days’ delay begins.',
  'bo.sim.debit.planned.cleared':
    'Not collected yet: planned on {{date}}. This choice opens once the debit is collected.',
  'bo.sim.debit.planned.rejected': 'The debit comes back unpaid on its date.',
  'bo.sim.debit.collected.collected':
    'Already collected on {{date}}. The order waits for the end of the 5 working days’ delay.',
  'bo.sim.debit.nothing': 'No direct debit planned or within its delay: nothing to simulate.',
  'bo.look.self.title': 'The second look is another person of compliance’s',
  'bo.look.self.text':
    'You took the decision of {{date}}: another person of compliance confirms it or sends it back.',
  'bo.look.admin': 'The decision is compliance’s.',
  'bo.look.admin.decision': 'You see the file, its points and its risk read only.',
  'bo.look.admin.second':
    'The second look is made by a person of compliance who did not take the decision.',
  'bo.done.payment.refuse_payer': 'Payer refused. The middle office sends the transfer back.',
}

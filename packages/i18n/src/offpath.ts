// Texts of BO-21's « Autres actions », the actions off the normal path (D3 v111
// `BO-21-hors-parcours`, `BO-21-reprise`, `BO-21-reprise-personne`, v114 `BO-21-annuler`).
export const offpathFr = {
  'bo.off.takeover': 'Reprendre la main',
  'bo.off.cancel': 'Annuler',
  'bo.off.lead': 'Souscription {{reference}}, {{name}}. Statut actuel : « {{status}} ».',
  'bo.off.reason': 'Motif',
  'bo.off.reason.help': 'Obligatoire. Il reste dans l’historique avec votre nom.',
  'bo.off.takeover.mode': 'Ce que vous faites',
  'bo.off.takeover.mode.back': 'Renvoyer à une étape antérieure',
  'bo.off.takeover.mode.person': 'Changer la personne attendue',
  'bo.off.takeover.mode.force': 'Forcer un passage de statut',
  'bo.off.takeover.step': 'Étape',
  'bo.off.takeover.step.none': 'Aucune étape à proposer depuis ce statut.',
  'bo.off.takeover.person': 'Personne attendue',
  'bo.off.takeover.person.none': 'Personne d’autre ne peut être attendu sur cette souscription.',
  'bo.off.takeover.locks':
    'Trois verrous ne se forcent pas : la signature du porteur, la validation du dossier investisseur par la conformité, le rapprochement des fonds avant l’émission des parts.',
  'bo.off.takeover.told':
    'Le statut ne change pas. {{name}} reçoit un e-mail et voit dans son espace qu’une action l’attend, sans le motif.',
  'bo.off.takeover.told.team':
    'Le statut ne change pas. La souscription revient dans la file du middle office.',
  'bo.off.person.middle_office': 'Le middle office',
  'bo.off.person.middle_office.me': 'L’équipe, dont {{me}} (vous)',
  'bo.off.person.middle_office.team': 'L’équipe',
  'bo.off.person.adviser': 'Son conseiller',
  'bo.off.person.adviser.firm': '{{name}}, {{firm}}',
  'bo.off.person.current': '{{who}}. La souscription l’attend déjà.',
  'bo.off.person.investor.f': 'La cliente',
  'bo.off.person.investor.m': 'Le client',
  'bo.off.takeover.unread':
    'Les personnes que la souscription peut attendre n’ont pas pu être lues pour le moment. Réessayez dans quelques instants.',
  'bo.off.cancel.title': 'Annuler la souscription',
  'bo.off.cancel.final': 'L’annulation est définitive',
  'bo.off.cancel.final.text':
    'La souscription passe à « Annulée » et ne reprend plus. Pour souscrire de nouveau, un nouvel ordre est préparé.',
  'bo.off.cancel.internal': 'Motif interne',
  'bo.off.cancel.internal.help':
    'Obligatoire. Lu par 1vest seulement ; il reste dans l’historique avec votre nom.',
  'bo.off.cancel.shared.f.adviser': 'Motif montré à la cliente et à son conseiller',
  'bo.off.cancel.shared.m.adviser': 'Motif montré au client et à son conseiller',
  'bo.off.cancel.shared.f': 'Motif montré à la cliente',
  'bo.off.cancel.shared.m': 'Motif montré au client',
  'bo.off.cancel.shared.help.adviser':
    'Obligatoire. Lu dans son espace et dans celui de son conseiller. L’e-mail dit seulement que sa souscription a changé.',
  'bo.off.cancel.shared.help':
    'Obligatoire. Lu dans son espace. L’e-mail dit seulement que sa souscription a changé.',
  'bo.off.cancel.paid': 'Paiement reçu',
  'bo.off.cancel.paid.none': 'Aucun',
  'bo.off.cancel.paid.none.sub': 'Rien à rembourser. Un paiement déjà reçu serait remboursé.',
  'bo.off.cancel.paid.held': '{{amount}}, reçu le {{date}}',
  'bo.off.cancel.paid.held.undated': '{{amount}}',
  'bo.off.cancel.paid.held.sub': 'Il est remboursé à l’annulation.',
  'bo.off.cancel.paid.unread': 'Non lu pour le moment',
  'bo.off.cancel.paid.unread.sub':
    'Les paiements n’ont pas pu être lus. Un paiement déjà reçu est remboursé à l’annulation.',
  'bo.done.subscription.cancel':
    'La souscription est annulée. Le porteur lit le motif dans son espace.',
  'bo.done.subscription.cancel.adviser':
    'La souscription est annulée. Le porteur et son conseiller lisent le motif dans leur espace.',
  'bo.off.legend': 'Hors du parcours normal',
  'bo.off.legend.note':
    'Les actions du menu « Autres actions ». Chacune demande un motif, qui reste dans l’historique avec votre nom.',
  'bo.off.legend.action': 'Action',
  'bo.off.legend.effect': 'Effet',
  'bo.off.legend.paper': 'Enregistrer une signature papier',
  'bo.off.legend.paper.effect':
    'Dépôt du bulletin signé, et du mandat signé sur papier si l’ordre se règle par prélèvement. L’historique indique « Signée hors ligne ».',
  'bo.off.legend.takeover': 'Reprendre la main',
  'bo.off.legend.takeover.effect':
    'Renvoyer à une étape antérieure, changer la personne attendue ou forcer un passage de statut. Trois verrous ne se forcent pas : la signature du porteur, la validation du dossier investisseur par la conformité, le rapprochement des fonds avant l’émission des parts.',
  'bo.off.legend.cancel': 'Annuler',
  'bo.off.legend.cancel.effect':
    'Avec les deux motifs, interne et partageable. Un paiement déjà reçu est remboursé à l’annulation.',
  'bo.done.subscription.take_over': 'C’est fait : la souscription est reprise en main.',
  'bo.error.invalid.to.required': 'Choisissez une étape.',
  'bo.error.invalid.owner.required': 'Choisissez la personne attendue.',
  'bo.error.invalid.to.not_on_the_path':
    'Cette étape n’est pas sur le parcours de la souscription.',
  'bo.error.invalid.owner.not_expected':
    'Cette personne ne peut pas être attendue sur la souscription.',
  'bo.error.invalid.owner.status_unchanged':
    'Changer la personne attendue ne change pas le statut.',
  'bo.error.invalid.ownerUserId.unknown': 'Cette personne n’a plus de compte actif.',
  'bo.error.invalid.ownerUserId.cannot_reach_it': 'Cette personne n’a pas accès à la souscription.',
  'bo.error.invalid.sharedReason.required': 'Saisissez le motif montré au porteur.',
  'bo.error.invalid.reason.too_long': 'Le motif tient en 1 000 caractères au plus.',
  'bo.error.invalid.sharedReason.too_long':
    'Le motif montré au porteur tient en 1 000 caractères au plus.',
  'bo.error.conflict.cancel.funded':
    'La souscription est financée et aucun délai de rétractation n’est en cours : elle ne s’annule plus.',
  'bo.error.conflict.gate.signature':
    'La signature du porteur manque : ce passage ne se force pas.',
  'bo.error.conflict.gate.investor_file':
    'Le dossier investisseur n’est pas validé par la conformité : ce passage ne se force pas.',
  'bo.error.conflict.gate.matched_funds':
    'Les fonds ne sont pas rapprochés : ce passage ne se force pas avant l’émission des parts.',
  'bo.error.conflict.gate.order_check':
    'L’ordre n’est pas encore contrôlé par le middle office : validez-le d’abord dans « Contrôle ».',
  'bo.error.conflict.gate.paper_waiting':
    'Un bulletin papier attend d’être enregistré : la personne attendue ne change pas avant.',
} as const

export const offpathEn: Record<keyof typeof offpathFr, string> = {
  'bo.off.takeover': 'Take over',
  'bo.off.cancel': 'Cancel',
  'bo.off.lead': 'Subscription {{reference}}, {{name}}. Current status: “{{status}}”.',
  'bo.off.reason': 'Reason',
  'bo.off.reason.help': 'Required. It stays in the history with your name.',
  'bo.off.takeover.mode': 'What you do',
  'bo.off.takeover.mode.back': 'Send back to an earlier step',
  'bo.off.takeover.mode.person': 'Change who is expected to act',
  'bo.off.takeover.mode.force': 'Force a status change',
  'bo.off.takeover.step': 'Step',
  'bo.off.takeover.step.none': 'No step to offer from this status.',
  'bo.off.takeover.person': 'Expected to act',
  'bo.off.takeover.person.none': 'No one else can be expected to act on this subscription.',
  'bo.off.takeover.locks':
    'Three locks cannot be forced: the holder’s signature, compliance’s approval of the investor file, and the matching of the funds before the units are issued.',
  'bo.off.takeover.told':
    'The status does not change. {{name}} gets an e-mail and sees in their space that an action awaits them, without the reason.',
  'bo.off.takeover.told.team':
    'The status does not change. The subscription goes back to the middle office’s queue.',
  'bo.off.person.middle_office': 'The middle office',
  'bo.off.person.middle_office.me': 'The team, including {{me}} (you)',
  'bo.off.person.middle_office.team': 'The team',
  'bo.off.person.adviser': 'Their adviser',
  'bo.off.person.adviser.firm': '{{name}}, {{firm}}',
  'bo.off.person.current': '{{who}}. The subscription already waits on them.',
  'bo.off.person.investor.f': 'The client',
  'bo.off.person.investor.m': 'The client',
  'bo.off.takeover.unread':
    'Who the subscription can wait on could not be read for now. Try again in a few moments.',
  'bo.off.cancel.title': 'Cancel the subscription',
  'bo.off.cancel.final': 'Cancelling is final',
  'bo.off.cancel.final.text':
    'The subscription becomes “Cancelled” and does not resume. To subscribe again, a new order is prepared.',
  'bo.off.cancel.internal': 'Internal reason',
  'bo.off.cancel.internal.help':
    'Required. Read by 1vest only; it stays in the history with your name.',
  'bo.off.cancel.shared.f.adviser': 'Reason shown to the client and their adviser',
  'bo.off.cancel.shared.m.adviser': 'Reason shown to the client and their adviser',
  'bo.off.cancel.shared.f': 'Reason shown to the client',
  'bo.off.cancel.shared.m': 'Reason shown to the client',
  'bo.off.cancel.shared.help.adviser':
    'Required. Read in their space and in their adviser’s. The e-mail only says that their subscription changed.',
  'bo.off.cancel.shared.help':
    'Required. Read in their space. The e-mail only says that their subscription changed.',
  'bo.off.cancel.paid': 'Payment received',
  'bo.off.cancel.paid.none': 'None',
  'bo.off.cancel.paid.none.sub': 'Nothing to refund. A payment already received would be refunded.',
  'bo.off.cancel.paid.held': '{{amount}}, received on {{date}}',
  'bo.off.cancel.paid.held.undated': '{{amount}}',
  'bo.off.cancel.paid.held.sub': 'It is refunded when the subscription is cancelled.',
  'bo.off.cancel.paid.unread': 'Not read for now',
  'bo.off.cancel.paid.unread.sub':
    'The payments could not be read. A payment already received is refunded on cancellation.',
  'bo.done.subscription.cancel':
    'The subscription is cancelled. The holder reads the reason in their space.',
  'bo.done.subscription.cancel.adviser':
    'The subscription is cancelled. The holder and their adviser read the reason in their space.',
  'bo.off.legend': 'Off the normal path',
  'bo.off.legend.note':
    'The actions of the “Other actions” menu. Each asks for a reason, which stays in the history with your name.',
  'bo.off.legend.action': 'Action',
  'bo.off.legend.effect': 'Effect',
  'bo.off.legend.paper': 'Record a paper signature',
  'bo.off.legend.paper.effect':
    'The signed form is filed, with the mandate signed on paper when the order is paid by direct debit. The history says “Signed offline”.',
  'bo.off.legend.takeover': 'Take over',
  'bo.off.legend.takeover.effect':
    'Send back to an earlier step, change who is expected to act, or force a status change. Three locks cannot be forced: the holder’s signature, compliance’s approval of the investor file, and the matching of the funds before the units are issued.',
  'bo.off.legend.cancel': 'Cancel',
  'bo.off.legend.cancel.effect':
    'With both reasons, internal and shared. A payment already received is refunded on cancellation.',
  'bo.done.subscription.take_over': 'Done: the subscription is taken over.',
  'bo.error.invalid.to.required': 'Choose a step.',
  'bo.error.invalid.owner.required': 'Choose who is expected to act.',
  'bo.error.invalid.to.not_on_the_path': 'This step is not on the subscription’s path.',
  'bo.error.invalid.owner.not_expected':
    'This person cannot be expected to act on the subscription.',
  'bo.error.invalid.owner.status_unchanged': 'Changing who is expected does not change the status.',
  'bo.error.invalid.ownerUserId.unknown': 'This person no longer has an active account.',
  'bo.error.invalid.ownerUserId.cannot_reach_it': 'This person has no access to the subscription.',
  'bo.error.invalid.sharedReason.required': 'Enter the reason shown to the holder.',
  'bo.error.invalid.reason.too_long': 'The reason holds 1,000 characters at most.',
  'bo.error.invalid.sharedReason.too_long':
    'The reason shown to the holder holds 1,000 characters at most.',
  'bo.error.conflict.cancel.funded':
    'The subscription is funded and no withdrawal period is running: it can no longer be cancelled.',
  'bo.error.conflict.gate.signature': 'The holder’s signature is missing: this cannot be forced.',
  'bo.error.conflict.gate.investor_file':
    'Compliance has not approved the investor file: this cannot be forced.',
  'bo.error.conflict.gate.matched_funds':
    'The funds are not matched: this cannot be forced before the units are issued.',
  'bo.error.conflict.gate.order_check':
    'The middle office has not checked the order yet: approve it first in “Control”.',
  'bo.error.conflict.gate.paper_waiting':
    'A paper form waits to be recorded: who is expected does not change before.',
}

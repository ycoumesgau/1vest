// BO-21 once 1vest refused the holder's file while a paper form waited (D3 v211
// `BO-21-papier-dossier-refuse`, `-enregistrer`, #1009): the form is kept, never recorded, and the
// order is decided by its usual actions.

export const backofficePaperHeldFr = {
  'bo.task.decide_open_orders': 'Décider des ordres ouverts',
  'bo.event.subscription_online_signature_closed': 'Signature en ligne fermée : dossier refusé',
  'bo.audit.action.subscription.online_signature_closed':
    'Signature en ligne fermée : dossier refusé',
  'partner.event.subscription.online_signature_closed':
    'Signature en ligne fermée : dossier refusé',
  'bo.sigclosed.title': 'Signature en ligne fermée : dossier refusé',
  'bo.sigclosed.text':
    'La conformité a refusé le dossier investisseur de {{holder}} le {{refused}}. Cet ordre ne peut plus être signé dans son espace, et aucune signature ne s’enregistre plus sur ses ordres. Le refus du dossier n’annule pas l’ordre : il vous revient d’en décider.',
  'bo.sigclosed.badge': 'Non signée',
  'bo.sigclosed.sent': 'Envoyée à la signature',
  'bo.sigclosed.sent.at': 'Le {{date}} à {{time}}, dans son espace',
  'bo.sigclosed.online': 'Signature en ligne',
  'bo.sigclosed.online.since': 'Fermée depuis le {{date}}',
  'bo.sigclosed.online.sub': 'Le dossier investisseur a été refusé avant la signature',
  'bo.sigclosed.lock':
    'Rien ne se relance tant que le dossier est refusé. La signature ne s’ouvre pas d’ici, ni en ligne ni sur papier.',
  'bo.sigclosed.side.note':
    'Le parcours habituel : un motif interne, et un motif partageable, seul transmis au client. Le motif partageable ne dit rien du dossier refusé.',
  'bo.sigclosed.tl.declared': 'Déclarations acceptées',
  'bo.sigclosed.tl.declared.meta': '{{holder}}, le {{date}}',
  'bo.sigclosed.tl.sent': 'Ordre envoyé à la signature',
  'bo.sigclosed.tl.sent.meta': 'Dans son espace, le {{date}} à {{time}}',
  'bo.sigclosed.tl.closed': 'Signature en ligne fermée : dossier refusé',
  'bo.sigclosed.tl.closed.meta': 'Conformité, le {{date}}',
  'bo.gate.by.closed_file': 'La signature en ligne est fermée sur un dossier refusé',
  'bo.sigclosed.refusal.lead':
    'Souscription {{reference}}, {{name}}, non signée. Deux motifs sont demandés. Seul le motif partageable est transmis au client.',
  'bo.sigclosed.refusal.warning':
    'Le motif partageable ne dit rien du dossier refusé ni de ses raisons, qui restent à la conformité.',
  'bo.sigclosed.refusal.note':
    'Le refus est écrit dans l’historique avec votre nom. La tâche « Décider des ordres ouverts » se clôt pour cet ordre.',
  'bo.req.end.file_rejected':
    'Demande close le {{date}} à {{time}} : le dossier est refusé, le bulletin papier ne sera pas enregistré.',
  'bo.req.box.paper.file_rejected':
    'Ouverte pendant qu’un bulletin papier attendait, elle se ferme d’elle-même quand il est enregistré, quand il est annulé, quand l’ordre change de statut, ou quand le dossier est refusé, comme ici.',
  'partner.track.thread.closed.file_rejected':
    'Demande close le {{date}} à {{time}} : le dossier est refusé, le bulletin papier ne sera pas enregistré.',
  'bo.event.subscription_paper_form_held': 'Signature papier non enregistrée : dossier refusé',
  'bo.audit.action.subscription.paper_form_held': 'Bulletin papier non enregistré : dossier refusé',
  'partner.event.subscription.paper_form_held': 'Bulletin papier non enregistré : dossier refusé',
  'bo.gate.by.refused': '{{team}}, {{who}}, le {{date}}. Le motif reste à la conformité',
  'bo.gate.by.refused.team': '{{team}}, le {{date}}. Le motif reste à la conformité',
  'bo.gate.by.refused_file': 'Aucune signature ne s’enregistre sur un dossier refusé',
  'bo.paper.held.title': 'Bulletin papier reçu, signature impossible : dossier refusé',
  'bo.paper.held.text':
    '{{adviser}} a déposé le bulletin signé à la main le {{date}}. La conformité a refusé le dossier investisseur de {{holder}} le {{refused}} : aucune signature ne s’enregistre plus sur ses ordres, en ligne ou sur papier. Le bulletin reste rangé dans « Documents », sans valeur de signature. Le refus du dossier n’annule pas l’ordre : décidez-en avec ses actions habituelles.',
  'bo.paper.held.text.mandate':
    '{{adviser}} a déposé le bulletin signé à la main et le mandat le {{date}}. La conformité a refusé le dossier investisseur de {{holder}} le {{refused}} : aucune signature ne s’enregistre plus sur ses ordres, en ligne ou sur papier. Le bulletin et le mandat restent rangés dans « Documents », sans valeur de signature. Le refus du dossier n’annule pas l’ordre : décidez-en avec ses actions habituelles.',
  'bo.paper.held.reject': 'Refuser la souscription',
  'bo.paper.sig.badge.held': 'Bulletin papier non enregistré',
  'bo.paper.held.none':
    'Aucune signature enregistrée. Le dossier investisseur a été refusé avant l’enregistrement : le bulletin reçu est gardé tel quel, il ne vaut pas signature.',
  'bo.paper.held.form': 'Bulletin signé sur papier, non enregistré',
  'bo.paper.held.kept': 'Gardé dans « Documents »',
  'bo.paper.held.mandate': 'Mandat signé sur papier, non enregistré',
  'bo.paper.held.mandate.meta': '{{file}}. Gardé avec le bulletin',
  'bo.paper.held.mandate.meta.page': '{{file}}, 1 page. Gardé avec le bulletin',
  'bo.paper.held.mandate.meta.pages': '{{file}}, {{pages}} pages. Gardé avec le bulletin',
  'bo.paper.dlg.held.lead': 'Souscription {{reference}}, {{holder}}.',
  'bo.paper.held.lock':
    '« Enregistrer la signature papier » n’est plus proposé tant que le dossier est refusé.',
  'bo.paper.tl.held': 'Signature papier non enregistrée : dossier refusé',
  'bo.paper.tl.held.meta':
    'Conformité, le {{date}}. La tâche « Enregistrer une signature papier » s’est close',
  'bo.paper.tl.decide': 'Décider de l’ordre',
  'bo.paper.tl.decide.meta': 'Middle office, tâche « Décider des ordres ouverts » du {{date}}',
  'bo.paper.held.side.title': 'Si vous refusez la souscription',
  'bo.paper.held.side.note':
    'Le parcours habituel : un motif interne, et un motif partageable, seul transmis au client et à son conseiller. Le bulletin reste dans « Documents », et l’historique garde son dépôt.',
  'bo.paper.dlg.held.title': 'La signature n’est pas enregistrée : dossier refusé',
  'bo.paper.dlg.held.text':
    'La conformité vient de refuser le dossier investisseur de {{holder}}. Aucune signature ne s’enregistre plus sur ses ordres. Le bulletin reste rangé dans « Documents », sans valeur de signature.',
  'bo.paper.dlg.held.text.mandate':
    'La conformité vient de refuser le dossier investisseur de {{holder}}. Aucune signature ne s’enregistre plus sur ses ordres. Le bulletin et le mandat restent rangés dans « Documents », sans valeur de signature.',
  'bo.paper.dlg.held.kept':
    'Le jour et le motif saisis ne sont pas gardés : rien n’a été enregistré. Fermez pour revenir à la souscription.',
}

export const backofficePaperHeldEn: Record<keyof typeof backofficePaperHeldFr, string> = {
  'bo.task.decide_open_orders': 'Decide the open orders',
  'bo.event.subscription_online_signature_closed': 'Online signature closed: file refused',
  'bo.audit.action.subscription.online_signature_closed': 'Online signature closed: file refused',
  'partner.event.subscription.online_signature_closed': 'Online signature closed: file refused',
  'bo.sigclosed.title': 'Online signature closed: file refused',
  'bo.sigclosed.text':
    'Compliance refused {{holder}}’s investor file on {{refused}}. This order can no longer be signed in their space, and no signature is recorded any more on their orders. The file’s refusal does not cancel the order: it is yours to decide.',
  'bo.sigclosed.badge': 'Not signed',
  'bo.sigclosed.sent': 'Sent for signature',
  'bo.sigclosed.sent.at': 'On {{date}} at {{time}}, in their space',
  'bo.sigclosed.online': 'Online signature',
  'bo.sigclosed.online.since': 'Closed since {{date}}',
  'bo.sigclosed.online.sub': 'The investor file was refused before the signature',
  'bo.sigclosed.lock':
    'Nothing is relaunched while the file is refused. The signature does not open from here, neither online nor on paper.',
  'bo.sigclosed.side.note':
    'The usual path: an internal reason, and a shared reason, the only one sent to the client. The shared reason says nothing of the refused file.',
  'bo.sigclosed.tl.declared': 'Declarations accepted',
  'bo.sigclosed.tl.declared.meta': '{{holder}}, on {{date}}',
  'bo.sigclosed.tl.sent': 'Order sent for signature',
  'bo.sigclosed.tl.sent.meta': 'In their space, on {{date}} at {{time}}',
  'bo.sigclosed.tl.closed': 'Online signature closed: file refused',
  'bo.sigclosed.tl.closed.meta': 'Compliance, on {{date}}',
  'bo.gate.by.closed_file': 'The online signature is closed on a refused file',
  'bo.sigclosed.refusal.lead':
    'Subscription {{reference}}, {{name}}, not signed. Two reasons are asked. Only the shared reason is sent to the client.',
  'bo.sigclosed.refusal.warning':
    'The shared reason says nothing of the refused file nor of its reasons, which stay with compliance.',
  'bo.sigclosed.refusal.note':
    'The refusal is written in the history with your name. The task « Decide the open orders » closes for this order.',
  'bo.req.end.file_rejected':
    'Request closed on {{date}} at {{time}}: the file is refused, the paper form will not be recorded.',
  'bo.req.box.paper.file_rejected':
    'Opened while a paper form was waiting, it closes by itself when the form is recorded, when it is voided, when the order changes status, or when the file is refused, as here.',
  'partner.track.thread.closed.file_rejected':
    'Request closed on {{date}} at {{time}}: the file is refused, the paper form will not be recorded.',
  'bo.event.subscription_paper_form_held': 'Paper signature not recorded: file refused',
  'bo.audit.action.subscription.paper_form_held': 'Paper form not recorded: file refused',
  'partner.event.subscription.paper_form_held': 'Paper form not recorded: file refused',
  'bo.gate.by.refused': '{{team}}, {{who}}, on {{date}}. The reason stays with compliance',
  'bo.gate.by.refused.team': '{{team}}, on {{date}}. The reason stays with compliance',
  'bo.gate.by.refused_file': 'No signature is recorded on a refused file',
  'bo.paper.held.title': 'Paper form received, signature impossible: file refused',
  'bo.paper.held.text':
    '{{adviser}} filed the form signed by hand on {{date}}. Compliance refused the investor file of {{holder}} on {{refused}}: no signature is recorded on their orders any more, online or on paper. The form stays in « Documents », with no value as a signature. The file’s refusal does not cancel the order: decide it with its usual actions.',
  'bo.paper.held.text.mandate':
    '{{adviser}} filed the form signed by hand and the mandate on {{date}}. Compliance refused the investor file of {{holder}} on {{refused}}: no signature is recorded on their orders any more, online or on paper. The form and the mandate stay in « Documents », with no value as a signature. The file’s refusal does not cancel the order: decide it with its usual actions.',
  'bo.paper.held.reject': 'Reject the subscription',
  'bo.paper.sig.badge.held': 'Paper form not recorded',
  'bo.paper.held.none':
    'No signature recorded. The investor file was refused before the recording: the form received is kept as it is, with no value as a signature.',
  'bo.paper.held.form': 'Form signed on paper, not recorded',
  'bo.paper.held.kept': 'Kept in « Documents »',
  'bo.paper.held.mandate': 'Mandate signed on paper, not recorded',
  'bo.paper.held.mandate.meta': '{{file}}. Kept with the form',
  'bo.paper.held.mandate.meta.page': '{{file}}, 1 page. Kept with the form',
  'bo.paper.held.mandate.meta.pages': '{{file}}, {{pages}} pages. Kept with the form',
  'bo.paper.dlg.held.lead': 'Subscription {{reference}}, {{holder}}.',
  'bo.paper.held.lock':
    '« Record the paper signature » is no longer offered while the file is refused.',
  'bo.paper.tl.held': 'Paper signature not recorded: file refused',
  'bo.paper.tl.held.meta': 'Compliance, on {{date}}. The task « Record a paper signature » closed',
  'bo.paper.tl.decide': 'Decide the order',
  'bo.paper.tl.decide.meta': 'Middle office, task « Decide the open orders » of {{date}}',
  'bo.paper.held.side.title': 'If you reject the subscription',
  'bo.paper.held.side.note':
    'The usual way: an internal reason, and a shareable one, the only one sent to the client and their adviser. The form stays in « Documents », and the history keeps its filing.',
  'bo.paper.dlg.held.title': 'The signature is not recorded: file refused',
  'bo.paper.dlg.held.text':
    'Compliance has just refused the investor file of {{holder}}. No signature is recorded on their orders any more. The form stays in « Documents », with no value as a signature.',
  'bo.paper.dlg.held.text.mandate':
    'Compliance has just refused the investor file of {{holder}}. No signature is recorded on their orders any more. The form and the mandate stay in « Documents », with no value as a signature.',
  'bo.paper.dlg.held.kept':
    'The day and the reason typed are not kept: nothing was recorded. Close to go back to the subscription.',
}

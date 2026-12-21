// Texts of BO-21 for a form signed on paper and filed by the adviser (#243), from pass D3 v107
// `BO-21-papier`, `BO-21-papier-enregistrer` and `BO-21-papier-annule`, and v109's variants. English beside every
// French text.
export const paperFr = {
  'bo.paper.banner.title': 'Bulletin papier déposé par le conseiller',
  'bo.paper.banner.text':
    '{{adviser}} a déposé le bulletin signé à la main, le {{date}} à {{time}}. Seul le middle office enregistre une signature sur papier. En attendant, {{holder}} ne signe plus en ligne et ne modifie plus ses réponses.',
  'bo.paper.banner.text.mandate':
    '{{adviser}} a déposé le bulletin signé à la main et le mandat de prélèvement, le {{date}} à {{time}}. Seul le middle office enregistre une signature sur papier. En attendant, {{holder}} ne signe plus en ligne et ne modifie plus ses réponses.',
  'bo.paper.banner.title.transfer': 'Bulletin papier déposé sans mandat',
  'bo.paper.banner.text.transfer':
    '{{adviser}} a déposé le bulletin signé à la main le {{date}} à {{time}}, et indiqué que {{holder}} n’a pas signé de mandat de prélèvement. Seul le middle office enregistre une signature sur papier. En attendant, {{holder}} ne signe plus en ligne et ne modifie plus ses réponses.',
  'bo.paper.record': 'Enregistrer la signature papier',
  'bo.paper.tab.todo': ', 1 action : enregistrer la signature papier',
  'bo.paper.sig.title': 'Signature',
  'bo.paper.sig.badge': 'Bulletin papier à enregistrer',
  'bo.paper.sig.badge.voided': 'À signer par le porteur',
  'bo.paper.form': 'Bulletin signé sur papier',
  'bo.paper.form.meta': '{{file}}. Déposé par {{adviser}} le {{date}} à {{time}}',
  'bo.paper.form.meta.pages':
    '{{file}}, {{pages}} pages. Déposé par {{adviser}} le {{date}} à {{time}}',
  'bo.paper.mandate': 'Mandat signé sur papier',
  'bo.paper.mandate.debit': 'Mandat de prélèvement signé sur papier',
  'bo.paper.mandate.meta': '{{file}}. Déposé avec le bulletin',
  'bo.paper.mandate.meta.page': '{{file}}, 1 page. Déposé avec le bulletin',
  'bo.paper.mandate.meta.pages': '{{file}}, {{pages}} pages. Déposé avec le bulletin',
  'bo.paper.mandate.meta.replaces': '{{file}}. Remplace le mandat en ligne',
  'bo.paper.mandate.meta.replaces.page': '{{file}}, 1 page. Remplace le mandat en ligne',
  'bo.paper.mandate.meta.replaces.pages': '{{file}}, {{pages}} pages. Remplace le mandat en ligne',
  'bo.paper.nomandate': 'Mandat de prélèvement',
  'bo.paper.nomandate.value': 'Aucun',
  'bo.paper.nomandate.sub':
    'Le paiement passera au virement de {{total}}. {{holder}} en sera informé dans son espace.',
  'bo.paper.nomandate.sub.turned':
    'Le paiement est passé au virement de {{total}} au dépôt, le {{date}} à {{time}}. {{holder}} en a été informé dans son espace.',
  'bo.paper.nomandate.sub.recorded': '{{holder}} a été informé du virement dans son espace',
  'bo.paper.sig.badge.recorded': 'Signée hors ligne',
  'bo.paper.recorded.text':
    'Bulletin signé sur papier par {{holder}}, reçu le {{date}}. Enregistré par {{name}}',
  'bo.paper.signed': 'Signé le',
  'bo.paper.signed.read': 'Lu sur le bulletin',
  'bo.paper.signed.corrected': 'Jour corrigé',
  'bo.paper.signed.entered': 'Jour saisi par le middle office',
  'bo.paper.reason': 'Motif',
  'bo.paper.reason.value': '« {{reason}} »',
  'bo.paper.reason.by': '{{name}}, le {{date}} à {{time}}',
  'bo.paper.recorded.change.note':
    'La signature vaut pour l’ordre tel qu’il est. Une correction demandera à {{holder}} de signer l’ordre corrigé, en ligne ou sur un nouveau bulletin.',
  'bo.paper.see': 'Voir',
  'bo.paper.see.label': 'Voir : {{title}}',
  'bo.paper.received': 'Reçu le',
  'bo.paper.received.read': 'Lu sur le bulletin, page {{page}}',
  'bo.paper.received.read.nopage': 'Lu sur le bulletin',
  'bo.paper.received.typed': 'Déclaré par le conseiller',
  'bo.paper.reading': 'Lecture automatique au dépôt',
  'bo.paper.reading.form': 'Bulletin : {{n}} points conformes',
  'bo.paper.reading.form.what': 'Souscripteur, fonds et part, montant et frais, signature datée',
  'bo.paper.reading.mandate': 'Mandat : {{n}} points conformes',
  'bo.paper.reading.mandate.what': 'Titulaire, compte du dossier, signature',
  'bo.paper.ask':
    'Si un scan ne convient pas, ouvrez une demande à {{adviser}}, qui déposera un nouveau bulletin.',
  'bo.paper.decl.title': 'Déclarations',
  'bo.paper.decl.accepted': 'Acceptées',
  'bo.paper.decl.accepted.by': 'Par {{holder}}, dans son espace, le {{date}}',
  'bo.paper.decl.none': 'Aucune déclaration acceptée',
  'bo.paper.decl.attested': 'Adéquation',
  'bo.paper.decl.attested.by': 'Attestée par {{name}} le {{date}} à {{time}}',
  'bo.paper.decl.note':
    'Le bulletin papier ne remplace que la signature. Les déclarations restent celles du porteur : personne ne les saisit pour lui.',
  'bo.paper.side': 'Suite de la souscription',
  'bo.paper.next': 'Ce qui se passe ensuite',
  'bo.paper.tl.attested': 'Adéquation attestée',
  'bo.paper.tl.attested.meta': '{{name}}, le {{date}} à {{time}}',
  'bo.paper.tl.filed': 'Bulletin signé sur papier déposé',
  'bo.paper.tl.filed.mandate': 'Bulletin signé sur papier déposé, avec le mandat',
  'bo.paper.tl.filed.transfer': 'Bulletin signé sur papier déposé, sans mandat',
  'bo.paper.tl.filed.meta': '{{name}}. Reçu le {{received}}, déposé le {{date}} à {{time}}',
  'bo.paper.tl.filed.at': '{{name}}, le {{date}} à {{time}}',
  'bo.paper.tl.record': 'Signature papier à enregistrer',
  'bo.paper.tl.record.meta': 'Middle office, tâche du {{date}}',
  'bo.paper.tl.record.meta.transfer':
    'Middle office, tâche du {{date}}. Le paiement passe alors au virement',
  'bo.paper.tl.recorded': 'Signée hors ligne',
  'bo.paper.tl.recorded.meta.transfer':
    'Enregistrée par {{name}} le {{date}} à {{time}}. Paiement passé au virement, la tâche est fermée',
  'bo.paper.tl.recorded.meta':
    'Enregistrée par {{name}} le {{date}} à {{time}}. La tâche est fermée',
  'bo.paper.tl.review.now': 'Middle office, comme une souscription signée en ligne',
  'bo.paper.tl.debit': 'Prélèvement sur le mandat papier',
  'bo.paper.tl.debit.meta': 'Après votre décision',
  'bo.paper.tl.turned': 'Paiement passé au virement : bulletin sans mandat',
  'bo.paper.tl.turned.meta': 'Automatique, au dépôt du bulletin',
  'bo.paper.tl.transfer': 'Virement de {{total}} à recevoir',
  'bo.paper.tl.transfer.meta': 'De {{holder}}, avec la référence de la souscription',
  'bo.paper.tl.review': 'À contrôler',
  'bo.paper.tl.review.meta': 'L’historique indiquera « Signée hors ligne »',
  'bo.paper.tl.review.after': 'Après la signature',
  'bo.paper.tl.voided': 'Bulletin papier annulé : souscription corrigée',
  'bo.paper.tl.voided.meta':
    'Par {{name}}, le {{date}} à {{time}}. La tâche du middle office est close',
  'bo.paper.tl.voided.meta.noreason':
    'Par {{name}}, le {{date}} à {{time}}, sans motif. La tâche du middle office est close',
  'bo.paper.tl.sign': 'En attente de signature',
  'bo.paper.tl.sign.meta': '{{holder}}, en ligne ou sur un nouveau bulletin',
  'bo.paper.change.title': 'Si l’ordre change',
  'bo.paper.change.note':
    'Une correction de l’ordre annule ce bulletin : il a été lu contre l’ordre tel qu’il est. {{holder}} devra signer l’ordre corrigé, en ligne ou sur un nouveau bulletin.',
  // Voided by a correction (D3 v107 `BO-21-papier-annule`)
  'bo.paper.voided.title': 'Bulletin papier annulé : souscription corrigée',
  'bo.paper.voided.text':
    '{{name}} a corrigé l’ordre le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.me':
    'Vous avez corrigé l’ordre le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.fee.down':
    '{{name}} a ramené les droits d’entrée à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.fee.down.me':
    'Vous avez ramené les droits d’entrée à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.fee.up':
    '{{name}} a porté les droits d’entrée à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.fee.up.me':
    'Vous avez porté les droits d’entrée à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.amount.down':
    '{{name}} a ramené le montant à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.amount.down.me':
    'Vous avez ramené le montant à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.amount.up':
    '{{name}} a porté le montant à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.amount.up.me':
    'Vous avez porté le montant à {{after}} le {{date}} à {{time}}. Le bulletin déposé par {{adviser}} portait {{before}} : il ne correspond plus à l’ordre, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.noreason':
    '{{name}} a corrigé l’ordre le {{date}} à {{time}}, sans motif. Le bulletin déposé par {{adviser}} a été lu contre l’ordre d’avant : il ne vaut plus, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.text.noreason.me':
    'Vous avez corrigé l’ordre le {{date}} à {{time}}, sans motif. Le bulletin déposé par {{adviser}} a été lu contre l’ordre d’avant : il ne vaut plus, et la tâche « Enregistrer une signature papier » est close. {{holder}} signe l’ordre corrigé dans son espace, ou son conseiller dépose un nouveau bulletin signé.',
  'bo.paper.voided.none':
    'Aucune signature enregistrée. Le bulletin papier a été lu contre l’ordre avant la correction de {{name}} : il ne vaut plus pour cet ordre.',
  'bo.paper.voided.none.me':
    'Aucune signature enregistrée. Le bulletin papier a été lu contre l’ordre avant votre correction : il ne vaut plus pour cet ordre.',
  'bo.paper.voided.form': 'Bulletin signé sur papier, annulé',
  'bo.paper.voided.form.meta':
    '{{file}}. Déposé par {{adviser}} le {{date}} à {{time}}, annulé le {{vdate}} à {{vtime}}',
  'bo.paper.voided.form.meta.sameday':
    '{{file}}. Déposé par {{adviser}} le {{date}} à {{time}}, annulé à {{vtime}}',
  'bo.paper.voided.mandate': 'Mandat signé sur papier, annulé avec le bulletin',
  'bo.paper.voided.mandate.meta': '{{file}}. Gardé dans « Documents »',
  'bo.paper.voided.change': 'Correction',
  'bo.paper.voided.change.entryFeeBp': 'Droits d’entrée : {{before}} puis {{after}}',
  'bo.paper.voided.change.amount': 'Montant : {{before}} puis {{after}}',
  'bo.paper.voided.change.other': 'Ordre corrigé',
  'bo.paper.voided.change.by':
    'Par {{name}}, le {{date}} à {{time}}. Aucun motif saisi. Le détail est dans l’historique',
  'bo.paper.voided.change.by.reason':
    'Par {{name}}, le {{date}} à {{time}}. Motif : « {{reason}} »',
  'bo.paper.voided.you': 'vous',
  'bo.paper.again.title': 'Pour un nouveau bulletin',
  'bo.paper.again.note':
    '{{adviser}} peut de nouveau déposer un bulletin, signé sur l’ordre corrigé. Un bulletin annulé ne revient pas, même si l’ordre reprend ses valeurs d’avant.',
  // The dialog (D3 v107 `BO-21-papier-enregistrer`)
  'bo.paper.dlg.title': 'Enregistrer une signature papier',
  'bo.paper.dlg.lead':
    'Souscription {{reference}}, {{holder}}. Vérifiez les scans déposés par son conseiller.',
  'bo.paper.dlg.lead.one':
    'Souscription {{reference}}, {{holder}}. Vérifiez le scan déposé par son conseiller.',
  'bo.paper.dlg.reading': 'Lecture automatique au dépôt : {{n}} points conformes',
  'bo.paper.dlg.reading.todo':
    'Lecture automatique au dépôt : {{n}} points conformes, {{m}} à vérifier',
  'bo.paper.dlg.reading.form':
    'Bulletin : souscripteur, fonds et part, {{amount}} et {{fee}} de droits d’entrée, {{sig}}.',
  'bo.paper.dlg.reading.one':
    'Souscripteur, fonds et part, {{amount}} et {{fee}} de droits d’entrée, {{sig}}.',
  'bo.paper.dlg.reading.sig': 'signature datée du {{signedOn}}',
  'bo.paper.dlg.reading.sig.page': 'signature datée du {{signedOn}} page {{page}}',
  'bo.paper.dlg.reading.sig.noday': 'signature sans jour lisible',
  'bo.paper.dlg.reading.sig.noday.page': 'signature page {{page}} sans jour lisible',
  'bo.paper.dlg.reading.mandate': 'Mandat : titulaire, compte du dossier, signature.',
  'bo.paper.dlg.reading.check': 'À vérifier sur les scans avant d’enregistrer.',
  'bo.paper.dlg.reading.check.one': 'À vérifier sur le scan avant d’enregistrer.',
  'bo.paper.dlg.signed': 'Signé le',
  'bo.paper.dlg.signed.help':
    'Lue page {{page}}, à côté de la signature. Pas avant l’attestation du {{date}}.',
  'bo.paper.dlg.signed.help.nopage':
    'Lue à côté de la signature. Pas avant l’attestation du {{date}}.',
  'bo.paper.dlg.signed.read': 'Lue page {{page}}, à côté de la signature : {{day}}.',
  'bo.paper.dlg.signed.read.nopage': 'Lue à côté de la signature : {{day}}.',
  'bo.paper.dlg.signed.none':
    'Saisi par vous : la lecture n’a pas trouvé de jour à côté de la signature. Pas avant l’attestation du {{date}}.',
  'bo.paper.dlg.transfer.title': 'Le paiement passe au virement',
  'bo.paper.dlg.transfer.text':
    'Pas de mandat signé sur papier, d’après {{adviser}}. En enregistrant, vous passez l’ordre au virement de {{total}} ; {{holder}} en est informé dans son espace.',
  'bo.paper.dlg.error.title': 'La signature n’est pas enregistrée',
  'bo.paper.dlg.error.failed':
    'Le service n’a pas répondu et rien n’a changé dans la souscription. Votre saisie est gardée : réessayez.',
  'bo.paper.dlg.error.kept':
    '{{error}} Rien n’a changé dans la souscription. Votre saisie est gardée.',
  'bo.paper.dlg.retry': 'Réessayer',
  'bo.paper.dlg.reason': 'Motif',
  'bo.paper.dlg.reason.help': 'Obligatoire. Il reste dans l’historique avec votre nom.',
  'bo.paper.dlg.reason.default': 'Bulletin vérifié sur le scan déposé par le conseiller.',
  'bo.paper.dlg.reason.default.mandate':
    'Bulletin et mandat vérifiés sur les scans déposés par le conseiller.',
  'bo.paper.dlg.reason.default.transfer':
    'Bulletin vérifié sur le scan déposé par le conseiller. Pas de mandat papier.',
  'bo.paper.dlg.note.transfer':
    'La souscription passera à « À contrôler » et la tâche se fermera. L’historique indiquera « Signée hors ligne », puis « Paiement passé au virement : bulletin sans mandat ».',
  'bo.paper.dlg.note.turned':
    'La souscription passera à « À contrôler », son historique indiquera « Signée hors ligne » et la tâche se fermera. Le paiement reste au virement.',
  'bo.paper.dlg.note':
    'La souscription passera à « À contrôler », son historique indiquera « Signée hors ligne » et la tâche se fermera.',
  'bo.paper.dlg.note.mandate':
    'La souscription passera à « À contrôler », son historique indiquera « Signée hors ligne » et la tâche se fermera. Le mandat papier remplace le mandat en ligne.',
  'bo.paper.dlg.submit': 'Enregistrer la signature',
  // Outcomes and history
  'bo.done.subscription.record_offline_signature':
    'Signature papier enregistrée. La souscription est à contrôler.',
  'bo.event.subscription_signed_offline': 'Signée hors ligne',
  'bo.sign.done.paper':
    'Bulletin signé sur papier par {{name}}, reçu le {{date}}. Enregistré par {{by}}',
  'bo.error.invalid.documentId.not_waiting':
    'Ce bulletin n’attend plus d’enregistrement : l’ordre a changé ou un autre bulletin a été déposé.',
  'bo.error.invalid.mandateDocumentId.not_waiting':
    'Ce mandat n’est pas celui d’un bulletin qui attend d’être enregistré.',
  'bo.compose.paper.lock':
    'Un bulletin papier attend d’être enregistré : la demande va au conseiller qui l’a déposé. {{holder}} ne modifie plus rien en ligne d’ici là.',
  'bo.compose.paper.when.status':
    'La souscription reste « En attente de signature » : c’est le bulletin papier qui attend. {{adviser}} devient la personne attendue pour cette demande.',
  'bo.compose.paper.when.notice':
    'La notification et l’e-mail disent qu’un élément est attendu, jamais lequel. Le message se lit dans son espace partenaire.',
  'bo.compose.paper.when.answer':
    'Sa réponse arrive dans l’onglet « Demandes ». Votre tâche « Enregistrer une signature papier » reste ouverte.',
  'bo.compose.paper.when.closes':
    'La demande se ferme d’elle-même quand le bulletin est enregistré ou annulé : elle n’attend alors plus rien.',
  'bo.compose.paper.when.silence': 'Sans réponse : rappels au conseiller selon les paramètres.',
  'bo.error.invalid.addressee.adviser_only':
    'Pendant qu’un bulletin papier attend, la demande va à son conseiller.',
  'bo.error.invalid.signedOn.invalid': 'Saisissez la date de signature au format JJ/MM/AAAA.',
  'bo.error.invalid.signedOn.future': 'La date de signature est après aujourd’hui.',
  'bo.event.signed_offline.read': 'Signé le {{date}}, lu sur le bulletin',
  'bo.event.signed_offline.corrected': 'Signé le {{date}}, jour corrigé',
  'bo.event.signed_offline.entered': 'Signé le {{date}}, jour saisi par le middle office',
  'bo.event.signed_offline.reason': '{{day}}. Motif : « {{reason}} »',
  'bo.event.with_status': '{{event}}, statut « {{status}} »',
  'bo.event.subscription_payment_method_changed.paper_without_mandate':
    'Paiement passé au virement : bulletin sans mandat',
  'bo.event.paper_filed.sub': 'Reçu le {{date}}, {{from}}',
  'bo.event.paper_filed.sub.mandate': 'Avec le mandat de prélèvement. Reçu le {{date}}, {{from}}',
  'bo.event.paper_filed.read': 'lu sur le bulletin, page {{page}}',
  'bo.event.paper_filed.read.nopage': 'lu sur le bulletin',
  'bo.event.paper_filed.typed': 'déclaré par le conseiller',
  'bo.error.invalid.signedOn.before_attestation':
    'Ce jour précède l’attestation d’adéquation du {{date}} : le bulletin n’a pas pu être signé avant.',
  'bo.error.invalid.signedOn.after_receipt':
    'La date de signature est après la réception du bulletin.',
  'bo.error.invalid.receivedAt.out_of_range': 'La date de réception est hors de la vie de l’ordre.',
  'bo.error.invalid.documentId.already_used': 'Ce bulletin a déjà servi à une signature.',
  'bo.error.invalid.mandateDocumentId.already_used': 'Ce mandat a déjà servi à une signature.',
  'bo.error.invalid.mandateDocumentId.not_direct_debit':
    'L’ordre ne se paie plus par prélèvement : le mandat ne s’applique pas.',
  'bo.error.paper.gone': 'Le bulletin n’attend plus : l’ordre a changé ou un scan a été supprimé.',
  // A signature recorded from paper is written by the back office (D3 v109 `BO-21-papier-historique`)
  'bo.source.post': 'Back-office',
  // The head of BO-21: its gate before the signature, the fee, how the order pays (D3 v107, v109)
  'bo.gate.by.paper': 'Une fois la signature enregistrée',
  'bo.gate.by.signature': 'Après la signature du porteur',
  'bo.sub.amount.fees': 'Droits d’entrée {{fee}}, soit {{amount}}. Total {{total}}',
  'bo.sub.pay': 'Paiement',
  'bo.sub.pay.direct_debit': 'Prélèvement',
  'bo.sub.pay.transfer': 'Virement',
  'bo.sub.pay.paper': 'Prélèvement, sur mandat signé sur papier',
  'bo.sub.pay.nomandate': 'Prélèvement, sans mandat signé',
  'bo.sub.pay.nomandate.sub': 'Passe au virement quand la signature est enregistrée',
  'bo.sub.pay.turned.sub': 'Passé au virement au dépôt du bulletin, sans mandat',
  'bo.sub.pay.recorded': 'Virement, sans mandat signé',
  'bo.sub.pay.recorded.sub':
    'Passé au virement à l’enregistrement de la signature, le {{date}} à {{time}}',
  'bo.sub.signed.paper': '{{date}}, sur papier',
  'bo.sub.signed.paper.by': 'Enregistrée par {{name}} le {{date}} à {{time}}',
} as const

export const paperEn: Record<keyof typeof paperFr, string> = {
  'bo.paper.banner.title': 'Paper form filed by the adviser',
  'bo.paper.banner.text':
    '{{adviser}} filed the form signed by hand on {{date}} at {{time}}. Only the middle office records a signature on paper. Meanwhile, {{holder}} no longer signs online or changes their answers.',
  'bo.paper.banner.text.mandate':
    '{{adviser}} filed the form signed by hand and the direct debit mandate on {{date}} at {{time}}. Only the middle office records a signature on paper. Meanwhile, {{holder}} no longer signs online or changes their answers.',
  'bo.paper.banner.title.transfer': 'Paper form filed without a mandate',
  'bo.paper.banner.text.transfer':
    '{{adviser}} filed the form signed by hand on {{date}} at {{time}}, and said that {{holder}} signed no direct debit mandate. Only the middle office records a signature on paper. Meanwhile, {{holder}} no longer signs online or changes their answers.',
  'bo.paper.record': 'Record the paper signature',
  'bo.paper.tab.todo': ', 1 action: record the paper signature',
  'bo.paper.sig.title': 'Signature',
  'bo.paper.sig.badge': 'Paper form to record',
  'bo.paper.sig.badge.voided': 'To be signed by the holder',
  'bo.paper.form': 'Form signed on paper',
  'bo.paper.form.meta': '{{file}}. Filed by {{adviser}} on {{date}} at {{time}}',
  'bo.paper.form.meta.pages':
    '{{file}}, {{pages}} pages. Filed by {{adviser}} on {{date}} at {{time}}',
  'bo.paper.mandate': 'Mandate signed on paper',
  'bo.paper.mandate.debit': 'Direct debit mandate signed on paper',
  'bo.paper.mandate.meta': '{{file}}. Filed with the form',
  'bo.paper.mandate.meta.page': '{{file}}, 1 page. Filed with the form',
  'bo.paper.mandate.meta.pages': '{{file}}, {{pages}} pages. Filed with the form',
  'bo.paper.mandate.meta.replaces': '{{file}}. Replaces the online mandate',
  'bo.paper.mandate.meta.replaces.page': '{{file}}, 1 page. Replaces the online mandate',
  'bo.paper.mandate.meta.replaces.pages': '{{file}}, {{pages}} pages. Replaces the online mandate',
  'bo.paper.nomandate': 'Direct debit mandate',
  'bo.paper.nomandate.value': 'None',
  'bo.paper.nomandate.sub':
    'The payment will turn to a transfer of {{total}}. {{holder}} will be told in their space.',
  'bo.paper.nomandate.sub.turned':
    'The payment turned to a transfer of {{total}} when the form was filed, on {{date}} at {{time}}. {{holder}} was told in their space.',
  'bo.paper.nomandate.sub.recorded': '{{holder}} was told about the transfer in their space',
  'bo.paper.sig.badge.recorded': 'Signed offline',
  'bo.paper.recorded.text':
    'Form signed on paper by {{holder}}, received on {{date}}. Recorded by {{name}}',
  'bo.paper.signed': 'Signed on',
  'bo.paper.signed.read': 'Read on the form',
  'bo.paper.signed.corrected': 'Day corrected',
  'bo.paper.signed.entered': 'Day entered by the middle office',
  'bo.paper.reason': 'Reason',
  'bo.paper.reason.value': '“{{reason}}”',
  'bo.paper.reason.by': '{{name}}, on {{date}} at {{time}}',
  'bo.paper.recorded.change.note':
    'The signature stands for the order as it is. A correction will ask {{holder}} to sign the corrected order, online or on a new form.',
  'bo.paper.see': 'View',
  'bo.paper.see.label': 'View: {{title}}',
  'bo.paper.received': 'Received on',
  'bo.paper.received.read': 'Read on the form, page {{page}}',
  'bo.paper.received.read.nopage': 'Read on the form',
  'bo.paper.received.typed': 'Stated by the adviser',
  'bo.paper.reading': 'Automatic reading at filing',
  'bo.paper.reading.form': 'Form: {{n}} points conform',
  'bo.paper.reading.form.what':
    'Subscriber, fund and share class, amount and fees, dated signature',
  'bo.paper.reading.mandate': 'Mandate: {{n}} points conform',
  'bo.paper.reading.mandate.what': 'Holder, account of the file, signature',
  'bo.paper.ask':
    'If a scan is not right, open a request to {{adviser}}, who will file a new form.',
  'bo.paper.decl.title': 'Declarations',
  'bo.paper.decl.accepted': 'Accepted',
  'bo.paper.decl.accepted.by': 'By {{holder}}, in their space, on {{date}}',
  'bo.paper.decl.none': 'No declaration accepted',
  'bo.paper.decl.attested': 'Suitability',
  'bo.paper.decl.attested.by': 'Attested by {{name}} on {{date}} at {{time}}',
  'bo.paper.decl.note':
    'The paper form replaces the signature only. The declarations remain the holder’s: nobody enters them for them.',
  'bo.paper.side': 'What follows for the subscription',
  'bo.paper.next': 'What happens next',
  'bo.paper.tl.attested': 'Suitability attested',
  'bo.paper.tl.attested.meta': '{{name}}, on {{date}} at {{time}}',
  'bo.paper.tl.filed': 'Form signed on paper filed',
  'bo.paper.tl.filed.mandate': 'Form signed on paper filed, with the mandate',
  'bo.paper.tl.filed.transfer': 'Form signed on paper filed, without a mandate',
  'bo.paper.tl.filed.meta': '{{name}}. Received on {{received}}, filed on {{date}} at {{time}}',
  'bo.paper.tl.filed.at': '{{name}}, on {{date}} at {{time}}',
  'bo.paper.tl.record': 'Paper signature to record',
  'bo.paper.tl.record.meta': 'Middle office, task of {{date}}',
  'bo.paper.tl.record.meta.transfer':
    'Middle office, task of {{date}}. The payment then turns to a transfer',
  'bo.paper.tl.recorded': 'Signed offline',
  'bo.paper.tl.recorded.meta.transfer':
    'Recorded by {{name}} on {{date}} at {{time}}. Payment turned to a transfer, the task is closed',
  'bo.paper.tl.recorded.meta': 'Recorded by {{name}} on {{date}} at {{time}}. The task is closed',
  'bo.paper.tl.review.now': 'Middle office, as a subscription signed online',
  'bo.paper.tl.debit': 'Direct debit on the paper mandate',
  'bo.paper.tl.debit.meta': 'After your decision',
  'bo.paper.tl.turned': 'Payment turned to a transfer: form with no mandate',
  'bo.paper.tl.turned.meta': 'Automatic, when the form was filed',
  'bo.paper.tl.transfer': 'Transfer of {{total}} to receive',
  'bo.paper.tl.transfer.meta': 'From {{holder}}, with the subscription’s reference',
  'bo.paper.tl.review': 'To check',
  'bo.paper.tl.review.meta': 'The history will show “Signed offline”',
  'bo.paper.tl.review.after': 'After the signature',
  'bo.paper.tl.voided': 'Paper form voided: subscription corrected',
  'bo.paper.tl.voided.meta':
    'By {{name}}, on {{date}} at {{time}}. The middle office’s task is closed',
  'bo.paper.tl.voided.meta.noreason':
    'By {{name}}, on {{date}} at {{time}}, with no reason. The middle office’s task is closed',
  'bo.paper.tl.sign': 'Awaiting signature',
  'bo.paper.tl.sign.meta': '{{holder}}, online or on a new form',
  'bo.paper.change.title': 'If the order changes',
  'bo.paper.change.note':
    'A correction of the order voids this form: it was read against the order as it stands. {{holder}} will have to sign the corrected order, online or on a new form.',
  'bo.paper.voided.title': 'Paper form voided: subscription corrected',
  'bo.paper.voided.text':
    '{{name}} corrected the order on {{date}} at {{time}}. The form filed by {{adviser}} no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.me':
    'You corrected the order on {{date}} at {{time}}. The form filed by {{adviser}} no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.fee.down':
    '{{name}} lowered the entry fee to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.fee.down.me':
    'You lowered the entry fee to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.fee.up':
    '{{name}} raised the entry fee to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.fee.up.me':
    'You raised the entry fee to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.amount.down':
    '{{name}} lowered the amount to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.amount.down.me':
    'You lowered the amount to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.amount.up':
    '{{name}} raised the amount to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.amount.up.me':
    'You raised the amount to {{after}} on {{date}} at {{time}}. The form filed by {{adviser}} showed {{before}}: it no longer matches the order, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.noreason':
    '{{name}} corrected the order on {{date}} at {{time}}, with no reason. The form filed by {{adviser}} was read against the former order: it no longer stands, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.text.noreason.me':
    'You corrected the order on {{date}} at {{time}}, with no reason. The form filed by {{adviser}} was read against the former order: it no longer stands, and the task “Record a paper signature” is closed. {{holder}} signs the corrected order in their space, or their adviser files a new signed form.',
  'bo.paper.voided.none':
    'No signature recorded. The paper form was read against the order before the correction by {{name}}: it no longer stands for this order.',
  'bo.paper.voided.none.me':
    'No signature recorded. The paper form was read against the order before your correction: it no longer stands for this order.',
  'bo.paper.voided.form': 'Form signed on paper, voided',
  'bo.paper.voided.form.meta':
    '{{file}}. Filed by {{adviser}} on {{date}} at {{time}}, voided on {{vdate}} at {{vtime}}',
  'bo.paper.voided.form.meta.sameday':
    '{{file}}. Filed by {{adviser}} on {{date}} at {{time}}, voided at {{vtime}}',
  'bo.paper.voided.mandate': 'Mandate signed on paper, voided with the form',
  'bo.paper.voided.mandate.meta': '{{file}}. Kept in “Documents”',
  'bo.paper.voided.change': 'Correction',
  'bo.paper.voided.change.entryFeeBp': 'Entry fee: {{before}} then {{after}}',
  'bo.paper.voided.change.amount': 'Amount: {{before}} then {{after}}',
  'bo.paper.voided.change.other': 'Order corrected',
  'bo.paper.voided.change.by':
    'By {{name}}, on {{date}} at {{time}}. No reason entered. The detail is in the history',
  'bo.paper.voided.change.by.reason': 'By {{name}}, on {{date}} at {{time}}. Reason: “{{reason}}”',
  'bo.paper.voided.you': 'you',
  'bo.paper.again.title': 'For a new form',
  'bo.paper.again.note':
    '{{adviser}} may file a form again, signed on the corrected order. A voided form does not come back, even if the order returns to its former values.',
  'bo.paper.dlg.title': 'Record a paper signature',
  'bo.paper.dlg.lead':
    'Subscription {{reference}}, {{holder}}. Check the scans filed by their adviser.',
  'bo.paper.dlg.lead.one':
    'Subscription {{reference}}, {{holder}}. Check the scan filed by their adviser.',
  'bo.paper.dlg.reading': 'Automatic reading at filing: {{n}} points conform',
  'bo.paper.dlg.reading.todo': 'Automatic reading at filing: {{n}} points conform, {{m}} to check',
  'bo.paper.dlg.reading.form':
    'Form: subscriber, fund and share class, {{amount}} and {{fee}} entry fee, {{sig}}.',
  'bo.paper.dlg.reading.one':
    'Subscriber, fund and share class, {{amount}} and {{fee}} entry fee, {{sig}}.',
  'bo.paper.dlg.reading.sig': 'signature dated {{signedOn}}',
  'bo.paper.dlg.reading.sig.page': 'signature dated {{signedOn}} on page {{page}}',
  'bo.paper.dlg.reading.sig.noday': 'signature with no readable day',
  'bo.paper.dlg.reading.sig.noday.page': 'signature on page {{page}} with no readable day',
  'bo.paper.dlg.reading.mandate': 'Mandate: holder, account of the file, signature.',
  'bo.paper.dlg.reading.check': 'To check on the scans before recording.',
  'bo.paper.dlg.reading.check.one': 'To check on the scan before recording.',
  'bo.paper.dlg.signed': 'Signed on',
  'bo.paper.dlg.signed.help':
    'Read on page {{page}}, next to the signature. Not before the attestation of {{date}}.',
  'bo.paper.dlg.signed.help.nopage':
    'Read next to the signature. Not before the attestation of {{date}}.',
  'bo.paper.dlg.signed.read': 'Read on page {{page}}, next to the signature: {{day}}.',
  'bo.paper.dlg.signed.read.nopage': 'Read next to the signature: {{day}}.',
  'bo.paper.dlg.signed.none':
    'Entered by you: the reading found no day next to the signature. Not before the attestation of {{date}}.',
  'bo.paper.dlg.transfer.title': 'The payment turns to a transfer',
  'bo.paper.dlg.transfer.text':
    'No mandate signed on paper, as {{adviser}} said. By recording, you turn the order to a transfer of {{total}}; {{holder}} is told in their space.',
  'bo.paper.dlg.error.title': 'The signature is not recorded',
  'bo.paper.dlg.error.failed':
    'The service did not answer and nothing changed in the subscription. Your input is kept: try again.',
  'bo.paper.dlg.error.kept': '{{error}} Nothing changed in the subscription. Your input is kept.',
  'bo.paper.dlg.retry': 'Try again',
  'bo.paper.dlg.reason': 'Reason',
  'bo.paper.dlg.reason.help': 'Required. It stays in the history with your name.',
  'bo.paper.dlg.reason.default': 'Form checked on the scan filed by the adviser.',
  'bo.paper.dlg.reason.default.mandate':
    'Form and mandate checked on the scans filed by the adviser.',
  'bo.paper.dlg.reason.default.transfer':
    'Form checked on the scan filed by the adviser. No paper mandate.',
  'bo.paper.dlg.note.transfer':
    'The subscription will move to “To check” and the task will close. The history will show “Signed offline”, then “Payment turned to a transfer: form without a mandate”.',
  'bo.paper.dlg.note.turned':
    'The subscription will move to “To check”, its history will show “Signed offline” and the task will close. The payment stays a transfer.',
  'bo.paper.dlg.note':
    'The subscription will move to “To check”, its history will show “Signed offline” and the task will close.',
  'bo.paper.dlg.note.mandate':
    'The subscription will move to “To check”, its history will show “Signed offline” and the task will close. The paper mandate replaces the online mandate.',
  'bo.paper.dlg.submit': 'Record the signature',
  'bo.done.subscription.record_offline_signature':
    'Paper signature recorded. The subscription is to check.',
  'bo.event.subscription_signed_offline': 'Signed offline',
  'bo.sign.done.paper':
    'Form signed on paper by {{name}}, received on {{date}}. Recorded by {{by}}',
  'bo.error.invalid.documentId.not_waiting':
    'This form no longer waits to be recorded: the order changed or another form was filed.',
  'bo.error.invalid.mandateDocumentId.not_waiting':
    'This mandate is not that of a form waiting to be recorded.',
  'bo.compose.paper.lock':
    'A paper form waits to be recorded: the request goes to the adviser who filed it. {{holder}} changes nothing online until then.',
  'bo.compose.paper.when.status':
    'The subscription stays “Awaiting signature”: the paper form is what waits. {{adviser}} becomes the person awaited for this request.',
  'bo.compose.paper.when.notice':
    'The notification and the e-mail say an item is awaited, never which. The message is read in their partner space.',
  'bo.compose.paper.when.answer':
    'Their answer arrives in the “Requests” tab. Your task “Record a paper signature” stays open.',
  'bo.compose.paper.when.closes':
    'The request closes by itself when the form is recorded or voided: it then waits for nothing.',
  'bo.compose.paper.when.silence':
    'Without an answer: reminders to the adviser as set in the parameters.',
  'bo.error.invalid.addressee.adviser_only':
    'While a paper form waits, the request goes to its adviser.',
  'bo.error.invalid.signedOn.invalid': 'Enter the date of signature as DD/MM/YYYY.',
  'bo.error.invalid.signedOn.future': 'The date of signature is after today.',
  'bo.event.signed_offline.read': 'Signed on {{date}}, read on the form',
  'bo.event.signed_offline.corrected': 'Signed on {{date}}, day corrected',
  'bo.event.signed_offline.entered': 'Signed on {{date}}, day entered by the middle office',
  'bo.event.signed_offline.reason': '{{day}}. Reason: “{{reason}}”',
  'bo.event.with_status': '{{event}}, status “{{status}}”',
  'bo.event.subscription_payment_method_changed.paper_without_mandate':
    'Payment turned to a transfer: form without a mandate',
  'bo.event.paper_filed.sub': 'Received on {{date}}, {{from}}',
  'bo.event.paper_filed.sub.mandate':
    'With the direct debit mandate. Received on {{date}}, {{from}}',
  'bo.event.paper_filed.read': 'read on the form, page {{page}}',
  'bo.event.paper_filed.read.nopage': 'read on the form',
  'bo.event.paper_filed.typed': 'stated by the adviser',
  'bo.error.invalid.signedOn.before_attestation':
    'This day is before the suitability attestation of {{date}}: the form cannot have been signed before.',
  'bo.error.invalid.signedOn.after_receipt':
    'The date of signature is after the form was received.',
  'bo.error.invalid.receivedAt.out_of_range': 'The date of receipt is outside the order’s life.',
  'bo.error.invalid.documentId.already_used': 'This form has already served for a signature.',
  'bo.error.invalid.mandateDocumentId.already_used':
    'This mandate has already served for a signature.',
  'bo.error.invalid.mandateDocumentId.not_direct_debit':
    'The order is no longer paid by direct debit: the mandate does not apply.',
  'bo.error.paper.gone': 'The form no longer waits: the order changed or a scan was deleted.',
  'bo.source.post': 'Back office',
  'bo.gate.by.paper': 'Once the signature is recorded',
  'bo.gate.by.signature': 'After the holder signs',
  'bo.sub.amount.fees': 'Entry fee {{fee}}, that is {{amount}}. Total {{total}}',
  'bo.sub.pay': 'Payment',
  'bo.sub.pay.direct_debit': 'Direct debit',
  'bo.sub.pay.transfer': 'Transfer',
  'bo.sub.pay.paper': 'Direct debit, on a mandate signed on paper',
  'bo.sub.pay.nomandate': 'Direct debit, no signed mandate',
  'bo.sub.pay.nomandate.sub': 'Turns to a transfer when the signature is recorded',
  'bo.sub.pay.turned.sub': 'Turned to a transfer when the form was filed, with no mandate',
  'bo.sub.pay.recorded': 'Transfer, no signed mandate',
  'bo.sub.pay.recorded.sub':
    'Turned to a transfer when the signature was recorded, on {{date}} at {{time}}',
  'bo.sub.signed.paper': '{{date}}, on paper',
  'bo.sub.signed.paper.by': 'Recorded by {{name}} on {{date}} at {{time}}',
}

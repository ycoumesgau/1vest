// #972 (D3 v209 `BO-21-email-etats`, `BO-24-dossier-etats`, `BO-94-file-demande`): the middle
// office answers a piece the holder said sent by e-mail (attach it, answer for her account, or
// say it was not found), BO-41's « Demandes » tab, BO-24's due date on a file and BO-94's default
// delay of a request. Texts as the frames write them; `.f` and `.m` follow the holder's civility.
export const emailedFr = {
  'bo.req.state.emailed.f': 'Envoyée par e-mail, selon la cliente',
  'bo.req.state.emailed.m': 'Envoyée par e-mail, selon le client',
  'bo.req.emailed.said':
    '{{name}} indique l’avoir envoyée par e-mail le {{date}} à {{time}}. Les rappels sont arrêtés.',
  'bo.req.emailed.attach': 'Joindre la pièce reçue',
  'bo.req.emailed.reply': 'Répondre pour son compte',
  'bo.req.emailed.notfound': 'Pièce introuvable',
  // State 3: the drop zone under the thread.
  'bo.req.emailed.drop.title': 'Glissez la pièce reçue ici',
  'bo.req.emailed.drop.over': 'Déposez la pièce pour la joindre',
  'bo.req.emailed.drop.hint.f':
    'PDF, JPG ou PNG, 20 Mo au plus. Le fichier joint à l’e-mail de la cliente.',
  'bo.req.emailed.drop.hint.m':
    'PDF, JPG ou PNG, 20 Mo au plus. Le fichier joint à l’e-mail du client.',
  'bo.req.emailed.origin': 'Reçu par e-mail et saisi par 1vest, le {{date}}',
  'bo.req.emailed.sending': 'Envoi de la pièce…',
  'bo.req.emailed.failed': 'La pièce n’est pas partie. Réessayez dans un instant.',
  'bo.req.emailed.content': 'Ce fichier ne convient pas : un PDF, JPG ou PNG de 20 Mo au plus.',
  'bo.req.emailed.message': 'Message à {{name}}',
  'bo.req.emailed.help':
    'Joindre clôt la demande et la tâche. {{name}} et son conseiller voient la pièce et le message, signés « {{me}}, pour le compte de {{name}} ».',
  'bo.req.emailed.help.direct':
    'Joindre clôt la demande et la tâche. {{name}} voit la pièce et le message, signés « {{me}}, pour le compte de {{name}} ».',
  'bo.req.emailed.submit': 'Joindre et clore la demande',
  'bo.req.emailed.missing': 'Déposez la pièce reçue.',
  // « Répondre pour son compte » (BO-21-demandes-pour-compte, as today: no piece).
  'bo.req.reply.label': 'Réponse pour le compte de {{name}}',
  'bo.req.reply.help':
    'Répondre clôt la demande et la tâche. {{name}} voit votre réponse, signée « {{me}}, pour le compte de {{name}} ».',
  'bo.req.reply.submit': 'Envoyer la réponse',
  'bo.req.reply.missing': 'Écrivez la réponse.',
  // State 5: « Pièce introuvable ».
  'bo.req.notfound.title': 'Pièce introuvable dans nos e-mails ?',
  'bo.req.notfound.read': '{{name}} lira sous la demande, dans son espace : « {{sentence}} »',
  'bo.req.notfound.next':
    'Les rappels reprennent : le prochain à l’échéance, le {{date}}. La tâche se ferme. Ce texte est fixe ; pour en dire plus, « Répondre pour son compte ».',
  'bo.req.notfound.next.undated':
    'Les rappels reprennent. La tâche se ferme. Ce texte est fixe ; pour en dire plus, « Répondre pour son compte ».',
  'bo.req.notfound.submit.f': 'Prévenir la cliente',
  'bo.req.notfound.submit.m': 'Prévenir le client',
  'bo.req.notfound.said.f':
    'Pièce introuvable dans nos e-mails, signalée par {{by}} le {{date}} à {{time}}. {{name}} est invitée à la déposer dans son espace.',
  'bo.req.notfound.said.m':
    'Pièce introuvable dans nos e-mails, signalée par {{by}} le {{date}} à {{time}}. {{name}} est invité à la déposer dans son espace.',
  // The schedule of an open request's reminders (states 5 and BO-24 5).
  'bo.req.schedule':
    'Pas encore de réponse. Sans réponse à l’échéance, rappel le {{remind}} ; son conseiller est prévenu le {{adviser}}, puis le middle office le {{office}}.',
  'bo.req.schedule.direct':
    'Pas encore de réponse. Sans réponse à l’échéance, rappel le {{remind}}, puis le middle office le {{office}}.',
  // The holder's fixed sentence, under the request in her space (core's decision on #972).
  // Worded as D1 suite v18 `DossierEnvoyeEmail` draws it, where she reads it (#985).
  'request.email_not_found':
    'Nous n’avons pas retrouvé le document envoyé par e-mail. Merci de le déposer dans votre espace.',
  // The task's line in the queue (state 1).
  'bo.task.emailed.detail.f': '{{subject}} · envoyé par e-mail le {{date}}, selon la cliente',
  'bo.task.emailed.detail.m': '{{subject}} · envoyé par e-mail le {{date}}, selon le client',
  'bo.task.emailed.file': 'dossier investisseur',
  // What the forms did.
  'bo.done.request.attach_emailed': 'Pièce jointe : la demande est close.',
  'bo.done.request.not_found': 'Message envoyé : la demande attend de nouveau sa réponse.',
  'bo.done.request.answer': 'Réponse envoyée : la demande est close.',
  'bo.error.conflict.wrong_status.not_sent_by_email':
    'Cette demande n’est plus indiquée comme envoyée par e-mail.',
  'bo.error.conflict.wrong_status.answered': 'Cette demande a déjà reçu sa réponse.',
  'bo.error.invalid.body.required': 'Écrivez la réponse.',
  // BO-41 « Demandes » (state 6).
  'bo.file.tab.demandes': 'Demandes',
  'bo.file.req.none': 'Aucune demande sur ce dossier.',
  'bo.file.req.unavailable': 'Les demandes de ce dossier ne se lisent pas pour le moment.',
  // BO-24 on a file (`BO-24-dossier-etats`).
  'bo.compose.due.file.help': 'Facultatif. Sans date : dans {{n}} jours, le {{date}}.',
  'bo.compose.due.file.help.one': 'Facultatif. Sans date : dans 1 jour, le {{date}}.',
  'bo.compose.due.file.help.unread': 'Facultatif. Sans date : le délai par défaut des paramètres.',
  'bo.error.invalid.dueOn.past': 'L’échéance ne peut pas être passée.',
  'bo.error.invalid.dueOn.invalid': 'Cette date n’existe pas. Format JJ/MM/AAAA.',
  'bo.error.invalid.dueOn.too_far': 'L’échéance est au plus dans un an.',
  // Under the field, at sending (`BO-24-dossier-etats` 3).
  'bo.compose.due.error.past': 'L’échéance vient au plus tôt aujourd’hui, le {{date}}.',
  'bo.compose.due.error.invalid': 'Cette date n’existe pas. Format JJ/MM/AAAA.',
  'bo.compose.due.error.too_far': 'L’échéance est au plus dans un an, le {{date}}.',
  // On an order (`BO-24-dossier-etats` 6): the date proposed from the same parameter.
  'bo.compose.due.help.proposed': 'Format JJ/MM/AAAA. Date proposée d’après les paramètres.',
  'bo.req.sent.due.default':
    'Envoyée par {{by}} le {{date}} à {{time}}, échéance le {{due}}, par défaut',
  // The record's history (D3 v209 `BO-21-email-etats` 4 and 5).
  'bo.event.document_added.email': 'Pièce reçue par e-mail, jointe',
  'bo.event.request_email_not_found': 'Pièce introuvable dans nos e-mails',
  // BO-94 « File de travail », « Échéance d'une demande ».
  'bo.params.due.title': 'Échéance d’une demande',
  'bo.params.due.label': 'Délai par défaut d’une demande',
  'bo.params.due.unit': 'jours',
  'bo.params.due.help':
    'De 1 à 365 jours, week-ends compris. L’échéance d’une demande envoyée sans date, sur une souscription ou un dossier : le jour de l’envoi plus ce délai.',
  'bo.params.due.example':
    'Avec {{n}} : une demande envoyée le {{today}} sans date attend sa réponse le {{due}}. Les rappels et l’escalade partent de cette échéance.',
  'bo.params.due.change': '{{after}} jours, au lieu de {{before}}',
  'bo.error.invalid.request_due.empty': 'Saisissez un nombre de jours, de 1 à 365.',
  'bo.error.invalid.request_due.range': 'Le délai va de 1 à 365 jours.',
  'bo.error.invalid.request_due.whole': 'Un nombre entier de jours, de 1 à 365.',
  'bo.error.invalid.value.days_1_to_365': 'Le délai va de 1 à 365 jours.',
}

export const emailedEn: Record<keyof typeof emailedFr, string> = {
  'bo.req.state.emailed.f': 'Sent by e-mail, as the client says',
  'bo.req.state.emailed.m': 'Sent by e-mail, as the client says',
  'bo.req.emailed.said':
    '{{name}} says it was sent by e-mail on {{date}} at {{time}}. Reminders are stopped.',
  'bo.req.emailed.attach': 'Attach the document received',
  'bo.req.emailed.reply': 'Answer on their behalf',
  'bo.req.emailed.notfound': 'Document not found',
  'bo.req.emailed.drop.title': 'Drop the document received here',
  'bo.req.emailed.drop.over': 'Drop the document to attach it',
  'bo.req.emailed.drop.hint.f':
    'PDF, JPG or PNG, 20 MB at most. The file attached to the client’s e-mail.',
  'bo.req.emailed.drop.hint.m':
    'PDF, JPG or PNG, 20 MB at most. The file attached to the client’s e-mail.',
  'bo.req.emailed.origin': 'Received by e-mail and entered by 1vest on {{date}}',
  'bo.req.emailed.sending': 'Sending the document…',
  'bo.req.emailed.failed': 'The document did not leave. Try again in a moment.',
  'bo.req.emailed.content': 'This file does not fit: a PDF, JPG or PNG of 20 MB at most.',
  'bo.req.emailed.message': 'Message to {{name}}',
  'bo.req.emailed.help':
    'Attaching closes the request and the task. {{name}} and their adviser see the document and the message, signed “{{me}}, on behalf of {{name}}”.',
  'bo.req.emailed.help.direct':
    'Attaching closes the request and the task. {{name}} sees the document and the message, signed “{{me}}, on behalf of {{name}}”.',
  'bo.req.emailed.submit': 'Attach and close the request',
  'bo.req.emailed.missing': 'Drop the document received.',
  'bo.req.reply.label': 'Answer on behalf of {{name}}',
  'bo.req.reply.help':
    'Answering closes the request and the task. {{name}} sees your answer, signed “{{me}}, on behalf of {{name}}”.',
  'bo.req.reply.submit': 'Send the answer',
  'bo.req.reply.missing': 'Write the answer.',
  'bo.req.notfound.title': 'Document not found in our e-mails?',
  'bo.req.notfound.read': '{{name}} will read under the request, in their space: “{{sentence}}”',
  'bo.req.notfound.next':
    'Reminders resume: the next one at the due date, {{date}}. The task closes. This text is fixed; to say more, “Answer on their behalf”.',
  'bo.req.notfound.next.undated':
    'Reminders resume. The task closes. This text is fixed; to say more, “Answer on their behalf”.',
  'bo.req.notfound.submit.f': 'Let the client know',
  'bo.req.notfound.submit.m': 'Let the client know',
  'bo.req.notfound.said.f':
    'Document not found in our e-mails, reported by {{by}} on {{date}} at {{time}}. {{name}} is asked to upload it in their space.',
  'bo.req.notfound.said.m':
    'Document not found in our e-mails, reported by {{by}} on {{date}} at {{time}}. {{name}} is asked to upload it in their space.',
  'bo.req.schedule':
    'No answer yet. Without an answer by the due date, reminder on {{remind}}; their adviser is told on {{adviser}}, then the middle office on {{office}}.',
  'bo.req.schedule.direct':
    'No answer yet. Without an answer by the due date, reminder on {{remind}}, then the middle office on {{office}}.',
  'request.email_not_found':
    'We could not find the document sent by e-mail. Please upload it in your space.',
  'bo.task.emailed.detail.f': '{{subject}} · sent by e-mail on {{date}}, as the client says',
  'bo.task.emailed.detail.m': '{{subject}} · sent by e-mail on {{date}}, as the client says',
  'bo.task.emailed.file': 'investor file',
  'bo.done.request.attach_emailed': 'Document attached: the request is closed.',
  'bo.done.request.not_found': 'Message sent: the request waits for its answer again.',
  'bo.done.request.answer': 'Answer sent: the request is closed.',
  'bo.error.conflict.wrong_status.not_sent_by_email':
    'This request is no longer marked as sent by e-mail.',
  'bo.error.conflict.wrong_status.answered': 'This request has already been answered.',
  'bo.error.invalid.body.required': 'Write the answer.',
  'bo.file.tab.demandes': 'Requests',
  'bo.file.req.none': 'No request on this file.',
  'bo.file.req.unavailable': 'This file’s requests cannot be read at the moment.',
  'bo.compose.due.file.help': 'Optional. Without a date: in {{n}} days, on {{date}}.',
  'bo.compose.due.file.help.one': 'Optional. Without a date: in 1 day, on {{date}}.',
  'bo.compose.due.file.help.unread': 'Optional. Without a date: the default delay of the settings.',
  'bo.error.invalid.dueOn.past': 'The due date cannot be in the past.',
  'bo.error.invalid.dueOn.invalid': 'This date does not exist. Format DD/MM/YYYY.',
  'bo.error.invalid.dueOn.too_far': 'The due date is at most a year ahead.',
  'bo.compose.due.error.past': 'The due date is today at the earliest, {{date}}.',
  'bo.compose.due.error.invalid': 'This date does not exist. Format DD/MM/YYYY.',
  'bo.compose.due.error.too_far': 'The due date is at most a year ahead, {{date}}.',
  'bo.compose.due.help.proposed': 'Format DD/MM/YYYY. Date proposed from the settings.',
  'bo.req.sent.due.default': 'Sent by {{by}} on {{date}} at {{time}}, due on {{due}}, by default',
  'bo.event.document_added.email': 'Piece received by e-mail, attached',
  'bo.event.request_email_not_found': 'Piece not found in our e-mails',
  'bo.params.due.title': 'Due date of a request',
  'bo.params.due.label': 'Default delay of a request',
  'bo.params.due.unit': 'days',
  'bo.params.due.help':
    'From 1 to 365 days, weekends included. The due date of a request sent without a date, on a subscription or a file: the day it is sent plus this delay.',
  'bo.params.due.example':
    'With {{n}}: a request sent on {{today}} without a date expects its answer on {{due}}. Reminders and escalation start from this due date.',
  'bo.params.due.change': '{{after}} days, instead of {{before}}',
  'bo.error.invalid.request_due.empty': 'Enter a number of days, from 1 to 365.',
  'bo.error.invalid.request_due.range': 'The delay runs from 1 to 365 days.',
  'bo.error.invalid.request_due.whole': 'A whole number of days, from 1 to 365.',
  'bo.error.invalid.value.days_1_to_365': 'The delay runs from 1 to 365 days.',
}

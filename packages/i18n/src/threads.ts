// Texts of BO-21's tab « Demandes » as threads (D3 v112 `BO-21-papier-demande-close`, v120
// `BO-21-demandes`, `-repondue`, `BO-21-demande-ordre-change`). The ending of a request names
// what closed it: its answer, the paper form recorded or voided, the order that moved.
export const threadsFr = {
  'bo.req.tab.said.one': ', {{n}} demande ouverte',
  'bo.req.tab.said': ', {{n}} demandes ouvertes',
  'bo.req.refuse.legend': 'Motif du refus',
  'bo.req.refuse.sub': '{{name}}, reçu de {{who}} le {{date}}. La pièce reste visible à gauche.',
  'bo.req.refuse.sub.name': '{{name}}. La pièce reste visible à gauche.',
  'bo.req.refuse.to': 'Message à {{name}}',
  'bo.req.refuse.to.client': 'Message au client',
  'bo.req.refuse.help': 'Prérempli par le motif, modifiable.',
  'bo.req.refuse.with': '{{reason}} : {{message}}',
  'bo.req.refuse.reason.illegible': 'Illisible',
  'bo.req.refuse.reason.incomplete': 'Incomplet',
  'bo.req.refuse.reason.expired': 'Expiré',
  'bo.req.refuse.reason.too_old': 'Trop ancien',
  'bo.req.refuse.reason.not_the_person': 'Ne correspond pas à la personne',
  'bo.req.refuse.reason.not_as_declared': 'Ne correspond pas à la déclaration',
  'bo.req.refuse.reason.wrong_type': 'Mauvais type de document',
  'bo.req.refuse.reason.other': 'Autre',
  'bo.req.refuse.message.illegible':
    'La pièce n’est pas lisible. Merci d’en déposer une version nette.',
  'bo.req.refuse.message.incomplete': 'La pièce est incomplète. Merci de la déposer en entier.',
  'bo.req.refuse.message.expired':
    'La pièce n’est plus valable. Merci d’en déposer une en cours de validité.',
  'bo.req.refuse.message.too_old':
    'La pièce est trop ancienne. Merci d’en déposer une plus récente.',
  'bo.req.refuse.message.not_the_person':
    'La pièce ne correspond pas à la personne concernée. Merci de déposer la sienne.',
  'bo.req.refuse.message.not_as_declared':
    'La pièce ne correspond pas à ce qui a été déclaré. Merci de vérifier et de déposer la bonne.',
  'bo.req.refuse.message.wrong_type':
    'Ce n’est pas le document attendu. Merci de déposer le bon document.',
  'bo.req.tab.pieces.one': ', {{n}} pièce à décider',
  'bo.req.tab.pieces': ', {{n}} pièces à décider',
  'bo.req.tab.pieces.and.one': ' et {{n}} pièce à décider',
  'bo.req.tab.pieces.and': ' et {{n}} pièces à décider',
  'bo.req.ended.pieces.one': '{{ended}}. {{n}} pièce à décider',
  'bo.req.ended.pieces': '{{ended}}. {{n}} pièces à décider',
  'bo.req.piece.wait.compliance': 'À décider par la conformité',
  'bo.req.piece.wait.middle_office': 'À décider par le middle office',
  'bo.req.piece.wait.file':
    'Pièce du dossier : {{who}} l’accepte ou la refuse dans la revue du dossier.',
  'bo.req.piece.wait.file.anyone':
    'Pièce du dossier : la conformité l’accepte ou la refuse dans la revue du dossier.',
  'bo.req.piece.wait.order':
    'Pièce de l’ordre : le middle office l’accepte ou la refuse au contrôle de la souscription.',
  'bo.req.open.title': 'Demandes ouvertes',
  'bo.req.open.sub.one': '1 demande.',
  'bo.req.open.sub': '{{n}} demandes, de la plus récente à la plus ancienne.',
  'bo.req.ended.title': 'Demandes closes',
  'bo.req.ended.sub.one': '1 demande. Ouvrez-la pour relire ses messages et ses pièces.',
  'bo.req.ended.sub':
    '{{n}} demandes, de la plus récente à la plus ancienne. Ouvrez-en une pour relire ses messages et ses pièces.',
  'bo.req.to': 'À {{to}}.',
  'bo.req.sent': 'Envoyée par {{by}} le {{date}} à {{time}}',
  'bo.req.sent.due': 'Envoyée par {{by}} le {{date}} à {{time}}, échéance le {{due}}',
  'bo.req.to.investor': 'Le porteur',
  'bo.req.to.adviser': 'Son conseiller',
  'bo.req.to.other': 'Le destinataire',
  'bo.req.to.role.investor': 'Au porteur.',
  'bo.req.to.role.adviser': 'À son conseiller.',
  'bo.req.to.role.other': 'Au destinataire.',
  'bo.req.to.mid.investor': 'le porteur',
  'bo.req.to.mid.adviser': 'son conseiller',
  'bo.req.to.mid.other': 'le destinataire',
  'bo.req.me': '{{name}} (vous)',
  'bo.req.with.firm': '{{name}}, {{firm}}',
  'bo.req.for': '{{name}}, pour le compte de {{holder}}',
  'bo.req.unknown': 'Une personne',
  'bo.req.waiting': 'Pas encore de réponse.',
  // Above a message, as the canvas writes it (« 12/11/2026, 09:31 »).
  'bo.req.msg.at': '{{date}}, {{time}}',
  // A piece's verdict: « Acceptée le 11/11/2026 à 09:12, par Sarah B. (vous) ».
  'bo.req.piece.when.by': '{{at}}, par {{by}}',
  'bo.req.pieces.unavailable':
    'Certaines pièces de ces messages n’ont pas pu être lues pour le moment : leur nom, leur verdict ou les boutons pour les décider peuvent manquer.',
  'bo.req.kind.funds_origin_evidence': 'Justificatif de l’origine des fonds',
  'bo.req.kind.dismemberment_deed': 'Acte de démembrement des parts',
  'bo.req.kind.voting_rights_clause': 'Clause de répartition des droits de vote',
  'bo.req.kind.translations': 'Traductions des documents',
  'bo.req.kind.beneficial_owners_wealth_origin_evidence':
    'Justificatif de l’origine du patrimoine des bénéficiaires effectifs',
  'bo.req.ended.answered': 'Répondue le {{date}} à {{time}} par {{by}}',
  'bo.req.ended.closed': 'Close le {{date}} à {{time}}',
  'bo.req.end.answered':
    'Répondue le {{date}} à {{time}} par {{by}} : la demande est close. {{to}} ne peut plus y écrire ; pour demander autre chose, ouvrez une nouvelle demande.',
  'bo.req.end.signature_recorded':
    'Demande close le {{date}} à {{time}} : la signature papier est enregistrée, la demande n’attend plus rien.',
  'bo.req.end.filing_voided':
    'Demande close le {{date}} à {{time}} : le bulletin papier est annulé.',
  'bo.req.end.order_moved':
    'Demande close le {{date}} à {{time}} : l’ordre a changé, il est passé à « {{status}} ». La demande n’attend plus rien ; {{them}} ne peut plus y répondre.',
  'bo.req.end.order_moved_since':
    'Demande close le {{date}} à {{time}} : l’ordre a changé de statut. La demande n’attend plus rien ; {{them}} ne peut plus y répondre.',
  'bo.req.end.other': 'Demande close le {{date}} à {{time}}. Elle n’attend plus rien.',
  'bo.req.end.undated': 'Demande close. Elle n’attend plus rien.',
  'bo.req.ended.undated': 'Close',
  'bo.req.unavailable.all':
    'Les demandes de cette souscription n’ont pas pu être lues pour le moment.',
  'bo.req.unavailable.some': 'Certaines demandes n’ont pas pu être lues pour le moment.',
  // The frame beside the threads.
  'bo.req.box.title': 'Ce que devient une demande',
  'bo.req.box.read':
    'Le destinataire la lit et y répond dans son espace. L’e-mail dit seulement qu’un élément est attendu, jamais lequel.',
  'bo.req.box.answer':
    'Sa réponse clôt la demande. Quand la dernière demande ouverte est close, la souscription revient en contrôle et votre tâche se rouvre.',
  'bo.req.box.paper.title': 'Ce que devient la demande',
  'bo.req.box.remind':
    'Sans réponse à l’échéance : un rappel au destinataire. Quelques jours après, son conseiller est prévenu si la demande va au porteur, puis le middle office. Les délais se règlent dans les paramètres.',
  'bo.req.box.paper.signature_recorded':
    'Ouverte pendant qu’un bulletin papier attendait, elle se ferme d’elle-même quand il est enregistré, comme ici, ou annulé : « Demande close le … : le bulletin papier est annulé. »',
  'bo.req.box.paper.filing_voided':
    'Ouverte pendant qu’un bulletin papier attendait, elle se ferme d’elle-même quand il est enregistré, quand il est annulé, comme ici, ou quand l’ordre change de statut.',
  'bo.req.box.paper.order_moved':
    'Ouverte pendant qu’un bulletin papier attendait, elle se ferme d’elle-même quand il est enregistré, quand il est annulé, ou quand l’ordre change de statut, comme ici. La phrase de clôture nomme le nouveau statut.',
  'bo.req.box.paper.waiting':
    'Ouverte pendant que le bulletin papier attend, elle se fermera d’elle-même quand il sera enregistré, quand il sera annulé, ou quand l’ordre changera de statut. La phrase de clôture dira lequel.',
  'bo.req.box.paper.adviser': '{{name}} la voit close dans son espace et ne peut plus y répondre.',
  'bo.req.box.kept': 'Les messages et les pièces restent lisibles ici.',
}

export const threadsEn: Record<keyof typeof threadsFr, string> = {
  'bo.req.tab.said.one': ', {{n}} open request',
  'bo.req.tab.said': ', {{n}} open requests',
  'bo.req.refuse.legend': 'Reason for the refusal',
  'bo.req.refuse.sub':
    '{{name}}, received from {{who}} on {{date}}. The document stays visible on the left.',
  'bo.req.refuse.sub.name': '{{name}}. The document stays visible on the left.',
  'bo.req.refuse.to': 'Message to {{name}}',
  'bo.req.refuse.to.client': 'Message to the client',
  'bo.req.refuse.help': 'Filled in by the reason; you can change it.',
  'bo.req.refuse.with': '{{reason}}: {{message}}',
  'bo.req.refuse.reason.illegible': 'Illegible',
  'bo.req.refuse.reason.incomplete': 'Incomplete',
  'bo.req.refuse.reason.expired': 'Expired',
  'bo.req.refuse.reason.too_old': 'Too old',
  'bo.req.refuse.reason.not_the_person': 'Not the right person',
  'bo.req.refuse.reason.not_as_declared': 'Does not match the declaration',
  'bo.req.refuse.reason.wrong_type': 'Wrong type of document',
  'bo.req.refuse.reason.other': 'Other',
  'bo.req.refuse.message.illegible': 'The document cannot be read. Please upload a clear copy.',
  'bo.req.refuse.message.incomplete': 'The document is incomplete. Please upload all of it.',
  'bo.req.refuse.message.expired': 'The document is no longer valid. Please upload one that is.',
  'bo.req.refuse.message.too_old': 'The document is too old. Please upload a more recent one.',
  'bo.req.refuse.message.not_the_person':
    'The document is not that of the person concerned. Please upload theirs.',
  'bo.req.refuse.message.not_as_declared':
    'The document does not match what was declared. Please check it and upload the right one.',
  'bo.req.refuse.message.wrong_type':
    'This is not the document expected. Please upload the right one.',
  'bo.req.tab.pieces.one': ', {{n}} document to decide',
  'bo.req.tab.pieces': ', {{n}} documents to decide',
  'bo.req.tab.pieces.and.one': ' and {{n}} document to decide',
  'bo.req.tab.pieces.and': ' and {{n}} documents to decide',
  'bo.req.ended.pieces.one': '{{ended}}. {{n}} document to decide',
  'bo.req.ended.pieces': '{{ended}}. {{n}} documents to decide',
  'bo.req.piece.wait.compliance': 'For compliance to decide',
  'bo.req.piece.wait.middle_office': 'For the middle office to decide',
  'bo.req.piece.wait.file':
    'A document of the file: {{who}} accepts or refuses it in the file’s review.',
  'bo.req.piece.wait.file.anyone':
    'A document of the file: compliance accepts or refuses it in the file’s review.',
  'bo.req.piece.wait.order':
    'A document of the order: the middle office accepts or refuses it when checking the subscription.',
  'bo.req.open.title': 'Open requests',
  'bo.req.open.sub.one': '1 request.',
  'bo.req.open.sub': '{{n}} requests, newest first.',
  'bo.req.ended.title': 'Closed requests',
  'bo.req.ended.sub.one': '1 request. Open it to read its messages and documents again.',
  'bo.req.ended.sub':
    '{{n}} requests, from the most recent to the oldest. Open one to read its messages and documents again.',
  'bo.req.to': 'To {{to}}.',
  'bo.req.sent': 'Sent by {{by}} on {{date}} at {{time}}',
  'bo.req.sent.due': 'Sent by {{by}} on {{date}} at {{time}}, due on {{due}}',
  'bo.req.to.investor': 'The holder',
  'bo.req.to.adviser': 'Their adviser',
  'bo.req.to.other': 'The addressee',
  'bo.req.to.role.investor': 'To the holder.',
  'bo.req.to.role.adviser': 'To their adviser.',
  'bo.req.to.role.other': 'To the addressee.',
  'bo.req.to.mid.investor': 'the holder',
  'bo.req.to.mid.adviser': 'their adviser',
  'bo.req.to.mid.other': 'the addressee',
  'bo.req.me': '{{name}} (you)',
  'bo.req.with.firm': '{{name}}, {{firm}}',
  'bo.req.for': '{{name}}, on behalf of {{holder}}',
  'bo.req.unknown': 'Someone',
  'bo.req.waiting': 'No answer yet.',
  'bo.req.msg.at': '{{date}}, {{time}}',
  'bo.req.piece.when.by': '{{at}}, by {{by}}',
  'bo.req.pieces.unavailable':
    'Some documents of these messages could not be read at the moment: their name, their verdict or the buttons to decide them may be missing.',
  'bo.req.kind.funds_origin_evidence': 'Evidence of the origin of the funds',
  'bo.req.kind.dismemberment_deed': 'Deed of dismemberment of the shares',
  'bo.req.kind.voting_rights_clause': 'Voting rights clause',
  'bo.req.kind.translations': 'Translations of the documents',
  'bo.req.kind.beneficial_owners_wealth_origin_evidence':
    'Evidence of the origin of the beneficial owners’ wealth',
  'bo.req.ended.answered': 'Answered on {{date}} at {{time}} by {{by}}',
  'bo.req.ended.closed': 'Closed on {{date}} at {{time}}',
  'bo.req.end.answered':
    'Answered on {{date}} at {{time}} by {{by}}: the request is closed. {{to}} can no longer write in it; to ask something else, open a new request.',
  'bo.req.end.signature_recorded':
    'Request closed on {{date}} at {{time}}: the paper signature is recorded, the request waits for nothing more.',
  'bo.req.end.filing_voided': 'Request closed on {{date}} at {{time}}: the paper form is voided.',
  'bo.req.end.order_moved':
    'Request closed on {{date}} at {{time}}: the order changed, it moved to “{{status}}”. The request waits for nothing more; {{them}} can no longer answer it.',
  'bo.req.end.order_moved_since':
    'Request closed on {{date}} at {{time}}: the order changed status. The request waits for nothing more; {{them}} can no longer answer it.',
  'bo.req.end.other': 'Request closed on {{date}} at {{time}}. It waits for nothing more.',
  'bo.req.end.undated': 'Request closed. It waits for nothing more.',
  'bo.req.ended.undated': 'Closed',
  'bo.req.unavailable.all': 'The requests of this subscription could not be read at the moment.',
  'bo.req.unavailable.some': 'Some requests could not be read at the moment.',
  'bo.req.box.title': 'What becomes of a request',
  'bo.req.box.read':
    'The addressee reads and answers it in their space. The e-mail only says that something is expected, never what.',
  'bo.req.box.answer':
    'Their answer closes the request. When the last open request is closed, the subscription goes back to review and your task opens again.',
  'bo.req.box.paper.title': 'What becomes of the request',
  'bo.req.box.remind':
    'Without an answer by the due day: one reminder to the addressee. Some days later, their adviser is told if the request goes to the holder, then the middle office. The delays are set in the settings.',
  'bo.req.box.paper.signature_recorded':
    'Opened while a paper form was waiting, it closes by itself when the form is recorded, as here, or voided: “Request closed on …: the paper form is voided.”',
  'bo.req.box.paper.filing_voided':
    'Opened while a paper form was waiting, it closes by itself when the form is recorded, when it is voided, as here, or when the order changes status.',
  'bo.req.box.paper.order_moved':
    'Opened while a paper form was waiting, it closes by itself when the form is recorded, when it is voided, or when the order changes status, as here. The closing sentence names the new status.',
  'bo.req.box.paper.waiting':
    'Opened while the paper form waits, it will close by itself when the form is recorded, when it is voided, or when the order changes status. The closing sentence will say which.',
  'bo.req.box.paper.adviser': '{{name}} sees it closed in their space and can no longer answer it.',
  'bo.req.box.kept': 'The messages and documents stay readable here.',
}

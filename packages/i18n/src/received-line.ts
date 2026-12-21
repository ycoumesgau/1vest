// A piece received, once classed, as a line of the order's history (BO-21) and of the record's
// (BO-31): D3 v136, answer 5 (« Document ajouté : Lettre du 10/11/2026 », « Courrier reçu le
// 12/11/2026. Motif : … »; BO-31 with « Correspondance » in the detail).

export const receivedLineFr = {
  'bo.event.document_received': 'Document ajouté : {{title}}',
  'bo.event.document_received.untitled': 'Document ajouté',
  'bo.event.document_received.post': 'Courrier reçu le {{date}}.',
  'bo.event.document_received.email': 'E-mail reçu le {{date}}.',
  'bo.event.document_received.post.noday': 'Courrier reçu.',
  'bo.event.document_received.email.noday': 'E-mail reçu.',
  'bo.event.document_received.reason': 'Motif : «\u00a0{{reason}}\u00a0»',
  'bo.event.document_received.category': 'Correspondance.',
} as const

export const receivedLineEn: Record<keyof typeof receivedLineFr, string> = {
  'bo.event.document_received': 'Document added: {{title}}',
  'bo.event.document_received.untitled': 'Document added',
  'bo.event.document_received.post': 'Letter received on {{date}}.',
  'bo.event.document_received.email': 'E-mail received on {{date}}.',
  'bo.event.document_received.post.noday': 'Letter received.',
  'bo.event.document_received.email.noday': 'E-mail received.',
  'bo.event.document_received.reason': 'Reason: “{{reason}}”',
  'bo.event.document_received.category': 'Correspondence.',
}

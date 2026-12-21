// The partner portal's reading of the evidence on « Remplir pour le client » (#239): D2
// PAR-33-remplir, its board of states (v136) and PAR-33 · États state 9. Texts as the frames write
// them; a value in braces is filled by the screen.
export const partnerEvidenceFr = {
  'partner.evidence.kind.none': 'la pièce',
  'partner.fill.reading': 'Lecture de la pièce… · {{size}} Mo',
  'partner.fill.reading.note':
    'Les réponses se préremplissent à la fin de la lecture. Vous pouvez répondre sans attendre : la lecture ne remplace jamais ce que vous avez saisi.',
  'partner.fill.read.one': 'Déposé par vous · 1 information lue',
  'partner.fill.read.many': 'Déposé par vous · {{count}} informations lues',
  'partner.fill.read.none': 'Déposé par vous · aucune information lue',
  'partner.fill.unread': 'Déposé par vous · non lue',
  'partner.fill.prefilled':
    'Réponses préremplies par lecture automatique de la pièce déposée. Vérifiez-les : ce que vous corrigez est marqué « Corrigé par vous ».',
  'partner.fill.read.answers': '{{answers}} : lu sur {{kind}}',
  'partner.fill.read.on': 'Lu sur {{kind}}',
  'partner.fill.corrected': 'Corrigé par vous',
  'partner.fill.read.back': 'Revenir à la lecture',
  'partner.fill.unread.failed': 'La lecture automatique n’a pas pu se faire.',
  'partner.fill.unread.readings': 'La lecture automatique a atteint sa limite du jour.',
  'partner.fill.unread.body': 'La pièce est bien déposée : répondez à partir d’elle.',
  'partner.fill.unread.tomorrow': 'La lecture sera de nouveau possible demain.',
  'partner.fill.unread.retry': 'Relancer la lecture',
  'partner.fill.evidence.gone':
    'Cette pièce ne peut plus être enregistrée ici. Déposez-la de nouveau.',
  'partner.fill.by.kind.origin':
    'Saisi par vous le {{date}}, d’après {{kind}} {{origin}}. À accepter par {{name}}.',
  'partner.fill.by.origin.m.meeting': 'remis en rendez-vous',
  'partner.fill.by.origin.m.email': 'reçu par e-mail',
  'partner.fill.by.origin.m.post': 'reçu par courrier',
  'partner.fill.by.origin.m.dropped_off': 'déposé par le client',
  'partner.fill.by.origin.m.dropped_off.f': 'déposé par la cliente',
} as const

export const partnerEvidenceEn: Record<keyof typeof partnerEvidenceFr, string> = {
  'partner.evidence.kind.none': 'the document',
  'partner.fill.reading': 'Reading the document… · {{size}} MB',
  'partner.fill.reading.note':
    'The answers are prefilled when the reading ends. You can answer without waiting: the reading never replaces what you entered.',
  'partner.fill.read.one': 'Uploaded by you · 1 item read',
  'partner.fill.read.many': 'Uploaded by you · {{count}} items read',
  'partner.fill.read.none': 'Uploaded by you · nothing read',
  'partner.fill.unread': 'Uploaded by you · not read',
  'partner.fill.prefilled':
    'Answers prefilled by the automatic reading of the document uploaded. Check them: what you correct is marked “Corrected by you”.',
  'partner.fill.read.answers': '{{answers}}: read on {{kind}}',
  'partner.fill.read.on': 'Read on {{kind}}',
  'partner.fill.corrected': 'Corrected by you',
  'partner.fill.read.back': 'Back to the reading',
  'partner.fill.unread.failed': 'The automatic reading could not be done.',
  'partner.fill.unread.readings': 'The automatic reading has reached its limit for the day.',
  'partner.fill.unread.body': 'The document is uploaded: answer from it.',
  'partner.fill.unread.tomorrow': 'Reading will be possible again tomorrow.',
  'partner.fill.unread.retry': 'Read again',
  'partner.fill.evidence.gone': 'This document can no longer be saved here. Upload it again.',
  'partner.fill.by.kind.origin':
    'Entered by you on {{date}}, from {{kind}} {{origin}}. To be accepted by {{name}}.',
  'partner.fill.by.origin.m.meeting': 'handed over at a meeting',
  'partner.fill.by.origin.m.email': 'received by e-mail',
  'partner.fill.by.origin.m.post': 'received by post',
  'partner.fill.by.origin.m.dropped_off': 'left by the client',
  'partner.fill.by.origin.m.dropped_off.f': 'left by the client',
}

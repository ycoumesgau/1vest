/**
 * The compliance copilot (BO-46, #437): its suggestions, its draft request in the panel and in
 * BO-24, and the lines its decisions leave in a file's or an order's « Historique ». The French
 * is D3 v145's (« BO-41 et BO-46 · Copilote conformité ouvert », « BO-24 · Demande »).
 */
export const copilotFr = {
  'assistant.suggest.copilot.1': 'Résume ce dossier',
  'assistant.suggest.copilot.2': 'Liste les incohérences',
  'assistant.suggest.copilot.3': 'Rédige une demande',
  'assistant.source.hit': 'Revue de la correspondance',
  'assistant.copilot.draft.title': 'Brouillon de demande',
  'assistant.copilot.draft.note':
    'S’ouvre dans une demande, que vous relisez et envoyez vous-même.',
  'assistant.copilot.draft.open': 'Ouvrir dans une demande',
  'assistant.copilot.draft.dismiss': 'Écarter',
  'assistant.copilot.draft.failed': 'Le brouillon n’a pas pu être écarté. Réessayez.',
  'bo.copilot.open': 'Copilote',
  'bo.copilot.region': 'Claire, copilote conformité',
  'bo.copilot.note':
    'Le copilote prépare. Il ne décide rien, ne propose pas de niveau de risque, n’envoie rien et n’écrit rien dans le dossier. Chaque suggestion reprise ou écartée est tracée dans l’historique.',
  'bo.copilot.draft.title': 'Brouillon proposé par le copilote',
  'bo.copilot.draft.from.line':
    'Rédigé à partir de la ligne {{n}} du contrôle. Rien n’est envoyé sans vous.',
  'bo.copilot.draft.from.piece':
    'Rédigé à partir de la pièce « {{piece}} ». Rien n’est envoyé sans vous.',
  'bo.copilot.draft.from.free': 'Rédigé par le copilote. Rien n’est envoyé sans vous.',
  'bo.copilot.draft.take': 'Reprendre ce brouillon',
  'bo.copilot.draft.dismiss': 'Écarter',
  'bo.copilot.draft.failed': 'Votre choix n’a pas pu être enregistré. Réessayez.',
  'bo.event.copilot_suggestion_accepted': 'Brouillon du copilote repris',
  'bo.event.copilot_suggestion_dismissed': 'Brouillon du copilote écarté',
  'assistant.copilot.draft.dismissed':
    'Brouillon de demande écarté par vous. «\u00a0{{summary}}\u00a0»',
  'bo.copilot.draft.dismissed': 'Brouillon du copilote écarté. Il n’est plus proposé.',
  'bo.event.copilot_draft.about': '{{event}}\u00a0: demande sur «\u00a0{{subject}}\u00a0»',
  'bo.copilot.draft.taken':
    'Repris du brouillon du copilote : relisez-le et modifiez-le avant d’envoyer. Rien n’est parti.',
  'bo.copilot.draft.stale.title': 'Le brouillon du copilote n’est plus proposé',
  'bo.copilot.draft.stale.text':
    'Il a déjà été repris ou écarté, ou le dossier n’attend plus de demande. La demande s’ouvre vide : rédigez votre message.',
  'bo.copilot.draft.from.conversation':
    'Rédigé à partir de votre conversation avec le copilote. Rien n’est envoyé sans vous.',
  'bo.copilot.short.title': 'Pièces et criblage',
  'bo.copilot.short.points': 'Points à vérifier',
  'bo.copilot.short.pieces': 'Pièces',
  'bo.copilot.short.pieces.one': '{{n}} sur {{total}} acceptée',
  'bo.copilot.short.pieces.many': '{{n}} sur {{total}} acceptées',
  'bo.copilot.short.screening': 'Criblage du {{date}}',
  'bo.copilot.short.screening.cleared.one':
    '1 correspondance possible, écartée le {{date}} (faux positif)',
}

export const copilotEn: Record<keyof typeof copilotFr, string> = {
  'assistant.suggest.copilot.1': 'Summarise this file',
  'assistant.suggest.copilot.2': 'List the inconsistencies',
  'assistant.suggest.copilot.3': 'Draft a request',
  'assistant.source.hit': 'Match review',
  'assistant.copilot.draft.title': 'Draft request',
  'assistant.copilot.draft.note': 'Opens in a request, which you reread and send yourself.',
  'assistant.copilot.draft.open': 'Open in a request',
  'assistant.copilot.draft.dismiss': 'Dismiss',
  'assistant.copilot.draft.failed': 'The draft could not be dismissed. Try again.',
  'bo.copilot.open': 'Copilot',
  'bo.copilot.region': 'Claire, compliance copilot',
  'bo.copilot.note':
    'The copilot prepares. It decides nothing, proposes no risk level, sends nothing and writes nothing in the file. Every suggestion taken up or dismissed is recorded in the history.',
  'bo.copilot.draft.title': 'Draft proposed by the copilot',
  'bo.copilot.draft.from.line':
    'Written from line {{n}} of the check. Nothing is sent without you.',
  'bo.copilot.draft.from.piece': 'Written from the piece “{{piece}}”. Nothing is sent without you.',
  'bo.copilot.draft.from.free': 'Written by the copilot. Nothing is sent without you.',
  'bo.copilot.draft.take': 'Use this draft',
  'bo.copilot.draft.dismiss': 'Dismiss',
  'bo.copilot.draft.failed': 'Your choice could not be saved. Try again.',
  'bo.event.copilot_suggestion_accepted': 'Copilot’s draft taken up',
  'bo.event.copilot_suggestion_dismissed': 'Copilot’s draft dismissed',
  'assistant.copilot.draft.dismissed': 'Draft request dismissed by you. “{{summary}}”',
  'bo.copilot.draft.dismissed': 'Copilot’s draft dismissed. It is no longer offered.',
  'bo.event.copilot_draft.about': '{{event}}: request about “{{subject}}”',
  'bo.copilot.draft.taken':
    'Taken from the copilot’s draft: reread and edit it before sending. Nothing has gone.',
  'bo.copilot.draft.stale.title': 'The copilot’s draft is no longer offered',
  'bo.copilot.draft.stale.text':
    'It was already taken up or dismissed, or the file no longer awaits a request. The request opens empty: write your message.',
  'bo.copilot.draft.from.conversation':
    'Written from your conversation with the copilot. Nothing is sent without you.',
  'bo.copilot.short.title': 'Documents and screening',
  'bo.copilot.short.points': 'Points to check',
  'bo.copilot.short.pieces': 'Documents',
  'bo.copilot.short.pieces.one': '{{n}} of {{total}} accepted',
  'bo.copilot.short.pieces.many': '{{n}} of {{total}} accepted',
  'bo.copilot.short.screening': 'Screening of {{date}}',
  'bo.copilot.short.screening.cleared.one':
    '1 possible match, cleared on {{date}} (false positive)',
}

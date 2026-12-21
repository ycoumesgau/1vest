// « Saisir pour le compte de »: « Une pièce reçue, sans champ » (D3 v136 `BO-21-saisir-piece`,
// `-piece-classee`). The piece joins the holder's documents under a title she reads, in the
// category « Correspondance »; nothing of the file changes.

export const enterPieceFr = {
  'bo.enter.entry.piece': 'Une pièce reçue, sans champ',
  'bo.enter.piece.title': 'Titre dans ses documents',
  'bo.enter.piece.title.help.f':
    'Ce qu’elle lit dans son espace. Proposé d’après le nom du fichier, à corriger s’il le faut. Catégorie : « Correspondance ».',
  'bo.enter.piece.title.help.m':
    'Ce qu’il lit dans son espace. Proposé d’après le nom du fichier, à corriger s’il le faut. Catégorie : « Correspondance ».',
  'bo.enter.piece.titled': '{{words}} du {{date}}',
  'bo.enter.piece.submit': 'Classer la pièce',
  'bo.enter.piece.hint.f':
    'La pièce rejoint ses documents dès que vous la classez : {{name}} la voit dans son espace et en est avertie. Rien n’est à confirmer, aucun champ du dossier ne change.',
  'bo.enter.piece.hint.m':
    'La pièce rejoint ses documents dès que vous la classez : {{name}} la voit dans son espace et en est averti. Rien n’est à confirmer, aucun champ du dossier ne change.',
  'bo.enter.note.piece.f':
    'L’ordre est déjà envoyé : la souscription garde son statut. La cliente voit la pièce et son titre, jamais le motif.',
  'bo.enter.note.piece.m':
    'L’ordre est déjà envoyé : la souscription garde son statut. Le client voit la pièce et son titre, jamais le motif.',
  'bo.enter.done.piece': 'Pièce classée',
  'bo.enter.done.text.piece.f':
    '« {{title}} » rejoint les documents de {{name}}, qui en est avertie.',
  'bo.enter.done.text.piece.m':
    '« {{title}} » rejoint les documents de {{name}}, qui en est averti.',
  'bo.enter.done.text.piece.none.f':
    'La pièce rejoint les documents de {{name}}, qui en est avertie.',
  'bo.enter.done.text.piece.none.m':
    'La pièce rejoint les documents de {{name}}, qui en est averti.',
  'bo.error.invalid.title.required': 'Saisissez le titre de la pièce dans ses documents.',
  'bo.error.invalid.title.too_long': 'Le titre tient en 200 caractères au plus.',
  'bo.enter.piece.filed.one': '1 page. Déposé par vous',
  'bo.enter.piece.filed.many': '{{n}} pages. Déposé par vous',
  'bo.error.conflict.piece.published':
    'Cette pièce est déjà classée dans ses documents. Vous la retrouvez dans l’onglet « Documents » de sa fiche.',
} as const

export const enterPieceEn: Record<keyof typeof enterPieceFr, string> = {
  'bo.enter.entry.piece': 'A piece received, no field',
  'bo.enter.piece.title': 'Title in the client’s documents',
  'bo.enter.piece.title.help.f':
    'What she reads in her space. Proposed from the file’s name, to correct if need be. Category: “Correspondence”.',
  'bo.enter.piece.title.help.m':
    'What he reads in his space. Proposed from the file’s name, to correct if need be. Category: “Correspondence”.',
  'bo.enter.piece.titled': '{{words}} of {{date}}',
  'bo.enter.piece.submit': 'Add to the client’s documents',
  'bo.enter.piece.hint.f':
    'The piece joins her documents as soon as you add it: {{name}} sees it in her space and is told. Nothing is to confirm, no field of the file changes.',
  'bo.enter.piece.hint.m':
    'The piece joins his documents as soon as you add it: {{name}} sees it in his space and is told. Nothing is to confirm, no field of the file changes.',
  'bo.enter.note.piece.f':
    'The order is already sent: the subscription keeps its status. The client sees the piece and its title, never the reason.',
  'bo.enter.note.piece.m':
    'The order is already sent: the subscription keeps its status. The client sees the piece and its title, never the reason.',
  'bo.enter.done.piece': 'Piece added to the documents',
  'bo.enter.done.text.piece.f': '“{{title}}” joins {{name}}’s documents; she is told.',
  'bo.enter.done.text.piece.m': '“{{title}}” joins {{name}}’s documents; he is told.',
  'bo.enter.done.text.piece.none.f': 'The piece joins {{name}}’s documents; she is told.',
  'bo.enter.done.text.piece.none.m': 'The piece joins {{name}}’s documents; he is told.',
  'bo.error.invalid.title.required': 'Enter the piece’s title in the client’s documents.',
  'bo.error.invalid.title.too_long': 'The title holds 200 characters at most.',
  'bo.enter.piece.filed.one': '1 page. Filed by you',
  'bo.enter.piece.filed.many': '{{n}} pages. Filed by you',
  'bo.error.conflict.piece.published':
    'This piece is already in the client’s documents. You find it in the “Documents” tab of the file.',
}

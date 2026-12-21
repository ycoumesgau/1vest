// INV-41, INV-42, INV-45 in the file's rail (D1 `Identite`, `IdentiteChamps`, `Coordonnees`,
// `Banque`): the automatic reading of the piece dropped, each value proposed on its field.

export const investorFileReadingFr = {
  'inv.read.identity.arrival':
    'Commencez par déposer votre pièce d’identité. Nous y lisons vos informations\u00a0: vous n’aurez plus qu’à les vérifier.',
  'inv.read.identity.reading':
    'Nous lisons votre pièce pour remplir les champs à votre place. Vous vérifierez chaque information avant de l’accepter.',
  'inv.read.identity.read':
    'Votre pièce est lue. Vérifiez chaque information\u00a0: rien n’est retenu tant que vous ne l’avez pas acceptée.',
  'inv.read.contact.arrival':
    'Commencez par déposer votre justificatif de domicile. Nous y lisons votre adresse\u00a0: vous n’aurez plus qu’à la vérifier.',
  'inv.read.contact.reading':
    'Nous lisons votre justificatif pour remplir les champs à votre place. Vous vérifierez chaque information avant de l’accepter.',
  'inv.read.contact.read':
    'Votre justificatif de domicile est lu. Vérifiez chaque information\u00a0: rien n’est retenu tant que vous ne l’avez pas acceptée.',
  'inv.read.row': 'Lecture du document…',
  'inv.read.count.one': '1\u00a0information lue, à accepter',
  'inv.read.count.many': '{{count}}\u00a0informations lues, à accepter une par une',
  'inv.read.count.failed':
    'Lecture impossible pour le moment\u00a0: saisissez les informations vous-même.',
  'inv.read.pending': 'Acceptez ou corrigez chaque information lue pour continuer.',
  'inv.read.note.f':
    'La lecture prend quelques secondes. Vous n’êtes pas obligée d’attendre\u00a0: {{skip}}.',
  'inv.read.note.m':
    'La lecture prend quelques secondes. Vous n’êtes pas obligé d’attendre\u00a0: {{skip}}.',
  'inv.read.skip': 'saisir les informations moi-même',
  'inv.read.source': 'Lu sur votre document',
  'inv.read.sr': 'Lecture de votre pièce en cours',
}

export const investorFileReadingEn: Record<keyof typeof investorFileReadingFr, string> = {
  'inv.read.identity.arrival':
    'Start by uploading your identity document. We read your details on it: you will only have to check them.',
  'inv.read.identity.reading':
    'We are reading your document to fill in the fields for you. You will check each detail before accepting it.',
  'inv.read.identity.read':
    'Your document has been read. Check each detail: nothing is kept until you have accepted it.',
  'inv.read.contact.arrival':
    'Start by uploading your proof of address. We read your address on it: you will only have to check it.',
  'inv.read.contact.reading':
    'We are reading your proof of address to fill in the fields for you. You will check each detail before accepting it.',
  'inv.read.contact.read':
    'Your proof of address has been read. Check each detail: nothing is kept until you have accepted it.',
  'inv.read.row': 'Reading the document…',
  'inv.read.count.one': '1 detail read, to accept',
  'inv.read.count.many': '{{count}} details read, to accept one by one',
  'inv.read.count.failed': 'The document could not be read just now: enter the details yourself.',
  'inv.read.pending': 'Accept or correct each detail read to continue.',
  'inv.read.note.f': 'Reading takes a few seconds. You do not have to wait: {{skip}}.',
  'inv.read.note.m': 'Reading takes a few seconds. You do not have to wait: {{skip}}.',
  'inv.read.skip': 'enter the details myself',
  'inv.read.source': 'Read on your document',
  'inv.read.sr': 'Reading your document',
}

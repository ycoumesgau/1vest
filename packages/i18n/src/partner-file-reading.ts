// The partner portal's reading of the pieces of « Remplir le dossier du client » (PAR-24, #933):
// D2 v107 (« la pièce d'abord ») and v120; the marks are those of « Remplir pour le client ».
export const partnerFileReadingFr = {
  'partner.file.read.row': 'Lecture de la pièce…',
  'partner.file.read.kind.identity': 'la pièce d’identité',
  'partner.file.read.kind.address': 'le justificatif de domicile',
  'partner.file.read.kind.bank': 'le RIB',
} as const

export const partnerFileReadingEn: Record<keyof typeof partnerFileReadingFr, string> = {
  'partner.file.read.row': 'Reading the document…',
  'partner.file.read.kind.identity': 'the identity document',
  'partner.file.read.kind.address': 'the proof of address',
  'partner.file.read.kind.bank': 'the bank details',
}

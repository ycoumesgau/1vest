// MOB-06 « Photo depuis le téléphone » (investor PRD 1.13 rule 3; capture links ADR): the phone's
// page (D1 `MPhoto`) and, at the desk, the code beside a drop zone (D0 `FileDrop`, « Passage au
// téléphone »). The states neither draws carry interim words, listed in issue #785.

export const captureFr = {
  'inv.capture.title.identity_document': "Photographiez votre pièce d'identité",
  'inv.capture.title.proof_of_address': 'Photographiez votre justificatif de domicile',
  'inv.capture.title.bank_statement_header': "Photographiez votre relevé d'identité bancaire",
  'inv.capture.title.host_attestation': "Photographiez l'attestation d'hébergement",
  'inv.capture.title.host_identity_document':
    "Photographiez la pièce d'identité de la personne qui vous héberge",
  'inv.capture.title.host_proof_of_address':
    'Photographiez le justificatif de domicile de la personne qui vous héberge',
  'inv.capture.title.other': 'Photographiez votre document',
  'inv.capture.shown.identity_document': "Votre pièce d'identité s'affiche sur votre ordinateur.",
  'inv.capture.shown.proof_of_address':
    "Votre justificatif de domicile s'affiche sur votre ordinateur.",
  'inv.capture.shown.bank_statement_header':
    "Votre relevé d'identité bancaire s'affiche sur votre ordinateur.",
  'inv.capture.shown.host_attestation':
    "L'attestation d'hébergement s'affiche sur votre ordinateur.",
  'inv.capture.shown.host_identity_document':
    "La pièce d'identité de la personne qui vous héberge s'affiche sur votre ordinateur.",
  'inv.capture.shown.host_proof_of_address':
    "Le justificatif de domicile de la personne qui vous héberge s'affiche sur votre ordinateur.",
  'inv.capture.shown.other': "Votre document s'affiche sur votre ordinateur.",
  'inv.capture.lead':
    "La photo part vers votre ordinateur, où elle s'affiche en quelques secondes.",
  'inv.capture.connected': 'Téléphone connecté à votre ordinateur',
  'inv.capture.note':
    "Cette page n'ouvre pas votre espace. Le lien sert une seule fois et reste valable 10 minutes.",
  'inv.capture.take': 'Prendre une photo',
  'inv.capture.tip': 'Posez la pièce à plat, sur un fond uni, sans reflet.',
  'inv.capture.sent': 'Photo envoyée',
  'inv.capture.page': 'Page {{n}}',
  'inv.capture.page.sent': 'Envoyée',
  'inv.capture.retake': 'Reprendre',
  'inv.capture.other_side': "Photographier l'autre face",
  'inv.capture.finish': 'Terminer',
  'inv.capture.finish.failed': "La fin de l'envoi n'a pas été prise en compte. Réessayez.",
  'inv.capture.finish.note':
    'Après « Terminer », vous pouvez fermer cette page. Le lien ne sert plus.',
  'inv.capture.done': 'Vous pouvez fermer cette page.',
  'inv.capture.refused': "Cette photo n'a pas pu être envoyée. Reprenez-la.",
  'inv.capture.expired.title': "Ce lien n'est plus valable",
  'inv.capture.expired.text':
    'Il sert une seule fois et reste valable 10 minutes. Affichez un nouveau code sur votre ordinateur, puis scannez-le.',
  'inv.capture.desk.title': 'Prendre la photo avec mon téléphone',
  'inv.capture.desk.text': 'Scannez ce code. La photo arrive ici, sans rien installer.',
  'inv.capture.desk.qr': 'Code QR à scanner avec votre téléphone',
  'inv.capture.desk.waiting': 'En attente de votre téléphone…',
  'inv.capture.desk.connected': 'Téléphone connecté. En attente de la photo…',
  'inv.capture.desk.expired': "Ce code n'est plus valable.",
  'inv.capture.desk.failed': "Le code n'a pas pu s'afficher.",
  'inv.capture.desk.again': 'Afficher un nouveau code',
  'inv.capture.desk.photo': 'Photo prise avec le téléphone',
}

export const captureEn: Record<keyof typeof captureFr, string> = {
  'inv.capture.title.identity_document': 'Photograph your identity document',
  'inv.capture.title.proof_of_address': 'Photograph your proof of address',
  'inv.capture.title.bank_statement_header': 'Photograph your bank details',
  'inv.capture.title.host_attestation': 'Photograph the hosting certificate',
  'inv.capture.title.host_identity_document': "Photograph your host's identity document",
  'inv.capture.title.host_proof_of_address': "Photograph your host's proof of address",
  'inv.capture.title.other': 'Photograph your document',
  'inv.capture.shown.identity_document': 'Your identity document shows on your computer.',
  'inv.capture.shown.proof_of_address': 'Your proof of address shows on your computer.',
  'inv.capture.shown.bank_statement_header': 'Your bank details show on your computer.',
  'inv.capture.shown.host_attestation': 'The hosting certificate shows on your computer.',
  'inv.capture.shown.host_identity_document':
    "Your host's identity document shows on your computer.",
  'inv.capture.shown.host_proof_of_address': "Your host's proof of address shows on your computer.",
  'inv.capture.shown.other': 'Your document shows on your computer.',
  'inv.capture.lead': 'The photo goes to your computer, where it shows within seconds.',
  'inv.capture.connected': 'Phone connected to your computer',
  'inv.capture.note':
    'This page does not open your space. The link works once and stays valid for 10 minutes.',
  'inv.capture.take': 'Take a photo',
  'inv.capture.tip': 'Lay the document flat, on a plain background, without glare.',
  'inv.capture.sent': 'Photo sent',
  'inv.capture.page': 'Page {{n}}',
  'inv.capture.page.sent': 'Sent',
  'inv.capture.retake': 'Retake',
  'inv.capture.other_side': 'Photograph the other side',
  'inv.capture.finish': 'Finish',
  'inv.capture.finish.failed': 'Finishing was not taken into account. Try again.',
  'inv.capture.finish.note': 'After “Finish”, you can close this page. The link no longer works.',
  'inv.capture.done': 'You can close this page.',
  'inv.capture.refused': 'This photo could not be sent. Please take it again.',
  'inv.capture.expired.title': 'This link is no longer valid',
  'inv.capture.expired.text':
    'It works once and stays valid for 10 minutes. Show a new code on your computer, then scan it.',
  'inv.capture.desk.title': 'Take the photo with my phone',
  'inv.capture.desk.text': 'Scan this code. The photo arrives here, with nothing to install.',
  'inv.capture.desk.qr': 'QR code to scan with your phone',
  'inv.capture.desk.waiting': 'Waiting for your phone…',
  'inv.capture.desk.connected': 'Phone connected. Waiting for the photo…',
  'inv.capture.desk.expired': 'This code is no longer valid.',
  'inv.capture.desk.failed': 'The code could not be shown.',
  'inv.capture.desk.again': 'Show a new code',
  'inv.capture.desk.photo': 'Photo taken with the phone',
}

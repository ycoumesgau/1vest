// Face ID in the app for INV-57's mandate and INV-48's file (D1 v239 `MReglementMandatFaceId`,
// `MRecapDossierFaceId` and their states, #455). `.m` and `.f` follow the holder's civility;
// `.android` names the fingerprint or the face where the iPhone says Face ID (#375).

export const investorFaceIdFr = {
  // INV-54's sheet, with no withdrawal right (D0 v103, #458): the sentence alone, not a row's value.
  'inv.faceid.sign.binding':
    'Votre signature vous engage\u00a0: aucun droit de rétractation pour ce fonds.',
  'inv.faceid.failed.m': 'Face ID ne vous a pas reconnu. Réessayez, ou recevez un code par e-mail.',
  'inv.faceid.failed.f':
    'Face ID ne vous a pas reconnue. Réessayez, ou recevez un code par e-mail.',
  'inv.faceid.failed.android':
    'Votre empreinte ou votre visage n’a pas été reconnu. Réessayez, ou recevez un code par e-mail.',
  'inv.faceid.mandate.only':
    'Vous signez seulement ce mandat. Votre bulletin de souscription ne change pas.',
  'inv.faceid.mandate.done': 'Mandat signé avec Face ID le {{date}} à {{time}}.',
  'inv.faceid.mandate.done.android':
    'Mandat signé avec votre empreinte ou votre visage le {{date}} à {{time}}.',
  'inv.faceid.mandate.reference': 'Mandat',
  'inv.faceid.mandate.date': 'Date du prélèvement',
  'inv.faceid.file.face': 'Confirmer avec Face ID',
  'inv.faceid.file.face.android': 'Confirmer avec l’empreinte ou le visage',
  'inv.faceid.file.holder.m': 'Investisseur',
  'inv.faceid.file.holder.f': 'Investisseuse',
  'inv.faceid.file.blocks': 'Blocs confirmés',
  'inv.faceid.file.blocks.value': '{{n}} sur {{total}}, à l’instant',
  'inv.faceid.file.declaration': 'Déclaration',
  'inv.faceid.file.declaration.value':
    'Ces informations sont exactes. Elles valent auto-certification de votre résidence fiscale.',
  'inv.faceid.file.note': 'Votre confirmation est enregistrée avec sa date et son heure.',
  'inv.faceid.file.done.title': 'Votre dossier',
  'inv.faceid.file.done':
    'Dossier confirmé avec Face ID le {{date}} à {{time}}. Nos équipes le vérifient.',
  'inv.faceid.file.done.android':
    'Dossier confirmé avec votre empreinte ou votre visage le {{date}} à {{time}}. Nos équipes le vérifient.',
  'inv.faceid.mandate.amount.value': '{{amount}}, le {{day}}',
  'inv.faceid.mandate.account.value': '{{iban}} (fictif), à\u00a0votre nom',
  'inv.faceid.mandate.account.done': '{{iban}} (fictif)',
  'inv.faceid.mandate.reference.value': '{{reference}} (fictif)',
  'inv.faceid.mandate.signed.face': 'Signé par vous le {{date}} à\u00a0{{time}}, avec Face\u00a0ID',
  'inv.faceid.mandate.signed.face.android':
    'Signé par vous le {{date}} à\u00a0{{time}}, avec votre empreinte ou votre visage',
  'inv.faceid.mandate.signed.code':
    'Signé par vous le {{date}} à\u00a0{{time}}, avec un code reçu par e-mail',
  'inv.faceid.file.saving': 'Enregistrement de votre confirmation…',
  // D1 v254 `MFeuilleAttenteEtats` (#631): the code by e-mail in the sheet, sent, or not.
  'inv.faceid.code.sending': 'Envoi du code…',
  'inv.faceid.code.sending.to': 'Envoi du code à {{to}}…',
  'inv.faceid.code.failed':
    'Le code n’a pas pu être envoyé. Vérifiez votre connexion, puis réessayez.',
  'inv.faceid.file.all': 'Vos {{count}} blocs sont confirmés',
  'inv.faceid.file.all.one': 'Votre bloc est confirmé',
  'inv.faceid.n.2': 'deux',
  'inv.faceid.n.3': 'trois',
  'inv.faceid.n.4': 'quatre',
  'inv.faceid.n.5': 'cinq',
  'inv.faceid.n.6': 'six',
  'inv.faceid.n.7': 'sept',
  'inv.faceid.n.8': 'huit',
  'inv.faceid.n.9': 'neuf',
  'inv.faceid.file.blocks.earlier': '{{n}} sur {{total}}',
  'inv.faceid.continue': 'Continuer',
} as const

export const investorFaceIdEn: Record<keyof typeof investorFaceIdFr, string> = {
  'inv.faceid.sign.binding':
    'Your signature commits you: there is no right of withdrawal for this fund.',
  'inv.faceid.failed.m': 'Face ID did not recognise you. Try again, or get a code by e-mail.',
  'inv.faceid.failed.f': 'Face ID did not recognise you. Try again, or get a code by e-mail.',
  'inv.faceid.failed.android':
    'Your fingerprint or face was not recognised. Try again, or get a code by e-mail.',
  'inv.faceid.mandate.only': 'You sign this mandate only. Your subscription form does not change.',
  'inv.faceid.mandate.done': 'Mandate signed with Face ID on {{date}} at {{time}}.',
  'inv.faceid.mandate.done.android':
    'Mandate signed with your fingerprint or face on {{date}} at {{time}}.',
  'inv.faceid.mandate.reference': 'Mandate',
  'inv.faceid.mandate.date': 'Debit date',
  'inv.faceid.file.face': 'Confirm with Face ID',
  'inv.faceid.file.face.android': 'Confirm with your fingerprint or face',
  'inv.faceid.file.holder.m': 'Investor',
  'inv.faceid.file.holder.f': 'Investor',
  'inv.faceid.file.blocks': 'Sections confirmed',
  'inv.faceid.file.blocks.value': '{{n}} of {{total}}, just now',
  'inv.faceid.file.declaration': 'Declaration',
  'inv.faceid.file.declaration.value':
    'This information is accurate. It also serves as self-certification of your tax residence.',
  'inv.faceid.file.note': 'Your confirmation is recorded with its date and time.',
  'inv.faceid.file.done.title': 'Your file',
  'inv.faceid.file.done':
    'File confirmed with Face ID on {{date}} at {{time}}. Our teams are checking it.',
  'inv.faceid.file.done.android':
    'File confirmed with your fingerprint or face on {{date}} at {{time}}. Our teams are checking it.',
  'inv.faceid.mandate.amount.value': '{{amount}}, on {{day}}',
  'inv.faceid.mandate.account.value': '{{iban}} (fictitious), in your name',
  'inv.faceid.mandate.account.done': '{{iban}} (fictitious)',
  'inv.faceid.mandate.reference.value': '{{reference}} (fictitious)',
  'inv.faceid.mandate.signed.face': 'Signed by you on {{date}} at {{time}}, with Face\u00a0ID',
  'inv.faceid.mandate.signed.face.android':
    'Signed by you on {{date}} at {{time}}, with your fingerprint or face',
  'inv.faceid.mandate.signed.code':
    'Signed by you on {{date}} at {{time}}, with a code received by e-mail',
  'inv.faceid.file.saving': 'Recording your confirmation…',
  'inv.faceid.code.sending': 'Sending the code…',
  'inv.faceid.code.sending.to': 'Sending the code to {{to}}…',
  'inv.faceid.code.failed': 'The code could not be sent. Check your connection, then try again.',
  'inv.faceid.file.all': 'Your {{count}} sections are confirmed',
  'inv.faceid.file.all.one': 'Your section is confirmed',
  'inv.faceid.n.2': 'two',
  'inv.faceid.n.3': 'three',
  'inv.faceid.n.4': 'four',
  'inv.faceid.n.5': 'five',
  'inv.faceid.n.6': 'six',
  'inv.faceid.n.7': 'seven',
  'inv.faceid.n.8': 'eight',
  'inv.faceid.n.9': 'nine',
  'inv.faceid.file.blocks.earlier': '{{n}} of {{total}}',
  'inv.faceid.continue': 'Continue',
}

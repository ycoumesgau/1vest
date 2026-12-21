// « Aider le client » on a declared tax residence (#574, D2 v173 `PAR-26-suite` state 4, D2 v184
// `PAR-26-aide` states 19 a to 19 d, D2 v191 for the declared change): texts as the frames write them; a value in braces is filled
// by the screen (`inCountry`, `theCountry` give « en Belgique », « la Belgique »). The states the
// frames leave unwritten (the reading in progress, a file unreadable, nothing read: « comme les
// états 18 a, 18 c et 18 d ») follow the identity drawer's, the proof named as its frame names it.
export const partnerAidResidenceFr = {
  'partner.aid.res.note':
    'Seul {{name}} peut signer sa nouvelle auto-certification fiscale. Vous pouvez joindre le justificatif de sa nouvelle résidence et lui rappeler de signer.',
  'partner.aid.res.note.f':
    'Seule {{name}} peut signer sa nouvelle auto-certification fiscale. Vous pouvez joindre le justificatif de sa nouvelle résidence et lui rappeler de signer.',
  'partner.aid.res.declared': 'Changement déclaré',
  'partner.aid.res.declared.value':
    'Résidence fiscale {{country}}, déclarée le {{date}} dans son espace',
  'partner.aid.res.todo': 'Reste à faire',
  'partner.aid.res.todo.value': 'Signer la nouvelle auto-certification',
  'partner.aid.res.piece': 'Justificatif de la nouvelle résidence',
  'partner.aid.res.drop': 'Déposez un justificatif de la nouvelle résidence',
  'partner.aid.res.drop.hint':
    'Facultatif. Avis d’imposition, attestation de résidence ou contrat de bail ; PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
  'partner.aid.res.reading': 'Lecture du justificatif…',
  'partner.aid.res.read': 'Lu automatiquement',
  'partner.aid.res.read.pages': '{{pages}} · lu automatiquement',
  'partner.aid.res.page': '1 page',
  'partner.aid.res.pages': '{{count}} pages',
  'partner.aid.res.kept': 'Gardé, informations non relevées',
  'partner.aid.res.unreadable':
    'Ce fichier n’a pas pu être lu. Il est peut-être protégé par un mot de passe, ou endommagé. Il a été supprimé.',
  'partner.aid.res.nothing':
    'Les informations n’ont pas pu être relevées sur le justificatif. La photo est peut-être floue, coupée ou prise avec un reflet. Saisissez-les en lisant la pièce, ou déposez une meilleure photo.',
  'partner.aid.res.unavailable':
    'La lecture automatique n’est pas disponible pour le moment. Saisissez les informations en lisant la pièce.',
  'partner.aid.res.readings':
    'La lecture automatique a atteint sa limite du jour. Saisissez les informations en lisant la pièce.',
  'partner.aid.res.type': 'Type de justificatif',
  'partner.aid.res.type.tax_notice': 'Avis d’imposition',
  'partner.aid.res.type.residence_certificate': 'Attestation de résidence',
  'partner.aid.res.type.lease': 'Contrat de bail',
  'partner.aid.res.country': 'Pays',
  'partner.aid.res.name': 'Au nom de',
  'partner.aid.res.date': 'Date du justificatif',
  'partner.aid.res.mark.read': 'Lu sur le justificatif',
  'partner.aid.res.mark.corrected': 'Corrigé par vous. Lu sur le justificatif : « {{value}} »',
  'partner.aid.res.help.missing': 'Non trouvé sur le justificatif ; saisissez-le',
  'partner.aid.res.matches': 'Concorde avec ce qu’il a déclaré : {{country}}.',
  'partner.aid.res.matches.f': 'Concorde avec ce qu’elle a déclaré : {{country}}.',
  'partner.aid.res.differs':
    'Le justificatif indique {{read}} ; {{name}} a déclaré {{declared}}. Vérifiez la pièce. Si c’est bien la sienne, vous pouvez la joindre : la conformité de 1vest la verra à côté de sa déclaration. C’est sa signature qui fixe sa résidence.',
  'partner.aid.res.remind': 'Rappeler à {{name}} de signer',
  'partner.aid.res.join': 'Joindre le justificatif',
  'partner.aid.res.held.proof':
    'Rappel déjà envoyé le {{date}} ; le prochain est possible à partir du {{next}}.',
  'partner.aid.res.held': 'Possible à partir du {{next}} : un rappel est parti le {{date}}.',
  'partner.aid.res.banner.reading': 'La lecture du justificatif n’est pas terminée.',
  'partner.aid.res.banner.fields':
    'Complétez les informations signalées avant de joindre le justificatif.',
  'partner.aid.res.failed': 'Le rappel n’a pas pu être envoyé. Réessayez.',
  'partner.aid.res.failed.join': 'Le justificatif n’a pas pu être joint. Réessayez.',
  'partner.aid.res.unsaved.piece':
    'Vous avez déposé un justificatif pour {{name}} sans le joindre. Enregistré, il vous attend ici ; il ne le voit pas encore.',
  'partner.aid.res.unsaved.piece.f':
    'Vous avez déposé un justificatif pour {{name}} sans le joindre. Enregistré, il vous attend ici ; elle ne le voit pas encore.',
  'partner.aid.res.unsaved.fields':
    'Vous avez modifié le justificatif de {{name}} sans le joindre. Enregistré, il vous attend ici ; il ne le voit pas encore.',
  'partner.aid.res.unsaved.fields.f':
    'Vous avez modifié le justificatif de {{name}} sans le joindre. Enregistré, il vous attend ici ; elle ne le voit pas encore.',
  'partner.aid.res.toast.proof_reminder':
    'Rappel envoyé à {{name}}. Le justificatif est joint à son dossier.',
  'partner.aid.res.toast.reminder':
    'Rappel envoyé à {{name}}. Prochain rappel possible le {{date}} à {{time}}.',
  'partner.aid.res.toast.proof': 'Justificatif joint au dossier {{of}}.',
  'partner.updates.step.certification.proof_reminder.me':
    'Justificatif déposé par vous le {{date}} ; rappel envoyé',
  'partner.updates.step.certification.proof_reminder.other':
    'Justificatif déposé par {{name}} le {{date}} ; rappel envoyé',
  'partner.updates.step.certification.proof.me': 'Justificatif déposé par vous le {{date}}',
  'partner.updates.step.certification.proof.other': 'Justificatif déposé par {{name}} le {{date}}',
  'partner.updates.step.certification.reminder.me': 'Rappel envoyé par vous le {{date}}',
  'partner.updates.step.certification.reminder.other': 'Rappel envoyé par {{name}} le {{date}}',
}

export const partnerAidResidenceEn: Record<keyof typeof partnerAidResidenceFr, string> = {
  'partner.aid.res.note':
    'Only {{name}} can sign his new tax self-certification. You can attach the proof of his new residence and remind him to sign.',
  'partner.aid.res.note.f':
    'Only {{name}} can sign her new tax self-certification. You can attach the proof of her new residence and remind her to sign.',
  'partner.aid.res.declared': 'Change declared',
  'partner.aid.res.declared.value':
    'Tax residence {{country}}, declared on {{date}} in the client’s space',
  'partner.aid.res.todo': 'Still to do',
  'partner.aid.res.todo.value': 'Sign the new self-certification',
  'partner.aid.res.piece': 'Proof of the new residence',
  'partner.aid.res.drop': 'Drop a proof of the new residence',
  'partner.aid.res.drop.hint':
    'Optional. Tax notice, certificate of residence or lease; PDF, JPEG, PNG or HEIC, 20 MB at most',
  'partner.aid.res.reading': 'Reading the proof…',
  'partner.aid.res.read': 'Read automatically',
  'partner.aid.res.read.pages': '{{pages}} · read automatically',
  'partner.aid.res.page': '1 page',
  'partner.aid.res.pages': '{{count}} pages',
  'partner.aid.res.kept': 'Kept, information not found',
  'partner.aid.res.unreadable':
    'This file could not be read. It may be password-protected or damaged. It has been deleted.',
  'partner.aid.res.nothing':
    'The information could not be read on the proof. The photo may be blurred, cropped or taken with a glare. Enter it from the document, or drop a better photo.',
  'partner.aid.res.unavailable':
    'Automatic reading is not available at the moment. Enter the information from the document.',
  'partner.aid.res.readings':
    'Automatic reading has reached its limit for today. Enter the information from the document.',
  'partner.aid.res.type': 'Type of proof',
  'partner.aid.res.type.tax_notice': 'Tax notice',
  'partner.aid.res.type.residence_certificate': 'Certificate of residence',
  'partner.aid.res.type.lease': 'Lease',
  'partner.aid.res.country': 'Country',
  'partner.aid.res.name': 'In the name of',
  'partner.aid.res.date': 'Date of the proof',
  'partner.aid.res.mark.read': 'Read on the proof',
  'partner.aid.res.mark.corrected': 'Corrected by you. Read on the proof: “{{value}}”',
  'partner.aid.res.help.missing': 'Not found on the proof; enter it',
  'partner.aid.res.matches': 'Matches what he declared: {{country}}.',
  'partner.aid.res.matches.f': 'Matches what she declared: {{country}}.',
  'partner.aid.res.differs':
    'The proof shows {{read}}; {{name}} declared {{declared}}. Check the document. If it is indeed theirs, you can attach it: 1vest’s compliance will see it next to their declaration. Their signature is what sets their residence.',
  'partner.aid.res.remind': 'Remind {{name}} to sign',
  'partner.aid.res.join': 'Attach the proof',
  'partner.aid.res.held.proof':
    'Reminder already sent on {{date}}; the next one is possible from {{next}}.',
  'partner.aid.res.held': 'Possible from {{next}}: a reminder went on {{date}}.',
  'partner.aid.res.banner.reading': 'The proof is still being read.',
  'partner.aid.res.banner.fields': 'Complete the information marked before attaching the proof.',
  'partner.aid.res.failed': 'The reminder could not be sent. Try again.',
  'partner.aid.res.failed.join': 'The proof could not be attached. Try again.',
  'partner.aid.res.unsaved.piece':
    'You dropped a proof for {{name}} without attaching it. Saved, it waits for you here; he does not see it yet.',
  'partner.aid.res.unsaved.piece.f':
    'You dropped a proof for {{name}} without attaching it. Saved, it waits for you here; she does not see it yet.',
  'partner.aid.res.unsaved.fields':
    'You changed the proof for {{name}} without attaching it. Saved, it waits for you here; he does not see it yet.',
  'partner.aid.res.unsaved.fields.f':
    'You changed the proof for {{name}} without attaching it. Saved, it waits for you here; she does not see it yet.',
  'partner.aid.res.toast.proof_reminder':
    'Reminder sent to {{name}}. The proof is attached to their file.',
  'partner.aid.res.toast.reminder':
    'Reminder sent to {{name}}. Next reminder possible on {{date}} at {{time}}.',
  'partner.aid.res.toast.proof': 'Proof attached to the file {{of}}.',
  'partner.updates.step.certification.proof_reminder.me':
    'Proof dropped by you on {{date}}; reminder sent',
  'partner.updates.step.certification.proof_reminder.other':
    'Proof dropped by {{name}} on {{date}}; reminder sent',
  'partner.updates.step.certification.proof.me': 'Proof dropped by you on {{date}}',
  'partner.updates.step.certification.proof.other': 'Proof dropped by {{name}} on {{date}}',
  'partner.updates.step.certification.reminder.me': 'Reminder sent by you on {{date}}',
  'partner.updates.step.certification.reminder.other': 'Reminder sent by {{name}} on {{date}}',
}

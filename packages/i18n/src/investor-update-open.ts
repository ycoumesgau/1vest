// An update the holder opened herself from INV-101 (#974, D1 suite v16 `MiseAJourOuverte`): the
// home's row and card, the parts she changed, the way out, and the review date that comes during it.

export const investorUpdateOpenFr = {
  // INV-10: « Finir de modifier votre dossier », with no date.
  'inv.home.edit.todo': 'Finir de modifier votre dossier',
  'inv.home.edit.meta':
    '{{parts}}, commencée le {{date}}. Rien ne presse : votre dossier reste valable.',
  'inv.home.edit.go': 'Reprendre',
  'inv.home.edit.title': 'Modification commencée le {{date}}',
  'inv.home.edit.body':
    '{{parts}}. Rien n’est dû : votre dossier reste valable et vous pouvez souscrire. Envoyez la modification quand vous avez fini, ou annulez-la.',
  // The parts named on the home, then on INV-106.
  'inv.home.edit.part.wealth_and_source_of_funds': 'votre situation professionnelle et financière',
  'inv.home.edit.part.contact': 'vos coordonnées',
  'inv.home.edit.part.tax_residence': 'votre résidence fiscale et votre statut',
  'inv.home.edit.part.bank_details': 'vos coordonnées bancaires',
  'inv.home.edit.part.identity': 'votre identité',
  'inv.update.open.part.wealth_and_source_of_funds': 'situation professionnelle et financière',
  'inv.update.open.part.contact': 'coordonnées',
  'inv.update.open.part.tax_residence': 'résidence fiscale et statut',
  'inv.update.open.part.bank_details': 'coordonnées bancaires',
  'inv.update.open.part.identity': 'identité',
  // INV-106, two parts changed or more.
  'inv.update.open.head.many': 'Vous modifiez votre dossier.',
  'inv.update.open.lead.many':
    'Vos changements : {{parts}}. Seules ces parties repassent en revue chez 1vest ; le reste de votre dossier reste valable : rien n’est à confirmer.',
  'inv.update.open.changed': 'Modifiée',
  'inv.update.open.phone': 'Nouveau téléphone : {{phone}} · enregistré {{when}}',
  'inv.update.open.address': 'Nouvelle adresse : {{address}} · enregistrée {{when}}',
  'inv.update.open.address.declared': 'Nouvelle adresse : {{address}} · déclarée le {{date}}',
  'inv.update.open.account': 'Nouveau compte : {{meta}} · enregistré {{when}}',
  // #1003 (D1 suite v19): no longer cancelled, said in place of « Rien à changer finalement ? ».
  'inv.update.open.final.residence':
    'Cette mise à jour ne s’annule plus : votre nouvelle adresse de résidence est déclarée. Envoyez la mise à jour pour que 1vest la revoie.',
  'inv.update.open.final.account':
    'Cette mise à jour ne s’annule plus : votre nouveau compte est enregistré. Envoyez la mise à jour pour que 1vest la revoie.',
  'inv.update.open.final.account_mandates':
    'Cette mise à jour ne s’annule plus : votre nouveau compte est enregistré, et vos mandats de prélèvement sur l’ancien compte ont pris fin. Envoyez la mise à jour pour que 1vest la revoie.',
  'inv.update.open.other.f': '{{meta}} · enregistrée {{when}}',
  'inv.update.open.other.m': '{{meta}} · enregistré {{when}}',
  'inv.update.open.other.p': '{{meta}} · enregistrées {{when}}',
  'inv.update.open.kept.at':
    'Enregistré à {{time}}. Vos changements sont gardés au fil de la saisie.',
  'inv.update.open.kept.on':
    'Enregistré le {{date}}. Vos changements sont gardés au fil de la saisie.',
  'inv.update.open.at': 'à {{time}}',
  'inv.update.open.on': 'le {{date}}',
  'inv.update.open.saved': 'Votre modification est enregistrée',
  // The way out, while nothing is sent.
  'inv.update.open.cancel.title': 'Rien à changer finalement ?',
  'inv.update.open.cancel.body':
    '« Annuler la modification » referme la mise à jour. Votre dossier reste tel qu’il était.',
  'inv.update.open.cancel.go': 'Annuler la modification',
  'inv.update.open.cancel.dialog': 'Annuler la modification ?',
  'inv.update.open.cancel.dialog.body':
    'Ce que vous avez changé n’est pas gardé. Votre dossier reste tel qu’il était : valable, et rien ne vous est demandé.',
  'inv.update.open.cancel.keep': 'Continuer à modifier',
  'inv.update.open.cancel.failed': 'La modification n’a pas pu être annulée. Réessayez.',
  'inv.update.open.cancelled': 'Modification annulée. Votre dossier n’a pas changé.',
  // The review date come during it: the page becomes the review.
  'inv.update.open.review.head': 'La revue de votre dossier est arrivée. Confirmez aussi le reste.',
  'inv.update.open.review.lead':
    'Votre nouvelle situation, enregistrée le {{date}}, compte pour la revue. Pour les autres parties, une confirmation suffit si rien n’a changé.',
  'inv.update.open.review.answer':
    'La revue de votre dossier était prévue le {{date}} : confirmez aussi le reste. Vos distributions et vos relevés continuent normalement.',
  'inv.update.open.review.rest':
    'Pour la revue, confirmez chaque partie, ou les {{n}} ensemble si rien n’a changé. « Modifier » ouvre l’identité ici, les autres sur leur page.',
  'inv.update.open.review.rest.one':
    'Pour la revue, confirmez cette partie si rien n’a changé. « Modifier » l’ouvre sur sa page.',
  'inv.update.open.review.rest.one.here':
    'Pour la revue, confirmez cette partie si rien n’a changé. « Modifier » l’ouvre ici.',
  'inv.update.open.review.kept.on': 'Enregistrée le {{date}} : elle compte pour la revue.',
  'inv.update.open.discard.go': 'Annuler mes changements',
  'inv.update.open.discard.failed': 'Vos changements n’ont pas pu être annulés. Réessayez.',
  'inv.update.next.you.edit.review': 'Vous confirmez le reste de votre dossier',
  'inv.update.next.team.edit.review': 'Nos équipes revoient votre dossier',
  'inv.update.next.team.edit.review.meta': 'Votre nouvelle situation, et ce que vous confirmez.',
} as const

export const investorUpdateOpenEn: Record<keyof typeof investorUpdateOpenFr, string> = {
  'inv.home.edit.todo': 'Finish changing your file',
  'inv.home.edit.meta': '{{parts}}, started on {{date}}. No hurry: your file stays valid.',
  'inv.home.edit.go': 'Resume',
  'inv.home.edit.title': 'Change started on {{date}}',
  'inv.home.edit.body':
    '{{parts}}. Nothing is due: your file stays valid and you can subscribe. Send the change when you are done, or cancel it.',
  'inv.home.edit.part.wealth_and_source_of_funds': 'your occupation and finances',
  'inv.home.edit.part.contact': 'your contact details',
  'inv.home.edit.part.tax_residence': 'your tax residence and status',
  'inv.home.edit.part.bank_details': 'your bank details',
  'inv.home.edit.part.identity': 'your identity',
  'inv.update.open.part.wealth_and_source_of_funds': 'occupation and finances',
  'inv.update.open.part.contact': 'contact details',
  'inv.update.open.part.tax_residence': 'tax residence and status',
  'inv.update.open.part.bank_details': 'bank details',
  'inv.update.open.part.identity': 'identity',
  'inv.update.open.head.many': 'You are changing your file.',
  'inv.update.open.lead.many':
    'Your changes: {{parts}}. Only these parts go back to review at 1vest; the rest of your file stays valid: nothing needs confirming.',
  'inv.update.open.changed': 'Changed',
  'inv.update.open.phone': 'New phone number: {{phone}} · saved {{when}}',
  'inv.update.open.address': 'New address: {{address}} · saved {{when}}',
  'inv.update.open.address.declared': 'New address: {{address}} · declared on {{date}}',
  'inv.update.open.account': 'New account: {{meta}} · saved {{when}}',
  'inv.update.open.final.residence':
    'This update can no longer be cancelled: your new home address is declared. Send the update so that 1vest reviews it.',
  'inv.update.open.final.account':
    'This update can no longer be cancelled: your new account is saved. Send the update so that 1vest reviews it.',
  'inv.update.open.final.account_mandates':
    'This update can no longer be cancelled: your new account is saved, and your direct-debit mandates on the former account have ended. Send the update so that 1vest reviews it.',
  'inv.update.open.other.f': '{{meta}} · saved {{when}}',
  'inv.update.open.other.m': '{{meta}} · saved {{when}}',
  'inv.update.open.other.p': '{{meta}} · saved {{when}}',
  'inv.update.open.kept.at': 'Saved at {{time}}. Your changes are kept as you type.',
  'inv.update.open.kept.on': 'Saved on {{date}}. Your changes are kept as you type.',
  'inv.update.open.at': 'at {{time}}',
  'inv.update.open.on': 'on {{date}}',
  'inv.update.open.saved': 'Your change is saved',
  'inv.update.open.cancel.title': 'Nothing to change after all?',
  'inv.update.open.cancel.body':
    '« Cancel the change » closes the update. Your file stays as it was.',
  'inv.update.open.cancel.go': 'Cancel the change',
  'inv.update.open.cancel.dialog': 'Cancel the change?',
  'inv.update.open.cancel.dialog.body':
    'What you changed is not kept. Your file stays as it was: valid, and nothing is asked of you.',
  'inv.update.open.cancel.keep': 'Keep changing',
  'inv.update.open.cancel.failed': 'The change could not be cancelled. Try again.',
  'inv.update.open.cancelled': 'Change cancelled. Your file has not changed.',
  'inv.update.open.review.head': 'Your file’s review has come. Confirm the rest too.',
  'inv.update.open.review.lead':
    'Your new situation, saved on {{date}}, counts for the review. For the other parts, a confirmation is enough if nothing has changed.',
  'inv.update.open.review.answer':
    'Your file’s review was due on {{date}}: confirm the rest too. Your distributions and statements carry on as usual.',
  'inv.update.open.review.rest':
    'For the review, confirm each part, or all {{n}} together if nothing has changed. « Edit » opens your identity here, the others on their page.',
  'inv.update.open.review.rest.one':
    'For the review, confirm this part if nothing has changed. « Edit » opens it on its page.',
  'inv.update.open.review.rest.one.here':
    'For the review, confirm this part if nothing has changed. « Edit » opens it here.',
  'inv.update.open.review.kept.on': 'Saved on {{date}}: it counts for the review.',
  'inv.update.open.discard.go': 'Undo my changes',
  'inv.update.open.discard.failed': 'Your changes could not be undone. Try again.',
  'inv.update.next.you.edit.review': 'You confirm the rest of your file',
  'inv.update.next.team.edit.review': 'Our teams review your file',
  'inv.update.next.team.edit.review.meta': 'Your new situation, and what you confirm.',
}

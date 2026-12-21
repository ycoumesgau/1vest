// A draft the client started herself from « Souscrire » (INV-31), advised or direct (D1 v236
// `SuiviBrouillon`, `SuiviBrouillonSupprimer`, `SouscriptionsBrouillonSupprime`,
// `FondsBrouillonExistant`). Texts as the frames write them; a value in braces is filled by the
// screen.
export const investorDraftFr = {
  'inv.order.own': 'commencée par vous',
  'inv.track.started.you': 'commencée par vous le {{date}}',
  'inv.step.tocomplete.meta.advised':
    'Le montant et vos déclarations. Votre conseiller fixe ensuite vos frais d’entrée et valide, puis vous signez le bulletin.',
  'inv.track.amount.none': 'Pas encore saisi',
  'inv.track.fee.adviser': 'Fixés par votre conseiller',
  'inv.draft.delete.heading': 'Supprimer ce brouillon',
  'inv.draft.delete.card':
    'Cette souscription n’a été envoyée à personne : vous pouvez la supprimer. Ce que vous avez saisi est effacé.',
  'inv.draft.delete.go': 'Supprimer ce brouillon',
  'inv.draft.delete.title': 'Supprimer ce brouillon ?',
  'inv.draft.delete.body':
    'Votre souscription à {{fund}}, commencée le {{date}}, n’a été envoyée à personne. Ce que vous avez saisi est effacé.',
  'inv.draft.delete.note':
    'Votre dossier investisseur et vos autres souscriptions ne changent pas. Vous pourrez souscrire de nouveau à ce fonds quand vous le voudrez.',
  'inv.draft.delete.keep': 'Garder le brouillon',
  'inv.draft.delete.confirm': 'Supprimer le brouillon',
  'inv.draft.delete.failed': 'Le brouillon n’a pas été supprimé. Réessayez dans un instant.',
  'inv.draft.deleted.title': 'Brouillon supprimé',
  'inv.draft.deleted.body': 'Votre souscription à {{fund}} commencée le {{date}} est effacée.',
  'inv.fund.draft.note': 'Vous avez déjà commencé une souscription à ce fonds le {{date}}.',
  'inv.fund.draft.resume': 'La reprendre',
}

export const investorDraftEn: Record<keyof typeof investorDraftFr, string> = {
  'inv.order.own': 'started by you',
  'inv.track.started.you': 'started by you on {{date}}',
  'inv.step.tocomplete.meta.advised':
    'The amount and your declarations. Your adviser then sets your entry fee and validates, then you sign the form.',
  'inv.track.amount.none': 'Not entered yet',
  'inv.track.fee.adviser': 'Set by your adviser',
  'inv.draft.delete.heading': 'Delete this draft',
  'inv.draft.delete.card':
    'This subscription was sent to no one: you can delete it. What you entered is erased.',
  'inv.draft.delete.go': 'Delete this draft',
  'inv.draft.delete.title': 'Delete this draft?',
  'inv.draft.delete.body':
    'Your subscription to {{fund}}, started on {{date}}, was sent to no one. What you entered is erased.',
  'inv.draft.delete.note':
    'Your investor file and your other subscriptions do not change. You can subscribe to this fund again whenever you wish.',
  'inv.draft.delete.keep': 'Keep the draft',
  'inv.draft.delete.confirm': 'Delete the draft',
  'inv.draft.delete.failed': 'The draft was not deleted. Try again in a moment.',
  'inv.draft.deleted.title': 'Draft deleted',
  'inv.draft.deleted.body': 'Your subscription to {{fund}} started on {{date}} is erased.',
  'inv.fund.draft.note': 'You already started a subscription to this fund on {{date}}.',
  'inv.fund.draft.resume': 'Resume it',
}

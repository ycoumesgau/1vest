// What a refusal of `core` says after the click when the screen holds no text for its code
// (#897 lot E): never « try again » for what trying again cannot change.
export const uiRefusalFr = {
  'ui.refusal.forbidden':
    'Votre profil ne permet pas cette action : elle revient à une autre personne de votre espace ou de nos équipes.',
  'ui.refusal.changed': 'Cette action n’est pas possible dans la situation actuelle.',
  'ui.refusal.gone': 'Cet élément n’existe plus, ou votre profil n’y donne pas accès.',
  'ui.refusal.limit':
    'Cette action a atteint la limite fixée par la démonstration. Elle redevient possible dans l’heure ou le lendemain, selon sa limite.',
  // The back office's code for a 429 (`outcome`); the rest of `bo.error.*` is in `backoffice.ts`.
  'bo.error.limit':
    'Cette action a atteint la limite fixée par la démonstration. Elle redevient possible dans l’heure ou le lendemain, selon sa limite.',
}

export const uiRefusalEn: Record<keyof typeof uiRefusalFr, string> = {
  'ui.refusal.forbidden':
    'Your profile does not allow this action: it belongs to another person of your space or of our teams.',
  'ui.refusal.changed': 'This action is not possible in the current situation.',
  'ui.refusal.gone': 'This item no longer exists, or your profile does not give access to it.',
  'ui.refusal.limit':
    'This action has reached the limit set by the demonstration. It becomes possible again within the hour or the next day, depending on its limit.',
  'bo.error.limit':
    'This action has reached the limit set by the demonstration. It becomes possible again within the hour or the next day, depending on its limit.',
}

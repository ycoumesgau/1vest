// INV-103 « Supprimer mon compte » (#1105, Google Play; D1 suite v39 `SupprimerCompte`, v42
// `SupprimerCompteSuite`): the box, the reasons, the dialog and the sign-in page after it.

export const accountEraseFr = {
  'inv.erase.title': 'Supprimer mon compte',
  'inv.erase.lead':
    'Votre compte et les informations de votre dossier sont effacés. La suppression est définitive.',
  'inv.erase.button': 'Supprimer mon compte',
  'inv.erase.demo':
    'Ce profil de démonstration est partagé par tous les visiteurs et remis à zéro régulièrement : il ne se supprime pas. Pour essayer la suppression, créez votre propre compte depuis la page de connexion.',
  'inv.erase.linked':
    'Votre compte est relié à un autre compte. Il ne se supprime pas depuis votre espace : pour demander sa suppression, écrivez à',
  'inv.erase.linked.end': '.',
  'inv.erase.dialog': 'Supprimer votre compte ?',
  'inv.erase.erased': 'Ce qui est effacé tout de suite :',
  'inv.erase.erased.1': 'votre adresse e-mail de connexion, vos nom, prénoms et téléphone ;',
  'inv.erase.erased.2':
    'les réponses et les pièces de votre dossier, et vos souscriptions qui n’ont pas abouti ;',
  'inv.erase.erased.3':
    'vos appareils sont déconnectés, et Face ID est désactivé sur votre téléphone.',
  'inv.erase.kept.label': 'Ce qui est gardé :',
  'inv.erase.kept':
    'le journal de la démonstration garde la trace des étapes faites sur votre compte, avec leur date. Il ne se modifie pas.',
  'inv.erase.final': 'La suppression est définitive : elle ne s’annule pas.',
  'inv.erase.cancel': 'Annuler',
  'inv.erase.confirm': 'Supprimer définitivement',
  'inv.erase.orders.one': 'Votre souscription en cours',
  'inv.erase.orders.many': 'Vos souscriptions en cours',
  'inv.erase.order.cancelled':
    'Votre souscription commencée le {{date}}, pas encore signée, est annulée.',
  'inv.erase.order.held':
    'Votre souscription commencée le {{date}}, déjà en cours d’examen, n’est pas retirée : les données personnelles qu’elle contient sont effacées.',
  'inv.erase.order.kept':
    'Votre souscription signée le {{date}} n’est pas retirée : les données personnelles qu’elle contient sont effacées.',
  'inv.erase.failed.title': 'La suppression n’a pas abouti',
  'inv.erase.failed': 'Votre compte n’a pas changé. Réessayez dans un instant.',
  'inv.erase.done.title': 'Votre compte est supprimé',
  'inv.erase.done.body':
    'Les informations de votre dossier sont effacées. Un nouveau compte peut être créé avec la même adresse e-mail.',
} as const

export const accountEraseEn: Record<keyof typeof accountEraseFr, string> = {
  'inv.erase.title': 'Delete my account',
  'inv.erase.lead': 'Your account and the information in your file are erased. Deletion is final.',
  'inv.erase.button': 'Delete my account',
  'inv.erase.demo':
    'This demo profile is shared by every visitor and reset regularly: it cannot be deleted. To try deletion, create your own account from the sign-in page.',
  'inv.erase.linked':
    'Your account is linked to another account. It cannot be deleted from your area: to ask for its deletion, write to',
  'inv.erase.linked.end': '.',
  'inv.erase.dialog': 'Delete your account?',
  'inv.erase.erased': 'Erased at once:',
  'inv.erase.erased.1': 'your sign-in e-mail address, your names and phone;',
  'inv.erase.erased.2':
    'the answers and documents of your file, and your subscriptions that did not complete;',
  'inv.erase.erased.3': 'your devices are signed out, and Face ID is turned off on your phone.',
  'inv.erase.kept.label': 'What is kept:',
  'inv.erase.kept':
    'the demo’s log keeps a record of the steps taken on your account, with their dates. It cannot be changed.',
  'inv.erase.final': 'Deletion is final: it cannot be undone.',
  'inv.erase.cancel': 'Cancel',
  'inv.erase.confirm': 'Delete permanently',
  'inv.erase.orders.one': 'Your subscription in progress',
  'inv.erase.orders.many': 'Your subscriptions in progress',
  'inv.erase.order.cancelled':
    'Your subscription started on {{date}}, not yet signed, is cancelled.',
  'inv.erase.order.held':
    'Your subscription started on {{date}}, already under review, is not withdrawn: the personal data it holds is erased.',
  'inv.erase.order.kept':
    'Your subscription signed on {{date}} is not withdrawn: the personal data it holds is erased.',
  'inv.erase.failed.title': 'Deletion did not go through',
  'inv.erase.failed': 'Your account has not changed. Try again in a moment.',
  'inv.erase.done.title': 'Your account is deleted',
  'inv.erase.done.body':
    'The information in your file is erased. A new account can be created with the same e-mail address.',
}

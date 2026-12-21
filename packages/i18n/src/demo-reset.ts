/**
 * The resets of the demonstration announced ten seconds ahead (owner, 15 December 2026): the
 * message on every open page and a played journey's card (D0 v159 `DemoReset`), BO-94's soft
 * reset beside the full one, the people active and the countdown (D3 v233).
 */
export const demoResetFr = {
  // D0 v159: the message on every open page of the three portals.
  'ui.reset.toast.sr': 'La démo sera remise à zéro dans 10 secondes.',
  'ui.reset.toast.title': 'La démo est remise à zéro dans {{n}} s',
  'ui.reset.toast.demo': 'Ce que vous faites dans la démo repartira de son état de départ.',
  'ui.reset.toast.kept':
    'Vos données sont gardées : seules les données de démonstration repartent de leur état de départ.',
  // D0 v161 (D3 v233, state 3): an account created by sign-up, on the full reset only.
  'ui.reset.toast.erased': 'Remise à zéro complète : le compte que vous avez créé ici sera effacé.',
  'ui.reset.toast.cancelled': 'Remise à zéro annulée.',
  'ui.reset.toast.cancelled.text': 'Rien n’a changé, vous pouvez continuer.',
  // D0 v159: the card « Déjà joué » of J7, J8 and J9, its confirmation and its countdown.
  'ui.reset.card': 'Remettre la démo à zéro et rejouer',
  'ui.reset.dialog.title': 'Remettre la démo à zéro et rejouer ?',
  'ui.reset.dialog.text':
    'Les données de démonstration repartent de leur état de départ : dossiers, souscriptions, distributions, parcours joués. Les comptes créés par des personnes réelles et leurs données sont gardés.',
  'ui.reset.dialog.then': 'Ensuite, « {{journey}} » commence à l’étape 1.',
  'ui.reset.active': '{{n}} personnes utilisent la démo en ce moment',
  'ui.reset.active.one': '1 personne utilise la démo en ce moment',
  'ui.reset.active.journey': ', dont {{n}} au milieu d’un parcours',
  'ui.reset.active.end': '.',
  'ui.reset.active.text':
    'Elles verront un message 10 secondes avant. Vous pouvez remettre à zéro quand même.',
  'ui.reset.active.text.one':
    'Elle verra un message 10 secondes avant. Vous pouvez remettre à zéro quand même.',
  'ui.reset.quiet': 'Personne d’autre n’utilise la démo en ce moment.',
  'ui.reset.unread':
    'Personnes actives : impossible à lire pour le moment. La remise à zéro reste possible.',
  'ui.reset.confirm': 'Remettre à zéro',
  'ui.reset.count.sr': 'Remise à zéro dans 10 secondes.',
  'ui.reset.count': 'Remise à zéro dans {{n}} s',
  'ui.reset.count.text': 'Les personnes connectées sont prévenues.',
  'ui.reset.abort': 'Annuler la remise à zéro',
  // D3 v233, state 6: all or nothing.
  'ui.reset.failed': 'La remise à zéro n’a pas abouti.',
  'ui.reset.failed.text': 'Rien n’a été effacé : elle se fait en entier ou pas du tout.',
  'ui.reset.retry': 'Réessayer',
  // D0 v160 (#1229): while it runs, then done, and the sign-in after it.
  'ui.reset.running': 'Remise à zéro en cours…',
  'ui.reset.running.demo':
    'La démo repart de son état de départ. Cela prend quelques secondes, puis vous vous reconnectez.',
  'ui.reset.running.card':
    'Cela prend quelques secondes. Ensuite, « {{journey}} » commence à l’étape 1.',
  'ui.reset.done': 'La démo est remise à zéro.',
  'ui.reset.done.text': 'Reconnectez-vous pour continuer.',
  'ui.reset.done.signin': 'Se reconnecter',
  // D0 v161: an account a real person created, kept by the soft reset, erased by the full one.
  'ui.reset.running.kept':
    'Vos données et votre session sont gardées. Cela prend quelques secondes.',
  'ui.reset.running.erased':
    'Le compte que vous avez créé ici est effacé avec les données de démonstration. Cela prend quelques secondes.',
  'ui.reset.done.kept': 'Vos données sont gardées. Rechargez la page pour voir la démo à jour.',
  'ui.reset.done.reload': 'Recharger la page',
  'ui.reset.signin.erased':
    'Le compte que vous aviez créé ici a été effacé. Créez-en un autre ou choisissez un profil de démonstration.',
  'ui.reset.signin.title': 'La démo vient d’être remise à zéro.',
  'ui.reset.signin.demo':
    'Choisissez un profil de démonstration ou saisissez votre adresse e-mail pour continuer.',
  // BO-94 (D3 v233): the two boxes.
  'bo.demo.soft': 'Remise à zéro de la démo',
  'bo.demo.soft.text':
    'Rétablit les dossiers de démonstration (profils de démo et parcours guidés) à leur état de départ, pour rejouer un parcours. Les comptes créés par inscription, et ce qu’ils ont saisi, sont gardés.',
  'bo.demo.soft.code': 'Sans code.',
  'bo.demo.soft.button': 'Remettre la démo à zéro',
  'bo.demo.full': 'Remise à zéro complète',
  'bo.demo.full.text':
    'Fait la même chose, et efface aussi les comptes créés par inscription, avec tout ce qu’ils ont saisi. Les fonds reviennent à leurs valeurs de départ.',
  'bo.demo.full.code': 'Demande le code du présentateur.',
  'bo.demo.full.button': 'Tout remettre à zéro',
  'bo.demo.last.demo': '{{at}}, de la démo, par {{who}}',
  'bo.demo.last.full': '{{at}}, complète, par {{who}}',
  'bo.demo.last.visitor': 'un visiteur, depuis un parcours',
  // The confirmation: what is erased, what is kept, the people active.
  'bo.demo.soft.confirm': 'Remettre la démo à zéro ?',
  'bo.demo.full.confirm': 'Tout remettre à zéro ?',
  'bo.demo.soft.go': 'Remettre à zéro',
  'bo.demo.erase.typed':
    'ce qui a été saisi sur les profils de démo depuis la dernière remise à zéro',
  'bo.demo.keep': 'Elle garde :',
  'bo.demo.keep.point': 'Il garde :',
  'bo.demo.keep.progress': 'la progression des visiteurs (parcours terminés, collections)',
  'bo.demo.point.retail_to_check.then':
    'Puis la souscription de particulier est dans le statut « À contrôler », ses deux validations à faire.',
  'bo.demo.point.retail_funded.then':
    'Puis la souscription de particulier est dans le statut « À centraliser », ses deux validations faites et son paiement rapproché.',
  'bo.demo.point.institutional_in_progress.then':
    'Puis le dossier de l’entité est en cours de revue, son graphe de détention proposé et à valider.',
  'bo.demo.active.title': 'Personnes actives en ce moment',
  'bo.demo.active': '{{n}} navigateurs vus dans les 5 dernières minutes',
  'bo.demo.active.one': '1 navigateur vu dans les 5 dernières minutes',
  'bo.demo.active.journey': ', dont {{n}} dans un parcours guidé',
  'bo.demo.active.journey.account':
    ', dont {{n}} dans un parcours guidé et {{m}} sur un compte créé par inscription',
  'bo.demo.active.account': ', dont {{m}} sur un compte créé par inscription',
  'bo.demo.active.end':
    '. Elles seront prévenues 10 secondes avant. Cela ne bloque pas la remise à zéro.',
  'bo.demo.active.end.one':
    '. Elle sera prévenue 10 secondes avant. Cela ne bloque pas la remise à zéro.',
  'bo.demo.active.none': 'Personne n’est actif en ce moment, en dehors de vous.',
  'bo.demo.sessions.demo':
    'Les sessions des profils de démo prennent fin, la vôtre aussi : vous vous reconnecterez d’un clic.',
  'bo.demo.sessions.full': 'Toutes les sessions prennent fin, la vôtre aussi.',
  // The countdown at the top of the page.
  'bo.demo.count.demo': 'Remise à zéro de la démo dans {{n}} secondes.',
  'bo.demo.count.full': 'Remise à zéro complète dans {{n}} secondes.',
  'bo.demo.count.point': 'Point de reprise « {{point}} » dans {{n}} secondes.',
  'bo.demo.count.sr.demo': 'Remise à zéro de la démo dans 10 secondes.',
  'bo.demo.count.sr.full': 'Remise à zéro complète dans 10 secondes.',
  'bo.demo.count.sr.point': 'Point de reprise « {{point}} » dans 10 secondes.',
  'bo.demo.count.sr.three': 'Plus que 3 secondes.',
  'bo.demo.count.people': 'Les {{n}} personnes actives sont prévenues.',
  'bo.demo.count.people.one': 'La personne active est prévenue.',
  'bo.demo.count.nobody': 'Personne d’autre n’est actif.',
  'bo.demo.count.cancel': 'Annuler',
  // D3 v235 (#1229): BO-94's banner while it runs, by gesture, and past 30 seconds.
  'bo.demo.running.demo': 'Cela prend quelques secondes. Ensuite, la page se recharge.',
  'bo.demo.running.full':
    'Les comptes créés par inscription sont effacés aussi. Cela prend quelques secondes. Ensuite, la page se recharge.',
  'bo.demo.running.point':
    'Puis « {{point}} » est chargé. Cela prend quelques secondes. Ensuite, la page se recharge.',
  'bo.demo.running.long': 'C’est plus long que d’habitude. Elle continue : ne la relancez pas.',
  'bo.demo.cancelled': 'Remise à zéro annulée.',
  'bo.demo.cancelled.text': 'Rien n’a été effacé.',
  // The sign-in page once it is done.
  // D3 v237, state 5: BO-01's banner after the full reset.
  'bo.demo.signin.full.title': 'La démo vient d’être entièrement remise à zéro.',
  'bo.demo.signin.full':
    'Les comptes créés par inscription sont effacés aussi. Choisissez un profil de démonstration ou saisissez votre adresse e-mail pour continuer.',
}

export const demoResetEn: Record<keyof typeof demoResetFr, string> = {
  'ui.reset.toast.sr': 'The demo will be reset in 10 seconds.',
  'ui.reset.toast.title': 'The demo resets in {{n}} s',
  'ui.reset.toast.demo': 'What you do in the demo will go back to its starting state.',
  'ui.reset.toast.kept':
    'Your data are kept: only the demonstration’s data go back to their starting state.',
  'ui.reset.toast.erased': 'Full reset: the account you created here will be erased.',
  'ui.reset.toast.cancelled': 'Reset cancelled.',
  'ui.reset.toast.cancelled.text': 'Nothing changed, you can go on.',
  'ui.reset.card': 'Reset the demo and play again',
  'ui.reset.dialog.title': 'Reset the demo and play again?',
  'ui.reset.dialog.text':
    'The demonstration’s data go back to their starting state: files, subscriptions, distributions, journeys played. The accounts created by real people and their data are kept.',
  'ui.reset.dialog.then': 'Then “{{journey}}” starts at step 1.',
  'ui.reset.active': '{{n}} people are using the demo right now',
  'ui.reset.active.one': '1 person is using the demo right now',
  'ui.reset.active.journey': ', {{n}} of them in the middle of a journey',
  'ui.reset.active.end': '.',
  'ui.reset.active.text': 'They will see a message 10 seconds before. You can reset anyway.',
  'ui.reset.active.text.one': 'They will see a message 10 seconds before. You can reset anyway.',
  'ui.reset.quiet': 'Nobody else is using the demo right now.',
  'ui.reset.unread': 'Active people: cannot be read for now. The reset is still possible.',
  'ui.reset.confirm': 'Reset',
  'ui.reset.count.sr': 'Reset in 10 seconds.',
  'ui.reset.count': 'Reset in {{n}} s',
  'ui.reset.count.text': 'The people signed in are warned.',
  'ui.reset.abort': 'Cancel the reset',
  'ui.reset.failed': 'The reset did not go through.',
  'ui.reset.failed.text': 'Nothing was erased: it is done in full or not at all.',
  'ui.reset.retry': 'Try again',
  'ui.reset.running': 'Reset in progress…',
  'ui.reset.running.demo':
    'The demo goes back to its starting state. It takes a few seconds, then you sign in again.',
  'ui.reset.running.card': 'It takes a few seconds. Then “{{journey}}” starts at step 1.',
  'ui.reset.done': 'The demo is reset.',
  'ui.reset.done.text': 'Sign in again to go on.',
  'ui.reset.done.signin': 'Sign in again',
  'ui.reset.running.kept': 'Your data and your session are kept. It takes a few seconds.',
  'ui.reset.running.erased':
    'The account you created here is erased with the demonstration data. It takes a few seconds.',
  'ui.reset.done.kept': 'Your data are kept. Reload the page to see the demo up to date.',
  'ui.reset.done.reload': 'Reload the page',
  'ui.reset.signin.erased':
    'The account you had created here was erased. Create another one or choose a demonstration profile.',
  'ui.reset.signin.title': 'The demo has just been reset.',
  'ui.reset.signin.demo': 'Choose a demonstration profile or enter your e-mail address to go on.',
  'bo.demo.soft': 'Reset of the demo',
  'bo.demo.soft.text':
    'Restores the demonstration files (demo profiles and guided journeys) to their starting state, to play a journey again. The accounts created by sign-up, and what they entered, are kept.',
  'bo.demo.soft.code': 'No code.',
  'bo.demo.soft.button': 'Reset the demo',
  'bo.demo.full': 'Full reset',
  'bo.demo.full.text':
    'Does the same, and also erases the accounts created by sign-up, with all they entered. The funds go back to their starting values.',
  'bo.demo.full.code': 'Asks for the presenter’s code.',
  'bo.demo.full.button': 'Reset everything',
  'bo.demo.last.demo': '{{at}}, of the demo, by {{who}}',
  'bo.demo.last.full': '{{at}}, full, by {{who}}',
  'bo.demo.last.visitor': 'a visitor, from a journey',
  'bo.demo.soft.confirm': 'Reset the demo?',
  'bo.demo.full.confirm': 'Reset everything?',
  'bo.demo.soft.go': 'Reset',
  'bo.demo.erase.typed': 'what was entered on the demo profiles since the last reset',
  'bo.demo.keep': 'It keeps:',
  'bo.demo.keep.point': 'It keeps:',
  'bo.demo.keep.progress': 'the visitors’ progress (journeys finished, collections)',
  'bo.demo.point.retail_to_check.then':
    'Then the retail subscription has the status “To check”, its two checks to do.',
  'bo.demo.point.retail_funded.then':
    'Then the retail subscription has the status “To centralise”, its two checks done and its payment matched.',
  'bo.demo.point.institutional_in_progress.then':
    'Then the entity’s file is under review, its ownership graph proposed and to be checked.',
  'bo.demo.active.title': 'People active right now',
  'bo.demo.active': '{{n}} browsers seen in the last 5 minutes',
  'bo.demo.active.one': '1 browser seen in the last 5 minutes',
  'bo.demo.active.journey': ', {{n}} of them in a guided journey',
  'bo.demo.active.journey.account':
    ', {{n}} of them in a guided journey and {{m}} on an account created by sign-up',
  'bo.demo.active.account': ', {{m}} of them on an account created by sign-up',
  'bo.demo.active.end': '. They will be warned 10 seconds before. It does not block the reset.',
  'bo.demo.active.end.one': '. They will be warned 10 seconds before. It does not block the reset.',
  'bo.demo.active.none': 'Nobody is active right now, apart from you.',
  'bo.demo.sessions.demo':
    'The demo profiles’ sessions end, yours too: you will sign in again with one click.',
  'bo.demo.sessions.full': 'Every session ends, yours too.',
  'bo.demo.count.demo': 'Reset of the demo in {{n}} seconds.',
  'bo.demo.count.full': 'Full reset in {{n}} seconds.',
  'bo.demo.count.point': 'Checkpoint “{{point}}” in {{n}} seconds.',
  'bo.demo.count.sr.demo': 'Reset of the demo in 10 seconds.',
  'bo.demo.count.sr.full': 'Full reset in 10 seconds.',
  'bo.demo.count.sr.point': 'Checkpoint “{{point}}” in 10 seconds.',
  'bo.demo.count.sr.three': '3 seconds left.',
  'bo.demo.count.people': 'The {{n}} people active are warned.',
  'bo.demo.count.people.one': 'The person active is warned.',
  'bo.demo.count.nobody': 'Nobody else is active.',
  'bo.demo.count.cancel': 'Cancel',
  'bo.demo.running.demo': 'It takes a few seconds. Then the page reloads.',
  'bo.demo.running.full':
    'The accounts created by sign-up are erased too. It takes a few seconds. Then the page reloads.',
  'bo.demo.running.point':
    'Then “{{point}}” is loaded. It takes a few seconds. Then the page reloads.',
  'bo.demo.running.long': 'This is taking longer than usual. It goes on: do not start it again.',
  'bo.demo.cancelled': 'Reset cancelled.',
  'bo.demo.cancelled.text': 'Nothing was erased.',
  'bo.demo.signin.full.title': 'The demo has just been fully reset.',
  'bo.demo.signin.full':
    'The accounts created by sign-up are erased too. Choose a demonstration profile or enter your e-mail address to go on.',
}

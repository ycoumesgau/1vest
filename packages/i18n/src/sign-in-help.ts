// « Aide à la connexion » of the three portals (D0 v162-v163 `SignInHelp`, #1242), at
// `/aide-connexion`: what to do without a code, and a message to 1vest.

export const signInHelpFr = {
  'portal.signinhelp.back': 'Retour à la connexion',
  'portal.signinhelp.lead':
    'Vous ne recevez pas le code, ou il ne fonctionne pas ? Voici quoi faire.',
  'portal.signinhelp.profiles.title': 'Entrer sans code',
  'portal.signinhelp.profiles.body':
    'Les profils de démonstration ouvrent leur espace d’un clic, sans adresse ni code. Ils montrent tout ce que fait la démo.',
  'portal.signinhelp.profiles.action': 'Voir les profils de démonstration',
  'portal.signinhelp.address.title': 'Vérifier l’adresse',
  'portal.signinhelp.address.created':
    'Le code part seulement à l’adresse d’un compte créé dans la démo. Une autre adresse ne reçoit rien.',
  'portal.signinhelp.address.typo':
    'Une faute de frappe suffit : revenez à la connexion et saisissez l’adresse à nouveau.',
  'portal.signinhelp.address.spam':
    'Regardez dans les courriers indésirables. L’expéditeur est demo@1vest.app.',
  'portal.signinhelp.code.title': 'Le code vaut dix minutes',
  'portal.signinhelp.code.body':
    'Passé ce délai, le code ne fonctionne plus. Sur la page du code, « Renvoyer le code » vous en envoie un nouveau.',
  'portal.signinhelp.write.title': 'Écrire à 1vest',
  'portal.signinhelp.write.lead': 'Rien ne marche ? Dites-nous ce qui se passe.',
  'portal.signinhelp.write.email': 'Votre adresse e-mail',
  'portal.signinhelp.write.message': 'Votre message',
  'portal.signinhelp.write.send': 'Envoyer le message',
  'portal.signinhelp.write.sent': 'Message envoyé.',
  'portal.signinhelp.error.email':
    'Saisissez une adresse e-mail valide, par exemple nom@exemple.fr.',
  'portal.signinhelp.error.message': 'Écrivez votre message.',
  'portal.signinhelp.error.long': 'Votre message dépasse 2 000 caractères : raccourcissez-le.',
  'portal.signinhelp.capped.title': 'Limite du jour atteinte.',
  'portal.signinhelp.capped.body':
    'La démonstration accepte trois messages d’aide par jour et par adresse. Votre message n’a pas été envoyé : écrivez-nous de nouveau demain.',
  'portal.signinhelp.down.title': 'Le message n’est pas parti.',
  'portal.signinhelp.down.body': 'Votre texte est gardé ici : réessayez dans un instant.',
} as const

export const signInHelpEn: Record<keyof typeof signInHelpFr, string> = {
  'portal.signinhelp.back': 'Back to sign-in',
  'portal.signinhelp.lead': 'Not receiving the code, or it does not work? Here is what to do.',
  'portal.signinhelp.profiles.title': 'Enter without a code',
  'portal.signinhelp.profiles.body':
    'The demonstration profiles open their space in one click, with no address and no code. They show everything the demo does.',
  'portal.signinhelp.profiles.action': 'See the demonstration profiles',
  'portal.signinhelp.address.title': 'Check the address',
  'portal.signinhelp.address.created':
    'The code is sent only to the address of an account created in the demo. Any other address receives nothing.',
  'portal.signinhelp.address.typo':
    'A typo is enough: go back to sign-in and type the address again.',
  'portal.signinhelp.address.spam': 'Look in your junk mail. The sender is demo@1vest.app.',
  'portal.signinhelp.code.title': 'The code lasts ten minutes',
  'portal.signinhelp.code.body':
    'After that, the code no longer works. On the code page, « Send the code again » sends you a new one.',
  'portal.signinhelp.write.title': 'Write to 1vest',
  'portal.signinhelp.write.lead': 'Nothing works? Tell us what is happening.',
  'portal.signinhelp.write.email': 'Your e-mail address',
  'portal.signinhelp.write.message': 'Your message',
  'portal.signinhelp.write.send': 'Send the message',
  'portal.signinhelp.write.sent': 'Message sent.',
  'portal.signinhelp.error.email': 'Enter a valid e-mail address, for example name@example.com.',
  'portal.signinhelp.error.message': 'Write your message.',
  'portal.signinhelp.error.long': 'Your message is over 2,000 characters: shorten it.',
  'portal.signinhelp.capped.title': 'Daily limit reached.',
  'portal.signinhelp.capped.body':
    'The demonstration accepts three help messages a day per address. Your message was not sent: write to us again tomorrow.',
  'portal.signinhelp.down.title': 'The message was not sent.',
  'portal.signinhelp.down.body': 'Your text is kept here: try again in a moment.',
}

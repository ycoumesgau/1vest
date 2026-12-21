/**
 * INV-03 on an LP's start link, #723 points 1 to 3 (D1 v270 `InvitationConseilExterne`,
 * `InvitationRefus`): the outside adviser and the last day of their access, and the refusals
 * `core` answers after the code, field by field.
 */
export const investorLpAnswerFr = {
  'inv.lp.invitee.kind': 'Cette personne est',
  'inv.lp.invitee.inside': 'Un collaborateur du groupe',
  'inv.lp.invitee.outside': 'Un conseil externe',
  'inv.lp.ends': 'Dernier jour de l’accès',
  'inv.lp.ends.help':
    'JJ/MM/AAAA. {{name}} garde l’accès jusqu’à ce jour inclus, puis le perd sans rien faire. Vous pourrez changer cette date dans Équipe et droits.',
  'inv.lp.ends.help.unnamed':
    'JJ/MM/AAAA. Cette personne garde l’accès jusqu’à ce jour inclus, puis le perd sans rien faire. Vous pourrez changer cette date dans Équipe et droits.',
  'inv.lp.outside.note':
    'Un conseil externe prépare le dossier. Il ne signe pas : les signatures sont réservées aux personnes dont 1vest a accepté les pouvoirs.',
  'inv.lp.refused.title': 'Votre réponse n’est pas partie',
  'inv.lp.refused.one':
    'Votre adresse est confirmée. Corrigez le point signalé, puis envoyez à nouveau. Rien n’a été envoyé à la personne invitée.',
  'inv.lp.refused.many':
    'Votre adresse est confirmée. Corrigez les {{count}} points signalés, puis envoyez à nouveau. Rien n’a été envoyé à la personne invitée.',
  'inv.lp.refused.name': 'Indiquez votre nom.',
  'inv.lp.refused.name.long': 'Votre nom dépasse 120 caractères. Raccourcissez-le.',
  'inv.lp.refused.position':
    'Indiquez votre fonction, par exemple Président ou Directeur financier.',
  'inv.lp.refused.position.long': 'Votre fonction dépasse 120 caractères. Raccourcissez-la.',
  'inv.lp.refused.choice': 'Choisissez qui complète le dossier.',
  'inv.lp.refused.invitee': 'Indiquez le nom de la personne à inviter.',
  'inv.lp.refused.invitee.long': 'Ce nom dépasse 120 caractères. Raccourcissez-le.',
  'inv.lp.refused.email.same':
    'C’est votre propre adresse. Pour préparer le dossier vous-même, choisissez « Je m’en occupe ».',
  'inv.lp.refused.email.outside':
    'Cette adresse est hors de la boîte de démo : l’invitation n’est pas partie.',
  'inv.lp.refused.ends': 'Indiquez le dernier jour de l’accès de {{name}}.',
  'inv.lp.refused.ends.unnamed': 'Indiquez le dernier jour de l’accès de cette personne.',
  'inv.lp.refused.ends.past': 'Le {{date}} est passé. Choisissez aujourd’hui ou un jour à venir.',
  'inv.lp.refused.ends.format': 'Écrivez la date sous la forme JJ/MM/AAAA, par exemple 31/03/2027.',
  'inv.lp.refused.message':
    'Votre message dépasse 1 000 caractères. Raccourcissez-le de {{over}} caractères.',
  'inv.lp.refused.message.count': '{{count}} caractères sur 1 000',
  'inv.lp.refused.message.carry':
    'Votre message dépasse ce que la page peut garder. Raccourcissez-le, puis envoyez à nouveau.',
} as const

export const investorLpAnswerEn: Record<keyof typeof investorLpAnswerFr, string> = {
  'inv.lp.invitee.kind': 'This person is',
  'inv.lp.invitee.inside': 'A colleague in the group',
  'inv.lp.invitee.outside': 'An outside adviser',
  'inv.lp.ends': 'Last day of access',
  'inv.lp.ends.help':
    'DD/MM/YYYY. {{name}} keeps access through this day, then loses it with nothing to do. You can change this date in Team and rights.',
  'inv.lp.ends.help.unnamed':
    'DD/MM/YYYY. This person keeps access through this day, then loses it with nothing to do. You can change this date in Team and rights.',
  'inv.lp.outside.note':
    'An outside adviser prepares the file. They do not sign: signatures are for the people whose powers 1vest has accepted.',
  'inv.lp.refused.title': 'Your answer was not sent',
  'inv.lp.refused.one':
    'Your address is confirmed. Correct the point shown, then send again. Nothing was sent to the person invited.',
  'inv.lp.refused.many':
    'Your address is confirmed. Correct the {{count}} points shown, then send again. Nothing was sent to the person invited.',
  'inv.lp.refused.name': 'Enter your name.',
  'inv.lp.refused.name.long': 'Your name is over 120 characters. Shorten it.',
  'inv.lp.refused.position':
    'Enter your position, for example Chairman or Chief Financial Officer.',
  'inv.lp.refused.position.long': 'Your position is over 120 characters. Shorten it.',
  'inv.lp.refused.choice': 'Choose who completes the file.',
  'inv.lp.refused.invitee': 'Enter the name of the person to invite.',
  'inv.lp.refused.invitee.long': 'This name is over 120 characters. Shorten it.',
  'inv.lp.refused.email.same':
    'This is your own address. To prepare the file yourself, choose « I will do it ».',
  'inv.lp.refused.email.outside':
    'This address is outside the demo mailbox: the invitation was not sent.',
  'inv.lp.refused.ends': 'Enter the last day of {{name}}’s access.',
  'inv.lp.refused.ends.unnamed': 'Enter the last day of this person’s access.',
  'inv.lp.refused.ends.past': '{{date}} has passed. Choose today or a day to come.',
  'inv.lp.refused.ends.format': 'Write the date as DD/MM/YYYY, for example 31/03/2027.',
  'inv.lp.refused.message':
    'Your message is over 1,000 characters. Shorten it by {{over}} characters.',
  'inv.lp.refused.message.count': '{{count}} characters of 1,000',
  'inv.lp.refused.message.carry':
    'Your message is longer than the page can keep. Shorten it, then send again.',
}

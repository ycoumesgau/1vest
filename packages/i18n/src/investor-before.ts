/**
 * The investor portal's actions said before the click (#897, D1 suite v10): a position read
 * without signing for it, a direct debit that cannot be chosen yet, a signature suspended while
 * the file is restricted.
 */
export const investorBeforeFr = {
  'inv.pos.viewer.person':
    'Vous consultez ces parts, détenues par {{name}}. Une demande de rachat ou de transfert se fait depuis son espace.',
  'inv.pos.viewer.entity':
    'Ces parts sont détenues par {{name}}. Une demande de rachat se fait par une personne qui signe pour l’entité.',
  'inv.pos.viewer.unnamed':
    'Vous consultez ces parts. Une demande de rachat se fait par une personne qui signe pour la personne titulaire.',
  'inv.reg.todebit.off.review':
    'Le prélèvement s’ouvre une fois votre compte bancaire vérifié par 1vest. Vérification en cours depuis le {{date}}.',
  'inv.reg.todebit.off.update':
    'Le prélèvement s’ouvre une fois votre compte bancaire vérifié par 1vest, avec la mise à jour de votre dossier.',
  'inv.reg.todebit.off.none':
    'Le prélèvement demande un compte bancaire à votre nom dans votre dossier.',
  'inv.reg.todebit.off.add': 'Ajouter un compte bancaire',
  'inv.sign.suspended.title': 'La signature est suspendue',
  'inv.sign.suspended.late':
    'La mise à jour de votre dossier attendue avant le {{date}} n’est pas faite.',
  'inv.sign.suspended.late.undated': 'La mise à jour de votre dossier n’est pas faite.',
  'inv.sign.suspended.go': 'Faire la mise à jour',
  'inv.sign.suspended.late.caption':
    'Votre souscription est gardée telle quelle : vous la signerez une fois la mise à jour envoyée. Vos placements, vos distributions et vos relevés continuent normalement.',
} as const

export const investorBeforeEn: Record<keyof typeof investorBeforeFr, string> = {
  'inv.pos.viewer.person':
    'You are reading these units, held by {{name}}. A redemption or a transfer is asked from their own space.',
  'inv.pos.viewer.unnamed':
    'You are viewing these units. A redemption is requested by a person who signs for the holder.',
  'inv.pos.viewer.entity':
    'These units are held by {{name}}. A redemption is asked by a person who signs for the entity.',
  'inv.reg.todebit.off.review':
    'The direct debit opens once 1vest has checked your bank account. Check in progress since {{date}}.',
  'inv.reg.todebit.off.update':
    'The direct debit opens once 1vest has checked your bank account, with the update of your file.',
  'inv.reg.todebit.off.none': 'A direct debit needs a bank account in your name in your file.',
  'inv.reg.todebit.off.add': 'Add a bank account',
  'inv.sign.suspended.title': 'Signing is suspended',
  'inv.sign.suspended.late': 'The update of your file expected by {{date}} has not been made.',
  'inv.sign.suspended.late.undated': 'The update of your file has not been made.',
  'inv.sign.suspended.go': 'Make the update',
  'inv.sign.suspended.late.caption':
    'Your subscription is kept as it is: you will sign it once the update is sent. Your investments, distributions and statements carry on as usual.',
}

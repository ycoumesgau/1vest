// #345 (D1 v233): a bank account the back office entered on her approved file, from a RIB
// received by post or by e-mail, confirmed by her code in her space (INV-101, INV-50).
export const investorEnteredFr = {
  'inv.entered.banner.title': 'Un nouveau compte bancaire attend votre confirmation',
  'inv.entered.banner.body.post':
    '1vest l’a saisi le {{date}}, d’après le RIB reçu par courrier. Confirmez-le avec un code : nos équipes le vérifient ensuite, avant de l’utiliser.',
  'inv.entered.banner.body.email':
    '1vest l’a saisi le {{date}}, d’après le RIB reçu par e-mail. Confirmez-le avec un code : nos équipes le vérifient ensuite, avant de l’utiliser.',
  'inv.entered.action': 'Confirmer avec un code',
  'inv.entered.badge': 'À confirmer par un code',
  'inv.entered.mark.post': 'Saisi par 1vest le {{date}}, d’après le RIB reçu par courrier',
  'inv.entered.mark.email': 'Saisi par 1vest le {{date}}, d’après le RIB reçu par e-mail',
  'inv.entered.mark.replaces': '{{mark}} · il remplace le compte se terminant par {{last}}',
  'inv.entered.note':
    'Votre compte actuel reste utilisé tant que le nouveau n’est pas confirmé par vous, puis vérifié par nos équipes.',
  'inv.entered.confirm': 'Confirmer le nouveau compte',
  'inv.entered.bar.one':
    '« Tout est exact » confirme de nouveau votre autre bloc. Le compte bancaire se confirme à part, avec un code.',
  'inv.entered.bar.many':
    '« Tout est exact » confirme de nouveau vos {{count}} autres blocs, ensemble. Le compte bancaire se confirme à part, avec un code.',
  'inv.entered.info.badge': 'Un compte à confirmer',
  'inv.entered.info.value': 'Nouveau compte, IBAN (fictif) {{iban}}',
  'inv.entered.info.row': 'À confirmer à part, avec un code',
  'inv.entered.info.title': 'Votre nouveau compte bancaire attend votre code',
  'inv.entered.info.body':
    '« Tout est exact » confirme les autres informations. Le compte se confirme à part, avec un code envoyé par e-mail.',
  // Only for an order paid by transfer: a debit's mandate ends at her code (D3), not drawn.
  'inv.entered.info.transfer':
    'Vous pouvez continuer votre souscription : elle se règle par virement, ce changement ne la modifie pas.',
  'inv.entered.info.action': 'Confirmer le compte',
  'inv.entered.update.account': 'Nouveau compte (fictif) {{iban}}',
  'inv.entered.update.by.post': 'saisi par 1vest le {{date}} d’après le RIB reçu par courrier.',
  'inv.entered.update.by.email': 'saisi par 1vest le {{date}} d’après le RIB reçu par e-mail.',
  'inv.entered.update.replaces': 'Il remplace le compte se terminant par {{last}}.',
  'inv.entered.update.apart': 'Le compte bancaire se confirme à part, avec un code.',
  // D1 v235 `InfosAJourCompteSaisiPrelevement`: an order paid by direct debit.
  'inv.entered.info.debit':
    'Votre souscription se règle par prélèvement : une fois ce compte confirmé, le prélèvement attend que nos équipes l’aient vérifié, puis vous signez le mandat sur ce nouveau compte. Vous pouvez aussi régler par virement.',
  // D1 v235 `InfosAJourCompteControle`: back from the code, the account in checking.
  'inv.entered.info.checking': 'Un compte en cours de contrôle',
  'inv.entered.info.checking.mark': 'Confirmé par vous le {{date}}, en cours de contrôle',
  // D1 v235 `DossierCompteSaisiConfirmePrelevement`.
  'inv.entered.debit.body':
    'Nos équipes le vérifient avant de l’utiliser, et vous préviennent. Le mandat sur votre ancien compte a pris fin : le prélèvement de votre souscription est suspendu. Une fois le compte vérifié, vous signez un nouveau mandat.',
  // D1 v235 `DossierCompteSaisiRefus`.
  'inv.entered.refused.badge': 'Non confirmé',
  'inv.entered.refused.title': 'Ce compte ne peut pas être confirmé',
  'inv.entered.refused.body':
    'Son IBAN n’a pas passé nos contrôles. Rien n’a changé : votre compte actuel reste utilisé. Envoyez-nous un nouveau RIB, ou saisissez vous-même votre nouveau compte.',
  'inv.entered.refused.action': 'Saisir mon nouveau compte',
  // D1 v235 `DossierCompteSaisiConfirmeOrdre`: the code reached from INV-50.
  'inv.entered.confirmed.title': 'Votre nouveau compte est confirmé',
  'inv.entered.confirmed.body':
    'Nos équipes le vérifient avant de l’utiliser, et vous préviennent. Votre souscription vous attend là où vous l’avez laissée.',
  'inv.entered.confirmed.resume': 'Reprendre ma souscription',
} as const

export const investorEnteredEn: Record<keyof typeof investorEnteredFr, string> = {
  'inv.entered.banner.title': 'A new bank account awaits your confirmation',
  'inv.entered.banner.body.post':
    '1vest entered it on {{date}}, from the bank details received by post. Confirm it with a code: our teams then check it before using it.',
  'inv.entered.banner.body.email':
    '1vest entered it on {{date}}, from the bank details received by e-mail. Confirm it with a code: our teams then check it before using it.',
  'inv.entered.action': 'Confirm with a code',
  'inv.entered.badge': 'To confirm with a code',
  'inv.entered.mark.post': 'Entered by 1vest on {{date}}, from the bank details received by post',
  'inv.entered.mark.email':
    'Entered by 1vest on {{date}}, from the bank details received by e-mail',
  'inv.entered.mark.replaces': '{{mark}} · it replaces the account ending in {{last}}',
  'inv.entered.note':
    'Your current account stays in use until you confirm the new one and our teams have checked it.',
  'inv.entered.confirm': 'Confirm the new account',
  'inv.entered.bar.one':
    '“All correct” confirms your other block again. The bank account is confirmed separately, with a code.',
  'inv.entered.bar.many':
    '“All correct” confirms your {{count}} other blocks again, together. The bank account is confirmed separately, with a code.',
  'inv.entered.info.badge': 'An account to confirm',
  'inv.entered.info.value': 'New account, IBAN (fictitious) {{iban}}',
  'inv.entered.info.row': 'To confirm separately, with a code',
  'inv.entered.info.title': 'Your new bank account awaits your code',
  'inv.entered.info.body':
    '“All correct” confirms the other information. The account is confirmed separately, with a code sent by e-mail.',
  'inv.entered.info.transfer':
    'You can go on with your subscription: it is paid by transfer, and this change does not alter it.',
  'inv.entered.info.action': 'Confirm the account',
  'inv.entered.update.account': 'New account (fictitious) {{iban}}',
  'inv.entered.update.by.post':
    'entered by 1vest on {{date}} from the bank details received by post.',
  'inv.entered.update.by.email':
    'entered by 1vest on {{date}} from the bank details received by e-mail.',
  'inv.entered.update.replaces': 'It replaces the account ending in {{last}}.',
  'inv.entered.update.apart': 'The bank account is confirmed separately, with a code.',
  'inv.entered.info.debit':
    'Your subscription is paid by direct debit: once this account is confirmed, the debit waits until our teams have checked it, then you sign the mandate on this new account. You can also pay by transfer.',
  'inv.entered.info.checking': 'An account being checked',
  'inv.entered.info.checking.mark': 'Confirmed by you on {{date}}, being checked',
  'inv.entered.debit.body':
    'Our teams check it before using it, and will let you know. The mandate on your former account has ended: the direct debit of your subscription is suspended. Once the account is checked, you sign a new mandate.',
  'inv.entered.refused.badge': 'Not confirmed',
  'inv.entered.refused.title': 'This account cannot be confirmed',
  'inv.entered.refused.body':
    'Its IBAN did not pass our checks. Nothing has changed: your current account stays in use. Send us new bank details, or enter your new account yourself.',
  'inv.entered.refused.action': 'Enter my new account',
  'inv.entered.confirmed.title': 'Your new account is confirmed',
  'inv.entered.confirmed.body':
    'Our teams check it before using it, and will let you know. Your subscription is waiting where you left it.',
  'inv.entered.confirmed.resume': 'Resume my subscription',
}

// INV-101: the code that confirms a change of bank account, by e-mail. No account, no amount,
// no fund (foundations 12).
export const bankAccountFr = {
  'email.bank_code.subject': 'Votre code de confirmation',
  'email.bank_code.body':
    'Vous venez de demander un code pour confirmer le changement de votre compte bancaire dans votre espace investisseur, le {{date}} à {{time}}.\n\nVotre code : {{code}}. Il est valable {{validMinutes}} minutes. Saisissez-le dans votre espace, il ne vous sera jamais demandé par téléphone.',
  // D2 PAR-60, state 3: the firm head's change of the account the firm is paid to.
  'email.firm_bank_code.subject': 'Votre code de confirmation',
  'email.firm_bank_code.body':
    'Vous venez de demander un code pour confirmer le changement du compte à créditer de votre cabinet dans votre espace partenaire, le {{date}} à {{time}}.\n\nVotre code : {{code}}. Il est valable {{validMinutes}} minutes. Saisissez-le dans votre espace, il ne vous sera jamais demandé par téléphone.',
} as const

export const bankAccountEn: Record<keyof typeof bankAccountFr, string> = {
  'email.bank_code.subject': 'Your confirmation code',
  'email.bank_code.body':
    'You have just asked for a code to confirm the change of your bank account in your investor space, on {{date}} at {{time}}.\n\nYour code: {{code}}. It is valid for {{validMinutes}} minutes. Enter it in your space; you will never be asked for it by phone.',
  'email.firm_bank_code.subject': 'Your confirmation code',
  'email.firm_bank_code.body':
    'You have just asked for a code to confirm the change of the account your firm is paid to in your partner space, on {{date}} at {{time}}.\n\nYour code: {{code}}. It is valid for {{validMinutes}} minutes. Enter it in your space; you will never be asked for it by phone.',
}

/** « c•••••@exemple.fr »: where a code goes, never shown in full. */
export const masked = (email: string) => {
  const [name = '', domain = ''] = email.split('@')
  return domain ? `${name.slice(0, 1)}•••••@${domain}` : ''
}

/**
 * « +33 6 •• •• •• 42 » (D1 `BrancheAssistee`): a phone on the screen that asks how to be
 * contacted, its country, its first digit and its last two only; none under eight digits.
 */
export const maskedPhone = (phone: string) => {
  const digits = phone.replace(/[^\d+]/g, '')
  const french = digits.startsWith('+33')
    ? digits.slice(3)
    : digits.startsWith('0033')
      ? digits.slice(4)
      : digits.startsWith('0')
        ? digits.slice(1)
        : null
  if (french && french.length === 9) return `+33 ${french[0]} •• •• •• ${french.slice(-2)}`
  // Fewer than eight digits would show most of the number: none then.
  return digits.replace('+', '').length >= 8
    ? `${digits.slice(0, 3)} •• •• ${digits.slice(-2)}`
    : ''
}

/** « FR76 •••• 017 » (D1 v239 `MReglementMandatFaceId`): the country, check digits and last three. */
export function shortIban(iban: string): string {
  const plain = iban.replace(/\s+/g, '')
  return plain.length > 7 ? `${plain.slice(0, 4)} •••• ${plain.slice(-3)}` : '••••'
}

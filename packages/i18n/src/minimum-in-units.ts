/**
 * A class whose minimum is in units and which has no NAV published yet (#617, #656): the order
 * cannot be taken. The adviser's amount field (D2 v170 `PAR-31-minimum`, state 3 g) and the
 * investor's (D1 v259 `MontantMinimumParts`) say it before anything is typed.
 */
export const minimumInUnitsFr = {
  'partner.journey.amount.minimumUnknown':
    '{{units}} parts au moins, et cette part n’a pas encore de valeur liquidative : le montant qui les atteint n’est pas connu. L’ordre ne peut pas être pris avant sa première valeur publiée.',
  'partner.journey.amount.minimumUnknown.one':
    '1 part au moins, et cette part n’a pas encore de valeur liquidative : le montant qui l’atteint n’est pas connu. L’ordre ne peut pas être pris avant sa première valeur publiée.',
  'inv.amount.unknown.title': 'Cette part ne peut pas encore être souscrite',
  'inv.amount.unknown.text':
    'Son minimum est fixé en parts, {{units}} parts, et le fonds n’a pas encore publié de valeur de la part : le montant minimum ne peut pas être calculé, donc votre souscription ne peut pas être prise. Elle le pourra dès la première valeur publiée.',
  'inv.amount.unknown.text.one':
    'Son minimum est fixé en parts, 1 part, et le fonds n’a pas encore publié de valeur de la part : le montant minimum ne peut pas être calculé, donc votre souscription ne peut pas être prise. Elle le pourra dès la première valeur publiée.',
  'inv.amount.unknown.onevest': 'Écrire à 1vest',
  'inv.amount.unknown.adviser': 'Écrire à {{name}}',
  'inv.amount.unknown.funds': 'Voir les autres fonds',
} as const

export const minimumInUnitsEn: Record<keyof typeof minimumInUnitsFr, string> = {
  'partner.journey.amount.minimumUnknown':
    'At least {{units}} units, and this class has no NAV yet: the amount that reaches them is not known. The order cannot be taken before its first published value.',
  'partner.journey.amount.minimumUnknown.one':
    'At least 1 unit, and this class has no NAV yet: the amount that reaches it is not known. The order cannot be taken before its first published value.',
  'inv.amount.unknown.title': 'This class cannot be subscribed yet',
  'inv.amount.unknown.text':
    'Its minimum is set in units, {{units}} units, and the fund has not published a unit value yet: the minimum amount cannot be computed, so your subscription cannot be taken. It can be as soon as the first value is published.',
  'inv.amount.unknown.text.one':
    'Its minimum is set in units, 1 unit, and the fund has not published a unit value yet: the minimum amount cannot be computed, so your subscription cannot be taken. It can be as soon as the first value is published.',
  'inv.amount.unknown.onevest': 'Write to 1vest',
  'inv.amount.unknown.adviser': 'Write to {{name}}',
  'inv.amount.unknown.funds': 'See the other funds',
}

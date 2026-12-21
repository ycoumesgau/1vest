// Texts of PAR-31 step 2 as D2 v211 tells the fees (`PAR-31-revue`, state 6, issue #1241): who
// pays the entry fee and who receives it, what the client pays, what the firm receives. English
// beside every French text.
export const partnerFeesToldFr = {
  'partner.fees.field': 'Frais d’entrée pour votre cabinet',
  'partner.fees.help.amount': 'Soit {{amount}}.',
  'partner.fees.help.who':
    'Payés par le client en plus du montant investi, et versés en totalité à votre cabinet.',
  'partner.fees.help.who.f':
    'Payés par la cliente en plus du montant investi, et versés en totalité à votre cabinet.',
  'partner.fees.help.cap': '{{cap}} au plus pour la part {{code}}.',
  'partner.fees.client': 'Ce que paie le client',
  'partner.fees.client.fee.meta': 'en plus du montant, une fois',
  'partner.fees.management': 'Frais de gestion du fonds',
  'partner.fees.management.value': '{{rate}} par an',
  'partner.fees.management.meta': 'pris dans le fonds, déjà compris dans la valeur de la part',
  'partner.fees.cutoff': 'Centralisation visée',
  'partner.fees.cutoff.value': '{{day}}, {{time}}',
  'partner.fees.firm': 'Ce que perçoit votre cabinet',
  'partner.fees.none': 'Aucun',
  'partner.fees.firm.fee.meta': 'la totalité des frais d’entrée payés par le client',
  'partner.fees.firm.fee.meta.f': 'la totalité des frais d’entrée payés par la cliente',
  'partner.fees.firm.retro.meta':
    '{{share}} des frais de gestion, tant que le client garde ses parts',
  'partner.fees.firm.retro.meta.f':
    '{{share}} des frais de gestion, tant que la cliente garde ses parts',
  'partner.fees.free':
    'La rétrocession ne coûte rien de plus au client : c’est une part des frais de gestion qu’il paie dans tous les cas.',
  'partner.fees.free.f':
    'La rétrocession ne coûte rien de plus à la cliente : c’est une part des frais de gestion qu’elle paie dans tous les cas.',
  'partner.fees.rule.max': 'Le règlement du fonds en permet {{max}} au plus{{until}}.',
  'partner.fees.rule.max.pure':
    'Pour des parts au nominatif pur, le règlement du fonds en permet {{max}} au plus{{until}}.',
  'partner.fees.rule.fixed': 'Le règlement du fonds fixe ce taux{{until}}.',
  'partner.fees.rule.fixed.pure':
    'Le règlement du fonds fixe ce taux pour des parts au nominatif pur{{until}}.',
}

export const partnerFeesToldEn: Record<keyof typeof partnerFeesToldFr, string> = {
  'partner.fees.field': 'Entry fee for your firm',
  'partner.fees.help.amount': 'That is {{amount}}.',
  'partner.fees.help.who':
    'Paid by the client on top of the amount invested, and paid in full to your firm.',
  'partner.fees.help.who.f':
    'Paid by the client on top of the amount invested, and paid in full to your firm.',
  'partner.fees.help.cap': '{{cap}} at most for class {{code}}.',
  'partner.fees.client': 'What the client pays',
  'partner.fees.client.fee.meta': 'on top of the amount, once',
  'partner.fees.management': 'Fund management fee',
  'partner.fees.management.value': '{{rate}} a year',
  'partner.fees.management.meta': 'taken from the fund, already in the value of the unit',
  'partner.fees.cutoff': 'Intended centralisation',
  'partner.fees.cutoff.value': '{{day}}, {{time}}',
  'partner.fees.firm': 'What your firm receives',
  'partner.fees.none': 'None',
  'partner.fees.firm.fee.meta': 'all the entry fee the client pays',
  'partner.fees.firm.fee.meta.f': 'all the entry fee the client pays',
  'partner.fees.firm.retro.meta':
    '{{share}} of the management fee, as long as the client keeps the units',
  'partner.fees.firm.retro.meta.f':
    '{{share}} of the management fee, as long as the client keeps the units',
  'partner.fees.free':
    'The retrocession costs the client nothing more: it is a share of the management fee the client pays in any case.',
  'partner.fees.free.f':
    'The retrocession costs the client nothing more: it is a share of the management fee the client pays in any case.',
  'partner.fees.rule.max': 'The fund rules allow {{max}} at most{{until}}.',
  'partner.fees.rule.max.pure':
    'For units in pure registered form, the fund rules allow {{max}} at most{{until}}.',
  'partner.fees.rule.fixed': 'The fund rules set this rate{{until}}.',
  'partner.fees.rule.fixed.pure':
    'The fund rules set this rate for units in pure registered form{{until}}.',
}

/**
 * BO-21 lines 1 and 8 on a class's maximum and on a class subscribed without a distribution fee
 * (D3 v186 `BO-21-plafond-etats`, #790; VFO 3 A art. 6.2, VFC 3 E art. 6.3).
 */
export const backofficeCeilingFr = {
  'bo.check.1.source.waived.since':
    'Ordre : {{amount}}. Part {{class}} : {{minimum}}, sans minimum pour un fonds d’investissement alternatif. Porteur : {{holderName}}, fonds d’investissement alternatif confirmé par la conformité le {{aifSince}}.',
  'bo.check.1.source.below.aif_declared':
    'Ordre : {{amount}}. Part {{class}} : {{minimum}}, sans minimum pour un fonds d’investissement alternatif. Porteur : {{holderName}}, fonds d’investissement alternatif déclaré, pas encore confirmé.',
  'bo.check.1.block.below.aif_declared':
    'Le montant est sous le minimum de la part. La dispense des fonds d’investissement alternatifs ne joue qu’une fois le statut confirmé par la conformité, dans la revue du dossier de l’entité. Cette ligne ne se coche pas : elle se vérifie de nouveau dès que le statut est confirmé.',
  'bo.check.action.entityFile': 'Voir le dossier de l’entité',
  'bo.check.1.next.cumulated': 'À partir de {{from}} au total, c’est la part {{class}}.',
  'bo.check.1.next': 'À partir de {{from}}, c’est la part {{class}}.',
  'bo.fs.classes.range.initial': 'De {{minimum}} à {{maximum}} à la première souscription',
  'bo.fs.classes.range.cumulated': 'De {{minimum}} à {{maximum}}, au total souscrit dans le fonds',
  'bo.fs.classes.range': 'De {{minimum}} à {{maximum}}',
  'bo.fs.classes.least.initial': 'Au moins {{minimum}} à la première souscription',
  'bo.fs.classes.least.cumulated': 'Au moins {{minimum}}, au total souscrit dans le fonds',
  'bo.fs.classes.least': 'Au moins {{minimum}}',
  'bo.fs.classes.waivedAif': ', sans minimum pour un FIA',
  'bo.fs.classes.noFee': '. Sans frais de commercialisation',
  'bo.fs.classes.noRetrocession': ', sans rétrocession',
  'bo.check.1.max': 'Montant entre le minimum et le maximum de la part',
  'bo.check.1.source.met.max':
    'Ordre : {{amount}}. Part {{class}} : de {{minimum}} à {{maximum}} au total souscrit dans le fonds, hors droits d’entrée.',
  'bo.check.1.source.met.max.held':
    'Ordre : {{amount}}. Déjà souscrit dans le fonds : {{held}}, soit {{total}} au total. Part {{class}} : de {{minimum}} à {{maximum}} au total souscrit dans le fonds, hors droits d’entrée.',
  'bo.check.1.source.above_maximum.max':
    'Ordre : {{amount}}. Part {{class}} : de {{minimum}} à {{maximum}} au total souscrit dans le fonds, hors droits d’entrée.',
  'bo.check.1.source.above_maximum.max.held':
    'Ordre : {{amount}}. Déjà souscrit dans le fonds : {{held}}, soit {{total}} au total. Part {{class}} : de {{minimum}} à {{maximum}} au total souscrit dans le fonds, hors droits d’entrée.',
  'bo.check.1.block.above_maximum.max':
    'Avec cet ordre, le total souscrit dans le fonds dépasse le maximum de la part {{class}}. Cette ligne ne se coche pas : l’ordre se corrige, au plus {{room}}, ou une demande est ouverte.',
  'bo.check.1.block.above_maximum.max.held':
    'Avec cet ordre, le total souscrit dans le fonds dépasse le maximum de la part {{class}}. Cette ligne ne se coche pas : l’ordre se corrige, au plus {{room}}, ou une demande est ouverte.',
  'bo.check.1.source.above_maximum':
    'Ordre : {{amount}}. Maximum de la part {{class}} : {{maximum}}, hors droits d’entrée.',
  'bo.check.1.block.above_maximum':
    'Le montant dépasse le maximum de la part {{class}}. Cette ligne ne se coche pas : l’ordre se corrige, ou une demande est ouverte.',
  'bo.check.1.source.waived':
    'Ordre : {{amount}}. Part {{class}} : {{minimum}}, sans minimum pour un fonds d’investissement alternatif. Porteur : fonds d’investissement alternatif confirmé par la conformité.',
  'bo.check.8.source.within.nofee':
    'Ordre : {{entryFeeBp}}, canal conseillé. Part {{class}} : sans frais de commercialisation.',
  'bo.check.8.source.no_distribution_fee.nofee':
    'Ordre : {{entryFeeBp}}, canal conseillé. Part {{class}} : sans frais de commercialisation.',
  'bo.check.8.block.no_distribution_fee.nofee':
    'La part {{class}} se souscrit sans distributeur, ou par un distributeur qui ne facture pas de frais de commercialisation : un ordre conseillé n’y porte pas de droits d’entrée. Cette ligne ne se coche pas : l’ordre se corrige à 0 %, ou une demande est ouverte.',
  'bo.fs.who.maximum': 'Maximum de souscription',
  'bo.fs.who.maximum.none': 'Aucun maximum publié pour cette part.',
  'bo.fs.who.maximum.help':
    'Tel que publié, hors droits d’entrée, sur la même base que le minimum. Vide, la part n’a pas de maximum.',
  'bo.fs.who.waiver': 'Sans minimum pour',
  'bo.fs.who.waiver.aif': 'Fonds d’investissement alternatif (FIA)',
  'bo.fs.who.waiver.aif.small': 'Au sens de l’article L. 214-24 du code monétaire et financier.',
  'bo.fs.who.waiver.help':
    'Seulement si le statut du porteur est confirmé par la conformité, dans la revue du dossier de l’entité.',
  'bo.fs.who.nofee': 'Sans frais de commercialisation',
  'bo.fs.who.nofee.help':
    'Un ordre conseillé ne porte alors pas de droits d’entrée (ligne 8 du contrôle).',
  'bo.error.invalid.maximumAmount.below_minimum': 'Le maximum doit être au moins égal au minimum.',
  'bo.error.invalid.maximumAmount.invalid': 'Le maximum de souscription se saisit en euros.',
} as const

export const backofficeCeilingEn: Record<keyof typeof backofficeCeilingFr, string> = {
  'bo.check.1.source.waived.since':
    'Order: {{amount}}. Class {{class}}: {{minimum}}, no minimum for an alternative investment fund. Holder: {{holderName}}, alternative investment fund confirmed by compliance on {{aifSince}}.',
  'bo.check.1.source.below.aif_declared':
    'Order: {{amount}}. Class {{class}}: {{minimum}}, no minimum for an alternative investment fund. Holder: {{holderName}}, alternative investment fund declared, not yet confirmed.',
  'bo.check.1.block.below.aif_declared':
    'The amount is below the class’s minimum. The waiver for alternative investment funds applies only once compliance has confirmed the status, in the review of the entity’s file. This line cannot be ticked: it is checked again as soon as the status is confirmed.',
  'bo.check.action.entityFile': 'See the entity’s file',
  'bo.check.1.next.cumulated': 'From {{from}} in total, it is class {{class}}.',
  'bo.check.1.next': 'From {{from}}, it is class {{class}}.',
  'bo.fs.classes.range.initial': 'From {{minimum}} to {{maximum}} on the first subscription',
  'bo.fs.classes.range.cumulated':
    'From {{minimum}} to {{maximum}}, in total subscribed in the fund',
  'bo.fs.classes.range': 'From {{minimum}} to {{maximum}}',
  'bo.fs.classes.least.initial': 'At least {{minimum}} on the first subscription',
  'bo.fs.classes.least.cumulated': 'At least {{minimum}}, in total subscribed in the fund',
  'bo.fs.classes.least': 'At least {{minimum}}',
  'bo.fs.classes.waivedAif': ', no minimum for an AIF',
  'bo.fs.classes.noFee': '. No distribution fee',
  'bo.fs.classes.noRetrocession': ', no retrocession',
  'bo.check.1.max': 'Amount between the minimum and the maximum of the share class',
  'bo.check.1.source.met.max':
    'Order: {{amount}}. Class {{class}}: from {{minimum}} to {{maximum}} in total subscribed in the fund, before entry fees.',
  'bo.check.1.source.met.max.held':
    'Order: {{amount}}. Already subscribed in the fund: {{held}}, {{total}} in total. Class {{class}}: from {{minimum}} to {{maximum}} in total subscribed in the fund, before entry fees.',
  'bo.check.1.source.above_maximum.max':
    'Order: {{amount}}. Class {{class}}: from {{minimum}} to {{maximum}} in total subscribed in the fund, before entry fees.',
  'bo.check.1.source.above_maximum.max.held':
    'Order: {{amount}}. Already subscribed in the fund: {{held}}, {{total}} in total. Class {{class}}: from {{minimum}} to {{maximum}} in total subscribed in the fund, before entry fees.',
  'bo.check.1.block.above_maximum.max':
    'With this order, the total subscribed in the fund is above the maximum of class {{class}}. This line is not ticked: the order is corrected, to {{room}} at most, or a request is opened.',
  'bo.check.1.block.above_maximum.max.held':
    'With this order, the total subscribed in the fund is above the maximum of class {{class}}. This line is not ticked: the order is corrected, to {{room}} at most, or a request is opened.',
  'bo.check.1.source.above_maximum':
    'Order: {{amount}}. Maximum of class {{class}}: {{maximum}}, before entry fees.',
  'bo.check.1.block.above_maximum':
    'The amount is above the maximum of class {{class}}. This line is not ticked: the order is corrected, or a request is opened.',
  'bo.check.1.source.waived':
    'Order: {{amount}}. Class {{class}}: {{minimum}}, with no minimum for an alternative investment fund. Holder: an alternative investment fund confirmed by compliance.',
  'bo.check.8.source.within.nofee':
    'Order: {{entryFeeBp}}, advised channel. Class {{class}}: no distribution fee.',
  'bo.check.8.source.no_distribution_fee.nofee':
    'Order: {{entryFeeBp}}, advised channel. Class {{class}}: no distribution fee.',
  'bo.check.8.block.no_distribution_fee.nofee':
    'Class {{class}} is subscribed with no distributor, or through a distributor that charges no distribution fee: an advised order carries no entry fee on it. This line is not ticked: the order is corrected to 0%, or a request is opened.',
  'bo.fs.who.maximum': 'Maximum subscription',
  'bo.fs.who.maximum.none': 'No maximum published for this class.',
  'bo.fs.who.maximum.help':
    'As published, before entry fees, on the same basis as the minimum. Empty, the class has no maximum.',
  'bo.fs.who.waiver': 'No minimum for',
  'bo.fs.who.waiver.aif': 'Alternative investment fund (AIF)',
  'bo.fs.who.waiver.aif.small':
    'Within the meaning of article L. 214-24 of the French monetary and financial code.',
  'bo.fs.who.waiver.help':
    'Only once compliance has confirmed the holder’s status, in the review of the entity’s file.',
  'bo.fs.who.nofee': 'No distribution fee',
  'bo.fs.who.nofee.help': 'An advised order then carries no entry fee (line 8 of the check).',
  'bo.error.invalid.maximumAmount.below_minimum': 'The maximum must be at least the minimum.',
  'bo.error.invalid.maximumAmount.invalid': 'The maximum subscription is typed in euros.',
}

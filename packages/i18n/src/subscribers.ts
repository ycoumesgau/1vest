/**
 * The refusals of who may subscribe a class (#615, #617): a first subscription below the
 * fund's floor for a non-professional client (an FPS, RG AMF 423-27; a RAIF), a class
 * reserved to professional clients, one the platform takes no order on, a holder of a kind the
 * class is not open to; line 2 met for a company holder. No frame draws them:
 * each follows the sentence of its line or field as drawn (D3 v140 BO-21 « Contrôle », D1's
 * and D2's amount fields). Nor does any draw line 1 met on the minimum's basis (#616, D3 v163),
 * an order under the class's minimum that the client's holding or total subscribed lets through.
 */
export const subscribersFr = {
  'bo.check.2.source.met.entity':
    'Données du fonds\u00a0: part {{class}}, personne morale, {{channel}}.',
  'bo.check.2.block.not_eligible.lp':
    'La part {{class}} n’est pas ouverte aux personnes morales. Cette ligne ne se coche pas\u00a0: elle se corrige, ou une demande est ouverte.',
  'bo.check.2.block.holder_kind':
    'La part {{class}} n’est pas ouverte à ce souscripteur. Cette ligne ne se coche pas\u00a0: elle se corrige, ou une demande est ouverte.',
  'bo.check.1.source.met.after.initial':
    'Ordre\u00a0: {{amount}}. Minimum de la part {{class}}\u00a0: {{minimum}}, pour la première souscription\u00a0; le client détient déjà la part.',
  'bo.check.1.source.met.after.cumulated':
    'Ordre\u00a0: {{amount}}. Minimum de la part {{class}}\u00a0: {{minimum}} souscrits au total dans le fonds, atteint avec cet ordre.',
  'bo.check.1.source.below_access_floor':
    'Ordre\u00a0: {{amount}}. Minimum du fonds pour une première souscription d’un client non professionnel\u00a0: {{minimum}}.',
  'bo.check.1.block.below_access_floor':
    'Le montant est sous le minimum du fonds pour un client non professionnel. Cette ligne ne se coche pas\u00a0: elle se corrige, ou une demande est ouverte.',
  'bo.check.2.block.professional_only':
    'La part {{class}} est réservée aux clients professionnels. Cette ligne ne se coche pas\u00a0: elle se corrige, ou une demande est ouverte.',
  'bo.check.2.block.not_on_the_platform':
    'La part {{class}} ne se souscrit pas sur la plateforme. Cette ligne ne se coche pas\u00a0: elle se corrige, ou une demande est ouverte.',
  'partner.journey.amount.error.below_access_floor':
    'Ce montant est sous le minimum du fonds pour la première souscription d’un client non professionnel.',
  'inv.amount.entry.belowFloor':
    'Le montant est sous le minimum de ce fonds pour la première souscription d’un client non professionnel.',
}

export const subscribersEn: Record<keyof typeof subscribersFr, string> = {
  'bo.check.2.source.met.entity': 'Fund data: class {{class}}, legal person, {{channel}}.',
  'bo.check.2.block.not_eligible.lp':
    'Class {{class}} is not open to legal persons. This line cannot be ticked: it is corrected, or a request is opened.',
  'bo.check.2.block.holder_kind':
    'Class {{class}} is not open to this subscriber. This line cannot be ticked: it is corrected, or a request is opened.',
  'bo.check.1.source.met.after.initial':
    'Order: {{amount}}. Minimum of class {{class}}: {{minimum}}, for the first subscription; the client already holds the class.',
  'bo.check.1.source.met.after.cumulated':
    'Order: {{amount}}. Minimum of class {{class}}: {{minimum}} subscribed in total in the fund, reached with this order.',
  'bo.check.1.source.below_access_floor':
    'Order: {{amount}}. Fund minimum for a first subscription by a non-professional client: {{minimum}}.',
  'bo.check.1.block.below_access_floor':
    'The amount is below the fund’s minimum for a non-professional client. This line cannot be ticked: it is corrected, or a request is opened.',
  'bo.check.2.block.professional_only':
    'Class {{class}} is reserved to professional clients. This line cannot be ticked: it is corrected, or a request is opened.',
  'bo.check.2.block.not_on_the_platform':
    'Class {{class}} is not subscribed on the platform. This line cannot be ticked: it is corrected, or a request is opened.',
  'partner.journey.amount.error.below_access_floor':
    'This amount is below the fund’s minimum for a first subscription by a non-professional client.',
  'inv.amount.entry.belowFloor':
    'The amount is below this fund’s minimum for a first subscription by a non-professional client.',
}

/**
 * The adviser portal's actions said before the click (#897, D2 v197 PAR-avant-clic): a client
 * restricted, a class this subscriber cannot take, a file that no longer changes, a cancellation
 * that goes through 1vest.
 */
export const partnerBeforeFr = {
  'partner.journey.client.restricted': 'Opérations restreintes',
  'partner.journey.client.restricted.since': 'Opérations restreintes depuis le {{date}}',
  'partner.journey.class.insurers': 'Réservée aux compagnies d’assurance',
  'partner.journey.class.no_companies': 'Pas ouverte aux sociétés',
  'partner.journey.class.no_persons': 'Pas ouverte aux personnes physiques',
  'partner.journey.class.professional_only': 'Réservée aux clients professionnels',
  'partner.journey.class.not_eligible': 'Ce souscripteur n’en remplit pas les conditions',
  'partner.journey.class.help':
    'Seules les parts ouvertes à votre cabinet et à la souscription sont proposées. Une part que ce souscripteur ne peut pas prendre est grisée, avec la raison.',
  'partner.journey.class.fund': 'Voir la fiche du fonds',
  'partner.client.restricted.title': 'Nouvelles opérations restreintes',
  'partner.client.restricted.since': 'Depuis le {{date}}',
  'partner.client.restricted.body': 'Par la conformité de 1vest le {{date}} ; revue à venir.',
  'partner.client.restricted.next':
    'Une nouvelle souscription redevient possible après la décision de la conformité de 1vest sur la mise à jour. Ses placements, ses distributions et ses relevés continuent normalement.',
  'partner.client.review.line':
    'Le dossier est en cours de revue par 1vest depuis le {{date}} : il ne se modifie plus. Vous pourrez aider à le mettre à jour s’il revient vers le client.',
  'partner.client.review.line.female':
    'Le dossier est en cours de revue par 1vest depuis le {{date}} : il ne se modifie plus. Vous pourrez aider à le mettre à jour s’il revient vers la cliente.',
  'partner.client.review.line.undated':
    'Le dossier est en cours de revue par 1vest : il ne se modifie plus. Vous pourrez aider à le mettre à jour s’il revient vers le client.',
  'partner.client.review.line.undated.female':
    'Le dossier est en cours de revue par 1vest : il ne se modifie plus. Vous pourrez aider à le mettre à jour s’il revient vers la cliente.',
  'partner.household.help.in_review': 'En revue chez 1vest depuis le {{date}}',
  'partner.household.help.in_review.undated': 'En revue chez 1vest',
  'partner.household.help.nothing': 'Rien à mettre à jour · revue le {{date}}',
  'partner.household.help.nothing.undated': 'Rien à mettre à jour',
  'partner.track.signed':
    'Signée par le client le {{date}}. Après la signature, l’annulation passe par 1vest.',
  'partner.track.signed.f':
    'Signée par la cliente le {{date}}. Après la signature, l’annulation passe par 1vest.',
  'partner.track.withdrawal':
    'Fonds ELTIF : le client peut se rétracter jusqu’au {{date}} inclus, sans pénalité. Ensuite, l’annulation passe par 1vest.',
  'partner.track.withdrawal.f':
    'Fonds ELTIF : la cliente peut se rétracter jusqu’au {{date}} inclus, sans pénalité. Ensuite, l’annulation passe par 1vest.',
  'partner.track.write': 'Écrire à 1vest',
  'partner.amount.no_fee':
    'Aucun frais d’entrée sur la part {{code}} : son règlement la réserve aux souscriptions sans frais de commercialisation.',
  'partner.amount.no_fee.retro': 'Rétrocession du cabinet',
  'partner.amount.no_fee.retro.none': 'Aucune sur la part {{code}}',
  'partner.amount.no_fee.reset':
    'La part {{code}} ne prend pas de frais d’entrée : les frais de ce brouillon ont été remis à 0 %. Vérifiez puis continuez.',
  'partner.amount.max.refused.total':
    '{{most}} au plus : le règlement {{of}} limite la part {{code}} à {{maximum}} souscrits au total dans le fonds, hors droit d’entrée.',
  'partner.amount.max.refused.held':
    '{{most}} au plus : le règlement {{of}} limite la part {{code}} à {{maximum}} souscrits au total dans le fonds, hors droit d’entrée, et le client en a déjà souscrit {{held}}.',
  'partner.amount.max.refused.held.f':
    '{{most}} au plus : le règlement {{of}} limite la part {{code}} à {{maximum}} souscrits au total dans le fonds, hors droit d’entrée, et la cliente en a déjà souscrit {{held}}.',
  'partner.amount.max.refused':
    '{{most}} au plus : c’est le maximum de la part {{code}} pour une souscription.',
  'partner.amount.floor':
    '{{floor}} au moins pour une première souscription : c’est le seuil d’accès de ce fonds pour un client non professionnel.',
  'partner.amount.min.refused.total':
    '{{least}} au moins pour atteindre le minimum de {{minimum}} souscrits au total dans le fonds.',
  'partner.amount.range':
    'Entre {{least}} et {{most}} souscrits au total dans le fonds, hors droit d’entrée.',
  'partner.amount.max': '{{most}} au plus souscrits au total dans le fonds, hors droit d’entrée.',
  'partner.amount.max.each': '{{most}} au plus pour une souscription en part {{code}}.',
  'partner.amount.min.first': '{{least}} au moins pour une première souscription en part {{code}}',
  'partner.amount.min.each': '{{least}} au moins pour une souscription en part {{code}}',
  'partner.amount.max.reached':
    'Le client a déjà souscrit {{held}} dans ce fonds, le maximum de la part {{code}} : une nouvelle souscription dans cette part n’est pas possible.',
  'partner.amount.max.reached.f':
    'La cliente a déjà souscrit {{held}} dans ce fonds, le maximum de la part {{code}} : une nouvelle souscription dans cette part n’est pas possible.',
  'partner.amount.max.held':
    'Le client a déjà souscrit {{held}} dans ce fonds : {{most}} au plus pour rester sous le maximum de {{maximum}} souscrits au total, hors droit d’entrée.',
  'partner.amount.max.held.f':
    'La cliente a déjà souscrit {{held}} dans ce fonds : {{most}} au plus pour rester sous le maximum de {{maximum}} souscrits au total, hors droit d’entrée.',
  'partner.amount.min.left':
    'Le client a déjà souscrit {{held}} dans cette part : {{least}} au moins pour atteindre le minimum de {{minimum}} souscrits au total dans le fonds.',
  'partner.amount.min.left.f':
    'La cliente a déjà souscrit {{held}} dans cette part : {{least}} au moins pour atteindre le minimum de {{minimum}} souscrits au total dans le fonds.',
  'partner.amount.min.reached':
    'Le client a déjà souscrit au moins {{minimum}} dans cette part : pas de minimum pour cette nouvelle souscription.',
  'partner.amount.min.reached.f':
    'La cliente a déjà souscrit au moins {{minimum}} dans cette part : pas de minimum pour cette nouvelle souscription.',
  'partner.amount.min.held':
    'Le client détient déjà la part {{code}} {{of}} : pas de minimum pour cette nouvelle souscription.',
  'partner.amount.min.held.f':
    'La cliente détient déjà la part {{code}} {{of}} : pas de minimum pour cette nouvelle souscription.',
}

export const partnerBeforeEn: Record<keyof typeof partnerBeforeFr, string> = {
  'partner.journey.client.restricted': 'Operations restricted',
  'partner.journey.client.restricted.since': 'Operations restricted since {{date}}',
  'partner.journey.class.insurers': 'Reserved for insurance companies',
  'partner.journey.class.no_companies': 'Not open to companies',
  'partner.journey.class.no_persons': 'Not open to natural persons',
  'partner.journey.class.professional_only': 'Reserved for professional clients',
  'partner.journey.class.not_eligible': 'This subscriber does not meet its conditions',
  'partner.journey.class.help':
    'Only the classes open to your firm and to subscription are offered. A class this subscriber cannot take is greyed, with the reason.',
  'partner.journey.class.fund': 'See the fund’s page',
  'partner.client.restricted.title': 'New operations restricted',
  'partner.client.restricted.since': 'Since {{date}}',
  'partner.client.restricted.body': 'By 1vest’s compliance on {{date}}; review to come.',
  'partner.client.restricted.next':
    'A new subscription becomes possible again after 1vest’s compliance decides on the update. Their holdings, distributions and statements go on as usual.',
  'partner.client.review.line':
    'The file has been under review by 1vest since {{date}}: it no longer changes. You can help update it if it comes back to the client.',
  'partner.client.review.line.female':
    'The file has been under review by 1vest since {{date}}: it no longer changes. You can help update it if it comes back to the client.',
  'partner.client.review.line.undated':
    'The file is under review by 1vest: it no longer changes. You can help update it if it comes back to the client.',
  'partner.client.review.line.undated.female':
    'The file is under review by 1vest: it no longer changes. You can help update it if it comes back to the client.',
  'partner.household.help.in_review': 'Under review at 1vest since {{date}}',
  'partner.household.help.in_review.undated': 'Under review at 1vest',
  'partner.household.help.nothing': 'Nothing to update · review on {{date}}',
  'partner.household.help.nothing.undated': 'Nothing to update',
  'partner.track.signed':
    'Signed by the client on {{date}}. After the signature, a cancellation goes through 1vest.',
  'partner.track.signed.f':
    'Signed by the client on {{date}}. After the signature, a cancellation goes through 1vest.',
  'partner.track.withdrawal':
    'ELTIF fund: the client may withdraw until {{date}} inclusive, without penalty. After that, a cancellation goes through 1vest.',
  'partner.track.withdrawal.f':
    'ELTIF fund: the client may withdraw until {{date}} inclusive, without penalty. After that, a cancellation goes through 1vest.',
  'partner.track.write': 'Write to 1vest',
  'partner.amount.no_fee':
    'No entry fee on class {{code}}: its rules reserve it to subscriptions without distribution fees.',
  'partner.amount.no_fee.retro': 'Firm’s retrocession',
  'partner.amount.no_fee.retro.none': 'None on class {{code}}',
  'partner.amount.no_fee.reset':
    'Class {{code}} takes no entry fee: this draft’s fees were reset to 0%. Check, then continue.',
  'partner.amount.max.refused.total':
    '{{most}} at most: the rules {{of}} limit class {{code}} to {{maximum}} subscribed in total in the fund, excluding entry fees.',
  'partner.amount.max.refused.held':
    '{{most}} at most: the rules {{of}} limit class {{code}} to {{maximum}} subscribed in total in the fund, excluding entry fees, and the client has already subscribed {{held}}.',
  'partner.amount.max.refused.held.f':
    '{{most}} at most: the rules {{of}} limit class {{code}} to {{maximum}} subscribed in total in the fund, excluding entry fees, and the client has already subscribed {{held}}.',
  'partner.amount.max.refused':
    '{{most}} at most: that is class {{code}}’s maximum for one subscription.',
  'partner.amount.floor':
    '{{floor}} at least for a first subscription: that is this fund’s access threshold for a non-professional client.',
  'partner.amount.min.refused.total':
    '{{least}} at least to reach the minimum of {{minimum}} subscribed in total in the fund.',
  'partner.amount.range':
    'Between {{least}} and {{most}} subscribed in total in the fund, excluding entry fees.',
  'partner.amount.max': '{{most}} at most subscribed in total in the fund, excluding entry fees.',
  'partner.amount.max.each': '{{most}} at most for a subscription in class {{code}}.',
  'partner.amount.min.first': '{{least}} at least for a first subscription in class {{code}}',
  'partner.amount.min.each': '{{least}} at least for a subscription in class {{code}}',
  'partner.amount.max.reached':
    'The client has already subscribed {{held}} in this fund, class {{code}}’s maximum: a new subscription in this class is not possible.',
  'partner.amount.max.reached.f':
    'The client has already subscribed {{held}} in this fund, class {{code}}’s maximum: a new subscription in this class is not possible.',
  'partner.amount.max.held':
    'The client has already subscribed {{held}} in this fund: {{most}} at most to stay under the maximum of {{maximum}} subscribed in total, excluding entry fees.',
  'partner.amount.max.held.f':
    'The client has already subscribed {{held}} in this fund: {{most}} at most to stay under the maximum of {{maximum}} subscribed in total, excluding entry fees.',
  'partner.amount.min.left':
    'The client has already subscribed {{held}} in this class: {{least}} at least to reach the minimum of {{minimum}} subscribed in total in the fund.',
  'partner.amount.min.left.f':
    'The client has already subscribed {{held}} in this class: {{least}} at least to reach the minimum of {{minimum}} subscribed in total in the fund.',
  'partner.amount.min.reached':
    'The client has already subscribed at least {{minimum}} in this class: no minimum for this new subscription.',
  'partner.amount.min.reached.f':
    'The client has already subscribed at least {{minimum}} in this class: no minimum for this new subscription.',
  'partner.amount.min.held':
    'The client already holds class {{code}} {{of}}: no minimum for this new subscription.',
  'partner.amount.min.held.f':
    'The client already holds class {{code}} {{of}}: no minimum for this new subscription.',
}

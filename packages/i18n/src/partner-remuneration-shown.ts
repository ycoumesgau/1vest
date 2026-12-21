/**
 * The firm's remuneration where the adviser decides (#148, S-G): « Rémunération perçue sur ce
 * client » on PAR-21 for the firm head (D2 PAR-21 · États, state 4), and the retrocession beside
 * the entry fee in PAR-31's « Rémunération de votre cabinet » (D2 PAR-31, nominal).
 */
export const partnerRemunerationShownFr = {
  'partner.client.pay.title': 'Rémunération perçue sur ce client',
  'partner.client.pay.fees': 'Frais d’entrée',
  'partner.client.pay.retro': 'Rétrocessions',
  'partner.client.pay.q.1': '1er',
  'partner.client.pay.q.2': '2e',
  'partner.client.pay.q.3': '3e',
  'partner.client.pay.q.4': '4e',
  'partner.client.pay.and': '{{a}} et {{b}}',
  'partner.client.pay.statements.one': 'Relevé du {{q}} trimestre',
  'partner.client.pay.statements.some': 'Relevés des {{list}} trimestres',
  'partner.client.pay.statements.3': 'Relevés des trois premiers trimestres',
  'partner.client.pay.statements.4': 'Relevés des quatre trimestres',
  'partner.client.pay.pending.all': ', en attente de paiement',
  'partner.client.pay.none': 'Aucun relevé de {{year}} ne porte encore sur ce client.',
  'partner.client.pay.none.f': 'Aucun relevé de {{year}} ne porte encore sur cette cliente.',
  'partner.client.pay.none.from':
    'Aucun relevé de {{year}} ne porte encore sur ce client : ses parts, émises le {{date}}, comptent à partir du relevé du {{q}} trimestre.',
  'partner.client.pay.none.from.f':
    'Aucun relevé de {{year}} ne porte encore sur cette cliente : ses parts, émises le {{date}}, comptent à partir du relevé du {{q}} trimestre.',
  'partner.client.pay.arrived': '{{name}} est au cabinet depuis le {{date}}.',
  'partner.client.pay.pending': ', dont {{amount}} en attente de paiement',
  'partner.client.pay.to_come':
    'Les frais d’entrée de la souscription en cours compteront à l’émission des parts.',
  'partner.client.pay.use':
    'Ce montant sert au relevé annuel des frais que le cabinet remet au client.',
  'partner.client.pay.use.f':
    'Ce montant sert au relevé annuel des frais que le cabinet remet à la cliente.',
  'partner.journey.pay.retro': 'Rétrocession',
  'partner.journey.pay.retro.value': '{{amount}} par an',
  'partner.journey.pay.retro.meta': '{{rate}} de la valeur des parts',
  'partner.journey.pay.retro.meta.invested': '{{rate}} du montant investi',
  'partner.journey.pay.retro.lead':
    'La rétrocession est de {{share}} des frais de gestion de la part {{code}} ({{fee}} par an)',
  'partner.journey.pay.retro.lead.subscribed':
    'La rétrocession est de {{share}} des frais de gestion de la part {{code}} ({{fee}} par an du montant souscrit)',
  'partner.journey.pay.retro.lead.nav':
    'La rétrocession est de {{rate}} par an de la valeur des parts',
  'partner.journey.pay.retro.max':
    '{{lead}} ; le règlement du fonds en permet {{max}} au plus{{until}}.',
  'partner.journey.pay.retro.max.pure':
    '{{lead}} ; pour des parts au nominatif pur, le règlement du fonds en permet {{max}} au plus{{until}}.',
  'partner.journey.pay.retro.fixed': '{{lead}} ; le règlement du fonds fixe ce taux{{until}}.',
  'partner.journey.pay.retro.fixed.nav':
    '{{lead}} : c’est le taux que le règlement du fonds fixe{{until}}.',
  'partner.journey.pay.retro.fixed.pure':
    '{{lead}} : c’est le taux que le règlement du fonds fixe pour des parts au nominatif pur{{until}}.',
  'partner.journey.pay.retro.until': ', jusqu’au {{date}}',
  'partner.journey.pay.retro.base.nav': 'Montant à la valeur d’aujourd’hui.',
  'partner.journey.pay.retro.base.subscribed':
    'Montant calculé sur le montant investi, hors frais d’entrée.',
  'partner.journey.pay.retro.seen': 'Le client voit ces deux lignes avant de signer.',
  'partner.journey.pay.retro.seen.f': 'La cliente voit ces deux lignes avant de signer.',
}

/**
 * INV-54, advised channel: « Ce que reçoit le cabinet de votre conseiller » (D1 v288 `Signature`,
 * D1 suite v36 `SignatureRemuneration`, #148), the two lines the adviser saw on PAR-31.
 */
export const investorFirmPayFr = {
  'inv.sign.firm.title': 'Ce que reçoit le cabinet de votre conseiller',
  'inv.sign.firm.fee': 'Frais d’entrée, une seule fois',
  'inv.sign.firm.fee.meta': '{{rate}} du montant investi',
  'inv.sign.firm.fee.none':
    'Votre conseiller n’applique pas de frais d’entrée sur cette souscription.',
  'inv.sign.firm.share': 'Part des frais de gestion du fonds, chaque année',
  'inv.sign.firm.share.value': 'Environ {{amount}} par an',
  'inv.sign.firm.share.meta': '{{rate}} de la valeur de vos parts',
  'inv.sign.firm.share.meta.fee':
    '{{rate}} de la valeur de vos parts, soit {{share}} des frais de gestion',
  'inv.sign.firm.share.none': 'Aucune',
  'inv.sign.firm.share.none.meta':
    'Le cabinet ne reçoit pas de part des frais de gestion sur cette part du fonds.',
  'inv.sign.firm.note.both':
    '{{firm}} reçoit ces sommes pour son conseil. Elles sont comprises dans vos frais d’entrée et dans les frais de gestion du fonds : vous ne payez rien de plus.',
  'inv.sign.firm.note.fee':
    '{{firm}} reçoit cette somme pour son conseil. Elle est comprise dans vos frais d’entrée : vous ne payez rien de plus.',
  'inv.sign.firm.note.share':
    '{{firm}} reçoit cette somme pour son conseil. Elle est comprise dans les frais de gestion du fonds : vous ne payez rien de plus.',
  'inv.sign.firm.note.neither':
    '{{firm}} ne reçoit rien de 1vest sur cette souscription : ni frais d’entrée, ni part des frais de gestion du fonds.',
}

export const investorFirmPayEn: Record<keyof typeof investorFirmPayFr, string> = {
  'inv.sign.firm.title': 'What your adviser’s firm receives',
  'inv.sign.firm.fee': 'Entry fee, once',
  'inv.sign.firm.fee.meta': '{{rate}} of the amount invested',
  'inv.sign.firm.fee.none': 'Your adviser charges no entry fee on this subscription.',
  'inv.sign.firm.share': 'Share of the fund’s management fee, each year',
  'inv.sign.firm.share.value': 'About {{amount}} a year',
  'inv.sign.firm.share.meta': '{{rate}} of the value of your units',
  'inv.sign.firm.share.meta.fee':
    '{{rate}} of the value of your units, i.e. {{share}} of the management fee',
  'inv.sign.firm.share.none': 'None',
  'inv.sign.firm.share.none.meta':
    'The firm receives no share of the management fee on this share class.',
  'inv.sign.firm.note.both':
    '{{firm}} receives these amounts for its advice. They are included in your entry fee and in the fund’s management fee: you pay nothing more.',
  'inv.sign.firm.note.fee':
    '{{firm}} receives this amount for its advice. It is included in your entry fee: you pay nothing more.',
  'inv.sign.firm.note.share':
    '{{firm}} receives this amount for its advice. It is included in the fund’s management fee: you pay nothing more.',
  'inv.sign.firm.note.neither':
    '{{firm}} receives nothing from 1vest on this subscription: no entry fee and no share of the fund’s management fee.',
}

export const partnerRemunerationShownEn: Record<keyof typeof partnerRemunerationShownFr, string> = {
  'partner.client.pay.title': 'Remuneration received on this client',
  'partner.client.pay.fees': 'Entry fees',
  'partner.client.pay.retro': 'Retrocessions',
  'partner.client.pay.q.1': '1st',
  'partner.client.pay.q.2': '2nd',
  'partner.client.pay.q.3': '3rd',
  'partner.client.pay.q.4': '4th',
  'partner.client.pay.and': '{{a}} and {{b}}',
  'partner.client.pay.statements.one': 'Statement of the {{q}} quarter',
  'partner.client.pay.statements.some': 'Statements of the {{list}} quarters',
  'partner.client.pay.statements.3': 'Statements of the first three quarters',
  'partner.client.pay.statements.4': 'Statements of the four quarters',
  'partner.client.pay.pending.all': ', awaiting payment',
  'partner.client.pay.none': 'No {{year}} statement covers this client yet.',
  'partner.client.pay.none.f': 'No {{year}} statement covers this client yet.',
  'partner.client.pay.none.from':
    'No {{year}} statement covers this client yet: his units, issued on {{date}}, count from the statement of the {{q}} quarter.',
  'partner.client.pay.none.from.f':
    'No {{year}} statement covers this client yet: her units, issued on {{date}}, count from the statement of the {{q}} quarter.',
  'partner.client.pay.arrived': '{{name}} has been with the firm since {{date}}.',
  'partner.client.pay.pending': ', of which {{amount}} awaiting payment',
  'partner.client.pay.to_come':
    'The entry fees of the subscription in progress will count when its units are issued.',
  'partner.client.pay.use':
    'This amount feeds the yearly statement of costs the firm gives the client.',
  'partner.client.pay.use.f':
    'This amount feeds the yearly statement of costs the firm gives the client.',
  'partner.journey.pay.retro': 'Retrocession',
  'partner.journey.pay.retro.value': '{{amount}} a year',
  'partner.journey.pay.retro.meta': '{{rate}} of the value of the units',
  'partner.journey.pay.retro.meta.invested': '{{rate}} of the amount invested',
  'partner.journey.pay.retro.lead':
    'The retrocession is {{share}} of the management fee of class {{code}} ({{fee}} a year)',
  'partner.journey.pay.retro.lead.subscribed':
    'The retrocession is {{share}} of the management fee of class {{code}} ({{fee}} a year of the amount subscribed)',
  'partner.journey.pay.retro.lead.nav':
    'The retrocession is {{rate}} a year of the value of the units',
  'partner.journey.pay.retro.max': '{{lead}}; the fund rules allow {{max}} at most{{until}}.',
  'partner.journey.pay.retro.max.pure':
    '{{lead}}; for units in pure registered form, the fund rules allow {{max}} at most{{until}}.',
  'partner.journey.pay.retro.fixed': '{{lead}}; the fund rules set this rate{{until}}.',
  'partner.journey.pay.retro.fixed.nav': '{{lead}}: it is the rate the fund rules set{{until}}.',
  'partner.journey.pay.retro.fixed.pure':
    '{{lead}}: it is the rate the fund rules set for units in pure registered form{{until}}.',
  'partner.journey.pay.retro.until': ', until {{date}}',
  'partner.journey.pay.retro.base.nav': 'Amount at today’s value.',
  'partner.journey.pay.retro.base.subscribed':
    'Amount computed on the amount invested, excluding the entry fee.',
  'partner.journey.pay.retro.seen': 'The client sees these two lines before signing.',
  'partner.journey.pay.retro.seen.f': 'The client sees these two lines before signing.',
}

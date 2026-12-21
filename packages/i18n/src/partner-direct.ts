// Texts of a client's own subscriptions shown to the firm (lot 2, #253): the board « PAR-21 ·
// Souscriptions faites seule, côté cabinet » of the D2 canvas (v133) and PAR-20 · Mise en
// relation, états, state 7. A key without `.m` or `.f` is the one drawn; the other gender sits
// beside it. `{{name}}` and the like are filled by the portal.
export const partnerDirectFr = {
  'partner.direct.badge': 'Souscrite en direct',
  'partner.direct.block': 'Souscriptions faites seule',
  'partner.direct.block.m': 'Souscriptions faites seul',
  'partner.direct.shown': 'Montrées par la cliente',
  'partner.direct.shown.m': 'Montrées par le client',
  'partner.direct.note':
    'Montrées depuis {{when}}, à la demande {{of}}, qui peut changer d’avis à tout moment. Vous les suivez sans pouvoir les modifier : ni rachat, ni modification. Elles restent en direct et ne vous rapportent aucune rémunération.',
  'partner.direct.hidden':
    'Si {{name}} a souscrit seule, ces souscriptions ne vous sont montrées qu’avec son accord. Elle le donne ou le retire dans son espace, à tout moment.',
  'partner.direct.hidden.m':
    'Si {{name}} a souscrit seul, ces souscriptions ne vous sont montrées qu’avec son accord. Il le donne ou le retire dans son espace, à tout moment.',
  'partner.direct.since.on': 'le {{date}}',
  'partner.direct.with_firm': 'Avec le cabinet',
  'partner.direct.with_firm.count': '{{count}} en cours',
  'partner.direct.line.issued.one': 'Parts émises le {{date}} · {{units}} part',
  'partner.direct.line.issued.many': 'Parts émises le {{date}} · {{units}} parts',
  'partner.direct.line.open': '{{status}} · {{turn}} depuis {{age}}',
  'partner.direct.line.done': '{{status}} le {{date}}',
  'partner.direct.turn.me': 'à vous d’agir',
  'partner.direct.turn.client': 'au client d’agir',
  'partner.direct.turn.client.f': 'à la cliente d’agir',
  'partner.direct.turn.adviser': 'à un autre conseiller d’agir',
  'partner.direct.turn.onevest': 'chez 1vest',
  'partner.direct.of_which': 'dont {{amount}} souscrits en direct',
  'partner.direct.assets.one':
    'dont {{amount}} souscrits en direct, montrés par {{count}} client : ils ne vous rapportent aucune rémunération',
  'partner.direct.assets.many':
    'dont {{amount}} souscrits en direct, montrés par {{count}} clients : ils ne vous rapportent aucune rémunération',
  'partner.direct.activity.shown': '{{name}} vous montre ses souscriptions faites seule',
  'partner.direct.activity.shown.m': '{{name}} vous montre ses souscriptions faites seul',
  'partner.direct.activity.hidden': '{{name}} ne vous montre plus ses souscriptions faites seule',
  'partner.direct.activity.hidden.m': '{{name}} ne vous montre plus ses souscriptions faites seul',
  'partner.direct.event.shown': 'Accord donné : souscriptions faites seule montrées au cabinet',
  'partner.direct.event.shown.m': 'Accord donné : souscriptions faites seul montrées au cabinet',
  'partner.direct.event.hidden':
    'Accord retiré : souscriptions faites seule plus montrées au cabinet',
  'partner.direct.event.hidden.m':
    'Accord retiré : souscriptions faites seul plus montrées au cabinet',
  'partner.direct.owner.none': 'Aucune',
  'partner.direct.no_action':
    'Aucune action sur une position souscrite en direct : « Préparer un rachat » n’y est pas proposé.',
  'partner.direct.caption': 'Celles qu’un client vous montre portent « Souscrite en direct »',
} as const

export const partnerDirectEn: Record<keyof typeof partnerDirectFr, string> = {
  'partner.direct.badge': 'Subscribed directly',
  'partner.direct.block': 'Subscriptions she made alone',
  'partner.direct.block.m': 'Subscriptions he made alone',
  'partner.direct.shown': 'Shown by the client',
  'partner.direct.shown.m': 'Shown by the client',
  'partner.direct.note':
    'Shown since {{when}}, at the request {{of}}, who can change their mind at any time. You follow them without being able to change them: no redemption, no change. They stay direct and earn you no remuneration.',
  'partner.direct.hidden':
    'If {{name}} subscribed alone, those subscriptions are shown to you only with her consent. She gives or withdraws it in her space, at any time.',
  'partner.direct.hidden.m':
    'If {{name}} subscribed alone, those subscriptions are shown to you only with his consent. He gives or withdraws it in his space, at any time.',
  'partner.direct.since.on': '{{date}}',
  'partner.direct.with_firm': 'With the firm',
  'partner.direct.with_firm.count': '{{count}} in progress',
  'partner.direct.line.issued.one': 'Units issued on {{date}} · {{units}} unit',
  'partner.direct.line.issued.many': 'Units issued on {{date}} · {{units}} units',
  'partner.direct.line.open': '{{status}} · {{turn}} for {{age}}',
  'partner.direct.line.done': '{{status}} on {{date}}',
  'partner.direct.turn.me': 'your turn',
  'partner.direct.turn.client': 'the client’s turn',
  'partner.direct.turn.client.f': 'the client’s turn',
  'partner.direct.turn.adviser': 'another adviser’s turn',
  'partner.direct.turn.onevest': 'with 1vest',
  'partner.direct.of_which': 'of which {{amount}} subscribed directly',
  'partner.direct.assets.one':
    'of which {{amount}} subscribed directly, shown by {{count}} client: they earn you no remuneration',
  'partner.direct.assets.many':
    'of which {{amount}} subscribed directly, shown by {{count}} clients: they earn you no remuneration',
  'partner.direct.activity.shown': '{{name}} shows you the subscriptions she made alone',
  'partner.direct.activity.shown.m': '{{name}} shows you the subscriptions he made alone',
  'partner.direct.activity.hidden': '{{name}} no longer shows you the subscriptions she made alone',
  'partner.direct.activity.hidden.m':
    '{{name}} no longer shows you the subscriptions he made alone',
  'partner.direct.event.shown': 'Consent given: subscriptions made alone shown to the firm',
  'partner.direct.event.shown.m': 'Consent given: subscriptions made alone shown to the firm',
  'partner.direct.event.hidden':
    'Consent withdrawn: subscriptions made alone no longer shown to the firm',
  'partner.direct.event.hidden.m':
    'Consent withdrawn: subscriptions made alone no longer shown to the firm',
  'partner.direct.owner.none': 'None',
  'partner.direct.no_action':
    'No action on a position subscribed directly: « Prepare a redemption » is not offered there.',
  'partner.direct.caption': 'Those a client shows you are marked « Subscribed directly »',
}

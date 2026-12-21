/**
 * BO-83 for a guided journey's redemptions (D3 v206 `BO-83-parcours-etats`; the owner, 8 December
 * 2026): centralised at once and executed at a value entered for the demonstration.
 */
export const redemptionJourneyFr = {
  'bo.rach.j.title': 'Rachats de votre parcours guidé',
  'bo.rach.j.journey': 'Demander un rachat',
  'bo.rach.j.fact.count': 'Demandes du parcours',
  'bo.rach.j.fact.calendar': 'Calendrier du fonds',
  'bo.rach.j.fact.calendar.sub': 'Demande reçue en {{month}}',
  'bo.rach.j.fact.now': 'Pour la démonstration',
  'bo.rach.j.fact.now.value': 'Maintenant',
  'bo.rach.j.fact.now.sub': 'Puis exécutée à une valeur liquidative saisie pour la démonstration',
  'bo.rach.j.go': 'Centraliser maintenant',
  'bo.rach.j.note':
    'Pour la démonstration seulement : les demandes d’un parcours guidé se centralisent tout de suite. Les autres rachats gardent le calendrier du fonds.',
  'bo.rach.j.tag': 'Parcours guidé',
  'bo.rach.j.s1.one': '1 demande confirmée, venue d’un parcours guidé : {{holders}}.',
  'bo.rach.j.s1.many': '{{n}} demandes confirmées, venues d’un parcours guidé : {{holders}}.',
  'bo.rach.j.now': 'Maintenant',
  'bo.rach.j.instead': 'Au lieu du {{date}}',
  'bo.rach.j.holder': '{{name}}, {{units}}',
  'bo.rach.j.s2': 'Centraliser maintenant',
  'bo.rach.j.date': 'Date de centralisation',
  'bo.rach.j.date.value': 'Aujourd’hui, {{date}}',
  'bo.rach.j.date.sub': 'Pour la démonstration. Calendrier du fonds : {{date}}',
  'bo.rach.j.fund': 'Fonds',
  'bo.rach.j.class': 'Part {{code}}',
  'bo.rach.j.amount.sub': 'À la dernière valeur liquidative publiée : {{nav}} au {{date}}',
  'bo.rach.j.table': 'Demandes du parcours',
  'bo.rach.j.no.cap':
    'Pas de plafond pour un parcours guidé : la demande est servie en entier. Une fois centralisée, elle se lit « En attente de la valeur de la part » chez la cliente.',
  'bo.rach.j.go.note':
    'Pour la démonstration : la demande passe à « Centralisée » tout de suite et ne peut plus être retirée. Rien n’est payé à cette étape.',
  'bo.rach.j.s3.todo': 'À une valeur liquidative saisie pour la démonstration, juste après.',
  'bo.rach.j.s2.done':
    'Centralisée maintenant pour la démonstration, le {{date}} à {{time}}, {{by}} : {{count}}, {{units}} parts. Le calendrier du fonds l’aurait centralisée le {{calendar}}.',
  'bo.rach.j.nav': 'Valeur liquidative de démonstration',
  'bo.rach.j.nav.help':
    'Proposée : la dernière publiée, {{nav}} au {{date}}. Elle ne vaut que pour ce rachat : elle n’entre pas dans les valeurs liquidatives du fonds.',
  'bo.rach.j.nav.help.none':
    'Elle ne vaut que pour ce rachat : elle n’entre pas dans les valeurs liquidatives du fonds.',
  'bo.rach.j.nav.error':
    'Saisissez une valeur liquidative en euros, plus grande que zéro, par exemple 158,51.',
  'bo.rach.j.published': 'Voir les valeurs publiées',
  'bo.rach.j.payment': 'Paiement',
  'bo.rach.j.payment.value': 'Simulé',
  'bo.rach.j.payment.sub': 'Dans « Paiements à envoyer »',
  'bo.rach.j.total.none': 'Non calculé',
  'bo.rach.j.e.note':
    'Pour la démonstration : le rachat est exécuté à cette valeur. La cliente est prévenue, sans montant ; le paiement est simulé.',
  'bo.rach.j.e.locked': 'Saisissez une valeur liquidative de démonstration pour exécuter.',
  'bo.rach.j.e.rule':
    'La valeur est proposée, modifiable. Elle reste sur ce rachat seulement : le back-office et les portails ne la montrent pas comme une valeur publiée du fonds, et aucune autre demande n’est exécutée à ce prix.',
  'bo.rach.j.s3.done':
    'Exécuté le {{date}} à {{time}}, {{who}}, à la valeur liquidative de démonstration {{nav}} : {{count}}, {{amount}}, paiement simulé.',
  'bo.rach.j.run': 'Parcours guidé, maintenant au lieu du {{date}}',
  'bo.rach.j.run.nav': 'Valeur liquidative de démonstration : {{nav}}',
} as const

export const redemptionJourneyEn: Record<keyof typeof redemptionJourneyFr, string> = {
  'bo.rach.j.title': 'Redemptions of your guided journey',
  'bo.rach.j.journey': 'Request a redemption',
  'bo.rach.j.fact.count': 'Requests of the journey',
  'bo.rach.j.fact.calendar': 'Fund calendar',
  'bo.rach.j.fact.calendar.sub': 'Request received in {{month}}',
  'bo.rach.j.fact.now': 'For the demonstration',
  'bo.rach.j.fact.now.value': 'Now',
  'bo.rach.j.fact.now.sub': 'Then executed at a NAV entered for the demonstration',
  'bo.rach.j.go': 'Centralise now',
  'bo.rach.j.note':
    'For the demonstration only: the requests of a guided journey are centralised at once. Every other redemption keeps the fund calendar.',
  'bo.rach.j.tag': 'Guided journey',
  'bo.rach.j.s1.one': '1 request confirmed, from a guided journey: {{holders}}.',
  'bo.rach.j.s1.many': '{{n}} requests confirmed, from a guided journey: {{holders}}.',
  'bo.rach.j.now': 'Now',
  'bo.rach.j.instead': 'Instead of {{date}}',
  'bo.rach.j.holder': '{{name}}, {{units}}',
  'bo.rach.j.s2': 'Centralise now',
  'bo.rach.j.date': 'Centralisation date',
  'bo.rach.j.date.value': 'Today, {{date}}',
  'bo.rach.j.date.sub': 'For the demonstration. Fund calendar: {{date}}',
  'bo.rach.j.fund': 'Fund',
  'bo.rach.j.class': 'Class {{code}}',
  'bo.rach.j.amount.sub': 'At the last published NAV: {{nav}} on {{date}}',
  'bo.rach.j.table': 'Requests of the journey',
  'bo.rach.j.no.cap':
    'No cap for a guided journey: the request is served in full. Once centralised, the client reads it as « Awaiting the unit value ».',
  'bo.rach.j.go.note':
    'For the demonstration: the request moves to « Centralised » at once and can no longer be withdrawn. Nothing is paid at this step.',
  'bo.rach.j.s3.todo': 'At a NAV entered for the demonstration, right after.',
  'bo.rach.j.s2.done':
    'Centralised now for the demonstration, on {{date}} at {{time}}, {{by}}: {{count}}, {{units}} units. The fund calendar would have centralised it on {{calendar}}.',
  'bo.rach.j.nav': 'Demonstration NAV',
  'bo.rach.j.nav.help':
    'Proposed: the last published, {{nav}} on {{date}}. It applies to this redemption only: it does not enter the fund’s NAVs.',
  'bo.rach.j.nav.help.none':
    'It applies to this redemption only: it does not enter the fund’s NAVs.',
  'bo.rach.j.nav.error': 'Enter a NAV in euros, greater than zero, for example 158.51.',
  'bo.rach.j.published': 'See the published values',
  'bo.rach.j.payment': 'Payment',
  'bo.rach.j.payment.value': 'Simulated',
  'bo.rach.j.payment.sub': 'In « Payments to send »',
  'bo.rach.j.total.none': 'Not computed',
  'bo.rach.j.e.note':
    'For the demonstration: the redemption is executed at this value. The client is told, without an amount; the payment is simulated.',
  'bo.rach.j.e.locked': 'Enter a demonstration NAV to execute.',
  'bo.rach.j.e.rule':
    'The value is proposed and can be changed. It stays on this redemption only: the back office and the portals never show it as a published value of the fund, and no other request is executed at this price.',
  'bo.rach.j.s3.done':
    'Executed on {{date}} at {{time}}, {{who}}, at the demonstration NAV {{nav}}: {{count}}, {{amount}}, payment simulated.',
  'bo.rach.j.run': 'Guided journey, now instead of {{date}}',
  'bo.rach.j.run.nav': 'Demonstration NAV: {{nav}}',
}

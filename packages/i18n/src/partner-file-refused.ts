// A client whose investor file 1vest refused, on the firm's side (D2 v202 `PAR-dossier-refuse`,
// #1057): the decision and its day, what no longer happens, what goes on, and whom to ask. Never
// the reason nor who decided (#981).

export const partnerFileRefusedFr = {
  'partner.journey.client.rejected.since': 'Dossier refusé le {{date}}',
  'partner.journey.asked.rejected':
    '{{name}} ne peut pas souscrire : dossier refusé par 1vest le {{date}}. Choisissez un autre client.',
  'partner.journey.asked.rejected.undated':
    '{{name}} ne peut pas souscrire : dossier refusé par 1vest. Choisissez un autre client.',
  'partner.journey.asked.restricted':
    '{{name}} ne peut pas souscrire : opérations restreintes depuis le {{date}}. Choisissez un autre client.',
  'partner.journey.asked.restricted.undated':
    '{{name}} ne peut pas souscrire : opérations restreintes. Choisissez un autre client.',
  'partner.client.rejected.by': 'Par 1vest le {{date}}',
  'partner.client.rejected.title': '1vest n’a pas validé le dossier de {{name}}',
  'partner.client.rejected.decided': 'Décision du {{date}}.',
  'partner.client.rejected.body.female':
    'Aucune nouvelle souscription ne peut être faite pour elle, et une souscription en attente de sa signature ne peut plus être signée. Son dossier ne se modifie plus. Ses placements, ses distributions et ses relevés continuent normalement.',
  'partner.client.rejected.body.male':
    'Aucune nouvelle souscription ne peut être faite pour lui, et une souscription en attente de sa signature ne peut plus être signée. Son dossier ne se modifie plus. Ses placements, ses distributions et ses relevés continuent normalement.',
  'partner.client.rejected.body.entity':
    'Aucune nouvelle souscription ne peut être faite pour elle, et une souscription en attente de sa signature ne peut plus être signée. Son dossier ne se modifie plus. Ses placements, ses distributions et ses relevés continuent normalement.',
  'partner.client.rejected.write': 'Écrire à 1vest',
  'partner.client.rejected.foot':
    '{{name}} lit, de son côté, que vous lui expliquez la suite. Pour en savoir plus avant de lui parler, écrivez à 1vest.',
  'partner.household.rejected.only': 'Pour {{name}} seulement, par 1vest le {{date}}',
  'partner.household.rejected.only.undated': 'Pour {{name}} seulement',
  'partner.household.none.title': 'Aucun souscripteur du foyer ne peut souscrire',
  'partner.household.none.title.rejected': '1vest n’a pas validé les dossiers du foyer',
  'partner.household.none.rejected':
    '{{name}} : 1vest n’a pas validé son dossier (décision du {{date}}).',
  'partner.household.none.rejected.undated': '{{name}} : 1vest n’a pas validé son dossier.',
  'partner.household.none.restricted':
    '{{name}} : nouvelles opérations restreintes par la conformité de 1vest le {{date}}.',
  'partner.household.none.restricted.undated':
    '{{name}} : nouvelles opérations restreintes par la conformité de 1vest.',
  'partner.household.none.help': 'Aider {{name}} à mettre à jour',
  'partner.household.none.foot':
    'Leurs placements, leurs distributions et leurs relevés continuent normalement.',
}

export const partnerFileRefusedEn: Record<keyof typeof partnerFileRefusedFr, string> = {
  'partner.journey.client.rejected.since': 'File rejected on {{date}}',
  'partner.journey.asked.rejected':
    '{{name}} cannot subscribe: file rejected by 1vest on {{date}}. Choose another client.',
  'partner.journey.asked.rejected.undated':
    '{{name}} cannot subscribe: file rejected by 1vest. Choose another client.',
  'partner.journey.asked.restricted':
    '{{name}} cannot subscribe: operations restricted since {{date}}. Choose another client.',
  'partner.journey.asked.restricted.undated':
    '{{name}} cannot subscribe: operations restricted. Choose another client.',
  'partner.client.rejected.by': 'By 1vest on {{date}}',
  'partner.client.rejected.title': '1vest did not approve the file of {{name}}',
  'partner.client.rejected.decided': 'Decision of {{date}}.',
  'partner.client.rejected.body.female':
    'No new subscription can be made for her, and a subscription awaiting her signature can no longer be signed. Her file no longer changes. Her holdings, distributions and statements go on as usual.',
  'partner.client.rejected.body.male':
    'No new subscription can be made for him, and a subscription awaiting his signature can no longer be signed. His file no longer changes. His holdings, distributions and statements go on as usual.',
  'partner.client.rejected.body.entity':
    'No new subscription can be made for it, and a subscription awaiting its signature can no longer be signed. Its file no longer changes. Its holdings, distributions and statements go on as usual.',
  'partner.client.rejected.write': 'Write to 1vest',
  'partner.client.rejected.foot':
    '{{name}} reads, on their side, that you will explain what comes next. To learn more before you talk to them, write to 1vest.',
  'partner.household.rejected.only': 'For {{name}} only, by 1vest on {{date}}',
  'partner.household.rejected.only.undated': 'For {{name}} only',
  'partner.household.none.title': 'No subscriber of the household can subscribe',
  'partner.household.none.title.rejected': '1vest did not approve the household’s files',
  'partner.household.none.rejected':
    '{{name}}: 1vest did not approve their file (decision of {{date}}).',
  'partner.household.none.rejected.undated': '{{name}}: 1vest did not approve their file.',
  'partner.household.none.restricted':
    '{{name}}: new operations restricted by 1vest’s compliance on {{date}}.',
  'partner.household.none.restricted.undated':
    '{{name}}: new operations restricted by 1vest’s compliance.',
  'partner.household.none.help': 'Help {{name}} update',
  'partner.household.none.foot': 'Their holdings, distributions and statements go on as usual.',
}

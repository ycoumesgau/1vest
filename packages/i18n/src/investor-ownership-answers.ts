/**
 * INV-63 « Détention et contrôle », what the entity's team reads of 1vest's answers (D1 (suite)
 * v62 `DetentionReponsesOnevest`, #1234): a proposal it discarded and 1vest validated anyway, a
 * status it declared on an entity (listed, regulated, public) and 1vest's word on it, and the
 * answer to a link it reported. Neutral words about people (no gendered word guessed).
 */
export const investorOwnershipAnswersFr = {
  'inv.ed.ans.anyway.mark':
    'Lu sur {{source}} ; écarté par {{who}} le {{date}}, validé par 1vest le {{validated}}',
  'inv.ed.ans.anyway.mark.bare':
    'Écarté par {{who}} le {{date}}, validé par 1vest le {{validated}}',
  'inv.ed.ans.anyway.yours': 'Votre écart, le {{date}} : « {{reason}} »',
  'inv.ed.ans.anyway.theirs': 'Écart de {{who}}, le {{date}} : « {{reason}} »',
  'inv.ed.ans.anyway.foot':
    'Validé par 1vest, ce lien ne s’écarte plus. S’il est faux, signalez une erreur et joignez la pièce qui le montre : 1vest revoit le lien.',
  'inv.ed.ans.anyway.row': 'Écarté par {{who}}, validé par 1vest le {{date}}',
  'inv.ed.ans.closed': 'Votre signalement du {{date}} est clos.',
  'inv.ed.ans.corrected.mark.accepted': 'Corrigé et accepté par 1vest le {{date}} : {{field}}',
  'inv.ed.ans.corrected.title.accepted': 'Corrigé et accepté par 1vest le {{date}}',
  'inv.ed.ans.kept.title.accepted': 'Accepté tel quel par 1vest le {{date}}',
  'inv.ed.ans.kept.mark.accepted': '{{mark}} ; accepté tel quel par 1vest le {{date}}',
  'inv.ed.ans.kept.mark.read.accepted':
    'Lu sur {{source}} ; {{mark}} ; accepté tel quel par 1vest le {{date}}',
  'inv.ed.ans.kept.mark.bare.accepted': 'Accepté tel quel par 1vest le {{date}}',
  'inv.ed.ans.banner.anyway.title': '1vest a validé un lien que vous aviez écarté',
  'inv.ed.ans.banner.anyway.body':
    '{{link}}, revient dans le graphe et dans le calcul des candidats. Le motif de 1vest est sur le lien.',
  'inv.ed.ans.banner.answer.title': '1vest a répondu à votre signalement',
  // {{of}}: « de Hugues », « d’Inès » (inv.et.of.de, inv.et.of.d).
  'inv.ed.ans.banner.answer.corrected': 'Le lien {{of}} est corrigé. La réponse est sur le lien.',
  'inv.ed.ans.banner.answer.removed': 'Le lien {{of}} est retiré. La réponse est sur le lien.',
  'inv.ed.ans.banner.answer.corrected.anon': 'Le lien est corrigé. La réponse est sur le lien.',
  'inv.ed.ans.banner.answer.removed.anon': 'Le lien est retiré. La réponse est sur le lien.',
  'inv.ed.ans.banner.see': 'Voir le lien',
  'inv.ed.ans.quote': '« {{text}} »',
  'inv.ed.ans.inexact.who': 'personne ou entité',
  'inv.ed.ans.inexact.nature': 'nature',
  'inv.ed.ans.inexact.percent': 'pourcentage',
  'inv.ed.ans.inexact.missing': 'lien inexistant',
  'inv.ed.ans.corrected.mark': 'Corrigé par 1vest le {{date}} : {{field}}',
  'inv.ed.ans.corrected.mark.from': 'personne retenue, {{value}}',
  'inv.ed.ans.corrected.mark.from.entity': 'entité retenue, {{value}}',
  'inv.ed.ans.corrected.mark.type': 'nature retenue, {{value}}',
  'inv.ed.ans.corrected.mark.percent': 'pourcentage retenu, {{value}}',
  'inv.ed.ans.corrected.title': 'Corrigé par 1vest le {{date}}',
  'inv.ed.ans.corrected.from': 'Personne retenue : {{value}}',
  'inv.ed.ans.corrected.from.entity': 'Entité retenue : {{value}}',
  'inv.ed.ans.corrected.type': 'Nature retenue : {{value}}',
  'inv.ed.ans.corrected.percent': 'Pourcentage retenu : {{value}}',
  'inv.ed.ans.corrected.one.doc': '{{fields}}, d’après {{doc}}.',
  'inv.ed.ans.corrected.many.doc': '{{fields}}. D’après {{doc}}.',
  'inv.ed.ans.corrected.bare': '{{fields}}.',
  'inv.ed.ans.kept.mark': '{{mark}} ; gardé par 1vest le {{date}}',
  'inv.ed.ans.kept.mark.read': 'Lu sur {{source}} ; {{mark}} ; gardé par 1vest le {{date}}',
  'inv.ed.ans.kept.read': 'Lu sur {{source}}',
  'inv.ed.ans.box.foot.status': '« Modifier » ouvre le panneau de l’entité, cases comprises.',
  'inv.ed.ans.panel.other_status':
    'Un autre statut coché (régulée, publique) est déclaré à 1vest, qui le décide à la revue, comme le premier.',
  'inv.ed.ans.kept.mark.bare': 'Gardé par 1vest le {{date}}',
  'inv.ed.ans.kept.title': 'Lien gardé par 1vest le {{date}}',
  'inv.ed.ans.kept.report': 'Votre signalement du {{date}} ({{fields}}) : « {{text}} »',
  'inv.ed.ans.kept.piece': 'Pièce jointe : {{doc}}.',
  'inv.ed.ans.piece.mark': 'Pièce demandée par 1vest le {{date}} : le lien compte tel quel',
  'inv.ed.ans.piece.note':
    'Pièce demandée le {{date}} en réponse à votre signalement du {{reported}} ({{fields}}).',
  'inv.ed.ans.piece.need':
    '1vest demande : {{subject}}, pour vérifier {{what}}. La demande est aussi dans le dossier de l’entité.',
  'inv.ed.ans.verify.who': 'la personne ou l’entité',
  'inv.ed.ans.verify.nature': 'la nature',
  'inv.ed.ans.verify.percent': 'le pourcentage',
  'inv.ed.ans.verify.missing': 'le lien',
  'inv.ed.ans.ask.why':
    'Pour vérifier le lien {{of}} dans Détention et contrôle, après votre signalement du {{date}}.',
  'inv.ed.ans.marks.sep': ' ; ',
  'inv.ed.ans.piece.provide': 'Fournir',
  'inv.ed.ans.piece.row': 'Pièce demandée par 1vest le {{date}} : {{subject}}',
  'inv.ed.ans.removed.node.owns_capital':
    'Son lien de capital est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
  'inv.ed.ans.removed.node.full':
    'Son lien de pleine propriété est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
  'inv.ed.ans.removed.node.usufruct':
    'Son lien d’usufruit est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
  'inv.ed.ans.removed.node.bare_ownership':
    'Son lien de nue-propriété est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
  'inv.ed.ans.removed.node.owns_voting_rights':
    'Son lien de droits de vote est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
  'inv.ed.ans.removed.node.controls':
    'Son lien de contrôle est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
  'inv.ed.ans.removed.node.legal_representative':
    'Son lien de représentant légal est retiré par 1vest : il est dans « Liens retirés », avec la réponse.',
  'inv.ed.ans.removed.origin': 'Lu sur {{source}}, déclaré par {{who}} le {{date}}',
  'inv.ed.ans.removed.origin.read': 'Lu sur {{source}}',
  'inv.ed.ans.removed.origin.declared': 'Déclaré par {{who}} le {{date}}',
  'inv.ed.ans.removed.line.after':
    '{{origin}} ; retiré par 1vest le {{date}}, après votre signalement du {{reported}}.',
  'inv.ed.ans.removed.title': 'Réponse de 1vest',
  'inv.ed.ans.removed.at': 'Retiré par 1vest le {{date}}',
  'inv.ed.ans.removed.reason': 'Motif de 1vest : « {{text}} »',
  'inv.ed.ans.removed.line':
    'Retiré par 1vest le {{date}}, après votre signalement du {{reported}}.',
  'inv.ed.ans.status.line': 'Statut déclaré : {{status}}.',
  'inv.ed.ans.status.stops': 'La branche s’arrête à elle : personne n’est demandé au-dessus.',
  'inv.ed.ans.status.listed': 'cotée, ou filiale d’une société cotée',
  'inv.ed.ans.status.regulated': 'régulée',
  'inv.ed.ans.status.public': 'un État, ou détenue par un État ou une collectivité publique',
  'inv.ed.ans.status.adj.listed': 'coté',
  'inv.ed.ans.status.adj.regulated': 'régulé',
  'inv.ed.ans.status.adj.public': 'public',
  'inv.ed.ans.status.badge.not_retained': 'Non retenu',
  'inv.ed.ans.status.mark.declared': 'Déclaré par {{who}} le {{date}}, en ajoutant l’entité',
  'inv.ed.ans.status.mark.confirmed':
    'Déclaré par {{who}} le {{date}}, confirmé par 1vest le {{decided}}',
  'inv.ed.ans.status.mark.not_retained':
    'Déclaré par {{who}} le {{date}}, non retenu par 1vest le {{decided}}',
  'inv.ed.ans.status.source.public': 'Source retenue par 1vest : {{name}}, consultée le {{date}}.',
  'inv.ed.ans.status.source.document': 'Source retenue par 1vest : {{title}}.',
  'inv.ed.ans.node.declared.listed': 'Déclarée cotée',
  'inv.ed.ans.node.declared.regulated': 'Déclarée régulée',
  'inv.ed.ans.node.declared.public': 'Déclarée publique',
  'inv.ed.ans.row.stops': '{{kind}}. Personne n’est demandé au-dessus.',
  'inv.ed.ans.row.not_retained': 'Statut {{status}} non retenu par 1vest le {{date}}',
  'inv.ed.ans.refused.body':
    'Personne n’est indiqué au-dessus de {{name}}, et son statut {{status}} n’est pas retenu : ajoutez qui la détient, jusqu’aux personnes physiques, une société cotée, une entité régulée ou un État.',
  'inv.ed.ans.refused.foot':
    'Pour contester le motif, écrivez à 1vest depuis Aide et contact. Dans « Modifier », la case « {{box}} » ne se coche plus.',
  'inv.ed.ans.refused.held': 'Détenue par {{names}} (ajout du {{date}}).',
  'inv.ed.ans.refused.and': ' et ',
  'inv.ed.ans.banner.refused.title.one': '1 branche incomplète',
  'inv.ed.ans.banner.refused.title.other': '{{n}} branches incomplètes',
  'inv.ed.ans.banner.refused.body.one':
    '1vest n’a pas retenu le statut {{status}} de {{name}}. Indiquez qui la détient : le motif est sur l’entité.',
  'inv.ed.ans.banner.refused.body.other':
    '1vest n’a pas retenu le statut de {{n}} entités. Indiquez qui les détient : le motif est sur chacune.',
  'inv.ed.ans.banner.refused.see': 'Voir l’entité',
  'inv.ed.ans.bar.completed': 'Branche complétée : la section est à renvoyer',
  'inv.ed.ans.panel.not_retained': 'Non retenu par 1vest le {{date}} : le motif est sur l’entité.',
}

export const investorOwnershipAnswersEn: Record<keyof typeof investorOwnershipAnswersFr, string> = {
  'inv.ed.ans.anyway.mark':
    'Read in {{source}}; discarded by {{who}} on {{date}}, validated by 1vest on {{validated}}',
  'inv.ed.ans.anyway.mark.bare':
    'Discarded by {{who}} on {{date}}, validated by 1vest on {{validated}}',
  'inv.ed.ans.anyway.yours': 'Your discard, on {{date}}: “{{reason}}”',
  'inv.ed.ans.anyway.theirs': 'Discarded by {{who}}, on {{date}}: “{{reason}}”',
  'inv.ed.ans.anyway.foot':
    'Validated by 1vest, this link can no longer be discarded. If it is wrong, report an error and attach the document that shows it: 1vest reviews the link.',
  'inv.ed.ans.anyway.row': 'Discarded by {{who}}, validated by 1vest on {{date}}',
  'inv.ed.ans.closed': 'Your report of {{date}} is closed.',
  'inv.ed.ans.corrected.mark.accepted': 'Corrected and accepted by 1vest on {{date}}: {{field}}',
  'inv.ed.ans.corrected.title.accepted': 'Corrected and accepted by 1vest on {{date}}',
  'inv.ed.ans.kept.title.accepted': 'Accepted as it is by 1vest on {{date}}',
  'inv.ed.ans.kept.mark.accepted': '{{mark}}; accepted as it is by 1vest on {{date}}',
  'inv.ed.ans.kept.mark.read.accepted':
    'Read in {{source}}; {{mark}}; accepted as it is by 1vest on {{date}}',
  'inv.ed.ans.kept.mark.bare.accepted': 'Accepted as it is by 1vest on {{date}}',
  'inv.ed.ans.banner.anyway.title': '1vest validated a link you had discarded',
  'inv.ed.ans.banner.anyway.body':
    '{{link}}, is back in the graph and in the calculation of the candidates. 1vest’s reason is on the link.',
  'inv.ed.ans.banner.answer.title': '1vest answered your report',
  'inv.ed.ans.banner.answer.corrected': 'The link {{of}} is corrected. The answer is on the link.',
  'inv.ed.ans.banner.answer.removed': 'The link {{of}} is removed. The answer is on the link.',
  'inv.ed.ans.banner.answer.corrected.anon': 'The link is corrected. The answer is on the link.',
  'inv.ed.ans.banner.answer.removed.anon': 'The link is removed. The answer is on the link.',
  'inv.ed.ans.banner.see': 'See the link',
  'inv.ed.ans.quote': '“{{text}}”',
  'inv.ed.ans.inexact.who': 'person or entity',
  'inv.ed.ans.inexact.nature': 'nature',
  'inv.ed.ans.inexact.percent': 'percentage',
  'inv.ed.ans.inexact.missing': 'link that does not exist',
  'inv.ed.ans.corrected.mark': 'Corrected by 1vest on {{date}}: {{field}}',
  'inv.ed.ans.corrected.mark.from': 'person retained, {{value}}',
  'inv.ed.ans.corrected.mark.from.entity': 'entity retained, {{value}}',
  'inv.ed.ans.corrected.mark.type': 'nature retained, {{value}}',
  'inv.ed.ans.corrected.mark.percent': 'percentage retained, {{value}}',
  'inv.ed.ans.corrected.title': 'Corrected by 1vest on {{date}}',
  'inv.ed.ans.corrected.from': 'Person retained: {{value}}',
  'inv.ed.ans.corrected.from.entity': 'Entity retained: {{value}}',
  'inv.ed.ans.corrected.type': 'Nature retained: {{value}}',
  'inv.ed.ans.corrected.percent': 'Percentage retained: {{value}}',
  'inv.ed.ans.corrected.one.doc': '{{fields}}, from {{doc}}.',
  'inv.ed.ans.corrected.many.doc': '{{fields}}. From {{doc}}.',
  'inv.ed.ans.corrected.bare': '{{fields}}.',
  'inv.ed.ans.kept.mark': '{{mark}}; kept by 1vest on {{date}}',
  'inv.ed.ans.kept.mark.read': 'Read in {{source}}; {{mark}}; kept by 1vest on {{date}}',
  'inv.ed.ans.kept.read': 'Read in {{source}}',
  'inv.ed.ans.box.foot.status': '“Edit” opens the entity’s panel, boxes included.',
  'inv.ed.ans.panel.other_status':
    'Another status ticked (regulated, public) is declared to 1vest, which decides it at review, as the first.',
  'inv.ed.ans.kept.mark.bare': 'Kept by 1vest on {{date}}',
  'inv.ed.ans.kept.title': 'Link kept by 1vest on {{date}}',
  'inv.ed.ans.kept.report': 'Your report of {{date}} ({{fields}}): “{{text}}”',
  'inv.ed.ans.kept.piece': 'Attached: {{doc}}.',
  'inv.ed.ans.piece.mark': 'Document requested by 1vest on {{date}}: the link counts as it is',
  'inv.ed.ans.piece.note':
    'Document requested on {{date}} in answer to your report of {{reported}} ({{fields}}).',
  'inv.ed.ans.piece.need':
    '1vest asks for: {{subject}}, to check {{what}}. The request is also in the entity’s file.',
  'inv.ed.ans.verify.who': 'the person or entity',
  'inv.ed.ans.verify.nature': 'the nature',
  'inv.ed.ans.verify.percent': 'the percentage',
  'inv.ed.ans.verify.missing': 'the link',
  'inv.ed.ans.ask.why':
    'To check the link {{of}} in Ownership and control, after your report of {{date}}.',
  'inv.ed.ans.marks.sep': '; ',
  'inv.ed.ans.piece.provide': 'Provide',
  'inv.ed.ans.piece.row': 'Document requested by 1vest on {{date}}: {{subject}}',
  'inv.ed.ans.removed.node.owns_capital':
    'Their capital link is removed by 1vest: it is in “Removed links”, with the answer.',
  'inv.ed.ans.removed.node.full':
    'Their full ownership link is removed by 1vest: it is in “Removed links”, with the answer.',
  'inv.ed.ans.removed.node.usufruct':
    'Their usufruct link is removed by 1vest: it is in “Removed links”, with the answer.',
  'inv.ed.ans.removed.node.bare_ownership':
    'Their bare ownership link is removed by 1vest: it is in “Removed links”, with the answer.',
  'inv.ed.ans.removed.node.owns_voting_rights':
    'Their voting rights link is removed by 1vest: it is in “Removed links”, with the answer.',
  'inv.ed.ans.removed.node.controls':
    'Their control link is removed by 1vest: it is in “Removed links”, with the answer.',
  'inv.ed.ans.removed.node.legal_representative':
    'Their legal representative link is removed by 1vest: it is in “Removed links”, with the answer.',
  'inv.ed.ans.removed.origin': 'Read in {{source}}, declared by {{who}} on {{date}}',
  'inv.ed.ans.removed.origin.read': 'Read in {{source}}',
  'inv.ed.ans.removed.origin.declared': 'Declared by {{who}} on {{date}}',
  'inv.ed.ans.removed.line.after':
    '{{origin}}; removed by 1vest on {{date}}, after your report of {{reported}}.',
  'inv.ed.ans.removed.title': '1vest’s answer',
  'inv.ed.ans.removed.at': 'Removed by 1vest on {{date}}',
  'inv.ed.ans.removed.reason': '1vest’s reason: “{{text}}”',
  'inv.ed.ans.removed.line': 'Removed by 1vest on {{date}}, after your report of {{reported}}.',
  'inv.ed.ans.status.line': 'Status declared: {{status}}.',
  'inv.ed.ans.status.stops': 'The branch stops at it: nobody is asked above.',
  'inv.ed.ans.status.listed': 'listed, or a subsidiary of a listed company',
  'inv.ed.ans.status.regulated': 'regulated',
  'inv.ed.ans.status.public': 'a State, or held by a State or a public authority',
  'inv.ed.ans.status.adj.listed': 'listed',
  'inv.ed.ans.status.adj.regulated': 'regulated',
  'inv.ed.ans.status.adj.public': 'public',
  'inv.ed.ans.status.badge.not_retained': 'Not retained',
  'inv.ed.ans.status.mark.declared': 'Declared by {{who}} on {{date}}, when adding the entity',
  'inv.ed.ans.status.mark.confirmed':
    'Declared by {{who}} on {{date}}, confirmed by 1vest on {{decided}}',
  'inv.ed.ans.status.mark.not_retained':
    'Declared by {{who}} on {{date}}, not retained by 1vest on {{decided}}',
  'inv.ed.ans.status.source.public': 'Source retained by 1vest: {{name}}, consulted on {{date}}.',
  'inv.ed.ans.status.source.document': 'Source retained by 1vest: {{title}}.',
  'inv.ed.ans.node.declared.listed': 'Declared listed',
  'inv.ed.ans.node.declared.regulated': 'Declared regulated',
  'inv.ed.ans.node.declared.public': 'Declared public',
  'inv.ed.ans.row.stops': '{{kind}}. Nobody is asked above.',
  'inv.ed.ans.row.not_retained': '{{status}} status not retained by 1vest on {{date}}',
  'inv.ed.ans.refused.body':
    'Nobody is given above {{name}}, and its {{status}} status is not retained: add who holds it, up to natural persons, a listed company, a regulated entity or a State.',
  'inv.ed.ans.refused.foot':
    'To contest the reason, write to 1vest from Help and contact. In “Edit”, the “{{box}}” box can no longer be ticked.',
  'inv.ed.ans.refused.held': 'Held by {{names}} (added on {{date}}).',
  'inv.ed.ans.refused.and': ' and ',
  'inv.ed.ans.banner.refused.title.one': '1 incomplete branch',
  'inv.ed.ans.banner.refused.title.other': '{{n}} incomplete branches',
  'inv.ed.ans.banner.refused.body.one':
    '1vest did not retain the {{status}} status of {{name}}. Say who holds it: the reason is on the entity.',
  'inv.ed.ans.banner.refused.body.other':
    '1vest did not retain the status of {{n}} entities. Say who holds them: the reason is on each.',
  'inv.ed.ans.banner.refused.see': 'See the entity',
  'inv.ed.ans.bar.completed': 'Branch completed: the section is to send again',
  'inv.ed.ans.panel.not_retained':
    'Not retained by 1vest on {{date}}: the reason is on the entity.',
}

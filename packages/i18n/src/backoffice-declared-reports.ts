/**
 * BO-42 « 1. Détention et contrôle », a link the entity's team read and declared, then reported
 * wrong before compliance decided it (INV-63, D3 v238 `BO-42-declare-signale-etats`, #1239): one
 * point, decided by the report's gestures, counted once.
 */
export const boDeclaredReportsFr = {
  'bo.dr.flag': 'Déclaré, erreur signalée',
  'bo.dr.node.sub': '{{kind}}. Lien déclaré par le client, erreur signalée, à décider',
  'bo.dr.report': 'Erreur signalée par le client, avant votre décision',
  'bo.dr.box.lede':
    'Sur des liens lus. Un lien validé compte tel quel jusqu’à votre réponse ; un lien déclaré ne compte pas tant qu’il n’est pas décidé.',
  'bo.dr.box.entry': '{{name}}, {{link}}, déclaré',
  'bo.dr.declarations.none': 'Aucun autre lien à décider.',
  'bo.dr.declarations.one':
    '{{n}} lien déclaré porte une erreur signalée : il se traite dans « Erreurs signalées par le client ».',
  'bo.dr.declarations.many':
    '{{n}} liens déclarés portent une erreur signalée : ils se traitent dans « Erreurs signalées par le client ».',
  'bo.dr.accept': 'Accepter tel quel',
  'bo.dr.accept.note': 'Le lien est accepté tel que déclaré, et le signalement se clôt.',
  'bo.dr.refuse.title': 'Refuser le lien',
  'bo.dr.refuse.prefill': 'Corrigez le lien comme vous l’avez signalé : {{text}}',
  'bo.dr.told.piece': '{{told}}, sur {{piece}}',
  'bo.dr.narrow.piece': 'Pièce',
  'bo.dr.refuse.hint':
    'Obligatoire, 2 000 caractères au plus. Prérempli, à reprendre. {{who}} le lit sur ce lien, avec la date.',
  'bo.dr.refuse.hint.team':
    'Obligatoire, 2 000 caractères au plus. Prérempli, à reprendre. L’équipe le lit sur ce lien, avec la date.',
  'bo.dr.refuse.note':
    'Le lien revient à l’équipe « à corriger » et le signalement se clôt avec ce refus. Corrigé, il revient à décider.',
  'bo.dr.sub': '{{name}}, déclaré puis signalé par l’équipe',
  'bo.dr.declared': 'Déclaré',
  'bo.dr.correct.submit': 'Corriger et accepter',
  'bo.dr.correct.note':
    'Enregistré, le lien est accepté tel que vous le corrigez, et le signalement se clôt. Il compte dès lors pour le bloc 2.',
  'bo.dr.corrected':
    'Déclaré par {{declarer}} le {{declared}}, corrigé et accepté par {{who}} le {{date}}, sur son signalement',
  'bo.dr.corrected.note': 'L’équipe lit « {{told}} ».',
  'bo.dr.corrected.told': 'Corrigé et accepté par 1vest le {{date}} : {{fields}}',
  'bo.dr.accepted.note':
    'L’équipe lit « Accepté tel quel par 1vest le {{date}} : « {{answer}} » ».',
  'bo.dr.refused.note': 'L’équipe lit « Refusé par 1vest le {{date}} : « {{reason}} » ».',
  'bo.dr.narrow.link': 'Lien déclaré',
  'bo.dr.narrow.read': 'Lu sur',
  'bo.dr.narrow.declaredBy': 'Déclaré par',
  'bo.dr.narrow.reportedBy': 'Signalé par',
  'bo.dr.narrow.on': '{{who}}, le {{date}}',
  'bo.done.file.accept_reported_link': 'Lien accepté tel quel : le signalement est clos.',
  'bo.done.file.refuse_reported_link':
    'Lien refusé : il revient à l’équipe, le signalement est clos.',
  'bo.error.invalid.linkId.reported':
    'L’équipe a signalé une erreur sur ce lien : décidez-le depuis son signalement.',
  'bo.error.invalid.linkId.changed': 'Ce lien a changé entre-temps : rechargez la page.',
  // The journal's line of the chart or the table read (INV-63, D1 (suite) v30 2).
  'bo.audit.action.entity_file.ownership_read': 'Organigramme ou table de capitalisation lus',
}

export const boDeclaredReportsEn: Record<keyof typeof boDeclaredReportsFr, string> = {
  'bo.dr.flag': 'Declared, error reported',
  'bo.dr.node.sub': '{{kind}}. Link declared by the client, error reported, to decide',
  'bo.dr.report': 'Error reported by the client, before your decision',
  'bo.dr.box.lede':
    'On links read. A validated link counts as it is until you answer; a declared link does not count until it is decided.',
  'bo.dr.box.entry': '{{name}}, {{link}}, declared',
  'bo.dr.declarations.none': 'No other link to decide.',
  'bo.dr.declarations.one':
    '{{n}} declared link carries a reported error: it is handled in “Errors reported by the client”.',
  'bo.dr.declarations.many':
    '{{n}} declared links carry a reported error: they are handled in “Errors reported by the client”.',
  'bo.dr.accept': 'Accept as is',
  'bo.dr.accept.note': 'The link is accepted as declared, and the report closes.',
  'bo.dr.refuse.title': 'Refuse the link',
  'bo.dr.refuse.prefill': 'Correct the link as you reported it: {{text}}',
  'bo.dr.told.piece': '{{told}}, on {{piece}}',
  'bo.dr.narrow.piece': 'Piece',
  'bo.dr.refuse.hint':
    'Required, 2,000 characters at most. Prefilled, to rework. {{who}} reads it on this link, with the date.',
  'bo.dr.refuse.hint.team':
    'Required, 2,000 characters at most. Prefilled, to rework. The team reads it on this link, with the date.',
  'bo.dr.refuse.note':
    'The link goes back to the team “to correct” and the report closes with this refusal. Once corrected, it is to decide again.',
  'bo.dr.sub': '{{name}}, declared then reported by the team',
  'bo.dr.declared': 'Declared',
  'bo.dr.correct.submit': 'Correct and accept',
  'bo.dr.correct.note':
    'Once saved, the link is accepted as you correct it, and the report closes. From then on it counts for block 2.',
  'bo.dr.corrected':
    'Declared by {{declarer}} on {{declared}}, corrected and accepted by {{who}} on {{date}}, on their report',
  'bo.dr.corrected.note': 'The team reads “{{told}}”.',
  'bo.dr.corrected.told': 'Corrected and accepted by 1vest on {{date}}: {{fields}}',
  'bo.dr.accepted.note': 'The team reads “Accepted as is by 1vest on {{date}}: ‘{{answer}}’”.',
  'bo.dr.refused.note': 'The team reads “Refused by 1vest on {{date}}: ‘{{reason}}’”.',
  'bo.dr.narrow.link': 'Declared link',
  'bo.dr.narrow.read': 'Read on',
  'bo.dr.narrow.declaredBy': 'Declared by',
  'bo.dr.narrow.reportedBy': 'Reported by',
  'bo.dr.narrow.on': '{{who}}, on {{date}}',
  'bo.done.file.accept_reported_link': 'Link accepted as is: the report is closed.',
  'bo.done.file.refuse_reported_link':
    'Link refused: it goes back to the team, the report is closed.',
  'bo.error.invalid.linkId.reported':
    'The team reported an error on this link: decide it from its report.',
  'bo.error.invalid.linkId.changed': 'This link has changed meanwhile: reload the page.',
  'bo.audit.action.entity_file.ownership_read': 'Ownership chart or cap table read',
}

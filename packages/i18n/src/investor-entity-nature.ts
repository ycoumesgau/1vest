// INV-62's block « Nature de l'entité » (#1298): D1 (suite) v68 `IdentiteTypeFonds` and
// `MIdentiteTypeFonds`. Texts as the frames write them; a value in braces is filled by the screen.
export const investorEntityNatureFr = {
  'inv.en.title': 'Nature de l’entité',
  'inv.en.kind': 'Nature de l’entité',
  'inv.en.chosen': 'Choisie par vous au début du dossier, le {{date}}',
  'inv.en.chosen.by': 'Choisie par {{name}} au début du dossier, le {{date}}',
  'inv.en.kind.note':
    'La nature décide des sections du dossier : elle ne se change pas ici. Si elle est inexacte, écrivez à votre contact 1vest.',
  'inv.en.fund': 'Type de fonds',
  'inv.en.fund.declared': 'Déclaré par vous, à vérifier par 1vest à la revue du dossier',
  'inv.en.fund.no_longer':
    'L’engagement en cours dans {{fund}}, part {{code}}, n’est plus sans minimum : le minimum de la part s’applique. Vérifiez le montant à l’étape « Engagement ».',
  'inv.en.fund.failed': 'Votre choix n’a pas été enregistré. Réessayez.',
  'inv.en.fund.verified': 'Vérifié par 1vest le {{date}}',
  'inv.en.fund.verified.undated': 'Vérifié par 1vest',
  'inv.en.fund.not_retained': 'Déclaré par vous. Non retenu par 1vest le {{date}}',
  'inv.en.fund.closed':
    '1vest l’a vérifié : il ne se change plus ici. S’il est inexact, écrivez à votre contact 1vest.',
  'inv.en.fund.minimum': 'Le minimum des parts s’applique désormais à cette entité.',
  'inv.en.fund.reason.ask': 'Pour connaître la raison, écrivez à votre contact 1vest.',
  'inv.en.fund.retained': 'Le type de fonds retenu : {{type}}',
  'inv.en.fund.reason': 'Raison donnée par 1vest : « {{reason}} »',
  'inv.en.request.title': '1vest demande une correction',
}

export const investorEntityNatureEn: Record<keyof typeof investorEntityNatureFr, string> = {
  'inv.en.title': 'Nature of the entity',
  'inv.en.kind': 'Nature of the entity',
  'inv.en.chosen': 'Chosen by you when the file began, on {{date}}',
  'inv.en.chosen.by': 'Chosen by {{name}} when the file began, on {{date}}',
  'inv.en.kind.note':
    'The nature decides the file’s sections: it is not changed here. If it is wrong, write to your 1vest contact.',
  'inv.en.fund': 'Type of fund',
  'inv.en.fund.declared': 'Declared by you, to be checked by 1vest when it reviews the file',
  'inv.en.fund.no_longer':
    'The commitment in progress in {{fund}}, class {{code}}, no longer has no minimum: the class’s minimum applies. Check the amount at the « Commitment » step.',
  'inv.en.fund.failed': 'Your choice was not saved. Try again.',
  'inv.en.fund.verified': 'Checked by 1vest on {{date}}',
  'inv.en.fund.verified.undated': 'Checked by 1vest',
  'inv.en.fund.not_retained': 'Declared by you. Not retained by 1vest on {{date}}',
  'inv.en.fund.closed':
    '1vest has checked it: it is no longer changed here. If it is wrong, write to your 1vest contact.',
  'inv.en.fund.minimum': 'The classes’ minimum now applies to this entity.',
  'inv.en.fund.reason.ask': 'To know the reason, write to your 1vest contact.',
  'inv.en.fund.retained': 'The type of fund retained: {{type}}',
  'inv.en.fund.reason': 'Reason given by 1vest: « {{reason}} »',
  'inv.en.request.title': '1vest asks for a correction',
}

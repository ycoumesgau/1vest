/**
 * INV-62's box « Catégorie d'investisseur » once 1vest has answered the request to be treated
 * as professional (D1 (suite) v47 `CategorieDemandeDecidee`, #1133): states 2a, 2b and 2c.
 */
export const invCategoryDecidedFr = {
  'inv.ei.dec.retained': 'Catégorie retenue',
  'inv.ei.dec.elective_professional': 'Professionnel sur option',
  'inv.ei.dec.by': 'Décidé par 1vest le {{date}}',
  'inv.ei.dec.request': 'Votre demande',
  'inv.ei.dec.request.value': 'Être traité en professionnel',
  'inv.ei.dec.refused': 'Refusée',
  'inv.ei.dec.accepted': 'Acceptée',
  'inv.ei.dec.sent': 'Envoyée par {{name}} le {{date}}{{pieces}} : « {{text}} »',
  'inv.ei.dec.pieces.one': ', avec 1 justificatif',
  'inv.ei.dec.pieces.other': ', avec {{n}} justificatifs',
  'inv.ei.dec.reason': 'Motif de 1vest',
  'inv.ei.dec.quoted': '« {{text}} »',
  'inv.ei.dec.foot.refused':
    'L’entité reste non professionnelle : elle garde les protections des investisseurs non professionnels. Pour en reparler, écrivez à 1vest depuis ',
  'inv.ei.dec.foot.refused.bare':
    'L’entité reste non professionnelle : elle garde les protections des investisseurs non professionnels. 1vest n’a pas joint de motif : pour le connaître, écrivez à 1vest depuis ',
  'inv.ei.dec.foot.accepted':
    'L’entité est traitée en professionnel pour ses souscriptions chez 1vest : elle ne bénéficie plus de certaines protections des investisseurs non professionnels. Pour revenir en non professionnel, écrivez à 1vest depuis ',
  'inv.ei.dec.help': 'Aide et contact',
  'inv.ei.dec.after': '.',
} as const

export const invCategoryDecidedEn: Record<keyof typeof invCategoryDecidedFr, string> = {
  'inv.ei.dec.retained': 'Class retained',
  'inv.ei.dec.elective_professional': 'Elective professional',
  'inv.ei.dec.by': 'Decided by 1vest on {{date}}',
  'inv.ei.dec.request': 'Your request',
  'inv.ei.dec.request.value': 'To be treated as professional',
  'inv.ei.dec.refused': 'Refused',
  'inv.ei.dec.accepted': 'Accepted',
  'inv.ei.dec.sent': 'Sent by {{name}} on {{date}}{{pieces}}: “{{text}}”',
  'inv.ei.dec.pieces.one': ', with 1 supporting document',
  'inv.ei.dec.pieces.other': ', with {{n}} supporting documents',
  'inv.ei.dec.reason': '1vest’s reason',
  'inv.ei.dec.quoted': '“{{text}}”',
  'inv.ei.dec.foot.refused':
    'The entity remains non-professional: it keeps the protections of non-professional investors. To discuss it again, write to 1vest from ',
  'inv.ei.dec.foot.refused.bare':
    'The entity remains non-professional: it keeps the protections of non-professional investors. 1vest gave no reason: to know it, write to 1vest from ',
  'inv.ei.dec.foot.accepted':
    'The entity is treated as professional for its subscriptions with 1vest: it no longer benefits from some protections of non-professional investors. To go back to non-professional, write to 1vest from ',
  'inv.ei.dec.help': 'Help and contact',
  'inv.ei.dec.after': '.',
}

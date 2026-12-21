/**
 * BO-70 « Qui verra ce document » and BO-71 « Qui verra quoi » for a report on one share class (#868): read by that class's
 * holders only, in the form of « toutes parts » (D3 v160 `BO-70-depot-generique`).
 */
export const boClassReportFr = {
  'bo.lib.who.holders.class.many': '{{n}} porteurs {{of}}, part {{code}} seulement',
  'bo.lib.who.holders.class.one': '1 porteur {{of}}, part {{code}} seulement',
  'bo.lib.who.holders.class.none': 'Aucun porteur {{of}}, part {{code}}, aujourd’hui',
  'bo.dep.pub.who.report.class':
    'Les porteurs de la part {{code}}, leurs conseillers, les équipes de 1vest',
}

export const boClassReportEn: Record<keyof typeof boClassReportFr, string> = {
  'bo.lib.who.holders.class.many': '{{n}} holders {{of}}, class {{code}} only',
  'bo.lib.who.holders.class.one': '1 holder {{of}}, class {{code}} only',
  'bo.lib.who.holders.class.none': 'No holder {{of}}, class {{code}}, today',
  'bo.dep.pub.who.report.class': 'The holders of class {{code}}, their advisers, 1vest’s teams',
}

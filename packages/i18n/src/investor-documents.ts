// INV-80 « Documents » and INV-81 « Lecteur de document » (D1 v227 `Documents`, `DocumentsFonds`,
// `MDocuments`, `Lecteur`): a row's title and line, as lot 3 completes them.

export const investorDocumentsFr = {
  'inv.doc.year': '{{name}} {{year}}',
  'inv.doc.at': '{{name}} au {{date}}',
  'inv.doc.closed': 'exercice clos le {{date}}',
  'inv.doc.kind.regulation': 'Règlement',
  'inv.doc.kind.report': 'Rapport',
  'inv.doc.pages.one': '1 page',
}

export const investorDocumentsEn: Record<keyof typeof investorDocumentsFr, string> = {
  'inv.doc.year': '{{name}} {{year}}',
  'inv.doc.at': '{{name}} at {{date}}',
  'inv.doc.closed': 'financial year closed on {{date}}',
  'inv.doc.kind.regulation': 'Rules',
  'inv.doc.kind.report': 'Report',
  'inv.doc.pages.one': '1 page',
}

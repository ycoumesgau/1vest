/**
 * The portfolio statement (« Relevé de portefeuille », D1 suite v11 `DocReleve`, `DocReleveEN`):
 * a PDF of « Mes documents » issued by the fictitious registrar, as the redemption notice.
 */
export const portfolioStatementFr = {
  'pfst.bank.on': 'Pour 1vest Asset Management, société de gestion de vos fonds',
  'pfst.title': 'Relevé de portefeuille',
  'pfst.at': 'Au {{date}}',
  'pfst.file': 'Releve-de-portefeuille-{{date}}.pdf',
  'pfst.edited': 'Édité le {{date}}',
  'pfst.running': 'Relevé de portefeuille au {{date}} · {{holder}}',
  'pfst.addressee': 'Destinataire',
  'pfst.account': 'Le compte',
  'pfst.holder': 'Titulaire',
  'pfst.holding': 'Mode de détention',
  'pfst.holding.value': 'Nominatif pur, inscrit chez Ternaclair Titres',
  'pfst.manager': 'Société de gestion des fonds',
  'pfst.adviser': 'Conseiller',
  'pfst.adviser.value': '{{firm}} ({{name}})',
  'pfst.positions': 'Vos positions',
  'pfst.col.fund': 'Fonds et part',
  'pfst.col.units': 'Parts',
  'pfst.col.nav': 'Valeur de la part',
  'pfst.col.value': 'Valeur',
  'pfst.col.paid': 'Versé',
  'pfst.col.distributed': 'Distributions reçues',
  'pfst.fund.class': '{{fund}}, part {{code}}',
  'pfst.nav.at': 'au {{date}}',
  'pfst.total': 'Total',
  'pfst.total.unvalued': 'Total, hors fonds sans valeur publiée',
  'pfst.none': '—',
  'pfst.notes':
    'Chaque valeur est calculée avec la dernière valeur de part publiée à la date du relevé, dont la date est indiquée. Un fonds qui ne publie sa valeur qu’une ou deux fois par an garde sa dernière valeur publiée. Versé : montant payé, frais d’entrée compris.',
  'pfst.notes.distributions':
    'Distributions reçues : cumul depuis la souscription, selon les rapports du {{date}}.',
  'pfst.past':
    'Les performances passées ne préjugent pas des performances futures. La valeur des parts peut baisser comme monter, et le capital investi n’est pas garanti.',
  'pfst.fictitious':
    'Ternaclair Banque est un établissement fictif, créé pour une démonstration : il n’a ni agrément ni existence. Ce relevé n’a aucune valeur.',
  'pfst.fictitious.published':
    'Les valeurs de part sont celles publiées par les fonds ; les parts et montants du titulaire sont un exemple.',
  'pfst.fictitious.example':
    'Les valeurs de part marquées « Exemple de démonstration » ont été saisies pour la démonstration, les autres sont celles publiées par les fonds ; les parts et montants du titulaire sont un exemple.',
}

export const portfolioStatementEn: Record<keyof typeof portfolioStatementFr, string> = {
  'pfst.bank.on': 'For 1vest Asset Management, management company of your funds',
  'pfst.title': 'Portfolio statement',
  'pfst.at': 'At {{date}}',
  'pfst.file': 'Portfolio-statement-{{date}}.pdf',
  'pfst.edited': 'Issued on {{date}}',
  'pfst.running': 'Portfolio statement at {{date}} · {{holder}}',
  'pfst.addressee': 'Addressee',
  'pfst.account': 'The account',
  'pfst.holder': 'Holder',
  'pfst.holding': 'Form of holding',
  'pfst.holding.value': 'Direct registered holding (nominatif pur), with Ternaclair Titres',
  'pfst.manager': 'Fund management company',
  'pfst.adviser': 'Adviser',
  'pfst.adviser.value': '{{firm}} ({{name}})',
  'pfst.positions': 'Your positions',
  'pfst.col.fund': 'Fund and class',
  'pfst.col.units': 'Units',
  'pfst.col.nav': 'Unit value',
  'pfst.col.value': 'Value',
  'pfst.col.paid': 'Paid in',
  'pfst.col.distributed': 'Distributions received',
  'pfst.fund.class': '{{fund}}, class {{code}}',
  'pfst.nav.at': 'at {{date}}',
  'pfst.total': 'Total',
  'pfst.total.unvalued': 'Total, excluding funds with no published value',
  'pfst.none': '—',
  'pfst.notes':
    'Each value uses the last unit value published by the statement date, whose date is shown. A fund that publishes its value once or twice a year keeps its last published value. Paid in: amount paid, entry fees included.',
  'pfst.notes.distributions':
    'Distributions received: cumulative since subscription, per the reports of {{date}}.',
  'pfst.past':
    'Past performance is not indicative of future results. The value of units can fall as well as rise, and the capital invested is not guaranteed.',
  'pfst.fictitious':
    'Ternaclair Banque is a fictitious institution, created for a demonstration: it has no licence and does not exist. This statement has no value.',
  'pfst.fictitious.published':
    'Unit values are those published by the funds; the holder’s units and amounts are an example.',
  'pfst.fictitious.example':
    'Unit values marked « Demo example » were entered for the demonstration, the others are those published by the funds; the holder’s units and amounts are an example.',
}

// The partner portal's page of a fund in liquidation or liquidated (lot 3, #301): PAR-41 in D2
// v139, « PAR-41-liquidation » and its states. Texts as the frames write them.
export const partnerLiquidationFr = {
  'partner.liq.where': 'Où en est la liquidation',
  'partner.liq.asof': 'Au {{date}}',
  'partner.liq.since':
    'Le fonds est en liquidation depuis le {{since}} ; l’AMF a donné son accord le {{approved}}.',
  'partner.liq.selling':
    'Il vend ses dernières participations et verse aux porteurs les sommes reçues, au fil des ventes. Ses parts ne se souscrivent plus et ne se rachètent plus.',
  'partner.liq.nav': 'Valeur de la part {{code}}',
  'partner.liq.nav.value':
    '{{nav}} au {{date}}, soit {{change}} depuis l’origine, versements compris',
  'partner.liq.left': 'Reste à vendre',
  'partner.liq.left.one': '{{count}} société, {{value}} en valeur estimée',
  'partner.liq.left.many': '{{count}} sociétés, {{value}} en valeur estimée',
  'partner.liq.millions': '{{n}} millions d’euros',
  'partner.liq.paid': 'Déjà versé aux porteurs',
  'partner.liq.paid.gross': '{{amount}} brut par part',
  'partner.liq.paid.net': '{{amount}} par part',
  'partner.liq.paid.times.1': 'en un versement',
  'partner.liq.paid.times.2': 'en deux versements',
  'partner.liq.paid.times.3': 'en trois versements',
  'partner.liq.paid.times.4': 'en quatre versements',
  'partner.liq.paid.times.5': 'en cinq versements',
  'partner.liq.paid.share': 'soit {{rate}} de la valeur d’origine',
  'partner.liq.nominal': 'Valeur d’origine de la part',
  'partner.liq.assets': 'Actif net du fonds',
  'partner.liq.none.title': 'Aucun de vos clients ne détient ce fonds',
  'partner.liq.none.body':
    'Il n’est pas ouvert à votre cabinet. Les sommes des ventes vont directement aux porteurs.',
  'partner.liq.none.short': 'Aucun de vos clients ne détient ce fonds.',
  'partner.liq.open': 'Voir les fonds ouverts',
  'partner.liq.held':
    'Vos clients gardent leurs parts jusqu’à la fin de la liquidation. Le fonds leur verse directement les sommes de chaque vente : vous n’avez rien à faire.',
  'partner.liq.received': 'Déjà reçu',
  'partner.liq.received.gross': '{{amount}} brut',
  'partner.liq.received.note': 'Chaque versement apparaît aussi dans la fiche du client.',
  'partner.liq.rhythm.half_yearly': 'Semestrielle',
  'partner.liq.rhythm.quarterly': 'Trimestrielle',
  'partner.liq.rhythm.yearly': 'Annuelle',
  'partner.liq.risk':
    'Investir dans le capital-investissement présente des risques de perte en capital et d’illiquidité. Les rendements ne sont ni garantis ni contractuels et ne constituent qu’un objectif de gestion. Les performances passées ne préjugent pas des performances futures.',
  'partner.liq.change': 'Évolution depuis l’origine',
  'partner.liq.change.sub': 'versements compris',
  'partner.liq.table.class':
    'Parts {{code}}, valorisées à {{nav}} la part, valeur publiée le {{date}}.',
  'partner.liq.table.mine': 'Vos clients seulement. Un nom ouvre la fiche du client.',
  'partner.liq.table.note': '« Déjà reçu » : {{amount}} brut par part.',
  'partner.liq.table.note.net': '« Déjà reçu » : {{amount}} par part.',
  'partner.liq.table.foot':
    'Les montants versés sont bruts, avant prélèvements sociaux, et arrivent directement chez vos clients.',
  'partner.liq.table.foot.net': 'Les montants versés arrivent directement chez vos clients.',
  'partner.liq.docs': 'Documents publiés',
  'partner.liq.report': 'Rapport semestriel, revue de gestion',
  'partner.liq.report.meta': 'Au {{date}} · ventes du semestre, valorisation des participations',
  'partner.liq.done': 'Liquidation terminée',
  'partner.liq.done.body':
    'Le fonds a vendu toutes ses participations, versé les sommes aux porteurs et clos sa liquidation. Il ne publie plus de valeur ni de document : sa fiche reste ici pour l’historique de vos clients.',
  'partner.liq.done.firm':
    'Aucun de vos clients n’en détenait. Quand un client en a détenu, ses opérations restent dans sa fiche, onglet « Souscriptions ».',
}

export const partnerLiquidationEn: Record<keyof typeof partnerLiquidationFr, string> = {
  'partner.liq.where': 'Where the liquidation stands',
  'partner.liq.asof': 'At {{date}}',
  'partner.liq.since':
    'The fund has been in liquidation since {{since}}; the AMF approved it on {{approved}}.',
  'partner.liq.selling':
    'It is selling its last holdings and pays holders what it receives, sale by sale. Its units can no longer be subscribed or redeemed.',
  'partner.liq.nav': 'Value of the {{code}} unit',
  'partner.liq.nav.value': '{{nav}} at {{date}}, {{change}} since inception, payments included',
  'partner.liq.left': 'Left to sell',
  'partner.liq.left.one': '{{count}} company, {{value}} in estimated value',
  'partner.liq.left.many': '{{count}} companies, {{value}} in estimated value',
  'partner.liq.millions': '€{{n}}m',
  'partner.liq.paid': 'Already paid to holders',
  'partner.liq.paid.gross': '{{amount}} gross per unit',
  'partner.liq.paid.net': '{{amount}} per unit',
  'partner.liq.paid.times.1': 'in one payment',
  'partner.liq.paid.times.2': 'in two payments',
  'partner.liq.paid.times.3': 'in three payments',
  'partner.liq.paid.times.4': 'in four payments',
  'partner.liq.paid.times.5': 'in five payments',
  'partner.liq.paid.share': '{{rate}} of the original value',
  'partner.liq.nominal': 'Original value of the unit',
  'partner.liq.assets': 'Fund net assets',
  'partner.liq.none.title': 'None of your clients holds this fund',
  'partner.liq.none.body':
    'It is not open to your firm. The proceeds of sales go directly to holders.',
  'partner.liq.none.short': 'None of your clients holds this fund.',
  'partner.liq.open': 'See open funds',
  'partner.liq.held':
    'Your clients keep their units until the liquidation ends. The fund pays them the proceeds of each sale directly: there is nothing for you to do.',
  'partner.liq.received': 'Already received',
  'partner.liq.received.gross': '{{amount}} gross',
  'partner.liq.received.note': 'Each payment also appears on the client’s page.',
  'partner.liq.rhythm.half_yearly': 'Half-yearly',
  'partner.liq.rhythm.quarterly': 'Quarterly',
  'partner.liq.rhythm.yearly': 'Yearly',
  'partner.liq.risk':
    'Investing in private equity carries risks of capital loss and illiquidity. Returns are neither guaranteed nor contractual and are only a management objective. Past performance is not a reliable indicator of future performance.',
  'partner.liq.change': 'Change since inception',
  'partner.liq.change.sub': 'payments included',
  'partner.liq.table.class': '{{code}} units, valued at {{nav}} per unit, published on {{date}}.',
  'partner.liq.table.mine': 'Your clients only. A name opens the client’s page.',
  'partner.liq.table.note': '“Already received”: {{amount}} gross per unit.',
  'partner.liq.table.note.net': '“Already received”: {{amount}} per unit.',
  'partner.liq.table.foot':
    'Amounts paid are gross, before social charges, and go directly to your clients.',
  'partner.liq.table.foot.net': 'Amounts paid go directly to your clients.',
  'partner.liq.docs': 'Published documents',
  'partner.liq.report': 'Half-year report, management review',
  'partner.liq.report.meta': 'At {{date}} · sales of the half-year, valuation of the holdings',
  'partner.liq.done': 'Liquidation completed',
  'partner.liq.done.body':
    'The fund has sold all its holdings, paid the proceeds to holders and closed its liquidation. It no longer publishes a value or a document: its page stays here for your clients’ history.',
  'partner.liq.done.firm':
    'None of your clients held it. When a client has held it, their transactions stay on their page, “Subscriptions” tab.',
}

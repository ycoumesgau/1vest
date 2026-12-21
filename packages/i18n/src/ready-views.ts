// The titles of Claire's ready views (#144, the owner's report of 8 December 2026): views `core`
// fills without the model, from the same read tools, and that she picks for the most frequent
// questions. Their own file, so that this addition touches no file every change appends to.

export const readyViewsFr = {
  'assistant.ready.portfolio_allocation': 'Répartition de votre portefeuille',
  'assistant.ready.portfolio_allocation.by_fund': 'Par fonds',
  'assistant.ready.portfolio_allocation.by_strategy': 'Par stratégie',
  'assistant.ready.look_through': 'Votre portefeuille par transparence',
  'assistant.ready.look_through.by_sector': 'Par secteur',
  'assistant.ready.look_through.by_company': 'Par société',
  'assistant.ready.look_through.by_country': 'Par pays',
  'assistant.ready.positions': 'Vos positions',
  'assistant.ready.operations': 'Vos opérations',
  'assistant.ready.subscriptions': 'Vos souscriptions',
  'assistant.ready.clients_value': 'Encours de vos clients',
  // Under a breakdown cut at its first ten lines, in every view (the owner, 8 December 2026).
  'assistant.view.more': 'Voir plus ({{count}})',
  'assistant.view.less': 'Voir moins',
  'assistant.view.others': '{{count}} autres',
  // One chart's own « Épingler » (D0 v144).
  'assistant.view.chart.pin': 'Épingler',
  'assistant.view.chart.pin.sr': ' « {{title}} » à l’accueil',
  'assistant.view.chart.pinned': 'Épinglé à l’accueil',
  'assistant.view.chart.unpin.sr': ' « {{title}} » de l’accueil',
  'assistant.view.chart.busy': ', en cours',
  'assistant.view.chart.max':
    'Vous avez déjà épinglé {{max}} vues, le maximum. Retirez-en une à l’accueil pour épingler celle-ci.',
}

export const readyViewsEn: Record<keyof typeof readyViewsFr, string> = {
  'assistant.ready.portfolio_allocation': 'Your portfolio’s breakdown',
  'assistant.ready.portfolio_allocation.by_fund': 'By fund',
  'assistant.ready.portfolio_allocation.by_strategy': 'By strategy',
  'assistant.ready.look_through': 'Your portfolio, look-through',
  'assistant.ready.look_through.by_sector': 'By sector',
  'assistant.ready.look_through.by_company': 'By company',
  'assistant.ready.look_through.by_country': 'By country',
  'assistant.ready.positions': 'Your positions',
  'assistant.ready.operations': 'Your transactions',
  'assistant.ready.subscriptions': 'Your subscriptions',
  'assistant.ready.clients_value': 'Your clients’ holdings',
  'assistant.view.more': 'Show more ({{count}})',
  'assistant.view.less': 'Show less',
  'assistant.view.others': '{{count}} others',
  'assistant.view.chart.pin': 'Pin',
  'assistant.view.chart.pin.sr': ' “{{title}}” to your home',
  'assistant.view.chart.pinned': 'Pinned to home',
  'assistant.view.chart.unpin.sr': ' “{{title}}” from your home',
  'assistant.view.chart.busy': ', in progress',
  'assistant.view.chart.max':
    'You have already pinned {{max}} views, the maximum. Remove one from your home to pin this one.',
}

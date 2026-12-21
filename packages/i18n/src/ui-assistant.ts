// The kit's texts for Claire's panel and ConversationList added by D0 v103 (#446). Their own file,
// beside `ui.ts`, so that this addition does not touch the file every kit change appends to.
export const uiAssistantFr = {
  'ui.chat.history': 'Vos conversations',
  'ui.chat.capped': 'Reprise demain',
  'ui.chat.followups': 'Pour continuer',
  'ui.convs.new': 'Nouvelle',
  'ui.convs.new.long': 'Nouvelle conversation',
  'ui.convs.search': 'Rechercher',
  'ui.convs.search.label': 'Rechercher dans les conversations',
  'ui.convs.found': 'Conversations trouvées : {{count}}',
  'ui.convs.none':
    'Aucune conversation pour l’instant. Posez une question à l’assistante : la conversation s’ajoute ici.',
  'ui.convs.nomatch': 'Aucune conversation ne contient « {{query}} ».',
  'ui.convs.clear': 'Effacer la recherche',
  'ui.convs.delete': 'Supprimer la conversation « {{title}} »',
  'ui.convs.confirm.title': 'Supprimer la conversation ?',
  'ui.convs.confirm.body':
    '« {{title}} » disparaît de vos conversations, avec ses vues. La suppression ne s’annule pas. Rien ne change dans les dossiers dont elle parlait.',
  'ui.convs.confirm.cancel': 'Annuler',
  'ui.convs.confirm.delete': 'Supprimer',
  'ui.convs.deleted': 'Conversation supprimée',
  'ui.convs.failed': 'La conversation n’a pas été supprimée. Réessayez dans un instant.',
  'ui.view.exporting': 'Préparation du PDF…',
  'ui.view.exporting.wait':
    'La vue est remplie à nouveau avec les chiffres du jour. Le téléchargement commence dès que le PDF est prêt, en général en moins de 30 secondes.',
  'ui.view.max.title': 'Votre accueil compte déjà {{max}} vues épinglées, le maximum.',
  'ui.view.max':
    'Retirez-en une de l’accueil pour épingler celle-ci. Cette vue reste ici, dans l’historique de l’assistante.',
  'ui.view.max.manage': 'Gérer les vues de l’accueil',
  'ui.view.pinfailed.title': 'La vue n’a pas pu être épinglée.',
  'ui.view.pinfailed': 'Vérifiez votre connexion, puis réessayez.',
  'ui.view.pinrefused.title': 'Cette vue ne peut plus être épinglée.',
  'ui.view.pinrefused':
    'Elle reprend des chiffres auxquels vous n’avez plus accès. Posez à nouveau votre question à l’assistante pour obtenir une vue à jour.',
  'ui.view.unpinfailed.title': 'La vue n’a pas pu être retirée de l’accueil.',
  'ui.view.unpinfailed': 'Elle y est toujours. Vérifiez votre connexion, puis réessayez.',
  'ui.view.exportfailed.title': 'Le PDF n’a pas pu être préparé.',
  'ui.view.exportfailed': 'Rien n’a été téléchargé. Réessayez dans un moment.',
} as const

export const uiAssistantEn: Record<keyof typeof uiAssistantFr, string> = {
  'ui.chat.history': 'Your conversations',
  'ui.chat.capped': 'Back tomorrow',
  'ui.chat.followups': 'To go further',
  'ui.convs.new': 'New',
  'ui.convs.new.long': 'New conversation',
  'ui.convs.search': 'Search',
  'ui.convs.search.label': 'Search the conversations',
  'ui.convs.found': 'Conversations found: {{count}}',
  'ui.convs.none':
    'No conversation yet. Ask the assistant a question: the conversation is added here.',
  'ui.convs.nomatch': 'No conversation contains “{{query}}”.',
  'ui.convs.clear': 'Clear the search',
  'ui.convs.delete': 'Delete the conversation “{{title}}”',
  'ui.convs.confirm.title': 'Delete the conversation?',
  'ui.convs.confirm.body':
    '“{{title}}” leaves your conversations, with its views. Deleting cannot be undone. Nothing changes in the files it was about.',
  'ui.convs.confirm.cancel': 'Cancel',
  'ui.convs.confirm.delete': 'Delete',
  'ui.convs.deleted': 'Conversation deleted',
  'ui.convs.failed': 'The conversation was not deleted. Try again in a moment.',
  'ui.view.exporting': 'Preparing the PDF…',
  'ui.view.exporting.wait':
    'The view is filled again with today’s figures. The download starts as soon as the PDF is ready, usually in under 30 seconds.',
  'ui.view.max.title': 'Your home already has {{max}} pinned views, the maximum.',
  'ui.view.max':
    'Remove one from your home to pin this one. This view stays here, in the assistant’s history.',
  'ui.view.max.manage': 'Manage the home’s views',
  'ui.view.pinfailed.title': 'The view could not be pinned.',
  'ui.view.pinfailed': 'Check your connection, then try again.',
  'ui.view.pinrefused.title': 'This view can no longer be pinned.',
  'ui.view.pinrefused':
    'It shows figures you no longer have access to. Ask the assistant your question again for an up-to-date view.',
  'ui.view.unpinfailed.title': 'The view could not be removed from your home.',
  'ui.view.unpinfailed': 'It is still there. Check your connection, then try again.',
  'ui.view.exportfailed.title': 'The PDF could not be prepared.',
  'ui.view.exportfailed': 'Nothing was downloaded. Try again in a moment.',
}

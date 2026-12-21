// Claire during a turn (D0 v124, D1 (suite) v7 §6.176, #870): the line of the waiting bubble that
// says what she is doing, one per family of tools, in her first person; the line after 30
// seconds; the line under the field while « Envoyer » waits. French and English as the frames
// write them; the apostrophe is the typographic one, as the other texts of the chat.

export const chatTurnFr = {
  'ui.chat.late': 'Cela prend un peu plus de temps que d’habitude.',
  'ui.chat.wait': 'Claire termine sa réponse. Vous pourrez envoyer votre question ensuite.',
  'assistant.step.reading': 'Je lis votre question…',
  'assistant.step.portfolio': 'Je consulte votre portefeuille…',
  'assistant.step.operations': 'Je consulte vos souscriptions et vos opérations…',
  'assistant.step.funds': 'Je consulte les informations des fonds…',
  'assistant.step.fund_documents': 'Je cherche dans les documents des fonds…',
  'assistant.step.documents': 'Je consulte vos documents…',
  'assistant.step.lexicon': 'Je cherche dans le lexique…',
  'assistant.step.clients': 'Je consulte vos clients…',
  'assistant.step.file': 'Je relis le dossier de l’investisseur…',
  'assistant.step.meeting_pack': 'Je prépare le dossier de rendez-vous…',
  'assistant.step.draft': 'Je prépare un brouillon de demande…',
  'assistant.step.view': 'Je prépare une vue…',
  'assistant.step.other': 'Je cherche l’information…',
  'assistant.step.writing': 'Je rédige ma réponse…',
  'assistant.step.finishing': 'Je termine ma réponse…',
}

export const chatTurnEn: Record<keyof typeof chatTurnFr, string> = {
  'ui.chat.late': 'This is taking a little longer than usual.',
  'ui.chat.wait': 'Claire is finishing her answer. You can send your question afterwards.',
  'assistant.step.reading': 'Reading your question…',
  'assistant.step.portfolio': 'Looking at your portfolio…',
  'assistant.step.operations': 'Looking at your subscriptions and transactions…',
  'assistant.step.funds': 'Looking up the funds…',
  'assistant.step.fund_documents': 'Searching the funds’ documents…',
  'assistant.step.documents': 'Looking at your documents…',
  'assistant.step.lexicon': 'Checking the glossary…',
  'assistant.step.clients': 'Looking at your clients…',
  'assistant.step.file': 'Reviewing the investor’s file…',
  'assistant.step.meeting_pack': 'Preparing the meeting pack…',
  'assistant.step.draft': 'Drafting a request…',
  'assistant.step.view': 'Preparing a view…',
  'assistant.step.other': 'Looking for the information…',
  'assistant.step.writing': 'Writing my answer…',
  'assistant.step.finishing': 'Finishing my answer…',
}

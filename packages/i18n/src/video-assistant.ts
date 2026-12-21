// What Claire says in the video session (INV-91), spoken by the worker in `agents/video-assistant`,
// which reads these keys through a copy its own script generates (never written by hand). Brand
// guide, section 7: the opening line says she is an AI (7.1, spoken version), spoken sentences
// stay short (7.2), and the two fixed answers are 7.2's, punctuated for the voice as the owner
// tested them in Mistral's studio (1 December 2026, #374). A `wait.` line is said once a turn when
// no word of an answer has come after 3 s, from the family of what the user just said, never twice
// in a session while another is left (the owner, 7 and 8 December 2026). The `stub.` lines serve only the stub
// brain of test rooms (`video-test-…`, engine trials without `core`; #374, #395), never shown on
// a screen.
export const videoAssistantFr = {
  'video_assistant.greeting':
    'Bonjour je suis Claire, l’assistante virtuelle de 1vest. Je suis une intelligence artificielle. Je peux vous aider à comprendre vos placements et nos fonds mais je ne donne pas de conseil en investissement.',
  'video_assistant.no_information':
    'Je n’ai pas cette information dans vos documents. Votre conseiller pourra vous répondre.',
  'video_assistant.not_advice':
    'Je ne peux pas vous dire si ce fonds vous convient, c’est le rôle de votre conseiller, qui connaît votre situation. Je peux en revanche vous expliquer comment il fonctionne.',
  'video_assistant.warning':
    'Il nous reste moins d’une minute. Voulez-vous que nous nous arrêtions ici ? Vous pourrez continuer par écrit.',
  'video_assistant.closing':
    'Notre session vidéo est terminée. Merci d’avoir fait l’essai de l’assistante vidéo, dans le cadre de la démonstration 1vest. Nous pouvons continuer par écrit.',
  'video_assistant.wait.figures.1': 'Je regarde vos positions.',
  'video_assistant.wait.figures.2': 'Je récupère les derniers chiffres.',
  'video_assistant.wait.figures.3': 'Un instant, je reprends les valeurs publiées.',
  'video_assistant.wait.figures.4': 'Je fais le calcul.',
  'video_assistant.wait.explain.1': 'Je rassemble les éléments.',
  'video_assistant.wait.explain.2': 'Laissez-moi formuler cela simplement.',
  'video_assistant.wait.explain.3': 'Je prépare une réponse claire.',
  'video_assistant.wait.file.1': 'Je regarde où en est votre dossier.',
  'video_assistant.wait.file.2': 'Je cherche le document.',
  'video_assistant.wait.file.3': 'Je vérifie l’état de vos démarches.',
  'video_assistant.wait.upset.1': 'Pardon pour l’attente, je reprends.',
  'video_assistant.wait.upset.2': 'Désolée, je regarde de plus près.',
  'video_assistant.wait.upset.3': 'Je reprends votre question depuis le début.',
  'video_assistant.wait.thanks.1': 'Avec plaisir, un instant.',
  'video_assistant.wait.thanks.2': 'Très bien, je m’en occupe.',
  'video_assistant.wait.other.1': 'Je regarde.',
  'video_assistant.wait.other.2': 'Un instant, je vérifie.',
  'video_assistant.wait.other.3': 'Je regarde cela pour vous.',
  'video_assistant.wait.other.4': 'Je m’en occupe.',
  'video_assistant.cap':
    'J’ai atteint la limite de questions du jour pour la démonstration. Je pourrai vous répondre de nouveau demain.',
  'video_assistant.busy':
    'Je termine une autre réponse. Pouvez-vous me reposer votre question dans un instant ?',
  'video_assistant.failed':
    'Je n’arrive pas à vous répondre pour l’instant. Pouvez-vous reposer votre question ?',
  'video_assistant.stub.portfolio':
    'D’après votre portefeuille, vous détenez des parts de {{count}} fonds.',
  'video_assistant.stub.portfolio_names': 'Ce sont {{funds}}.',
  'video_assistant.stub.open_funds':
    'D’après nos données du {{date}}, {{count}} fonds sont ouverts à la souscription.',
} as const

export const videoAssistantEn: Record<keyof typeof videoAssistantFr, string> = {
  'video_assistant.greeting':
    "Hello, I'm Claire, 1vest's virtual assistant. I'm an artificial intelligence: I can help you understand your investments and our funds, but I don't give investment advice.",
  'video_assistant.no_information':
    "I don't have this information in your documents. Your adviser will be able to answer.",
  'video_assistant.not_advice':
    "I can't tell you whether this fund is right for you: that's your adviser's role, as they know your situation. I can explain how it works, though.",
  'video_assistant.warning':
    'We have less than a minute left. Shall we stop here? You can carry on in writing.',
  'video_assistant.closing':
    'Our video session is over. Thank you for trying the video assistant, as part of the 1vest demonstration. We can carry on in writing.',
  'video_assistant.wait.figures.1': 'Let me look at your positions.',
  'video_assistant.wait.figures.2': 'I’m getting the latest figures.',
  'video_assistant.wait.figures.3': 'One moment, I’m taking the published values.',
  'video_assistant.wait.figures.4': 'Let me work it out.',
  'video_assistant.wait.explain.1': 'Let me gather the facts.',
  'video_assistant.wait.explain.2': 'Let me put that simply.',
  'video_assistant.wait.explain.3': 'I’m preparing a clear answer.',
  'video_assistant.wait.file.1': 'Let me see where your file stands.',
  'video_assistant.wait.file.2': 'I’m looking for the document.',
  'video_assistant.wait.file.3': 'I’m checking where your steps stand.',
  'video_assistant.wait.upset.1': 'Sorry for the wait, let me pick it up again.',
  'video_assistant.wait.upset.2': 'Sorry, let me look more closely.',
  'video_assistant.wait.upset.3': 'Let me take your question from the start.',
  'video_assistant.wait.thanks.1': 'My pleasure, one moment.',
  'video_assistant.wait.thanks.2': 'Very well, I’m on it.',
  'video_assistant.wait.other.1': 'Let me look.',
  'video_assistant.wait.other.2': 'One moment, I’m checking.',
  'video_assistant.wait.other.3': 'Let me look into that for you.',
  'video_assistant.wait.other.4': 'I’m on it.',
  'video_assistant.cap':
    'I have reached today’s limit of questions for the demonstration. I can answer you again tomorrow.',
  'video_assistant.busy': 'I’m finishing another answer. Could you ask me again in a moment?',
  'video_assistant.failed': 'I can’t answer you right now. Could you ask your question again?',
  'video_assistant.stub.portfolio':
    'According to your portfolio, you hold units in {{count}} funds.',
  'video_assistant.stub.portfolio_names': 'They are {{funds}}.',
  'video_assistant.stub.open_funds':
    'According to our data of {{date}}, {{count}} funds are open for subscription.',
}

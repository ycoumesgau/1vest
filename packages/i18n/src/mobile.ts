// The native screens of the mobile shell (investor PRD 11; D1 frames MOB-03 `MScan`, MOB-05
// `MHorsLigne`), and what the shell asks the phone's system to show. The lock and the activation
// (MOB-01, MOB-02) use the kit's `ui.applock.*`. The shell (`mobile/`, outside the workspace)
// reads these through a copy written by `mobile/scripts/sync.mjs`, never by hand.

export const mobileFr = {
  'mob.offline.title': 'Vous êtes hors ligne',
  'mob.offline.text':
    'Votre espace revient dès que la connexion est rétablie. Rien ne peut être modifié sans connexion.',
  'mob.offline.last': 'Dernières données reçues',
  'mob.offline.at': 'Le {{date}} à {{time}}',
  'mob.offline.retry': 'Réessayer',
  // MOB-05 bis, the phone connected but the space not answering (D1 (suite) v49 `MEspaceNeRepondPas`).
  'mob.unresponsive.title': 'Votre espace ne répond pas',
  'mob.unresponsive.text':
    'Votre téléphone est bien connecté, mais l’espace 1vest ne répond pas pour l’instant. Réessayez dans un moment.',
  'mob.unresponsive.retry': 'Réessayer',
  'mob.unresponsive.trying': 'Nouvel essai…',
  'mob.unresponsive.announce': 'Nouvel essai en cours',
  'mob.launch.demo': 'Démonstration',
  'mob.launch.loading': 'Chargement de votre espace',
  'mob.launch.slow': 'Le chargement est plus long que d’habitude.',
  'mob.scan.title': 'Scanner votre pièce',
  'mob.scan.cancel': 'Annuler le scan',
  'mob.scan.status.front': 'Page 1 sur 2 : le recto de votre carte',
  'mob.scan.status.back': 'Page 2 sur 2 : le verso de votre carte',
  'mob.scan.status.page': 'Page {{n}} sur {{total}}',
  'mob.scan.hint':
    'Posez la carte à plat, sur un fond uni. La photo se prend seule quand les bords sont détectés.',
  'mob.scan.hint_page':
    'Posez la page à plat, sur un fond uni. La photo se prend seule quand les bords sont détectés.',
  'mob.scan.pages': 'Pages scannées',
  'mob.scan.to': 'L’image part vers l’étape « {{step}} », où elle est lue comme un fichier déposé.',
  'mob.scan.front': '1. Recto',
  'mob.scan.back': '2. Verso',
  'mob.scan.page': 'Page {{n}}',
  'mob.scan.taken': 'Photo prise',
  'mob.scan.searching': 'Recherche des bords…',
  'mob.scan.retake': 'Reprendre',
  'mob.scan.manual': 'Prendre la photo moi-même',
  'mob.scan.finish': 'Terminer',
  'mob.system.unlock': 'Déverrouillez votre espace',
  'mob.system.enable': 'Activez Face ID pour cette application',
  'mob.system.signature': 'Confirmez votre signature',
  'mob.system.mandate': 'Confirmez la signature du mandat',
  'mob.system.file': 'Confirmez votre dossier',
  'mob.system.disable': 'Confirmez la désactivation de Face ID',
  'mob.system.cancel': 'Annuler',
  'mob.system.app_name': '1vest Démo',
  'mob.system.faceid_usage':
    'Face ID déverrouille l’application et confirme vos signatures. Votre visage reste dans votre téléphone.',
  'mob.system.camera_usage':
    'L’appareil photo sert à scanner les pièces que votre dossier demande.',
  // The phone's question before the microphone (iOS `NSMicrophoneUsageDescription`, #714).
  'mob.system.microphone_usage':
    'Le micro sert seulement pendant un appel vidéo avec Claire ou une dictée.',
  // Android says « empreinte ou visage » where the iPhone says Face ID (owner, 2026-12-01, #375).
  'mob.android.enable': 'Activez l’empreinte ou le visage pour cette application',
  'mob.android.disable': 'Confirmez la désactivation de l’empreinte ou du visage',
  'mob.android.lock_action': 'Déverrouiller avec l’empreinte ou le visage',
  'mob.android.failures_title': 'Votre empreinte ou votre visage n’a pas été reconnu',
  'mob.android.faceid_title': 'Activer l’empreinte ou le visage ?',
  'mob.android.faceid_text':
    'Votre empreinte ou votre visage sert à déverrouiller l’application et à confirmer vos signatures. Ils restent dans votre téléphone.',
  'mob.android.faceid_action': 'Activer l’empreinte ou le visage',
  'mob.android.key_save': 'Confirmez pour activer la signature avec l’empreinte ou le visage',
  // The video call's microphone refused to the app by the phone (D1 v267 `AssistantVideoMicroEtats`,
  // « dans l'application », #714): the page's state, in the portal, never copied to the shell.
  'assistant.video.mic.app.text':
    'L’application n’a pas accès au micro. Ouvrez les réglages du téléphone, puis 1vest, et activez le micro. Revenez ensuite ici. Cet essai n’est pas compté parmi vos appels vidéo du jour.',
  'assistant.video.mic.settings': 'Ouvrir les réglages',
  // The bubble in the app, the microphone refused (D1 v270 `AssistantVideoMicroEtats`, #722).
  'assistant.video.mic.app.bubble':
    'L’application n’a pas accès au micro. Activez-le dans les réglages du téléphone.',
} as const

export const mobileEn: Record<keyof typeof mobileFr, string> = {
  'mob.offline.title': 'You are offline',
  'mob.offline.text':
    'Your space comes back as soon as the connection does. Nothing can be changed without a connection.',
  'mob.offline.last': 'Last data received',
  'mob.offline.at': 'On {{date}} at {{time}}',
  'mob.offline.retry': 'Try again',
  'mob.unresponsive.title': 'Your space is not responding',
  'mob.unresponsive.text':
    'Your phone is connected, but your 1vest space is not responding right now. Please try again in a moment.',
  'mob.unresponsive.retry': 'Try again',
  'mob.unresponsive.trying': 'Trying again…',
  'mob.unresponsive.announce': 'Trying again',
  'mob.launch.demo': 'Demonstration',
  'mob.launch.loading': 'Loading your space',
  'mob.launch.slow': 'Loading is taking longer than usual.',
  'mob.scan.title': 'Scan your document',
  'mob.scan.cancel': 'Cancel the scan',
  'mob.scan.status.front': 'Page 1 of 2: the front of your card',
  'mob.scan.status.back': 'Page 2 of 2: the back of your card',
  'mob.scan.status.page': 'Page {{n}} of {{total}}',
  'mob.scan.hint':
    'Lay the card flat on a plain background. The photo is taken by itself once the edges are detected.',
  'mob.scan.hint_page':
    'Lay the page flat on a plain surface. The photo is taken by itself once the edges are found.',
  'mob.scan.pages': 'Scanned pages',
  'mob.scan.to': 'The image goes to the “{{step}}” step, where it is read like an uploaded file.',
  'mob.scan.front': '1. Front',
  'mob.scan.back': '2. Back',
  'mob.scan.page': 'Page {{n}}',
  'mob.scan.taken': 'Photo taken',
  'mob.scan.searching': 'Looking for the edges…',
  'mob.scan.retake': 'Retake',
  'mob.scan.manual': 'Take the photo myself',
  'mob.scan.finish': 'Done',
  'mob.system.unlock': 'Unlock your space',
  'mob.system.enable': 'Turn on Face ID for this app',
  'mob.system.signature': 'Confirm your signature',
  'mob.system.mandate': 'Confirm the mandate’s signature',
  'mob.system.file': 'Confirm your file',
  'mob.system.disable': 'Confirm turning Face ID off',
  'mob.system.cancel': 'Cancel',
  'mob.system.app_name': '1vest Demo',
  'mob.system.faceid_usage':
    'Face ID unlocks the app and confirms your signatures. Your face stays on your phone.',
  'mob.system.camera_usage': 'The camera scans the documents your file asks for.',
  'mob.system.microphone_usage':
    'The microphone is used only during a video call with Claire or a dictation.',
  'mob.android.enable': 'Turn on fingerprint or face for this app',
  'mob.android.disable': 'Confirm turning fingerprint or face off',
  'mob.android.lock_action': 'Unlock with fingerprint or face',
  'mob.android.failures_title': 'Your fingerprint or face was not recognised',
  'mob.android.faceid_title': 'Turn on fingerprint or face?',
  'mob.android.faceid_text':
    'Your fingerprint or face unlocks the app and confirms your signatures. They stay on your phone.',
  'mob.android.faceid_action': 'Turn on fingerprint or face',
  'mob.android.key_save': 'Confirm to turn on signing with your fingerprint or face',
  'assistant.video.mic.app.text':
    "The app has no access to the microphone. Open the phone's settings, then 1vest, and turn on the microphone. Then come back here. This try is not counted among today's video calls.",
  'assistant.video.mic.settings': 'Open the settings',
  'assistant.video.mic.app.bubble':
    "The app has no access to the microphone. Turn it on in the phone's settings.",
}

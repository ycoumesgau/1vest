/**
 * The consent screen of the CMS connector (`2026-12-06-cms-connector.md`), in the CMS admin: a
 * builder allows a Claude client to edit the editorial content as them.
 */
export const cmsConnectorFr = {
  'cms.connector.consent.title': 'Connecter {{client}} au CMS de la démonstration ?',
  'cms.connector.consent.who':
    '{{client}} agira en votre nom ({{email}}) et le code d’autorisation repartira vers {{host}}.',
  'cms.connector.consent.can':
    'Il pourra lire et modifier le lexique, les textes de l’interface et les modèles d’e-mail, en français et en anglais, et ajouter un terme au lexique. Chaque modification est en ligne aussitôt.',
  'cms.connector.consent.cannot':
    'Il ne pourra rien supprimer, ni voir ou modifier les comptes, les connexions ou le journal.',
  'cms.connector.consent.journal':
    'Chaque appel d’outil est inscrit au journal du connecteur ; une modification, avec sa valeur d’avant et d’après.',
  'cms.connector.consent.lasts':
    'La connexion dure tant qu’elle sert au moins une fois tous les 30 jours. Supprimez-la quand vous voulez dans les connexions Claude.',
  'cms.connector.consent.connections': 'Connexions Claude',
  'cms.connector.consent.allow': 'Autoriser',
  'cms.connector.consent.allowing': 'Autorisation…',
  'cms.connector.consent.deny': 'Refuser',
  'cms.connector.consent.failed':
    'Votre choix n’a pas été enregistré. Rechargez la page et réessayez.',
  'cms.connector.refused.title': 'Demande refusée',
  'cms.connector.refused.nothing': 'Aucun accès n’a été donné.',
  'cms.connector.refused.back': 'Revenir à l’administration',
  'cms.connector.refused.closed': 'Le connecteur est fermé sur ce déploiement.',
  'cms.connector.refused.account': 'Ce compte ne peut pas donner d’accès.',
  'cms.connector.refused.client': 'Ce client n’est pas enregistré.',
  'cms.connector.refused.redirect': 'L’adresse de retour ne correspond pas au client enregistré.',
  'cms.connector.refused.pkce': 'La demande ne porte pas de défi PKCE valable.',
  'cms.connector.refused.malformed': 'La demande est mal formée.',
  'cms.connector.refused.resource': 'La demande vise une autre ressource que ce connecteur.',
} as const

export const cmsConnectorEn: Record<keyof typeof cmsConnectorFr, string> = {
  'cms.connector.consent.title': 'Connect {{client}} to the demonstration’s CMS?',
  'cms.connector.consent.who':
    '{{client}} will act as you ({{email}}) and the authorization code goes back to {{host}}.',
  'cms.connector.consent.can':
    'It can read and edit the lexicon, the interface texts and the e-mail templates, in French and English, and add a term to the lexicon. Every change is live at once.',
  'cms.connector.consent.cannot':
    'It cannot delete anything, nor see or change the accounts, the connections or the journal.',
  'cms.connector.consent.journal':
    'Every tool call is written in the connector’s journal; a change, with its value before and after.',
  'cms.connector.consent.lasts':
    'The connection lasts as long as it is used at least once every 30 days. Delete it any time in the Claude connections.',
  'cms.connector.consent.connections': 'Claude connections',
  'cms.connector.consent.allow': 'Allow',
  'cms.connector.consent.allowing': 'Allowing…',
  'cms.connector.consent.deny': 'Deny',
  'cms.connector.consent.failed': 'Your choice was not recorded. Reload the page and try again.',
  'cms.connector.refused.title': 'Request refused',
  'cms.connector.refused.nothing': 'No access was given.',
  'cms.connector.refused.back': 'Back to the admin',
  'cms.connector.refused.closed': 'The connector is closed on this deployment.',
  'cms.connector.refused.account': 'This account cannot give access.',
  'cms.connector.refused.client': 'This client is not registered.',
  'cms.connector.refused.redirect': 'The return address does not match the registered client.',
  'cms.connector.refused.pkce': 'The request does not carry a valid PKCE challenge.',
  'cms.connector.refused.malformed': 'The request is malformed.',
  'cms.connector.refused.resource': 'The request targets another resource than this connector.',
}

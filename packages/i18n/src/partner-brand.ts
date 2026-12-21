// PAR-61 « Personnalisation » of the partner portal (D2 v165 « PAR-61 · Double marque » and
// D2 v153 « PAR-61 · États »). Texts as the frames write them.
export const partnerBrandFr = {
  'partner.brand.lead':
    'Votre cabinet apparaît à côté de 1vest à trois endroits, montrés dans l’aperçu. Le reste de l’interface garde les couleurs de 1vest.',
  'partner.brand.logo.title': 'Logo du cabinet',
  'partner.brand.logo.site': 'Repris de votre site',
  'partner.brand.logo.kind.image/svg+xml': 'fichier vectoriel (SVG)',
  'partner.brand.logo.kind.image/png': 'image (PNG)',
  'partner.brand.logo.kind.image/jpeg': 'image (JPEG)',
  'partner.brand.logo.remove': 'Retirer le logo',
  'partner.brand.logo.drop': 'Déposez un nouveau logo ici',
  'partner.brand.logo.hint': 'Fichier vectoriel (SVG) ou image (PNG, JPEG)',
  'partner.brand.logo.note':
    'Le logo s’affiche après celui de 1vest, séparé par un filet, à la même hauteur ou plus petit. Il n’est jamais recoloré.',
  'partner.brand.logo.refused': 'Fichier refusé : un logo doit être un fichier SVG, PNG ou JPEG.',
  'partner.brand.logo.too_large': 'Fichier refusé : il pèse {{size}}\u00a0Ko, 256\u00a0Ko au plus.',
  'partner.brand.color.title': 'Couleur du cabinet',
  'partner.brand.color.reset': 'Revenir à la couleur par défaut',
  'partner.brand.color.note':
    'Cette couleur ne teinte que deux endroits : le bandeau de la carte « Votre conseiller » que voient vos clients, et le filet du même bloc sur la couverture de vos dossiers de rendez-vous. Elle reste toujours lisible : si besoin, nous l’ajustons légèrement.',
  'partner.brand.preview.title': 'Aperçu avant d’enregistrer',
  'partner.brand.preview.count': '3 endroits',
  'partner.brand.preview.head': '1. En-tête de l’espace partenaires, pour vous et vos conseillers',
  'partner.brand.preview.app': 'Espace partenaires',
  'partner.brand.preview.doc':
    '2. Documents partagés avec un client, comme le dossier de rendez-vous',
  'partner.brand.preview.doc.label': 'Aperçu d’un document partagé',
  'partner.brand.preview.doc.title': 'Dossier de rendez-vous',
  'partner.brand.preview.doc.by': 'Préparé par votre conseiller',
  'partner.brand.preview.doc.foot':
    'Document préparé par votre conseiller avec des données fournies par 1vest.',
  'partner.brand.preview.card':
    '3. Espace de vos clients : la carte « Votre conseiller ». L’espace reste aux couleurs de 1vest.',
  'partner.brand.preview.card.title': 'Conseiller en gestion de patrimoine',
  'partner.brand.preview.card.title.city': 'Conseiller en gestion de patrimoine, {{city}}',
  'partner.brand.preview.card.title.f': 'Conseillère en gestion de patrimoine',
  'partner.brand.preview.card.title.city.f': 'Conseillère en gestion de patrimoine, {{city}}',
  'partner.brand.preview.card.mail': 'Écrire',
  'partner.brand.preview.card.call': 'Appeler',
  'partner.brand.preview.card.meet': 'Prendre rendez-vous',
  'partner.brand.preview.example':
    'Exemple avec la carte de {{name}}. Chaque conseiller y garde ses propres coordonnées.',
  'partner.brand.cancel': 'Annuler',
  'partner.brand.save': 'Enregistrer',
  'partner.brand.saved': 'Personnalisation enregistrée.',
  'partner.brand.save_failed': 'La personnalisation n’a pas pu être enregistrée. Réessayez.',
  // « Relire le site » (D2 v165 « Votre site »; v201 « PAR-61 · États » 6, 9 and 10).
  'partner.brand.site.title': 'Votre site',
  'partner.brand.site.lead':
    'Votre espace a été préparé avec le logo et la couleur de votre site. Changez ce que vous voulez : l’aperçu suit.',
  'partner.brand.site.url': 'Adresse de votre site',
  'partner.brand.site.help': 'Reprise de la fiche du cabinet.',
  'partner.brand.site.help.typed':
    'Utilisée seulement pour relire le site. L’adresse de la fiche du cabinet se change dans',
  'partner.brand.site.help.link': 'Le cabinet',
  'partner.brand.site.help.end': '.',
  'partner.brand.site.read': 'Relire le site',
  'partner.brand.site.reading': ', lecture en cours',
  'partner.brand.site.done':
    'Site relu. Le logo et la couleur trouvés s’affichent ; rien n’est enregistré avant « Enregistrer ».',
  'partner.brand.site.unreadable.title': 'Nous n’avons pas pu lire ce site.',
  'partner.brand.site.unreadable':
    'Votre logo et votre couleur ne changent pas. Vérifiez l’adresse ou déposez votre logo.',
  'partner.brand.site.invalid': 'Saisissez l’adresse d’un site, par exemple www.votre-cabinet.fr.',
  // « PAR-61 · États » 5: on the head's home while the space keeps what the site gave.
  'partner.brand.prepared': 'Votre espace a été préparé avec le logo et la couleur de votre site.',
  'partner.brand.prepared.link': 'Voir ou changer',
} as const

export const partnerBrandEn: Record<keyof typeof partnerBrandFr, string> = {
  'partner.brand.lead':
    'Your firm appears beside 1vest in three places, shown in the preview. The rest of the interface keeps 1vest’s colours.',
  'partner.brand.logo.title': 'Firm logo',
  'partner.brand.logo.site': 'Taken from your site',
  'partner.brand.logo.kind.image/svg+xml': 'vector file (SVG)',
  'partner.brand.logo.kind.image/png': 'image (PNG)',
  'partner.brand.logo.kind.image/jpeg': 'image (JPEG)',
  'partner.brand.logo.remove': 'Remove the logo',
  'partner.brand.logo.drop': 'Drop a new logo here',
  'partner.brand.logo.hint': 'Vector file (SVG) or image (PNG, JPEG)',
  'partner.brand.logo.note':
    'The logo shows after 1vest’s, separated by a rule, at the same height or smaller. It is never recoloured.',
  'partner.brand.logo.refused': 'File refused: a logo must be an SVG, PNG or JPEG file.',
  'partner.brand.logo.too_large': 'File refused: it weighs {{size}} KB, 256 KB at most.',
  'partner.brand.color.title': 'Firm colour',
  'partner.brand.color.reset': 'Back to the default colour',
  'partner.brand.color.note':
    'This colour tints two places only: the band of the “Your adviser” card your clients see, and the rule of the same block on the cover of your meeting packs. It always stays readable: if needed, we adjust it slightly.',
  'partner.brand.preview.title': 'Preview before saving',
  'partner.brand.preview.count': '3 places',
  'partner.brand.preview.head': '1. Header of the partner space, for you and your advisers',
  'partner.brand.preview.app': 'Partner space',
  'partner.brand.preview.doc': '2. Documents shared with a client, such as the meeting pack',
  'partner.brand.preview.doc.label': 'Preview of a shared document',
  'partner.brand.preview.doc.title': 'Meeting pack',
  'partner.brand.preview.doc.by': 'Prepared by your adviser',
  'partner.brand.preview.doc.foot':
    'Document prepared by your adviser with data provided by 1vest.',
  'partner.brand.preview.card':
    '3. Your clients’ space: the “Your adviser” card. The space keeps 1vest’s colours.',
  'partner.brand.preview.card.title': 'Wealth management adviser',
  'partner.brand.preview.card.title.city': 'Wealth management adviser, {{city}}',
  'partner.brand.preview.card.title.f': 'Wealth management adviser',
  'partner.brand.preview.card.title.city.f': 'Wealth management adviser, {{city}}',
  'partner.brand.preview.card.mail': 'Write',
  'partner.brand.preview.card.call': 'Call',
  'partner.brand.preview.card.meet': 'Book a meeting',
  'partner.brand.preview.example':
    'Example with the card of {{name}}. Each adviser keeps their own contact details there.',
  'partner.brand.cancel': 'Cancel',
  'partner.brand.save': 'Save',
  'partner.brand.saved': 'Branding saved.',
  'partner.brand.save_failed': 'The branding could not be saved. Try again.',
  'partner.brand.prepared': 'Your space was prepared with the logo and colour of your site.',
  'partner.brand.site.title': 'Your site',
  'partner.brand.site.lead':
    'Your space was prepared with your site’s logo and colour. Change whatever you like: the preview follows.',
  'partner.brand.site.url': 'Your site’s address',
  'partner.brand.site.help': 'Taken from the firm’s record.',
  'partner.brand.site.help.typed':
    'Used only to read the site again. The firm record’s address is changed in',
  'partner.brand.site.help.link': 'The firm',
  'partner.brand.site.help.end': '.',
  'partner.brand.site.read': 'Read the site again',
  'partner.brand.site.reading': ', reading',
  'partner.brand.site.done':
    'Site read. The logo and colour found are shown; nothing is saved before “Save”.',
  'partner.brand.site.unreadable.title': 'We could not read this site.',
  'partner.brand.site.unreadable':
    'Your logo and colour do not change. Check the address or upload your logo.',
  'partner.brand.site.invalid': 'Enter a site’s address, for example www.your-firm.com.',
  'partner.brand.prepared.link': 'See or change',
}

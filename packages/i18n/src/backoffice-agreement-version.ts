// Texts of BO-51 « Enregistrer une nouvelle version » and « Première convention » (D3 v176
// `BO-51-nouvelle-version`, `BO-51-version-enregistree`; D3 v187 `BO-51-nouvelle-version-etats`,
// `-390`, `BO-51-premiere-convention`, `-enregistree`; #572 step 3c, #798). English beside every
// French text.
export const backofficeAgreementVersionFr = {
  'bo.firm.version.new': 'Enregistrer une nouvelle version',
  'bo.firm.version.title': 'Nouvelle version de la convention',
  'bo.firm.version.title.short': 'Nouvelle version',
  'bo.firm.version.sub':
    '{{firm}}, version {{version}}. La version {{previous}} reste en vigueur jusqu’à la date d’effet.',
  'bo.firm.version.first.title': 'Première convention',
  'bo.firm.version.first.sub':
    '{{firm}}, version {{version}}. Aucune part ne lui est ouverte avant la date d’effet.',
  'bo.firm.version.unavailable':
    'La version en vigueur de la convention ne s’affiche pas. Rien n’a été enregistré.',
  'bo.firm.version.submit': 'Enregistrer la version {{version}}',
  'bo.firm.version.first.submit': 'Enregistrer la convention',
  // 1. La convention signée
  'bo.firm.version.signed.title': '1. La convention signée',
  'bo.firm.version.drop': 'Glissez la convention signée ici',
  'bo.firm.version.drop.over': 'Déposez la convention ici',
  'bo.firm.version.drop.hint':
    'PDF, 20 Mo au plus. La lecture automatique propose ensuite les dates et les taux de l’annexe.',
  'bo.firm.version.file.pages': 'PDF, {{n}} pages, déposé par vous',
  'bo.firm.version.file.dropped': 'PDF, déposé par vous',
  'bo.firm.version.file.label': 'Convention signée',
  'bo.firm.version.file.view': 'Voir',
  'bo.firm.version.file.view.label': 'Voir {{name}}',
  'bo.firm.version.file.replace': 'Remplacer',
  'bo.firm.version.file.sending': 'Envoi : {{done}} sur {{total}}',
  'bo.firm.version.file.progress': 'Envoi du fichier',
  'bo.firm.version.file.cancel': 'Annuler l’envoi',
  'bo.firm.version.file.reading': 'Lecture de la convention…',
  'bo.firm.version.file.other': 'Choisir un autre fichier',
  'bo.firm.version.file.not_pdf':
    'Ce fichier n’est pas un PDF. Déposez la convention signée, en PDF.',
  'bo.firm.version.file.too_big': 'Ce fichier fait {{size}} : 20 Mo au plus.',
  'bo.firm.version.file.locked':
    'Ce fichier ne s’ouvre pas : déposez une version sans mot de passe.',
  'bo.firm.version.file.cap':
    'Le nombre de dépôts du jour est atteint. Vous pourrez déposer la convention demain.',
  'bo.firm.version.file.content':
    'Ce fichier n’est pas un PDF lisible. Déposez la convention signée, en PDF.',
  'bo.firm.version.file.failed': 'Le dépôt n’a pas abouti. Réessayez.',
  'bo.firm.version.mb': '{{n}} Mo',
  // The reading
  'bo.firm.version.read.title': 'Lecture automatique : {{filled}} remplis',
  'bo.firm.version.read.dates.one': '{{n}} date',
  'bo.firm.version.read.dates.many': '{{n}} dates',
  'bo.firm.version.read.terms.one': '{{n}} terme',
  'bo.firm.version.read.terms.many': '{{n}} termes',
  'bo.firm.version.read.parts.one': '{{n}} part',
  'bo.firm.version.read.parts.many': '{{n}} parts',
  'bo.firm.version.read.rates.one': '{{n}} taux',
  'bo.firm.version.read.rates.many': '{{n}} taux',
  'bo.firm.version.read.src': 'À vérifier sur la convention avant d’enregistrer.',
  'bo.firm.version.read.src.same':
    'À vérifier sur la convention avant d’enregistrer. La version {{version}} s’enregistre quand même, avec son document.',
  'bo.firm.version.where.signed': 'signature page {{page}}',
  'bo.firm.version.where.starts': 'date d’effet à l’article {{article}}',
  'bo.firm.version.where.terms': 'termes aux articles {{from}} à {{to}}',
  'bo.firm.version.where.term': 'termes à l’article {{article}}',
  'bo.firm.version.where.annex': 'taux de l’annexe page {{page}}',
  'bo.firm.version.where.parts': 'parts et taux de l’annexe page {{page}}',
  'bo.firm.version.change.none': 'Aucun taux ne change par rapport à la version {{previous}}.',
  'bo.firm.version.change.one': 'Un seul taux change : {{change}}.',
  'bo.firm.version.change.many': '{{n}} taux changent :',
  'bo.firm.version.change.retro': 'la rétrocession {{of}} passe de {{from}} à {{to}}',
  'bo.firm.version.change.entry':
    'le plafond des droits d’entrée {{of}} passe de {{from}} à {{to}}',
  'bo.firm.version.change.line.retro': '{{fund}}, rétrocession : de {{from}} à {{to}}',
  'bo.firm.version.change.line.entry': '{{fund}}, droits d’entrée : de {{from}} à {{to}}',
  'bo.firm.version.unread.title': 'La lecture automatique est indisponible pour le moment',
  'bo.firm.version.unread.text':
    'La convention est gardée. Saisissez les dates et les taux en la regardant : rien n’attend la lecture.',
  'bo.firm.version.readcap.title': 'Plafond quotidien des lectures automatiques atteint',
  'bo.firm.version.readcap.text':
    'Votre compte a fait les {{n}} lectures automatiques permises par jour dans cette démonstration. Elles reprennent demain. La convention est gardée : saisissez les dates et les taux en la regardant.',
  'bo.firm.version.notread.title': 'La lecture automatique n’a rien pu lire',
  'bo.firm.version.notread.text':
    'La convention est gardée. Saisissez les dates et les taux en la regardant : « Voir » l’ouvre en grand.',
  // The two days
  'bo.firm.version.signed': 'Signée le',
  'bo.firm.version.starts': 'En vigueur le',
  'bo.firm.version.signed.read': 'Lue page {{page}}.',
  'bo.firm.version.starts.read': 'Lue article {{article}}.',
  'bo.firm.version.day.read.page': 'Lue page {{page}} : {{value}}',
  'bo.firm.version.day.read.article': 'Lue article {{article}} : {{value}}',
  'bo.firm.version.starts.stops': 'La version {{version}} s’arrête le {{date}}.',
  // 2. Termes de la convention (a first agreement)
  'bo.firm.version.terms.title': '2. Termes de la convention',
  'bo.firm.version.terms.choose': 'Choisir',
  'bo.firm.version.terms.invoicing.self_billing': 'Facture établie par 1vest au nom du cabinet',
  'bo.firm.version.terms.invoicing.firm_invoice': 'Facture établie par le cabinet',
  'bo.firm.version.terms.read.m': 'Lu article {{article}}.',
  'bo.firm.version.terms.read.f': 'Lue article {{article}}.',
  'bo.firm.version.terms.read.value': 'Lu article {{article}} : {{value}}',
  'bo.firm.version.terms.minimum.help': 'En dessous, le montant est reporté au relevé suivant.',
  'bo.firm.version.terms.invoicing.help.self_billing': 'Le cabinet la valide, ou dépose la sienne.',
  'bo.firm.version.terms.invoicing.help.firm_invoice':
    'Le cabinet la dépose à chaque relevé ; 1vest la contrôle avant de l’approuver.',
  'bo.firm.version.terms.paid.rule': 'Règle de la plateforme : elle ne se choisit pas.',
  // 2. Taux par part, 3. Parts ouvertes et taux
  'bo.firm.version.rates.title': '2. Taux par part',
  'bo.firm.version.rates.read':
    'Lus dans l’annexe de la convention, page {{page}}. Chaque taux est contrôlé contre le maximum du règlement du fonds. Taux d’exemple.',
  'bo.firm.version.rates.read.short':
    'Lus dans l’annexe, page {{page}}. Chaque taux est contrôlé contre le maximum du règlement du fonds. Taux d’exemple.',
  'bo.firm.version.rates.text':
    'Repris de la version {{previous}}, à corriger d’après la convention signée. Taux d’exemple.',
  'bo.firm.version.rates.caption': 'Taux par part de la version {{version}}',
  'bo.firm.version.parts.title': '3. Parts ouvertes et taux',
  'bo.firm.version.parts.read':
    'Lus dans l’annexe, page {{page}}. Chaque taux est contrôlé contre le maximum du règlement du fonds ou le plafond publié de la part. Taux d’exemple.',
  'bo.firm.version.parts.text':
    'Chaque taux est contrôlé contre le maximum du règlement du fonds ou le plafond publié de la part. Taux d’exemple.',
  'bo.firm.version.parts.caption': 'Parts ouvertes et taux de la version {{version}}',
  'bo.firm.version.parts.empty': 'Aucune part. Ajoutez les parts de l’annexe de la convention.',
  'bo.firm.version.parts.add': 'Ajouter une part',
  'bo.firm.version.parts.menu': 'Parts ouvertes à la souscription',
  'bo.firm.version.parts.class': '{{fund}}, part {{code}}',
  'bo.firm.version.parts.offered':
    'Seules les parts ouvertes à la souscription se proposent. Un fonds fermé n’entre pas dans une première convention : le cabinet n’y détient rien.',
  'bo.firm.version.col.entry': 'Droits d’entrée, plafond',
  'bo.firm.version.col.retro': 'Rétrocession, en % des frais de gestion',
  'bo.firm.version.col.retro.short': 'Rétrocession',
  'bo.firm.version.col.entry.short': 'Droits d’entrée',
  'bo.firm.version.class.fee': '{{part}}. Frais de gestion : {{fee}}',
  'bo.firm.version.entry.label': 'Plafond des droits d’entrée, {{fund}}, en %',
  'bo.firm.version.entry.published': 'Publié : {{max}} au plus',
  'bo.firm.version.retro.label': 'Rétrocession, {{fund}}, en % des frais de gestion',
  'bo.firm.version.retro.label.nav': 'Rétrocession, {{fund}}, en % de l’actif net',
  'bo.firm.version.max.article': 'Maximum {{max}}, article {{article}}',
  'bo.firm.version.max.pure': 'Maximum {{max}}, nominatif pur',
  'bo.firm.version.max.rules': 'Maximum {{max}}, règlement du fonds',
  'bo.firm.version.was': 'Était {{rate}} en version {{version}}',
  'bo.firm.version.kept': 'Repris de la version {{version}}',
  'bo.firm.version.rate.read': 'Lu page {{page}}.',
  'bo.firm.version.rate.read.annex': 'Lu annexe, page {{page}}.',
  'bo.firm.version.rate.read.value': 'Lu page {{page}} : {{value}}',
  'bo.firm.version.note':
    'Les termes lus dans la convention (fréquence des relevés, montant minimal, facturation) sont ceux de la version {{previous}}. Les relevés déjà émis gardent leur taux ; chaque jour compte au taux de la version en vigueur ce jour-là. Le cabinet retrouve la version {{version}} dans ses documents.',
  'bo.firm.version.first.note':
    'Le cabinet retrouve la version {{version}} dans ses documents. Ses conseillers commencent une souscription à partir du {{date}}, sur les parts ouvertes ici.',
  'bo.firm.version.first.note.undated':
    'Le cabinet retrouve la version {{version}} dans ses documents. Ses conseillers commencent une souscription à partir de la date d’effet, sur les parts ouvertes ici.',
  // The tab « Convention et taux » without an agreement, or before its first day (D3 v187).
  'bo.firm.version.page.none.title': 'Aucune convention de distribution',
  'bo.firm.version.page.none.text':
    'Ce cabinet n’a pas encore de convention signée : aucune part ne lui est ouverte et il ne peut commencer aucune souscription. Enregistrez la première version quand il l’a signée.',
  'bo.firm.version.page.none.note':
    'Ni taux, ni versions, ni termes tant qu’aucune version n’est enregistrée.',
  'bo.firm.record.none': 'Aucun',
  'bo.firm.version.page.upcoming.title': 'Convention en vigueur le {{date}}',
  'bo.firm.version.page.upcoming.text':
    'Jusque-là, aucune part n’est ouverte au cabinet : ses conseillers ne peuvent commencer aucune souscription.',
  'bo.firm.version.page.upcoming.rates':
    'Version {{version}}, en vigueur le {{date}}. Chaque taux est contrôlé contre le maximum du règlement du fonds. Taux d’exemple.',
  'bo.firm.version.page.upcoming.classes': 'À partir du {{date}} : {{classes}}',
  // Saved
  'bo.firm.version.saved.title': 'Version {{version}} enregistrée',
  'bo.firm.version.saved.text': 'En vigueur le {{date}}, à la suite de la version {{previous}}.',
  'bo.firm.version.saved.first':
    'En vigueur le {{date}} : jusque-là, aucune part n’est ouverte au cabinet.',
  'bo.firm.version.saved.first.started': 'En vigueur depuis le {{date}}.',
  // Refusals: the summary above the drawer, and each under its field.
  'bo.firm.version.summary.one': '1 champ à corriger',
  'bo.firm.version.summary.many': '{{n}} champs à corriger',
  'bo.firm.version.field.key': 'La convention signée',
  'bo.firm.version.field.entry': 'Droits d’entrée, {{fund}}',
  'bo.firm.version.field.retro': 'Rétrocession, {{fund}}',
  'bo.firm.version.field.parts': 'Parts ouvertes et taux',
  'bo.firm.version.error.file_missing':
    'Déposez la convention signée : une version ne s’enregistre pas sans elle.',
  'bo.firm.version.error.signed.required': 'Saisissez la date de signature, lue sur la convention.',
  'bo.firm.version.error.starts.required': 'Saisissez la date d’effet, lue sur la convention.',
  'bo.firm.version.error.not_a_day':
    'Cette date n’existe pas. Saisissez-la sous la forme 01/01/2027.',
  'bo.firm.version.error.in_future': 'La date de signature ne peut pas être après aujourd’hui.',
  'bo.firm.version.error.not_after_version':
    'La version {{previous}} est en vigueur depuis le {{date}} : la version {{version}} prend effet après cette date.',
  'bo.firm.version.error.after_agreement_end':
    'La convention prend fin le {{date}} : une date d’effet après serait un renouvellement.',
  'bo.firm.version.error.retro_nan': 'Saisissez un nombre, par exemple 48 ou 47,5.',
  'bo.firm.version.error.entry_empty':
    'Saisissez le plafond, par exemple {{example}}. 0,00 si la convention n’en prévoit pas.',
  'bo.firm.version.error.entry_nan': 'Saisissez un nombre, par exemple {{example}}.',
  'bo.firm.version.error.retro_above':
    'Au plus {{max}}, le maximum du règlement du fonds. Un taux au-dessus ne s’enregistre pas.',
  'bo.firm.version.error.entry_above': 'Au plus {{max}}, le plafond publié de la part.',
  'bo.firm.version.error.terms.model':
    'Choisissez le modèle de rémunération, lu sur la convention.',
  'bo.firm.version.error.terms.frequency':
    'Choisissez la fréquence des relevés, lue sur la convention.',
  'bo.firm.version.error.terms.invoicing': 'Choisissez la facturation, lue sur la convention.',
  'bo.firm.version.error.terms.minimumAmount':
    'Saisissez un montant en euros, par exemple 50,00, ou laissez vide s’il n’y en a pas.',
  'bo.firm.version.error.parts': 'Ajoutez au moins une part de l’annexe de la convention.',
  'bo.firm.version.error.closed_fund':
    'Le fonds est fermé à la souscription : pas de droits d’entrée.',
  'bo.firm.version.error.none_in_agreement':
    'La convention ne prévoit pas de rétrocession sur cette part.',
  'bo.firm.version.error.no_rule': 'Le règlement du fonds ne fixe pas de maximum pour cette part.',
  'bo.firm.version.error.not_in_agreement': 'Cette part n’est pas dans la convention.',
  'bo.firm.version.error.already_filed':
    'Ce fichier est déjà classé. Déposez la convention à nouveau.',
  'bo.firm.version.error.not_this_firms':
    'Ce fichier n’est pas celui de ce cabinet. Déposez-le à nouveau.',
  'bo.firm.version.error.nothing_uploaded': 'Le fichier n’est pas arrivé. Déposez-le à nouveau.',
  'bo.firm.version.error.invalid': 'Cette valeur ne s’enregistre pas.',
  'bo.firm.version.error.conflict.rates_only':
    'Ce cabinet a des taux sans convention signée : une convention ne s’enregistre pas ici.',
  'bo.firm.version.error.conflict.ended': 'La convention est échue : aucune version ne la suit.',
  'bo.firm.version.error.conflict.no_rates': 'La version en vigueur n’a aucun taux à reprendre.',
  'bo.firm.version.error.conflict.suspended':
    'La convention est suspendue : une nouvelle version ne s’enregistre pas.',
  'bo.firm.version.error.conflict.other':
    'La convention a changé entre-temps. Fermez le volet et rouvrez-le.',
  'bo.firm.version.error.daily_cap': 'Le nombre d’actions du jour est atteint. Réessayez demain.',
  'bo.firm.version.error.forbidden': 'Votre rôle ne permet pas d’enregistrer une version.',
  'bo.firm.version.error.failed': 'L’enregistrement n’a pas abouti. Réessayez.',
}

export const backofficeAgreementVersionEn: Record<
  keyof typeof backofficeAgreementVersionFr,
  string
> = {
  'bo.firm.version.new': 'Record a new version',
  'bo.firm.version.title': 'New version of the agreement',
  'bo.firm.version.title.short': 'New version',
  'bo.firm.version.sub':
    '{{firm}}, version {{version}}. Version {{previous}} stays in force until the effective date.',
  'bo.firm.version.first.title': 'First agreement',
  'bo.firm.version.first.sub':
    '{{firm}}, version {{version}}. No share class is open to it before the effective date.',
  'bo.firm.version.unavailable':
    'The agreement’s version in force cannot be shown. Nothing was saved.',
  'bo.firm.version.submit': 'Save version {{version}}',
  'bo.firm.version.first.submit': 'Save the agreement',
  'bo.firm.version.signed.title': '1. The signed agreement',
  'bo.firm.version.drop': 'Drag the signed agreement here',
  'bo.firm.version.drop.over': 'Drop the agreement here',
  'bo.firm.version.drop.hint':
    'PDF, 20 MB at most. The automatic reading then proposes the dates and the annex’s rates.',
  'bo.firm.version.file.pages': 'PDF, {{n}} pages, dropped by you',
  'bo.firm.version.file.dropped': 'PDF, dropped by you',
  'bo.firm.version.file.label': 'Signed agreement',
  'bo.firm.version.file.view': 'View',
  'bo.firm.version.file.view.label': 'View {{name}}',
  'bo.firm.version.file.replace': 'Replace',
  'bo.firm.version.file.sending': 'Sending: {{done}} of {{total}}',
  'bo.firm.version.file.progress': 'Sending the file',
  'bo.firm.version.file.cancel': 'Cancel the upload',
  'bo.firm.version.file.reading': 'Reading the agreement…',
  'bo.firm.version.file.other': 'Choose another file',
  'bo.firm.version.file.not_pdf': 'This file is not a PDF. Drop the signed agreement, as a PDF.',
  'bo.firm.version.file.too_big': 'This file is {{size}}: 20 MB at most.',
  'bo.firm.version.file.locked': 'This file does not open: drop a version without a password.',
  'bo.firm.version.file.cap':
    'Today’s number of uploads is reached. You can drop the agreement tomorrow.',
  'bo.firm.version.file.content':
    'This file is not a readable PDF. Drop the signed agreement, as a PDF.',
  'bo.firm.version.file.failed': 'The upload did not go through. Try again.',
  'bo.firm.version.mb': '{{n}} MB',
  'bo.firm.version.read.title': 'Automatic reading: {{filled}} filled in',
  'bo.firm.version.read.dates.one': '{{n}} date',
  'bo.firm.version.read.dates.many': '{{n}} dates',
  'bo.firm.version.read.terms.one': '{{n}} term',
  'bo.firm.version.read.terms.many': '{{n}} terms',
  'bo.firm.version.read.parts.one': '{{n}} share class',
  'bo.firm.version.read.parts.many': '{{n}} share classes',
  'bo.firm.version.read.rates.one': '{{n}} rate',
  'bo.firm.version.read.rates.many': '{{n}} rates',
  'bo.firm.version.read.src': 'To check against the agreement before saving.',
  'bo.firm.version.read.src.same':
    'To check against the agreement before saving. Version {{version}} is saved all the same, with its document.',
  'bo.firm.version.where.signed': 'signature on page {{page}}',
  'bo.firm.version.where.starts': 'effective date in article {{article}}',
  'bo.firm.version.where.terms': 'terms in articles {{from}} to {{to}}',
  'bo.firm.version.where.term': 'terms in article {{article}}',
  'bo.firm.version.where.annex': 'rates of the annex on page {{page}}',
  'bo.firm.version.where.parts': 'share classes and rates of the annex on page {{page}}',
  'bo.firm.version.change.none': 'No rate changes from version {{previous}}.',
  'bo.firm.version.change.one': 'Only one rate changes: {{change}}.',
  'bo.firm.version.change.many': '{{n}} rates change:',
  'bo.firm.version.change.retro': 'the retrocession on {{fund}} goes from {{from}} to {{to}}',
  'bo.firm.version.change.entry': 'the entry fee cap on {{fund}} goes from {{from}} to {{to}}',
  'bo.firm.version.change.line.retro': '{{fund}}, retrocession: from {{from}} to {{to}}',
  'bo.firm.version.change.line.entry': '{{fund}}, entry fee: from {{from}} to {{to}}',
  'bo.firm.version.unread.title': 'The automatic reading is unavailable for now',
  'bo.firm.version.unread.text':
    'The agreement is kept. Type the dates and the rates while looking at it: nothing waits for the reading.',
  'bo.firm.version.readcap.title': 'Daily limit of automatic readings reached',
  'bo.firm.version.readcap.text':
    'Your account has made the {{n}} automatic readings allowed per day in this demonstration. They resume tomorrow. The agreement is kept: type the dates and the rates while looking at it.',
  'bo.firm.version.notread.title': 'The automatic reading could not read anything',
  'bo.firm.version.notread.text':
    'The agreement is kept. Type the dates and the rates while looking at it: “View” opens it in full.',
  'bo.firm.version.signed': 'Signed on',
  'bo.firm.version.starts': 'In force from',
  'bo.firm.version.signed.read': 'Read on page {{page}}.',
  'bo.firm.version.starts.read': 'Read in article {{article}}.',
  'bo.firm.version.day.read.page': 'Read on page {{page}}: {{value}}',
  'bo.firm.version.day.read.article': 'Read in article {{article}}: {{value}}',
  'bo.firm.version.starts.stops': 'Version {{version}} ends on {{date}}.',
  'bo.firm.version.terms.title': '2. Terms of the agreement',
  'bo.firm.version.terms.choose': 'Choose',
  'bo.firm.version.terms.invoicing.self_billing': 'Invoice drawn up by 1vest in the firm’s name',
  'bo.firm.version.terms.invoicing.firm_invoice': 'Invoice drawn up by the firm',
  'bo.firm.version.terms.read.m': 'Read in article {{article}}.',
  'bo.firm.version.terms.read.f': 'Read in article {{article}}.',
  'bo.firm.version.terms.read.value': 'Read in article {{article}}: {{value}}',
  'bo.firm.version.terms.minimum.help': 'Below it, the amount is carried to the next statement.',
  'bo.firm.version.terms.invoicing.help.self_billing':
    'The firm approves it, or drops its own instead.',
  'bo.firm.version.terms.invoicing.help.firm_invoice':
    'The firm drops it with each statement; 1vest checks it before approving it.',
  'bo.firm.version.terms.paid.rule': 'A rule of the platform: it is not chosen.',
  'bo.firm.version.rates.title': '2. Rates per share class',
  'bo.firm.version.rates.read':
    'Read in the agreement’s annex, page {{page}}. Each rate is checked against the maximum of the fund rules. Example rates.',
  'bo.firm.version.rates.read.short':
    'Read in the annex, page {{page}}. Each rate is checked against the maximum of the fund rules. Example rates.',
  'bo.firm.version.rates.text':
    'Carried over from version {{previous}}, to correct from the signed agreement. Example rates.',
  'bo.firm.version.rates.caption': 'Rates per share class of version {{version}}',
  'bo.firm.version.parts.title': '3. Open share classes and rates',
  'bo.firm.version.parts.read':
    'Read in the annex, page {{page}}. Each rate is checked against the maximum of the fund rules or the share class’s published cap. Example rates.',
  'bo.firm.version.parts.text':
    'Each rate is checked against the maximum of the fund rules or the share class’s published cap. Example rates.',
  'bo.firm.version.parts.caption': 'Open share classes and rates of version {{version}}',
  'bo.firm.version.parts.empty': 'No share class. Add the share classes of the agreement’s annex.',
  'bo.firm.version.parts.add': 'Add a share class',
  'bo.firm.version.parts.menu': 'Share classes open to subscription',
  'bo.firm.version.parts.class': '{{fund}}, class {{code}}',
  'bo.firm.version.parts.offered':
    'Only share classes open to subscription are offered. A closed fund does not enter a first agreement: the firm holds nothing in it.',
  'bo.firm.version.col.entry': 'Entry fee, cap',
  'bo.firm.version.col.retro': 'Retrocession, as % of the management fee',
  'bo.firm.version.col.retro.short': 'Retrocession',
  'bo.firm.version.col.entry.short': 'Entry fee',
  'bo.firm.version.class.fee': '{{part}}. Management fee: {{fee}}',
  'bo.firm.version.entry.label': 'Entry fee cap, {{fund}}, in %',
  'bo.firm.version.entry.published': 'Published: {{max}} at most',
  'bo.firm.version.retro.label': 'Retrocession, {{fund}}, as % of the management fee',
  'bo.firm.version.retro.label.nav': 'Retrocession, {{fund}}, as % of net assets',
  'bo.firm.version.max.article': 'Maximum {{max}}, article {{article}}',
  'bo.firm.version.max.pure': 'Maximum {{max}}, pure registered',
  'bo.firm.version.max.rules': 'Maximum {{max}}, fund rules',
  'bo.firm.version.was': 'Was {{rate}} in version {{version}}',
  'bo.firm.version.kept': 'Carried over from version {{version}}',
  'bo.firm.version.rate.read': 'Read on page {{page}}.',
  'bo.firm.version.rate.read.annex': 'Read in the annex, page {{page}}.',
  'bo.firm.version.rate.read.value': 'Read on page {{page}}: {{value}}',
  'bo.firm.version.note':
    'The terms read in the agreement (statement frequency, minimum amount, invoicing) are those of version {{previous}}. Statements already issued keep their rate; each day counts at the rate of the version in force that day. The firm finds version {{version}} in its documents.',
  'bo.firm.version.first.note':
    'The firm finds version {{version}} in its documents. Its advisers start a subscription from {{date}}, on the share classes opened here.',
  'bo.firm.version.first.note.undated':
    'The firm finds version {{version}} in its documents. Its advisers start a subscription from the effective date, on the share classes opened here.',
  'bo.firm.version.page.none.title': 'No distribution agreement',
  'bo.firm.version.page.none.text':
    'This firm has no signed agreement yet: no share class is open to it and it cannot start any subscription. Record the first version once it has signed it.',
  'bo.firm.version.page.none.note': 'No rates, versions or terms until a version is recorded.',
  'bo.firm.record.none': 'None',
  'bo.firm.version.page.upcoming.title': 'Agreement in force from {{date}}',
  'bo.firm.version.page.upcoming.text':
    'Until then, no share class is open to the firm: its advisers cannot start any subscription.',
  'bo.firm.version.page.upcoming.rates':
    'Version {{version}}, in force from {{date}}. Each rate is checked against the maximum of the fund rules. Example rates.',
  'bo.firm.version.page.upcoming.classes': 'From {{date}}: {{classes}}',
  'bo.firm.version.saved.title': 'Version {{version}} saved',
  'bo.firm.version.saved.text': 'In force from {{date}}, following version {{previous}}.',
  'bo.firm.version.saved.first':
    'In force from {{date}}: until then, no share class is open to the firm.',
  'bo.firm.version.saved.first.started': 'In force since {{date}}.',
  'bo.firm.version.summary.one': '1 field to correct',
  'bo.firm.version.summary.many': '{{n}} fields to correct',
  'bo.firm.version.field.key': 'The signed agreement',
  'bo.firm.version.field.entry': 'Entry fee, {{fund}}',
  'bo.firm.version.field.retro': 'Retrocession, {{fund}}',
  'bo.firm.version.field.parts': 'Open share classes and rates',
  'bo.firm.version.error.file_missing':
    'Drop the signed agreement: a version is not saved without it.',
  'bo.firm.version.error.signed.required': 'Type the signature date, read in the agreement.',
  'bo.firm.version.error.starts.required': 'Type the effective date, read in the agreement.',
  'bo.firm.version.error.not_a_day': 'This date does not exist. Type it as 01/01/2027.',
  'bo.firm.version.error.in_future': 'The signature date cannot be after today.',
  'bo.firm.version.error.not_after_version':
    'Version {{previous}} has been in force since {{date}}: version {{version}} takes effect after that date.',
  'bo.firm.version.error.after_agreement_end':
    'The agreement ends on {{date}}: an effective date after it would be a renewal.',
  'bo.firm.version.error.retro_nan': 'Type a number, for example 48 or 47.5.',
  'bo.firm.version.error.entry_empty':
    'Type the cap, for example {{example}}. 0.00 if the agreement provides none.',
  'bo.firm.version.error.entry_nan': 'Type a number, for example {{example}}.',
  'bo.firm.version.error.retro_above':
    'At most {{max}}, the maximum of the fund rules. A rate above it is not saved.',
  'bo.firm.version.error.entry_above': 'At most {{max}}, the share class’s published cap.',
  'bo.firm.version.error.terms.model': 'Choose the remuneration model, read in the agreement.',
  'bo.firm.version.error.terms.frequency': 'Choose the statement frequency, read in the agreement.',
  'bo.firm.version.error.terms.invoicing': 'Choose the invoicing, read in the agreement.',
  'bo.firm.version.error.terms.minimumAmount':
    'Type an amount in euros, for example 50.00, or leave it empty if there is none.',
  'bo.firm.version.error.parts': 'Add at least one share class of the agreement’s annex.',
  'bo.firm.version.error.closed_fund': 'The fund is closed to subscription: no entry fee.',
  'bo.firm.version.error.none_in_agreement':
    'The agreement provides no retrocession on this share class.',
  'bo.firm.version.error.no_rule': 'The fund rules set no maximum for this share class.',
  'bo.firm.version.error.not_in_agreement': 'This share class is not in the agreement.',
  'bo.firm.version.error.already_filed': 'This file is already filed. Drop the agreement again.',
  'bo.firm.version.error.not_this_firms': 'This file is not this firm’s. Drop it again.',
  'bo.firm.version.error.nothing_uploaded': 'The file did not arrive. Drop it again.',
  'bo.firm.version.error.invalid': 'This value cannot be saved.',
  'bo.firm.version.error.conflict.rates_only':
    'This firm has rates without a signed agreement: an agreement is not saved here.',
  'bo.firm.version.error.conflict.ended': 'The agreement has ended: no version follows it.',
  'bo.firm.version.error.conflict.no_rates': 'The version in force has no rate to carry over.',
  'bo.firm.version.error.conflict.suspended':
    'The agreement is suspended: a new version cannot be saved.',
  'bo.firm.version.error.conflict.other':
    'The agreement changed in the meantime. Close the panel and open it again.',
  'bo.firm.version.error.daily_cap': 'Today’s number of actions is reached. Try again tomorrow.',
  'bo.firm.version.error.forbidden': 'Your role does not allow saving a version.',
  'bo.firm.version.error.failed': 'Saving did not go through. Try again.',
}

/**
 * BO-94 « Paramètres », family « Conformité », its second part (D3 v189 `BO-94-motif`,
 * `-validite`, `-partageable`, v190 states 2 to 4; #574): the texts of a piece's refusal, the
 * validity of the pieces, the shareable reasons of a refused file.
 */
export const refusalParamsFr = {
  'bo.params.re.reasons': 'Motifs de refus d’une pièce',
  'bo.params.re.reasons.sub': 'Chaque motif a son texte pour le client. Textes d’exemple.',
  'bo.params.re.reason': 'Motif',
  'bo.params.re.text': 'Texte pour le client',
  'bo.params.re.other': 'Texte saisi par la conformité à chaque refus',
  'bo.params.re.reason.title': 'Modifier un motif de refus',
  'bo.params.re.reason.fixed':
    'L’intitulé ne change pas : la lecture automatique et le journal le citent.',
  'bo.params.re.fr': 'Texte pour le client, en français',
  'bo.params.re.fr.help': 'Le client le lit dans son espace en français. 300 caractères au plus.',
  'bo.params.re.en': 'Texte pour le client, en anglais',
  'bo.params.re.en.help': 'Le client le lit dans son espace en anglais. 300 caractères au plus.',
  'bo.params.re.reason.note':
    'Les deux textes sont obligatoires : l’espace du client existe dans les deux langues. Les refus déjà envoyés gardent leur texte.',
  'bo.params.re.validity': 'Validité des pièces',
  'bo.params.re.validity.sub':
    'La lecture automatique compare la date lue à cette durée et propose le motif ; sans date lisible, elle ne propose rien et le dit. La conformité décide. Durées à valider par la conformité de 1vest.',
  'bo.params.re.piece': 'Pièce',
  'bo.params.re.valid': 'Valable',
  'bo.params.re.proposed': 'Motif proposé',
  'bo.params.re.proposed.past': 'au-delà',
  'bo.params.re.proposed.help': 'Un motif de refus d’une pièce.',
  'bo.params.re.none': 'Aucun',
  'bo.params.re.row.bills':
    'Justificatif de domicile : facture d’énergie, d’eau, d’internet ou de téléphone fixe',
  'bo.params.re.row.home_insurance':
    'Justificatif de domicile : attestation d’assurance habitation',
  'bo.params.re.row.tax_notice': 'Avis d’imposition',
  'bo.params.re.row.identity': 'Pièce d’identité',
  'bo.params.re.row.company_register_extract': 'Extrait du registre des sociétés',
  'bo.params.re.row.bank_details': 'Relevé d’identité bancaire',
  'bo.params.re.valid.month': '{{n}} mois après sa date',
  'bo.params.re.valid.months': '{{n}} mois après sa date',
  'bo.params.re.valid.tax_notice': 'Le dernier reçu',
  'bo.params.re.valid.tax_notice.sub':
    'Celui des revenus de l’année précédente ; celui de l’année d’avant reste accepté jusqu’au 30 septembre.',
  'bo.params.re.rule.tax_notice':
    'Le dernier reçu : celui des revenus de l’année précédente. Celui de l’année d’avant reste accepté jusqu’au 30 septembre, le temps que les nouveaux avis arrivent.',
  'bo.params.re.valid.identity': 'Jusqu’à sa date de fin de validité',
  'bo.params.re.valid.bank_details': 'Sans limite, tant que le compte est celui du dossier',
  'bo.params.re.validity.title': 'Modifier la validité d’une pièce',
  'bo.params.re.rule': 'Règle',
  'bo.params.re.rule.dated': 'Une durée après la date du document',
  'bo.params.re.rule.fixed': 'Fixée par la nature de la pièce : elle ne se modifie pas.',
  'bo.params.re.rule.tax_notice.more':
    'La lecture automatique lit l’année des revenus sur l’avis ; si elle ne la lit pas, elle ne propose rien.',
  'bo.params.re.months.help': 'De 1 à 24 mois après la date du document, comptés au dépôt.',
  'bo.params.re.unit.month': 'mois',
  'bo.params.re.unit.months': 'mois',
  'bo.params.re.extension':
    'Prolonger de 5 ans les cartes d’identité françaises délivrées à une personne majeure entre le 02/01/2004 et le 31/12/2013',
  'bo.params.re.extension.help':
    'Décret n° 2013-1188 : leur validité passe de 10 à 15 ans, sans changer la date imprimée.',
  'bo.params.re.validity.note':
    'La lecture automatique compare la date lue à cette durée et propose le motif ; la conformité décide. Une pièce déjà acceptée le reste.',
  'bo.params.re.validity.note.fixed':
    'La lecture automatique propose ce motif ; la conformité décide. Une pièce déjà acceptée le reste.',
  'bo.params.re.shareable': 'Motifs partageables d’un refus',
  'bo.params.re.shareable.sub':
    'Pour le refus d’un dossier ; le refus d’une souscription a ses propres motifs. Textes d’exemple, en français puis en anglais.',
  'bo.params.re.shareable.empty': 'Aucun motif partageable',
  'bo.params.re.shareable.empty.text':
    'Pour le refus d’un dossier. La liste est à établir avec la conformité de 1vest.',
  'bo.params.re.shareable.add': 'Ajouter un motif',
  'bo.params.re.shareable.new': 'Ajouter un motif partageable',
  'bo.params.re.shareable.edit': 'Modifier un motif partageable',
  'bo.params.re.shareable.submit': 'Ajouter',
  'bo.params.re.shareable.warn.title': 'Jamais un motif lié à un soupçon',
  'bo.params.re.shareable.warn':
    'Un motif partageable est lu par le client et son conseiller. Une déclaration de soupçon, une correspondance au criblage ou une escalade ne se disent pas : la loi l’interdit (article L. 561-18 du code monétaire et financier). Le client voit alors « Nos équipes vérifient votre dossier ».',
  'bo.params.re.label': 'Intitulé',
  'bo.params.re.label.help': 'Ce que la conformité choisit au refus. 60 caractères au plus.',
  'bo.params.re.shared.help': '300 caractères au plus.',
  'bo.params.re.shareable.note':
    'Proposé dans « Motif partageable » au refus d’un dossier (BO-41, BO-42).',
  'bo.params.re.remove': 'Retirer',
  'bo.params.re.remove.title': 'Retirer « {{label}} » ?',
  'bo.params.re.remove.text':
    'Il ne sera plus proposé aux prochains refus. Les refus déjà envoyés gardent leur texte.',
  'bo.params.re.error.reason.fr':
    'Saisissez le texte en français : un client qui lit son espace en français verrait un refus sans explication.',
  'bo.params.re.error.reason.en':
    'Saisissez le texte en anglais : un client qui lit son espace en anglais verrait un refus sans explication.',
  'bo.params.re.error.shared.fr': 'Saisissez le texte en français.',
  'bo.params.re.error.shared.en': 'Saisissez le texte en anglais.',
  'bo.params.re.error.label': 'Saisissez l’intitulé.',
  'bo.params.re.error.long': 'Au plus {{max}} caractères : {{n}} saisis.',
  'bo.params.re.error.taken': 'Ce motif existe déjà. Choisissez un autre intitulé.',
  'bo.params.re.error.months': 'Saisissez un nombre de mois entre 1 et 24.',
  'bo.error.invalid.texts':
    'Un texte n’a pas été lu : vérifiez chaque champ, puis enregistrez de nouveau.',
  'bo.error.invalid.months': 'Saisissez un nombre de mois entre 1 et 24.',
  'bo.error.invalid.value.labels_once': 'Ce motif existe déjà. Choisissez un autre intitulé.',
  'bo.error.invalid.value.reasons_with_texts':
    'La liste n’a pas été acceptée : trente motifs au plus, chacun avec son intitulé et ses deux textes.',
  'bo.error.invalid.sharedReason.not_listed': 'Choisissez le motif partageable dans la liste.',
  'bo.params.re.shareable.full': '{{max}} motifs au plus : retirez-en un pour en ajouter un autre.',
  'bo.done.reason.saved': 'Motif enregistré',
  'bo.done.reason.saved.sub':
    'Les prochains refus proposent ce texte. Les refus déjà envoyés gardent le leur.',
  'bo.done.validity.saved': 'Validité enregistrée',
  'bo.done.validity.saved.sub':
    'La lecture automatique l’applique aux pièces déposées ensuite. Une pièce déjà acceptée le reste.',
  'bo.done.shareable.added': 'Motif ajouté',
  'bo.done.shareable.added.sub': 'Il est proposé aux prochains refus d’un dossier.',
  'bo.done.shareable.saved': 'Motif enregistré',
  'bo.done.shareable.saved.sub':
    'Les prochains refus d’un dossier le proposent ainsi. Les refus déjà envoyés gardent leur texte.',
  'bo.done.shareable.removed': 'Motif retiré',
  'bo.done.shareable.removed.sub':
    'Il ne sera plus proposé aux prochains refus. Les refus déjà envoyés gardent leur texte.',
} as const

export const refusalParamsEn: Record<keyof typeof refusalParamsFr, string> = {
  'bo.params.re.reasons': 'Reasons for refusing a document',
  'bo.params.re.reasons.sub': 'Each reason has its text for the client. Sample texts.',
  'bo.params.re.reason': 'Reason',
  'bo.params.re.text': 'Text for the client',
  'bo.params.re.other': 'Text typed by compliance at each refusal',
  'bo.params.re.reason.title': 'Edit a refusal reason',
  'bo.params.re.reason.fixed':
    'The name does not change: the automatic reading and the log quote it.',
  'bo.params.re.fr': 'Text for the client, in French',
  'bo.params.re.fr.help': 'The client reads it in their space in French. 300 characters at most.',
  'bo.params.re.en': 'Text for the client, in English',
  'bo.params.re.en.help': 'The client reads it in their space in English. 300 characters at most.',
  'bo.params.re.reason.note':
    'Both texts are required: the client’s space exists in both languages. Refusals already sent keep their text.',
  'bo.params.re.validity': 'Validity of documents',
  'bo.params.re.validity.sub':
    'The automatic reading compares the date it reads with this period and proposes the reason; with no legible date, it proposes nothing and says so. Compliance decides. Periods to be confirmed by 1vest’s compliance.',
  'bo.params.re.piece': 'Document',
  'bo.params.re.valid': 'Valid',
  'bo.params.re.proposed': 'Reason proposed',
  'bo.params.re.proposed.past': 'beyond',
  'bo.params.re.proposed.help': 'A reason for refusing a document.',
  'bo.params.re.none': 'None',
  'bo.params.re.row.bills': 'Proof of address: energy, water, internet or landline telephone bill',
  'bo.params.re.row.home_insurance': 'Proof of address: home insurance certificate',
  'bo.params.re.row.tax_notice': 'Tax notice',
  'bo.params.re.row.identity': 'Identity document',
  'bo.params.re.row.company_register_extract': 'Extract from the companies register',
  'bo.params.re.row.bank_details': 'Bank details',
  'bo.params.re.valid.month': '{{n}} month after its date',
  'bo.params.re.valid.months': '{{n}} months after its date',
  'bo.params.re.valid.tax_notice': 'The latest received',
  'bo.params.re.valid.tax_notice.sub':
    'The one for the previous year’s income; the year before’s is still accepted until 30 September.',
  'bo.params.re.rule.tax_notice':
    'The latest received: the one for the previous year’s income. The year before’s is still accepted until 30 September, while the new notices arrive.',
  'bo.params.re.valid.identity': 'Until its expiry date',
  'bo.params.re.valid.bank_details': 'No limit, as long as the account is the file’s',
  'bo.params.re.validity.title': 'Edit the validity of a document',
  'bo.params.re.rule': 'Rule',
  'bo.params.re.rule.dated': 'A period after the document’s date',
  'bo.params.re.rule.fixed': 'Set by the nature of the document: it cannot be changed.',
  'bo.params.re.rule.tax_notice.more':
    'The automatic reading reads the year of the income on the notice; when it cannot, it proposes nothing.',
  'bo.params.re.months.help': 'From 1 to 24 months after the document’s date, counted at upload.',
  'bo.params.re.unit.month': 'month',
  'bo.params.re.unit.months': 'months',
  'bo.params.re.extension':
    'Extend by 5 years French identity cards issued to an adult between 02/01/2004 and 31/12/2013',
  'bo.params.re.extension.help':
    'Decree no. 2013-1188: their validity goes from 10 to 15 years, the printed date unchanged.',
  'bo.params.re.validity.note':
    'The automatic reading compares the date it reads with this period and proposes the reason; compliance decides. A document already accepted stays so.',
  'bo.params.re.validity.note.fixed':
    'The automatic reading proposes this reason; compliance decides. A document already accepted stays so.',
  'bo.params.re.shareable': 'Shareable reasons for a refusal',
  'bo.params.re.shareable.sub':
    'For a file’s refusal; a subscription’s refusal has its own reasons. Sample texts, in French then in English.',
  'bo.params.re.shareable.empty': 'No shareable reason',
  'bo.params.re.shareable.empty.text':
    'For a file’s refusal. The list is to be drawn up with 1vest’s compliance.',
  'bo.params.re.shareable.add': 'Add a reason',
  'bo.params.re.shareable.new': 'Add a shareable reason',
  'bo.params.re.shareable.edit': 'Edit a shareable reason',
  'bo.params.re.shareable.submit': 'Add',
  'bo.params.re.shareable.warn.title': 'Never a reason tied to a suspicion',
  'bo.params.re.shareable.warn':
    'A shareable reason is read by the client and their adviser. A suspicious transaction report, a screening match or an escalation is never disclosed: the law forbids it (article L. 561-18 of the French Monetary and Financial Code). The client then sees “Our teams are checking your file”.',
  'bo.params.re.label': 'Name',
  'bo.params.re.label.help': 'What compliance picks at the refusal. 60 characters at most.',
  'bo.params.re.shared.help': '300 characters at most.',
  'bo.params.re.shareable.note':
    'Offered under “Shareable reason” when a file is refused (BO-41, BO-42).',
  'bo.params.re.remove': 'Remove',
  'bo.params.re.remove.title': 'Remove “{{label}}”?',
  'bo.params.re.remove.text':
    'It will no longer be offered at the next refusals. Refusals already sent keep their text.',
  'bo.params.re.error.reason.fr':
    'Type the text in French: a client who reads their space in French would see a refusal with no explanation.',
  'bo.params.re.error.reason.en':
    'Type the text in English: a client who reads their space in English would see a refusal with no explanation.',
  'bo.params.re.error.shared.fr': 'Type the text in French.',
  'bo.params.re.error.shared.en': 'Type the text in English.',
  'bo.params.re.error.label': 'Type the name.',
  'bo.params.re.error.long': 'At most {{max}} characters: {{n}} typed.',
  'bo.params.re.error.taken': 'This reason already exists. Choose another name.',
  'bo.params.re.error.months': 'Type a number of months between 1 and 24.',
  'bo.error.invalid.texts': 'A text was not read: check each field, then save again.',
  'bo.error.invalid.months': 'Type a number of months between 1 and 24.',
  'bo.error.invalid.value.labels_once': 'This reason already exists. Choose another name.',
  'bo.error.invalid.value.reasons_with_texts':
    'The list was not accepted: thirty reasons at most, each with its name and its two texts.',
  'bo.error.invalid.sharedReason.not_listed': 'Choose the shared reason in the list.',
  'bo.params.re.shareable.full': '{{max}} reasons at most: remove one to add another.',
  'bo.done.reason.saved': 'Reason saved',
  'bo.done.reason.saved.sub':
    'The next refusals propose this text. Refusals already sent keep theirs.',
  'bo.done.validity.saved': 'Validity saved',
  'bo.done.validity.saved.sub':
    'The automatic reading applies it to the documents uploaded next. A document already accepted stays so.',
  'bo.done.shareable.added': 'Reason added',
  'bo.done.shareable.added.sub': 'It is offered at the next refusals of a file.',
  'bo.done.shareable.saved': 'Reason saved',
  'bo.done.shareable.saved.sub':
    'The next refusals of a file offer it so. Refusals already sent keep their text.',
  'bo.done.shareable.removed': 'Reason removed',
  'bo.done.shareable.removed.sub':
    'It will no longer be offered at the next refusals. Refusals already sent keep their text.',
}

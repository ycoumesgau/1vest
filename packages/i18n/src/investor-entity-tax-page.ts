// INV-65 « Auto-certification fiscale », the page (investor PRD 10, #573 phase 2): D1 v269
// `Fiscalite`, v247 `FiscaliteEtats`, (suite) v29 (#1069 points 16 to 20), v31 (#1090 points 19 to
// 21), v46 (#1130). Texts as the frames write them; a value in braces is filled by the screen.
export const investorEntityTaxPageFr = {
  'inv.et.title': 'Auto-certification fiscale',
  'inv.et.back': 'Dossier de l’entité',
  'inv.et.lead':
    'Où l’entité paie ses impôts, et son statut au regard des échanges d’informations fiscales entre pays.',
  // Residence (v269, v29 points 16 and 17).
  'inv.et.residence.title': 'Résidence fiscale de l’entité',
  'inv.et.country': 'Pays',
  'inv.et.country.placeholder': 'Choisir un pays',
  'inv.et.tin': 'Numéro fiscal',
  'inv.et.tin.placeholder': 'Numéro fiscal dans ce pays',
  'inv.et.tin.register': 'Le SIREN, repris du registre public',
  'inv.et.add': 'Ajouter un pays',
  'inv.et.remove': 'Retirer ce pays',
  'inv.et.removed': 'Pays retiré : {{country}}.',
  'inv.et.undo': 'Annuler',
  'inv.et.no_tin.link': 'Pas de numéro pour un pays ? Indiquez pourquoi',
  'inv.et.no_tin.row': 'Pas de numéro ? Indiquez pourquoi',
  'inv.et.no_tin.person': 'Pas de numéro ?',
  'inv.et.no_tin.legend': 'Pourquoi pas de numéro fiscal ?',
  'inv.et.no_tin.not_issued': 'Ce pays n’attribue pas de numéro fiscal',
  'inv.et.no_tin.cannot_obtain': 'L’entité ne peut pas en obtenir un',
  'inv.et.no_tin.cannot_obtain.person': 'La personne ne peut pas en obtenir un',
  'inv.et.no_tin.cannot_obtain.help': 'Expliquez pourquoi dans le champ ci-dessous.',
  'inv.et.no_tin.not_required': 'Ce pays ne demande pas ce numéro pour l’échange d’informations',
  'inv.et.no_tin.why': 'Pourquoi ?',
  'inv.et.no_tin.back': 'J’ai un numéro finalement',
  // « Entité américaine ? » (v269, v29 point 18).
  'inv.et.us': 'Entité américaine ?',
  'inv.et.us.help': 'Constituée aux États-Unis, ou y ayant sa résidence fiscale.',
  'inv.et.no': 'Non',
  'inv.et.yes': 'Oui',
  'inv.et.us.title': 'Une entité américaine ne souscrit pas en ligne',
  'inv.et.us.body':
    'Le parcours s’arrête ici pour elle. Votre contact 1vest, {{name}}, reprend le dossier avec vous.',
  'inv.et.us.body.unnamed':
    'Le parcours s’arrête ici pour elle. Votre contact 1vest reprend le dossier avec vous.',
  'inv.et.us.callback': 'Demander un rappel',
  'inv.et.us.callback.done':
    'Demande de rappel envoyée le {{date}}. Votre contact 1vest vous appelle.',
  'inv.et.us.callback.failed': 'La demande n’est pas partie. Réessayez dans un instant.',
  'inv.et.us.demo':
    'Démonstration : ce cas est montré, pas traité. Les autres questions de la section se masquent ; le reste du dossier reste ouvert.',
  'inv.et.us.bar': 'Une entité américaine ne souscrit pas en ligne',
  // The status (v269, v31 point 19, v46 point 2).
  'inv.et.status.title': 'Statut de l’entité',
  'inv.et.status.lead':
    'Trois questions mènent au statut. Nous les avons proposées d’après l’activité de l’entité et ses comptes : confirmez-les.',
  'inv.et.status.lead.none':
    'Trois questions mènent au statut. Répondez-y d’après les statuts et les comptes de l’entité.',
  'inv.et.status.none': 'Nous n’avons pas pu proposer les réponses : {{why}}',
  'inv.et.status.none.accounts_missing':
    'les derniers comptes annuels ne sont pas encore déposés dans Identité de l’entité.',
  'inv.et.status.none.activity_missing': 'l’activité de l’entité n’est pas connue du registre.',
  'inv.et.status.none.accounts_unread': 'les comptes annuels n’ont pas pu être lus.',
  'inv.et.q.financialInstitution': '1. L’entité est-elle une institution financière ?',
  'inv.et.q.financialInstitution.help':
    'Banque, assureur, fonds d’investissement, société de gestion, dépositaire.',
  'inv.et.q.investmentIncome':
    '2. Plus de la moitié de ses revenus de l’an dernier viennent-ils de placements ?',
  'inv.et.q.investmentIncome.help': 'Dividendes, intérêts, loyers, plus-values.',
  'inv.et.q.investmentAssets':
    '3. Plus de la moitié de ses actifs produisent-ils de tels revenus ?',
  'inv.et.giin': 'GIIN',
  'inv.et.giin.help':
    'Le numéro d’identification que l’administration fiscale américaine attribue aux institutions financières : 19 caractères, au format XXXXXX.XXXXX.XX.XXX. Fictif dans la démonstration.',
  'inv.et.giin.error':
    'Un GIIN compte 19 caractères, avec trois points : XXXXXX.XXXXX.XX.XXX. Vérifiez-le sur le registre de l’administration américaine ou sur un document de l’entité.',
  'inv.et.status.proposed': 'Statut proposé',
  'inv.et.status.box': 'Statut',
  'inv.et.status.label': 'Statut',
  'inv.et.status.pending': 'Il se déduit de vos trois réponses.',
  'inv.et.status.pending.note':
    'Pour une entité passive, la partie « Personnes qui contrôlent l’entité » s’ajoute à la section.',
  'inv.et.status.financial_institution': 'Institution financière',
  'inv.et.status.active_nfe': 'Entité non financière active',
  'inv.et.status.passive_nfe': 'Entité non financière passive',
  'inv.et.status.from.proposal':
    'Déduit de vos trois réponses, proposé d’après l’activité {{code}} et les comptes annuels {{year}}',
  'inv.et.status.from.answers': 'Déduit de vos trois réponses',
  'inv.et.status.from.answer': 'Déduit de votre réponse',
  'inv.et.status.note.passive_nfe': 'Une entité passive déclare les personnes qui la contrôlent.',
  'inv.et.status.note.financial_institution':
    'Une institution financière ne déclare pas les personnes qui la contrôlent. Les questions 2 et 3 ne se posent pas ; elles reviennent si vous répondez « Non ».',
  'inv.et.status.note.active_nfe':
    'Une entité active ne déclare pas les personnes qui la contrôlent : la partie « Personnes qui contrôlent l’entité » disparaît de la section.',
  'inv.et.status.confirm': 'Confirmer ce statut',
  'inv.et.status.confirmed': 'Confirmé',
  'inv.et.status.confirmed.by': 'Confirmé par vous le {{date}}',
  'inv.et.status.confirmed.by.other': 'Confirmé par {{name}} le {{date}}',
  'inv.et.status.answers': 'Vos réponses',
  'inv.et.status.edit': 'Modifier les réponses',
  'inv.et.status.failed': 'Le statut n’a pas pu être enregistré. Réessayez dans un instant.',
  'inv.et.sentence.financial_institution': 'Une institution financière.',
  'inv.et.sentence.passive.both':
    'Pas une institution financière ; plus de la moitié des revenus et des actifs viennent de placements.',
  'inv.et.sentence.passive.income':
    'Pas une institution financière ; plus de la moitié des revenus viennent de placements, pas des actifs.',
  'inv.et.sentence.passive.assets':
    'Pas une institution financière ; plus de la moitié des actifs produisent des revenus de placements, pas des revenus.',
  'inv.et.sentence.active':
    'Pas une institution financière ; moins de la moitié des revenus et des actifs viennent de placements.',
  // The persons who control the entity (v269, v29 point 20, v46 point 1).
  'inv.et.persons.title': 'Personnes qui contrôlent l’entité',
  'inv.et.persons.lead':
    'Reprises des bénéficiaires effectifs (Détention et contrôle). Pour chacune, sa résidence fiscale et son numéro fiscal.',
  'inv.et.persons.lead.representative':
    'Reprises des bénéficiaires effectifs (Détention et contrôle). Personne ne détient plus de 25 % de l’entité : son représentant légal y est retenu. Pour chacune, sa résidence fiscale et son numéro fiscal.',
  'inv.et.persons.graph_pending':
    'Le graphe de détention n’est pas encore validé : les personnes qui contrôlent l’entité apparaîtront ici une fois ses liens validés et ses bénéficiaires effectifs calculés.',
  'inv.et.persons.calculation_incomplete':
    'Le calcul des bénéficiaires effectifs est incomplet : une branche du graphe de détention n’a pas encore ses détenteurs. Les personnes qui contrôlent l’entité apparaîtront ici une fois le calcul complet.',
  'inv.et.persons.open': 'Ouvrir Détention et contrôle',
  'inv.et.persons.waiting.bar':
    'Personnes qui contrôlent l’entité : en attente de Détention et contrôle',
  'inv.et.person.basis.owner': 'Bénéficiaire effectif',
  'inv.et.person.basis.owner.share': 'Bénéficiaire effectif, {{share}}',
  'inv.et.person.basis.legal_representative':
    'Représentant légal, retenu à défaut de détention au-delà de 25 %',
  'inv.et.person.complete': 'Complète',
  'inv.et.person.left.one': '1 réponse à donner',
  'inv.et.person.left.other': '{{n}} réponses à donner',
  'inv.et.person.no_residence':
    'Sa résidence n’est pas encore connue. Complétez sa fiche dans Personnes : son pays de résidence viendra ici, et son numéro fiscal se saisira ensuite.',
  'inv.et.person.card': 'Compléter sa fiche',
  // The form to sign (v269, v31 point 21, v46 point 3).
  'inv.et.form.title': 'Le formulaire à signer',
  'inv.et.form.name': 'Auto-certification fiscale de l’entité, CRS et FATCA',
  'inv.et.form.meta':
    'Un seul formulaire pour les deux échanges d’informations fiscales. Il se prépare à partir de vos réponses.',
  'inv.et.form.to_sign': 'À signer',
  'inv.et.form.to_sign.you': 'À signer par vous',
  'inv.et.form.sent': 'Envoyé, en attente de signature',
  'inv.et.form.signed': 'Signé',
  'inv.et.form.representative': '{{name}}, représentant légal',
  'inv.et.form.representative.you': 'Vous, représentant légal',
  'inv.et.form.none': 'Représentant légal à désigner',
  'inv.et.form.choose': 'Représentant légal à choisir',
  'inv.et.form.send': 'Envoyer à {{name}} pour signature',
  'inv.et.form.send.unnamed': 'Envoyer pour signature',
  'inv.et.form.locked':
    'Possible une fois toutes les réponses données. Il signe sur son appareil, par code ou Face ID.',
  'inv.et.form.ready':
    'Toutes les réponses sont données. {{name}} reçoit une invitation et signe sur son appareil, par code ou Face ID.',
  'inv.et.form.none.body':
    'Personne n’a le rôle de représentant légal dans Personnes. Cochez ce rôle sur la fiche de la personne qui représente l’entité, ou ajoutez-la : le formulaire lui sera envoyé.',
  'inv.et.form.none.open': 'Ouvrir Personnes',
  'inv.et.form.who': 'Qui signe le formulaire ?',
  'inv.et.form.who.help':
    'Les personnes qui ont le rôle de représentant légal dans Personnes. Une seule signe pour l’entité.',
  'inv.et.form.who.first':
    'Choisissez d’abord qui signe. Possible une fois toutes les réponses données.',
  'inv.et.form.view': 'Voir le formulaire',
  'inv.et.form.sent.toast': 'Formulaire envoyé à {{name}}.',
  'inv.et.form.sent.line':
    'Envoyé à {{name}} le {{date}} à {{time}}. Le formulaire reprend vos réponses de ce jour.',
  'inv.et.form.cancel': 'Annuler l’envoi',
  'inv.et.form.sent.note':
    'Vous pouvez encore changer une réponse de la section : l’envoi est alors annulé, et le formulaire est à renvoyer une fois les réponses données.',
  'inv.et.form.signed.line.email_code': 'Signé par {{name}} le {{date}} à {{time}}, par code.',
  'inv.et.form.signed.line.face_id': 'Signé par {{name}} le {{date}} à {{time}}, par Face ID.',
  'inv.et.form.open': 'Ouvrir',
  'inv.et.form.signed.note':
    'Une réponse changée après la signature rouvre le formulaire : il est à signer de nouveau.',
  'inv.et.form.reader.before':
    'Il se prépare à partir des réponses de {{name}} ; il vous sera envoyé une fois toutes les réponses données.',
  'inv.et.form.reader.before.unnamed':
    'Il se prépare à partir des réponses de l’équipe ; il vous sera envoyé une fois toutes les réponses données.',
  'inv.et.form.reader.note':
    'Vous pouvez lire cette section. {{name}}, qui prépare le dossier, y répond. Le formulaire fiscal vous attend : vous le signez comme représentant légal.',
  'inv.et.form.reader.sent':
    'Envoyé par {{name}} le {{date}}. Lisez-le, puis signez par code ou Face ID.',
  'inv.et.form.reader.sign': 'Lire et signer',
  'inv.et.form.failed': 'L’envoi n’a pas abouti. Réessayez dans un instant.',
  // The bar (v269, v29, v31, v46).
  'inv.et.left.one': 'Encore 1 réponse : {{name}}',
  'inv.et.left.all': 'Encore {{n}} réponses : {{name}}',
  'inv.et.left.other': 'Encore {{n}} réponses. Suivante : {{name}}',
  'inv.et.left.person': 'Encore {{n}} réponses pour {{name}}',
  'inv.et.fix.one': '1 réponse à corriger : {{name}}',
  'inv.et.missing.residence_country': 'pays de résidence fiscale',
  'inv.et.missing.residence_number': 'numéro fiscal de l’entité ({{country}})',
  'inv.et.missing.giin': 'GIIN',
  'inv.et.missing.questions': 'statut de l’entité',
  'inv.et.missing.confirm': 'confirmer le statut de l’entité',
  'inv.et.missing.person_residence': 'pays de résidence de {{name}}',
  'inv.et.missing.person_number': 'numéro fiscal de {{name}}',
  'inv.et.complete': 'Section complète',
  'inv.et.send': 'Envoyer pour revue',
  'inv.et.send.failed': 'La section n’est pas partie. Réessayez dans un instant.',
  'inv.et.save.failed': 'Vos réponses n’ont pas pu être enregistrées. Réessayez dans un instant.',
  'inv.et.why.title': 'Des mots simples',
  'inv.et.why.body':
    'CRS est l’échange automatique d’informations entre administrations fiscales ; FATCA, son équivalent américain. Les deux posent les mêmes questions : vous n’y répondez qu’une fois.',
  // The answers as a list, once sent (v29 point 7) or to a reader (point 2).
  'inv.et.kv.residence': 'Résidence fiscale',
  'inv.et.kv.us': 'Entité américaine',
  'inv.et.kv.status': 'Statut',
  'inv.et.kv.giin': 'GIIN',
  'inv.et.kv.person': '{{name}}',
  'inv.et.kv.form': 'Formulaire',
  'inv.et.kv.no_tin': 'pas de numéro',
  // The signature (INV-68's reader and code, for the form).
  'inv.et.sign.title': 'Signer l’auto-certification fiscale',
  'inv.et.sign.sign_title': '2. Signez le formulaire',
  'inv.et.sign.warning':
    'En signant, vous certifiez pour l’entité que les réponses du formulaire sont exactes et complètes.',
  'inv.et.sign.summary.entity': 'Entité',
  'inv.et.sign.summary.form': 'Formulaire',
  'inv.et.sign.summary.status': 'Statut',
  'inv.et.sign.hint': 'Nous l’envoyons à l’adresse de votre compte. Il est valable 10 minutes.',
  'inv.et.sign.faceid.note': 'La signature engage l’entité, comme celle par code.',
} as const

export const investorEntityTaxPageEn: Record<keyof typeof investorEntityTaxPageFr, string> = {
  'inv.et.title': 'Tax self-certification',
  'inv.et.back': 'Entity file',
  'inv.et.lead':
    'Where the entity pays its taxes, and its status under the exchanges of tax information between countries.',
  'inv.et.residence.title': 'Tax residence of the entity',
  'inv.et.country': 'Country',
  'inv.et.country.placeholder': 'Choose a country',
  'inv.et.tin': 'Tax number',
  'inv.et.tin.placeholder': 'Tax number in this country',
  'inv.et.tin.register': 'The SIREN, taken from the public register',
  'inv.et.add': 'Add a country',
  'inv.et.remove': 'Remove this country',
  'inv.et.removed': 'Country removed: {{country}}.',
  'inv.et.undo': 'Undo',
  'inv.et.no_tin.link': 'No number for a country? Say why',
  'inv.et.no_tin.row': 'No number? Say why',
  'inv.et.no_tin.person': 'No number?',
  'inv.et.no_tin.legend': 'Why no tax number?',
  'inv.et.no_tin.not_issued': 'This country does not issue tax numbers',
  'inv.et.no_tin.cannot_obtain': 'The entity cannot obtain one',
  'inv.et.no_tin.cannot_obtain.person': 'The person cannot obtain one',
  'inv.et.no_tin.cannot_obtain.help': 'Explain why in the field below.',
  'inv.et.no_tin.not_required': 'This country does not require this number for the exchange',
  'inv.et.no_tin.why': 'Why?',
  'inv.et.no_tin.back': 'I have a number after all',
  'inv.et.us': 'US entity?',
  'inv.et.us.help': 'Incorporated in the United States, or tax resident there.',
  'inv.et.no': 'No',
  'inv.et.yes': 'Yes',
  'inv.et.us.title': 'A US entity does not subscribe online',
  'inv.et.us.body':
    'The journey stops here for it. Your 1vest contact, {{name}}, takes the file over with you.',
  'inv.et.us.body.unnamed':
    'The journey stops here for it. Your 1vest contact takes the file over with you.',
  'inv.et.us.callback': 'Ask for a call back',
  'inv.et.us.callback.done':
    'Call-back request sent on {{date}}. Your 1vest contact will call you.',
  'inv.et.us.callback.failed': 'The request did not go. Try again in a moment.',
  'inv.et.us.demo':
    'Demonstration: this case is shown, not handled. The section’s other questions are hidden; the rest of the file stays open.',
  'inv.et.us.bar': 'A US entity does not subscribe online',
  'inv.et.status.title': 'Status of the entity',
  'inv.et.status.lead':
    'Three questions lead to the status. We proposed the answers from the entity’s activity and accounts: confirm them.',
  'inv.et.status.lead.none':
    'Three questions lead to the status. Answer them from the entity’s articles and accounts.',
  'inv.et.status.none': 'We could not propose the answers: {{why}}',
  'inv.et.status.none.accounts_missing':
    'the latest annual accounts are not filed in Entity identity yet.',
  'inv.et.status.none.activity_missing': 'the entity’s activity is not known to the register.',
  'inv.et.status.none.accounts_unread': 'the annual accounts could not be read.',
  'inv.et.q.financialInstitution': '1. Is the entity a financial institution?',
  'inv.et.q.financialInstitution.help':
    'Bank, insurer, investment fund, management company, custodian.',
  'inv.et.q.investmentIncome':
    '2. Did more than half of its income last year come from investments?',
  'inv.et.q.investmentIncome.help': 'Dividends, interest, rents, capital gains.',
  'inv.et.q.investmentAssets': '3. Do more than half of its assets produce such income?',
  'inv.et.giin': 'GIIN',
  'inv.et.giin.help':
    'The identification number the US tax authority gives financial institutions: 19 characters, in the format XXXXXX.XXXXX.XX.XXX. Fictitious in the demonstration.',
  'inv.et.giin.error':
    'A GIIN has 19 characters, with three dots: XXXXXX.XXXXX.XX.XXX. Check it on the US tax authority’s register or on a document of the entity.',
  'inv.et.status.proposed': 'Proposed status',
  'inv.et.status.box': 'Status',
  'inv.et.status.label': 'Status',
  'inv.et.status.pending': 'It follows from your three answers.',
  'inv.et.status.pending.note':
    'For a passive entity, the part “Persons who control the entity” is added to the section.',
  'inv.et.status.financial_institution': 'Financial institution',
  'inv.et.status.active_nfe': 'Active non-financial entity',
  'inv.et.status.passive_nfe': 'Passive non-financial entity',
  'inv.et.status.from.proposal':
    'Deduced from your three answers, proposed from activity {{code}} and the {{year}} annual accounts',
  'inv.et.status.from.answers': 'Deduced from your three answers',
  'inv.et.status.from.answer': 'Deduced from your answer',
  'inv.et.status.note.passive_nfe': 'A passive entity declares the persons who control it.',
  'inv.et.status.note.financial_institution':
    'A financial institution does not declare the persons who control it. Questions 2 and 3 are not asked; they come back if you answer “No”.',
  'inv.et.status.note.active_nfe':
    'An active entity does not declare the persons who control it: the part “Persons who control the entity” leaves the section.',
  'inv.et.status.confirm': 'Confirm this status',
  'inv.et.status.confirmed': 'Confirmed',
  'inv.et.status.confirmed.by': 'Confirmed by you on {{date}}',
  'inv.et.status.confirmed.by.other': 'Confirmed by {{name}} on {{date}}',
  'inv.et.status.answers': 'Your answers',
  'inv.et.status.edit': 'Change the answers',
  'inv.et.status.failed': 'The status could not be saved. Try again in a moment.',
  'inv.et.sentence.financial_institution': 'A financial institution.',
  'inv.et.sentence.passive.both':
    'Not a financial institution; more than half of the income and assets come from investments.',
  'inv.et.sentence.passive.income':
    'Not a financial institution; more than half of the income comes from investments, not of the assets.',
  'inv.et.sentence.passive.assets':
    'Not a financial institution; more than half of the assets produce investment income, not the income.',
  'inv.et.sentence.active':
    'Not a financial institution; less than half of the income and assets come from investments.',
  'inv.et.persons.title': 'Persons who control the entity',
  'inv.et.persons.lead':
    'Taken from the beneficial owners (Holding and control). For each, their tax residence and tax number.',
  'inv.et.persons.lead.representative':
    'Taken from the beneficial owners (Holding and control). No one holds more than 25% of the entity: its legal representative is kept. For each, their tax residence and tax number.',
  'inv.et.persons.graph_pending':
    'The holding graph is not validated yet: the persons who control the entity will appear here once its links are validated and its beneficial owners calculated.',
  'inv.et.persons.calculation_incomplete':
    'The beneficial owner calculation is incomplete: a branch of the holding graph does not have its holders yet. The persons who control the entity will appear here once the calculation is complete.',
  'inv.et.persons.open': 'Open Holding and control',
  'inv.et.persons.waiting.bar': 'Persons who control the entity: waiting for Holding and control',
  'inv.et.person.basis.owner': 'Beneficial owner',
  'inv.et.person.basis.owner.share': 'Beneficial owner, {{share}}',
  'inv.et.person.basis.legal_representative':
    'Legal representative, kept as no one holds more than 25%',
  'inv.et.person.complete': 'Complete',
  'inv.et.person.left.one': '1 answer to give',
  'inv.et.person.left.other': '{{n}} answers to give',
  'inv.et.person.no_residence':
    'Their residence is not known yet. Complete their card in People: their country of residence will come here, and their tax number can then be entered.',
  'inv.et.person.card': 'Complete their card',
  'inv.et.form.title': 'The form to sign',
  'inv.et.form.name': 'Tax self-certification of the entity, CRS and FATCA',
  'inv.et.form.meta':
    'One form for both exchanges of tax information. It is prepared from your answers.',
  'inv.et.form.to_sign': 'To sign',
  'inv.et.form.to_sign.you': 'For you to sign',
  'inv.et.form.sent': 'Sent, waiting for signature',
  'inv.et.form.signed': 'Signed',
  'inv.et.form.representative': '{{name}}, legal representative',
  'inv.et.form.representative.you': 'You, legal representative',
  'inv.et.form.none': 'Legal representative to designate',
  'inv.et.form.choose': 'Legal representative to choose',
  'inv.et.form.send': 'Send to {{name}} for signature',
  'inv.et.form.send.unnamed': 'Send for signature',
  'inv.et.form.locked':
    'Possible once every answer is given. They sign on their device, by code or Face ID.',
  'inv.et.form.ready':
    'Every answer is given. {{name}} receives an invitation and signs on their device, by code or Face ID.',
  'inv.et.form.none.body':
    'No one has the legal representative role in People. Tick this role on the card of the person who represents the entity, or add that person: the form will be sent to them.',
  'inv.et.form.none.open': 'Open People',
  'inv.et.form.who': 'Who signs the form?',
  'inv.et.form.who.help':
    'The persons with the legal representative role in People. Only one signs for the entity.',
  'inv.et.form.who.first': 'First choose who signs. Possible once every answer is given.',
  'inv.et.form.view': 'View the form',
  'inv.et.form.sent.toast': 'Form sent to {{name}}.',
  'inv.et.form.sent.line':
    'Sent to {{name}} on {{date}} at {{time}}. The form takes your answers of that day.',
  'inv.et.form.cancel': 'Cancel the sending',
  'inv.et.form.sent.note':
    'You can still change an answer of the section: the sending is then cancelled, and the form is to be sent again once the answers are given.',
  'inv.et.form.signed.line.email_code': 'Signed by {{name}} on {{date}} at {{time}}, by code.',
  'inv.et.form.signed.line.face_id': 'Signed by {{name}} on {{date}} at {{time}}, by Face ID.',
  'inv.et.form.open': 'Open',
  'inv.et.form.signed.note':
    'An answer changed after the signature reopens the form: it is to be signed again.',
  'inv.et.form.reader.before':
    'It is prepared from {{name}}’s answers; it will be sent to you once every answer is given.',
  'inv.et.form.reader.before.unnamed':
    'It is prepared from the team’s answers; it will be sent to you once every answer is given.',
  'inv.et.form.reader.note':
    'You can read this section. {{name}}, who prepares the file, answers it. The tax form is waiting for you: you sign it as legal representative.',
  'inv.et.form.reader.sent': 'Sent by {{name}} on {{date}}. Read it, then sign by code or Face ID.',
  'inv.et.form.reader.sign': 'Read and sign',
  'inv.et.form.failed': 'The sending did not go through. Try again in a moment.',
  'inv.et.left.one': '1 answer left: {{name}}',
  'inv.et.left.all': '{{n}} answers left: {{name}}',
  'inv.et.left.other': '{{n}} answers left. Next: {{name}}',
  'inv.et.left.person': '{{n}} answers left for {{name}}',
  'inv.et.fix.one': '1 answer to correct: {{name}}',
  'inv.et.missing.residence_country': 'country of tax residence',
  'inv.et.missing.residence_number': 'tax number of the entity ({{country}})',
  'inv.et.missing.giin': 'GIIN',
  'inv.et.missing.questions': 'status of the entity',
  'inv.et.missing.confirm': 'confirm the status of the entity',
  'inv.et.missing.person_residence': 'country of residence of {{name}}',
  'inv.et.missing.person_number': 'tax number of {{name}}',
  'inv.et.complete': 'Section complete',
  'inv.et.send': 'Send for review',
  'inv.et.send.failed': 'The section did not go. Try again in a moment.',
  'inv.et.save.failed': 'Your answers could not be saved. Try again in a moment.',
  'inv.et.why.title': 'Plain words',
  'inv.et.why.body':
    'CRS is the automatic exchange of information between tax authorities; FATCA, its US equivalent. Both ask the same questions: you answer them once.',
  'inv.et.kv.residence': 'Tax residence',
  'inv.et.kv.us': 'US entity',
  'inv.et.kv.status': 'Status',
  'inv.et.kv.giin': 'GIIN',
  'inv.et.kv.person': '{{name}}',
  'inv.et.kv.form': 'Form',
  'inv.et.kv.no_tin': 'no number',
  'inv.et.sign.title': 'Sign the tax self-certification',
  'inv.et.sign.sign_title': '2. Sign the form',
  'inv.et.sign.warning':
    'By signing, you certify for the entity that the form’s answers are accurate and complete.',
  'inv.et.sign.summary.entity': 'Entity',
  'inv.et.sign.summary.form': 'Form',
  'inv.et.sign.summary.status': 'Status',
  'inv.et.sign.hint': 'We send it to your account’s address. It is valid for 10 minutes.',
  'inv.et.sign.faceid.note': 'The signature binds the entity, as one by code does.',
}

// The partner portal's remuneration (lot 8, #148): D2 v145 « PAR-52 », « PAR-52 · États »,
// « PAR-53 », « PAR-53 · États ». Texts as the frames write them.
export const partnerPayFr = {
  'partner.pay.title': 'Rémunération',
  'partner.pay.lead':
    'Ce que 1vest verse à {{firm}} au titre de la convention en vigueur depuis le {{date}}. Le cabinet est payé, jamais un conseiller en particulier.',
  'partner.pay.lead.none':
    'Ce que 1vest verse à {{firm}}. Le cabinet est payé, jamais un conseiller en particulier.',
  'partner.pay.reserved': 'Réservé au dirigeant du cabinet.',
  'partner.pay.reserved.text':
    'La rémunération du cabinet est suivie par {{head}}. La rémunération perçue sur chaque client reste dans sa fiche.',
  'partner.pay.quarter.1': '1er trimestre {{year}}',
  'partner.pay.quarter.2': '2e trimestre {{year}}',
  'partner.pay.quarter.3': '3e trimestre {{year}}',
  'partner.pay.quarter.4': '4e trimestre {{year}}',
  'partner.pay.quarter.short.1': '1er',
  'partner.pay.quarter.short.2': '2e',
  'partner.pay.quarter.short.3': '3e',
  'partner.pay.quarter.short.4': '4e',
  'partner.pay.and': ' et ',
  'partner.pay.banner.attestation':
    'Le relevé du {{period}} est en attente de votre attestation annuelle {{year}}.',
  'partner.pay.banner.attestation.invoice': 'Sa facture, émise le {{date}}, est aussi à valider.',
  'partner.pay.banner.bank': 'Coordonnées bancaires à confirmer.',
  'partner.pay.banner.bank.text':
    'Le compte à créditer a changé le {{date}} ; 1vest le vérifie avant tout paiement.',
  'partner.pay.banner.bank.text.undated':
    "Le compte à créditer n'est pas encore vérifié par 1vest ; aucun paiement ne part avant.",
  'partner.pay.banner.suspended': 'Convention de distribution suspendue.',
  'partner.pay.banner.suspended.text':
    "Aucun relevé n'est payé tant qu'elle n'est pas de nouveau en vigueur. Contactez votre interlocuteur 1vest.",
  'partner.pay.current': 'Acquis ce trimestre',
  'partner.pay.current.meta': 'Du {{from}} au {{to}}, estimation',
  'partner.pay.paid': 'Rétrocessions payées en {{year}}',
  'partner.pay.paid.meta.one': 'Hors taxes, relevé du {{quarters}} trimestre',
  'partner.pay.paid.meta.many': 'Hors taxes, relevés des {{quarters}} trimestres',
  'partner.pay.paid.meta.none': 'Aucun relevé payé cette année',
  'partner.pay.fees': "Frais d'entrée perçus en {{year}}",
  'partner.pay.fees.meta.one': 'Sur {{count}} souscription aux parts émises',
  'partner.pay.fees.meta.many': 'Sur {{count}} souscriptions aux parts émises',
  'partner.pay.waiting': 'Ce qui attend le cabinet',
  'partner.pay.waiting.attestation': 'Attestation annuelle à envoyer',
  'partner.pay.waiting.attestation.meta': 'Année {{year}} · tout paiement attend sa réception',
  'partner.pay.waiting.invoice': 'Facture à valider',
  'partner.pay.waiting.invoice.meta':
    'Relevé du {{period}} · facture établie par 1vest au nom du cabinet',
  'partner.pay.statements': 'Relevés de rétrocessions',
  'partner.pay.statements.hint': 'Un relevé par trimestre',
  'partner.pay.statements.col.period': 'Relevé',
  'partner.pay.statements.col.issued': 'Émis le',
  'partner.pay.statements.col.amount': 'Montant hors taxes',
  'partner.pay.statements.col.state': 'État',
  'partner.pay.statements.since': 'Depuis le {{date}}, date de la convention',
  'partner.pay.statements.paid_on': 'Le {{date}}',
  'partner.pay.statements.note':
    "Statuts : émis, facture reçue, approuvé, payé ; « En attente » avec sa raison. Un e-mail vous prévient qu'un relevé est disponible ; il ne contient jamais de montant.",
  'partner.pay.statements.none': "Aucun relevé pour l'instant.",
  'partner.pay.status.issued': 'Émis',
  'partner.pay.status.invoice_received': 'Facture reçue',
  'partner.pay.status.approved': 'Approuvé',
  'partner.pay.status.paid': 'Payé',
  'partner.pay.status.held': 'En attente',
  'partner.pay.hold.attestation_missing': 'Attestation annuelle à envoyer',
  'partner.pay.hold.bank_details_unverified': 'Coordonnées bancaires à confirmer',
  'partner.pay.hold.agreement_not_in_force': 'Convention suspendue',
  'partner.pay.hold.firm_not_registered': 'Immatriculation du cabinet à rétablir',
  'partner.pay.assets': 'Encours qui donnent droit à une rétrocession',
  'partner.pay.assets.badge': "Taux d'exemple",
  'partner.pay.assets.caption': 'Encours par fonds et par part',
  'partner.pay.assets.col.class': 'Fonds et part',
  'partner.pay.assets.col.base': 'Assiette',
  'partner.pay.assets.col.amount': "Montant de l'assiette",
  'partner.pay.assets.col.agreement': 'Taux de la convention',
  'partner.pay.assets.col.rule': 'Taux du règlement',
  'partner.pay.assets.col.current': 'Acquis ce trimestre',
  'partner.pay.assets.total': 'Total, du {{from}} au {{to}}',
  'partner.pay.assets.note':
    'Les taux de la démonstration sont inventés, sans dépasser le taux publié dans le règlement de chaque fonds, rappelé à côté.',
  'partner.pay.assets.none': 'Aucun encours ne donne droit à une rétrocession ce trimestre.',
  'partner.pay.class': '{{fund}}, part {{code}}',
  'partner.pay.base.nav_share': 'Valeur des parts, au {{date}}',
  'partner.pay.base.subscriptions_net': 'Souscriptions, nettes des rachats',
  'partner.pay.base.min_subscriptions_nav': 'Souscriptions, pendant la période de blocage',
  'partner.pay.base.nav_pro_rata_subscriptions': 'Valeur des parts, au prorata des souscriptions',
  'partner.pay.rate.agreement': '{{share}} des frais de gestion de {{fee}} par an',
  'partner.pay.rate.rule.max': '{{max}} au plus',
  'partner.pay.rate.rule.exact': '{{max}}',
  'partner.pay.rate.rule.pure.max': "{{rate}} au plus au nominatif pur, jusqu'au {{date}}",
  'partner.pay.rate.rule.pure.exact': "{{rate}} au nominatif pur, jusqu'au {{date}}",
  // PAR-53
  'partner.pay.statement.number': '{{number}} (fictif)',
  'partner.pay.statement.caption':
    'Lignes du relevé, par fonds et part, puis par foyer, client et souscripteur',
  'partner.pay.statement.who': 'Fonds et part, client et souscripteur',
  'partner.pay.statement.group.nav_share':
    "Valeur des parts au {{date}} · taux annuel {{rate}} de l'assiette",
  'partner.pay.statement.group.subscriptions_net':
    "Souscriptions, nettes des rachats · taux annuel {{rate}} de l'assiette",
  'partner.pay.statement.group.min_subscriptions_nav':
    "Souscriptions, période de blocage · taux annuel {{rate}} de l'assiette",
  'partner.pay.statement.group.nav_pro_rata_subscriptions':
    "Valeur des parts au prorata des souscriptions · taux annuel {{rate}} de l'assiette",
  'partner.pay.statement.own': 'En nom propre',
  'partner.pay.statement.via': 'Via {{company}}',
  'partner.pay.statement.since': 'au cabinet depuis le {{date}}',
  'partner.pay.notice.attestation_missing': 'Paiement en attente : attestation annuelle à envoyer',
  'partner.pay.notice.attestation_missing.text':
    "1vest paie ce relevé une fois reçue l'attestation annuelle {{year}} de votre cabinet.",
  'partner.pay.notice.attestation_missing.validate':
    'Vous pouvez valider la facture dès maintenant.',
  'partner.pay.notice.bank_details_unverified':
    'Paiement en attente : coordonnées bancaires à confirmer',
  'partner.pay.notice.bank_details_unverified.text':
    '1vest vérifie le compte à créditer avant de payer ce relevé.',
  'partner.pay.notice.agreement_not_in_force':
    'Paiement en attente : convention de distribution suspendue',
  'partner.pay.notice.agreement_not_in_force.text':
    "1vest ne paie aucun relevé tant que la convention n'est pas de nouveau en vigueur.",
  'partner.pay.notice.firm_not_registered':
    'Paiement en attente : immatriculation du cabinet à rétablir',
  'partner.pay.notice.firm_not_registered.text':
    "Le cabinet n'apparaît plus au registre de l'ORIAS. 1vest ne paie aucun relevé tant que l'immatriculation n'est pas rétablie.",
  'partner.pay.actions.issued':
    '1vest a établi la facture au nom de votre cabinet. Validez-la, ou déposez la vôtre.',
  'partner.pay.actions.validate': 'Valider la facture',
  'partner.pay.actions.approved': 'Le paiement est programmé sur le compte du cabinet.',
  'partner.pay.actions.paid': 'Payé le {{date}} sur le compte se terminant par {{end}}.',
  'partner.pay.side': 'Facture et paiement',
  'partner.pay.invoice': 'Facture',
  'partner.pay.invoice.title': 'Facture {{number}}',
  'partner.pay.invoice.meta': '{{amount}} · au nom {{of}}',
  'partner.pay.invoice.validated': 'Validée par {{name}} le {{date}} à {{time}}',
  'partner.pay.invoice.received': 'Reçue le {{date}} à {{time}}',
  'partner.pay.invoice.next':
    "Prochaine étape : l'approbation par 1vest, puis le paiement dans le mois qui suit.",
  'partner.pay.invoice.next.attestation':
    "Le relevé reste en attente tant que l'attestation annuelle {{year}} n'est pas reçue.",
  'partner.pay.payment': 'Paiement',
  'partner.pay.payment.account': 'Compte à créditer',
  'partner.pay.payment.account.value': '{{country}} •••• •••• {{end}}',
  'partner.pay.payment.verified': 'Vérifié par 1vest',
  'partner.pay.payment.verified.value': 'Le {{date}}',
  'partner.pay.payment.vat': 'Régime de TVA',
  'partner.pay.payment.vat.standard': 'Assujetti, {{rate}}',
  'partner.pay.payment.vat.franchise': 'Franchise en base',
  'partner.pay.payment.none': 'Non renseigné',
  'partner.pay.payment.note': 'Paiement après approbation par 1vest, dans le mois qui suit.',
  'partner.pay.calc': 'Calcul',
  'partner.pay.calc.formula': 'Montant = assiette × taux annuel × jours ÷ 365.',
  'partner.pay.calc.nav':
    '{{fund}} : nombre de parts × dernière valeur liquidative publiée du trimestre, {{nav}} le {{date}}.',
  'partner.pay.calc.rates': "Taux d'exemple, sous le maximum du règlement de chaque fonds.",
  'partner.pay.calc.since.one':
    '{{names}} est au cabinet depuis le {{date}}, après un changement de cabinet traité par 1vest à sa demande : {{days}} jours.',
  'partner.pay.calc.since.many':
    '{{names}} sont au cabinet depuis le {{date}}, après un changement de cabinet traité par 1vest à leur demande : {{days}} jours.',
  'partner.pay.sheet.fund': 'Fonds',
  'partner.pay.sheet.class': 'Part',
  'partner.pay.sheet.client': 'Client',
  'partner.pay.sheet.via': 'Via',
  'partner.pay.sheet.base': 'Assiette (€)',
  'partner.pay.sheet.rate': 'Taux annuel (%)',
  'partner.pay.sheet.days': 'Jours',
  'partner.pay.sheet.amount': 'Montant HT (€)',
  'partner.pay.banner.billing': 'Voir la facturation',
  'partner.pay.banner.write': 'Écrire à 1vest',
  'partner.pay.banner.registration':
    "Paiements suspendus : le cabinet n'est plus immatriculé à l'ORIAS.",
  'partner.pay.banner.registration.text':
    "1vest ne paie aucun relevé tant que l'immatriculation du cabinet n'est pas rétablie. Les rétrocessions continuent d'être calculées et les relevés d'être émis.",
  'partner.pay.statements.none.text':
    "Le premier relevé, celui du {{period}}, sera émis le {{date}}. Un e-mail vous prévient qu'il est disponible ; il ne contient jamais de montant.",
  'partner.pay.current.meta.none': 'Aucun encours rétrocédé depuis le {{from}}',
  'partner.pay.fees.meta.none': 'Aucune souscription aux parts émises',
  'partner.pay.assets.none.text':
    "Une souscription y entre à l'émission de ses parts. Les souscriptions qu'un client fait seul, même montrées au cabinet, n'y entrent jamais.",
  'partner.pay.waiting.nothing':
    "Rien n'attend le cabinet. Le prochain relevé, celui du {{period}}, sera émis le {{date}}.",
  'partner.pay.validate.already': 'Cette facture est déjà validée.',
  'partner.pay.validate.already.text':
    "Elle l'a été depuis une autre session. La page affiche maintenant son état.",
  'partner.pay.validate.closed': 'Cette facture ne peut plus être validée.',
  'partner.pay.validate.closed.firm_invoice':
    "Une facture du cabinet a été déposée pour ce relevé ; c'est elle que 1vest examine.",
  'partner.pay.validate.closed.billing_missing': "Le régime de TVA du cabinet n'est pas renseigné.",
  'partner.pay.validate.failed': "La validation n'a pas abouti.",
  'partner.pay.validate.failed.text': "Rien n'a changé. Réessayez dans un instant.",
  'partner.pay.invoice.deposited': 'Voir la facture déposée',
  'partner.pay.invoice.pending':
    'La facture sera établie au nom du cabinet dès que son régime de TVA est renseigné. Vous pouvez aussi déposer la vôtre.',
  'partner.pay.payment.verified.todo': 'À vérifier',
  'partner.pay.payment.unverified.note':
    '1vest vérifie ce compte avant le premier paiement. Le relevé reste en attente jusque-là.',
  'partner.pay.payment.missing.note':
    'La dirigeante ou le dirigeant du cabinet les renseigne dans « Le cabinet », bloc « Facturation ». Aucun paiement ne part avant.',
  'partner.pay.payment.fill': 'Renseigner la facturation',
  'partner.pay.pdf.statement.title': 'Relevé de rétrocessions',
  'partner.pay.pdf.statement.number': 'Relevé n° {{number}} (fictif)',
  'partner.pay.pdf.statement.issued': 'Émis le {{date}}',
  'partner.pay.pdf.statement.period': '{{quarter}}, du {{from}} au {{to}}',
  'partner.pay.pdf.statement.by': 'Établi par',
  'partner.pay.pdf.statement.for': 'Pour le cabinet',
  'partner.pay.pdf.statement.column.who': 'Fonds et part, client et souscripteur',
  'partner.pay.pdf.statement.column.base': 'Assiette',
  'partner.pay.pdf.statement.column.rate': 'Taux annuel',
  'partner.pay.pdf.statement.column.days': 'Jours',
  'partner.pay.pdf.statement.column.amount': 'Montant',
  'partner.pay.pdf.statement.group.nav_share':
    'Assiette : valeur des parts au {{date}} · taux annuel {{rate}}',
  'partner.pay.pdf.statement.group.subscriptions_net':
    'Assiette : souscriptions, nettes des rachats · taux annuel {{rate}}',
  'partner.pay.pdf.statement.group.min_subscriptions_nav':
    'Assiette : souscriptions, période de blocage · taux annuel {{rate}}',
  'partner.pay.pdf.statement.group.nav_pro_rata_subscriptions':
    'Assiette : valeur des parts au prorata des souscriptions · taux annuel {{rate}}',
  'partner.pay.pdf.statement.total': 'Total hors taxes, {{lines}} lignes',
  'partner.pay.pdf.statement.vat': 'TVA à {{rate}}',
  'partner.pay.pdf.statement.gross': 'Total toutes taxes comprises',
  'partner.pay.pdf.statement.vat.none':
    'TVA non applicable, article 293 B du code général des impôts',
  'partner.pay.pdf.statement.nav':
    "Pour {{fund}}, l'assiette est le nombre de parts multiplié par la dernière valeur liquidative publiée du trimestre, {{nav}} le {{date}}.",
  'partner.pay.pdf.statement.since':
    '{{names}} {{verb}} au cabinet depuis le {{date}} : {{days}} jours.',
  'partner.pay.pdf.statement.since.one': 'est',
  'partner.pay.pdf.statement.since.many': 'sont',
  'partner.pay.pdf.statement.invoiced':
    "Ces montants sont facturés par la facture d'autofacturation {{number}}, payée une fois le relevé approuvé.",
  'partner.pay.pdf.statement.footer':
    'Rétrocessions versées selon la convention de distribution entre 1vest Asset Management et {{firm}}. Elles figurent dans le relevé annuel des frais remis à chaque client.',
  'partner.pay.pdf.statement.file': 'Releve-retrocessions',
  'partner.pay.pdf.own': 'En nom propre',
  'partner.pay.pdf.onevest.status':
    "Société de gestion de portefeuille, agréée par l'AMF sous le n° GP-00000",
  'partner.pay.pdf.onevest.address': '[Adresse du siège]',
  'partner.pay.pdf.onevest.ids': 'SIREN [à reprendre] · TVA intracommunautaire [à reprendre]',
  'partner.pay.pdf.firm.status': '{{form}} · {{status}}, ORIAS n° {{orias}} (fictif)',
  'partner.pay.pdf.firm.ids': 'SIREN {{siren}} · TVA {{vat}} (fictifs)',
  'partner.pay.pdf.firm.address': '{{address}} (fictive)',
  'partner.pay.pdf.invoice.title': 'Facture n° {{number}}',
  'partner.pay.pdf.invoice.stamp': 'Autofacturation',
  'partner.pay.pdf.invoice.lead':
    "Facture établie par 1vest Asset Management, au nom et pour le compte {{of}}, selon le mandat d'autofacturation de la convention de distribution.",
  'partner.pay.pdf.invoice.supplier': 'Fournisseur, au nom duquel la facture est émise',
  'partner.pay.pdf.invoice.customer': 'Client, qui établit la facture',
  'partner.pay.pdf.invoice.date': "Date d'émission",
  'partner.pay.pdf.invoice.period': 'Période',
  'partner.pay.pdf.invoice.period.value': 'Du {{from}} au {{to}}',
  'partner.pay.pdf.invoice.nature': "Nature de l'opération",
  'partner.pay.pdf.invoice.nature.value': 'Prestation de services',
  'partner.pay.pdf.invoice.reference': 'Référence',
  'partner.pay.pdf.invoice.reference.value': 'Relevé de rétrocessions n° {{number}} (fictif)',
  'partner.pay.pdf.invoice.due': 'Échéance',
  'partner.pay.pdf.invoice.due.value':
    "Paiement par virement dans le mois qui suit l'approbation du relevé par 1vest",
  'partner.pay.pdf.invoice.account': 'Compte à créditer',
  'partner.pay.pdf.invoice.account.value': '{{country}} •••• •••• {{end}}, au nom {{of}}',
  'partner.pay.pdf.invoice.column.item': 'Désignation',
  'partner.pay.pdf.invoice.column.quantity': 'Quantité',
  'partner.pay.pdf.invoice.column.price': 'Prix unitaire HT',
  'partner.pay.pdf.invoice.column.vat': 'TVA',
  'partner.pay.pdf.invoice.column.amount': 'Montant HT',
  'partner.pay.pdf.invoice.item': 'Rétrocessions sur frais de gestion, {{fund}}, part {{code}}',
  'partner.pay.pdf.invoice.item.note': '{{quarter}} · {{lines}} lignes du relevé',
  'partner.pay.pdf.invoice.net': 'Total hors taxes',
  'partner.pay.pdf.invoice.gross': 'Total toutes taxes comprises, net à payer',
  'partner.pay.pdf.invoice.terms':
    "Pas d'escompte pour paiement anticipé. En cas de retard de paiement : pénalités au taux de [taux prévu par la convention] et indemnité forfaitaire de 40 € pour frais de recouvrement (articles L. 441-10 et D. 441-5 du code de commerce).",
  'partner.pay.pdf.invoice.accept':
    "Le cabinet accepte cette facture en la validant dans l'espace partenaires. S'il la conteste, il dépose sa propre facture, qui remplace celle-ci.",
  'partner.pay.pdf.invoice.footer':
    'Autofacturation : facture émise par le client au nom et pour le compte du fournisseur (article 289, I-2 du code général des impôts). Le fournisseur reste redevable de la TVA facturée.',
  'partner.pay.pdf.invoice.file': 'Facture',
  'partner.pay.pdf.page': 'Page {{n}} sur {{total}}',
  'partner.pay.pdf.statement.group.min_subscriptions_nav.after':
    'Assiette : souscriptions ou valeur des parts au {{date}}, la plus basse · taux annuel {{rate}}',
  'partner.pay.pdf.statement.issuer': '1vest Asset Management',
  'partner.pay.pdf.class': 'part {{code}}',
  'partner.pay.deposit': 'Déposer ma facture',
  'partner.pay.view_invoice': 'Voir la facture',
  'partner.pay.deposit.text':
    'Elle remplace la facture établie par 1vest pour ce relevé. Son numéro et son montant en sont lus ; le montant doit être celui du relevé : {{amount}} toutes taxes comprises.',
  'partner.pay.deposit.drop': 'Déposez la facture du cabinet ici',
  'partner.pay.deposit.over': "Déposez la facture pour l'envoyer",
  'partner.pay.deposit.hint': 'PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
  'partner.pay.deposit.reading': 'Lecture de la facture…',
  'partner.pay.deposit.read': 'Lue automatiquement',
  'partner.pay.deposit.number': 'Numéro de facture',
  'partner.pay.deposit.amount': 'Montant toutes taxes comprises',
  'partner.pay.deposit.mark': 'Lu sur la facture',
  'partner.pay.deposit.submit': 'Déposer',
  'partner.pay.deposit.cancel': 'Annuler',
  'partner.pay.deposit.remove': 'Retirer la facture',
  'partner.pay.deposit.mismatch':
    'Montant lu sur la facture. Le relevé est de {{amount}} toutes taxes comprises, dont {{vat}} de TVA.',
  'partner.pay.deposit.differs':
    'Le relevé est de {{amount}} toutes taxes comprises, dont {{vat}} de TVA.',
  'partner.pay.deposit.required': 'Renseignez ce champ.',
  'partner.pay.deposit.unread':
    "Rien n'a pu être lu avec certitude : saisissez le numéro et le montant.",
  'partner.pay.deposit.failed':
    "Le dépôt n'a pas abouti. Rien n'a changé ; réessayez dans un instant.",
  'partner.pay.deposit.closed':
    "Ce relevé n'attend plus de facture. La page affiche maintenant son état.",
  'partner.pay.deposit.done': "Facture déposée. 1vest l'examine.",
  'partner.pay.file.unavailable':
    'La lecture est indisponible pour le moment. Réessayez dans un instant.',
  'partner.pay.file.daily_cap': 'Vous avez atteint le nombre de dépôts du jour. Réessayez demain.',
  'partner.pay.file.content': "Ce fichier n'est pas un PDF, un JPEG, un PNG ou un HEIC lisible.",
}

export const partnerPayEn: Record<keyof typeof partnerPayFr, string> = {
  'partner.pay.title': 'Remuneration',
  'partner.pay.lead':
    'What 1vest pays {{firm}} under the agreement in force since {{date}}. The firm is paid, never an individual adviser.',
  'partner.pay.lead.none':
    'What 1vest pays {{firm}}. The firm is paid, never an individual adviser.',
  'partner.pay.reserved': 'Reserved for the head of the firm.',
  'partner.pay.reserved.text':
    "The firm's remuneration is followed by {{head}}. The remuneration earned on each client stays in their file.",
  'partner.pay.quarter.1': 'Q1 {{year}}',
  'partner.pay.quarter.2': 'Q2 {{year}}',
  'partner.pay.quarter.3': 'Q3 {{year}}',
  'partner.pay.quarter.4': 'Q4 {{year}}',
  'partner.pay.quarter.short.1': 'Q1',
  'partner.pay.quarter.short.2': 'Q2',
  'partner.pay.quarter.short.3': 'Q3',
  'partner.pay.quarter.short.4': 'Q4',
  'partner.pay.and': ' and ',
  'partner.pay.banner.attestation':
    'The {{period}} statement is waiting for your {{year}} yearly attestation.',
  'partner.pay.banner.attestation.invoice':
    'Its invoice, issued on {{date}}, is also to be validated.',
  'partner.pay.banner.bank': 'Bank details to be confirmed.',
  'partner.pay.banner.bank.text':
    'The account to be credited changed on {{date}}; 1vest checks it before any payment.',
  'partner.pay.banner.bank.text.undated':
    '1vest has not checked the account to credit yet; no payment leaves before it does.',
  'partner.pay.banner.suspended': 'Distribution agreement suspended.',
  'partner.pay.banner.suspended.text':
    'No statement is paid until it is in force again. Contact your 1vest representative.',
  'partner.pay.current': 'Earned this quarter',
  'partner.pay.current.meta': 'From {{from}} to {{to}}, estimate',
  'partner.pay.paid': 'Retrocessions paid in {{year}}',
  'partner.pay.paid.meta.one': 'Before tax, {{quarters}} statement',
  'partner.pay.paid.meta.many': 'Before tax, {{quarters}} statements',
  'partner.pay.paid.meta.none': 'No statement paid this year',
  'partner.pay.fees': 'Entry fees received in {{year}}',
  'partner.pay.fees.meta.one': 'On {{count}} subscription with units issued',
  'partner.pay.fees.meta.many': 'On {{count}} subscriptions with units issued',
  'partner.pay.waiting': 'What the firm needs to do',
  'partner.pay.waiting.attestation': 'Yearly attestation to send',
  'partner.pay.waiting.attestation.meta': 'Year {{year}} · every payment waits for it',
  'partner.pay.waiting.invoice': 'Invoice to validate',
  'partner.pay.waiting.invoice.meta':
    '{{period}} statement · invoice drawn up by 1vest on behalf of the firm',
  'partner.pay.statements': 'Retrocession statements',
  'partner.pay.statements.hint': 'One statement per quarter',
  'partner.pay.statements.col.period': 'Statement',
  'partner.pay.statements.col.issued': 'Issued on',
  'partner.pay.statements.col.amount': 'Amount before tax',
  'partner.pay.statements.col.state': 'Status',
  'partner.pay.statements.since': 'From {{date}}, the date of the agreement',
  'partner.pay.statements.paid_on': 'On {{date}}',
  'partner.pay.statements.note':
    'Statuses: issued, invoice received, approved, paid; "On hold" with its reason. An e-mail tells you a statement is available; it never holds an amount.',
  'partner.pay.statements.none': 'No statement yet.',
  'partner.pay.status.issued': 'Issued',
  'partner.pay.status.invoice_received': 'Invoice received',
  'partner.pay.status.approved': 'Approved',
  'partner.pay.status.paid': 'Paid',
  'partner.pay.status.held': 'On hold',
  'partner.pay.hold.attestation_missing': 'Yearly attestation to send',
  'partner.pay.hold.bank_details_unverified': 'Bank details to be confirmed',
  'partner.pay.hold.agreement_not_in_force': 'Agreement suspended',
  'partner.pay.hold.firm_not_registered': "Firm's registration to be restored",
  'partner.pay.assets': 'Holdings that earn a retrocession',
  'partner.pay.assets.badge': 'Example rates',
  'partner.pay.assets.caption': 'Holdings by fund and unit class',
  'partner.pay.assets.col.class': 'Fund and class',
  'partner.pay.assets.col.base': 'Base',
  'partner.pay.assets.col.amount': 'Base amount',
  'partner.pay.assets.col.agreement': 'Agreement rate',
  'partner.pay.assets.col.rule': 'Fund regulations rate',
  'partner.pay.assets.col.current': 'Earned this quarter',
  'partner.pay.assets.total': 'Total, from {{from}} to {{to}}',
  'partner.pay.assets.note':
    "The demonstration's rates are invented, never above the rate published in each fund's regulations, shown beside them.",
  'partner.pay.assets.none': 'No holding earns a retrocession this quarter.',
  'partner.pay.class': '{{fund}}, class {{code}}',
  'partner.pay.base.nav_share': 'Value of the units, at {{date}}',
  'partner.pay.base.subscriptions_net': 'Subscriptions, net of redemptions',
  'partner.pay.base.min_subscriptions_nav': 'Subscriptions, during the lock-up period',
  'partner.pay.base.nav_pro_rata_subscriptions': 'Value of the units, pro rata of subscriptions',
  'partner.pay.rate.agreement': '{{share}} of the management fee of {{fee}} a year',
  'partner.pay.rate.rule.max': '{{max}} at most',
  'partner.pay.rate.rule.exact': '{{max}}',
  'partner.pay.rate.rule.pure.max':
    '{{rate}} at most for direct registered holdings (nominatif pur), until {{date}}',
  'partner.pay.rate.rule.pure.exact':
    '{{rate}} for direct registered holdings (nominatif pur), until {{date}}',
  'partner.pay.statement.number': '{{number}} (fictitious)',
  'partner.pay.statement.caption':
    'Statement lines, by fund and class, then by household, client and subscriber',
  'partner.pay.statement.who': 'Fund and class, client and subscriber',
  'partner.pay.statement.group.nav_share':
    'Value of the units at {{date}} · yearly rate {{rate}} of the base',
  'partner.pay.statement.group.subscriptions_net':
    'Subscriptions, net of redemptions · yearly rate {{rate}} of the base',
  'partner.pay.statement.group.min_subscriptions_nav':
    'Subscriptions, lock-up period · yearly rate {{rate}} of the base',
  'partner.pay.statement.group.nav_pro_rata_subscriptions':
    'Value of the units pro rata of subscriptions · yearly rate {{rate}} of the base',
  'partner.pay.statement.own': 'In their own name',
  'partner.pay.statement.via': 'Through {{company}}',
  'partner.pay.statement.since': 'with the firm since {{date}}',
  'partner.pay.notice.attestation_missing': 'Payment on hold: yearly attestation to send',
  'partner.pay.notice.attestation_missing.text':
    "1vest pays this statement once your firm's {{year}} yearly attestation is received.",
  'partner.pay.notice.attestation_missing.validate': 'You can validate the invoice now.',
  'partner.pay.notice.bank_details_unverified': 'Payment on hold: bank details to be confirmed',
  'partner.pay.notice.bank_details_unverified.text':
    '1vest checks the account to credit before paying this statement.',
  'partner.pay.notice.agreement_not_in_force': 'Payment on hold: distribution agreement suspended',
  'partner.pay.notice.agreement_not_in_force.text':
    '1vest pays no statement until the agreement is in force again.',
  'partner.pay.notice.firm_not_registered': "Payment on hold: firm's registration to be restored",
  'partner.pay.notice.firm_not_registered.text':
    'The firm no longer appears on the ORIAS register. 1vest pays no statement until the registration is restored.',
  'partner.pay.actions.issued':
    '1vest has drawn up the invoice on behalf of your firm. Validate it, or upload your own.',
  'partner.pay.actions.validate': 'Validate the invoice',
  'partner.pay.actions.approved': "The payment is scheduled to the firm's account.",
  'partner.pay.actions.paid': 'Paid on {{date}} to the account ending in {{end}}.',
  'partner.pay.side': 'Invoice and payment',
  'partner.pay.invoice': 'Invoice',
  'partner.pay.invoice.title': 'Invoice {{number}}',
  'partner.pay.invoice.meta': '{{amount}} · on behalf {{of}}',
  'partner.pay.invoice.validated': 'Validated by {{name}} on {{date}} at {{time}}',
  'partner.pay.invoice.received': 'Received on {{date}} at {{time}}',
  'partner.pay.invoice.next':
    'Next step: approval by 1vest, then payment within the following month.',
  'partner.pay.invoice.next.attestation':
    'The statement stays on hold until the {{year}} yearly attestation is received.',
  'partner.pay.payment': 'Payment',
  'partner.pay.payment.account': 'Account to be credited',
  'partner.pay.payment.account.value': '{{country}} •••• •••• {{end}}',
  'partner.pay.payment.verified': 'Checked by 1vest',
  'partner.pay.payment.verified.value': 'On {{date}}',
  'partner.pay.payment.vat': 'VAT regime',
  'partner.pay.payment.vat.standard': 'Liable, {{rate}}',
  'partner.pay.payment.vat.franchise': 'Basic exemption',
  'partner.pay.payment.none': 'Not provided',
  'partner.pay.payment.note': 'Payment after approval by 1vest, within the following month.',
  'partner.pay.calc': 'Calculation',
  'partner.pay.calc.formula': 'Amount = base × yearly rate × days ÷ 365.',
  'partner.pay.calc.nav':
    '{{fund}}: number of units × last net asset value published in the quarter, {{nav}} on {{date}}.',
  'partner.pay.calc.rates': "Example rates, below the maximum of each fund's regulations.",
  'partner.pay.calc.since.one':
    '{{names}} has been with the firm since {{date}}, after a change of firm 1vest handled at their request: {{days}} days.',
  'partner.pay.calc.since.many':
    '{{names}} have been with the firm since {{date}}, after a change of firm 1vest handled at their request: {{days}} days.',
  'partner.pay.sheet.fund': 'Fund',
  'partner.pay.sheet.class': 'Class',
  'partner.pay.sheet.client': 'Client',
  'partner.pay.sheet.via': 'Via',
  'partner.pay.sheet.base': 'Base (€)',
  'partner.pay.sheet.rate': 'Yearly rate (%)',
  'partner.pay.sheet.days': 'Days',
  'partner.pay.sheet.amount': 'Amount excl. VAT (€)',
  'partner.pay.banner.billing': 'See billing details',
  'partner.pay.banner.write': 'Write to 1vest',
  'partner.pay.banner.registration':
    'Payments suspended: the firm is no longer registered with ORIAS.',
  'partner.pay.banner.registration.text':
    "1vest pays no statement until the firm's registration is restored. Retrocessions are still computed and statements still issued.",
  'partner.pay.statements.none.text':
    'The first statement, for the {{period}}, will be issued on {{date}}. An e-mail tells you it is available; it never holds an amount.',
  'partner.pay.current.meta.none': 'No holding earning a retrocession since {{from}}',
  'partner.pay.fees.meta.none': 'No subscription with units issued',
  'partner.pay.assets.none.text':
    'A subscription comes in when its units are issued. Subscriptions a client makes alone, even shown to the firm, never do.',
  'partner.pay.waiting.nothing':
    'Nothing is waiting for the firm. The next statement, for the {{period}}, will be issued on {{date}}.',
  'partner.pay.validate.already': 'This invoice is already validated.',
  'partner.pay.validate.already.text':
    'It was validated from another session. The page now shows its state.',
  'partner.pay.validate.closed': 'This invoice can no longer be validated.',
  'partner.pay.validate.closed.firm_invoice':
    'An invoice of the firm was deposited for this statement; it is the one 1vest reviews.',
  'partner.pay.validate.closed.billing_missing': "The firm's VAT regime is not filled in.",
  'partner.pay.validate.failed': 'The validation did not go through.',
  'partner.pay.validate.failed.text': 'Nothing has changed. Try again in a moment.',
  'partner.pay.invoice.deposited': 'See the deposited invoice',
  'partner.pay.invoice.pending':
    "The invoice will be drawn up in the firm's name once its VAT regime is filled in. You can also deposit your own.",
  'partner.pay.payment.verified.todo': 'To be checked',
  'partner.pay.payment.unverified.note':
    '1vest checks this account before the first payment. The statement waits until then.',
  'partner.pay.payment.missing.note':
    "The firm's head fills them in under “The firm”, “Billing” box. No payment leaves before.",
  'partner.pay.payment.fill': 'Fill in billing details',
  'partner.pay.pdf.statement.title': 'Retrocession statement',
  'partner.pay.pdf.statement.number': 'Statement no. {{number}} (fictitious)',
  'partner.pay.pdf.statement.issued': 'Issued on {{date}}',
  'partner.pay.pdf.statement.period': '{{quarter}}, from {{from}} to {{to}}',
  'partner.pay.pdf.statement.by': 'Drawn up by',
  'partner.pay.pdf.statement.for': 'For the firm',
  'partner.pay.pdf.statement.column.who': 'Fund and class, client and subscriber',
  'partner.pay.pdf.statement.column.base': 'Base',
  'partner.pay.pdf.statement.column.rate': 'Yearly rate',
  'partner.pay.pdf.statement.column.days': 'Days',
  'partner.pay.pdf.statement.column.amount': 'Amount',
  'partner.pay.pdf.statement.group.nav_share':
    'Base: value of the units on {{date}} · yearly rate {{rate}}',
  'partner.pay.pdf.statement.group.subscriptions_net':
    'Base: subscriptions, net of redemptions · yearly rate {{rate}}',
  'partner.pay.pdf.statement.group.min_subscriptions_nav':
    'Base: subscriptions, lock-up period · yearly rate {{rate}}',
  'partner.pay.pdf.statement.group.nav_pro_rata_subscriptions':
    'Base: value of the units pro rata of subscriptions · yearly rate {{rate}}',
  'partner.pay.pdf.statement.total': 'Total excluding VAT, {{lines}} lines',
  'partner.pay.pdf.statement.vat': 'VAT at {{rate}}',
  'partner.pay.pdf.statement.gross': 'Total including VAT',
  'partner.pay.pdf.statement.vat.none': 'VAT not applicable, article 293 B of the French tax code',
  'partner.pay.pdf.statement.nav':
    'For {{fund}}, the base is the number of units times the last net asset value published in the quarter, {{nav}} on {{date}}.',
  'partner.pay.pdf.statement.since':
    '{{names}} {{verb}} with the firm since {{date}}: {{days}} days.',
  'partner.pay.pdf.statement.since.one': 'has been',
  'partner.pay.pdf.statement.since.many': 'have been',
  'partner.pay.pdf.statement.invoiced':
    'These amounts are billed by self-billed invoice {{number}}, paid once the statement is approved.',
  'partner.pay.pdf.statement.footer':
    'Retrocessions paid under the distribution agreement between 1vest Asset Management and {{firm}}. They appear in the yearly statement of costs given to each client.',
  'partner.pay.pdf.statement.file': 'Retrocession-statement',
  'partner.pay.pdf.own': 'In own name',
  'partner.pay.pdf.onevest.status':
    'Portfolio management company, licensed by the AMF under no. GP-00000',
  'partner.pay.pdf.onevest.address': '[Registered office address]',
  'partner.pay.pdf.onevest.ids': 'SIREN [to be filled in] · EU VAT number [to be filled in]',
  'partner.pay.pdf.firm.status': '{{form}} · {{status}}, ORIAS no. {{orias}} (fictitious)',
  'partner.pay.pdf.firm.ids': 'SIREN {{siren}} · VAT {{vat}} (fictitious)',
  'partner.pay.pdf.firm.address': '{{address}} (fictitious)',
  'partner.pay.pdf.invoice.title': 'Invoice no. {{number}}',
  'partner.pay.pdf.invoice.stamp': 'Self-billing',
  'partner.pay.pdf.invoice.lead':
    'Invoice drawn up by 1vest Asset Management, in the name and on behalf of {{firm}}, under the self-billing mandate of the distribution agreement.',
  'partner.pay.pdf.invoice.supplier': 'Supplier, in whose name the invoice is issued',
  'partner.pay.pdf.invoice.customer': 'Customer, who draws up the invoice',
  'partner.pay.pdf.invoice.date': 'Date of issue',
  'partner.pay.pdf.invoice.period': 'Period',
  'partner.pay.pdf.invoice.period.value': 'From {{from}} to {{to}}',
  'partner.pay.pdf.invoice.nature': 'Nature of the transaction',
  'partner.pay.pdf.invoice.nature.value': 'Supply of services',
  'partner.pay.pdf.invoice.reference': 'Reference',
  'partner.pay.pdf.invoice.reference.value': 'Retrocession statement no. {{number}} (fictitious)',
  'partner.pay.pdf.invoice.due': 'Due',
  'partner.pay.pdf.invoice.due.value':
    'Payment by transfer within the month after 1vest approves the statement',
  'partner.pay.pdf.invoice.account': 'Account to credit',
  'partner.pay.pdf.invoice.account.value': '{{country}} •••• •••• {{end}}, in the name of {{firm}}',
  'partner.pay.pdf.invoice.column.item': 'Description',
  'partner.pay.pdf.invoice.column.quantity': 'Quantity',
  'partner.pay.pdf.invoice.column.price': 'Unit price excl. VAT',
  'partner.pay.pdf.invoice.column.vat': 'VAT',
  'partner.pay.pdf.invoice.column.amount': 'Amount excl. VAT',
  'partner.pay.pdf.invoice.item': 'Retrocessions on management fees, {{fund}}, class {{code}}',
  'partner.pay.pdf.invoice.item.note': '{{quarter}} · {{lines}} lines of the statement',
  'partner.pay.pdf.invoice.net': 'Total excluding VAT',
  'partner.pay.pdf.invoice.gross': 'Total including VAT, net payable',
  'partner.pay.pdf.invoice.terms':
    'No discount for early payment. Late payment: penalties at [rate set by the agreement] and a fixed fee of €40 for recovery costs (articles L. 441-10 and D. 441-5 of the French commercial code).',
  'partner.pay.pdf.invoice.accept':
    'The firm accepts this invoice by validating it in the partner space. If it disputes it, it deposits its own invoice, which replaces this one.',
  'partner.pay.pdf.invoice.footer':
    'Self-billing: invoice issued by the customer in the name and on behalf of the supplier (article 289, I-2 of the French tax code). The supplier remains liable for the VAT invoiced.',
  'partner.pay.pdf.invoice.file': 'Invoice',
  'partner.pay.pdf.page': 'Page {{n}} of {{total}}',
  'partner.pay.pdf.statement.group.min_subscriptions_nav.after':
    'Base: subscriptions or value of the units on {{date}}, the lower · yearly rate {{rate}}',
  'partner.pay.pdf.statement.issuer': '1vest Asset Management',
  'partner.pay.pdf.class': 'class {{code}}',
  'partner.pay.deposit': 'Deposit my invoice',
  'partner.pay.view_invoice': 'See the invoice',
  'partner.pay.deposit.text':
    "It replaces the invoice 1vest drew up for this statement. Its number and amount are read from it; the amount must be the statement's: {{amount}} including VAT.",
  'partner.pay.deposit.drop': "Drop the firm's invoice here",
  'partner.pay.deposit.over': 'Drop the invoice to send it',
  'partner.pay.deposit.hint': 'PDF, JPEG, PNG or HEIC, 20 MB at most',
  'partner.pay.deposit.reading': 'Reading the invoice…',
  'partner.pay.deposit.read': 'Read automatically',
  'partner.pay.deposit.number': 'Invoice number',
  'partner.pay.deposit.amount': 'Amount including VAT',
  'partner.pay.deposit.mark': 'Read on the invoice',
  'partner.pay.deposit.submit': 'Deposit',
  'partner.pay.deposit.cancel': 'Cancel',
  'partner.pay.deposit.remove': 'Remove the invoice',
  'partner.pay.deposit.mismatch':
    'Amount read on the invoice. The statement is {{amount}} including VAT, of which {{vat}} VAT.',
  'partner.pay.deposit.differs': 'The statement is {{amount}} including VAT, of which {{vat}} VAT.',
  'partner.pay.deposit.required': 'Fill in this field.',
  'partner.pay.deposit.unread':
    'Nothing could be read with certainty: type the number and the amount.',
  'partner.pay.deposit.failed':
    'The deposit did not go through. Nothing changed; try again in a moment.',
  'partner.pay.deposit.closed':
    'This statement no longer waits for an invoice. The page now shows its state.',
  'partner.pay.deposit.done': 'Invoice deposited. 1vest reviews it.',
  'partner.pay.file.unavailable': 'Reading is unavailable for now. Try again in a moment.',
  'partner.pay.file.daily_cap': "You have reached today's number of uploads. Try again tomorrow.",
  'partner.pay.file.content': 'This file is not a readable PDF, JPEG, PNG or HEIC.',
}

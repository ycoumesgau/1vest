// Texts of BO-51 « Rémunération » (D3 v145 `BO-51-remuneration`, `BO-51-compte`,
// `BO-51-compte-verifier`, `BO-51-compte-verifie`). English beside every French text.
export const backofficeFirmRemunerationFr = {
  'bo.firm.tab.remuneration': 'Rémunération',
  'bo.firm.rem.unavailable':
    'Les relevés et l’attestation du cabinet ne s’affichent pas pour le moment',
  // The banner of the statements held (D3 v182 `BO-51-remuneration-retenues`, v183).
  'bo.firm.rem.banner.one.today': '1 relevé retenu depuis aujourd’hui',
  'bo.firm.rem.banner.one.day': '1 relevé retenu depuis 1 jour',
  'bo.firm.rem.banner.one.days': '1 relevé retenu depuis {{n}} jours',
  'bo.firm.rem.banner.many.today': '{{count}} relevés retenus, le plus ancien depuis aujourd’hui',
  'bo.firm.rem.banner.many.day': '{{count}} relevés retenus, le plus ancien depuis 1 jour',
  'bo.firm.rem.banner.many.days': '{{count}} relevés retenus, le plus ancien depuis {{n}} jours',
  'bo.firm.rem.banner.statement': 'Le relevé du {{quarter}}',
  'bo.firm.rem.banner.statement.approved': 'Le relevé du {{quarter}}, approuvé le {{date}},',
  'bo.firm.rem.banner.why.attestation_missing':
    '{{statement}} attend l’attestation annuelle {{year}} du cabinet. Il reprend dès qu’elle est reçue.',
  'bo.firm.rem.banner.why.account_missing':
    '{{statement}} attend un compte de facturation : le cabinet n’en a pas encore donné. Il reprend quand le cabinet en a donné un et que vous l’avez vérifié.',
  'bo.firm.rem.banner.why.account_to_check':
    '{{statement}} attend la vérification du nouveau compte de facturation, changé par le cabinet le {{date}}. Il reprend dès que vous l’avez vérifié.',
  'bo.firm.rem.banner.why.account_refused':
    '{{statement}} attend un autre compte de facturation : celui du {{changed}} a été refusé le {{date}}. Il reprend quand le cabinet en a donné un autre et qu’il est vérifié.',
  'bo.firm.rem.banner.why.agreement_none':
    '{{statement}} attend une convention en vigueur : aucune ne couvre la période. Il ne part pas tant qu’aucune convention ne la couvre.',
  'bo.firm.rem.banner.why.agreement_ended':
    '{{statement}} attend une convention en vigueur : celle du cabinet a pris fin le {{date}}. Il ne part pas tant qu’aucune convention ne couvre la période.',
  'bo.firm.rem.banner.why.agreement_suspended':
    '{{statement}} attend la fin de la suspension du cabinet, depuis le {{date}}. Il reprend dès que la suspension est levée.',
  'bo.firm.rem.banner.why.agreement_suspended.reason':
    '{{statement}} attend la fin de la suspension du cabinet, depuis le {{date}} (motif : {{reason}}). Il reprend dès que la suspension est levée.',
  'bo.firm.rem.banner.why.firm_not_registered':
    '{{statement}} attend que le cabinet soit de nouveau inscrit à l’ORIAS ; il ne l’est plus depuis le {{date}}. Il reprend à sa réinscription.',
  'bo.firm.rem.banner.list.suspended':
    'Cabinet suspendu depuis le {{date}} : {{numbers}}. Ils reprennent quand la suspension est levée.',
  'bo.firm.rem.banner.list.suspended.one':
    'Cabinet suspendu depuis le {{date}} : {{numbers}}. Il reprend quand la suspension est levée.',
  'bo.firm.rem.banner.list.to_check':
    'Compte de facturation changé par le cabinet le {{date}}, à vérifier : {{numbers}}, qui seront payés sur ce compte.',
  'bo.firm.rem.banner.list.to_check.one':
    'Compte de facturation changé par le cabinet le {{date}}, à vérifier : {{numbers}}, qui sera payé sur ce compte.',
  'bo.firm.rem.banner.list.not_registered':
    'Cabinet plus inscrit à l’ORIAS depuis le {{date}} : {{numbers}}. Ils reprennent à sa réinscription.',
  'bo.firm.rem.banner.list.not_registered.one':
    'Cabinet plus inscrit à l’ORIAS depuis le {{date}} : {{numbers}}. Il reprend à sa réinscription.',
  'bo.firm.rem.banner.list.ended':
    'Convention terminée le {{date}} : {{numbers}}. Ils ne partent pas tant qu’aucune convention ne couvre leur période.',
  'bo.firm.rem.banner.list.ended.one':
    'Convention terminée le {{date}} : {{numbers}}. Il ne part pas tant qu’aucune convention ne couvre sa période.',
  // No version before the period: not drawn (D3 v195 draws an agreement ended).
  'bo.firm.rem.banner.list.none':
    'Aucune convention ne couvre leur période : {{numbers}}. Ils ne partent pas tant qu’aucune ne la couvre.',
  'bo.firm.rem.banner.list.none.one':
    'Aucune convention ne couvre sa période : {{numbers}}. Il ne part pas tant qu’aucune ne la couvre.',
  'bo.firm.rem.banner.list.refused':
    'Compte de facturation refusé le {{date}} : {{numbers}}. Ils reprennent quand le cabinet en a donné un autre et qu’il est vérifié.',
  'bo.firm.rem.banner.list.refused.one':
    'Compte de facturation refusé le {{date}} : {{numbers}}. Il reprend quand le cabinet en a donné un autre et qu’il est vérifié.',
  'bo.firm.rem.banner.list.missing':
    'Aucun compte de facturation donné : {{numbers}}. Ils reprennent quand le cabinet en a donné un et que vous l’avez vérifié.',
  'bo.firm.rem.banner.list.missing.one':
    'Aucun compte de facturation donné : {{numbers}}. Il reprend quand le cabinet en a donné un et que vous l’avez vérifié.',
  'bo.firm.rem.banner.list.attestation':
    'Attestation annuelle {{year}} non reçue : {{numbers}}. Ils reprennent dès qu’elle est reçue.',
  'bo.firm.rem.banner.list.attestation.one':
    'Attestation annuelle {{year}} non reçue : {{numbers}}. Il reprend dès qu’elle est reçue.',
  'bo.firm.rem.banner.list.all': 'Un relevé reprend quand tous ses motifs sont levés.',
  'bo.firm.rem.banner.list.all.one': 'Il reprend quand tous ses motifs sont levés.',
  'bo.firm.rem.banner.agreement': 'Voir la convention',
  // A statement's reasons in its line (D3 v180, v182).
  'bo.firm.rem.why.suspended': 'cabinet suspendu le {{date}}',
  'bo.firm.rem.why.suspended.short': 'cabinet suspendu',
  'bo.firm.rem.why.account_to_check.short': 'compte de facturation à vérifier',
  'bo.firm.rem.why.account_missing': 'aucun compte de facturation donné',
  // D3 v195 (#835): alone with its day, and short among other reasons.
  'bo.firm.rem.why.not_registered': 'cabinet plus inscrit à l’ORIAS depuis le {{date}}',
  'bo.firm.rem.why.not_registered.short': 'cabinet plus inscrit à l’ORIAS',
  'bo.firm.rem.why.ended.short': 'convention terminée',
  'bo.firm.rem.why.refused.short': 'compte de facturation refusé',
  'bo.firm.rem.why.and': ' ; ',
  'bo.firm.rem.row.then': '{{what}}. {{step}}',
  'bo.firm.rem.row.approved': 'Approuvé le {{date}}',
  'bo.firm.rem.row.approved.by': 'Approuvé le {{date}} par {{name}}',
  'bo.firm.rem.row.issued.released':
    'Facture attendue du cabinet. Retenu du {{from}} au {{to}}, jusqu’à l’attestation',
  // Statements
  'bo.firm.rem.statements': 'Relevés de rétrocession',
  'bo.firm.rem.statements.note': 'Un relevé par trimestre. Montants hors taxe.',
  'bo.firm.rem.statements.note.since':
    'Un relevé par trimestre. Montants hors taxe. Convention en vigueur depuis le {{date}}.',
  'bo.firm.rem.statements.note.not_registered':
    'Un relevé par trimestre. Montants hors taxe. Cabinet plus inscrit à l’ORIAS depuis le {{date}}.',
  'bo.firm.rem.statements.note.ended':
    'Un relevé par trimestre. Montants hors taxe. Convention terminée le {{date}}.',
  'bo.firm.rem.statements.note.suspended':
    'Un relevé par trimestre. Montants hors taxe. Convention en vigueur depuis le {{since}} ; cabinet suspendu depuis le {{date}}.',
  'bo.firm.rem.col.statement': 'Relevé',
  'bo.firm.rem.col.issued': 'Émis le',
  'bo.firm.rem.col.amount': 'Montant',
  'bo.firm.rem.col.state': 'État',
  'bo.firm.rem.col.open': 'Ouvrir',
  'bo.firm.rem.row.period': 'Du {{from}} au {{to}}',
  'bo.firm.rem.row.lines.one': '{{n}} ligne',
  'bo.firm.rem.row.lines.many': '{{n}} lignes',
  'bo.firm.rem.row.paid': 'Le {{date}}',
  'bo.firm.rem.row.paid.old': 'Le {{date}}, sur l’ancien compte',
  'bo.firm.rem.row.issued': 'Facture attendue du cabinet',
  'bo.firm.rem.open': 'Ouvrir',
  'bo.firm.rem.paid': 'Payé en {{year}}',
  // The attestation
  'bo.firm.rem.att.title': 'Attestation annuelle {{year}}',
  'bo.firm.rem.att.sent': 'Reçue, à lire',
  'bo.firm.rem.att.read': 'Lue',
  'bo.firm.rem.att.signed.f':
    'Version {{version}}, signée par {{name}}, dirigeante du cabinet, le {{date}}, avec un code.',
  'bo.firm.rem.att.signed.m':
    'Version {{version}}, signée par {{name}}, dirigeant du cabinet, le {{date}}, avec un code.',
  'bo.firm.rem.att.signed.x': 'Version {{version}}, signée par {{name}} le {{date}}, avec un code.',
  'bo.firm.rem.att.computed':
    'Les nombres sont calculés à partir des revues que le cabinet a enregistrées au fil de l’année : personne ne les a saisis.',
  'bo.firm.rem.att.read.by': 'Lue le {{date}} par {{name}}',
  'bo.firm.rem.att.facts': 'Nombres de l’attestation',
  'bo.firm.rem.att.households': 'Foyers concernés',
  'bo.firm.rem.att.households.sub':
    '{{clients}} et {{subscribers}}, avec une position qui a donné droit à une rétrocession en {{year}}',
  'bo.firm.rem.att.subscribers.one': '{{n}} souscripteur',
  'bo.firm.rem.att.subscribers.many': '{{n}} souscripteurs',
  'bo.firm.rem.att.done': 'Revue faite',
  'bo.firm.rem.att.offered_declined': 'Revue proposée, refusée par le client',
  'bo.firm.rem.att.offered_no_answer': 'Revue proposée, sans réponse',
  'bo.firm.rem.att.services': 'Services rendus',
  'bo.firm.rem.att.services.review': 'Revue annuelle proposée à chaque client',
  'bo.firm.rem.att.services.statement': 'rapport périodique sur les placements',
  'bo.firm.rem.att.services.range': 'accès à une gamme de fonds, avec des outils de suivi',
  'bo.firm.rem.att.services.and': ' ; ',
  'bo.firm.rem.att.previous': 'Attestation {{year}}',
  'bo.firm.rem.att.previous.sent': 'Reçue le {{date}}.',
  'bo.firm.rem.att.previous.read': 'Reçue le {{date}}, lue par {{name}}',
  'bo.firm.rem.att.previous.open': 'Ouvrir',
  'bo.firm.rem.att.previous.open.what': ' l’attestation {{year}}',
  'bo.firm.rem.att.mark': 'Marquer comme lue',
  'bo.error.conflict.wrong_status.corrected':
    'Le cabinet a envoyé une version corrigée entre-temps : lisez-la avant de la marquer comme lue.',
  'bo.error.conflict.wrong_status.read': 'Cette attestation est déjà marquée comme lue.',
  // The joined list
  'bo.firm.rem.list.q': 'Foyer ou client',
  'bo.firm.rem.list.q.placeholder': 'Nom',
  'bo.firm.rem.list.result': 'Résultat de la revue',
  'bo.firm.rem.list.result.all': 'Tous ({{n}})',
  'bo.firm.rem.list.result.done': 'Revue faite ({{n}})',
  'bo.firm.rem.list.result.offered_declined': 'Proposée, refusée ({{n}})',
  'bo.firm.rem.list.result.offered_no_answer': 'Proposée, sans réponse ({{n}})',
  'bo.firm.rem.list.referent': 'Conseiller référent',
  'bo.firm.rem.list.referent.all': 'Tous',
  'bo.firm.rem.list.caption': 'Liste jointe à l’attestation, foyer par foyer',
  'bo.firm.rem.list.caption.note':
    '{{households}}, {{clients}} et {{subscribers}}. Une revue d’un foyer couvre ses clients et leurs souscripteurs. Les revues proposées sans suite d’abord. Noms et dates d’exemple.',
  'bo.firm.rem.list.col.who': 'Foyer et clients',
  'bo.firm.rem.list.col.subscribers': 'Souscripteurs',
  'bo.firm.rem.list.col.referent': 'Conseiller référent',
  'bo.firm.rem.list.col.on': 'Dernière revue',
  'bo.firm.rem.list.col.outcome': 'Résultat',
  'bo.firm.rem.list.col.report': 'Compte rendu',
  'bo.firm.rem.list.own.one': 'En nom propre',
  'bo.firm.rem.list.own.many': '{{n}} en nom propre',
  'bo.firm.rem.list.companies.one': '{{n}} société',
  'bo.firm.rem.list.companies.many': '{{n}} sociétés',
  'bo.firm.rem.list.own.and': '{{own}} et {{companies}}',
  'bo.firm.rem.list.on.done': 'Le {{date}}',
  'bo.firm.rem.list.on.offered': 'Proposée le {{date}}',
  'bo.firm.rem.list.none': 'Aucun foyer ne correspond à ces filtres',
  'bo.firm.rem.channel.meeting': 'En rendez-vous',
  'bo.firm.rem.channel.video': 'En visio',
  'bo.firm.rem.channel.phone': 'Par téléphone',
  'bo.firm.rem.channel.mail': 'Par courrier',
  'bo.firm.rem.outcome.done': 'Revue faite',
  'bo.firm.rem.outcome.offered_declined': 'Proposée, refusée',
  'bo.firm.rem.outcome.offered_no_answer': 'Proposée, sans réponse',
  'bo.firm.rem.report.none': 'Non joint',
  'bo.firm.rem.report.open': 'Ouvrir',
  'bo.firm.rem.report.open.what': ' le compte rendu, {{name}}',
  // The billing account
  'bo.firm.rem.billing': 'Compte de facturation',
  'bo.firm.rem.billing.verified': 'Vérifié',
  'bo.firm.rem.billing.to_check': 'À vérifier',
  'bo.firm.rem.billing.refused': 'Refusé',
  'bo.firm.rem.billing.account': 'Compte à créditer',
  'bo.firm.rem.billing.account.value': '{{account}}, {{of}}. Fictif',
  'bo.firm.rem.billing.name': 'au nom de {{firm}}',
  'bo.firm.rem.billing.name.elided': 'au nom d’{{firm}}',
  'bo.firm.rem.billing.last': 'Dernière vérification',
  'bo.firm.rem.billing.last.value': 'Le {{date}}, par {{name}}',
  'bo.firm.rem.billing.last.changed': 'Changé par le cabinet le {{date}}',
  'bo.firm.rem.billing.changed': 'Changé le',
  'bo.firm.rem.billing.changed.value': '{{date}}, à {{time}}, par {{name}}',
  'bo.firm.rem.billing.changed.code': 'Confirmé par un code reçu par e-mail',
  'bo.firm.rem.billing.old': 'Ancien compte',
  'bo.firm.rem.billing.old.value': '{{account}}, vérifié le {{date}}',
  'bo.firm.rem.billing.old.gone': 'Plus utilisé : le cabinet l’a remplacé',
  'bo.firm.rem.billing.vat': 'Régime de TVA',
  'bo.firm.rem.billing.vat.standard': 'Assujetti, {{rate}}',
  'bo.firm.rem.billing.vat.franchise': 'Franchise en base',
  'bo.firm.rem.billing.verify': 'Vérifier le compte',
  // What the firm receives
  'bo.firm.rem.receives': 'Ce que le cabinet reçoit',
  'bo.firm.rem.receives.fees': 'Droits d’entrée',
  'bo.firm.rem.receives.fees.text':
    'Payés par le client à la souscription, puis reversés au cabinet',
  'bo.firm.rem.receives.retro': 'Rétrocession',
  'bo.firm.rem.receives.retro.review':
    'Une part des frais de gestion, tant que le client reste investi. Elle se justifie par un service rendu au client, dont la revue annuelle proposée : c’est ce qu’atteste le cabinet chaque année.',
  'bo.firm.rem.receives.retro.account':
    'Une part des frais de gestion, tant que le client reste investi, payée chaque trimestre sur le compte de facturation vérifié.',
  // D3 v180, v182: the tab's states (#770)
  'bo.firm.rem.quoted': '« {{text}} »',
  'bo.firm.record.account_to_check': 'Compte à vérifier',
  'bo.firm.record.account_to_check.said': '1 compte à vérifier',
  'bo.firm.rem.att.missing': 'Non reçue',
  'bo.firm.rem.att.owner.firm': 'Cabinet',
  'bo.firm.rem.att.missing.text':
    'Le cabinet ne l’a pas encore envoyée. Seule une version signée et envoyée compte : un brouillon commencé dans son portail ne se voit pas ici.',
  'bo.firm.rem.att.reading': 'Lecture',
  'bo.firm.rem.att.reading.value': 'Lue le {{date}}, à {{time}}, par {{name}}',
  'bo.firm.rem.att.replaces': 'Elle remplace la version {{version}} du {{date}}.',
  'bo.firm.rem.att.correction': 'Raison de la correction',
  'bo.firm.rem.att.replaced': 'Version remplacée',
  'bo.firm.rem.att.replaced.sent': 'Version {{version}}, reçue le {{date}}',
  'bo.firm.rem.att.replaced.read':
    'Version {{version}}, reçue le {{date}}, lue le {{read}} par {{name}}',
  'bo.firm.rem.att.replaced.open.what': ' la version {{version}}',
  'bo.firm.rem.att.mark.note':
    '« Marquer comme lue » enregistre votre lecture, à votre nom et à la date du jour, sans effet sur le paiement : le relevé du {{quarter}} a repris dès la réception, le {{date}}.',
  'bo.firm.rem.statements.none': 'Aucun relevé pour l’instant',
  'bo.firm.rem.statements.none.since':
    'Convention en vigueur depuis le {{date}} : le premier relevé couvrira le {{quarter}}, à son lancement.',
  'bo.firm.rem.statements.next':
    'Rien en attente : le prochain relevé, celui du {{quarter}}, sera émis au lancement du trimestre.',
  'bo.firm.rem.billing.missing': 'Aucun',
  'bo.firm.rem.billing.missing.account': 'Pas encore donné par le cabinet',
  'bo.firm.rem.billing.missing.vat': 'Pas encore donné',
  'bo.firm.rem.billing.missing.note':
    'Le cabinet le saisit dans son portail, avec un relevé d’identité bancaire ; vous le vérifiez ensuite. Aucun paiement ne part sans compte vérifié.',
  'bo.firm.rem.billing.proposed': 'Compte proposé',
  'bo.firm.rem.billing.refused.on': 'Le {{date}}, par {{name}}',
  'bo.firm.rem.billing.refused.reason': 'Motif',
  'bo.firm.rem.billing.refused.note.f':
    'La dirigeante est prévenue : elle dépose un autre RIB. Aucun paiement ne part avant qu’un autre compte soit vérifié.',
  'bo.firm.rem.billing.refused.note.m':
    'Le dirigeant est prévenu : il dépose un autre RIB. Aucun paiement ne part avant qu’un autre compte soit vérifié.',
  'bo.firm.rem.billing.verified.note':
    'Un nouveau contrôle a lieu quand le cabinet change de compte.',
  'bo.firm.rem.billing.alone':
    'Aucun relevé ne l’attend : vérifié maintenant, il servira au prochain paiement.',
  'bo.firm.rem.acc.sub.alone':
    '{{firm}}. Changé le {{date}} par {{name}}, {{role}}. Aucun relevé ne l’attend.',
  'bo.firm.rem.acc.sub.alone.paid':
    '{{firm}}. Changé le {{date}} par {{name}}, {{role}}. Aucun relevé ne l’attend : le dernier, {{number}}, a été payé le {{paid}} sur l’ancien compte.',
  'bo.firm.rem.acc.if.ok.f':
    'Le compte passe à « Vérifié » ; les prochains paiements partent sur ce compte, à commencer par le relevé du {{quarter}}. La dirigeante voit « Vérifié » dans « Le cabinet », bloc « Facturation ».',
  'bo.firm.rem.acc.if.ok.m':
    'Le compte passe à « Vérifié » ; les prochains paiements partent sur ce compte, à commencer par le relevé du {{quarter}}. Le dirigeant voit « Vérifié » dans « Le cabinet », bloc « Facturation ».',
  'bo.firm.rem.acc.if.ko.f':
    'Le compte passe à « Refusé » et la dirigeante est prévenue, avec votre motif : elle dépose un autre RIB. Aucun relevé n’est retenu aujourd’hui ; le prochain le sera tant qu’aucun compte n’est vérifié. L’ancien compte n’est pas repris, puisque le cabinet l’a remplacé.',
  'bo.firm.rem.acc.if.ko.m':
    'Le compte passe à « Refusé » et le dirigeant est prévenu, avec votre motif : il dépose un autre RIB. Aucun relevé n’est retenu aujourd’hui ; le prochain le sera tant qu’aucun compte n’est vérifié. L’ancien compte n’est pas repris, puisque le cabinet l’a remplacé.',
  'bo.firm.rem.done.verified.alone':
    'Les prochains paiements de {{firm}} partiront sur ce compte. Aucun relevé n’était en attente.',
  'bo.firm.rem.done.verified.alone.elided':
    'Les prochains paiements d’{{firm}} partiront sur ce compte. Aucun relevé n’était en attente.',
  'bo.firm.rem.done.refused.alone.f': 'La dirigeante est prévenue avec votre motif.',
  'bo.firm.rem.done.refused.alone.m': 'Le dirigeant est prévenu avec votre motif.',
}

export const backofficeFirmRemunerationEn: Record<
  keyof typeof backofficeFirmRemunerationFr,
  string
> = {
  'bo.firm.tab.remuneration': 'Remuneration',
  'bo.firm.rem.unavailable': 'The firm’s statements and attestation cannot be shown for now',
  'bo.firm.rem.banner.one.today': '1 statement held since today',
  'bo.firm.rem.banner.one.day': '1 statement held for 1 day',
  'bo.firm.rem.banner.one.days': '1 statement held for {{n}} days',
  'bo.firm.rem.banner.many.today': '{{count}} statements held, the oldest since today',
  'bo.firm.rem.banner.many.day': '{{count}} statements held, the oldest for 1 day',
  'bo.firm.rem.banner.many.days': '{{count}} statements held, the oldest for {{n}} days',
  'bo.firm.rem.banner.statement': 'The statement of the {{quarter}}',
  'bo.firm.rem.banner.statement.approved':
    'The statement of the {{quarter}}, approved on {{date}},',
  'bo.firm.rem.banner.why.attestation_missing':
    '{{statement}} waits for the firm’s yearly attestation {{year}}. It resumes as soon as it is received.',
  'bo.firm.rem.banner.why.account_missing':
    '{{statement}} waits for a billing account: the firm has not given one yet. It resumes once the firm has given one and you have checked it.',
  'bo.firm.rem.banner.why.account_to_check':
    '{{statement}} waits for the check of the new billing account, changed by the firm on {{date}}. It resumes as soon as you have checked it.',
  'bo.firm.rem.banner.why.account_refused':
    '{{statement}} waits for another billing account: the one of {{changed}} was refused on {{date}}. It resumes once the firm has given another and it is checked.',
  'bo.firm.rem.banner.why.agreement_none':
    '{{statement}} waits for an agreement in force: none covers the period. It is not paid while no agreement covers it.',
  'bo.firm.rem.banner.why.agreement_ended':
    '{{statement}} waits for an agreement in force: the firm’s ended on {{date}}. It is not paid while no agreement covers the period.',
  'bo.firm.rem.banner.why.agreement_suspended':
    '{{statement}} waits for the end of the firm’s suspension, since {{date}}. It resumes as soon as the suspension is lifted.',
  'bo.firm.rem.banner.why.agreement_suspended.reason':
    '{{statement}} waits for the end of the firm’s suspension, since {{date}} (reason: {{reason}}). It resumes as soon as the suspension is lifted.',
  'bo.firm.rem.banner.why.firm_not_registered':
    '{{statement}} waits for the firm to be registered with ORIAS again; it has not been since {{date}}. It resumes at its new registration.',
  'bo.firm.rem.banner.list.suspended':
    'Firm suspended since {{date}}: {{numbers}}. They resume when the suspension is lifted.',
  'bo.firm.rem.banner.list.suspended.one':
    'Firm suspended since {{date}}: {{numbers}}. It resumes when the suspension is lifted.',
  'bo.firm.rem.banner.list.to_check':
    'Billing account changed by the firm on {{date}}, to check: {{numbers}}, which will be paid to this account.',
  'bo.firm.rem.banner.list.to_check.one':
    'Billing account changed by the firm on {{date}}, to check: {{numbers}}, which will be paid to this account.',
  'bo.firm.rem.banner.list.not_registered':
    'Firm no longer registered with ORIAS since {{date}}: {{numbers}}. They resume at its new registration.',
  'bo.firm.rem.banner.list.not_registered.one':
    'Firm no longer registered with ORIAS since {{date}}: {{numbers}}. It resumes at its new registration.',
  'bo.firm.rem.banner.list.ended':
    'Agreement ended on {{date}}: {{numbers}}. They are not paid while no agreement covers their period.',
  'bo.firm.rem.banner.list.ended.one':
    'Agreement ended on {{date}}: {{numbers}}. It is not paid while no agreement covers its period.',
  'bo.firm.rem.banner.list.none':
    'No agreement covers their period: {{numbers}}. They are not paid while none covers it.',
  'bo.firm.rem.banner.list.none.one':
    'No agreement covers its period: {{numbers}}. It is not paid while none covers it.',
  'bo.firm.rem.banner.list.refused':
    'Billing account refused on {{date}}: {{numbers}}. They resume when the firm has given another one and it is checked.',
  'bo.firm.rem.banner.list.refused.one':
    'Billing account refused on {{date}}: {{numbers}}. It resumes when the firm has given another one and it is checked.',
  'bo.firm.rem.banner.list.missing':
    'No billing account given: {{numbers}}. They resume when the firm has given one and you have checked it.',
  'bo.firm.rem.banner.list.missing.one':
    'No billing account given: {{numbers}}. It resumes when the firm has given one and you have checked it.',
  'bo.firm.rem.banner.list.attestation':
    'Yearly attestation {{year}} not received: {{numbers}}. They resume as soon as it is received.',
  'bo.firm.rem.banner.list.attestation.one':
    'Yearly attestation {{year}} not received: {{numbers}}. It resumes as soon as it is received.',
  'bo.firm.rem.banner.list.all': 'A statement resumes when all its reasons are lifted.',
  'bo.firm.rem.banner.list.all.one': 'It resumes when all its reasons are lifted.',
  'bo.firm.rem.banner.agreement': 'See the agreement',
  'bo.firm.rem.why.suspended': 'firm suspended on {{date}}',
  'bo.firm.rem.why.suspended.short': 'firm suspended',
  'bo.firm.rem.why.account_to_check.short': 'billing account to check',
  'bo.firm.rem.why.account_missing': 'no billing account given',
  'bo.firm.rem.why.not_registered': 'firm no longer registered with ORIAS since {{date}}',
  'bo.firm.rem.why.not_registered.short': 'firm no longer registered with ORIAS',
  'bo.firm.rem.why.ended.short': 'agreement ended',
  'bo.firm.rem.why.refused.short': 'billing account refused',
  'bo.firm.rem.why.and': '; ',
  'bo.firm.rem.row.then': '{{what}}. {{step}}',
  'bo.firm.rem.row.approved': 'Approved on {{date}}',
  'bo.firm.rem.row.approved.by': 'Approved on {{date}} by {{name}}',
  'bo.firm.rem.row.issued.released':
    'Invoice expected from the firm. Held from {{from}} to {{to}}, until the attestation',
  'bo.firm.rem.statements': 'Retrocession statements',
  'bo.firm.rem.statements.note': 'One statement per quarter. Amounts before tax.',
  'bo.firm.rem.statements.note.since':
    'One statement per quarter. Amounts before tax. Agreement in force since {{date}}.',
  'bo.firm.rem.statements.note.not_registered':
    'One statement per quarter. Amounts before tax. Firm no longer registered with ORIAS since {{date}}.',
  'bo.firm.rem.statements.note.ended':
    'One statement per quarter. Amounts before tax. Agreement ended on {{date}}.',
  'bo.firm.rem.statements.note.suspended':
    'One statement per quarter. Amounts before tax. Agreement in force since {{since}}; firm suspended since {{date}}.',
  'bo.firm.rem.col.statement': 'Statement',
  'bo.firm.rem.col.issued': 'Issued on',
  'bo.firm.rem.col.amount': 'Amount',
  'bo.firm.rem.col.state': 'State',
  'bo.firm.rem.col.open': 'Open',
  'bo.firm.rem.row.period': 'From {{from}} to {{to}}',
  'bo.firm.rem.row.lines.one': '{{n}} line',
  'bo.firm.rem.row.lines.many': '{{n}} lines',
  'bo.firm.rem.row.paid': 'On {{date}}',
  'bo.firm.rem.row.paid.old': 'On {{date}}, to the former account',
  'bo.firm.rem.row.issued': 'Invoice awaited from the firm',
  'bo.firm.rem.open': 'Open',
  'bo.firm.rem.paid': 'Paid in {{year}}',
  'bo.firm.rem.att.title': 'Yearly attestation {{year}}',
  'bo.firm.rem.att.sent': 'Received, to read',
  'bo.firm.rem.att.read': 'Read',
  'bo.firm.rem.att.signed.f':
    'Version {{version}}, signed by {{name}}, head of the firm, on {{date}}, with a code.',
  'bo.firm.rem.att.signed.m':
    'Version {{version}}, signed by {{name}}, head of the firm, on {{date}}, with a code.',
  'bo.firm.rem.att.signed.x': 'Version {{version}}, signed by {{name}} on {{date}}, with a code.',
  'bo.firm.rem.att.computed':
    'The figures are computed from the reviews the firm recorded during the year: nobody typed them.',
  'bo.firm.rem.att.read.by': 'Read on {{date}} by {{name}}',
  'bo.firm.rem.att.facts': 'Figures of the attestation',
  'bo.firm.rem.att.households': 'Households concerned',
  'bo.firm.rem.att.households.sub':
    '{{clients}} and {{subscribers}}, with a position that earned a retrocession in {{year}}',
  'bo.firm.rem.att.subscribers.one': '{{n}} subscriber',
  'bo.firm.rem.att.subscribers.many': '{{n}} subscribers',
  'bo.firm.rem.att.done': 'Review done',
  'bo.firm.rem.att.offered_declined': 'Review offered, declined by the client',
  'bo.firm.rem.att.offered_no_answer': 'Review offered, no answer',
  'bo.firm.rem.att.services': 'Services rendered',
  'bo.firm.rem.att.services.review': 'Yearly review offered to each client',
  'bo.firm.rem.att.services.statement': 'periodic report on the investments',
  'bo.firm.rem.att.services.range': 'access to a range of funds, with tracking tools',
  'bo.firm.rem.att.services.and': '; ',
  'bo.firm.rem.att.previous': 'Attestation {{year}}',
  'bo.firm.rem.att.previous.sent': 'Received on {{date}}.',
  'bo.firm.rem.att.previous.read': 'Received on {{date}}, read by {{name}}',
  'bo.firm.rem.att.previous.open': 'Open',
  'bo.firm.rem.att.previous.open.what': ' the attestation {{year}}',
  'bo.firm.rem.att.mark': 'Mark as read',
  'bo.error.conflict.wrong_status.corrected':
    'The firm sent a corrected version meanwhile: read it before marking it as read.',
  'bo.error.conflict.wrong_status.read': 'This attestation is already marked as read.',
  'bo.firm.rem.list.q': 'Household or client',
  'bo.firm.rem.list.q.placeholder': 'Name',
  'bo.firm.rem.list.result': 'Result of the review',
  'bo.firm.rem.list.result.all': 'All ({{n}})',
  'bo.firm.rem.list.result.done': 'Review done ({{n}})',
  'bo.firm.rem.list.result.offered_declined': 'Offered, declined ({{n}})',
  'bo.firm.rem.list.result.offered_no_answer': 'Offered, no answer ({{n}})',
  'bo.firm.rem.list.referent': 'Referent adviser',
  'bo.firm.rem.list.referent.all': 'All',
  'bo.firm.rem.list.caption': 'List joined to the attestation, household by household',
  'bo.firm.rem.list.caption.note':
    '{{households}}, {{clients}} and {{subscribers}}. A household’s review covers its clients and their subscribers. The reviews offered without a follow-up first. Example names and dates.',
  'bo.firm.rem.list.col.who': 'Household and clients',
  'bo.firm.rem.list.col.subscribers': 'Subscribers',
  'bo.firm.rem.list.col.referent': 'Referent adviser',
  'bo.firm.rem.list.col.on': 'Last review',
  'bo.firm.rem.list.col.outcome': 'Result',
  'bo.firm.rem.list.col.report': 'Report',
  'bo.firm.rem.list.own.one': 'In their own name',
  'bo.firm.rem.list.own.many': '{{n}} in their own name',
  'bo.firm.rem.list.companies.one': '{{n}} company',
  'bo.firm.rem.list.companies.many': '{{n}} companies',
  'bo.firm.rem.list.own.and': '{{own}} and {{companies}}',
  'bo.firm.rem.list.on.done': 'On {{date}}',
  'bo.firm.rem.list.on.offered': 'Offered on {{date}}',
  'bo.firm.rem.list.none': 'No household matches these filters',
  'bo.firm.rem.channel.meeting': 'In a meeting',
  'bo.firm.rem.channel.video': 'By video',
  'bo.firm.rem.channel.phone': 'By phone',
  'bo.firm.rem.channel.mail': 'By post',
  'bo.firm.rem.outcome.done': 'Review done',
  'bo.firm.rem.outcome.offered_declined': 'Offered, declined',
  'bo.firm.rem.outcome.offered_no_answer': 'Offered, no answer',
  'bo.firm.rem.report.none': 'Not joined',
  'bo.firm.rem.report.open': 'Open',
  'bo.firm.rem.report.open.what': ' the report, {{name}}',
  'bo.firm.rem.billing': 'Billing account',
  'bo.firm.rem.billing.verified': 'Checked',
  'bo.firm.rem.billing.to_check': 'To check',
  'bo.firm.rem.billing.refused': 'Refused',
  'bo.firm.rem.billing.account': 'Account credited',
  'bo.firm.rem.billing.account.value': '{{account}}, {{of}}. Fictitious',
  'bo.firm.rem.billing.name': 'in the name of {{firm}}',
  'bo.firm.rem.billing.name.elided': 'in the name of {{firm}}',
  'bo.firm.rem.billing.last': 'Last check',
  'bo.firm.rem.billing.last.value': 'On {{date}}, by {{name}}',
  'bo.firm.rem.billing.last.changed': 'Changed by the firm on {{date}}',
  'bo.firm.rem.billing.changed': 'Changed on',
  'bo.firm.rem.billing.changed.value': '{{date}}, at {{time}}, by {{name}}',
  'bo.firm.rem.billing.changed.code': 'Confirmed by a code received by e-mail',
  'bo.firm.rem.billing.old': 'Former account',
  'bo.firm.rem.billing.old.value': '{{account}}, checked on {{date}}',
  'bo.firm.rem.billing.old.gone': 'No longer used: the firm replaced it',
  'bo.firm.rem.billing.vat': 'VAT regime',
  'bo.firm.rem.billing.vat.standard': 'Liable, {{rate}}',
  'bo.firm.rem.billing.vat.franchise': 'Basic exemption',
  'bo.firm.rem.billing.verify': 'Check the account',
  'bo.firm.rem.receives': 'What the firm receives',
  'bo.firm.rem.receives.fees': 'Entry fees',
  'bo.firm.rem.receives.fees.text':
    'Paid by the client at subscription, then passed on to the firm',
  'bo.firm.rem.receives.retro': 'Retrocession',
  'bo.firm.rem.receives.retro.review':
    'A share of the management fees, as long as the client stays invested. It rests on a service rendered to the client, including the yearly review offered: this is what the firm attests each year.',
  'bo.firm.rem.receives.retro.account':
    'A share of the management fees, as long as the client stays invested, paid each quarter to the checked billing account.',
  'bo.firm.rem.quoted': '“{{text}}”',
  'bo.firm.record.account_to_check': 'Account to check',
  'bo.firm.record.account_to_check.said': '1 account to check',
  'bo.firm.rem.att.missing': 'Not received',
  'bo.firm.rem.att.owner.firm': 'Firm',
  'bo.firm.rem.att.missing.text':
    'The firm has not sent it yet. Only a version signed and sent counts: a draft started in its portal does not show here.',
  'bo.firm.rem.att.reading': 'Reading',
  'bo.firm.rem.att.reading.value': 'Read on {{date}}, at {{time}}, by {{name}}',
  'bo.firm.rem.att.replaces': 'It replaces version {{version}} of {{date}}.',
  'bo.firm.rem.att.correction': 'Reason for the correction',
  'bo.firm.rem.att.replaced': 'Version replaced',
  'bo.firm.rem.att.replaced.sent': 'Version {{version}}, received on {{date}}',
  'bo.firm.rem.att.replaced.read':
    'Version {{version}}, received on {{date}}, read on {{read}} by {{name}}',
  'bo.firm.rem.att.replaced.open.what': ' version {{version}}',
  'bo.firm.rem.att.mark.note':
    '« Mark as read » records your reading, in your name and on today’s date, with no effect on the payment: the statement of {{quarter}} resumed on receipt, on {{date}}.',
  'bo.firm.rem.statements.none': 'No statement yet',
  'bo.firm.rem.statements.none.since':
    'Agreement in force since {{date}}: the first statement will cover {{quarter}}, at its run.',
  'bo.firm.rem.statements.next':
    'Nothing waiting: the next statement, for {{quarter}}, will be issued when the quarter is run.',
  'bo.firm.rem.billing.missing': 'None',
  'bo.firm.rem.billing.missing.account': 'Not given by the firm yet',
  'bo.firm.rem.billing.missing.vat': 'Not given yet',
  'bo.firm.rem.billing.missing.note':
    'The firm enters it in its portal, with a bank account statement; you check it then. No payment leaves without a checked account.',
  'bo.firm.rem.billing.proposed': 'Account proposed',
  'bo.firm.rem.billing.refused.on': 'On {{date}}, by {{name}}',
  'bo.firm.rem.billing.refused.reason': 'Reason',
  'bo.firm.rem.billing.refused.note.f':
    'The head of the firm is told: she drops another bank statement. No payment leaves before another account is checked.',
  'bo.firm.rem.billing.refused.note.m':
    'The head of the firm is told: he drops another bank statement. No payment leaves before another account is checked.',
  'bo.firm.rem.billing.verified.note': 'A new check takes place when the firm changes its account.',
  'bo.firm.rem.billing.alone':
    'No statement waits for it: checked now, it will serve the next payment.',
  'bo.firm.rem.acc.sub.alone':
    '{{firm}}. Changed on {{date}} by {{name}}, {{role}}. No statement waits for it.',
  'bo.firm.rem.acc.sub.alone.paid':
    '{{firm}}. Changed on {{date}} by {{name}}, {{role}}. No statement waits for it: the last one, {{number}}, was paid on {{paid}} to the former account.',
  'bo.firm.rem.acc.if.ok.f':
    'The account becomes « Checked »; the next payments go to this account, starting with the statement of {{quarter}}. The head of the firm sees « Checked » in « The firm », block « Billing ».',
  'bo.firm.rem.acc.if.ok.m':
    'The account becomes « Checked »; the next payments go to this account, starting with the statement of {{quarter}}. The head of the firm sees « Checked » in « The firm », block « Billing ».',
  'bo.firm.rem.acc.if.ko.f':
    'The account becomes « Refused » and the head of the firm is told, with your reason: she drops another bank statement. No statement is held today; the next one will be while no account is checked. The former account is not taken back, since the firm replaced it.',
  'bo.firm.rem.acc.if.ko.m':
    'The account becomes « Refused » and the head of the firm is told, with your reason: he drops another bank statement. No statement is held today; the next one will be while no account is checked. The former account is not taken back, since the firm replaced it.',
  'bo.firm.rem.done.verified.alone':
    'The next payments to {{firm}} will go to this account. No statement was waiting.',
  'bo.firm.rem.done.verified.alone.elided':
    'The next payments to {{firm}} will go to this account. No statement was waiting.',
  'bo.firm.rem.done.refused.alone.f': 'The head of the firm is told, with your reason.',
  'bo.firm.rem.done.refused.alone.m': 'The head of the firm is told, with your reason.',
}

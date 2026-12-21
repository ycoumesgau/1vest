// BO-84 « Un relevé et ses lignes » (D3 v143 `BO-84-releve`, `-etats`, `-compte`, `-compte-verifier`,
// `-compte-verifie`, `-compte-refuse`; v144 `-etats-suite`): a firm's retrocession statement as
// 1vest's middle office checks it, approves it (a second person above the threshold) and pays it,
// the firm's new billing account checked against its RIB, the invoice the firm deposited.

export const retrocessionsFr = {
  'bo.part.tabs': 'Partenaires',
  'bo.part.tab.firms': 'Cabinets',
  'bo.part.tab.retro': 'Rétrocessions',
  'bo.ret.back': 'Rétrocessions',
  'bo.ret.list.unavailable': 'Les rétrocessions ne s’affichent pas pour le moment',
  'bo.ret.down.body':
    'Le service ne répond pas. Rien n’est perdu ni modifié : réessayez dans un instant.',
  'bo.ret.down.retry': 'Réessayer',
  'bo.ret.list.empty': 'Aucun trimestre lancé',
  'bo.ret.list.empty.body':
    'Lancer un trimestre émet un relevé par cabinet, calculé sur les parts détenues par ses clients et les valeurs liquidatives publiées. Le {{quarter}} est clos depuis le {{date}} : il peut être lancé.',
  'bo.ret.list.period': 'Du {{from}} au {{to}}. Relevés émis le {{date}}',
  'bo.ret.list.facts': 'Le trimestre en chiffres',
  'bo.ret.list.facts.issued': 'Relevés émis',
  'bo.ret.list.facts.issued.sub': '{{firms}}, {{lines}}. Hors taxe',
  'bo.ret.list.firms.one': '1 cabinet',
  'bo.ret.list.firms.many': '{{n}} cabinets',
  'bo.ret.list.lines.one': '1 ligne',
  'bo.ret.list.lines.many': '{{n}} lignes',
  'bo.ret.list.statements.one': '1 relevé',
  'bo.ret.list.statements.many': '{{n}} relevés',
  'bo.ret.list.facts.todo': 'À approuver ou à payer',
  'bo.ret.list.facts.held': 'En attente',
  'bo.ret.list.facts.held.sub.one': '{{statements}}, depuis {{since}}',
  'bo.ret.list.facts.held.sub.many': '{{statements}}, le plus ancien depuis {{since}}',
  'bo.ret.list.since.today': 'aujourd’hui',
  'bo.ret.list.since.yesterday': 'hier',
  'bo.ret.list.since.days': '{{n}} jours',
  'bo.ret.list.facts.paid': 'Payé',
  'bo.ret.list.launch': 'Lancer un trimestre',
  'bo.ret.list.launch.when':
    'Le {{quarter}} se lance après le {{date}}. Un trimestre émis ne s’annule pas dans l’application.',
  'bo.ret.list.caption': 'Relevés du {{quarter}}',
  'bo.ret.list.caption.note':
    'Un relevé par cabinet. Au {{date}}, {{time}}. Un relevé s’approuve une fois sa facture reçue : validée par le cabinet, ou déposée par lui. Au-dessus de {{threshold}} hors taxe, une seconde personne approuve. Le paiement est simulé.',
  'bo.ret.list.col.firm': 'Cabinet et relevé',
  'bo.ret.list.col.net': 'Hors taxe',
  'bo.ret.list.col.gross': 'Avec TVA',
  'bo.ret.list.col.state': 'État',
  'bo.ret.list.col.actions': 'Actions',
  'bo.ret.list.number': '{{number}}, {{lines}}',
  'bo.ret.list.see': 'Voir',
  'bo.ret.list.what': ' le relevé de {{firm}}',
  'bo.ret.list.total': 'Total',
  'bo.ret.list.runs': 'Lancements passés',
  'bo.ret.list.runs.col.run': 'Lancement',
  'bo.ret.list.runs.col.author': 'Auteur',
  'bo.ret.list.runs.col.firms': 'Cabinets',
  'bo.ret.list.runs.col.lines': 'Lignes',
  'bo.ret.list.runs.col.amount': 'Total hors taxe',
  'bo.ret.list.runs.col.paid': 'Payé',
  'bo.ret.list.runs.at': '{{date}}, {{time}}',
  'bo.ret.list.runs.sub': '{{quarter}}, {{funds}}',
  'bo.ret.list.funds.one': '1 fonds',
  'bo.ret.list.funds.many': '{{n}} fonds',
  'bo.ret.list.note':
    'Un relevé en attente le reste, avec son motif, tant que le cabinet n’a pas agi : il reprend alors son cours de lui-même. Aucun message au cabinet ne contient de montant. Cabinets fictifs et montants d’exemple.',
  'bo.ret.row.paid': 'Payé',
  'bo.ret.row.paid.by': 'Le {{date}}, par {{name}}',
  'bo.ret.row.paid.on': 'Le {{date}}',
  'bo.ret.row.held': 'En attente',
  'bo.ret.row.held.today': 'Depuis aujourd’hui : {{what}}',
  'bo.ret.row.held.one': 'Depuis hier : {{what}}',
  'bo.ret.row.held.many': 'Depuis {{n}} jours : {{what}}',
  'bo.ret.row.and': ', ',
  'bo.ret.row.why.attestation_missing': 'attestation annuelle {{year}} non reçue',
  'bo.ret.row.why.bank_details_unverified': 'compte de facturation à vérifier, changé le {{date}}',
  'bo.ret.row.why.bank_details_refused': 'compte de facturation refusé le {{date}}',
  'bo.ret.row.why.agreement_ended': 'convention terminée le {{date}}',
  'bo.ret.row.why.agreement_not_in_force': 'pas de convention en vigueur',
  'bo.ret.row.why.firm_not_registered': 'cabinet non immatriculé',
  'bo.ret.row.approved': 'Approuvé',
  'bo.ret.row.approved.two':
    'Par {{first}} le {{d1}}, puis par {{second}} le {{d2}} : au-dessus de {{threshold}}',
  'bo.ret.row.approved.one': 'Par {{name}} le {{date}}',
  'bo.ret.row.approved.on': 'Le {{date}}',
  'bo.ret.row.first': 'Approuvé une première fois par {{name}} le {{date}}',
  'bo.ret.row.received': 'Facture reçue',
  'bo.ret.row.deposited': 'Déposée par le cabinet le {{date}}',
  'bo.ret.row.validated': 'Validée par le cabinet le {{date}}',
  'bo.ret.row.issued': 'Émis',
  'bo.ret.row.issued.line': 'Le {{date}}. Facture attendue du cabinet',
  'bo.ret.quarter.1': '1er trimestre {{year}}',
  'bo.ret.quarter.2': '2e trimestre {{year}}',
  'bo.ret.quarter.3': '3e trimestre {{year}}',
  'bo.ret.quarter.4': '4e trimestre {{year}}',
  'bo.ret.heading': 'Relevé du {{quarter}}',
  'bo.ret.unavailable': 'Ce relevé ne s’affiche pas pour le moment',
  'bo.ret.and': ' et ',
  'bo.ret.checks.ok.one': '{{n}} conforme',
  'bo.ret.checks.ok.many': '{{n}} conformes',
  'bo.ret.checks.look.one': '{{n}} à regarder',
  'bo.ret.checks.look.many': '{{n}} à regarder',
  'bo.ret.checks.block.one': '{{n}} bloquant',
  'bo.ret.checks.block.many': '{{n}} bloquants',
  'bo.ret.meta': '{{firm}} · {{number}} · émis le {{date}}',
  'bo.ret.badge.second': 'En attente d’une seconde approbation',
  'bo.ret.class': '{{fund}}, part {{code}}',
  'bo.ret.group.nav_share':
    'Assiette : valeur des parts au {{date}} · frais de gestion {{fee}}, rétrocession {{share}}',
  'bo.ret.group.subscriptions_net':
    'Assiette : souscriptions nettes des rachats · frais de gestion {{fee}}, rétrocession {{share}}',
  'bo.ret.group.min_subscriptions_nav':
    'Assiette : souscriptions, période de blocage · frais de gestion {{fee}}, rétrocession {{share}}',
  'bo.ret.group.nav_pro_rata_subscriptions':
    'Assiette : parts au prorata des souscriptions · frais de gestion {{fee}}, rétrocession {{share}}',
  'bo.ret.line.since': 'Depuis le {{date}}',
  'bo.ret.line.via': 'Via {{company}}',
  'bo.ret.note':
    'Montant d’une ligne : assiette × taux annuel × jours de droit ÷ 365, arrondi au centime. Taux annuel : taux des frais de gestion du fonds × taux de rétrocession de la convention. Une fois approuvé, le relevé passe à « Approuvé » et son paiement s’ajoute aux paiements à envoyer.',
  'bo.ret.note.nav':
    'Valeur des parts de {{fund}} : nombre de parts × valeur liquidative publiée du {{date}}, {{nav}}.',
  'bo.ret.note.example': 'Noms et nombres de parts d’exemple.',

  // Why the payment waits
  'bo.ret.held.title.many': 'En attente depuis {{n}} jours',
  'bo.ret.held.title.one': 'En attente depuis hier',
  'bo.ret.held.title.today': 'En attente depuis aujourd’hui',
  'bo.ret.held.bank_details_unverified':
    'Le cabinet a changé son compte de facturation le {{date}} : aucun paiement ne part avant sa vérification.',
  'bo.ret.held.bank_details_refused':
    'Le nouveau compte de facturation a été refusé le {{date}} : aucun paiement ne part avant qu’un autre compte soit vérifié.',
  'bo.ret.held.attestation_missing':
    'L’attestation annuelle {{year}} n’est pas reçue : aucun paiement ne part avant elle.',
  'bo.ret.held.agreement_not_in_force':
    'La convention n’est pas en vigueur : aucun paiement ne part sans elle.',
  'bo.ret.held.firm_not_registered':
    'Le cabinet n’est pas immatriculé : aucun paiement ne part avant son immatriculation.',

  // The sentence and the buttons under the totals
  'bo.ret.act.issued': 'Rien à approuver pour l’instant : la facture est attendue du cabinet.',
  'bo.ret.act.issued.held':
    'Rien à approuver pour l’instant : la facture est attendue du cabinet, et le paiement attend {{what}}.',
  'bo.ret.act.issued.verified':
    'Le compte de facturation est vérifié : le relevé reprend son cours. Il attend la facture du cabinet, puis votre approbation.',
  'bo.ret.act.received.held':
    'La facture est reçue : rien à approuver tant que le paiement attend {{what}}.',
  'bo.ret.what.bank_details_unverified': 'son compte de facturation',
  'bo.ret.what.attestation_missing': 'l’attestation annuelle',
  'bo.ret.what.agreement_not_in_force': 'une convention en vigueur',
  'bo.ret.what.firm_not_registered': 'l’immatriculation du cabinet',
  'bo.ret.act.validated': 'Facture validée par {{name}} le {{date}}.',
  'bo.ret.act.deposited':
    'Facture déposée par le cabinet le {{date}} : n° {{number}}, {{amount}} toutes taxes comprises, le montant du relevé.',
  'bo.ret.act.deposited.differs':
    'Facture déposée par le cabinet le {{date}} : n° {{number}}, {{read}} toutes taxes comprises lus sur la facture, pour un relevé de {{amount}}.',
  'bo.ret.act.one': 'Sous {{threshold}} hors taxe, une seule approbation suffit.',
  'bo.ret.act.two':
    'Au-dessus de {{threshold}} hors taxe, une seconde approbation, par une autre personne qui en a le droit, suivra la vôtre.',
  'bo.ret.act.first.mine':
    'Approuvé une première fois par vous le {{date}} à {{time}}. Au-dessus de {{threshold}} hors taxe, une seconde approbation est requise, par une autre personne qui en a le droit.',
  'bo.ret.act.first.other':
    'Approuvé une première fois par {{name}} le {{date}} à {{time}}. Au-dessus de {{threshold}} hors taxe, votre approbation est la seconde : le relevé passe alors à « Approuvé ».',
  'bo.ret.act.approved.mine':
    'Approuvé par vous le {{date}} à {{time}}. Le paiement part avec « Payer » : un virement simulé de {{amount}} vers le compte {{account}} du cabinet, vérifié.',
  'bo.ret.act.approved.other':
    'Approuvé par {{name}} le {{date}} à {{time}}. Le paiement part avec « Payer » : un virement simulé de {{amount}} vers le compte {{account}} du cabinet, vérifié.',
  'bo.ret.act.approved.unverified':
    'Approuvé le {{date}}. Le paiement attend la vérification du compte de facturation du cabinet.',
  'bo.ret.act.paid':
    'Payé le {{date}} par {{name}} : virement simulé de {{amount}} vers le compte {{account}} du cabinet. Rien d’autre à faire.',
  'bo.ret.act.paid.nobody':
    'Payé le {{date}} : virement simulé de {{amount}} vers le compte du cabinet. Rien d’autre à faire.',
  'bo.ret.approve': 'Approuver',
  'bo.ret.approve.what': ' le relevé {{number}}',
  'bo.ret.approve.mine':
    'Vous avez fait la première approbation : la seconde revient à une autre personne qui en a le droit.',
  'bo.ret.approve.blocked.one': 'Un contrôle est bloquant : la facture ne peut pas être approuvée.',
  'bo.ret.approve.blocked.many':
    '{{n}} contrôles sont bloquants : la facture ne peut pas être approuvée.',
  'bo.ret.approve.look': '« Approuver » s’active une fois la facture regardée, avec « Regarder ».',
  'bo.ret.view_invoice': 'Voir la facture',
  'bo.ret.pay': 'Payer',
  'bo.ret.pay.title': 'Payer le relevé {{number}} ?',
  'bo.ret.pay.text':
    'Un virement de {{amount}} part vers le compte {{account}}, au nom de {{firm}}, vérifié le {{date}}. Le cabinet en est averti.',
  'bo.ret.pay.demo':
    'Démonstration : le virement est simulé, aucun argent ne circule. Une fois parti, il ne s’annule pas ici.',
  'bo.ret.pay.cancel': 'Annuler',
  'bo.ret.pay.submit': 'Payer {{amount}}',

  // « Facture et étapes »
  'bo.ret.side': 'Facture, étapes et cabinet',
  'bo.ret.steps': 'Facture et étapes',
  'bo.ret.invoice': 'Facture du cabinet',
  'bo.ret.invoice.ours':
    '{{number}}, établie par 1vest au nom du cabinet : {{amount}}. Validée par le cabinet le {{date}}',
  'bo.ret.invoice.ours.pending':
    '{{number}}, établie par 1vest au nom du cabinet : {{amount}}. À valider par le cabinet',
  'bo.ret.invoice.firm':
    'Déposée par {{name}} le {{date}}. N° {{number}} et {{amount}} {{how}} sur la facture',
  'bo.ret.invoice.firm.read': 'lus',
  'bo.ret.invoice.firm.typed': 'saisis par le cabinet, comparés',
  'bo.ret.invoice.open': 'Ouvrir',
  'bo.ret.invoice.open.what': ' la facture du cabinet',
  'bo.ret.kv.issued': 'Émis',
  'bo.ret.kv.issued.on': 'Le {{date}}',
  'bo.ret.kv.issued.by': 'Le {{date}}, par {{name}}',
  'bo.ret.kv.received.replaces':
    'Elle remplace la facture établie par 1vest, {{number}}, qui n’a plus cours',
  'bo.ret.invoice.with_file': '{{file}}. {{meta}}',
  'bo.ret.kv.received': 'Facture reçue',
  'bo.ret.kv.received.ours': 'Le {{date}}, validée par le cabinet',
  'bo.ret.kv.received.firm': 'Le {{date}}, déposée par le cabinet',
  'bo.ret.kv.received.awaited': 'Attendue du cabinet',
  'bo.ret.kv.first': 'Première approbation',
  'bo.ret.kv.second': 'Seconde approbation',
  'bo.ret.kv.second.none': 'Non requise : le relevé est sous {{threshold}} hors taxe',
  'bo.ret.kv.second.awaited': 'Attendue, par une autre personne qui en a le droit',
  'bo.ret.kv.second.awaited.sub':
    'Au-dessus de {{threshold}} hors taxe. Pour toute autre personne, « Approuver » est actif.',
  'bo.ret.kv.approved': 'Approuvé',
  'bo.ret.kv.paid': 'Payé',
  'bo.ret.kv.paid.todo': 'À faire : « Payer »',
  'bo.ret.kv.paid.sub': 'Virement simulé vers {{account}}. Le cabinet a été averti',
  'bo.ret.kv.act': 'Le {{date}} à {{time}}, par {{name}}',
  'bo.ret.kv.act.mine': 'Le {{date}} à {{time}}, par {{name}} (vous)',

  // « Ce qui peut retenir le paiement »
  'bo.ret.holds': 'Ce qui peut retenir le paiement',
  'bo.ret.agreement': 'Convention',
  'bo.ret.agreement.in_force': 'En vigueur depuis le {{date}}',
  'bo.ret.agreement.ended': 'Terminée le {{date}}',
  'bo.ret.agreement.other': 'Pas en vigueur',
  'bo.ret.agreement.none': 'Aucune convention',
  'bo.ret.attestation': 'Attestation annuelle {{year}}',
  'bo.ret.attestation.received': 'Reçue le {{date}}',
  'bo.ret.attestation.none': 'Non reçue',
  'bo.ret.account': 'Compte de facturation',
  'bo.ret.account.plain': '{{account}}, vérifié le {{date}}. Fictif',
  'bo.ret.account.none': 'Aucun compte de facturation',
  'bo.ret.account.to_check': 'À vérifier',
  'bo.ret.account.to_check.sub': '{{account}}, changé le {{date}} par le cabinet',
  'bo.ret.account.verified': 'Vérifié',
  'bo.ret.account.refused': 'Refusé',
  'bo.ret.account.decided': '{{account}}, le {{date}} par {{name}}',
  'bo.ret.account.reason': 'Motif : « {{reason}} »',
  'bo.ret.account.refused.next.f': 'La dirigeante est prévenue : elle dépose un autre RIB.',
  'bo.ret.account.refused.next.m': 'Le dirigeant est prévenu : il dépose un autre RIB.',
  'bo.ret.account.verify': 'Vérifier le compte',

  // « Ce que 1vest vérifie avant d'approuver »
  'bo.ret.checks': 'Ce que 1vest vérifie avant d’approuver',
  'bo.ret.check.amount': 'Montant toutes taxes comprises égal au relevé',
  'bo.ret.check.amount.src': 'Lu sur la facture : {{read}}. Relevé : {{amount}}.',
  'bo.ret.check.amount.unread': 'Montant non lu sur la facture. Relevé : {{amount}}.',
  'bo.ret.check.amount.block':
    'Une facture d’un autre montant ne s’approuve pas : refusez-la, le cabinet en dépose une autre.',
  'bo.ret.check.vat': 'TVA au régime du cabinet',
  'bo.ret.check.vat.src': 'Assujetti, {{rate}} : {{vat}} sur {{net}} hors taxe.',
  'bo.ret.check.vat.read': 'Assujetti, {{rate}} : {{vat}} lus.',
  'bo.ret.check.vat.differs': 'Assujetti, {{rate}} : {{vat}} attendus, {{read}} lus.',
  'bo.ret.check.vat.unread': 'Assujetti, {{rate}} : TVA non lue sur la facture.',
  'bo.ret.check.vat.franchise': 'Franchise en base : pas de TVA.',
  'bo.ret.check.vat.franchise.read': 'Franchise en base : {{read}} de TVA lus.',
  'bo.ret.check.parties': 'Émise par le cabinet, adressée à 1vest',
  'bo.ret.check.parties.src': 'Émetteur lu : {{issuer}}. Destinataire lu : {{addressee}}.',
  'bo.ret.check.parties.no_issuer':
    'Émetteur non lu sur la facture. Destinataire lu : {{addressee}}.',
  'bo.ret.check.parties.no_addressee':
    'Émetteur lu : {{issuer}}. Destinataire non lu sur la facture.',
  'bo.ret.check.parties.none': 'Ni l’émetteur ni le destinataire ne sont lus sur la facture.',
  'bo.ret.check.number': 'Numéro jamais reçu',
  'bo.ret.check.number.src': '{{number}} : aucune autre facture du cabinet ne le porte.',
  'bo.ret.check.number.seen': '{{number}} porte déjà la facture du {{quarter}}, reçue le {{date}}.',
  'bo.ret.check.number.seen.nodate': '{{number}} porte déjà la facture du {{quarter}}.',
  'bo.ret.check.number.block': 'Un numéro déjà reçu ne s’approuve pas : refusez la facture.',
  'bo.ret.check.look': 'À regarder avant d’approuver : la facture s’ouvre dans un nouvel onglet.',
  'bo.ret.check.look.action': 'Regarder',
  'bo.ret.check.look.seen': 'Regardée.',

  // « Refuser la facture »
  'bo.ret.refuse': 'Refuser la facture',
  'bo.ret.refuse.title': 'Refuser la facture du cabinet',
  'bo.ret.refuse.text':
    '{{number}}, déposée par {{name}} le {{date}}. Le cabinet est prévenu avec votre motif. Il valide alors la facture établie par 1vest, {{ours}}, ou en dépose une autre ; le relevé revient à « Émis ».',
  'bo.ret.refuse.reason': 'Motif, envoyé au cabinet',
  'bo.ret.refuse.reason.help':
    'Obligatoire. Prérempli d’après les contrôles bloquants, à corriger s’il le faut. 300 caractères au plus.',
  'bo.ret.refuse.prefill.amount':
    'Le montant de la facture, {{read}}, n’est pas celui du relevé, {{amount}}.',
  'bo.ret.refuse.prefill.number': 'Son numéro {{number}} a déjà servi au {{quarter}}.',
  'bo.ret.refuse.cancel': 'Annuler',

  // « Vérifier le compte de facturation »
  'bo.ret.acc.title': 'Vérifier le compte de facturation',
  'bo.ret.acc.sub':
    '{{firm}}. Changé le {{date}} par {{name}}, {{role}}. Le relevé {{number}} attend votre décision.',
  'bo.ret.acc.sub.nobody':
    '{{firm}}. Changé le {{date}}. Le relevé {{number}} attend votre décision.',
  'bo.ret.acc.role.f': 'dirigeante du cabinet',
  'bo.ret.acc.role.m': 'dirigeant du cabinet',
  'bo.ret.acc.close': 'Fermer sans décider',
  'bo.ret.acc.piece': '1. La pièce',
  'bo.ret.acc.rib': 'RIB du nouveau compte',
  'bo.ret.acc.rib.meta.f': 'Déposé par la dirigeante le {{date}}',
  'bo.ret.acc.rib.meta.m': 'Déposé par le dirigeant le {{date}}',
  'bo.ret.acc.rib.see': 'Voir',
  'bo.ret.acc.rib.see.what': ' le RIB du nouveau compte',
  'bo.ret.acc.read.kept.f':
    'Titulaire et IBAN lus sur le RIB. La dirigeante les a gardés tels quels, sans correction. À vérifier sur la pièce.',
  'bo.ret.acc.read.kept.m':
    'Titulaire et IBAN lus sur le RIB. Le dirigeant les a gardés tels quels, sans correction. À vérifier sur la pièce.',
  'bo.ret.acc.read.changed.f':
    'Titulaire et IBAN lus sur le RIB. La dirigeante a corrigé l’IBAN : à vérifier sur la pièce.',
  'bo.ret.acc.read.changed.m':
    'Titulaire et IBAN lus sur le RIB. Le dirigeant a corrigé l’IBAN : à vérifier sur la pièce.',
  'bo.ret.acc.read.none': 'Rien n’a été lu sur le RIB : à vérifier sur la pièce.',
  'bo.ret.acc.ai': 'Intelligence artificielle',
  'bo.ret.acc.accounts': '2. Les deux comptes',
  'bo.ret.acc.accounts.caption':
    'Ancien et nouveau compte de facturation. Comptes fictifs de démonstration.',
  'bo.ret.acc.col.data': 'Donnée',
  'bo.ret.acc.col.old': 'Ancien compte',
  'bo.ret.acc.col.new': 'Nouveau compte',
  'bo.ret.acc.holder': 'Titulaire',
  'bo.ret.acc.iban': 'IBAN',
  'bo.ret.acc.country': 'Pays',
  'bo.ret.acc.kept': 'Lu sur le RIB, gardé',
  'bo.ret.acc.changed': 'Corrigé par le cabinet',
  'bo.ret.acc.typed': 'Saisi par le cabinet',
  'bo.ret.acc.old.verified': 'Vérifié le {{date}}',
  'bo.ret.acc.none': 'Aucun',
  'bo.ret.acc.checks': '3. Contrôles',
  'bo.ret.acc.checks.label': 'Contrôle du nouveau compte',
  'bo.ret.acc.check.holder': 'Compte au nom du cabinet',
  'bo.ret.acc.check.holder.src': 'RIB : {{read}}. Fiche : {{firm}}.',
  'bo.ret.acc.check.holder.unread': 'Titulaire non lu sur le RIB. Fiche : {{firm}}.',
  'bo.ret.acc.check.iban': 'IBAN valide',
  'bo.ret.acc.check.iban.ok': 'Clé de contrôle vérifiée.',
  'bo.ret.acc.check.iban.ko': 'La clé de contrôle ne correspond pas.',
  'bo.ret.acc.check.sepa': 'Compte dans la zone SEPA',
  'bo.ret.acc.check.sepa.out': '{{country}}, hors de la zone SEPA.',
  'bo.ret.acc.check.unique': 'IBAN d’aucun autre cabinet ni client',
  'bo.ret.acc.check.unique.ok': 'Aucune autre fiche ne porte cet IBAN.',
  'bo.ret.acc.check.unique.ko': 'Une autre fiche porte cet IBAN.',
  'bo.ret.acc.check.code': 'Changement confirmé par le cabinet',
  'bo.ret.acc.check.code.ok.f':
    'Code envoyé par e-mail à la dirigeante, saisi le {{date}} à {{time}}.',
  'bo.ret.acc.check.code.ok.m':
    'Code envoyé par e-mail au dirigeant, saisi le {{date}} à {{time}}.',
  'bo.ret.acc.check.code.none': 'Aucune confirmation par code.',
  'bo.ret.acc.decision': '4. Votre décision',
  'bo.ret.acc.if.ok': 'Si vous validez',
  'bo.ret.acc.if.ok.text.f':
    'Le compte passe à « Vérifié ». {{number}} sort de l’attente et reprend son cours ; les prochains paiements partent sur ce compte. La dirigeante voit « Vérifié » dans « Le cabinet », bloc « Facturation ».',
  'bo.ret.acc.if.ok.text.m':
    'Le compte passe à « Vérifié ». {{number}} sort de l’attente et reprend son cours ; les prochains paiements partent sur ce compte. Le dirigeant voit « Vérifié » dans « Le cabinet », bloc « Facturation ».',
  'bo.ret.acc.if.ko': 'Si vous refusez',
  'bo.ret.acc.if.ko.text.f':
    'Le compte passe à « Refusé » et la dirigeante est prévenue, avec votre motif : elle dépose un autre RIB. Les paiements restent en attente ; l’ancien compte n’est pas repris, puisque le cabinet l’a remplacé.',
  'bo.ret.acc.if.ko.text.m':
    'Le compte passe à « Refusé » et le dirigeant est prévenu, avec votre motif : il dépose un autre RIB. Les paiements restent en attente ; l’ancien compte n’est pas repris, puisque le cabinet l’a remplacé.',
  'bo.ret.acc.reason.f': 'Motif du refus, envoyé à la dirigeante',
  'bo.ret.acc.reason.m': 'Motif du refus, envoyé au dirigeant',
  'bo.ret.acc.reason.help.f':
    'Obligatoire pour refuser. Elle le lit dans « Le cabinet », bloc « Facturation ». 300 caractères au plus.',
  'bo.ret.acc.reason.help.m':
    'Obligatoire pour refuser. Il le lit dans « Le cabinet », bloc « Facturation ». 300 caractères au plus.',
  'bo.ret.acc.close.button': 'Fermer',
  'bo.ret.acc.refuse': 'Refuser le compte',
  'bo.ret.acc.refuse.why': '« Refuser le compte » s’active avec le motif.',
  'bo.ret.refuse.why': '« Refuser la facture » s’active avec le motif.',
  'bo.ret.acc.validate': 'Valider le compte',

  // Messages after an act
  'bo.ret.done.close': 'Fermer',
  'bo.ret.done.approved.title': 'Relevé approuvé',
  'bo.ret.done.approved':
    '{{number}} passe à « Approuvé » : son paiement s’ajoute aux paiements à envoyer.',
  'bo.ret.done.approved.second':
    '{{number}} passe à « Approuvé » après deux approbations : son paiement s’ajoute aux paiements à envoyer.',
  'bo.ret.done.first.title': 'Première approbation enregistrée',
  'bo.ret.done.first': '{{number}} attend une seconde approbation, par une autre personne.',
  'bo.ret.done.paid.title': 'Relevé payé',
  'bo.ret.done.paid': 'Virement simulé de {{amount}} vers {{firm}}, qui en est averti.',
  'bo.ret.done.verified.title': 'Compte vérifié',
  'bo.ret.done.verified':
    'Les paiements à {{firm}} partent désormais sur ce compte. {{number}} reprend son cours.',
  'bo.ret.done.refused.title': 'Compte refusé',
  'bo.ret.done.refused.f':
    'La dirigeante est prévenue avec votre motif. {{number}} reste en attente d’un autre compte.',
  'bo.ret.done.refused.m':
    'Le dirigeant est prévenu avec votre motif. {{number}} reste en attente d’un autre compte.',
  'bo.ret.done.invoice_refused.title': 'Facture refusée',
  'bo.ret.done.invoice_refused':
    'Le cabinet est prévenu avec votre motif. {{number}} revient à « Émis ».',

  // What `core` refused
  'bo.error.conflict.gate.on_hold':
    'Le paiement de ce relevé est en attente : il ne s’approuve pas encore.',
  'bo.error.conflict.gate.payment_on_hold':
    'Le paiement de ce relevé est en attente : un motif le retient depuis son approbation. Il part quand ce motif est levé.',
  'bo.error.conflict.gate.same_approver':
    'Vous avez fait la première approbation : la seconde revient à une autre personne qui en a le droit.',
  'bo.error.conflict.gate.invoice_checks':
    'Un contrôle de la facture est bloquant : la facture ne peut pas être approuvée.',
  'bo.error.conflict.gate.bank_details_unverified':
    'Le compte de facturation du cabinet n’est pas vérifié : le paiement attend.',
  'bo.error.conflict.gate.billing_missing': 'Le cabinet n’a pas de compte de facturation.',
  'bo.error.conflict.gate.approved_once':
    'Une première approbation est déjà donnée : la facture ne se refuse plus ici.',
  'bo.error.conflict.gate.not_deposited':
    'Cette facture est celle de 1vest : il n’y a pas de facture du cabinet à refuser.',
  'bo.error.conflict.wrong_status.verified': 'Ce compte est déjà vérifié.',
  'bo.error.conflict.wrong_status.refused': 'Ce compte est déjà refusé.',
  'bo.error.conflict.wrong_status.changed':
    'Le cabinet a changé de compte entre-temps : relisez le nouveau compte avant de décider.',
  'bo.error.conflict.wrong_status.approved': 'Ce relevé est déjà approuvé.',
  'bo.error.conflict.wrong_status.paid': 'Ce relevé est déjà payé.',
  'bo.error.conflict.wrong_status.issued': 'Ce relevé attend encore la facture du cabinet.',
  'bo.error.conflict.wrong_status.invoice_received': 'Ce relevé n’est pas encore approuvé.',
}

export const retrocessionsEn: Record<keyof typeof retrocessionsFr, string> = {
  'bo.part.tabs': 'Partners',
  'bo.part.tab.firms': 'Firms',
  'bo.part.tab.retro': 'Retrocessions',
  'bo.ret.back': 'Retrocessions',
  'bo.ret.list.unavailable': 'Retrocessions cannot be shown right now',
  'bo.ret.down.body':
    'The service is not answering. Nothing is lost or changed: try again in a moment.',
  'bo.ret.down.retry': 'Try again',
  'bo.ret.list.empty': 'No quarter launched',
  'bo.ret.list.empty.body':
    'Launching a quarter issues one statement per firm, computed on the units its clients hold and the published net asset values. The {{quarter}} has been closed since {{date}}: it can be launched.',
  'bo.ret.list.period': 'From {{from}} to {{to}}. Statements issued on {{date}}',
  'bo.ret.list.facts': 'The quarter in figures',
  'bo.ret.list.facts.issued': 'Statements issued',
  'bo.ret.list.facts.issued.sub': '{{firms}}, {{lines}}. Before tax',
  'bo.ret.list.firms.one': '1 firm',
  'bo.ret.list.firms.many': '{{n}} firms',
  'bo.ret.list.lines.one': '1 line',
  'bo.ret.list.lines.many': '{{n}} lines',
  'bo.ret.list.statements.one': '1 statement',
  'bo.ret.list.statements.many': '{{n}} statements',
  'bo.ret.list.facts.todo': 'To approve or to pay',
  'bo.ret.list.facts.held': 'On hold',
  'bo.ret.list.facts.held.sub.one': '{{statements}}, {{since}}',
  'bo.ret.list.facts.held.sub.many': '{{statements}}, the oldest {{since}}',
  'bo.ret.list.since.today': 'since today',
  'bo.ret.list.since.yesterday': 'since yesterday',
  'bo.ret.list.since.days': 'for {{n}} days',
  'bo.ret.list.facts.paid': 'Paid',
  'bo.ret.list.launch': 'Launch a quarter',
  'bo.ret.list.launch.when':
    '{{quarter}} can be launched after {{date}}. A quarter issued cannot be cancelled in the application.',
  'bo.ret.list.caption': 'Statements for {{quarter}}',
  'bo.ret.list.caption.note':
    'One statement per firm. As of {{date}}, {{time}}. A statement is approved once its invoice is received: validated by the firm, or deposited by it. Above {{threshold}} before tax, a second person approves. The payment is simulated.',
  'bo.ret.list.col.firm': 'Firm and statement',
  'bo.ret.list.col.net': 'Before tax',
  'bo.ret.list.col.gross': 'With VAT',
  'bo.ret.list.col.state': 'Status',
  'bo.ret.list.col.actions': 'Actions',
  'bo.ret.list.number': '{{number}}, {{lines}}',
  'bo.ret.list.see': 'View',
  'bo.ret.list.what': ' the statement of {{firm}}',
  'bo.ret.list.total': 'Total',
  'bo.ret.list.runs': 'Past launches',
  'bo.ret.list.runs.col.run': 'Launch',
  'bo.ret.list.runs.col.author': 'Author',
  'bo.ret.list.runs.col.firms': 'Firms',
  'bo.ret.list.runs.col.lines': 'Lines',
  'bo.ret.list.runs.col.amount': 'Total before tax',
  'bo.ret.list.runs.col.paid': 'Paid',
  'bo.ret.list.runs.at': '{{date}}, {{time}}',
  'bo.ret.list.runs.sub': '{{quarter}}, {{funds}}',
  'bo.ret.list.funds.one': '1 fund',
  'bo.ret.list.funds.many': '{{n}} funds',
  'bo.ret.list.note':
    'A statement on hold stays so, with its reason, until the firm acts: it then resumes by itself. No message to the firm holds an amount. Fictitious firms and example amounts.',
  'bo.ret.row.paid': 'Paid',
  'bo.ret.row.paid.by': 'On {{date}}, by {{name}}',
  'bo.ret.row.paid.on': 'On {{date}}',
  'bo.ret.row.held': 'On hold',
  'bo.ret.row.held.today': 'Since today: {{what}}',
  'bo.ret.row.held.one': 'Since yesterday: {{what}}',
  'bo.ret.row.held.many': 'For {{n}} days: {{what}}',
  'bo.ret.row.and': ', ',
  'bo.ret.row.why.attestation_missing': 'yearly attestation {{year}} not received',
  'bo.ret.row.why.bank_details_unverified': 'billing account to check, changed on {{date}}',
  'bo.ret.row.why.bank_details_refused': 'billing account refused on {{date}}',
  'bo.ret.row.why.agreement_ended': 'agreement ended on {{date}}',
  'bo.ret.row.why.agreement_not_in_force': 'no agreement in force',
  'bo.ret.row.why.firm_not_registered': 'firm not registered',
  'bo.ret.row.approved': 'Approved',
  'bo.ret.row.approved.two':
    'By {{first}} on {{d1}}, then by {{second}} on {{d2}}: above {{threshold}}',
  'bo.ret.row.approved.one': 'By {{name}} on {{date}}',
  'bo.ret.row.approved.on': 'On {{date}}',
  'bo.ret.row.first': 'Approved a first time by {{name}} on {{date}}',
  'bo.ret.row.received': 'Invoice received',
  'bo.ret.row.deposited': 'Deposited by the firm on {{date}}',
  'bo.ret.row.validated': 'Validated by the firm on {{date}}',
  'bo.ret.row.issued': 'Issued',
  'bo.ret.row.issued.line': 'On {{date}}. Invoice awaited from the firm',
  'bo.ret.quarter.1': 'Q1 {{year}}',
  'bo.ret.quarter.2': 'Q2 {{year}}',
  'bo.ret.quarter.3': 'Q3 {{year}}',
  'bo.ret.quarter.4': 'Q4 {{year}}',
  'bo.ret.heading': 'Statement for {{quarter}}',
  'bo.ret.unavailable': 'This statement cannot be shown right now',
  'bo.ret.and': ' and ',
  'bo.ret.checks.ok.one': '{{n}} compliant',
  'bo.ret.checks.ok.many': '{{n}} compliant',
  'bo.ret.checks.look.one': '{{n}} to look at',
  'bo.ret.checks.look.many': '{{n}} to look at',
  'bo.ret.checks.block.one': '{{n}} blocking',
  'bo.ret.checks.block.many': '{{n}} blocking',
  'bo.ret.meta': '{{firm}} · {{number}} · issued on {{date}}',
  'bo.ret.badge.second': 'Awaiting a second approval',
  'bo.ret.class': '{{fund}}, class {{code}}',
  'bo.ret.group.nav_share':
    'Base: value of the units on {{date}} · management fee {{fee}}, retrocession {{share}}',
  'bo.ret.group.subscriptions_net':
    'Base: subscriptions net of redemptions · management fee {{fee}}, retrocession {{share}}',
  'bo.ret.group.min_subscriptions_nav':
    'Base: subscriptions, lock-up period · management fee {{fee}}, retrocession {{share}}',
  'bo.ret.group.nav_pro_rata_subscriptions':
    'Base: units pro rata of subscriptions · management fee {{fee}}, retrocession {{share}}',
  'bo.ret.line.since': 'Since {{date}}',
  'bo.ret.line.via': 'Through {{company}}',
  'bo.ret.note':
    'Amount of a line: base × annual rate × days of right ÷ 365, rounded to the cent. Annual rate: the fund’s management fee × the agreement’s retrocession rate. Once approved, the statement turns « Approved » and its payment joins the payments to send.',
  'bo.ret.note.nav':
    'Value of the units of {{fund}}: number of units × net asset value published on {{date}}, {{nav}}.',
  'bo.ret.note.example': 'Example names and numbers of units.',
  'bo.ret.held.title.many': 'On hold for {{n}} days',
  'bo.ret.held.title.one': 'On hold since yesterday',
  'bo.ret.held.title.today': 'On hold since today',
  'bo.ret.held.bank_details_unverified':
    'The firm changed its billing account on {{date}}: no payment leaves before it is checked.',
  'bo.ret.held.bank_details_refused':
    'The new billing account was refused on {{date}}: no payment leaves before another account is checked.',
  'bo.ret.held.attestation_missing':
    'The yearly attestation {{year}} has not been received: no payment leaves before it.',
  'bo.ret.held.agreement_not_in_force':
    'The agreement is not in force: no payment leaves without it.',
  'bo.ret.held.firm_not_registered':
    'The firm is not registered: no payment leaves before its registration.',
  'bo.ret.act.issued': 'Nothing to approve for now: the invoice is awaited from the firm.',
  'bo.ret.act.issued.held':
    'Nothing to approve for now: the invoice is awaited from the firm, and the payment awaits {{what}}.',
  'bo.ret.act.issued.verified':
    'The billing account is checked: the statement resumes. It awaits the firm’s invoice, then your approval.',
  'bo.ret.act.received.held':
    'The invoice is received: nothing to approve while the payment awaits {{what}}.',
  'bo.ret.what.bank_details_unverified': 'its billing account',
  'bo.ret.what.attestation_missing': 'the yearly attestation',
  'bo.ret.what.agreement_not_in_force': 'an agreement in force',
  'bo.ret.what.firm_not_registered': 'the firm’s registration',
  'bo.ret.act.validated': 'Invoice validated by {{name}} on {{date}}.',
  'bo.ret.act.deposited':
    'Invoice deposited by the firm on {{date}}: no. {{number}}, {{amount}} including taxes, the statement’s amount.',
  'bo.ret.act.deposited.differs':
    'Invoice deposited by the firm on {{date}}: no. {{number}}, {{read}} including taxes read on the invoice, for a statement of {{amount}}.',
  'bo.ret.act.one': 'Under {{threshold}} before tax, one approval is enough.',
  'bo.ret.act.two':
    'Above {{threshold}} before tax, a second approval, by another person who holds that right, will follow yours.',
  'bo.ret.act.first.mine':
    'First approved by you on {{date}} at {{time}}. Above {{threshold}} before tax, a second approval is required, by another person who holds that right.',
  'bo.ret.act.first.other':
    'First approved by {{name}} on {{date}} at {{time}}. Above {{threshold}} before tax, your approval is the second: the statement then turns « Approved ».',
  'bo.ret.act.approved.mine':
    'Approved by you on {{date}} at {{time}}. The payment leaves with « Pay »: a simulated transfer of {{amount}} to the firm’s account {{account}}, checked.',
  'bo.ret.act.approved.other':
    'Approved by {{name}} on {{date}} at {{time}}. The payment leaves with « Pay »: a simulated transfer of {{amount}} to the firm’s account {{account}}, checked.',
  'bo.ret.act.approved.unverified':
    'Approved on {{date}}. The payment awaits the check of the firm’s billing account.',
  'bo.ret.act.paid':
    'Paid on {{date}} by {{name}}: simulated transfer of {{amount}} to the firm’s account {{account}}. Nothing else to do.',
  'bo.ret.act.paid.nobody':
    'Paid on {{date}}: simulated transfer of {{amount}} to the firm’s account. Nothing else to do.',
  'bo.ret.approve': 'Approve',
  'bo.ret.approve.what': ' statement {{number}}',
  'bo.ret.approve.mine':
    'You gave the first approval: the second is for another person who holds that right.',
  'bo.ret.approve.blocked.one': 'One control blocks: the invoice cannot be approved.',
  'bo.ret.approve.blocked.many': '{{n}} controls block: the invoice cannot be approved.',
  'bo.ret.approve.look': '« Approve » turns on once the invoice is looked at, with « Look ».',
  'bo.ret.view_invoice': 'View the invoice',
  'bo.ret.pay': 'Pay',
  'bo.ret.pay.title': 'Pay statement {{number}}?',
  'bo.ret.pay.text':
    'A transfer of {{amount}} leaves for the account {{account}}, in the name of {{firm}}, checked on {{date}}. The firm is told.',
  'bo.ret.pay.demo':
    'Demonstration: the transfer is simulated, no money moves. Once sent, it cannot be cancelled here.',
  'bo.ret.pay.cancel': 'Cancel',
  'bo.ret.pay.submit': 'Pay {{amount}}',
  'bo.ret.side': 'Invoice, steps and firm',
  'bo.ret.steps': 'Invoice and steps',
  'bo.ret.invoice': 'The firm’s invoice',
  'bo.ret.invoice.ours':
    '{{number}}, drawn up by 1vest in the firm’s name: {{amount}}. Validated by the firm on {{date}}',
  'bo.ret.invoice.ours.pending':
    '{{number}}, drawn up by 1vest in the firm’s name: {{amount}}. To be validated by the firm',
  'bo.ret.invoice.firm':
    'Deposited by {{name}} on {{date}}. No. {{number}} and {{amount}} {{how}} on the invoice',
  'bo.ret.invoice.firm.read': 'read',
  'bo.ret.invoice.firm.typed': 'typed by the firm, compared',
  'bo.ret.invoice.open': 'Open',
  'bo.ret.invoice.open.what': ' the firm’s invoice',
  'bo.ret.kv.issued': 'Issued',
  'bo.ret.kv.issued.on': 'On {{date}}',
  'bo.ret.kv.issued.by': 'On {{date}}, by {{name}}',
  'bo.ret.kv.received.replaces':
    'It replaces the invoice 1vest drew up, {{number}}, which no longer applies',
  'bo.ret.invoice.with_file': '{{file}}. {{meta}}',
  'bo.ret.kv.received': 'Invoice received',
  'bo.ret.kv.received.ours': 'On {{date}}, validated by the firm',
  'bo.ret.kv.received.firm': 'On {{date}}, deposited by the firm',
  'bo.ret.kv.received.awaited': 'Awaited from the firm',
  'bo.ret.kv.first': 'First approval',
  'bo.ret.kv.second': 'Second approval',
  'bo.ret.kv.second.none': 'Not required: the statement is under {{threshold}} before tax',
  'bo.ret.kv.second.awaited': 'Awaited, by another person who holds that right',
  'bo.ret.kv.second.awaited.sub':
    'Above {{threshold}} before tax. For any other person, « Approve » is on.',
  'bo.ret.kv.approved': 'Approved',
  'bo.ret.kv.paid': 'Paid',
  'bo.ret.kv.paid.todo': 'To do: « Pay »',
  'bo.ret.kv.paid.sub': 'Simulated transfer to {{account}}. The firm was told',
  'bo.ret.kv.act': 'On {{date}} at {{time}}, by {{name}}',
  'bo.ret.kv.act.mine': 'On {{date}} at {{time}}, by {{name}} (you)',
  'bo.ret.holds': 'What can hold the payment',
  'bo.ret.agreement': 'Agreement',
  'bo.ret.agreement.in_force': 'In force since {{date}}',
  'bo.ret.agreement.ended': 'Ended on {{date}}',
  'bo.ret.agreement.other': 'Not in force',
  'bo.ret.agreement.none': 'No agreement',
  'bo.ret.attestation': 'Yearly attestation {{year}}',
  'bo.ret.attestation.received': 'Received on {{date}}',
  'bo.ret.attestation.none': 'Not received',
  'bo.ret.account': 'Billing account',
  'bo.ret.account.plain': '{{account}}, checked on {{date}}. Fictitious',
  'bo.ret.account.none': 'No billing account',
  'bo.ret.account.to_check': 'To check',
  'bo.ret.account.to_check.sub': '{{account}}, changed on {{date}} by the firm',
  'bo.ret.account.verified': 'Checked',
  'bo.ret.account.refused': 'Refused',
  'bo.ret.account.decided': '{{account}}, on {{date}} by {{name}}',
  'bo.ret.account.reason': 'Reason: « {{reason}} »',
  'bo.ret.account.refused.next.f': 'The head of the firm is told: she drops another RIB.',
  'bo.ret.account.refused.next.m': 'The head of the firm is told: he drops another RIB.',
  'bo.ret.account.verify': 'Check the account',
  'bo.ret.checks': 'What 1vest checks before approving',
  'bo.ret.check.amount': 'Amount including taxes equal to the statement',
  'bo.ret.check.amount.src': 'Read on the invoice: {{read}}. Statement: {{amount}}.',
  'bo.ret.check.amount.unread': 'Amount not read on the invoice. Statement: {{amount}}.',
  'bo.ret.check.amount.block':
    'An invoice of another amount is not approved: refuse it, the firm deposits another.',
  'bo.ret.check.vat': 'VAT of the firm’s regime',
  'bo.ret.check.vat.src': 'Liable, {{rate}}: {{vat}} on {{net}} before tax.',
  'bo.ret.check.vat.read': 'Liable, {{rate}}: {{vat}} read.',
  'bo.ret.check.vat.differs': 'Liable, {{rate}}: {{vat}} expected, {{read}} read.',
  'bo.ret.check.vat.unread': 'Liable, {{rate}}: VAT not read on the invoice.',
  'bo.ret.check.vat.franchise': 'VAT franchise: no VAT.',
  'bo.ret.check.vat.franchise.read': 'VAT franchise: {{read}} of VAT read.',
  'bo.ret.check.parties': 'Issued by the firm, addressed to 1vest',
  'bo.ret.check.parties.src': 'Issuer read: {{issuer}}. Addressee read: {{addressee}}.',
  'bo.ret.check.parties.no_issuer':
    'Issuer not read on the invoice. Addressee read: {{addressee}}.',
  'bo.ret.check.parties.no_addressee':
    'Issuer read: {{issuer}}. Addressee not read on the invoice.',
  'bo.ret.check.parties.none': 'Neither the issuer nor the addressee is read on the invoice.',
  'bo.ret.check.number': 'Number never received',
  'bo.ret.check.number.src': '{{number}}: no other invoice of the firm carries it.',
  'bo.ret.check.number.seen':
    '{{number}} already carries the invoice for {{quarter}}, received on {{date}}.',
  'bo.ret.check.number.seen.nodate': '{{number}} already carries the invoice for {{quarter}}.',
  'bo.ret.check.number.block': 'A number already received is not approved: refuse the invoice.',
  'bo.ret.check.look': 'To look at before approving: the invoice opens in a new tab.',
  'bo.ret.check.look.action': 'Look',
  'bo.ret.check.look.seen': 'Looked at.',
  'bo.ret.refuse': 'Refuse the invoice',
  'bo.ret.refuse.title': 'Refuse the firm’s invoice',
  'bo.ret.refuse.text':
    '{{number}}, deposited by {{name}} on {{date}}. The firm is told, with your reason. It then validates the invoice drawn up by 1vest, {{ours}}, or deposits another; the statement goes back to « Issued ».',
  'bo.ret.refuse.reason': 'Reason, sent to the firm',
  'bo.ret.refuse.reason.help':
    'Required. Filled in from the blocking controls, to correct if need be. 300 characters at most.',
  'bo.ret.refuse.prefill.amount':
    'The invoice’s amount, {{read}}, is not the statement’s, {{amount}}.',
  'bo.ret.refuse.prefill.number': 'Its number {{number}} was already used for {{quarter}}.',
  'bo.ret.refuse.cancel': 'Cancel',
  'bo.ret.acc.title': 'Check the billing account',
  'bo.ret.acc.sub':
    '{{firm}}. Changed on {{date}} by {{name}}, {{role}}. Statement {{number}} awaits your decision.',
  'bo.ret.acc.sub.nobody':
    '{{firm}}. Changed on {{date}}. Statement {{number}} awaits your decision.',
  'bo.ret.acc.role.f': 'head of the firm',
  'bo.ret.acc.role.m': 'head of the firm',
  'bo.ret.acc.close': 'Close without deciding',
  'bo.ret.acc.piece': '1. The document',
  'bo.ret.acc.rib': 'RIB of the new account',
  'bo.ret.acc.rib.meta.f': 'Dropped by the head of the firm on {{date}}',
  'bo.ret.acc.rib.meta.m': 'Dropped by the head of the firm on {{date}}',
  'bo.ret.acc.rib.see': 'View',
  'bo.ret.acc.rib.see.what': ' the RIB of the new account',
  'bo.ret.acc.read.kept.f':
    'Holder and IBAN read on the RIB. The head of the firm kept them as they were, with no correction. To check on the document.',
  'bo.ret.acc.read.kept.m':
    'Holder and IBAN read on the RIB. The head of the firm kept them as they were, with no correction. To check on the document.',
  'bo.ret.acc.read.changed.f':
    'Holder and IBAN read on the RIB. The head of the firm corrected the IBAN: to check on the document.',
  'bo.ret.acc.read.changed.m':
    'Holder and IBAN read on the RIB. The head of the firm corrected the IBAN: to check on the document.',
  'bo.ret.acc.read.none': 'Nothing was read on the RIB: to check on the document.',
  'bo.ret.acc.ai': 'Artificial intelligence',
  'bo.ret.acc.accounts': '2. The two accounts',
  'bo.ret.acc.accounts.caption': 'Old and new billing account. Fictitious demonstration accounts.',
  'bo.ret.acc.col.data': 'Data',
  'bo.ret.acc.col.old': 'Old account',
  'bo.ret.acc.col.new': 'New account',
  'bo.ret.acc.holder': 'Holder',
  'bo.ret.acc.iban': 'IBAN',
  'bo.ret.acc.country': 'Country',
  'bo.ret.acc.kept': 'Read on the RIB, kept',
  'bo.ret.acc.changed': 'Corrected by the firm',
  'bo.ret.acc.typed': 'Typed by the firm',
  'bo.ret.acc.old.verified': 'Checked on {{date}}',
  'bo.ret.acc.none': 'None',
  'bo.ret.acc.checks': '3. Controls',
  'bo.ret.acc.checks.label': 'Control of the new account',
  'bo.ret.acc.check.holder': 'Account in the firm’s name',
  'bo.ret.acc.check.holder.src': 'RIB: {{read}}. Record: {{firm}}.',
  'bo.ret.acc.check.holder.unread': 'Holder not read on the RIB. Record: {{firm}}.',
  'bo.ret.acc.check.iban': 'Valid IBAN',
  'bo.ret.acc.check.iban.ok': 'Check digits verified.',
  'bo.ret.acc.check.iban.ko': 'The check digits do not match.',
  'bo.ret.acc.check.sepa': 'Account in the SEPA area',
  'bo.ret.acc.check.sepa.out': '{{country}}, outside the SEPA area.',
  'bo.ret.acc.check.unique': 'IBAN of no other firm or client',
  'bo.ret.acc.check.unique.ok': 'No other record carries this IBAN.',
  'bo.ret.acc.check.unique.ko': 'Another record carries this IBAN.',
  'bo.ret.acc.check.code': 'Change confirmed by the firm',
  'bo.ret.acc.check.code.ok.f':
    'Code sent by e-mail to the head of the firm, typed on {{date}} at {{time}}.',
  'bo.ret.acc.check.code.ok.m':
    'Code sent by e-mail to the head of the firm, typed on {{date}} at {{time}}.',
  'bo.ret.acc.check.code.none': 'No confirmation by code.',
  'bo.ret.acc.decision': '4. Your decision',
  'bo.ret.acc.if.ok': 'If you validate',
  'bo.ret.acc.if.ok.text.f':
    'The account turns « Checked ». {{number}} leaves the hold and resumes; the next payments go to this account. The head of the firm sees « Checked » in « The firm », block « Billing ».',
  'bo.ret.acc.if.ok.text.m':
    'The account turns « Checked ». {{number}} leaves the hold and resumes; the next payments go to this account. The head of the firm sees « Checked » in « The firm », block « Billing ».',
  'bo.ret.acc.if.ko': 'If you refuse',
  'bo.ret.acc.if.ko.text.f':
    'The account turns « Refused » and the head of the firm is told, with your reason: she drops another RIB. Payments stay on hold; the old account is not taken back, since the firm replaced it.',
  'bo.ret.acc.if.ko.text.m':
    'The account turns « Refused » and the head of the firm is told, with your reason: he drops another RIB. Payments stay on hold; the old account is not taken back, since the firm replaced it.',
  'bo.ret.acc.reason.f': 'Reason for the refusal, sent to the head of the firm',
  'bo.ret.acc.reason.m': 'Reason for the refusal, sent to the head of the firm',
  'bo.ret.acc.reason.help.f':
    'Required to refuse. She reads it in « The firm », block « Billing ». 300 characters at most.',
  'bo.ret.acc.reason.help.m':
    'Required to refuse. He reads it in « The firm », block « Billing ». 300 characters at most.',
  'bo.ret.acc.close.button': 'Close',
  'bo.ret.acc.refuse': 'Refuse the account',
  'bo.ret.acc.refuse.why': '« Refuse the account » turns on with the reason.',
  'bo.ret.refuse.why': '« Refuse the invoice » turns on with the reason.',
  'bo.ret.acc.validate': 'Validate the account',
  'bo.ret.done.close': 'Close',
  'bo.ret.done.approved.title': 'Statement approved',
  'bo.ret.done.approved': '{{number}} turns « Approved »: its payment joins the payments to send.',
  'bo.ret.done.approved.second':
    '{{number}} turns « Approved » after two approvals: its payment joins the payments to send.',
  'bo.ret.done.first.title': 'First approval recorded',
  'bo.ret.done.first': '{{number}} awaits a second approval, by another person.',
  'bo.ret.done.paid.title': 'Statement paid',
  'bo.ret.done.paid': 'Simulated transfer of {{amount}} to {{firm}}, who is told.',
  'bo.ret.done.verified.title': 'Account checked',
  'bo.ret.done.verified': 'Payments to {{firm}} now go to this account. {{number}} resumes.',
  'bo.ret.done.refused.title': 'Account refused',
  'bo.ret.done.refused.f':
    'The head of the firm is told, with your reason. {{number}} stays on hold for another account.',
  'bo.ret.done.refused.m':
    'The head of the firm is told, with your reason. {{number}} stays on hold for another account.',
  'bo.ret.done.invoice_refused.title': 'Invoice refused',
  'bo.ret.done.invoice_refused':
    'The firm is told, with your reason. {{number}} goes back to « Issued ».',
  'bo.error.conflict.gate.on_hold': 'This statement’s payment is on hold: it is not approved yet.',
  'bo.error.conflict.gate.payment_on_hold':
    'This statement’s payment is on hold: a reason has held it since its approval. It leaves when the reason is lifted.',
  'bo.error.conflict.gate.same_approver':
    'You gave the first approval: the second is for another person who holds that right.',
  'bo.error.conflict.gate.invoice_checks':
    'A control of the invoice blocks: the invoice cannot be approved.',
  'bo.error.conflict.gate.bank_details_unverified':
    'The firm’s billing account is not checked: the payment waits.',
  'bo.error.conflict.gate.billing_missing': 'The firm has no billing account.',
  'bo.error.conflict.gate.approved_once':
    'A first approval is already given: the invoice is no longer refused here.',
  'bo.error.conflict.gate.not_deposited':
    'This invoice is 1vest’s: there is no invoice of the firm to refuse.',
  'bo.error.conflict.wrong_status.verified': 'This account is already checked.',
  'bo.error.conflict.wrong_status.refused': 'This account is already refused.',
  'bo.error.conflict.wrong_status.changed':
    'The firm changed its account in the meantime: read the new account before deciding.',
  'bo.error.conflict.wrong_status.approved': 'This statement is already approved.',
  'bo.error.conflict.wrong_status.paid': 'This statement is already paid.',
  'bo.error.conflict.wrong_status.issued': 'This statement still awaits the firm’s invoice.',
  'bo.error.conflict.wrong_status.invoice_received': 'This statement is not approved yet.',
}

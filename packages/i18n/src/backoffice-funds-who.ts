/**
 * BO-61 « Qui peut souscrire » (#616, step 1d of #572). The French is D3 v163's `BO-61-fonds`,
 * `BO-61-part`, `BO-61-part-lue` and `BO-61-eligibilite-etats`.
 */
export const boFundsWhoFr = {
  'bo.fs.who.title': 'Qui peut souscrire',
  'bo.fs.who.journeys': 'Ce qui règle les parcours',
  'bo.fs.who.class': 'Part {{code}}',
  'bo.fs.who.access': 'Règle d’accès du fonds',
  'bo.fs.who.access.retail': 'Ouvert aux investisseurs de détail',
  'bo.fs.who.access.eltif_retail': 'Ouvert aux investisseurs de détail, sous le régime ELTIF',
  'bo.fs.who.access.professional_fps':
    'Réservé aux investisseurs de l’article 423-27 du règlement général de l’AMF',
  'bo.fs.who.access.well_informed_raif': 'Réservé aux investisseurs avertis',
  'bo.fs.who.access.none': 'Non publiée',
  'bo.fs.who.access.note':
    'Fixée par la forme du fonds, {{form}}. Lecture seule : elle change avec la forme du fonds, pas ici.',
  'bo.fs.who.kinds': 'Souscripteurs',
  'bo.fs.who.kind.natural_person': 'Personnes physiques',
  'bo.fs.who.kind.legal_person': 'Personnes morales',
  'bo.fs.who.kind.insurer': 'Entreprises d’assurance',
  'bo.fs.who.kind.financial_institution': 'Établissements financiers',
  'bo.fs.who.kind.management_team': 'Équipe de gestion',
  'bo.fs.who.kinds.add': 'Au moins un. Tels que le règlement du fonds les nomme.',
  'bo.fs.who.never': 'Jamais proposée',
  'bo.fs.who.never.text':
    'Ses souscripteurs ne souscrivent pas sur la plateforme : la part est enregistrée pour les positions et les documents, et n’apparaît dans aucun parcours, aucun catalogue ni aucun portail.',
  'bo.fs.who.professional': 'Clients professionnels uniquement',
  'bo.fs.who.professional.small': 'Au sens de l’article D. 533-11 du code monétaire et financier',
  'bo.fs.who.professional.help':
    'La part n’est proposée qu’à un investisseur classé client professionnel.',
  'bo.fs.who.minimumIn': 'Minimum exprimé',
  'bo.fs.who.inAmount': 'En montant',
  'bo.fs.who.inUnits': 'En parts',
  'bo.fs.who.minimum': 'Minimum de souscription',
  'bo.fs.who.minimum.placeholder': 'Tel que publié',
  'bo.fs.who.minimum.units': 'parts',
  'bo.fs.who.minimum.help': 'Tel que publié, hors droits d’entrée.',
  'bo.fs.who.minimum.unitsHelp': 'Tel que publié. Un ordre est vérifié en nombre de parts.',
  'bo.fs.who.minimum.none': 'Non publié pour cette part.',
  'bo.fs.who.basis': 'Le minimum s’applique à',
  'bo.fs.who.basis.choose': 'À choisir',
  'bo.fs.who.basis.initial': 'Première souscription',
  'bo.fs.who.basis.cumulated': 'Total souscrit dans le fonds',
  'bo.fs.who.basis.initial.help': 'Les souscriptions suivantes n’ont pas de minimum.',
  'bo.fs.who.basis.cumulated.help':
    'Chaque ordre est vérifié avec ce que le porteur a déjà souscrit dans le fonds.',
  'bo.fs.who.retrocession': 'Rétrocession au distributeur',
  'bo.fs.who.retrocession.standard': 'Standard',
  'bo.fs.who.retrocession.reduced': 'Réduite',
  'bo.fs.who.retrocession.none': 'Aucune',
  'bo.fs.who.retrocession.add': 'Aucune : une part sans rétrocession, comme la part D.',
  'bo.fs.who.routes': 'Modes de détention',
  'bo.fs.who.routes.lifeInsurance': 'L’assurance-vie est hors de la démonstration.',
  'bo.fs.who.route.pure_registered': 'Nominatif pur',
  'bo.fs.who.route.securities_account': 'Compte-titres',
  'bo.fs.who.route.unit_linked': 'Assurance-vie (unités de compte)',
  'bo.fs.who.route.lux_unit_linked': 'Assurance-vie luxembourgeoise',
  'bo.fs.who.route.pea_pme': 'PEA-PME',
  'bo.fs.who.document': 'Source : document',
  'bo.fs.who.document.choose': 'À choisir',
  'bo.fs.who.document.regulation': 'Règlement du {{date}}',
  'bo.fs.who.article': 'Source : article',
  'bo.fs.who.article.placeholder': 'Par exemple : 6.3',
  'bo.fs.who.article.add': 'L’article d’où viennent ces conditions.',
  // « Parts », in the side column: a class its subscribers never subscribe here, and the minimum's
  // basis beside its amount.
  'bo.fs.classes.never': 'Équipe de gestion, jamais proposée',
  'bo.fs.classes.neverOffered': 'Jamais proposée',
  'bo.fs.classes.minimum.initial': 'Minimum : {{amount}}, première souscription',
  'bo.fs.classes.minimum.cumulated': 'Minimum : {{amount}}, total souscrit dans le fonds',
  'bo.fs.classes.minimum.units': 'Minimum : {{units}} parts',
  'bo.fs.classLabel.never': 'Part {{code}}, jamais proposée',
  // A refusal of « Enregistrer les changements » with no subscriber checked; no frame draws it.
  'bo.error.invalid.subscriberKinds.required': 'Cochez au moins un souscripteur.',
  'bo.error.invalid.minimumUnits.invalid': 'Saisissez un nombre entier de parts.',
  'bo.error.invalid.eligibilityDocumentId.not_the_funds':
    'Ce document n’est pas un document du fonds.',
  'bo.error.invalid.eligibilitySource.invalid': 'L’article tient en 200 caractères au plus.',
  // The reading of a KID: « souscripteurs », « clients professionnels » (D3 v163 `BO-61-part-lue`).
  'bo.fs.add.read.name.kinds': 'souscripteurs',
  'bo.fs.add.read.name.professional': 'clients professionnels',
  'bo.fs.add.read.absent': 'Absente du DIC. À saisir depuis le règlement du fonds.',
  'bo.fs.add.read.source': 'Le DIC renvoie au règlement : choisissez-le, saisissez l’article.',
  'bo.fs.add.read.kindsOn': 'Lu page {{page}} du DIC, « Investisseurs de détail visés ».',
  'bo.fs.add.who': '3. Qui peut souscrire',
  'bo.fs.add.decimals.help': 'Selon le règlement du fonds.',
  'bo.fs.add.read.name.basis': 'ce à quoi s’applique le minimum',
  'bo.fs.add.read.name.routes': 'modes de détention',
  'bo.fs.add.read.name.retrocession': 'rétrocession',
  'bo.fs.add.read.name.source': 'source',
  // #656, D3 v165: BO-21's lines 1 and 2 (`BO-21-minimum-etats`), BO-61's states 7 and 8
  // (`BO-61-eligibilite-etats`).
  'bo.check.1.source.minimum_unknown':
    'Ordre\u00a0: {{amount}}. Minimum de la part {{class}}\u00a0: {{units}} parts, sans valeur liquidative publiée.',
  'bo.check.1.block.minimum_unknown':
    'Le minimum de la part est en parts et la part n’a pas encore de valeur liquidative\u00a0: le montant ne peut pas être vérifié. Cette ligne ne se coche pas\u00a0: elle se vérifie d’elle-même dès qu’une valeur liquidative est publiée ou saisie.',
  'bo.check.1.minimum.units':
    '{{units}} parts, soit {{minimum}} à la dernière valeur liquidative, {{nav}} au {{navDate}}',
  'bo.check.1.minimum.units.one':
    '1 part, soit {{minimum}} à la dernière valeur liquidative, {{nav}} au {{navDate}}',
  'bo.check.1.source.minimum_unknown.one':
    'Ordre\u00a0: {{amount}}. Minimum de la part {{class}}\u00a0: 1 part, sans valeur liquidative publiée.',
  'bo.check.1.block.minimum_unknown.one':
    'Le minimum de la part est en parts et la part n’a pas encore de valeur liquidative\u00a0: le montant ne peut pas être vérifié. Cette ligne ne se coche pas\u00a0: elle se vérifie d’elle-même dès qu’une valeur liquidative est publiée ou saisie.',
  'bo.check.1.source.below.units':
    'Ordre\u00a0: {{amount}}. Minimum de la part {{class}}\u00a0: {{minimum}}.',
  'bo.check.1.block.below.units':
    'Le montant est sous le minimum de la part. Cette ligne ne se coche pas\u00a0: l’ordre se corrige, ou une demande est ouverte.',
  'bo.check.1.heldUnits': 'Déjà souscrit\u00a0: {{n}} parts.',
  'bo.check.1.heldUnits.one': 'Déjà souscrit\u00a0: {{n}} part.',
  'bo.check.2.source.not_on_the_platform.routes':
    'Données du fonds\u00a0: part {{class}}, {{holder}}, {{channel}}. Modes de détention\u00a0: {{routes}}, sans nominatif pur.',
  'bo.check.2.block.not_on_the_platform.routes':
    'La plateforme n’enregistre des parts qu’au nominatif pur, et la part {{class}} ne le prévoit plus. Cette ligne ne se coche pas\u00a0: elle se vérifie de nouveau quand «\u00a0Nominatif pur\u00a0» est recoché sur la part.',
  'bo.check.holder.person': 'particulier',
  'bo.check.holder.entity': 'personne morale',
  'bo.check.and': '{{list}} et {{last}}',
  'bo.check.route.pure_registered': 'nominatif pur',
  'bo.check.route.securities_account': 'compte-titres',
  'bo.check.route.unit_linked': 'assurance-vie (unités de compte)',
  'bo.check.route.lux_unit_linked': 'assurance-vie luxembourgeoise',
  'bo.check.route.pea_pme': 'PEA-PME',
  'bo.check.action.nav': 'Saisir une valeur liquidative',
  'bo.check.action.class': 'Voir la part',
  'bo.fs.who.access.unread': 'Aucun document lu ne donne la forme du fonds. Lecture seule.',
  'bo.fs.classes.noPureRegistered': 'Sans nominatif pur, jamais proposée',
  'bo.fs.who.routes.never': 'Jamais proposée sans le nominatif pur',
  'bo.fs.who.routes.never.text':
    'La plateforme n’enregistre des parts qu’au nominatif pur. Sans lui, la part {{code}} sort de tous les catalogues et de tous les parcours.',
  // « Ajouter une part », before the class has a code.
  'bo.fs.who.routes.never.text.new':
    'La plateforme n’enregistre des parts qu’au nominatif pur. Sans lui, la part sort de tous les catalogues et de tous les parcours.',
  'bo.fs.who.routes.never.orders':
    'La plateforme n’enregistre des parts qu’au nominatif pur. Sans lui, la part {{code}} sort de tous les catalogues et de tous les parcours, et ses {{n}} ordres ouverts sont bloqués à la ligne 2 de leur contrôle.',
  // One open order: the frame's sentence in the singular.
  'bo.fs.who.routes.never.orders.one':
    'La plateforme n’enregistre des parts qu’au nominatif pur. Sans lui, la part {{code}} sort de tous les catalogues et de tous les parcours, et son ordre ouvert est bloqué à la ligne 2 de son contrôle.',
  'bo.fs.who.routes.never.link': 'Voir les {{n}} ordres ouverts',
  'bo.fs.who.routes.never.link.one': 'Voir l’ordre ouvert',
} as const

export const boFundsWhoEn: Record<keyof typeof boFundsWhoFr, string> = {
  'bo.fs.who.title': 'Who may subscribe',
  'bo.fs.who.journeys': 'What drives the journeys',
  'bo.fs.who.class': 'Class {{code}}',
  'bo.fs.who.access': 'Fund access rule',
  'bo.fs.who.access.retail': 'Open to retail investors',
  'bo.fs.who.access.eltif_retail': 'Open to retail investors, under the ELTIF regime',
  'bo.fs.who.access.professional_fps':
    'Reserved to the investors of article 423-27 of the AMF General Regulation',
  'bo.fs.who.access.well_informed_raif': 'Reserved to well-informed investors',
  'bo.fs.who.access.none': 'Not published',
  'bo.fs.who.access.note':
    'Set by the fund’s legal form, {{form}}. Read only: it changes with the fund’s form, not here.',
  'bo.fs.who.kinds': 'Subscribers',
  'bo.fs.who.kind.natural_person': 'Natural persons',
  'bo.fs.who.kind.legal_person': 'Legal persons',
  'bo.fs.who.kind.insurer': 'Insurance companies',
  'bo.fs.who.kind.financial_institution': 'Financial institutions',
  'bo.fs.who.kind.management_team': 'Management team',
  'bo.fs.who.kinds.add': 'At least one. As the fund’s rules name them.',
  'bo.fs.who.never': 'Never offered',
  'bo.fs.who.never.text':
    'Its subscribers do not subscribe on the platform: the class is recorded for positions and documents, and appears in no journey, no catalogue and no portal.',
  'bo.fs.who.professional': 'Professional clients only',
  'bo.fs.who.professional.small':
    'Within the meaning of article D. 533-11 of the French Monetary and Financial Code',
  'bo.fs.who.professional.help':
    'The class is offered only to an investor classified as a professional client.',
  'bo.fs.who.minimumIn': 'Minimum expressed',
  'bo.fs.who.inAmount': 'As an amount',
  'bo.fs.who.inUnits': 'In units',
  'bo.fs.who.minimum': 'Minimum subscription',
  'bo.fs.who.minimum.placeholder': 'As published',
  'bo.fs.who.minimum.units': 'units',
  'bo.fs.who.minimum.help': 'As published, excluding entry fees.',
  'bo.fs.who.minimum.unitsHelp': 'As published. An order is checked in number of units.',
  'bo.fs.who.minimum.none': 'Not published for this class.',
  'bo.fs.who.basis': 'The minimum applies to',
  'bo.fs.who.basis.choose': 'To choose',
  'bo.fs.who.basis.initial': 'First subscription',
  'bo.fs.who.basis.cumulated': 'Total subscribed in the fund',
  'bo.fs.who.basis.initial.help': 'Later subscriptions have no minimum.',
  'bo.fs.who.basis.cumulated.help':
    'Each order is checked with what the holder has already subscribed in the fund.',
  'bo.fs.who.retrocession': 'Retrocession to the distributor',
  'bo.fs.who.retrocession.standard': 'Standard',
  'bo.fs.who.retrocession.reduced': 'Reduced',
  'bo.fs.who.retrocession.none': 'None',
  'bo.fs.who.retrocession.add': 'None: a class without retrocession, as class D.',
  'bo.fs.who.routes': 'Holding routes',
  'bo.fs.who.routes.lifeInsurance': 'Life insurance is outside the demonstration.',
  'bo.fs.who.route.pure_registered': 'Pure registered',
  'bo.fs.who.route.securities_account': 'Securities account',
  'bo.fs.who.route.unit_linked': 'Life insurance (unit-linked)',
  'bo.fs.who.route.lux_unit_linked': 'Luxembourg life insurance',
  'bo.fs.who.route.pea_pme': 'PEA-PME',
  'bo.fs.who.document': 'Source: document',
  'bo.fs.who.document.choose': 'To choose',
  'bo.fs.who.document.regulation': 'Regulations of {{date}}',
  'bo.fs.who.article': 'Source: article',
  'bo.fs.who.article.placeholder': 'For example: 6.3',
  'bo.fs.who.article.add': 'The article these conditions come from.',
  'bo.fs.classes.never': 'Management team, never offered',
  'bo.fs.classes.neverOffered': 'Never offered',
  'bo.fs.classes.minimum.initial': 'Minimum: {{amount}}, first subscription',
  'bo.fs.classes.minimum.cumulated': 'Minimum: {{amount}}, total subscribed in the fund',
  'bo.fs.classes.minimum.units': 'Minimum: {{units}} units',
  'bo.fs.classLabel.never': 'Class {{code}}, never offered',
  'bo.error.invalid.subscriberKinds.required': 'Tick at least one subscriber.',
  'bo.error.invalid.minimumUnits.invalid': 'Enter a whole number of units.',
  'bo.error.invalid.eligibilityDocumentId.not_the_funds': 'This document is not one of the fund’s.',
  'bo.error.invalid.eligibilitySource.invalid': 'The article holds 200 characters at most.',
  'bo.fs.add.read.name.kinds': 'subscribers',
  'bo.fs.add.read.name.professional': 'professional clients',
  'bo.fs.add.read.absent': 'Not in the KID. To enter from the fund’s rules.',
  'bo.fs.add.read.source': 'The KID refers to the rules: choose them, enter the article.',
  'bo.fs.add.read.kindsOn': 'Read on page {{page}} of the KID, « Retail investors targeted ».',
  'bo.fs.add.who': '3. Who may subscribe',
  'bo.fs.add.decimals.help': 'As the fund’s rules set it.',
  'bo.fs.add.read.name.basis': 'what the minimum applies to',
  'bo.fs.add.read.name.routes': 'holding routes',
  'bo.fs.add.read.name.retrocession': 'retrocession',
  'bo.fs.add.read.name.source': 'source',
  'bo.check.1.source.minimum_unknown':
    'Order: {{amount}}. Minimum of class {{class}}: {{units}} units, with no NAV published.',
  'bo.check.1.block.minimum_unknown':
    'The class’s minimum is in units and the class has no NAV yet: the amount cannot be checked. This line cannot be ticked: it checks itself as soon as a NAV is published or entered.',
  'bo.check.1.minimum.units':
    '{{units}} units, that is {{minimum}} at the last NAV, {{nav}} on {{navDate}}',
  'bo.check.1.minimum.units.one':
    '1 unit, that is {{minimum}} at the last NAV, {{nav}} on {{navDate}}',
  'bo.check.1.source.minimum_unknown.one':
    'Order: {{amount}}. Minimum of class {{class}}: 1 unit, with no NAV published.',
  'bo.check.1.block.minimum_unknown.one':
    'The class’s minimum is in units and the class has no NAV yet: the amount cannot be checked. This line cannot be ticked: it checks itself as soon as a NAV is published or entered.',
  'bo.check.1.source.below.units': 'Order: {{amount}}. Minimum of class {{class}}: {{minimum}}.',
  'bo.check.1.block.below.units':
    'The amount is below the class’s minimum. This line cannot be ticked: the order is corrected, or a request is opened.',
  'bo.check.1.heldUnits': 'Already subscribed: {{n}} units.',
  'bo.check.1.heldUnits.one': 'Already subscribed: {{n}} unit.',
  'bo.check.2.source.not_on_the_platform.routes':
    'Fund data: class {{class}}, {{holder}}, {{channel}}. Holding routes: {{routes}}, without pure registered form.',
  'bo.check.2.block.not_on_the_platform.routes':
    'The platform records units only in pure registered form, and class {{class}} no longer provides it. This line cannot be ticked: it checks again once « Pure registered » is ticked on the class again.',
  'bo.check.holder.person': 'retail',
  'bo.check.holder.entity': 'legal person',
  'bo.check.and': '{{list}} and {{last}}',
  'bo.check.route.pure_registered': 'pure registered',
  'bo.check.route.securities_account': 'securities account',
  'bo.check.route.unit_linked': 'life insurance (unit-linked)',
  'bo.check.route.lux_unit_linked': 'Luxembourg life insurance',
  'bo.check.route.pea_pme': 'PEA-PME',
  'bo.check.action.nav': 'Enter a NAV',
  'bo.check.action.class': 'See the class',
  'bo.fs.who.access.unread': 'No document read gives the fund’s legal form. Read only.',
  'bo.fs.classes.noPureRegistered': 'Without pure registered form, never offered',
  'bo.fs.who.routes.never': 'Never offered without pure registered form',
  'bo.fs.who.routes.never.text':
    'The platform records units only in pure registered form. Without it, class {{code}} leaves every catalogue and every journey.',
  'bo.fs.who.routes.never.text.new':
    'The platform records units only in pure registered form. Without it, the class leaves every catalogue and every journey.',
  'bo.fs.who.routes.never.orders':
    'The platform records units only in pure registered form. Without it, class {{code}} leaves every catalogue and every journey, and its {{n}} open orders are blocked at line 2 of their check.',
  'bo.fs.who.routes.never.orders.one':
    'The platform records units only in pure registered form. Without it, class {{code}} leaves every catalogue and every journey, and its open order is blocked at line 2 of its check.',
  'bo.fs.who.routes.never.link': 'See the {{n}} open orders',
  'bo.fs.who.routes.never.link.one': 'See the open order',
}

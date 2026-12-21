/**
 * Messages written « au nom de » an entity, filed with it (#1307): D1 (suite) v69
 * `EcrireConseillerEntite`, `MEcrireConseillerEntite`; D2 v217 `PAR-messages-entite`.
 */
export const entityMessagesFr = {
  // D2 v217 state 1: the panel « Messages de [société] ».
  'partner.em.panel.title': 'Messages de {{name}}',
  'partner.em.panel.sub': 'Souscripteur du {{household}} · signataire : {{signer}}',
  'partner.em.panel.sub.alone': 'Signataire : {{signer}}',
  'partner.em.signer': '{{name}}, au titre de {{role}}',
  'partner.em.role.president': 'la présidence',
  'partner.em.role.manager': 'la gérance',
  'partner.em.role.legal': 'la représentation légale',
  'partner.em.role.signatory': 'la signature habilitée',
  'partner.em.panel.file': 'Dossier de la société',
  'partner.em.panel.positions': 'Positions de la société',
  'partner.em.panel.list': 'Messages écrits au nom de {{name}}',
  'partner.em.by.legal_representative': 'De {{name}}, représentant légal',
  'partner.em.by.member': 'De {{name}}, membre de l’équipe de la société',
  'partner.em.for': 'Au nom de {{name}}',
  'partner.em.reference': 'référence {{reference}} (fictif)',
  'partner.em.concern.file': 'Dossier de la société',
  'partner.em.call': 'Appeler, {{phone}}',
  'partner.em.reply.note':
    'Les coordonnées de la personne qui a écrit, déclarées par la société ; jamais celles du représentant légal à sa place.',
  // State 2: the « Messages » column of « Souscripteurs ».
  'partner.em.col': 'Messages',
  'partner.em.cell': 'Messages',
  'partner.em.cell.of': ' de {{name}}',
  'partner.em.cell.unread.one': ', 1 non lu',
  'partner.em.cell.unread.many': ', {{n}} non lus',
  'partner.em.cell.person': 'Dans l’onglet « Messages »',
  'partner.em.subscribers': 'Souscripteurs',
  'partner.em.subscribers.caption': 'Souscripteurs de la fiche de {{name}}',
  // State 3: « Ce qui est attendu ».
  'partner.em.expected': 'Message pour {{name}}, non lu',
  'partner.em.expected.by': 'De {{name}}',
  // State 5: a person's own « Messages » tab.
  'partner.em.note': 'Les messages écrits au nom de {{name}} sont rangés avec la société.',
  'partner.em.note.link': 'Messages de la société ({{n}})',
  'partner.em.own': 'Écrit en son nom',
  // D1 suite v69 3 a: « Au nom de » in a retail client's own form.
  'inv.em.self': 'Vous, {{name}}',
  'inv.em.self.desc': 'Votre dossier et vos souscriptions',
  'inv.em.company.desc': 'Vous la représentez : au titre de {{role}}',
  'inv.em.role.president': 'la présidence',
  'inv.em.role.manager': 'la gérance',
  'inv.em.role.legal': 'la représentation légale',
  // State 2: the team's « Mon conseiller »; 3 c: a representative's own list.
  'inv.em.team.title': 'Messages de l’équipe à {{name}}',
  'inv.em.line.team':
    'Pour {{entity}} · de {{author}} · envoyé le {{date}} à {{time}} · {{reference}} (fictif)',
  'inv.em.line.team.vowel':
    'Pour {{entity}} · d’{{author}} · envoyé le {{date}} à {{time}} · {{reference}} (fictif)',
  'inv.em.line.team.you':
    'Pour {{entity}} · de vous · envoyé le {{date}} à {{time}} · {{reference}} (fictif)',
  'inv.em.line.for': 'Pour {{entity}} · envoyé le {{date}} à {{time}} · {{reference}} (fictif)',
  'inv.em.from': 'De',
  'inv.em.from.you': 'Vous',
  'inv.em.attachment.none': 'Aucune',
  'inv.em.team.foot':
    'Les plus récents d’abord. {{name}} répond par téléphone ou par e-mail : ses réponses ne s’affichent pas ici. Chaque message reste rangé avec l’entité pour laquelle il a été écrit.',
} as const

export const entityMessagesEn: Record<keyof typeof entityMessagesFr, string> = {
  'partner.em.panel.title': 'Messages from {{name}}',
  'partner.em.panel.sub': 'Subscriber in {{household}} · signatory: {{signer}}',
  'partner.em.panel.sub.alone': 'Signatory: {{signer}}',
  'partner.em.signer': '{{name}}, as {{role}}',
  'partner.em.role.president': 'chair',
  'partner.em.role.manager': 'manager',
  'partner.em.role.legal': 'legal representative',
  'partner.em.role.signatory': 'authorised signatory',
  'partner.em.panel.file': 'The company’s file',
  'partner.em.panel.positions': 'The company’s positions',
  'partner.em.panel.list': 'Messages written on behalf of {{name}}',
  'partner.em.by.legal_representative': 'From {{name}}, legal representative',
  'partner.em.by.member': 'From {{name}}, member of the company’s team',
  'partner.em.for': 'On behalf of {{name}}',
  'partner.em.reference': 'reference {{reference}} (fictitious)',
  'partner.em.concern.file': 'The company’s file',
  'partner.em.call': 'Call, {{phone}}',
  'partner.em.reply.note':
    'The details of the person who wrote, as the company declared them; never the legal representative’s in their place.',
  'partner.em.col': 'Messages',
  'partner.em.cell': 'Messages',
  'partner.em.cell.of': ' from {{name}}',
  'partner.em.cell.unread.one': ', 1 unread',
  'partner.em.cell.unread.many': ', {{n}} unread',
  'partner.em.cell.person': 'In the « Messages » tab',
  'partner.em.subscribers': 'Subscribers',
  'partner.em.subscribers.caption': 'Subscribers on {{name}}’s record',
  'partner.em.expected': 'Message for {{name}}, unread',
  'partner.em.expected.by': 'From {{name}}',
  'partner.em.note': 'Messages written on behalf of {{name}} are filed with the company.',
  'partner.em.note.link': 'The company’s messages ({{n}})',
  'partner.em.own': 'Written in their own name',
  'inv.em.self': 'You, {{name}}',
  'inv.em.self.desc': 'Your file and your subscriptions',
  'inv.em.company.desc': 'You represent it: as {{role}}',
  'inv.em.role.president': 'chair',
  'inv.em.role.manager': 'manager',
  'inv.em.role.legal': 'legal representative',
  'inv.em.team.title': 'The team’s messages to {{name}}',
  'inv.em.line.team':
    'For {{entity}} · from {{author}} · sent on {{date}} at {{time}} · {{reference}} (fictitious)',
  'inv.em.line.team.vowel':
    'For {{entity}} · from {{author}} · sent on {{date}} at {{time}} · {{reference}} (fictitious)',
  'inv.em.line.team.you':
    'For {{entity}} · from you · sent on {{date}} at {{time}} · {{reference}} (fictitious)',
  'inv.em.line.for': 'For {{entity}} · sent on {{date}} at {{time}} · {{reference}} (fictitious)',
  'inv.em.from': 'From',
  'inv.em.from.you': 'You',
  'inv.em.attachment.none': 'None',
  'inv.em.team.foot':
    'Newest first. {{name}} answers by phone or by e-mail: their answers do not show here. Each message stays filed with the entity it was written for.',
}

// INV-102 « Mon conseiller » (D1 v219 `MonConseiller`, `MonConseillerDirect`,
// `MonConseillerAncienneDirecte`, `MMonConseiller`, `MMonConseillerDirect`), and « Être mis en
// relation » from it and from a fund sold with an adviser only (v186 `FondsConseillerDirect`).

export const investorAdviserFr = {
  'inv.adv.band': 'Votre conseiller',
  'inv.adv.write': 'Écrire',
  'inv.adv.call': 'Appeler',
  'inv.adv.sees': 'Ce que voit son cabinet',
  'inv.adv.sees.body':
    '{{firm}} voit votre dossier d’investisseur et les souscriptions préparées avec vous. Votre conseiller peut préparer une souscription : c’est vous qui la vérifiez et la signez ici.',
  'inv.adv.since': '{{adviser}}, {{firm}}, depuis le {{date}}.',
  'inv.adv.since.nodate': '{{adviser}}, {{firm}}.',
  'inv.adv.sees.firm':
    'Son cabinet voit votre dossier d’investisseur et les souscriptions préparées avec vous.',
  'inv.adv.switch.f': 'Montrer à mon cabinet mes souscriptions faites seule',
  'inv.adv.switch.m': 'Montrer à mon cabinet mes souscriptions faites seul',
  'inv.adv.switch.help':
    'Votre cabinet pourra suivre aussi ces souscriptions, sans pouvoir les modifier. Cela ne change ni vos frais ni sa rémunération. Vous changez ce choix quand vous voulez ; votre cabinet en est informé.',
  'inv.adv.switch.on.f': 'Choix activé : votre cabinet voit aussi vos souscriptions faites seule.',
  'inv.adv.switch.on.m': 'Choix activé : votre cabinet voit aussi vos souscriptions faites seul.',
  'inv.adv.switch.off.f':
    'Choix désactivé : votre cabinet ne voit pas vos souscriptions faites seule.',
  'inv.adv.switch.off.m':
    'Choix désactivé : votre cabinet ne voit pas vos souscriptions faites seul.',
  'inv.adv.switch.failed': 'Votre choix n’a pas pu être enregistré. Réessayez.',
  'inv.adv.change': 'Changer de conseiller',
  'inv.adv.change.body':
    'Un changement de conseiller se fait avec notre équipe. Écrivez-nous ou appelez-nous : nous vous expliquons la suite.',
  'inv.adv.none': 'Vous investissez sans conseiller',
  'inv.adv.none.body.f':
    'Vous souscrivez seule, en direct. Certains fonds se souscrivent uniquement avec un conseiller en gestion de patrimoine.',
  'inv.adv.none.body.m':
    'Vous souscrivez seul, en direct. Certains fonds se souscrivent uniquement avec un conseiller en gestion de patrimoine.',
  'inv.adv.none.have': 'Vous avez un conseiller ?',
  'inv.adv.none.have.body':
    'Demandez-lui de vous inviter dans cet espace. Il préparera la souscription, et vous la signerez ici.',
  'inv.adv.none.not': 'Vous n’en avez pas ?',
  'inv.adv.none.not.body':
    'Nous pouvons vous mettre en relation avec un conseiller partenaire de 1vest. Rien ne vous engage.',
  'inv.adv.question': 'Une question ?',
  'inv.adv.question.body':
    'Notre équipe répond aux clientes et clients qui investissent en direct.',
  'inv.ir.name': 'Relations investisseurs',
  'inv.ir.role': '1vest',
  'inv.relation.ask': 'Être mis en relation',
  'inv.relation.sent': 'Demande envoyée',
  'inv.relation.sent.body':
    'Notre équipe vous écrira à {{to}} pour vous proposer un conseiller. Rien ne vous engage.',
  'inv.relation.failed': 'Votre demande n’a pas pu être envoyée. Réessayez.',
}

export const investorAdviserEn: Record<keyof typeof investorAdviserFr, string> = {
  'inv.adv.band': 'Your adviser',
  'inv.adv.write': 'Write',
  'inv.adv.call': 'Call',
  'inv.adv.sees': 'What their firm sees',
  'inv.adv.sees.body':
    '{{firm}} sees your investor file and the subscriptions prepared with you. Your adviser can prepare a subscription: you check it and sign it here.',
  'inv.adv.since': '{{adviser}}, {{firm}}, since {{date}}.',
  'inv.adv.since.nodate': '{{adviser}}, {{firm}}.',
  'inv.adv.sees.firm':
    'Their firm sees your investor file and the subscriptions prepared with you.',
  'inv.adv.switch.f': 'Show my firm the subscriptions I made on my own',
  'inv.adv.switch.m': 'Show my firm the subscriptions I made on my own',
  'inv.adv.switch.help':
    'Your firm will also follow these subscriptions, without being able to change them. This changes neither your fees nor its pay. You change this choice whenever you want; your firm is told.',
  'inv.adv.switch.on.f': 'Choice on: your firm also sees the subscriptions you made on your own.',
  'inv.adv.switch.on.m': 'Choice on: your firm also sees the subscriptions you made on your own.',
  'inv.adv.switch.off.f':
    'Choice off: your firm does not see the subscriptions you made on your own.',
  'inv.adv.switch.off.m':
    'Choice off: your firm does not see the subscriptions you made on your own.',
  'inv.adv.switch.failed': 'Your choice could not be saved. Try again.',
  'inv.adv.change': 'Change adviser',
  'inv.adv.change.body':
    'A change of adviser is made with our team. Write to us or call us: we explain what comes next.',
  'inv.adv.none': 'You invest without an adviser',
  'inv.adv.none.body.f':
    'You subscribe on your own, directly. Some funds can only be subscribed with a wealth adviser.',
  'inv.adv.none.body.m':
    'You subscribe on your own, directly. Some funds can only be subscribed with a wealth adviser.',
  'inv.adv.none.have': 'Do you have an adviser?',
  'inv.adv.none.have.body':
    'Ask them to invite you into this space. They will prepare the subscription, and you will sign it here.',
  'inv.adv.none.not': 'You don’t have one?',
  'inv.adv.none.not.body':
    'We can put you in touch with a partner adviser of 1vest. Nothing commits you.',
  'inv.adv.question': 'A question?',
  'inv.adv.question.body': 'Our team answers clients who invest directly.',
  'inv.ir.name': 'Investor relations',
  'inv.ir.role': '1vest',
  'inv.relation.ask': 'Be put in touch',
  'inv.relation.sent': 'Request sent',
  'inv.relation.sent.body':
    'Our team will write to you at {{to}} to propose an adviser. Nothing commits you.',
  'inv.relation.failed': 'Your request could not be sent. Try again.',
}

// « Demander à être contactée », the contact request of the assisted path (D1 `TestBloque`,
// `TestEltifRefuse`, `BrancheAssistee`; the request sent, still open, and without a phone: v211 `ContactEtats`).
// `.m` and `.f` follow the holder's civility.

export const investorContactFr = {
  'inv.contact.test.title': 'Un conseiller peut vous accompagner',
  'inv.contact.test.lead':
    'Il répond à vos questions sur ce type de placement et sur votre situation.',
  'inv.contact.test.placeholder.m': 'Ce sur quoi vous souhaitez être accompagné',
  'inv.contact.test.placeholder.f': 'Ce sur quoi vous souhaitez être accompagnée',
  'inv.contact.test.caption':
    'Votre demande est transmise à nos équipes. Votre dossier reste enregistré : rien n’est perdu.',
  'inv.contact.message': 'Votre message (facultatif)',
  'inv.contact.how.m': 'Comment souhaitez-vous être contacté ?',
  'inv.contact.how.f': 'Comment souhaitez-vous être contactée ?',
  'inv.contact.email': 'Par e-mail',
  'inv.contact.phone': 'Par téléphone',
  'inv.contact.ask.m': 'Demander à être contacté',
  'inv.contact.ask.f': 'Demander à être contactée',
  'inv.contact.sent': 'Votre demande est envoyée',
  'inv.contact.open': 'Votre demande est en cours',
  'inv.contact.when': 'Envoyée le {{date}} à {{time}}.',
  'inv.contact.reaches': 'Un conseiller vous contacte',
  'inv.contact.will_reach.m': 'Vous serez contacté',
  'inv.contact.will_reach.f': 'Vous serez contactée',
  'inv.contact.by.email': 'par e-mail',
  'inv.contact.by.phone': 'par téléphone',
  'inv.contact.to.email': ', à {{to}}.',
  'inv.contact.to.phone': ', au {{to}}.',
  'inv.contact.again': 'Une nouvelle demande sera possible une fois celle-ci traitée.',
  'inv.contact.kept': 'Votre dossier reste enregistré : rien n’est perdu.',
  'inv.contact.failed': 'Votre demande n’a pas été envoyée. Réessayez dans un instant.',
  'inv.contact.no_phone':
    'Aucun numéro de téléphone n’est enregistré : choisissez l’e-mail, ou ajoutez votre numéro à l’étape « Coordonnées ».',
  // INV-51 « Ce n'est pas votre situation ? » (D1 v209 `BrancheAssistee`, v212 `BrancheAssisteeDirect`).
  'inv.assist.link': 'Ce n’est pas votre situation ?',
  'inv.assist.title': 'Ce n’est pas votre situation ?',
  'inv.assist.question': 'Quelle est votre situation ?',
  'inv.assist.own': 'C’est le parcours que vous suivez',
  'inv.assist.own.body.m':
    'Vous investissez en votre nom, seul. Si votre situation est une autre, choisissez-la : vous verrez comment elle est traitée.',
  'inv.assist.own.body.f':
    'Vous investissez en votre nom, seule. Si votre situation est une autre, choisissez-la : vous verrez comment elle est traitée.',
  'inv.assist.case.alone': 'J’investis en mon nom, seul',
  'inv.assist.case.alone.desc': 'Le parcours que vous suivez',
  'inv.assist.case.joint': 'Souscription à deux',
  'inv.assist.case.joint.desc': 'Deux titulaires pour les mêmes parts',
  'inv.assist.case.minor': 'Pour un enfant mineur',
  'inv.assist.case.minor.desc': 'Avec la signature de ses représentants légaux',
  'inv.assist.case.protected_adult': 'Pour un majeur protégé',
  'inv.assist.case.protected_adult.desc': 'Avec la décision du juge',
  'inv.assist.case.dismemberment': 'Démembrement',
  'inv.assist.case.dismemberment.desc': 'Usufruit et nue-propriété',
  'inv.assist.case.company': 'Au nom d’une société ou d’une holding',
  'inv.assist.case.company.desc': 'Une personne morale souscrit',
  'inv.assist.case.administered': 'Nominatif administré',
  'inv.assist.case.administered.desc':
    'Parts détenues sur un compte-titres, dans une banque ou chez un courtier',
  'inv.assist.planned.advised':
    'Cette situation est prévue. Elle est traitée avec votre conseiller ou avec notre équipe.',
  'inv.assist.planned.direct': 'Cette situation est prévue. Elle est traitée avec notre équipe.',
  'inv.assist.placeholder': 'Précisez votre situation',
  'inv.assist.back': 'Revenir à ma souscription',
  'inv.assist.caption.advised':
    'Votre demande est transmise à votre conseiller et à nos équipes. La souscription préparée en votre nom reste enregistrée : rien n’est perdu.',
  'inv.assist.caption.direct':
    'Votre demande est transmise à nos équipes. Votre souscription reste enregistrée : rien n’est perdu.',
  // INV-44, a « Oui » on the United States (D1 v212 `ResidenceFiscaleEtatsUnisContact`).
  'inv.contact.us.title.m': 'Être contacté',
  'inv.contact.us.title.f': 'Être contactée',
  'inv.contact.us.caption':
    'Votre demande est transmise à nos équipes. Votre dossier reste enregistré : rien n’est perdu.',
} as const

export const investorContactEn: Record<keyof typeof investorContactFr, string> = {
  'inv.contact.test.title': 'An adviser can help you',
  'inv.contact.test.lead':
    'They answer your questions on this kind of investment and on your situation.',
  'inv.contact.test.placeholder.m': 'What you would like help with',
  'inv.contact.test.placeholder.f': 'What you would like help with',
  'inv.contact.test.caption':
    'Your request goes to our teams. Your file stays saved: nothing is lost.',
  'inv.contact.message': 'Your message (optional)',
  'inv.contact.how.m': 'How would you like to be contacted?',
  'inv.contact.how.f': 'How would you like to be contacted?',
  'inv.contact.email': 'By e-mail',
  'inv.contact.phone': 'By phone',
  'inv.contact.ask.m': 'Ask to be contacted',
  'inv.contact.ask.f': 'Ask to be contacted',
  'inv.contact.sent': 'Your request has been sent',
  'inv.contact.open': 'Your request is in progress',
  'inv.contact.when': 'Sent on {{date}} at {{time}}.',
  'inv.contact.reaches': 'An adviser will contact you',
  'inv.contact.will_reach.m': 'You will be contacted',
  'inv.contact.will_reach.f': 'You will be contacted',
  'inv.contact.by.email': 'by e-mail',
  'inv.contact.by.phone': 'by phone',
  'inv.contact.to.email': ', at {{to}}.',
  'inv.contact.to.phone': ', on {{to}}.',
  'inv.contact.again': 'You can make a new request once this one is dealt with.',
  'inv.contact.kept': 'Your file stays saved: nothing is lost.',
  'inv.contact.failed': 'Your request was not sent. Try again in a moment.',
  'inv.contact.no_phone':
    'No phone number is saved: choose e-mail, or add your number at the “Contact details” step.',
  'inv.assist.link': 'Not your situation?',
  'inv.assist.title': 'Not your situation?',
  'inv.assist.question': 'What is your situation?',
  'inv.assist.own': 'This is the path you are following',
  'inv.assist.own.body.m':
    'You invest in your own name, alone. If your situation is another, choose it: you will see how it is handled.',
  'inv.assist.own.body.f':
    'You invest in your own name, alone. If your situation is another, choose it: you will see how it is handled.',
  'inv.assist.case.alone': 'I invest in my own name, alone',
  'inv.assist.case.alone.desc': 'The path you are following',
  'inv.assist.case.joint': 'Joint subscription',
  'inv.assist.case.joint.desc': 'Two holders for the same units',
  'inv.assist.case.minor': 'For a minor child',
  'inv.assist.case.minor.desc': 'With the signature of their legal representatives',
  'inv.assist.case.protected_adult': 'For a protected adult',
  'inv.assist.case.protected_adult.desc': 'With the court’s decision',
  'inv.assist.case.dismemberment': 'Split ownership',
  'inv.assist.case.dismemberment.desc': 'Usufruct and bare ownership',
  'inv.assist.case.company': 'In the name of a company or a holding',
  'inv.assist.case.company.desc': 'A legal entity subscribes',
  'inv.assist.case.administered': 'Administered registered units',
  'inv.assist.case.administered.desc':
    'Units held in a securities account, at a bank or with a broker',
  'inv.assist.planned.advised':
    'This situation is provided for. It is handled with your adviser or with our team.',
  'inv.assist.planned.direct': 'This situation is provided for. It is handled with our team.',
  'inv.assist.placeholder': 'Describe your situation',
  'inv.assist.back': 'Back to my subscription',
  'inv.assist.caption.advised':
    'Your request goes to your adviser and to our teams. The subscription prepared in your name stays saved: nothing is lost.',
  'inv.assist.caption.direct':
    'Your request goes to our teams. Your subscription stays saved: nothing is lost.',
  'inv.contact.us.title.m': 'Be contacted',
  'inv.contact.us.title.f': 'Be contacted',
  'inv.contact.us.caption':
    'Your request goes to our teams. Your file stays saved: nothing is lost.',
}

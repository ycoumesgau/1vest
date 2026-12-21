// The investor portal's access of S-B (lot 2.2, #211): the direct sign-up (D1 `CreationCompte`,
// INV-05), the welcome (D1 `Bienvenue`, INV-04) and the adviser's invitation (D1
// `InvitationConseiller`, INV-03). Texts as the frames write them; a value in braces is filled by
// the screen.
export const investorAccessFr = {
  // INV-05
  'inv.signup.title': 'Créer votre compte',
  'inv.signup.lead':
    'Quatre informations suffisent. Nous vous envoyons ensuite un code à six chiffres, valable dix minutes : il n’y a pas de mot de passe.',
  'inv.signup.email': 'Adresse e-mail',
  'inv.signup.first': 'Prénom',
  'inv.signup.last': 'Nom',
  'inv.signup.phone': 'Téléphone mobile',
  'inv.signup.consent.before': 'J’accepte les ',
  'inv.signup.consent.terms': 'conditions d’utilisation',
  'inv.signup.consent.between': ' et j’ai lu la ',
  'inv.signup.consent.privacy': 'politique de données personnelles',
  'inv.signup.consent.after': '.',
  'inv.signup.submit': 'Créer mon compte',
  'inv.signup.have': 'J’ai déjà un compte',
  'inv.signup.next': 'Ce qui vous attend ensuite',
  'inv.signup.next.file': 'Votre dossier investisseur',
  'inv.signup.next.file.meta':
    'Environ dix minutes, avec une pièce d’identité, un justificatif de domicile et un RIB. Tout est enregistré au fur et à mesure.',
  'inv.signup.next.fund': 'Le choix d’un fonds',
  'inv.signup.next.fund.meta':
    'Les fonds ouverts à la souscription, avec leurs documents et un court questionnaire.',
  'inv.signup.next.order': 'Votre souscription en ligne',
  'inv.signup.next.order.meta':
    'Montant, déclarations et signature, puis le suivi jusqu’à l’émission de vos parts.',
  'inv.signup.adviser':
    'Vous avez un conseiller ? Il peut préparer votre souscription : vous recevez alors une invitation par e-mail, sans créer de compte ici.',
  'inv.signup.demo.title': 'Ceci est une démonstration',
  'inv.signup.demo':
    'Des informations inventées suffisent, sauf votre adresse e-mail\u00a0: elle reçoit votre code. Votre dossier, vos pièces et vos coordonnées bancaires seront lisibles par tout le personnel de la démonstration.',
  'inv.signup.error.plain':
    'Cette adresse n’est pas acceptée. Utilisez des lettres sans accent, des chiffres et les\u00a0signes\u00a0.\u00a0_\u00a0+\u00a0-',
  'inv.signup.refused.title': 'Votre compte n’a pas pu être créé',
  'inv.signup.refused.before':
    'La démonstration a atteint sa limite d’envois pour aujourd’hui. Réessayez demain, ou ouvrez un ',
  'inv.signup.refused.link': 'profil de démonstration',
  'inv.signup.refused.after': '\u00a0: il ne demande pas de code.',
  'inv.signup.codes.title': 'Trop de codes demandés pour cette adresse',
  'inv.signup.codes':
    'Pour la protéger, un nouveau code pourra lui être envoyé dans une heure. Rien n’est perdu\u00a0: vos informations restent saisies.',
  'inv.signup.error.first': 'Saisissez votre prénom.',
  'inv.signup.error.last': 'Saisissez votre nom.',
  'inv.signup.error.phone':
    'Saisissez un numéro de mobile valide, avec l’indicatif du pays si ce n’est pas la France.',
  'inv.signup.error.consent':
    'Cochez la case pour accepter les conditions d’utilisation et créer votre compte.',
  // INV-04
  'inv.welcome.title': 'Bienvenue, {{name}}',
  'inv.welcome.lead': 'Votre compte est créé. Voici ce que contient votre espace.',
  'inv.welcome.file': 'Votre dossier investisseur, à constituer une seule fois.',
  'inv.welcome.funds': 'Les fonds ouverts à la souscription, avec leurs documents.',
  'inv.welcome.follow': 'Le suivi de vos souscriptions et vos documents personnels.',
  'inv.welcome.language': 'Langue de votre espace',
  'inv.welcome.notice.title': 'À lire avant d’entrer',
  'inv.welcome.notice':
    'Cette section est destinée aux clients non professionnels, tels que définis par la directive 2014/65/UE (« directive MIF »). Les informations fournies ici sont indicatives et ne constituent ni une offre, ni une recommandation, ni un conseil en investissement. Avant toute décision d’investissement, veuillez consulter votre conseiller pour vérifier l’adéquation des informations à votre situation et à vos objectifs.',
  'inv.welcome.accept': 'J’ai lu et j’accepte',
  'inv.welcome.once':
    'Cet avertissement vous est présenté une seule fois. Vous le retrouvez dans les informations légales de votre espace.',
  'inv.welcome.failed': 'Votre réponse n’a pas pu être enregistrée. Réessayez dans un instant.',
  // INV-03, a client invited by the adviser
  'inv.invite.title': 'Votre conseiller vous invite à remplir votre dossier',
  'inv.invite.lead':
    '{{adviser}}, {{ofFirm}}, vous propose de remplir votre dossier d’investisseur chez 1vest. Vous le remplissez une fois : il servira à vos souscriptions.',
  'inv.invite.lead.nofirm':
    '{{adviser}} vous propose de remplir votre dossier d’investisseur chez 1vest. Vous le remplissez une fois : il servira à vos souscriptions.',
  'inv.invite.message': 'Son message',
  'inv.invite.you': 'Vous êtes bien la personne invitée ?',
  'inv.invite.name': 'Nom',
  'inv.invite.name.value': '{{civility}} {{name}}',
  'inv.invite.civility.Mme': 'Madame',
  'inv.invite.civility.M.': 'Monsieur',
  'inv.invite.email': 'Adresse e-mail',
  'inv.invite.from':
    'Repris de l’invitation de votre conseiller. Si une information est inexacte, dites-le-lui avant de continuer.',
  'inv.invite.go': 'C’est bien moi, recevoir mon code',
  'inv.invite.go.note': 'Le code part à cette adresse. Aucun mot de passe à créer.',
  'inv.invite.notyou':
    'Ce n’est pas vous ? Ne continuez pas et prévenez {{adviser}} : l’invitation est arrivée à la mauvaise personne.',
  'inv.invite.needs': 'Ce que demande le dossier',
  'inv.invite.needs.id': 'Une pièce d’identité.',
  'inv.invite.needs.id.text': ' Carte nationale d’identité, passeport ou titre de séjour.',
  'inv.invite.needs.home': 'Un justificatif de domicile.',
  'inv.invite.needs.home.text': ' De moins de trois mois, ou votre dernier avis d’imposition.',
  'inv.invite.needs.bank': 'Un RIB.',
  'inv.invite.needs.bank.text': ' D’un compte à votre nom, dans l’Union européenne.',
  'inv.invite.needs.tax': 'Votre numéro fiscal.',
  'inv.invite.needs.tax.text': ' Il figure sur votre avis d’imposition.',
  'inv.invite.needs.time':
    'Environ dix minutes. Tout est enregistré au fur et à mesure : vous pouvez vous arrêter et reprendre plus tard. Votre conseiller suit votre avancement.',
  // INV-03, a link that no longer works (D1 v182 `InvitationConseillerPerimee`)
  'inv.invite.ended.title': 'Cette invitation n’est plus valable',
  'inv.invite.ended.expired':
    'Le lien envoyé par {{adviser}} a expiré. Demandez-lui une nouvelle invitation\u00a0: il vous l’envoie en un clic.',
  // D1 v196 (frames.md 6.91): withdrawn, its order closed, or no reason given by core
  'inv.invite.ended.revoked':
    '{{adviser}} a retiré cette invitation. Si vous souhaitez toujours ouvrir votre dossier, demandez-lui une nouvelle invitation.',
  'inv.invite.ended.closed':
    'La souscription liée à cette invitation est close. {{adviser}} peut vous en envoyer une nouvelle.',
  'inv.invite.ended.other': '{{adviser}} peut vous en envoyer une nouvelle.',
  'inv.invite.ended.account': 'J’ai déjà un compte',
  'inv.invite.taken.title': 'Vous avez déjà accepté cette invitation',
  'inv.invite.taken.body':
    'Votre espace existe déjà. Connectez-vous avec votre adresse e-mail\u00a0: nous vous envoyons un code.',
  'inv.invite.taken.go': 'Me connecter',
  'inv.invite.unknown.title': 'Ce lien ne correspond à aucune invitation',
  'inv.invite.unknown.body':
    'Vérifiez qu’il est complet\u00a0: ouvrez-le depuis l’e-mail reçu plutôt que de le copier. Si cela ne suffit pas, demandez à votre conseiller de vous inviter à nouveau.',
  'inv.invite.unknown.go': 'Aller à la connexion',
  'inv.invite.house': '1vest',
  // INV-03 sent by 1vest's team (D1 v197 `InvitationOnevest`, frames.md 6.92)
  'inv.invite.house.title': '1vest vous invite à remplir votre dossier',
  'inv.invite.house.lead':
    'L’équipe 1vest vous propose de remplir votre dossier d’investisseur, que votre cabinet, {{firm}}, pourra suivre. Vous le remplissez une fois\u00a0: il servira à vos souscriptions.',
  'inv.invite.house.lead.nofirm':
    'L’équipe 1vest vous propose de remplir votre dossier d’investisseur. Vous le remplissez une fois\u00a0: il servira à vos souscriptions.',
  'inv.invite.house.from':
    'Repris de l’invitation de 1vest. Si une information est inexacte, dites-le à votre cabinet avant de continuer.',
  'inv.invite.house.notyou':
    'Ce n’est pas vous\u00a0? Ne continuez pas et fermez cette page\u00a0: l’invitation est arrivée à la mauvaise personne.',
  'inv.invite.house.card': 'Votre cabinet',
  'inv.invite.house.card.title': 'Cabinet de gestion de patrimoine',
  'inv.invite.house.card.title.city': 'Cabinet de gestion de patrimoine, {{city}}',
  'inv.invite.house.needs.time':
    'Environ dix minutes. Tout est enregistré au fur et à mesure\u00a0: vous pouvez vous arrêter et reprendre plus tard. Votre cabinet suit votre avancement.',
  'inv.invite.ended.expired.house':
    'Le lien envoyé par l’équipe 1vest a expiré. Demandez une nouvelle invitation à votre cabinet, {{firm}}.',
  // The portal no longer holds the invitation, or core did not answer (D1 v197)
  'inv.invite.stale.title': 'Ouvrez à nouveau votre invitation',
  'inv.invite.stale.body':
    'Cette page est restée ouverte trop longtemps, ou notre service n’a pas répondu. Ouvrez à nouveau le lien reçu par e-mail pour continuer.',
  // INV-04 after a good code, the invitation not taken (D1 v197 `BienvenueInvitationEchec`)
  'inv.welcome.invite.failed.title': 'Votre invitation n’a pas pu être enregistrée',
  // D1 v198 (frames.md 6.93): the banner names nobody
  'inv.welcome.invite.failed':
    'Votre compte est ouvert, mais l’invitation que vous avez reçue n’a pas pu lui être reliée. Ouvrez à nouveau le lien reçu par e-mail pour réessayer. Si cela ne suffit pas, demandez une nouvelle invitation à la personne qui vous l’a envoyée.',
  // INV-03 from 1vest's team: withdrawn, closed, or no known firm (D1 v198, frames.md 6.93)
  'inv.invite.ended.revoked.house':
    'Cette invitation a été retirée. Si vous souhaitez toujours ouvrir votre dossier, demandez-en une nouvelle à votre cabinet, {{firm}}.',
  'inv.invite.ended.closed.house':
    'La souscription liée à cette invitation est close. Demandez-en une nouvelle à votre cabinet, {{firm}}.',
  'inv.invite.ended.expired.house.nofirm':
    'Le lien envoyé par l’équipe 1vest a expiré. Pour ouvrir votre dossier, vous pouvez créer votre compte vous-même, avec votre adresse e-mail.',
  'inv.invite.ended.revoked.house.nofirm':
    'Cette invitation a été retirée. Pour ouvrir votre dossier, vous pouvez créer votre compte vous-même, avec votre adresse e-mail.',
  'inv.invite.ended.closed.house.nofirm':
    'La souscription liée à cette invitation est close. Pour ouvrir votre dossier, vous pouvez créer votre compte vous-même, avec votre adresse e-mail.',
  'inv.invite.house.from.nofirm':
    'Repris de l’invitation de 1vest. Si une information est inexacte, ne continuez pas\u00a0: créez votre compte vous-même.',
  'inv.invite.house.needs.time.nofirm':
    'Environ dix minutes. Tout est enregistré au fur et à mesure\u00a0: vous pouvez vous arrêter et reprendre plus tard.',
  // R12, under the landing (brand guide)
  'inv.r12':
    '1vest ne vous demandera jamais vos coordonnées bancaires ou vos identifiants par e-mail ou par téléphone. Les adresses de nos collaborateurs se terminent exclusivement par @1vest.app.',
} as const

export const investorAccessEn: Record<keyof typeof investorAccessFr, string> = {
  'inv.signup.title': 'Create your account',
  'inv.signup.lead':
    'Four details are enough. We then send you a six-digit code, valid for ten minutes: there is no password.',
  'inv.signup.email': 'E-mail address',
  'inv.signup.first': 'First name',
  'inv.signup.last': 'Last name',
  'inv.signup.phone': 'Mobile phone',
  'inv.signup.consent.before': 'I accept the ',
  'inv.signup.consent.terms': 'terms of use',
  'inv.signup.consent.between': ' and I have read the ',
  'inv.signup.consent.privacy': 'personal data policy',
  'inv.signup.consent.after': '.',
  'inv.signup.submit': 'Create my account',
  'inv.signup.have': 'I already have an account',
  'inv.signup.next': 'What comes next',
  'inv.signup.next.file': 'Your investor file',
  'inv.signup.next.file.meta':
    'About ten minutes, with an identity document, a proof of address and your bank details. Everything is saved as you go.',
  'inv.signup.next.fund': 'Choosing a fund',
  'inv.signup.next.fund.meta':
    'The funds open for subscription, with their documents and a short questionnaire.',
  'inv.signup.next.order': 'Your subscription online',
  'inv.signup.next.order.meta':
    'Amount, declarations and signature, then the follow-up until your units are issued.',
  'inv.signup.adviser':
    'Do you have an adviser? They can prepare your subscription: you then receive an invitation by e-mail, with no account to create here.',
  'inv.signup.demo.title': 'This is a demonstration',
  'inv.signup.demo':
    'Invented details are enough, except your e-mail address: it receives your code. Your file, your documents and your bank details will be readable by all the staff of the demonstration.',
  'inv.signup.error.plain':
    'This address is not accepted. Use letters without accents, digits and the\u00a0signs\u00a0.\u00a0_\u00a0+\u00a0-',
  'inv.signup.refused.title': 'Your account could not be created',
  'inv.signup.refused.before':
    'The demonstration has reached its sending limit for today. Try again tomorrow, or open a ',
  'inv.signup.refused.link': 'demonstration profile',
  'inv.signup.refused.after': ': it asks for no code.',
  'inv.signup.codes.title': 'Too many codes asked for this address',
  'inv.signup.codes':
    'To protect it, a new code can be sent to it in an hour. Nothing is lost: your details stay filled in.',
  'inv.signup.error.first': 'Enter your first name.',
  'inv.signup.error.last': 'Enter your last name.',
  'inv.signup.error.phone':
    'Enter a valid mobile number, with the country code if it is not France.',
  'inv.signup.error.consent': 'Tick the box to accept the terms of use and create your account.',
  'inv.welcome.title': 'Welcome, {{name}}',
  'inv.welcome.lead': 'Your account is created. Here is what your space holds.',
  'inv.welcome.file': 'Your investor file, to put together once.',
  'inv.welcome.funds': 'The funds open for subscription, with their documents.',
  'inv.welcome.follow': 'The follow-up of your subscriptions and your personal documents.',
  'inv.welcome.language': 'Language of your space',
  'inv.welcome.notice.title': 'Read before you enter',
  'inv.welcome.notice':
    'This section is intended for retail clients as defined by Directive 2014/65/EU ("MiFID II"). The information provided here is for information only and does not constitute an offer, investment advice or a recommendation. Before making any investment decision, please consult your adviser to make sure the information is appropriate to your situation and objectives.',
  'inv.welcome.accept': 'I have read and accept',
  'inv.welcome.once':
    'This notice is shown to you once. You will find it again in the legal information of your space.',
  'inv.welcome.failed': 'Your answer could not be saved. Try again in a moment.',
  'inv.invite.title': 'Your adviser invites you to fill in your file',
  'inv.invite.lead':
    '{{adviser}}, {{ofFirm}}, invites you to fill in your investor file with 1vest. You fill it in once: it will serve for your subscriptions.',
  'inv.invite.lead.nofirm':
    '{{adviser}} invites you to fill in your investor file with 1vest. You fill it in once: it will serve for your subscriptions.',
  'inv.invite.message': 'Their message',
  'inv.invite.you': 'Are you the person invited?',
  'inv.invite.name': 'Name',
  'inv.invite.name.value': '{{civility}} {{name}}',
  'inv.invite.civility.Mme': 'Ms',
  'inv.invite.civility.M.': 'Mr',
  'inv.invite.email': 'E-mail address',
  'inv.invite.from':
    'Taken from your adviser’s invitation. If something is wrong, tell them before you go on.',
  'inv.invite.go': 'Yes, this is me: send my code',
  'inv.invite.go.note': 'The code goes to this address. No password to create.',
  'inv.invite.notyou':
    'Not you? Do not go on, and let {{adviser}} know: the invitation reached the wrong person.',
  'inv.invite.needs': 'What the file asks for',
  'inv.invite.needs.id': 'An identity document.',
  'inv.invite.needs.id.text': ' National identity card, passport or residence permit.',
  'inv.invite.needs.home': 'A proof of address.',
  'inv.invite.needs.home.text': ' Less than three months old, or your latest tax notice.',
  'inv.invite.needs.bank': 'Bank details.',
  'inv.invite.needs.bank.text': ' Of an account in your name, in the European Union.',
  'inv.invite.needs.tax': 'Your tax number.',
  'inv.invite.needs.tax.text': ' It is on your tax notice.',
  'inv.invite.needs.time':
    'About ten minutes. Everything is saved as you go: you can stop and come back later. Your adviser follows your progress.',
  'inv.invite.ended.title': 'This invitation is no longer valid',
  'inv.invite.ended.expired':
    'The link {{adviser}} sent has expired. Ask them for a new invitation: they send it in one click.',
  'inv.invite.ended.revoked':
    '{{adviser}} has withdrawn this invitation. If you still wish to open your file, ask them for a new invitation.',
  'inv.invite.ended.closed':
    'The subscription this invitation was tied to is closed. {{adviser}} can send you a new one.',
  'inv.invite.ended.other': '{{adviser}} can send you a new one.',
  'inv.invite.ended.account': 'I already have an account',
  'inv.invite.taken.title': 'You have already accepted this invitation',
  'inv.invite.taken.body':
    'Your space already exists. Sign in with your e-mail address: we send you a code.',
  'inv.invite.taken.go': 'Sign in',
  'inv.invite.unknown.title': 'This link matches no invitation',
  'inv.invite.unknown.body':
    'Check that it is complete: open it from the e-mail you received rather than copying it. If that is not enough, ask your adviser to invite you again.',
  'inv.invite.unknown.go': 'Go to sign-in',
  'inv.invite.house': '1vest',
  'inv.invite.house.title': '1vest invites you to fill in your file',
  'inv.invite.house.lead':
    'The 1vest team invites you to fill in your investor file, which your firm, {{firm}}, will be able to follow. You fill it in once: it will serve for your subscriptions.',
  'inv.invite.house.lead.nofirm':
    'The 1vest team invites you to fill in your investor file. You fill it in once: it will serve for your subscriptions.',
  'inv.invite.house.from':
    'Taken from 1vest’s invitation. If something is wrong, tell your firm before you go on.',
  'inv.invite.house.notyou':
    'Not you? Do not go on, and close this page: the invitation reached the wrong person.',
  'inv.invite.house.card': 'Your firm',
  'inv.invite.house.card.title': 'Wealth management firm',
  'inv.invite.house.card.title.city': 'Wealth management firm, {{city}}',
  'inv.invite.house.needs.time':
    'About ten minutes. Everything is saved as you go: you can stop and come back later. Your firm follows your progress.',
  'inv.invite.ended.expired.house':
    'The link the 1vest team sent has expired. Ask your firm, {{firm}}, for a new invitation.',
  'inv.invite.stale.title': 'Open your invitation again',
  'inv.invite.stale.body':
    'This page stayed open too long, or our service did not answer. Open the link in your e-mail again to go on.',
  'inv.welcome.invite.failed.title': 'Your invitation could not be recorded',
  'inv.welcome.invite.failed':
    'Your account is open, but the invitation you received could not be linked to it. Open the link in your e-mail again to retry. If that is not enough, ask the person who sent it for a new invitation.',
  'inv.invite.ended.revoked.house':
    'This invitation was withdrawn. If you still wish to open your file, ask your firm, {{firm}}, for a new one.',
  'inv.invite.ended.closed.house':
    'The subscription this invitation was tied to is closed. Ask your firm, {{firm}}, for a new one.',
  'inv.invite.ended.expired.house.nofirm':
    'The link the 1vest team sent has expired. To open your file, you can create your account yourself, with your e-mail address.',
  'inv.invite.ended.revoked.house.nofirm':
    'This invitation was withdrawn. To open your file, you can create your account yourself, with your e-mail address.',
  'inv.invite.ended.closed.house.nofirm':
    'The subscription this invitation was tied to is closed. To open your file, you can create your account yourself, with your e-mail address.',
  'inv.invite.house.from.nofirm':
    'Taken from 1vest’s invitation. If something is wrong, do not go on: create your account yourself.',
  'inv.invite.house.needs.time.nofirm':
    'About ten minutes. Everything is saved as you go: you can stop and come back later.',
  'inv.r12':
    '1vest will never ask for your bank details or credentials by e-mail or phone. Our employees’ e-mail addresses end only in @1vest.app.',
}

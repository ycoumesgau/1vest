// The demonstration's entry (D0 v138, validated by the owner on 8 December 2026): the home at
// 1vest.app (EntryHome), the sign-in pages and « Changer de profil » (PeopleBySpace), the guided
// journeys' list and detail (JourneyDetail). D0's words; the journeys' purposes and professions
// as the retained proposal writes them (`ux/entree-demo/retenue`), J8 and J9's from their steps.

export const uiEntryFr = {
  'ui.entry.lead':
    'Trois espaces sur les mêmes données : celui des investisseurs, celui des conseillers en gestion de patrimoine, et le back-office qui contrôle chaque dossier. Deux façons de les visiter.',
  'ui.entry.lead.free':
    'Trois espaces sur les mêmes données : celui des investisseurs, celui des conseillers en gestion de patrimoine, et le back-office qui contrôle chaque dossier.',
  'ui.entry.ways': 'Deux façons de visiter',
  'ui.entry.sep': ' · ',
  'ui.entry.dot': '· ',
  // D0 v140 (8 December 2026): the home's chip, title and « Présentation du projet ».
  'ui.entry.chip': 'Build in-house',
  'ui.entry.title': 'Démonstration d’un potentiel écosystème applicatif 1vest',
  'ui.entry.pitch': 'Présentation du projet',
  'ui.entry.pitch.play': 'Regarder la vidéo',
  'ui.entry.pitch.read': 'Lire la présentation et voir le schéma',
  'ui.entry.pitch.h1': 'Un exemple, pour montrer que c’est faisable',
  'ui.entry.pitch.p1':
    'Cette démonstration montre à quoi pourrait ressembler un écosystème d’applications 1vest construit en interne : un espace pour les investisseurs, un pour les conseillers partenaires et un back-office, autour d’un même cœur de données. Tout fonctionne de bout en bout, sur des données fictives et les documents publics des fonds.',
  'ui.entry.pitch.h2': 'Ce que ce n’est pas',
  'ui.entry.pitch.p2':
    'Ni les parcours, ni le design, ni les applications, ni les métiers traités en premier ne sont définitifs. Ce sont des choix de départ, pour rendre l’idée concrète. D’autres applications et d’autres métiers peuvent s’y ajouter.',
  'ui.entry.pitch.h3': 'Comment la parcourir',
  'ui.entry.pitch.p3':
    'Entrez librement avec une personne de démonstration : son espace s’ouvre, déjà connecté. Ou suivez un parcours guidé : le guide vous fait passer d’un métier et d’un espace à l’autre, en quelques minutes.',
  'ui.entry.free': 'Entrer librement',
  'ui.entry.free.lead':
    'Choisissez une personne : son espace s’ouvre, déjà connecté. Ou ouvrez un espace par son adresse.',
  'ui.entry.free.tile': '{{n}} personnes dans {{spaces}} espaces, déjà connectées.',
  'ui.entry.guide': 'Suivre un parcours guidé',
  'ui.entry.guide.lead':
    'Un guide vous mène pas à pas, d’un métier et d’un espace à l’autre. Des exemples : les applications permettent bien plus.',
  'ui.entry.guide.tile': '{{n}} parcours d’exemple, de {{min}} à {{max}} minutes.',
  'ui.entry.account': 'Vous avez créé un compte ?',
  'ui.entry.account.link': 'Se connecter',
  'ui.entry.progress.done.one': '1 parcours fait',
  'ui.entry.progress.done': '{{n}} parcours faits',
  'ui.entry.progress.doing': '{{n}} en cours',
  'ui.entry.progress.said': '{{said}}.',
  'ui.entry.group.play': 'De bout en bout',
  'ui.entry.group.play.sub': 'plusieurs métiers, {{span}}',
  'ui.entry.group.explore': 'Un tour d’un espace',
  'ui.entry.group.explore.sub': 'un métier, {{span}}',
  'ui.entry.range': '{{min}} à {{max}} min',
  'ui.entry.minutes': '{{n}} min',
  'ui.entry.steps': '{{n}} étapes',
  'ui.entry.spaces.one': '1 espace',
  'ui.entry.spaces': '{{n}} espaces',
  'ui.entry.views': '{{n}} points de vue',
  'ui.entry.starts': '{{n}} points de départ',
  'ui.entry.state.doing': 'En cours',
  'ui.entry.state.done': 'Fait',
  'ui.entry.state.at': 'En cours, étape {{step}} sur {{steps}}',
  'ui.entry.what': 'Ce que vous allez faire',
  'ui.entry.what.lead':
    'Le guide montre où cliquer, une bulle par étape, et vous fait changer d’espace quand le métier change.',
  'ui.entry.choice.view': 'Point de vue',
  'ui.entry.choice.view.lead':
    'Le même parcours, vu depuis un autre métier. Les étapes suivent le point de vue choisi.',
  'ui.entry.choice.start': 'Commencer côté',
  'ui.entry.choice.start.lead':
    'Le parcours peut partir de l’un ou de l’autre. Les étapes suivent ce choix.',
  'ui.entry.who': 'Avec {{who}} · {{space}}',
  'ui.entry.who.client': 'le client du parcours',
  'ui.entry.step.done': 'Étape {{n}}, faite',
  'ui.entry.space.investor': 'Espace investisseurs',
  'ui.entry.space.partner': 'Espace partenaires',
  'ui.entry.space.backoffice': 'Back-office',
  'ui.entry.runstate':
    'Vous en êtes à l’étape {{step}} sur {{steps}}. Reprendre vous ramène là où vous vous êtes arrêté ; recommencer repart de l’étape 1 avec un dossier neuf.',
  'ui.entry.runstate.explore':
    'Vous en êtes à l’étape {{step}} sur {{steps}}. Reprendre vous ramène là où vous vous êtes arrêté ; recommencer repart de l’étape 1.',
  'ui.entry.start': 'Commencer',
  'ui.entry.resume': 'Reprendre à l’étape {{step}}',
  'ui.entry.restart': 'Recommencer depuis le début',
  'ui.entry.replay': 'Recommencer',
  'ui.entry.back': 'Tous les parcours',
  'ui.entry.panel.lead':
    'Des exemples : les applications permettent bien plus. Choisissez un parcours pour voir ce qu’il fait et ses étapes.',
  'ui.entry.panel.progress': '{{done}} sur {{total}}',
  'ui.entry.tabs': 'Espaces',
  'ui.entry.here': '{{app}}, cette application',
  'ui.entry.others': 'Dans les autres espaces : l’espace de la personne s’ouvre, déjà connecté.',
  'ui.entry.guideline': 'Vous préférez être guidé ? {{words}} parcours d’exemple.',
  'ui.entry.view.client': 'Client',
  'ui.entry.view.adviser': 'Conseiller',
  'ui.entry.view.backoffice': 'Back-office',
  'ui.entry.view.middle': 'Middle office',
  'ui.entry.view.sales': 'Ventes',
  'portal.entry.title.investor': 'Entrer dans l’espace investisseurs',
  'portal.entry.title.partner': 'Entrer dans l’espace partenaires',
  'portal.entry.title.backoffice': 'Entrer dans le back-office',
  'portal.entry.lead':
    'Choisissez une personne de démonstration : l’espace s’ouvre, déjà connecté. Vous y faites tout ce que l’application permet.',
  'portal.entry.tab.investor': 'Investisseurs',
  'portal.entry.tab.partner': 'Partenaires',
  'portal.entry.tab.backoffice': 'Back-office',
  'portal.entry.account': 'Vous avez créé un compte ?',
  'portal.entry.account.lead':
    'Saisissez votre adresse e-mail : nous vous envoyons un code à six chiffres, valable dix minutes.',
  'portal.entry.account.send': 'Recevoir un code',
  'portal.entry.dialog.lead': 'Choisissez une personne : son espace s’ouvre, déjà connecté.',
  'portal.entry.dialog.guide': 'Suivre un parcours guidé',
  'demo.journey.J1.purpose':
    'Le conseiller prépare la souscription et l’envoie à signer ; le client signe ; le back-office contrôle l’ordre, lève une alerte du criblage, rapproche le paiement et émet les parts.',
  'demo.journey.J1.roles': 'Conseiller, client, middle office, conformité',
  'demo.journey.J2.purpose':
    'Le conseiller crée le client et l’invite ; le client complète son dossier et l’envoie ; la conformité le revoit et décide.',
  'demo.journey.J2.roles': 'Conseiller, client, conformité',
  'demo.journey.J3.purpose':
    'Un client sans conseiller crée son compte, fait son dossier, passe le test et souscrit ; le back-office revoit le dossier, encaisse et émet les parts.',
  'demo.journey.J3.roles': 'Client, conformité, middle office',
  'demo.journey.J4.purpose':
    'Une cliente venue seule demande un conseiller ; le commercial choisit le cabinet ; le conseiller accepte ; elle voit son conseiller et choisit de lui montrer ses souscriptions.',
  'demo.journey.J4.roles': 'Cliente, commercial, conseiller',
  'demo.journey.J5.purpose':
    'Le client demande le rachat de ses parts ; le middle office voit la demande, la centralise et l’exécute ; le client voit son rachat.',
  'demo.journey.J5.adviser.purpose':
    'Le conseiller prépare le rachat pour son client ; le client le confirme ; le middle office le centralise et l’exécute.',
  'demo.journey.J5.roles': 'Client, conseiller, middle office',
  'demo.journey.J6.purpose':
    'Le client déclare son installation dans un autre pays ; il dépose le justificatif de sa nouvelle adresse, certifie sa nouvelle résidence fiscale et envoie ; la conformité valide les blocs modifiés ; le conseiller voit le dossier à jour.',
  'demo.journey.J6.roles': 'Client, conformité, conseiller',
  'demo.journey.J8.purpose':
    'Le middle office annonce une distribution et la confirme ; la cliente et son conseiller la voient venir ; le middle office la paie ; la cliente voit le montant reçu.',
  'demo.journey.J8.roles': 'Middle office, cliente, conseiller',
  'demo.journey.J9.purpose':
    'Le middle office lance le trimestre ; le cabinet lit son relevé, l’atteste et le valide ; le middle office l’approuve et le paie ; le cabinet le voit payé.',
  'demo.journey.J9.roles': 'Middle office, dirigeante de cabinet',
  'demo.journey.J10.purpose':
    'Le conseiller relance le client ; le client dépose sa nouvelle pièce ; la conformité valide le bloc modifié ; le conseiller voit le dossier à jour.',
  'demo.journey.J10.roles': 'Conseiller, client, conformité',
  'demo.journey.X1.purpose':
    'Six fonds, une ligne du portefeuille, la vue par transparence, un rapport et le calendrier.',
  'demo.journey.X1.roles': 'Investisseuse',
  'demo.journey.X2.purpose': 'Une question à l’assistante, une vue préparée avec ses sources.',
  'demo.journey.X2.roles': 'Investisseuse',
  'demo.journey.X3.purpose':
    'La vue du groupe, ses engagements, un appel de fonds ou une distribution, et l’équipe.',
  'demo.journey.X3.roles': 'Équipe d’un investisseur institutionnel',
  'demo.journey.X4.purpose':
    'Le tableau de bord du conseiller, ses foyers, la fiche d’un client, son agenda et les fonds ouverts.',
  'demo.journey.X4.roles': 'Conseiller',
  'demo.journey.X5.purpose':
    'Les encours rémunérés, le relevé d’un trimestre payé et les lignes en attente.',
  'demo.journey.X5.roles': 'Dirigeante de cabinet',
  'demo.journey.X6.purpose':
    'La file de travail, un investisseur, un fonds et ses valeurs liquidatives, les partenaires.',
  'demo.journey.X6.roles': 'Middle office',
  'demo.journey.X7.purpose':
    'Un conseiller d’un autre cabinet ne voit aucun client du premier ; l’administration montre le journal d’audit et celui des e-mails.',
  'demo.journey.X7.roles': 'Conseiller d’un autre cabinet, administration',
  'demo.journey.X8.purpose':
    'Les revues par échéance, une pièce expirée, une mise à jour reçue, un dossier restreint, le criblage et ses règles.',
  'demo.journey.X8.roles': 'Conformité',
} as const

export const uiEntryEn: Record<keyof typeof uiEntryFr, string> = {
  'ui.entry.lead':
    'Three spaces on the same data: the investors’, the wealth advisers’, and the back office that checks every file. Two ways to visit them.',
  'ui.entry.lead.free':
    'Three spaces on the same data: the investors’, the wealth advisers’, and the back office that checks every file.',
  'ui.entry.ways': 'Two ways to visit',
  'ui.entry.sep': ' · ',
  'ui.entry.dot': '· ',
  'ui.entry.chip': 'Build in-house',
  'ui.entry.title': 'Demonstration of a potential 1vest application ecosystem',
  'ui.entry.pitch': 'About the project',
  'ui.entry.pitch.play': 'Watch the video',
  'ui.entry.pitch.read': 'Read the presentation and see the diagram',
  'ui.entry.pitch.h1': 'An example, to show it can be done',
  'ui.entry.pitch.p1':
    'This demonstration shows what an ecosystem of 1vest applications built in-house could look like: a space for investors, one for partner advisers and a back office, around one shared data core. Everything works end to end, on fictitious data and the funds’ public documents.',
  'ui.entry.pitch.h2': 'What it is not',
  'ui.entry.pitch.p2':
    'Neither the journeys, the design, the applications nor the business areas covered first are final. They are starting choices, to make the idea concrete. Other applications and business areas can be added.',
  'ui.entry.pitch.h3': 'How to explore it',
  'ui.entry.pitch.p3':
    'Enter freely as a demonstration person: their space opens, already signed in. Or follow a guided journey: the guide takes you from one role and one space to another, in a few minutes.',
  'ui.entry.free': 'Enter freely',
  'ui.entry.free.lead':
    'Choose a person: their space opens, already signed in. Or open a space by its address.',
  'ui.entry.free.tile': '{{n}} people in {{spaces}} spaces, already signed in.',
  'ui.entry.guide': 'Follow a guided journey',
  'ui.entry.guide.lead':
    'A guide leads you step by step, from one profession and space to the next. Examples: the applications do much more.',
  'ui.entry.guide.tile': '{{n}} sample journeys, {{min}} to {{max}} minutes.',
  'ui.entry.account': 'Created an account?',
  'ui.entry.account.link': 'Sign in',
  'ui.entry.progress.done.one': '1 journey done',
  'ui.entry.progress.done': '{{n}} journeys done',
  'ui.entry.progress.doing': '{{n}} in progress',
  'ui.entry.progress.said': '{{said}}.',
  'ui.entry.group.play': 'End to end',
  'ui.entry.group.play.sub': 'several professions, {{span}}',
  'ui.entry.group.explore': 'A tour of one space',
  'ui.entry.group.explore.sub': 'one profession, {{span}}',
  'ui.entry.range': '{{min}} to {{max}} min',
  'ui.entry.minutes': '{{n}} min',
  'ui.entry.steps': '{{n}} steps',
  'ui.entry.spaces.one': '1 space',
  'ui.entry.spaces': '{{n}} spaces',
  'ui.entry.views': '{{n}} points of view',
  'ui.entry.starts': '{{n}} starting points',
  'ui.entry.state.doing': 'In progress',
  'ui.entry.state.done': 'Done',
  'ui.entry.state.at': 'In progress, step {{step}} of {{steps}}',
  'ui.entry.what': 'What you will do',
  'ui.entry.what.lead':
    'The guide shows where to click, one bubble per step, and moves you to another space when the profession changes.',
  'ui.entry.choice.view': 'Point of view',
  'ui.entry.choice.view.lead':
    'The same journey, seen from another profession. The steps follow the point of view chosen.',
  'ui.entry.choice.start': 'Start from',
  'ui.entry.choice.start.lead':
    'The journey can start from either side. The steps follow this choice.',
  'ui.entry.who': 'With {{who}} · {{space}}',
  'ui.entry.who.client': 'the journey’s client',
  'ui.entry.step.done': 'Step {{n}}, done',
  'ui.entry.space.investor': 'Investor space',
  'ui.entry.space.partner': 'Partner space',
  'ui.entry.space.backoffice': 'Back office',
  'ui.entry.runstate':
    'You are at step {{step}} of {{steps}}. Resuming takes you back where you stopped; starting again goes back to step 1 with a new file.',
  'ui.entry.runstate.explore':
    'You are at step {{step}} of {{steps}}. Resuming takes you back where you stopped; starting again goes back to step 1.',
  'ui.entry.start': 'Start',
  'ui.entry.resume': 'Resume at step {{step}}',
  'ui.entry.restart': 'Start again from the beginning',
  'ui.entry.replay': 'Start again',
  'ui.entry.back': 'All journeys',
  'ui.entry.panel.lead':
    'Examples: the applications do much more. Choose a journey to see what it does and its steps.',
  'ui.entry.panel.progress': '{{done}} of {{total}}',
  'ui.entry.tabs': 'Spaces',
  'ui.entry.here': '{{app}}, this application',
  'ui.entry.others': 'In the other spaces: the person’s space opens, already signed in.',
  'ui.entry.guideline': 'Prefer to be guided? {{words}} sample journeys.',
  'ui.entry.view.client': 'Client',
  'ui.entry.view.adviser': 'Adviser',
  'ui.entry.view.backoffice': 'Back office',
  'ui.entry.view.middle': 'Middle office',
  'ui.entry.view.sales': 'Sales',
  'portal.entry.title.investor': 'Enter the investor space',
  'portal.entry.title.partner': 'Enter the partner space',
  'portal.entry.title.backoffice': 'Enter the back office',
  'portal.entry.lead':
    'Choose a demonstration person: the space opens, already signed in. You can do everything the application allows.',
  'portal.entry.tab.investor': 'Investors',
  'portal.entry.tab.partner': 'Partners',
  'portal.entry.tab.backoffice': 'Back office',
  'portal.entry.account': 'Created an account?',
  'portal.entry.account.lead':
    'Enter your e-mail address: we send you a six-digit code, valid for ten minutes.',
  'portal.entry.account.send': 'Get a code',
  'portal.entry.dialog.lead': 'Choose a person: their space opens, already signed in.',
  'portal.entry.dialog.guide': 'Follow a guided journey',
  'demo.journey.J1.purpose':
    'The adviser prepares the subscription and sends it to sign; the client signs; the back office checks the order, clears a screening alert, matches the payment and issues the units.',
  'demo.journey.J1.roles': 'Adviser, client, middle office, compliance',
  'demo.journey.J2.purpose':
    'The adviser creates the client and invites them; the client completes and sends their file; compliance reviews it and decides.',
  'demo.journey.J2.roles': 'Adviser, client, compliance',
  'demo.journey.J3.purpose':
    'A client with no adviser creates their account, builds their file, takes the test and subscribes; the back office reviews the file, collects the payment and issues the units.',
  'demo.journey.J3.roles': 'Client, compliance, middle office',
  'demo.journey.J4.purpose':
    'A client who came alone asks for an adviser; sales choose the firm; the adviser accepts; she sees her adviser and chooses to show them her subscriptions.',
  'demo.journey.J4.roles': 'Client, sales, adviser',
  'demo.journey.J5.purpose':
    'The client requests the redemption of their units; the middle office sees the request, centralises and executes it; the client sees their redemption.',
  'demo.journey.J5.adviser.purpose':
    'The adviser prepares the redemption for their client; the client confirms it; the middle office centralises and executes it.',
  'demo.journey.J5.roles': 'Client, adviser, middle office',
  'demo.journey.J6.purpose':
    'The client declares a move to another country; they drop the proof of their new address, certifies their new tax residence and sends; compliance validates the changed blocks; the adviser sees the file up to date.',
  'demo.journey.J6.roles': 'Client, compliance, adviser',
  'demo.journey.J8.purpose':
    'The middle office announces a distribution and confirms it; the client and her adviser see it coming; the middle office pays it; the client sees the amount received.',
  'demo.journey.J8.roles': 'Middle office, client, adviser',
  'demo.journey.J9.purpose':
    'The middle office launches the quarter; the firm reads its statement, attests and validates it; the middle office approves and pays it; the firm sees it paid.',
  'demo.journey.J9.roles': 'Middle office, firm head',
  'demo.journey.J10.purpose':
    'The adviser reminds the client; the client uploads their new document; compliance validates the changed block; the adviser sees the file up to date.',
  'demo.journey.J10.roles': 'Adviser, client, compliance',
  'demo.journey.X1.purpose':
    'Six funds, one portfolio position, the look-through view, a report and the calendar.',
  'demo.journey.X1.roles': 'Investor',
  'demo.journey.X2.purpose': 'A question to the assistant, a view prepared with its sources.',
  'demo.journey.X2.roles': 'Investor',
  'demo.journey.X3.purpose':
    'The group view, its commitments, a capital call or a distribution, and the team.',
  'demo.journey.X3.roles': 'Team of an institutional investor',
  'demo.journey.X4.purpose':
    'The adviser’s dashboard, their households, a client’s page, their agenda and the open funds.',
  'demo.journey.X4.roles': 'Adviser',
  'demo.journey.X5.purpose':
    'The remunerated assets, the statement of a paid quarter and the pending lines.',
  'demo.journey.X5.roles': 'Firm head',
  'demo.journey.X6.purpose':
    'The work queue, an investor, a fund and its net asset values, the partners.',
  'demo.journey.X6.roles': 'Middle office',
  'demo.journey.X7.purpose':
    'An adviser of another firm sees none of the first firm’s clients; administration shows the audit log and the e-mail log.',
  'demo.journey.X7.roles': 'Adviser of another firm, administration',
  'demo.journey.X8.purpose':
    'Reviews by due date, an expired document, an update received, a restricted file, screening and its rules.',
  'demo.journey.X8.roles': 'Compliance',
}

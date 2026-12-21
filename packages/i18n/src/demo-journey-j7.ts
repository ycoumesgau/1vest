/**
 * J7 « Souscrire comme investisseur institutionnel » (PRD 50, step G3), played once for everyone
 * between two resets: the steps the owner chose on 8 December 2026 (Corbélie Participations SAS
 * on Scale-up IV), its start preparing the entity's file (15 December 2026). Each step says what
 * Salesforce receives meanwhile (`crm.<n>`), which the visitor does not see (D0 v133).
 */
export const demoJourneyJ7Fr = {
  'demo.journey.J7.title': 'Souscrire comme investisseur institutionnel',
  'demo.journey.J7.who': 'Commence avec Hugues Montclar, investisseur institutionnel',
  'demo.journey.J7.purpose':
    'L’équipe d’un groupe familial souscrit 1vest Scale-up Fund IV pour l’une de ses sociétés : elle envoie le dossier de l’entité, signe son auto-certification fiscale et prépare l’engagement ; la conformité revoit la détention, les bénéficiaires effectifs et les pouvoirs ; deux signataires signent ; le middle office accepte l’engagement.',
  'demo.journey.J7.roles': 'Investisseur institutionnel, conformité, signataire, middle office',
  'demo.journey.J7.step.1':
    'Vous êtes Hugues Montclar, président du groupe Montclar. Votre équipe a préparé la souscription de Corbélie Participations SAS à 1vest Scale-up Fund IV : son dossier est rempli, sa détention déjà envoyée. Ouvrez les sections « Personnes », « Identité de l’entité » et « Origine des fonds et compte », vérifiez-les, puis envoyez chacune en revue. L’auto-certification fiscale vient après la conformité.',
  'demo.journey.J7.step.1.label': 'Investisseur : envoyer le dossier de l’entité',
  'demo.journey.J7.step.1.crm.1':
    'Opportunité « Lancée par le LP » sur le compte du groupe Montclar, et une tâche « Prendre contact » pour son commercial.',
  'demo.journey.J7.step.1.crm.2':
    'Corbélie Participations SAS devient un compte rattaché au groupe ; l’opportunité passe à « KYB en cours ».',
  'demo.journey.J7.step.1.validated': 'Étape validée : trois sections sont en revue.',
  'demo.journey.J7.step.2':
    'Vous êtes Isabelle Kerjean, à la conformité. L’auto-certification fiscale de l’entité nomme les personnes qui la contrôlent : elle attend votre graphe. Ouvrez le dossier de Corbélie Participations SAS et validez le graphe de détention : acceptez les liens que l’équipe a déclarés, dont la part de Bastien Montclar dans la société civile, lue sur ses statuts par la lecture automatique.',
  'demo.journey.J7.step.2.label': 'Conformité : valider la détention',
  'demo.journey.J7.step.2.validated': 'Étape validée : le graphe de détention est validé.',
  'demo.journey.J7.step.3':
    'Vous êtes Hugues Montclar. Ouvrez la section « Auto-certification fiscale » : répondez aux trois questions sur l’entité et choisissez qui signe (« Remplir avec un exemple » le fait pour vous), confirmez le statut, envoyez-vous le formulaire, signez-le avec le code reçu dans la boîte de démonstration, puis envoyez la section en revue.',
  'demo.journey.J7.step.3.label': 'Investisseur : signer l’auto-certification fiscale',
  'demo.journey.J7.step.3.validated': 'Étape validée : tout le dossier est en revue.',
  'demo.journey.J7.step.4':
    'Pendant la revue, préparez l’engagement : confirmez le montant, ouvrez le règlement et le document d’informations clés du fonds, puis acceptez chaque groupe de déclarations au nom de l’entité.',
  'demo.journey.J7.step.4.label': 'Investisseur : préparer l’engagement',
  'demo.journey.J7.step.4.crm.1':
    'Le montant de l’engagement arrive sur l’opportunité ; le commercial est prévenu.',
  'demo.journey.J7.step.4.validated': 'Étape validée : l’engagement est prêt à signer.',
  'demo.journey.J7.step.5':
    'Vous êtes Isabelle Kerjean, à la conformité. Reprenez le dossier de Corbélie Participations SAS : confirmez les bénéficiaires effectifs, dont l’usufruitier et la nue-propriétaire de la société civile, acceptez les pouvoirs des deux dirigeants, clôturez l’écart avec le registre des bénéficiaires effectifs et retenez la catégorie de l’entité. Acceptez ensuite les pièces, puis approuvez le dossier.',
  'demo.journey.J7.step.5.label': 'Conformité : revoir et approuver le dossier',
  'demo.journey.J7.step.5.crm.1': '« Conformité approuvée » sur l’opportunité.',
  'demo.journey.J7.step.5.crm.2':
    'Les signataires et les bénéficiaires effectifs deviennent des contacts de l’entité.',
  'demo.journey.J7.step.5.validated': 'Étape validée : la conformité a décidé du dossier.',
  'demo.journey.J7.step.6':
    'Vous êtes Hugues Montclar. Les statuts demandent deux signatures conjointes : relisez l’engagement et le dossier, puis signez avec le code reçu dans la boîte de démonstration.',
  'demo.journey.J7.step.6.label': 'Investisseur : signer',
  'demo.journey.J7.step.6.crm.1': 'Première signature enregistrée sur l’opportunité.',
  'demo.journey.J7.step.6.validated': 'Étape validée : la première signature est donnée.',
  'demo.journey.J7.step.7':
    'Vous êtes Aurélie Montclar, directrice générale de Corbélie Participations SAS et seconde signataire. Entrez par la boîte de démonstration, avec le code reçu à votre adresse, puis signez à votre tour.',
  'demo.journey.J7.step.7.label': 'Seconde signataire : signer',
  'demo.journey.J7.step.7.crm.1': 'Opportunité « Signée ».',
  'demo.journey.J7.step.7.validated': 'Étape validée : l’engagement est signé.',
  'demo.journey.J7.step.8':
    'Vous êtes Sarah Benali, au middle office. Ouvrez la souscription : regardez la ligne de contrôle qui reste à voir, l’origine des fonds, puis acceptez l’engagement.',
  'demo.journey.J7.step.8.label': 'Middle office : accepter l’engagement',
  'demo.journey.J7.step.8.crm.1':
    'Opportunité gagnée, avec l’entité, ses signataires et ses bénéficiaires effectifs.',
  'demo.journey.J7.step.8.validated': 'Étape validée : l’engagement est accepté.',
  'demo.journey.J7.step.9':
    'Vous êtes Hugues Montclar. Ouvrez les engagements du groupe : celui de Corbélie Participations SAS dans 1vest Scale-up Fund IV est confirmé.',
  'demo.journey.J7.step.9.label': 'Investisseur : voir l’engagement confirmé',
  'demo.journey.J7.step.9.validated': 'Étape validée : l’engagement confirmé est vu.',
  'demo.journey.J7.seen.1':
    'Le dossier d’une société souscriptrice, envoyé section par section par son équipe, et son auto-certification fiscale signée par code.',
  'demo.journey.J7.seen.2':
    'La revue de conformité : détention, bénéficiaires effectifs, pouvoirs, registres et catégorie.',
  'demo.journey.J7.seen.3':
    'Deux signatures conjointes, puis l’engagement accepté par le middle office.',
  // Once played, read until the next reset (PRD 6.6, « Lire le parcours »): nothing to do.
  'demo.journey.J7.read.step.1':
    'Un groupe a déjà joué ce parcours : vous lisez ce qu’il a produit. Vous êtes Hugues Montclar : l’engagement de Corbélie Participations SAS dans 1vest Scale-up Fund IV figure parmi ceux du groupe.',
  'demo.journey.J7.read.step.1.label': 'Investisseur : voir l’engagement',
  'demo.journey.J7.read.step.2':
    'Vous êtes Isabelle Kerjean, à la conformité. Le dossier de l’entité montre ce que la revue a décidé : graphe, bénéficiaires effectifs, pouvoirs, registres et catégorie.',
  'demo.journey.J7.read.step.2.label': 'Conformité : lire la revue',
  'demo.journey.J7.read.step.3':
    'Vous êtes Sarah Benali, au middle office. La fiche de Corbélie Participations SAS montre sa souscription dans 1vest Scale-up Fund IV, son engagement accepté.',
  'demo.journey.J7.read.step.3.label': 'Middle office : voir la fiche de l’entité',
  // BO-42 « Clore le point » (D3 v187): the reason the example gives.
  'demo.example.j7.gap':
    'Aurélie Montclar, directrice générale, contrôle la société par la nue-propriété des parts de la société civile : la déclaration de l’entité la nomme à juste titre. Le registre sera mis à jour par l’entité.',
}

export const demoJourneyJ7En: Record<keyof typeof demoJourneyJ7Fr, string> = {
  'demo.journey.J7.title': 'Subscribe as an institutional investor',
  'demo.journey.J7.who': 'Starts with Hugues Montclar, institutional investor',
  'demo.journey.J7.purpose':
    'A family group’s team subscribes to 1vest Scale-up Fund IV for one of its companies: it sends the entity’s file, signs its tax self-certification and prepares the commitment; compliance reviews the ownership, the beneficial owners and the powers; two signatories sign; the middle office accepts the commitment.',
  'demo.journey.J7.roles': 'Institutional investor, compliance, signatory, middle office',
  'demo.journey.J7.step.1':
    'You are Hugues Montclar, president of the Montclar group. Your team prepared Corbélie Participations SAS’s subscription to 1vest Scale-up Fund IV: its file is filled, its ownership already sent. Open the « People », « Identity of the entity » and « Source of funds and account » sections, check them, then send each for review. The tax self-certification comes after compliance.',
  'demo.journey.J7.step.1.label': 'Investor: send the entity’s file',
  'demo.journey.J7.step.1.crm.1':
    'An opportunity « Launched by the LP » on the Montclar group’s account, and a « Get in touch » task for its sales.',
  'demo.journey.J7.step.1.crm.2':
    'Corbélie Participations SAS becomes an account of the group; the opportunity moves to « KYB in progress ».',
  'demo.journey.J7.step.1.validated': 'Step validated: three sections are in review.',
  'demo.journey.J7.step.2':
    'You are Isabelle Kerjean, in compliance. The entity’s tax self-certification names the persons who control it: it waits for your graph. Open Corbélie Participations SAS’s file and validate the ownership graph: accept the links the team declared, among them Bastien Montclar’s share in the private company, read from its statutes by the automatic reading.',
  'demo.journey.J7.step.2.label': 'Compliance: validate the ownership',
  'demo.journey.J7.step.2.validated': 'Step validated: the ownership graph is validated.',
  'demo.journey.J7.step.3':
    'You are Hugues Montclar. Open the « Tax self-certification » section: answer the three questions about the entity and choose who signs (« Fill with an example » does it for you), confirm the status, send yourself the form, sign it with the code received in the demo mailbox, then send the section for review.',
  'demo.journey.J7.step.3.label': 'Investor: sign the tax self-certification',
  'demo.journey.J7.step.3.validated': 'Step validated: the whole file is in review.',
  'demo.journey.J7.step.4':
    'During the review, prepare the commitment: confirm the amount, open the fund’s regulation and key information document, then accept each group of declarations on the entity’s behalf.',
  'demo.journey.J7.step.4.label': 'Investor: prepare the commitment',
  'demo.journey.J7.step.4.crm.1':
    'The commitment’s amount reaches the opportunity; the sales are told.',
  'demo.journey.J7.step.4.validated': 'Step validated: the commitment is ready to sign.',
  'demo.journey.J7.step.5':
    'You are Isabelle Kerjean, in compliance. Take up Corbélie Participations SAS’s file again: confirm the beneficial owners, among them the usufructuary and the bare owner of the private company, accept the two officers’ powers, close the gap with the register of beneficial owners and retain the entity’s category. Then accept the pieces and approve the file.',
  'demo.journey.J7.step.5.label': 'Compliance: review and approve the file',
  'demo.journey.J7.step.5.crm.1': '« Compliance approved » on the opportunity.',
  'demo.journey.J7.step.5.crm.2':
    'The signatories and the beneficial owners become contacts of the entity.',
  'demo.journey.J7.step.5.validated': 'Step validated: compliance decided on the file.',
  'demo.journey.J7.step.6':
    'You are Hugues Montclar. The statutes ask for two joint signatures: read the commitment and the file again, then sign with the code received in the demo mailbox.',
  'demo.journey.J7.step.6.label': 'Investor: sign',
  'demo.journey.J7.step.6.crm.1': 'First signature recorded on the opportunity.',
  'demo.journey.J7.step.6.validated': 'Step validated: the first signature is given.',
  'demo.journey.J7.step.7':
    'You are Aurélie Montclar, managing director of Corbélie Participations SAS and second signatory. Enter from the demo mailbox, with the code received at your address, then sign in turn.',
  'demo.journey.J7.step.7.label': 'Second signatory: sign',
  'demo.journey.J7.step.7.crm.1': 'Opportunity « Signed ».',
  'demo.journey.J7.step.7.validated': 'Step validated: the commitment is signed.',
  'demo.journey.J7.step.8':
    'You are Sarah Benali, in the middle office. Open the subscription: look at the control line left to see, the origin of the funds, then accept the commitment.',
  'demo.journey.J7.step.8.label': 'Middle office: accept the commitment',
  'demo.journey.J7.step.8.crm.1':
    'Opportunity won, with the entity, its signatories and its beneficial owners.',
  'demo.journey.J7.step.8.validated': 'Step validated: the commitment is accepted.',
  'demo.journey.J7.step.9':
    'You are Hugues Montclar. Open the group’s commitments: Corbélie Participations SAS’s in 1vest Scale-up Fund IV is confirmed.',
  'demo.journey.J7.step.9.label': 'Investor: see the commitment confirmed',
  'demo.journey.J7.step.9.validated': 'Step validated: the confirmed commitment is seen.',
  'demo.journey.J7.seen.1':
    'A subscribing company’s file, sent section by section by its team, and its tax self-certification signed by code.',
  'demo.journey.J7.seen.2':
    'The compliance review: ownership, beneficial owners, powers, registers and category.',
  'demo.journey.J7.seen.3':
    'Two joint signatures, then the commitment accepted by the middle office.',
  'demo.journey.J7.read.step.1':
    'A group already played this journey: you read what it produced. You are Hugues Montclar: Corbélie Participations SAS’s commitment in 1vest Scale-up Fund IV is among the group’s.',
  'demo.journey.J7.read.step.1.label': 'Investor: see the commitment',
  'demo.journey.J7.read.step.2':
    'You are Isabelle Kerjean, in compliance. The entity’s file shows what the review decided: graph, beneficial owners, powers, registers and category.',
  'demo.journey.J7.read.step.2.label': 'Compliance: read the review',
  'demo.journey.J7.read.step.3':
    'You are Sarah Benali, in the middle office. Corbélie Participations SAS’s record shows its subscription in 1vest Scale-up Fund IV, its commitment accepted.',
  'demo.journey.J7.read.step.3.label': 'Middle office: see the entity’s record',
  'demo.example.j7.gap':
    'Aurélie Montclar, managing director, controls the company through the bare ownership of the private company’s shares: the entity’s declaration rightly names her. The entity will have the register updated.',
}

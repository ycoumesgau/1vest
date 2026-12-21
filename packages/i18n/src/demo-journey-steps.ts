/**
 * The steps of the guided journeys (PRD 50, section 3; step G3), as the owner validated them on
 * 7 December 2026: `demo.journey.<id>.step.<n>` is the instruction of the guide's card (DL-06),
 * `.label` its short line in « Puis : » and in the list of the steps. Keys by the journey's code,
 * as `core`'s steps (`domain/demo/steps.ts`). An instruction says what the screen shows, never
 * that the platform is compliant.
 */
export const demoJourneyStepsFr = {
  // X1 · Mon portefeuille et mes documents (Camille Vasseur)
  'demo.journey.X1.step.1':
    'Lisez l’accueil : la valeur de votre portefeuille et ce qui est attendu de vous.',
  'demo.journey.X1.step.1.label': 'Lire l’accueil',
  'demo.journey.X1.step.2':
    'Ouvrez le portefeuille : six fonds, les montants versés et les distributions reçues.',
  'demo.journey.X1.step.2.label': 'Ouvrir le portefeuille',
  'demo.journey.X1.step.3':
    'Ouvrez une ligne de votre portefeuille : vos parts, la valeur liquidative de la part et vos opérations.',
  'demo.journey.X1.step.3.label': 'Ouvrir une ligne du portefeuille',
  'demo.journey.X1.step.4':
    'Revenez au portefeuille et ouvrez la vue par transparence : les sociétés dans lesquelles vos fonds sont investis.',
  'demo.journey.X1.step.4.label': 'Ouvrir la vue par transparence',
  'demo.journey.X1.step.5': 'Ouvrez le dernier rapport d’un fonds dans le lecteur.',
  'demo.journey.X1.step.5.label': 'Lire un rapport',
  'demo.journey.X1.step.6':
    'Ouvrez le calendrier du portefeuille : les appels de fonds et les distributions à venir.',
  'demo.journey.X1.step.6.label': 'Ouvrir le calendrier',
  // X2 · Interroger Claire
  'demo.journey.X2.step.1':
    'Ouvrez l’assistante et lisez la mention qui dit qu’elle est une intelligence artificielle.',
  'demo.journey.X2.step.1.label': 'Ouvrir l’assistante',
  'demo.journey.X2.step.2': 'Posez l’une des questions qu’elle propose.',
  'demo.journey.X2.step.2.label': 'Poser une question',
  'demo.journey.X2.backoffice.step.2':
    'Posez-lui une question, par exemple sur les dossiers qui attendent une revue.',
  'demo.journey.X2.backoffice.step.2.label': 'Poser une question',
  'demo.journey.X2.step.3': 'Lisez la vue qu’elle a préparée et ouvrez ses sources.',
  'demo.journey.X2.step.3.label': 'Lire la vue et ses sources',
  // X3 · Mes engagements de LP (Hugues Montclar)
  'demo.journey.X3.step.1':
    'Lisez la vue du groupe : les entités que vous voyez et la valeur consolidée.',
  'demo.journey.X3.step.1.label': 'Lire la vue du groupe',
  'demo.journey.X3.step.2':
    'Ouvrez les engagements par fonds et par entité : engagé, appelé, distribué.',
  'demo.journey.X3.step.2.label': 'Ouvrir les engagements',
  'demo.journey.X3.step.3': 'Ouvrez un appel de fonds ou une distribution.',
  'demo.journey.X3.step.3.label': 'Ouvrir un appel ou une distribution',
  'demo.journey.X3.step.4': 'Ouvrez l’équipe : qui voit quelle entité, avec quel rôle.',
  'demo.journey.X3.step.4.label': 'Ouvrir l’équipe',
  // X4 · Mon portefeuille de clients (Julien Abadie)
  'demo.journey.X4.step.1':
    'Lisez le tableau de bord : ce qui vous attend, les souscriptions par statut.',
  'demo.journey.X4.step.1.label': 'Lire le tableau de bord',
  'demo.journey.X4.step.2': 'Ouvrez la liste des clients, rangés par foyer.',
  'demo.journey.X4.step.2.label': 'Ouvrir les clients',
  'demo.journey.X4.step.3':
    'Ouvrez la fiche d’un client en cliquant sur son nom : son foyer, son portefeuille, son dossier.',
  'demo.journey.X4.step.3.label': 'Ouvrir la fiche d’un client',
  'demo.journey.X4.step.4': 'Ouvrez l’agenda du cabinet.',
  'demo.journey.X4.step.4.label': 'Ouvrir l’agenda',
  'demo.journey.X4.step.5': 'Ouvrez les fonds que la convention du cabinet vous ouvre.',
  'demo.journey.X4.step.5.label': 'Ouvrir les fonds',
  // X5 · La rémunération de mon cabinet (Nadia Ferrand)
  'demo.journey.X5.step.1': 'Ouvrez la rémunération : les encours rémunérés et le montant acquis.',
  'demo.journey.X5.step.1.label': 'Ouvrir la rémunération',
  'demo.journey.X5.step.2': 'Ouvrez le relevé d’un trimestre payé, ligne par ligne.',
  'demo.journey.X5.step.2.label': 'Ouvrir un relevé',
  'demo.journey.X5.step.3':
    'Revenez à la rémunération et lisez les lignes en attente et leur motif.',
  'demo.journey.X5.step.3.label': 'Lire les lignes en attente',
  // X6 · Le back-office d'un coup d'œil
  'demo.journey.X6.step.1': 'Lisez la file de travail : les tâches, leur âge, leur échéance.',
  'demo.journey.X6.step.1.label': 'Lire la file de travail',
  'demo.journey.X6.step.2': 'Ouvrez la fiche d’un investisseur.',
  'demo.journey.X6.step.2.label': 'Ouvrir un investisseur',
  'demo.journey.X6.step.3': 'Ouvrez la fiche d’un fonds.',
  'demo.journey.X6.step.3.label': 'Ouvrir un fonds',
  'demo.journey.X6.step.4': 'Ouvrez ses valeurs liquidatives.',
  'demo.journey.X6.step.4.label': 'Ouvrir les valeurs liquidatives',
  'demo.journey.X6.step.5': 'Ouvrez les cabinets partenaires.',
  'demo.journey.X6.step.5.label': 'Ouvrir les partenaires',
  'demo.journey.X6.sales.step.3':
    'Parcourez les fonds : où en est chacun, sa période de souscription, sa prochaine date.',
  'demo.journey.X6.sales.step.3.label': 'Parcourir les fonds',
  'demo.journey.X6.sales.step.4': 'Ouvrez les souscriptions : où en est chaque ordre.',
  'demo.journey.X6.sales.step.4.label': 'Ouvrir les souscriptions',
  // X7 · Qui voit quoi, et la trace (Benoît Lormel, puis Camille Rochebrune)
  'demo.journey.X7.step.1':
    'Avec Benoît Lormel, conseiller d’un autre cabinet, ouvrez ses clients : aucun client d’Hélianthe n’y figure.',
  'demo.journey.X7.step.1.label': 'Benoît Lormel : ses clients',
  'demo.journey.X7.step.2':
    'Vous voici au back-office avec Camille Rochebrune, administratrice. Lisez sa file de travail.',
  'demo.journey.X7.step.2.label': 'Camille Rochebrune : le back-office',
  'demo.journey.X7.step.3':
    'Ouvrez le journal d’audit : qui a fait quoi, pour le compte de qui, quand.',
  'demo.journey.X7.step.3.label': 'Ouvrir le journal d’audit',
  'demo.journey.X7.step.4':
    'Ouvrez le journal des e-mails : les adresses extérieures y sont masquées.',
  'demo.journey.X7.step.4.label': 'Ouvrir le journal des e-mails',
  // X8 · Des dossiers toujours à jour (Isabelle Kerjean)
  'demo.journey.X8.step.1':
    'Ouvrez les revues et mises à jour : la part des dossiers à jour, les échéances, l’état de chaque bloc.',
  'demo.journey.X8.step.1.label': 'Ouvrir les revues',
  'demo.journey.X8.step.2':
    'Repérez les échéances proches : la carte d’identité de Camille Vasseur, la revue de Florent Vételay.',
  'demo.journey.X8.step.2.label': 'Voir les échéances proches',
  'demo.journey.X8.step.3':
    'Ouvrez le dossier de Thibault Lescure : son passeport a expiré, la mise à jour est ouverte et il a été relancé.',
  'demo.journey.X8.step.3.label': 'Une pièce expirée',
  'demo.journey.X8.step.4':
    'Ouvrez la fiche de Margaux Delorme : sa mise à jour est reçue, le bloc patrimoine et origine des fonds attend la validation de la conformité.',
  'demo.journey.X8.step.4.label': 'Une mise à jour reçue',
  'demo.journey.X8.step.5':
    'Dans les revues en retard, ouvrez « Lever la restriction » de Santerre Participations : resté sans réponse, ses nouvelles opérations sont restreintes, et le panneau en donne le motif. Lisez-le, sans rien lever.',
  'demo.journey.X8.step.5.label': 'Un dossier restreint',
  'demo.journey.X8.step.6':
    'Ouvrez le criblage : les passages, celui de la nuit, l’état du fournisseur. Puis, si vous le souhaitez, les règles de la conformité, en lecture.',
  'demo.journey.X8.step.6.label': 'Le criblage et les règles',
  // DL-11 « Ce que vous venez de voir »: what each exploration showed, three lines.
  'demo.journey.X1.seen.1':
    'La valeur d’un portefeuille de six fonds, versements et distributions compris.',
  'demo.journey.X1.seen.2':
    'Une ligne du portefeuille en détail : les parts, la valeur liquidative, les opérations ; et, par transparence, les sociétés où les fonds sont investis.',
  'demo.journey.X1.seen.3':
    'Les rapports des fonds dans le lecteur, et le calendrier des appels et des distributions.',
  'demo.journey.X2.seen.1':
    'Claire, une assistante qui se présente comme une intelligence artificielle.',
  'demo.journey.X2.seen.2':
    'Une réponse construite sur les données de votre espace, avec une vue préparée.',
  'demo.journey.X2.seen.3': 'Les sources de chaque réponse, ouvertes en un clic.',
  'demo.journey.X3.seen.1': 'La vue d’un groupe : ses entités et leur valeur consolidée.',
  'demo.journey.X3.seen.2': 'Les engagements par fonds et par entité : engagé, appelé, distribué.',
  'demo.journey.X3.seen.3':
    'Les appels et les distributions, et qui voit quelle entité dans l’équipe.',
  'demo.journey.X4.seen.1': 'Le tableau de bord d’un conseiller et ses souscriptions par statut.',
  'demo.journey.X4.seen.2':
    'Les clients rangés par foyer, et la fiche d’un client : son portefeuille, son dossier.',
  'demo.journey.X4.seen.3': 'L’agenda du cabinet et les fonds que sa convention lui ouvre.',
  'demo.journey.X5.seen.1': 'Les encours rémunérés d’un cabinet et le montant acquis.',
  'demo.journey.X5.seen.2': 'Le relevé d’un trimestre payé, ligne par ligne.',
  'demo.journey.X5.seen.3': 'Les lignes en attente, chacune avec son motif.',
  'demo.journey.X6.seen.1':
    'La file de travail du back-office : les tâches, leur âge, leur échéance.',
  'demo.journey.X6.seen.2':
    'La fiche d’un investisseur, et celle d’un fonds avec ses valeurs liquidatives.',
  'demo.journey.X6.seen.3': 'Les cabinets partenaires.',
  'demo.journey.X6.seen.sales.2':
    'La fiche d’un investisseur, les fonds et où en sont les souscriptions.',
  'demo.journey.X7.seen.1': 'Un conseiller d’un autre cabinet ne voit aucun client d’Hélianthe.',
  'demo.journey.X7.seen.2': 'Le journal d’audit : qui a fait quoi, pour le compte de qui, quand.',
  'demo.journey.X7.seen.3': 'Le journal des e-mails, où les adresses extérieures sont masquées.',
  'demo.journey.X8.seen.1':
    'La part des dossiers à jour, les échéances proches et l’état de chaque bloc.',
  'demo.journey.X8.seen.2':
    'Une pièce expirée, une mise à jour reçue et un dossier restreint, chacun avec sa trace.',
  'demo.journey.X8.seen.3': 'Le criblage de la nuit et les règles de la conformité.',
  // J1's example at step 6: the reason compliance gives to clear the namesake.
  'demo.example.clearing':
    'Homonyme : la personne listée n’a pas la date de naissance de la cliente. Correspondance écartée.',
  // J1 · Souscrire pour un client existant (Julien Abadie, le client du dossier, Sarah Benali,
  // Isabelle Kerjean); D0 v120 draws its labels and steps 4, 5, 6 and 8.
  'demo.journey.J1.step.1':
    'Ouvrez la fiche du client et lancez une souscription : 1vest Capital Europe 3, part A.',
  'demo.journey.J1.step.1.label': 'Conseiller : choisir le client et le fonds',
  'demo.journey.J1.step.2':
    'Renseignez la souscription, puis attestez l’adéquation avec votre rapport d’adéquation.',
  'demo.journey.J1.step.2.label': 'Conseiller : renseigner la souscription',
  'demo.journey.J1.step.3':
    'L’ordre attesté part au client pour signature : vérifiez-le sur son suivi.',
  'demo.journey.J1.step.3.label': 'Conseiller : envoyer à signer',
  'demo.journey.J1.step.4':
    'Le client du dossier a reçu l’ordre à signer. Entrez dans son espace par son e-mail, dans la boîte de démonstration, puis relisez l’ordre page par page et signez-le avec le code reçu.',
  'demo.journey.J1.step.4.label': 'Client : signer l’ordre',
  'demo.journey.J1.step.5': 'Le client a signé : l’ordre passe au contrôle du middle office.',
  'demo.journey.J1.step.5.label': 'Middle office : contrôler l’ordre signé',
  'demo.journey.J1.step.6':
    'L’ordre signé est contrôlé : la correspondance du criblage passe à la conformité.',
  'demo.journey.J1.step.6.label': 'Conformité : lever la correspondance',
  'demo.journey.J1.step.7':
    'La correspondance est levée : simulez le virement reçu, rapprochez-le, puis lancez la centralisation.',
  'demo.journey.J1.step.7.label': 'Middle office : rapprocher le paiement',
  'demo.journey.J1.step.8':
    'Regardez les parts émises dans l’espace du client, puis terminez le parcours.',
  'demo.journey.J1.step.8.label': 'Client : voir ses parts',
  'demo.journey.J1.step.1.validated': 'Étape validée : la souscription est ouverte pour le client.',
  'demo.journey.J1.step.2.validated': 'Étape validée : la souscription est renseignée.',
  'demo.journey.J1.step.3.validated': 'Étape validée : l’ordre est parti au client pour signature.',
  'demo.journey.J1.step.4.validated': 'Étape validée : l’ordre est signé.',
  'demo.journey.J1.step.5.validated': 'Étape validée : l’ordre signé est contrôlé.',
  'demo.journey.J1.step.6.validated': 'Étape validée : la correspondance est levée.',
  'demo.journey.J1.step.7.validated': 'Étape validée : les parts sont émises.',
  'demo.journey.J1.step.8.validated':
    'Étape validée : les parts sont visibles dans l’espace du client.',
  'demo.journey.J1.seen.1':
    'Une souscription conseillée, de l’ordre à l’émission des parts, par quatre métiers.',
  'demo.journey.J1.seen.2':
    'Le criblage à la signature, et un homonyme levé par la conformité avec son motif.',
  'demo.journey.J1.seen.3': 'Le virement rapproché, puis la centralisation qui émet les parts.',
  // J2 · Créer un nouveau client (Julien Abadie, le client du dossier, Isabelle Kerjean), as the
  // owner validated it on 7 December 2026.
  'demo.journey.J2.step.1':
    'Créez le client avec « Saisir les informations » : son nom, son adresse e-mail et son mobile, puis « Commencer le dossier ». Il entre dans un foyer à lui. Gardez l’adresse e-mail de l’exemple : c’est par elle que l’invitation arrive dans la boîte de démonstration.',
  'demo.journey.J2.step.1.label': 'Conseiller : créer le client',
  'demo.journey.J2.step.2':
    'Remplissez pour lui la première page, son identité : déposez sa pièce d’identité, sa lecture automatique remplit les champs encore vides. Les pages suivantes, c’est le client qui les remplira : passez directement à « Vérification et envoi », puis « Envoyer au client » : il reçoit son invitation.',
  'demo.journey.J2.step.2.bubble':
    'Passez directement ici : les pages suivantes, c’est le client qui les remplira.',
  'demo.journey.J2.step.2.label': 'Conseiller : remplir la première page et inviter',
  'demo.journey.J2.step.3':
    'Le client du dossier a reçu l’invitation. Ouvrez son e-mail dans la boîte de démonstration, suivez le lien et entrez avec le code reçu.',
  'demo.journey.J2.step.3.label': 'Client : ouvrir l’invitation et entrer',
  'demo.journey.J2.step.4':
    'Complétez son dossier page par page : déposez les pièces d’exemple du guide, leur lecture automatique propose chaque valeur lue, acceptez-la ou corrigez-la, puis envoyez le dossier avec le code reçu.',
  'demo.journey.J2.step.4.label': 'Client : compléter et envoyer son dossier',
  'demo.journey.J2.step.5':
    'Le nouveau dossier arrive à la conformité. Ouvrez-le, regardez chaque pièce à côté des champs, puis décidez.',
  'demo.journey.J2.step.5.label': 'Conformité : revoir le dossier et décider',
  'demo.journey.J2.step.1.validated': 'Étape validée : le client est créé.',
  'demo.journey.J2.step.2.validated':
    'Étape validée : le dossier est envoyé au client, avec son invitation.',
  'demo.journey.J2.step.3.validated': 'Étape validée : le client est entré dans son espace.',
  'demo.journey.J2.step.4.validated': 'Étape validée : le dossier est envoyé à la conformité.',
  'demo.journey.J2.step.5.validated': 'Étape validée : la conformité a décidé.',
  'demo.journey.J2.seen.1':
    'Un client créé par son conseiller, qui remplit pour lui la première page de son dossier.',
  'demo.journey.J2.seen.2':
    'L’invitation reçue par e-mail, puis le dossier complété par le client avec ses pièces.',
  'demo.journey.J2.seen.3': 'La revue de la conformité, chaque pièce à côté des champs.',
  // J3 · Ouvrir un compte seul (le nouveau client, Isabelle Kerjean, Sarah Benali), as the owner
  // validated it on 7 December 2026.
  'demo.journey.J3.step.1':
    'Créez votre compte de client avec l’exemple, et gardez son nom : les pièces d’exemple le portent. À l’adresse de l’exemple, ses e-mails et son code arrivent dans la boîte de démonstration. À votre propre adresse, si elle n’a pas encore de compte, vous recevez de vrais e-mails : regardez votre messagerie. Entrez ensuite avec le code reçu.',
  'demo.journey.J3.step.1.label': 'Client : créer son compte et entrer',
  'demo.journey.J3.step.2':
    'Faites votre dossier page par page : déposez les pièces d’exemple du guide, leur lecture automatique propose chaque valeur lue, acceptez-la ou corrigez-la, puis envoyez le dossier avec le code reçu.',
  'demo.journey.J3.step.2.label': 'Client : faire son dossier',
  'demo.journey.J3.step.3':
    'Choisissez un fonds et souscrivez : le test du caractère approprié vient d’abord. Remplissez-le avec l’exemple, ou répondez-y vous-même, puis lisez votre résultat. Un avertissement se reconnaît pour continuer.',
  'demo.journey.J3.step.3.label': 'Client : choisir un fonds et passer le test',
  'demo.journey.J3.step.4':
    'Indiquez le montant, faites vos déclarations, relisez, puis signez avec le code reçu.',
  'demo.journey.J3.step.4.label': 'Client : souscrire et signer',
  'demo.journey.J3.step.5':
    'Le nouveau dossier arrive à la conformité. Ouvrez-le, regardez chaque pièce à côté des champs, puis décidez.',
  'demo.journey.J3.step.5.label': 'Conformité : revoir le nouveau dossier',
  'demo.journey.J3.step.6':
    'Contrôlez l’ordre signé, simulez le virement reçu, rapprochez-le, puis lancez la centralisation.',
  'demo.journey.J3.step.6.label': 'Middle office : contrôler, encaisser, émettre',
  'demo.journey.J3.step.1.validated': 'Étape validée : le compte est créé.',
  'demo.journey.J3.step.2.validated': 'Étape validée : le dossier est envoyé à la conformité.',
  'demo.journey.J3.step.3.validated': 'Étape validée : le test est passé.',
  'demo.journey.J3.step.4.validated': 'Étape validée : l’ordre est signé.',
  'demo.journey.J3.step.5.validated': 'Étape validée : la conformité a décidé.',
  'demo.journey.J3.step.6.validated': 'Étape validée : les parts sont émises.',
  'demo.journey.J3.seen.1': 'Un compte ouvert seul, entré avec un code reçu par e-mail.',
  'demo.journey.J3.seen.2':
    'Le dossier fait avec ses pièces, puis le test du caractère approprié avant la souscription.',
  'demo.journey.J3.seen.3':
    'La revue du nouveau dossier, puis l’ordre contrôlé, encaissé et ses parts émises.',
  // J4 · Être mis en relation avec un cabinet (la cliente du dossier, Grégoire Aubertin-Lesueur,
  // Julien Abadie), as the owner validated it on 7 December 2026.
  'demo.journey.J4.step.1':
    'Vous êtes une cliente venue seule, qui a déjà souscrit en direct. Dans « Mon conseiller », demandez à être mise en relation avec un cabinet.',
  'demo.journey.J4.step.1.label': 'Cliente : demander une mise en relation',
  'demo.journey.J4.step.2':
    'La demande arrive au commercial. Ouvrez-la, choisissez le cabinet Hélianthe Patrimoine et son conseiller Julien Abadie, relisez le message, puis proposez-le.',
  'demo.journey.J4.step.2.label': 'Commercial : choisir le cabinet',
  'demo.journey.J4.step.3':
    'Le cabinet reçoit la mise en relation. Lisez la demande, puis invitez la cliente à vous choisir comme conseiller.',
  'demo.journey.J4.step.3.label': 'Conseiller : accepter la mise en relation',
  'demo.journey.J4.step.4':
    'Ouvrez l’invitation de votre nouveau conseiller et acceptez-la. Puis, dans « Mon conseiller », choisissez de montrer au cabinet vos souscriptions faites seule.',
  'demo.journey.J4.step.4.label': 'Cliente : voir son conseiller, montrer ses souscriptions',
  'demo.journey.J4.step.1.validated': 'Étape validée : la demande est envoyée.',
  'demo.journey.J4.step.2.validated': 'Étape validée : le cabinet est proposé.',
  'demo.journey.J4.step.3.validated': 'Étape validée : la cliente est invitée par le cabinet.',
  'demo.journey.J4.step.4.validated':
    'Étape validée : le cabinet voit ses souscriptions faites seule.',
  'demo.journey.J4.seen.1': 'Une cliente directe qui demande un conseiller, sans fonds précis.',
  'demo.journey.J4.seen.2':
    'Le choix du cabinet par le commercial, parmi ceux qui ont une convention.',
  'demo.journey.J4.seen.3':
    'La cliente qui décide seule de ce que son cabinet voit de ses souscriptions en direct.',
  // J5 · Demander un rachat (le client du dossier ou Julien Abadie, Sarah Benali), as the owner
  // validated it on 7 December 2026; from the adviser, the client confirms at step 2 (the owner,
  // 8 December 2026).
  'demo.journey.J5.step.1':
    'Vous détenez des parts de 1vest Capital Europe 3, un fonds evergreen dont le règlement ouvre des rachats chaque mois. Ouvrez cette ligne de votre portefeuille, demandez un rachat en parts ou en montant, puis confirmez avec le code reçu.',
  'demo.journey.J5.step.1.label': 'Client : demander un rachat',
  'demo.journey.J5.step.2':
    'La demande est reçue. Ouvrez les rachats du fonds : elle attend sa centralisation.',
  'demo.journey.J5.step.2.label': 'Middle office : voir la demande reçue',
  'demo.journey.J5.step.3':
    'Dans « Rachats de votre parcours guidé », cliquez sur « Centraliser maintenant » : pour un parcours, la centralisation est avancée, en démonstration. Gardez ensuite la valeur liquidative de démonstration proposée, ou changez-la, puis exécutez le rachat.',
  'demo.journey.J5.step.3.label': 'Middle office : centraliser et exécuter',
  'demo.journey.J5.step.4':
    'Ouvrez l’historique de vos opérations : le rachat y figure, avec son montant.',
  'demo.journey.J5.step.4.label': 'Client : voir le rachat',
  'demo.journey.J5.step.1.validated': 'Étape validée : la demande de rachat est reçue.',
  'demo.journey.J5.step.2.validated': 'Étape validée : la demande est vue.',
  'demo.journey.J5.step.3.validated': 'Étape validée : le rachat est exécuté.',
  'demo.journey.J5.step.4.validated': 'Étape validée : le rachat figure dans l’historique.',
  'demo.journey.J5.adviser.step.1':
    'Votre client détient des parts de 1vest Capital Europe 3, un fonds evergreen. Depuis son portefeuille, préparez un rachat en parts ou en montant, puis envoyez-le-lui : il le confirmera avec son code.',
  'demo.journey.J5.adviser.step.1.label': 'Conseiller : préparer le rachat',
  'demo.journey.J5.adviser.step.2':
    'Vous êtes le client. Ouvrez la demande préparée par votre conseiller, relisez-la, puis confirmez-la avec le code reçu.',
  'demo.journey.J5.adviser.step.2.label': 'Client : confirmer le rachat',
  'demo.journey.J5.adviser.step.3':
    'La demande est reçue. Dans « Rachats de votre parcours guidé », cliquez sur « Centraliser maintenant » : pour un parcours, la centralisation est avancée, en démonstration. Gardez ensuite la valeur liquidative de démonstration proposée, ou changez-la, puis exécutez le rachat.',
  'demo.journey.J5.adviser.step.3.label': 'Middle office : voir, centraliser, exécuter',
  'demo.journey.J5.adviser.step.1.validated': 'Étape validée : le rachat est envoyé au client.',
  'demo.journey.J5.adviser.step.2.validated': 'Étape validée : la demande de rachat est reçue.',
  'demo.journey.J5.adviser.step.3.validated': 'Étape validée : le rachat est exécuté.',
  'demo.journey.J5.seen.1': 'Un rachat demandé sur un fonds evergreen, en parts ou en montant.',
  'demo.journey.J5.seen.2':
    'Une centralisation avancée pour la démonstration, puis l’exécution à une valeur liquidative saisie pour elle.',
  'demo.journey.J5.seen.3': 'Le rachat dans l’historique des opérations du client.',
  // J6 · Déclarer un déménagement (le client du dossier, Isabelle Kerjean, Julien Abadie), S-E.
  'demo.journey.J6.step.1':
    'Vous êtes le client du dossier : vous partez vivre à l’étranger. Dans votre profil, ouvrez « Modifier » sur vos coordonnées, choisissez « Je m’installe dans un autre pays », par exemple le Luxembourg, puis continuez.',
  'demo.journey.J6.step.1.label': 'Client : déclarer le déménagement',
  'demo.journey.J6.step.2':
    'Votre mise à jour est ouverte. Déposez le justificatif de votre nouvelle adresse et vérifiez ce que la lecture automatique propose ; certifiez votre résidence fiscale dans le nouveau pays ; confirmez chacun des autres blocs par « Confirmer », puis envoyez avec le code reçu.',
  'demo.journey.J6.step.2.label': 'Client : nouvelle adresse, résidence fiscale, envoi',
  'demo.journey.J6.step.3':
    'La mise à jour arrive à la conformité. Ouvrez le dossier, comparez avant et après, acceptez les pièces, validez les blocs modifiés, puis approuvez : le niveau de risque et la date de prochaine revue sont recalculés.',
  'demo.journey.J6.step.3.label': 'Conformité : valider les blocs modifiés',
  'demo.journey.J6.step.4':
    'Le dossier est à jour. Regardez-le sur la fiche du client, avec sa nouvelle adresse, puis terminez le parcours.',
  'demo.journey.J6.step.4.label': 'Conseiller : voir le dossier à jour',
  'demo.journey.J6.step.1.validated': 'Étape validée : le déménagement est déclaré.',
  'demo.journey.J6.step.2.validated': 'Étape validée : la mise à jour est envoyée à la conformité.',
  'demo.journey.J6.step.3.validated': 'Étape validée : le dossier est approuvé de nouveau.',
  'demo.journey.J6.step.4.validated': 'Étape validée : le dossier est à jour pour le conseiller.',
  'demo.journey.J6.seen.1':
    'Un changement déclaré par le client qui ouvre seul la mise à jour de son dossier.',
  'demo.journey.J6.seen.2':
    'Le justificatif lu automatiquement et la résidence fiscale certifiée de nouveau, sans ressaisir le reste.',
  'demo.journey.J6.seen.3': 'Les blocs modifiés validés par la conformité, avant et après.',
  // J10 · Renouveler une pièce d'identité expirée (Julien Abadie, le client du dossier, Isabelle
  // Kerjean), as the owner validated it on 7 December 2026.
  'demo.journey.J10.step.1':
    'La pièce d’identité du client a expiré : sa mise à jour est ouverte. Retrouvez-le dans « Mises à jour à obtenir », puis relancez-le.',
  'demo.journey.J10.step.1.label': 'Conseiller : relancer le client',
  'demo.journey.J10.step.2':
    'Le client du dossier a reçu la relance. Ouvrez son e-mail dans la boîte de démonstration : son lien ouvre la mise à jour de ses informations.',
  'demo.journey.J10.step.2.label': 'Client : ouvrir la relance',
  'demo.journey.J10.step.3':
    'Déposez la nouvelle pièce, vérifiez ce que la lecture automatique propose, confirmez le reste par « Tout est exact », puis envoyez avec le code reçu.',
  'demo.journey.J10.step.3.label': 'Client : déposer la nouvelle pièce et envoyer',
  'demo.journey.J10.step.4':
    'La mise à jour arrive à la conformité. Ouvrez le dossier, comparez avant et après, validez le bloc, puis approuvez.',
  'demo.journey.J10.step.4.label': 'Conformité : valider le bloc modifié',
  'demo.journey.J10.step.5':
    'Le dossier est à jour. Regardez-le sur la fiche du client, puis terminez le parcours.',
  'demo.journey.J10.step.5.label': 'Conseiller : voir le dossier à jour',
  'demo.journey.J10.step.1.validated': 'Étape validée : le client est relancé.',
  'demo.journey.J10.step.2.validated': 'Étape validée : la mise à jour du client est ouverte.',
  'demo.journey.J10.step.3.validated':
    'Étape validée : la mise à jour est envoyée à la conformité.',
  'demo.journey.J10.step.4.validated': 'Étape validée : le dossier est approuvé de nouveau.',
  'demo.journey.J10.step.5.validated': 'Étape validée : le dossier est à jour pour le conseiller.',
  'demo.journey.J10.seen.1':
    'Une pièce d’identité expirée qui ouvre seule la mise à jour du dossier, sans rien bloquer.',
  'demo.journey.J10.seen.2':
    'La relance du conseiller, la nouvelle pièce lue automatiquement et « Tout est exact » pour le reste.',
  'demo.journey.J10.seen.3': 'Le bloc validé par la conformité, avant et après.',
} as const

export const demoJourneyStepsEn: Record<keyof typeof demoJourneyStepsFr, string> = {
  'demo.journey.X1.step.1':
    'Read the home page: your portfolio’s value and what is expected of you.',
  'demo.journey.X1.step.1.label': 'Read the home page',
  'demo.journey.X1.step.2':
    'Open the portfolio: six funds, the amounts paid and the distributions received.',
  'demo.journey.X1.step.2.label': 'Open the portfolio',
  'demo.journey.X1.step.3':
    'Open a fund position: your units, the net asset value per unit and your transactions.',
  'demo.journey.X1.step.3.label': 'Open a fund position',
  'demo.journey.X1.step.4':
    'Go back to the portfolio and open the look-through view: the companies your funds invest in.',
  'demo.journey.X1.step.4.label': 'Open the look-through view',
  'demo.journey.X1.step.5': 'Open a fund’s latest report in the reader.',
  'demo.journey.X1.step.5.label': 'Read a report',
  'demo.journey.X1.step.6':
    'Open the portfolio’s calendar: the capital calls and distributions to come.',
  'demo.journey.X1.step.6.label': 'Open the calendar',
  'demo.journey.X2.step.1':
    'Open the assistant and read the notice that says it is an artificial intelligence.',
  'demo.journey.X2.step.1.label': 'Open the assistant',
  'demo.journey.X2.step.2': 'Ask one of the questions it suggests.',
  'demo.journey.X2.step.2.label': 'Ask a question',
  'demo.journey.X2.backoffice.step.2':
    'Ask it a question, for instance about the files awaiting a review.',
  'demo.journey.X2.backoffice.step.2.label': 'Ask a question',
  'demo.journey.X2.step.3': 'Read the view it prepared and open its sources.',
  'demo.journey.X2.step.3.label': 'Read the view and its sources',
  'demo.journey.X3.step.1': 'Read the group view: the entities you see and the consolidated value.',
  'demo.journey.X3.step.1.label': 'Read the group view',
  'demo.journey.X3.step.2':
    'Open the commitments by fund and by entity: committed, called, distributed.',
  'demo.journey.X3.step.2.label': 'Open the commitments',
  'demo.journey.X3.step.3': 'Open a capital call or a distribution.',
  'demo.journey.X3.step.3.label': 'Open a call or a distribution',
  'demo.journey.X3.step.4': 'Open the team: who sees which entity, with which role.',
  'demo.journey.X3.step.4.label': 'Open the team',
  'demo.journey.X4.step.1': 'Read the dashboard: what awaits you, the subscriptions by status.',
  'demo.journey.X4.step.1.label': 'Read the dashboard',
  'demo.journey.X4.step.2': 'Open the list of clients, by household.',
  'demo.journey.X4.step.2.label': 'Open the clients',
  'demo.journey.X4.step.3': 'Open a client’s page from their name: household, portfolio and file.',
  'demo.journey.X4.step.3.label': 'Open a client’s page',
  'demo.journey.X4.step.4': 'Open the firm’s agenda.',
  'demo.journey.X4.step.4.label': 'Open the agenda',
  'demo.journey.X4.step.5': 'Open the funds the firm’s agreement opens to you.',
  'demo.journey.X4.step.5.label': 'Open the funds',
  'demo.journey.X5.step.1': 'Open the remuneration: the assets remunerated and the amount earned.',
  'demo.journey.X5.step.1.label': 'Open the remuneration',
  'demo.journey.X5.step.2': 'Open the statement of a paid quarter, line by line.',
  'demo.journey.X5.step.2.label': 'Open a statement',
  'demo.journey.X5.step.3': 'Go back to the remuneration and read the pending lines and why.',
  'demo.journey.X5.step.3.label': 'Read the pending lines',
  'demo.journey.X6.step.1': 'Read the work queue: the tasks, their age, their due date.',
  'demo.journey.X6.step.1.label': 'Read the work queue',
  'demo.journey.X6.step.2': 'Open an investor’s page.',
  'demo.journey.X6.step.2.label': 'Open an investor',
  'demo.journey.X6.step.3': 'Open a fund’s page.',
  'demo.journey.X6.step.3.label': 'Open a fund',
  'demo.journey.X6.step.4': 'Open its net asset values.',
  'demo.journey.X6.step.4.label': 'Open the net asset values',
  'demo.journey.X6.step.5': 'Open the partner firms.',
  'demo.journey.X6.step.5.label': 'Open the partners',
  'demo.journey.X6.sales.step.3':
    'Browse the funds: where each one stands, its subscription period, its next date.',
  'demo.journey.X6.sales.step.3.label': 'Browse the funds',
  'demo.journey.X6.sales.step.4': 'Open the subscriptions: where each order stands.',
  'demo.journey.X6.sales.step.4.label': 'Open the subscriptions',
  'demo.journey.X7.step.1':
    'As Benoît Lormel, an adviser of another firm, open his clients: no client of Hélianthe is there.',
  'demo.journey.X7.step.1.label': 'Benoît Lormel: his clients',
  'demo.journey.X7.step.2':
    'You are in the back office as Camille Rochebrune, administrator. Read her work queue.',
  'demo.journey.X7.step.2.label': 'Camille Rochebrune: the back office',
  'demo.journey.X7.step.3': 'Open the audit log: who did what, on whose behalf, when.',
  'demo.journey.X7.step.3.label': 'Open the audit log',
  'demo.journey.X7.step.4': 'Open the e-mail log: outside addresses are masked there.',
  'demo.journey.X7.step.4.label': 'Open the e-mail log',
  'demo.journey.X8.step.1':
    'Open the reviews and updates: the share of files up to date, the due dates, the state of each block.',
  'demo.journey.X8.step.1.label': 'Open the reviews',
  'demo.journey.X8.step.2':
    'Spot the near due dates: Camille Vasseur’s identity card, Florent Vételay’s review.',
  'demo.journey.X8.step.2.label': 'See the near due dates',
  'demo.journey.X8.step.3':
    'Open Thibault Lescure’s file: his passport has expired, the update is open and he was reminded.',
  'demo.journey.X8.step.3.label': 'An expired document',
  'demo.journey.X8.step.4':
    'Open Margaux Delorme’s page: her update has arrived, and the wealth and source of funds block awaits compliance’s validation.',
  'demo.journey.X8.step.4.label': 'An update received',
  'demo.journey.X8.step.5':
    'In the overdue reviews, open Santerre Participations’ “Lift the restriction”: left unanswered, its new transactions are restricted, and the panel gives the reason. Read it, lift nothing.',
  'demo.journey.X8.step.5.label': 'A restricted file',
  'demo.journey.X8.step.6':
    'Open the screening: the runs, the nightly pass, the provider’s state. Then, if you wish, compliance’s rules, read only.',
  'demo.journey.X8.step.6.label': 'The screening and the rules',
  // DL-11 « Ce que vous venez de voir »: what each exploration showed, three lines.
  'demo.journey.X1.seen.1':
    'The value of a portfolio of six funds, with what was paid in and distributed.',
  'demo.journey.X1.seen.2':
    'A fund position in detail: the units, the net asset value, the transactions; and, look-through, the companies the funds invest in.',
  'demo.journey.X1.seen.3':
    'The funds’ reports in the reader, and the calendar of calls and distributions.',
  'demo.journey.X2.seen.1': 'Claire, an assistant that says she is an artificial intelligence.',
  'demo.journey.X2.seen.2':
    'An answer built on the data of your space, with a view prepared for it.',
  'demo.journey.X2.seen.3': 'The sources of each answer, opened in one click.',
  'demo.journey.X3.seen.1': 'A group’s view: its entities and their consolidated value.',
  'demo.journey.X3.seen.2':
    'The commitments by fund and by entity: committed, called, distributed.',
  'demo.journey.X3.seen.3': 'The calls and distributions, and who sees which entity in the team.',
  'demo.journey.X4.seen.1': 'An adviser’s dashboard and the subscriptions by status.',
  'demo.journey.X4.seen.2': 'The clients by household, and a client’s page: portfolio and file.',
  'demo.journey.X4.seen.3': 'The firm’s calendar and the funds its agreement opens.',
  'demo.journey.X5.seen.1': 'A firm’s remunerated assets and the amount earned.',
  'demo.journey.X5.seen.2': 'The statement of a paid quarter, line by line.',
  'demo.journey.X5.seen.3': 'The lines on hold, each with its reason.',
  'demo.journey.X6.seen.1': 'The back office’s work queue: the tasks, their age, their due date.',
  'demo.journey.X6.seen.2': 'An investor’s page, and a fund’s with its net asset values.',
  'demo.journey.X6.seen.3': 'The partner firms.',
  'demo.journey.X6.seen.sales.2':
    'An investor’s page, the funds, and where the subscriptions stand.',
  'demo.journey.X7.seen.1': 'An adviser of another firm sees none of Hélianthe’s clients.',
  'demo.journey.X7.seen.2': 'The audit log: who did what, on whose behalf, when.',
  'demo.journey.X7.seen.3': 'The e-mail log, where outside addresses are masked.',
  'demo.journey.X8.seen.1':
    'The share of files up to date, the coming due dates and the state of each block.',
  'demo.journey.X8.seen.2':
    'An expired document, an update received and a restricted file, each with its trail.',
  'demo.journey.X8.seen.3': 'The night’s screening and the compliance rules.',
  'demo.example.clearing':
    'Namesake: the person listed does not have the client’s date of birth. Match dismissed.',
  'demo.journey.J1.step.1':
    'Open the client’s page and start a subscription: 1vest Capital Europe 3, class A.',
  'demo.journey.J1.step.1.label': 'Adviser: choose the client and the fund',
  'demo.journey.J1.step.2':
    'Fill in the subscription, then attest its suitability with your suitability report.',
  'demo.journey.J1.step.2.label': 'Adviser: fill in the subscription',
  'demo.journey.J1.step.3':
    'The attested order goes to the client to sign: check it on its tracking.',
  'demo.journey.J1.step.3.label': 'Adviser: send to sign',
  'demo.journey.J1.step.4':
    'The file’s client received the order to sign. Enter their space through their e-mail, in the demonstration mailbox, then review the order page by page and sign it with the code received.',
  'demo.journey.J1.step.4.label': 'Client: sign the order',
  'demo.journey.J1.step.5': 'The client signed: the order goes to the middle office’s check.',
  'demo.journey.J1.step.5.label': 'Middle office: check the signed order',
  'demo.journey.J1.step.6': 'The signed order is checked: the screening match goes to compliance.',
  'demo.journey.J1.step.6.label': 'Compliance: clear the match',
  'demo.journey.J1.step.7':
    'The match is cleared: simulate the transfer received, match it, then run the centralisation.',
  'demo.journey.J1.step.7.label': 'Middle office: match the payment',
  'demo.journey.J1.step.8':
    'Look at the units issued in the client’s space, then finish the journey.',
  'demo.journey.J1.step.8.label': 'Client: see their units',
  'demo.journey.J1.step.1.validated': 'Step validated: the subscription is open for the client.',
  'demo.journey.J1.step.2.validated': 'Step validated: the subscription is filled in.',
  'demo.journey.J1.step.3.validated': 'Step validated: the order has gone to the client to sign.',
  'demo.journey.J1.step.4.validated': 'Step validated: the order is signed.',
  'demo.journey.J1.step.5.validated': 'Step validated: the signed order is checked.',
  'demo.journey.J1.step.6.validated': 'Step validated: the match is cleared.',
  'demo.journey.J1.step.7.validated': 'Step validated: the units are issued.',
  'demo.journey.J1.step.8.validated':
    'Step validated: the units are visible in the client’s space.',
  'demo.journey.J1.seen.1':
    'An advised subscription, from the order to the units issued, across four professions.',
  'demo.journey.J1.seen.2':
    'The screening at the signature, and a namesake cleared by compliance with its reason.',
  'demo.journey.J1.seen.3': 'The transfer matched, then the centralisation that issues the units.',
  'demo.journey.J2.step.1':
    'Create the client with « Enter the information »: their name, e-mail address and mobile, then « Start the file ». They join a household of their own. Keep the example’s e-mail address: it is how the invitation reaches the demo mailbox.',
  'demo.journey.J2.step.1.label': 'Adviser: create the client',
  'demo.journey.J2.step.2':
    'Fill in the first page for them, their identity: upload their identity document, its automatic reading fills the fields still empty. The client fills in the next pages themselves: go straight to « Check and send », then « Send to the client »: they receive their invitation.',
  'demo.journey.J2.step.2.bubble':
    'Go straight here: the client fills in the next pages themselves.',
  'demo.journey.J2.step.2.label': 'Adviser: fill in the first page and invite',
  'demo.journey.J2.step.3':
    'The file’s client received the invitation. Open their e-mail in the demo mailbox, follow the link and sign in with the code received.',
  'demo.journey.J2.step.3.label': 'Client: open the invitation and sign in',
  'demo.journey.J2.step.4':
    'Complete their file page by page: upload the guide’s sample documents, their automatic reading offers each value read, accept or correct it, then send the file with the code received.',
  'demo.journey.J2.step.4.label': 'Client: complete and send their file',
  'demo.journey.J2.step.5':
    'The new file reaches compliance. Open it, look at each document beside its fields, then decide.',
  'demo.journey.J2.step.5.label': 'Compliance: review the file and decide',
  'demo.journey.J2.step.1.validated': 'Step validated: the client is created.',
  'demo.journey.J2.step.2.validated':
    'Step validated: the file is sent to the client, with their invitation.',
  'demo.journey.J2.step.3.validated': 'Step validated: the client is in their space.',
  'demo.journey.J2.step.4.validated': 'Step validated: the file is sent to compliance.',
  'demo.journey.J2.step.5.validated': 'Step validated: compliance has decided.',
  'demo.journey.J2.seen.1':
    'A client created by their adviser, who fills in the first page of their file for them.',
  'demo.journey.J2.seen.2':
    'The invitation received by e-mail, then the file completed by the client with their documents.',
  'demo.journey.J2.seen.3': 'Compliance’s review, each document beside its fields.',
  'demo.journey.J3.step.1':
    'Create your client account with the example, and keep its name: the sample documents bear it. At the example’s address, its e-mails and code reach the demonstration mailbox. At your own address, if it has no account yet, you receive real e-mails: look in your inbox. Then sign in with the code received.',
  'demo.journey.J3.step.1.label': 'Client: create the account and sign in',
  'demo.journey.J3.step.2':
    'Make your file page by page: upload the guide’s sample documents, their automatic reading offers each value read, accept or correct it, then send the file with the code received.',
  'demo.journey.J3.step.2.label': 'Client: make the file',
  'demo.journey.J3.step.3':
    'Choose a fund and subscribe: the appropriateness test comes first. Fill it with the example, or answer it yourself, then read your result. A warning is acknowledged to go on.',
  'demo.journey.J3.step.3.label': 'Client: choose a fund and take the test',
  'demo.journey.J3.step.4':
    'Enter the amount, make your declarations, check, then sign with the code received.',
  'demo.journey.J3.step.4.label': 'Client: subscribe and sign',
  'demo.journey.J3.step.5':
    'The new file reaches compliance. Open it, look at each document beside its fields, then decide.',
  'demo.journey.J3.step.5.label': 'Compliance: review the new file',
  'demo.journey.J3.step.6':
    'Check the signed order, simulate the transfer received, match it, then run the centralisation.',
  'demo.journey.J3.step.6.label': 'Middle office: check, collect, issue',
  'demo.journey.J3.step.1.validated': 'Step validated: the account is created.',
  'demo.journey.J3.step.2.validated': 'Step validated: the file is sent to compliance.',
  'demo.journey.J3.step.3.validated': 'Step validated: the test is taken.',
  'demo.journey.J3.step.4.validated': 'Step validated: the order is signed.',
  'demo.journey.J3.step.5.validated': 'Step validated: compliance has decided.',
  'demo.journey.J3.step.6.validated': 'Step validated: the units are issued.',
  'demo.journey.J3.seen.1': 'An account opened alone, entered with a code received by e-mail.',
  'demo.journey.J3.seen.2':
    'The file made with its documents, then the appropriateness test before the subscription.',
  'demo.journey.J3.seen.3':
    'The review of the new file, then the order checked, collected and its units issued.',
  'demo.journey.J4.step.1':
    'You are a client who came alone and has already subscribed directly. In « My adviser », ask to be put in touch with a firm.',
  'demo.journey.J4.step.1.label': 'Client: ask to be put in touch',
  'demo.journey.J4.step.2':
    'The request reaches sales. Open it, choose the firm Hélianthe Patrimoine and its adviser Julien Abadie, read the message again, then propose them.',
  'demo.journey.J4.step.2.label': 'Sales: choose the firm',
  'demo.journey.J4.step.3':
    'The firm receives the introduction. Read the request, then invite the client to choose you as her adviser.',
  'demo.journey.J4.step.3.label': 'Adviser: accept the introduction',
  'demo.journey.J4.step.4':
    'Open your new adviser’s invitation and accept it. Then, in « My adviser », choose to show the firm the subscriptions you made alone.',
  'demo.journey.J4.step.4.label': 'Client: see her adviser, show her subscriptions',
  'demo.journey.J4.step.1.validated': 'Step validated: the request is sent.',
  'demo.journey.J4.step.2.validated': 'Step validated: the firm is proposed.',
  'demo.journey.J4.step.3.validated': 'Step validated: the firm has invited the client.',
  'demo.journey.J4.step.4.validated': 'Step validated: the firm sees her subscriptions made alone.',
  'demo.journey.J4.seen.1': 'A direct client who asks for an adviser, with no fund in mind.',
  'demo.journey.J4.seen.2': 'Sales choosing the firm, among those with an agreement.',
  'demo.journey.J4.seen.3':
    'The client deciding alone what her firm sees of her direct subscriptions.',
  'demo.journey.J5.step.1':
    'You hold units of 1vest Capital Europe 3, an evergreen fund whose rules open redemptions every month. Open this line of your portfolio, ask for a redemption in units or in amount, then confirm with the code received.',
  'demo.journey.J5.step.1.label': 'Client: ask for a redemption',
  'demo.journey.J5.step.2':
    'The request is received. Open the fund’s redemptions: it waits for its centralisation.',
  'demo.journey.J5.step.2.label': 'Middle office: see the request received',
  'demo.journey.J5.step.3':
    'In « Redemptions of your guided journey », click « Centralise now »: for a guided journey, the centralisation is brought forward, as a demonstration. Then keep the demonstration NAV proposed, or change it, and execute the redemption.',
  'demo.journey.J5.step.3.label': 'Middle office: centralise and execute',
  'demo.journey.J5.step.4':
    'Open your operations history: the redemption is there, with its amount.',
  'demo.journey.J5.step.4.label': 'Client: see the redemption',
  'demo.journey.J5.step.1.validated': 'Step validated: the redemption request is received.',
  'demo.journey.J5.step.2.validated': 'Step validated: the request is seen.',
  'demo.journey.J5.step.3.validated': 'Step validated: the redemption is executed.',
  'demo.journey.J5.step.4.validated': 'Step validated: the redemption is in the history.',
  'demo.journey.J5.adviser.step.1':
    'Your client holds units of 1vest Capital Europe 3, an evergreen fund. From their portfolio, prepare a redemption in units or in amount, then send it to them: they will confirm it with their code.',
  'demo.journey.J5.adviser.step.1.label': 'Adviser: prepare the redemption',
  'demo.journey.J5.adviser.step.2':
    'You are the client. Open the request your adviser prepared, read it, then confirm it with the code received.',
  'demo.journey.J5.adviser.step.2.label': 'Client: confirm the redemption',
  'demo.journey.J5.adviser.step.3':
    'The request is received. In « Redemptions of your guided journey », click « Centralise now »: for a guided journey, the centralisation is brought forward, as a demonstration. Then keep the demonstration NAV proposed, or change it, and execute the redemption.',
  'demo.journey.J5.adviser.step.3.label': 'Middle office: see, centralise, execute',
  'demo.journey.J5.adviser.step.1.validated':
    'Step validated: the redemption is sent to the client.',
  'demo.journey.J5.adviser.step.2.validated': 'Step validated: the redemption request is received.',
  'demo.journey.J5.adviser.step.3.validated': 'Step validated: the redemption is executed.',
  'demo.journey.J5.seen.1': 'A redemption asked on an evergreen fund, in units or in amount.',
  'demo.journey.J5.seen.2':
    'A centralisation brought forward for the demonstration, then the execution at a NAV entered for it.',
  'demo.journey.J5.seen.3': 'The redemption in the client’s operations history.',
  'demo.journey.J6.step.1':
    'You are the file’s client: you are moving abroad. In your profile, open « Edit » on your contact details, choose « I am moving to another country », Luxembourg for instance, then continue.',
  'demo.journey.J6.step.1.label': 'Client: declare the move',
  'demo.journey.J6.step.2':
    'Your update is open. Drop the proof of your new address and check what the automatic reading proposes; certify your tax residence in the new country; confirm each of the other blocks with « Confirm », then send with the code received.',
  'demo.journey.J6.step.2.label': 'Client: new address, tax residence, send',
  'demo.journey.J6.step.3':
    'The update reaches compliance. Open the file, compare before and after, accept the documents, validate the changed blocks, then approve: the risk level and the next review date are computed again.',
  'demo.journey.J6.step.3.label': 'Compliance: validate the changed blocks',
  'demo.journey.J6.step.4':
    'The file is up to date. See it on the client’s page, with the new address, then end the journey.',
  'demo.journey.J6.step.4.label': 'Adviser: see the file up to date',
  'demo.journey.J6.step.1.validated': 'Step validated: the move is declared.',
  'demo.journey.J6.step.2.validated': 'Step validated: the update is sent to compliance.',
  'demo.journey.J6.step.3.validated': 'Step validated: the file is approved again.',
  'demo.journey.J6.step.4.validated': 'Step validated: the file is up to date for the adviser.',
  'demo.journey.J6.seen.1':
    'A change declared by the client, which opens their file’s update by itself.',
  'demo.journey.J6.seen.2':
    'The proof read automatically and the tax residence certified anew, with nothing else typed again.',
  'demo.journey.J6.seen.3': 'The changed blocks validated by compliance, before and after.',
  'demo.journey.J10.step.1':
    'The client’s identity document has expired: their update is open. Find them in « Updates to obtain », then send a reminder.',
  'demo.journey.J10.step.1.label': 'Adviser: remind the client',
  'demo.journey.J10.step.2':
    'The file’s client received the reminder. Open their e-mail in the demonstration mailbox: its link opens the update of their details.',
  'demo.journey.J10.step.2.label': 'Client: open the reminder',
  'demo.journey.J10.step.3':
    'Drop the new document, check what the automatic reading proposes, confirm the rest with « Everything is correct », then send with the code received.',
  'demo.journey.J10.step.3.label': 'Client: drop the new document and send',
  'demo.journey.J10.step.4':
    'The update reaches compliance. Open the file, compare before and after, validate the block, then approve.',
  'demo.journey.J10.step.4.label': 'Compliance: validate the changed block',
  'demo.journey.J10.step.5':
    'The file is up to date. Look at it on the client’s page, then finish the journey.',
  'demo.journey.J10.step.5.label': 'Adviser: see the file up to date',
  'demo.journey.J10.step.1.validated': 'Step validated: the client is reminded.',
  'demo.journey.J10.step.2.validated': 'Step validated: the client’s update is open.',
  'demo.journey.J10.step.3.validated': 'Step validated: the update is sent to compliance.',
  'demo.journey.J10.step.4.validated': 'Step validated: the file is approved again.',
  'demo.journey.J10.step.5.validated': 'Step validated: the file is up to date for the adviser.',
  'demo.journey.J10.seen.1':
    'An expired identity document that opens the file’s update by itself, blocking nothing.',
  'demo.journey.J10.seen.2':
    'The adviser’s reminder, the new document read automatically and « Everything is correct » for the rest.',
  'demo.journey.J10.seen.3': 'The block validated by compliance, before and after.',
}

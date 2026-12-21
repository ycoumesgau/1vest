// The four pages of the footer (« Mentions légales », « Données personnelles », « Accessibilité »,
// « À propos »), opened in a panel and served as public pages. Keys: `legal.<page>.lead` (one
// sentence), `legal.<page>.<n>.t` and `.b` (the nth section's heading and body). The editor's name
// is one key, `legal.publisher`, for the builders to set in the CMS. The pages say first and
// plainly that this is a demonstration, and that 1vest is a fictitious company.
export const LEGAL_PAGES = {
  legal: 7,
  privacy: 11,
  accessibility: 5,
  about: 5,
} as const

export const legalFr = {
  'legal.updated': 'Dernière mise à jour : 14 décembre 2026.',
  'legal.contact': 'demo@1vest.app',
  'legal.publisher':
    'la société Nexcan, société par actions simplifiée à associé unique au capital de 1 000 euros, RCS Romans 131 456 741, dont le siège est au 85 chemin des Maraîchers, 26600 Mercurol-Veaunes, France (TVA intracommunautaire FR51 131 456 741). Directeur de la publication : Yoann Coumes-Gauchet, président',
  'legal.privacy.open': 'Ouvrir la politique de confidentialité dans un nouvel onglet',
  'legal.public.title': 'Politique de confidentialité · Privacy policy',

  'legal.legal.lead':
    'Cette plateforme est une démonstration : 1vest est une société fictive, et rien n’est vendu.',
  'legal.legal.1.t': 'Une démonstration',
  'legal.legal.1.b':
    'Cette plateforme est une démonstration technique de ce que pourrait être un service de souscription à des fonds de capital-investissement. 1vest, ses sociétés de gestion et ses fonds sont inventés pour la démonstration : ils n’existent pas, et toute ressemblance avec une société ou un fonds existants serait fortuite.',
  'legal.legal.2.t': 'Rien n’est vendu',
  'legal.legal.2.b':
    'Aucun ordre, aucun paiement, aucune vérification d’identité ou de conformité n’a de valeur réelle. Aucune somme ne peut être versée, aucune part ne peut être souscrite. Rien de ce qui est affiché ne constitue une offre, une sollicitation, un conseil en investissement ou un document contractuel.',
  'legal.legal.3.t': 'Éditeur et contact',
  'legal.legal.3.b':
    'La démonstration est éditée, à titre non lucratif, par {{publisher}}. Contact : {{contact}}.',
  'legal.legal.4.t': 'Hébergement',
  'legal.legal.4.b':
    'Les applications sont hébergées par Vercel Inc., société de droit américain (440 N Barranca Ave #4133, Covina, CA 91723, États-Unis), dans sa région de Paris. La base de données est hébergée par Supabase Pte. Ltd., société de droit singapourien (65 Chulia Street #38-02/03, OCBC Centre, Singapour 049513), dans sa région de Paris. Les services d’intelligence artificielle, d’e-mail et de visio sont listés dans la page « Données personnelles ».',
  'legal.legal.5.t': 'Données de la démonstration',
  'legal.legal.5.b':
    'Les clients, les conseillers et les équipes que l’on rencontre sont fictifs, comme la société de gestion, ses fonds et les sociétés de leur portefeuille. Les documents des fonds sont des modèles produits par la plateforme. Les chiffres sont un jeu de données de démonstration ; ce qui est saisi pendant une démonstration est marqué « Exemple de démonstration ». Ne vous y fiez pas pour une décision.',
  'legal.legal.6.t': 'Marques et contenus',
  'legal.legal.6.b':
    'Les noms et marques de tiers cités (hébergeurs, prestataires, registres publics) appartiennent à leurs titulaires. Pour demander le retrait d’un nom ou d’un contenu, écrivez à l’adresse de contact ; il est retiré sans délai.',
  'legal.legal.7.t': 'Le statut réglementaire du scénario',
  'legal.legal.7.b':
    'Dans le scénario simulé, la société de gestion mise en scène est 1vest Asset Management, présentée comme une société de gestion de portefeuille agréée par l’Autorité des marchés financiers en qualité de gestionnaire de fonds d’investissement alternatifs au sens de la directive 2011/61/UE, sous le numéro fictif GP-00000. Cette société n’existe pas et ne détient aucun agrément.',

  'legal.privacy.lead':
    'La démonstration ne demande aucune donnée réelle. Seules les coordonnées d’un compte que vous créez vous-même (adresse e-mail, nom, téléphone) sont des données personnelles ; pour supprimer ce compte, voir « Supprimer mon compte » en fin de page.',
  'legal.privacy.1.t': 'En bref',
  'legal.privacy.1.b':
    'Ne saisissez aucune donnée réelle autre que votre adresse e-mail ; le reste doit être fictif : les profils de démonstration suffisent pour tout parcourir. Si vous créez un compte, nous gardons l’adresse e-mail que vous saisissez pour vous envoyer les codes et les messages du parcours. Nous ne vendons aucune donnée, n’affichons aucune publicité et ne mesurons pas votre audience.',
  'legal.privacy.2.t': 'Qui est responsable',
  'legal.privacy.2.b':
    'Le responsable du traitement est l’éditeur de la démonstration, décrit dans les mentions légales. Contact pour toute question ou demande : {{contact}}.',
  'legal.privacy.3.t': 'Les données traitées',
  'legal.privacy.3.b':
    'Avec un profil de démonstration : aucune donnée personnelle, tout est fictif. Avec un compte que vous créez : votre adresse e-mail, le code de vérification qui vous est envoyé, ce que vous saisissez dans les parcours et les pièces que vous déposez. Dans tous les cas : un identifiant de session, la langue choisie, et les journaux techniques de l’hébergeur (dont l’adresse IP, pour la sécurité et la limitation des abus).',
  'legal.privacy.4.t': 'Pourquoi, sur quelle base',
  'legal.privacy.4.b':
    'Pour faire fonctionner la démonstration et vous faire accéder au compte que vous avez demandé (exécution de votre demande), et pour la sécuriser et limiter les abus (intérêt légitime de l’éditeur). Aucune décision automatisée ne produit d’effet sur vous.',
  'legal.privacy.5.t': 'Les e-mails',
  'legal.privacy.5.b':
    'Seuls les comptes que vous créez reçoivent des e-mails, à l’adresse que vous avez saisie, expédiés par Resend depuis demo@1vest.app, dans la limite d’un nombre par jour. Les profils de démonstration n’écrivent qu’à une boîte de démonstration. Un e-mail ne contient jamais de montant, de position ni de pièce jointe. Votre adresse est masquée dans le back-office de la démonstration.',
  'legal.privacy.6.t': 'Les services qui reçoivent des données',
  'legal.privacy.6.b':
    'Vercel (hébergement, Paris), Supabase (base de données, Paris), Resend (envoi des e-mails), Mistral AI (France : dictée vocale, lecture automatique des pièces, assistante en secours, avec une organisation configurée sans conservation des contenus), Google Cloud Vertex AI en région UE (modèle de l’assistante). Si vous lancez l’assistante vidéo, LiveKit, Runway, Deepgram et Cartesia transmettent le son et l’image de la session de cinq minutes. Les vidéos des fonds sont lues par le lecteur de Vimeo. Selon les fournisseurs, des données (journaux, e-mails) peuvent transiter par les États-Unis, avec les garanties prévues par le RGPD.',
  'legal.privacy.7.t': 'Durée de conservation',
  'legal.privacy.7.b':
    'Les données de la démonstration sont conservées le temps de la démonstration. Les profils de démonstration sont remis à zéro à la demande, depuis l’administration de la démonstration ou quand un parcours est rejoué. Un compte que vous avez créé, et ses données, sont supprimés sur demande, comme le dit « Supprimer mon compte », et au plus tard à la fermeture de la démonstration ; le journal d’audit fait exception, comme cette section le précise. Les journaux de l’hébergeur d’applications sont conservés de l’ordre d’une journée.',
  'legal.privacy.8.t': 'Cookies',
  'legal.privacy.8.b':
    'Seuls des cookies nécessaires sont posés : la session, la langue, l’apparence et un repère de visite pour le parcours guidé. Aucun cookie publicitaire ni de mesure d’audience. Le lecteur de Vimeo, quand vous lancez une vidéo, peut en poser.',
  'legal.privacy.9.t': 'L’application mobile',
  'legal.privacy.9.b':
    'L’application iOS et Android ouvre cette même démonstration. Elle reçoit votre adresse e-mail. L’appareil photo ne sert que lorsque vous lancez le scan d’une pièce. Le micro ne sert que pendant une dictée ou un appel vidéo avec l’assistante. L’empreinte ou le visage (Face ID) déverrouille l’application et confirme une signature : la donnée biométrique reste sur votre téléphone et n’est jamais transmise ; seule une clé publique liée à l’appareil est enregistrée. Les notifications sont facultatives et n’utilisent qu’un identifiant technique de l’appareil (Apple, Google), jamais le contenu de vos dossiers. Aucune publicité, aucun suivi entre applications, aucune vente de données.',
  'legal.privacy.10.t': 'Vos droits',
  'legal.privacy.10.b':
    'Vous pouvez demander l’accès à vos données, leur rectification, leur effacement, la limitation ou l’opposition à leur traitement, et leur portabilité, en écrivant à {{contact}}. Vous pouvez aussi saisir la CNIL (cnil.fr). La démonstration ne s’adresse pas aux mineurs.',

  'legal.privacy.11.t': 'Supprimer mon compte',
  'legal.privacy.11.b':
    'Pour supprimer le compte que vous avez créé dans 1vest Démo (site ou application iOS et Android) : dans l’espace investisseurs, ouvrez Profil, puis « Sécurité et préférences », et choisissez « Supprimer mon compte » ; la suppression est faite tout de suite. Vous pouvez aussi écrire à {{contact}} depuis l’adresse e-mail du compte, avec pour objet « Supprimer mon compte » : la suppression est alors faite dans un délai d’un mois au plus. Sont effacés : votre adresse e-mail, vos nom, prénom, téléphone, naissance, adresse et nationalités, ce que vous avez saisi dans les parcours et dans vos messages, les pièces que vous avez déposées et vos échanges avec l’assistante, y compris vos signalements de ses réponses ; vos sessions et appareils enregistrés sont fermés. Une souscription pas encore signée est annulée ; une souscription signée reste dans la démonstration, vidée de vos données, y compris chez le cabinet qui vous suit. Un compte rattaché à une autre entité (une équipe d’investisseur institutionnel, par exemple) se supprime sur demande à la même adresse. Est conservé : le journal d’audit de la démonstration, qui ne peut pas être modifié ; ses entrées restent telles qu’elles ont été écrites (la date et la nature de chaque action, des identifiants techniques et, le cas échéant, ce qui y a été saisi), sans durée fixée à ce jour. Restent aussi, sans votre adresse ni vos nom : la trace des e-mails envoyés (date et modèle), les signatures déjà données et les contrôles de conformité déjà faits. Les journaux techniques des prestataires suivent leur propre durée (de l’ordre d’une journée chez l’hébergeur d’applications). Les profils de démonstration ne sont pas des comptes personnels : ils ne se suppriment pas et sont remis à zéro à la demande, depuis l’administration de la démonstration ou quand un parcours est rejoué.',

  'legal.accessibility.lead':
    'L’objectif est le niveau AA des règles WCAG 2.2. La démonstration n’a pas fait l’objet d’un audit indépendant.',
  'legal.accessibility.1.t': 'Engagement',
  'legal.accessibility.1.b':
    'La démonstration vise le niveau AA des règles pour l’accessibilité des contenus web (WCAG 2.2) et du RGAA. Les écrans sont pensés au clavier, au lecteur d’écran, en grande taille de texte et sur téléphone.',
  'legal.accessibility.2.t': 'État de conformité',
  'legal.accessibility.2.b':
    'Partiellement conforme au RGAA 4.1 : 84 % des critères applicables sont respectés, selon une auto-évaluation du 12 décembre 2026 portant sur 49 pages des trois espaces, dont toutes les étapes d’une souscription. Les corrections des 14 et 15 décembre 2026 (titres des onglets, hiérarchie des titres, textes agrandis, menu replié, champs obligatoires signalés, remplissage automatique, pages des documents, PDF produits par la démonstration balisés, y compris les pièces et documents d’exemple) portent ce taux à 94 %, sans nouvelle évaluation de l’échantillon. Restent non conformes : les vidéos des fonds, faute de transcription, de sous-titres et d’audiodescription vérifiés ; les filtres de liste qui rechargent la page dès un choix, sans prévenir ; un seul moyen de naviguer dans les espaces investisseurs et partenaires. L’évaluation a été faite dans Chromium : la démonstration n’a pas été testée avec un lecteur d’écran ou une loupe, ni dans Firefox ou Safari, ni par un validateur de code. Les documents des fonds publiés par leur gestionnaire, joints ou non à un dossier de rendez-vous, et les PDF produits avant le 14 décembre 2026 peuvent ne pas être balisés. Des tests automatisés (axe) vérifient en outre chaque modification ; aucun audit par un tiers n’a été réalisé.',
  'legal.accessibility.3.t': 'Contenus non accessibles',
  'legal.accessibility.3.b':
    'Les documents PDF des fonds sont des modèles produits par la démonstration. La vidéo de présentation d’un fonds, lue chez son hébergeur, peut n’être ni sous-titrée ni audiodécrite. L’assistante vidéo n’a pas d’équivalent textuel en direct ; l’assistante écrite en est l’alternative.',
  'legal.accessibility.4.t': 'Signaler un défaut',
  'legal.accessibility.4.b':
    'Écrivez à {{contact}} en décrivant la page et la difficulté rencontrée. Une réponse est donnée dès que possible, et le défaut est corrigé si cela se peut.',
  'legal.accessibility.5.t': 'Voies de recours',
  'legal.accessibility.5.b':
    'Si la réponse ne vous satisfait pas, vous pouvez écrire au Défenseur des droits (defenseurdesdroits.fr).',

  'legal.about.lead':
    'Une démonstration : elle montre comment pourrait fonctionner la souscription à des fonds de capital-investissement, avec une société de gestion, des fonds et des clients fictifs.',
  'legal.about.1.t': 'Ce que c’est',
  'legal.about.1.b':
    'Une plateforme de démonstration, sans valeur réelle, qui relie trois espaces sur les mêmes données : celui des investisseurs, celui des conseillers en gestion de patrimoine et le back-office qui contrôle les dossiers. Une application mobile iOS et Android ouvre l’espace investisseur.',
  'legal.about.2.t': 'Ce que ce n’est pas',
  'legal.about.2.b':
    'Ce n’est pas le site d’une société de gestion : 1vest n’existe pas. Rien de ce qui est montré n’est une offre, un conseil ou un service d’investissement.',
  'legal.about.3.t': 'Ce qui est réel, ce qui est simulé',
  'legal.about.3.b':
    'Les règles du métier que la démonstration applique sont réelles : catégories de fonds, étapes d’une souscription, contrôles. La société de gestion, ses fonds, leurs documents, les clients, les conseillers, les ordres, les paiements, les vérifications d’identité et les signatures sont inventés ou simulés.',
  'legal.about.4.t': 'L’assistante',
  'legal.about.4.b':
    'L’assistante répond avec des modèles d’intelligence artificielle. Elle peut se tromper et ne donne aucun conseil en investissement.',
  'legal.about.5.t': 'Nous écrire',
  'legal.about.5.b': 'Pour toute question, ou pour retirer un nom ou un contenu : {{contact}}.',
} as const

export const legalEn = {
  'legal.updated': 'Last updated: 14 December 2026.',
  'legal.contact': 'demo@1vest.app',
  'legal.publisher':
    'the company Nexcan, a single-shareholder simplified joint-stock company (société par actions simplifiée) with share capital of EUR 1,000, RCS Romans 131 456 741, registered office at 85 chemin des Maraîchers, 26600 Mercurol-Veaunes, France (VAT FR51 131 456 741). Publication director: Yoann Coumes-Gauchet, president',
  'legal.privacy.open': 'Open the privacy policy in a new tab',
  'legal.public.title': 'Privacy policy · Politique de confidentialité',

  'legal.legal.lead':
    'This platform is a demonstration: 1vest is a fictitious company, and nothing is sold.',
  'legal.legal.1.t': 'A demonstration',
  'legal.legal.1.b':
    'This platform is a technical demonstration of what a private-equity fund subscription service could look like. 1vest, its management companies and its funds are invented for the demonstration: they do not exist, and any resemblance to an existing company or fund would be coincidental.',
  'legal.legal.2.t': 'Nothing is for sale',
  'legal.legal.2.b':
    'No order, payment, identity or compliance check has any real value. No money can be paid and no unit can be subscribed. Nothing shown is an offer, a solicitation, investment advice or a contractual document.',
  'legal.legal.3.t': 'Publisher and contact',
  'legal.legal.3.b':
    'The demonstration is published on a non-profit basis by {{publisher}}. Contact: {{contact}}.',
  'legal.legal.4.t': 'Hosting',
  'legal.legal.4.b':
    'The applications are hosted by Vercel Inc., a US company (440 N Barranca Ave #4133, Covina, CA 91723, United States), in its Paris region. The database is hosted by Supabase Pte. Ltd., a Singapore company (65 Chulia Street #38-02/03, OCBC Centre, Singapore 049513), in its Paris region. The artificial-intelligence, e-mail and video services are listed on the « Personal data » page.',
  'legal.legal.5.t': 'Demonstration data',
  'legal.legal.5.b':
    'The clients, advisers and teams you meet are fictitious, and so are the management company, its funds and the companies in their portfolios. The funds’ documents are models produced by the platform. The figures are a demonstration data set; what is entered during a demonstration is marked « Demonstration example ». Do not rely on them for a decision.',
  'legal.legal.6.t': 'Trademarks and content',
  'legal.legal.6.b':
    'The third-party names and trademarks cited (hosts, providers, public registers) belong to their owners. To ask for a name or a content to be removed, write to the contact address; it is removed without delay.',
  'legal.legal.7.t': 'The scenario’s regulatory status',
  'legal.legal.7.b':
    'In the simulated scenario, the management company portrayed is 1vest Asset Management, shown as a portfolio management company authorised by the Autorité des marchés financiers as an alternative investment fund manager under Directive 2011/61/EU, under the fictitious number GP-00000. This company does not exist and holds no authorisation.',

  'legal.privacy.lead':
    'The demonstration asks for no real data. Only the contact details of an account you create yourself (e-mail address, name, phone) are personal data; to delete that account, see « Delete my account » at the end of this page.',
  'legal.privacy.1.t': 'In short',
  'legal.privacy.1.b':
    'Do not enter any real data other than your e-mail address; the rest must be fictitious: the demonstration profiles are enough to see everything. If you create an account, we keep the e-mail address you enter to send you the codes and the journey’s messages. We sell no data, show no advertising and do not measure your audience.',
  'legal.privacy.2.t': 'Who is responsible',
  'legal.privacy.2.b':
    'The data controller is the demonstration’s publisher, described in the legal notice. Contact for any question or request: {{contact}}.',
  'legal.privacy.3.t': 'The data processed',
  'legal.privacy.3.b':
    'With a demonstration profile: no personal data, everything is fictitious. With an account you create: your e-mail address, the verification code sent to you, what you enter in the journeys and the documents you upload. In every case: a session identifier, the chosen language, and the hosting provider’s technical logs (including the IP address, for security and abuse limits).',
  'legal.privacy.4.t': 'Why, and on what basis',
  'legal.privacy.4.b':
    'To run the demonstration and give you access to the account you asked for (performance of your request), and to secure it and limit abuse (the publisher’s legitimate interest). No automated decision has any effect on you.',
  'legal.privacy.5.t': 'E-mails',
  'legal.privacy.5.b':
    'Only the accounts you create receive e-mails, at the address you entered, sent by Resend from demo@1vest.app, up to a daily limit. The demonstration profiles write only to a demonstration mailbox. An e-mail never holds an amount, a holding or an attachment. Your address is masked in the demonstration’s back office.',
  'legal.privacy.6.t': 'Services that receive data',
  'legal.privacy.6.b':
    'Vercel (hosting, Paris), Supabase (database, Paris), Resend (e-mail delivery), Mistral AI (France: voice dictation, automatic document reading, fallback assistant, with an organisation set up without content retention), Google Cloud Vertex AI in the EU region (the assistant’s model). If you start the video assistant, LiveKit, Runway, Deepgram and Cartesia carry the sound and image of the five-minute session. Fund videos are played by Vimeo’s player. Depending on the provider, some data (logs, e-mails) may transit through the United States, with the safeguards provided by the GDPR.',
  'legal.privacy.7.t': 'Retention',
  'legal.privacy.7.b':
    'Demonstration data is kept for the length of the demonstration. The demonstration profiles are reset on request, from the demonstration’s administration or when a journey is replayed. An account you created, and its data, are deleted on request, as « Delete my account » says, and at the latest when the demonstration closes; the audit log is the exception that section states. The application host’s logs are kept for about a day.',
  'legal.privacy.8.t': 'Cookies',
  'legal.privacy.8.b':
    'Only necessary cookies are set: the session, the language, the appearance and a visit mark for the guided journey. No advertising or audience-measurement cookie. Vimeo’s player, when you start a video, may set some.',
  'legal.privacy.9.t': 'The mobile app',
  'legal.privacy.9.b':
    'The iOS and Android app opens this same demonstration. It receives your e-mail address. The camera is used only when you start a document scan. The microphone is used only during dictation or a video call with the assistant. Fingerprint or face (Face ID) unlocks the app and confirms a signature: the biometric data stays on your phone and is never transmitted; only a public key tied to the device is stored. Notifications are optional and use only a technical device identifier (Apple, Google), never the content of your files. No advertising, no tracking across apps, no sale of data.',
  'legal.privacy.10.t': 'Your rights',
  'legal.privacy.10.b':
    'You can ask for access to your data, its correction, its erasure, the restriction of or an objection to its processing, and its portability, by writing to {{contact}}. You can also complain to the CNIL (cnil.fr). The demonstration is not meant for minors.',

  'legal.privacy.11.t': 'Delete my account',
  'legal.privacy.11.b':
    'To delete the account you created in 1vest Démo (website or iOS and Android app): in the investor area, open Profile, then « Security and preferences », and choose « Delete my account »; the deletion is done at once. You can also write to {{contact}} from the account’s e-mail address, with the subject « Delete my account »: the deletion is then done within one month at most. Erased: your e-mail address, your names, phone, birth, address and nationalities, what you entered in the journeys and in your messages, the documents you uploaded and your exchanges with the assistant, your reports of its answers included; your sessions and registered devices are closed. A subscription not yet signed is cancelled; a signed subscription stays in the demonstration, emptied of your data, at the firm that follows you too. An account tied to another entity (an institutional investor’s team, for instance) is deleted on request at the same address. Kept: the demonstration’s audit log, which cannot be altered; its entries stay as they were written (the date and nature of each action, technical identifiers and, where it applies, what was entered in them), with no end set to date. Also kept, without your address or names: the record of the e-mails sent (date and template), the signatures already given and the compliance checks already made. The providers’ technical logs follow their own period (about a day at the application host). Demonstration profiles are not personal accounts: they cannot be deleted and are reset on request, from the demonstration’s administration or when a journey is replayed.',

  'legal.accessibility.lead':
    'The target is level AA of the WCAG 2.2 rules. The demonstration has not had an independent audit.',
  'legal.accessibility.1.t': 'Commitment',
  'legal.accessibility.1.b':
    'The demonstration aims at level AA of the web content accessibility rules (WCAG 2.2) and of the French RGAA. Screens are designed for keyboard, screen reader, large text and phones.',
  'legal.accessibility.2.t': 'Conformance status',
  'legal.accessibility.2.b':
    'Partially conformant with RGAA 4.1: 84% of the applicable criteria are met, according to a self-assessment of 12 December 2026 on 49 pages of the three spaces, every step of a subscription among them. The fixes of 14 and 15 December 2026 (tab titles, heading hierarchy, enlarged text, the folded menu, required fields marked, autofill, document pages, the PDFs the demonstration produces tagged, the sample pieces and documents included) bring this rate to 94%, without a new assessment of the sample. Not conformant yet: the fund videos, with no verified transcript, captions or audio description; list filters that reload the page at once on a choice, without warning; a single way to navigate in the investor and partner spaces. The assessment was made in Chromium: the demonstration has not been tested with a screen reader or a magnifier, in Firefox or Safari, or by a markup validator. The funds’ documents published by their manager, attached to a meeting pack or not, and the PDFs produced before 14 December 2026 may not be tagged. Automated tests (axe) also check every change; no third-party audit has been done.',
  'legal.accessibility.3.t': 'Inaccessible content',
  'legal.accessibility.3.b':
    'The funds’ PDF documents are models produced by the demonstration. A fund’s presentation video, played at its host, may have no captions or audio description. The video assistant has no live text equivalent; the written assistant is the alternative.',
  'legal.accessibility.4.t': 'Report a defect',
  'legal.accessibility.4.b':
    'Write to {{contact}} describing the page and the difficulty. An answer is given as soon as possible, and the defect is fixed where it can be.',
  'legal.accessibility.5.t': 'Recourse',
  'legal.accessibility.5.b':
    'If the answer does not satisfy you, you can write to the Défenseur des droits (defenseurdesdroits.fr).',

  'legal.about.lead':
    'A demonstration: it shows how subscribing to private-equity funds could work, with a fictitious management company, fictitious funds and fictitious clients.',
  'legal.about.1.t': 'What it is',
  'legal.about.1.b':
    'A demonstration platform, with no real value, linking three spaces on the same data: the investors’, the wealth advisers’ and the back office that checks each file. An iOS and Android app opens the investor space.',
  'legal.about.2.t': 'What it is not',
  'legal.about.2.b':
    'It is not the website of a management company: 1vest does not exist. Nothing shown here is an offer, advice or an investment service.',
  'legal.about.3.t': 'What is real, what is simulated',
  'legal.about.3.b':
    'The business rules the demonstration applies are real: fund categories, the steps of a subscription, the checks. The management company, its funds, their documents, the clients, advisers, orders, payments, identity checks and signatures are invented or simulated.',
  'legal.about.4.t': 'The assistant',
  'legal.about.4.b':
    'The assistant answers with artificial-intelligence models. It can be wrong and gives no investment advice.',
  'legal.about.5.t': 'Write to us',
  'legal.about.5.b': 'For any question, or to remove a name or a content: {{contact}}.',
} as const

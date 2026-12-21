# Guided journeys: the demonstration layer

- **Version:** 0.4 (draft for review), 8 December 2026. Version 0.4 slows the relay between applications at the product owner's request (4.2), gives X6's sales the funds' list and the subscriptions in place of a fund's page and its NAVs, which their role does not open (3.1), and lists X7 under the adviser, who plays its first step (3.1). Version 0.3 (7 December 2026) corrects the diagram of the relay (4.2: three applications, named « Écosystème applicatif 1vest », the change of device apart) and adds journeys X8 and J10 on keeping the investors' files up to date, after the product owner validated the steps (3, 10). Version 0.2 writes the product owner's answers of 7 December 2026 to open points 1 to 7 (section 10) and what step G1 built (`docs/adr/2026-12-07-guided-journeys.md`); what the build decided without him is marked [P]; and his answer of the same day on the caps in a free visit (open point 11, 6.7). Version 0.1 (7 December 2026), the first: writes what the product owner asked on 5 December 2026 and decided on 6 and 7 December 2026 on how a visitor is guided through the platform, and proposes what that asks of `core`, of the portals and of the design system.
- **Scope:** the catalogue of example journeys, the guide that leads a visitor through one, the pieces of interface that carry it, and the rules that let several visitors play at the same time and come back later. It adds no business function to the three applications. It does change three things inside them, named where they are specified: which rows a shared list shows to which visitor (6.2), the reset of BO-94 (6.5), and what the e-mail log BO-92 says of an e-mail kept for the demonstration mailbox (section 5).
- **Not in this document:** the screens of the applications (the three PRDs), their shared rules (`00-foundations.md`), the drawing of the pieces (design pass D0, section 9).
- **Language rule:** this document is in English. On-screen labels are given in French, the default language of the applications, and exist in English like every text of the interface.
- **Status labels:** [D] decided with the product owner, [P] proposed here, [V] to verify before any real use, as in the foundations. A [D] quotes his words, or names the proposal he accepted and the day he accepted it.

---

## 1. Why a guide

The platform opens on three spaces and twelve demonstration profiles. A visitor who does not know it sees the profiles and not what to do with them: which profile starts what, where a file goes next, what another profession sees of the same file. The seven scenarios of the foundations (1.3) are played today by someone who knows them.

The product owner asked for this on 5 December 2026: « une forme de cartographie de tous ces scénarios qui soient intégrés à l'application », that « n'importe qui » can go and play, with the question « si on veut tester tel scénario, même si quelqu'un a déjà testé, ça fonctionne ? », for an audience that « peut être de n'importe quel service ». What follows answers it. The entry by profession (« Vous êtes… ») and the relay from one application to the next were accepted on 6 December 2026 [D] (proposal H5: « Oui, c'est bien. J'aime beaucoup le fait que les applications se parlent et qu'on peut poursuivre le parcours d'une application à l'autre »). The entry by profession was replaced on 8 December 2026 by a single start, always at step 1, and the profiles no longer list journeys (D0 v138, product owner; DL-01, DL-03) [D].

Three principles hold everything below.

1. **Two layers, kept apart [P].** The product is the three spaces. The demonstration layer is everything that would not exist in production, and one click hides it. No piece of the guide enters the layout of a screen of the product. The form was shown to the product owner on 6 December 2026 and he worked from it on 7 December (his remarks are in section 4); he was not asked to accept this sentence. The exceptions are those of the scope above: the filter of 6.2, the code of 6.5 and the status of a kept e-mail in BO-92.
2. **Guided and free do roughly the same thing [D]** (product owner, 7 December 2026: « en théorie, ça veut dire qu'on peut faire à peu près la même chose entre un parcours guidé et quelque chose qu'on fait seul. […] la différence du guidé, c'est qu'on est vraiment guidé »). A journey opens no business function. What only a journey has [P]: a file born in the state its entry needs, « Remplir avec un exemple », the sample pieces, and the demonstration mailbox, which the free visit gets too [D] (open point 4).
3. **Nothing a visitor made is taken away [D]** (product owner, 6 December 2026: « quelqu'un qui a créé un compte un jour et, le lendemain, il veut retourner voir […] : faut pas qu'il ait tout perdu »; 7 December: « plus un sujet de visibilité pour les gens que de tout supprimer »). Clutter is handled by what is shown, never by deleting or expiring (section 6).

## 2. Vocabulary

| Term (FR / EN) | Meaning |
| --- | --- |
| Parcours / Journey | A named sequence of three to six steps that shows one thing the platform does. The unit of the catalogue [D] (proposal H1, 6 December 2026: « L’unité de guidage est le parcours […] trois à six étapes »; his answer: « OK, faudra que je voie c'est quoi les parcours que tu proposes. »). |
| À explorer / To explore | A journey that only reads, on an existing demonstration profile, and can always be replayed [D] (proposal H2, 6 December 2026: « « à explorer » (lecture, toujours rejouable) et « à jouer » (écrit des données) »; his answer: « OK »). |
| À jouer / To play | A journey that acts and writes data [D] (same). Each start makes a journey file of its own, J8 and J9 excepted (6.6). |
| Dossier de parcours / Journey file | What a start creates: an invented client taken from the reserve of names, in the state the journey needs, and everything later attached to it. |
| Partie / Run | One visitor's play of one journey, from « Commencer » to its end. Code name `journey_run`. |
| Relais / Relay | The passage from one role to the next inside a journey. |
| Marque de visiteur / Visitor mark | A random identifier a browser receives and keeps. |
| Visite libre / Free visit | Using the applications with no journey in progress. |
| Présentateur / Presenter | Whoever shows the platform to a room and holds the reset code. |

## 3. The catalogue

Eighteen example journeys are selected: eight to explore, ten to play. Fourteen can be offered on the screens merged on 7 December 2026 (J6 and J7 wait for their screens); X8 waits for the seed's cases and J10 for its journey file (step G3, section 9); the catalogue offers only the journeys whose screens are all merged [D] (proposal H1, 6 December 2026: « Seuls les parcours réellement construits sont proposés »), so every count shown to a visitor is computed from the journeys offered.

They were chosen from an inventory of the 86 gestures the built screens allow, kept in the project's working document, which is not copied into this repository. The aim of the selection: one journey to explore and one to play for every profession. It is reached for the retail investor, the adviser, the middle office, compliance and sales. It is not yet for three: the institutional investor plays only in J7, the head of firm only in J9 (6.6), and the administrator has no journey to play, since the administrator's gestures change the demonstration for everyone and are left to the presenter.

The product owner asked for the inventory on 6 December 2026 and received it that evening; on 7 December 2026 he kept the sixteen, the steps of each journey to be shown to him before step G3 [D] (open point 3, closed below). The catalogue is data, so a journey is added, renamed or withdrawn without a new screen [P]. On 7 December 2026 (16:10, Paris) he validated the steps as written (« Les étapes de chaque parcours me conviennent ») and asked for a journey on keeping the investors' files up to date [D]; of the two proposed he kept both, X8 and J10 (« Les deux : X8 et J10 », 16:20) [D].

The catalogue says that these are example journeys and that the applications allow much more [D] (product owner, 7 December 2026: « ce sera important qu'on comprenne que c'est des parcours d'exemple, mais qu'en soi, on peut faire beaucoup plus dans les applications si on veut explorer »). Proposed wording [P]: « Quatorze parcours d'exemple. Les applications permettent bien plus. », with the number computed. At the end of each journey, « À essayer librement » lists other gestures of the same profile [P]; it is no longer shown under a profile (D0 v138, DL-03).

The assistant stays a complement, not the frame of the guide [D] (proposal H5, 6 December 2026: « Claire reste un complément (« que puis-je tester ? »), pas l’ossature : elle est plafonnée et moins prévisible pour un public prudent »). It answers « Que puis-je tester ? » with the journeys of the catalogue [P].

Codes: X for a journey to explore, J for a journey to play. The project's working document calls the first E1 to E7; here E1 to E13 are the e-mails of the foundations (section 12).

### 3.1 To explore

| Code | Journey | Scenario | For | Profile | What it shows |
| --- | --- | --- | --- | --- | --- |
| X1 | Mon portefeuille et mes documents | S-D | Retail investor | Camille Vasseur | Six published funds, a position, the look-through to portfolio companies, a report in the reader, the calendar |
| X2 | Interroger Claire | S-D | Everyone | Camille Vasseur, Julien Abadie, Isabelle Kerjean | A question, a generated view with its sources; in the back office, the copilot. The guide does not ask the visitor to pin the view: a pin writes on a shared profile |
| X3 | Mes engagements de LP | none | Institutional investor | Hugues Montclar | Commitments by fund and entity, calls and distributions, the group, the team and its rights |
| X4 | Mon portefeuille de clients | none | Adviser | Julien Abadie | Dashboard, households, a client's page, the firm's agenda, the funds its agreement opens |
| X5 | La rémunération de mon cabinet | none | Head of firm | Nadia Ferrand | Assets that earn a retrocession, the statement of a paid quarter, held lines and their reason |
| X6 | Le back-office d'un coup d'œil | none | Middle office, sales | Sarah Benali, Grégoire Aubertin-Lesueur | The work queue, an investor's page, a fund's page and its net asset values, partner firms; for the sales, who may not open a fund's page (BO-61), the funds' list and the subscriptions in their place (product owner, 8 December 2026, choosing « Liste des fonds et souscriptions » to « Que montre X6 au commercial, qui n'a pas accès à la fiche d'un fonds ? ») [D] |
| X7 | Qui voit quoi, et la trace | none | Adviser, where it starts (Benoît Lormel), then the administrator; listed under « Conseiller » (8 December 2026) [P] | Benoît Lormel (the adviser of the other firm), Camille Rochebrune (administrator) | Another firm sees none of the first firm's clients; the audit log; the e-mail log |
| X8 | Des dossiers toujours à jour | S-E | Compliance | Isabelle Kerjean | The files by review date and by block, an identity document about to end, a file left unanswered and restricted, the screening's nightly pass, the rules compliance sets |

X8 shows « Lancer une campagne » and does not ask the visitor to launch one [P]: a campaign writes on the files every visitor sees, as a pin does in X2.

X2 spends the assistant's daily cap like any question, so it is the one journey to explore that the day's ceiling can close (6.7).

### 3.2 To play

Each start gives the visitor a journey file of their own, J8 and J9 excepted (6.6). It is the means proposed [P] (proposal H3, 6 December 2026: « « Commencer ce parcours » crée un dossier neuf d’un client inventé dans l’état voulu ») for what the product owner asked in answer to it [D]: several people on the same profile who do not step on each other (6.3). A journey has a single start, at step 1 [D] (D0 v138, product owner, 8 December 2026); the relay carries the visitor from one profession to the next. The column « Entries by profession » below is the state of 7 December 2026, before that decision: its entries above step 1 are withdrawn, and the step-1 starts of X2, X6 and J5 became the choices of the journey's detail (« Point de vue », « Commencer côté »).

| Code | Journey | Scenario | Relays | Entries by profession | State on 7 December 2026 |
| --- | --- | --- | --- | --- | --- |
| J1 | Souscrire pour un client existant | S-A | Adviser, client, middle office, compliance, middle office, client | Adviser: start. Client: sign. Middle office: check a signed order, then match the payment and issue the units. Compliance: clear a screening match | Built |
| J2 | Créer un nouveau client | S-B | Adviser, invited client, compliance | Adviser: create and invite. Client: complete the file. Compliance: review a new file | Built |
| J3 | Ouvrir un compte seul | S-B | Client, compliance, middle office | Client: sign up, appropriateness test, subscribe | Built |
| J4 | Être mis en relation avec un cabinet | none | Direct client, sales, firm | Sales: choose the firm. Adviser: accept | Built |
| J5 | Demander un rachat | none | Client or adviser, middle office | Middle office: centralise the redemptions | Built; states still being drawn |
| J6 | Déclarer un déménagement | S-E | Client, adviser, compliance | Compliance: validate the changed blocks | Being built (issue #574): not offered |
| J7 | Souscription institutionnelle | S-C | Sales, LP, compliance, signatories | Compliance: review the ownership graph | Being built (issue #573): not offered |
| J8 | Annoncer et payer une distribution | S-F | Middle office, client, adviser | Middle office: announce | Built; one group at a time, see 6.6 |
| J9 | Rémunérer un cabinet pour un trimestre | S-G | Middle office, head of firm, second look | Middle office: run the quarter | Built; one group at a time, see 6.6 |
| J10 | Renouveler une pièce d'identité expirée | S-E | Adviser, client, compliance | Adviser: remind. Client: drop the new document and send. Compliance: validate the changed block | Built; each part tested, not yet played in one go in a browser |

- J6 stays the update a client declares (a move, a new tax self-certification); J10 is the update the system opens by itself.
- The guide says what the system does for the update of files (the review date by vigilance level, the document flagged before it ends, the reminders, the restriction a person decides) and never that the platform is compliant [P]. The rule it answers is the ongoing due diligence of the anti-money-laundering framework (Code monétaire et financier, articles L561-6 and R561-12; Regulation (EU) 2024/1624, article 26, applicable on 10 July 2027) [V].
- J1 is the main thread: three applications, four professions, one file followed from end to end.
- The steps of each journey, three to six, are written with the journeys as data (step G3), from the scenario checks of the screen inventory (section 6), and were shown to the product owner with the selection, who validated them on 7 December 2026 (open point 3). J1, the thread through the three applications, has eight, as validated [D]; its definition in `core` counts them (`domain/demo/journeys.ts`, step G2).
- The video assistant was merged after the selection was made; it is the first candidate when the inventory is redone [P].
- The mobile application adds two gestures to J1 and J3, the signature with Face ID and the scan of a piece, once its public link exists. The relay to the phone is a QR code [P] (4.2, change of device).
- **The inventory is redone when the lots close [D]** (product owner, 7 December 2026: « Faudra bien se mettre à jour de tout ce qui sera terminé pour inclure tout ce qu'on a à la fin. Y compris l'assistante vidéo et le mobile. »). The selection is then revised with everything built by then.

## 4. The pieces of the layer

Identifiers DL-01 to DL-16 name the pieces of the demonstration layer. They are not counted in the screen inventory. DL-15 sits inside a screen of the product, BO-94.

**The visual code [D]** (product owner, 7 December 2026: « OK pour le code visuel. Après, faut pas que ce soit exactement la même chose que quand on a le bandeau « Changer de profil ». Faut qu'on remarque qu'on est sur un parcours de démo quand même. […] Moi, j'aurais tendance à entourer l'écran d'une bordure qui se voit. Ça peut être la même couleur que le truc de démo »). The layer takes the colour of the banner « Démonstration », and a journey in progress adds a frame of that colour around the whole screen. The kit uses that colour elsewhere in the product, so whether the layer needs a tone of its own is for the design pass to say [P]. Each piece carries the word « Guide » or « Démonstration » [P].

**Three states, told apart at a glance [P].**

| State | What is seen |
| --- | --- |
| Free visit | The banner « Démonstration » with « Changer de profil », as today, plus the way into the journeys and the switch of 6.2 |
| Journey in progress | The frame around the screen; the banner in journey mode; the guide card open |
| Guide hidden | The visitor chose to see the product without the guide: the card, the bubble and the frame are gone. The banner « Démonstration » stays, as on every page (foundations, section 14), and still names the journey; a pill opens the guide again. To show to the product owner with the drawing, since he asked that a journey in progress be noticed |

**The pieces.**

| ID | Piece | Where | What it does |
| --- | --- | --- | --- |
| DL-01 | Catalogue des parcours | The home (1vest.app) | Two doors, « Entrer librement » and « Suivre un parcours guidé » (D0 v138, product owner, 8 December 2026); the journeys in rows, to play then to explore, each with its title, duration, spaces crossed, profile and state (« À découvrir », « En cours », « Terminé »). A journey's detail opens in a panel (list then detail), with a single start: « Commencer », or « Reprendre à l'étape N » and « Recommencer depuis le début », « Recommencer » once done; « Point de vue » (X2, X6) and « Commencer côté » (J5) |
| DL-02 | Vidéo de présentation | The home, then the guide's menu | Section 4.3 |
| DL-03 | Parcours d'un profil | The sign-in pages and « Changer de profil » | The people by space (tabs), and a guide line « Choisir un parcours » that opens DL-01's panel (D0 v138). No journey under a profile, no « À essayer librement » |
| DL-04 | Cadre de parcours | Around the screen | Says, on every page while the guide is shown, that a journey is in progress |
| DL-05 | Bandeau en mode parcours | Top of every page | Name of the journey, « Étape 2 sur 5 », the role played (« Vous jouez Julien Abadie, conseiller »), « Quitter le parcours » |
| DL-06 | Carte du guide | Floating, always in view, folds into a pill | The step's instruction in one sentence, the steps done and to come, « Étape suivante », the way into the demonstration mailbox, the guide's menu |
| DL-07 | Bulle | On the element to act on | One bubble and one halo per step, on the key gesture only |
| DL-08 | « Remplir avec un exemple » | In the guide card, on a form step | Fills the page shown with the invented data of the file's client |
| DL-09 | Relais animé | Between two roles | Section 4.2 |
| DL-10 | Boîte de démonstration | A window opened from the guide card, from a notice « Nouvel e-mail », or, for a signed-in visitor once journeys are offered, from its button before the bell in each portal's top bar (product owner, 15 December 2026; D0 v164) | Section 5 |
| DL-11 | Fin de parcours | The last step | What was just shown, then three follow-ups |
| DL-12 | Carnet de progression | The home and the guide's menu | Section 4.4 |
| DL-13 | « Afficher les dossiers des autres visiteurs » | The guide's menu and the banner's menu in free visit | The switch of the display filter (6.2) |
| DL-14 | « Jouer ce dossier à plusieurs » | The guide card | A link, and its QR code, that lets another browser join the run (6.3) |
| DL-15 | Code du présentateur | BO-94, on the reset and on each checkpoint | Section 6.5 |
| DL-16 | States of a journey's card and of « Commencer » | The catalogue | « Indisponible pour le moment » (section 7); for J8 and J9, « Déjà en cours, reprendre où il en est », then « Déjà joué : à lire jusqu'à la prochaine remise à zéro » [P] (6.6); « Commencer » while the file is prepared, and when it fails; the day's ceiling reached (6.7) |

### 4.1 Rules of the guide

1. **One bubble per step, never field by field [D]** (product owner, 7 December 2026: « Il ne faut pas de visites champ par champ. […] si on doit remplir un formulaire, on ait une bulle qui nous invite à remplir le formulaire »).
2. **« Remplir avec un exemple » fills one page at a time [D]** (product owner, 7 December 2026: « faut bien que ce soit page par page […] faut pas que je saute complètement le formulaire, parce que le but, c'est quand même de montrer les formulaires »). It fills the fields of the page shown and nothing else: it never validates the page, never moves to the next one, never fills a page the visitor has not opened. The visitor may type everything instead.
3. **A step is validated on the state of the file, not on clicks [P].** The guide moves on when the order is signed, whatever path led there. The visitor may wander, explore and come back. **The guide follows the visitor live within one seat [D]** (product owner, 15 December 2026: « il faut que le widget du guide se mette à jour en live, au fur et à mesure des actions qui sont faites aussi dans l'interface »): it moves to the furthest step the file already reached, or to the next step's page the visitor opened, as long as the same profile plays it in the same application; a relay is still only offered (4.2).
4. **The guide never blocks [P].** A journey is left at any moment and resumed from the catalogue. « Étape suivante » never performs a business gesture in the visitor's place.
5. **The guide card stays in view [D]** (one of the four points on the form of the guide the product owner accepted on 7 December 2026: « Je suis OK avec tes propositions »), while the banner scrolls with the page (foundations, section 14). It never covers the element its step points at [P].
6. **Three entries to the journeys [D]** (same four points): the home, the profile picker, the banner.
7. **Steps and progress are shown [D]** (product owner, 7 December 2026: « il faut donner des instructions de guidage, le nombre d'étapes en cours »).
8. **Phone and mobile application [P].** At 390 px the guide card is a bottom sheet that folds. The frame holds inside the safe areas.
9. **Windows and full-screen views [P].** A window and a full-screen view cover the banner (foundations, section 14). The frame and the pill stay visible over them, so that a journey is never lost in the reader of a document.
10. **Accessibility [P].** The frame is decoration and is not announced. The banner in journey mode and the guide card are named regions; the card is not modal and traps no focus; a change of step is announced politely; a bubble is tied to its element, and the halo is never the only sign. Every text exists in French and in English, by key, as rule 1 of the repository asks.

### 4.2 The animated relay

**A change of application must be seen [D]** (product owner, 7 December 2026: « faudra bien qu'on voie qu'on change d'application »). How, he suggested without fixing it: « Ça vaudra peut-être le coup de faire voir une petite animation », « cet effet de flou, un peu en arrière », « le dessin de cet écosystème qu'on a construit, avec le cœur autour et les trois applications », « Je pourrais même réutiliser ce visuel côté vidéo », and, on the change of application and the change of role, « Faut voir comment on traite les deux ». Proposed from those words [P]:

- **Change of application.** The screen steps back and blurs. The diagram appears, named « Écosystème applicatif 1vest » [D] (product owner, 7 December 2026: « J'aimerais bien que l'ensemble, ce soit l'écosystème applicatif 1vest, que ce terme-là ressorte. Il ne faut jamais qu'on pense que c'est réel : c'est toujours une démo », then, on the drawing: « je mettrai juste "Écosystème applicatif 1vest" et non pas "L'écosystème..." »). It shows the core and three applications around it, with no block for the mobile application [D] (same day: « Je pense qu'il vaut mieux garder trois applications, et l'espace investisseur, il y a web, iOS et Android, en gros. », « il ne faut pas qu'il y ait de confusion sur le fait que les autres, ils ont une application mobile »). The investor space names its channels, the web, iOS and Android; the partner space and the back office name the web only [P]. The demonstration's mark is inside the image, since the diagram is reused without the banner [P]. The file leaves one space, crosses the core and reaches the other. The new screen comes forward.
- **Change of device [P].** A relay to the phone is not a change of application: it happens inside the investor space, by a QR code, and nothing crosses the core; the guide names there the two gestures the application adds, the signature with Face ID and the scan of a piece. Drawn in D0 version 122 and shown to the product owner on 7 December 2026; his answer began « OK » and changed the name only.
- **Other applications, not drawn yet [D].** The diagram must let a reader understand that other applications could join the ecosystem, without large tiles of other services (product owner, 7 December 2026: « C'est juste de trouver un moyen subtil de signifier que, voilà, ça reste une démo (et on a fait l'exemple là-dessus), mais qu'après, d'autres applications peuvent s'intégrer à l'écosystème / être développées. », « faut pas qu'on ait des grosses vignettes avec plein d'autres services »). How is open: he frames it with the mapping of the functions the demonstration covers, then design pass D0 draws it.
- **Change of role inside one application.** From the middle office to compliance, both in the back office, nothing moves between spaces. Only the role card turns over: « Sarah Benali, middle office » becomes « Isabelle Kerjean, conformité ».
- Longer than first built, not too long, « Passer » at any time [D] (product owner, 8 December 2026, on the first two seconds: « Ce serait bien de le laisser un poil plus, pour qu'on puisse d'une part voir l'animation et d'autre part avoir le temps de comprendre c'est quoi le schéma et de lire les intitulés vite fait. Il ne faut pas que ça reste trop longtemps à l'écran, ou il faut qu'il y ait un bouton « Passer » »): about four seconds, the diagram on screen about three and a half, about a second for each caption of the file's way and the arrival longest [P], drawn in D0 version 139; « Passer », a click or Escape ends it. A still version when the system asks for reduced motion.
- The diagram is drawn once, as a picture that a presentation video can reuse.
- A relay is offered, never forced: the guide card says who acts next and the visitor starts the relay.

### 4.3 The presentation video

[D] (product owner, 7 December 2026: « une vidéo de présentation accessible », not shown « tant qu'elle n'est pas prête », « que j'aie juste à mettre le lien de la vidéo », suggested to whoever has not seen it and « beaucoup plus discret » once seen).

- On a first visit, a block at the top of the home: title, duration, « Regarder ». Once the video has been seen, the block becomes a discreet link « Revoir la présentation », also in the guide's menu. The block, the link and their labels are proposed [P].
- The video opens in a window over the page, in the player already used for the videos of the funds (foundations, section 14), captions included [P].
- Its address is a setting the product owner fills in without a deployment [P: a field of the CMS]. While it is empty, neither the block nor the link is shown.
- The end of the video leads to the catalogue: « Choisir un parcours » [P].

### 4.4 Progress

The guide makes a visitor want to play more than one journey [D] (product owner, 7 December 2026: « un petit côté gamification pour que les gens aient envie d'aller explorer », « historiser ça », « On peut lui suggérer des parcours pour varier ses expériences, ou elle peut choisir parmi des parcours qu'elle n'a pas déjà faits »). The level below was proposed the same day and accepted [D] (« Non, c'est bien. Je pense que c'est suffisant. »):

- a **carnet de progression**;
- **three collections to complete:** « Les trois espaces », « Tous les métiers », « Le fil rouge complet »;
- **variants presented as challenges;**
- **three follow-ups proposed at the end of a journey;**
- **« Envoyer ce parcours à un collègue »;**
- **no points and no ranking between visitors.**

Their detail is proposed here [P]. In the notebook each journey is « À découvrir », « En cours » or « Terminé ». « Le fil rouge complet » is for whoever played J1 from each of its four entries. The three follow-ups are the same file seen from another profession, a variant, and a journey of a profession not played yet, journeys not done first. A challenge reads like « Et si le payeur n'était pas le souscripteur ? ». « Envoyer ce parcours à un collègue » is a link that opens the catalogue on that journey and carries no data. Added to the proposal: a counter (« 5 parcours sur 14 »), a discreet stamp on a completed collection, the page « Ce que j'ai vu » of the journeys played. [D] The end of a journey opens on a short success badge, drawn once and then still (product owner, 15 December 2026: « ça manque d'une petite animation »; D0 v165); no other reward animation.

Progress is remembered for the browser, by its visitor mark, and survives a reset of the demonstration [P]: the journeys done and the video seen are carried across the reset, as the day's use of the caps already is (`docs/adr/2026-11-29-demo-guards.md`); the runs and their files are not.

## 5. The demonstration mailbox

Visitors cannot read the demo mailbox [D] (product owner, 6 December 2026: « pas d'accès à la boîte de démo, sauf quand c'est moi qui fais la démo »). Two facts of the code then stop a journey: the signature code of a demonstration profile goes to its alias of that mailbox (`apps/core/src/domain/signing/service.ts`), and an invitation never leaves it (`apps/core/src/domain/outbox/outside.ts`).

The remedy is a mailbox inside the demonstration layer [D] (product owner, 6 December 2026: « une sorte de boîte synthétique dans l'application »; then, offered a code shown on the screen and a button that opens the invited person's space: « Je préférerais qu'on montre qu'il y a la boîte mail simulée et qu'on sache qu'on est en train de cliquer sur un mail de la boîte mail, et que ça nous redirige bien sur l'application », « Ça fait plus réel que le code qui s'affiche à côté », « faut quand même rendre le scénario à peu près réaliste et pas juste avoir le code à copier-coller, sans qu'on sache que c'est dans la boîte mail »).

1. **What it shows.** The e-mails raised by the files of the visitor's runs (and, in a free visit, by what the visitor's own requests wrote), as the outbox of `core` wrote them, rendered from the same templates as the e-mails sent. It reads the outbox as the e-mail log BO-92 does. It looks like a mail client: a list by recipient, the message, its links and its code.
2. **Near real time [D]** (same day: « proche du temps réel »). A notice « Nouvel e-mail » appears in the guide card when a step raises one [P]. The top bar's button counts the e-mails not opened yet (« 9+ » from ten); opening the box does not clear it, opening an e-mail does [D] (product owner, 15 December 2026: « voir qu'il y a un nouveau mail qui est arrivé »).
3. **Links [D]** (same day: « Faut faire gaffe aux liens »). A link opens the application it targets, in the right space, on the right screen, and the journey goes on there. A link whose token is spent or expired says so, as the real page does [P].
4. **E-mails of a journey file are not sent [D]** (point 5 of the seven the product owner answered on 7 December 2026: « Oui, c'est une bonne idée »). They are kept for the mailbox and never handed to the sending service, which the demonstration caps at 80 e-mails a day under a plan of 100. The demonstration profiles outside a journey file, and the accounts created by sign-up, keep their real sending (foundations, section 12). The same holds for the notices a run of J8 or J9 raises, though those runs have no journey file (6.6) [P]. The e-mail log BO-92 shows a kept e-mail with a status of its own [P].
5. **The mailbox is the way into the account of a run's client [D]** (his answer above). The visitor opens the invitation, or the notice that an order awaits a signature, follows its link, asks for a sign-in code and reads it in the mailbox. No button signs the visitor in as that client in the e-mail's place. No shortcut is made the second time the same client acts in a journey either [D] (open point 5).
6. **What it never shows [P].** An e-mail of a file outside the visitor's runs; an e-mail of an account created by sign-up; an e-mail of another visitor's run, unless the visitor joined that run (6.3).
7. **J3 has two forms [P].** Played with an example address, the account is born of the run: its e-mails are kept and shown in the mailbox, as point 4 says. Played with the visitor's own address, it is an account created by sign-up and nothing of points 1 to 5 applies: its code and its notices arrive at that address under the existing guards, and the guide tells the visitor to look there.

Verified on 7 December 2026 (open point 9): a message whose code is sealed in the outbox renders outside the delivery path (`composeEmail`), the code unsealed at that read only. In a free visit the mailbox also shows the e-mails the visitor's own requests wrote [D] (open point 4).

## 6. Many visitors, over several days

### 6.1 What the code does today

Read in the code on 5, 6 and 7 December 2026, and tried on the deployed applications by the build session on 7 December 2026 (open point 10): a demonstration profile opens with no code and a host-only cookie, and an order another visitor left at « En attente du client » shows in the adviser's board. Step G1 changes what follows (`docs/adr/2026-12-07-guided-journeys.md`).

- The state is common to every visitor. The reset of BO-94 is global and manual, and erases the accounts created; any visitor can start it by opening the administrator's profile, as any other gesture of the administrator. (Since 15 December 2026 the full reset asks the presenter's code and a soft reset keeps the created accounts, 6.5.)
- The seed's subscriptions are all completed: an order in progress exists only once someone has played it. The seed holds one redemption request in progress.
- The daily caps are counted per account, so the visitors of one shared profile share them (`apps/core/src/domain/demo/caps.ts`).
- Two limits are counted per address of the network: 20 sign-in codes an hour (`apps/core/src/domain/auth/signIn.ts`) and 60 openings of a demonstration profile an hour (`apps/core/src/domain/auth/demo.ts`). Ten people in one room, behind one address, reach both within the hour once every relay opens a profile and every entry into a run client's account asks for a code. Open point 7.

### 6.2 Everyone finds their files, without clutter for the others

[D] (product owner, 7 December 2026, on the proposal quoted here: « Rien n’est plus effacé ni coupé. Chaque navigateur garde une marque de visiteur, et dans les listes et les totaux chacun voit le jeu de données plus ses propres dossiers. Ceux des autres sont masqués par défaut, avec un interrupteur pour les afficher et un lien « Jouer ce dossier à plusieurs ». C’est un filtre d’affichage, pas une règle de droits, donc l’isolation entre cabinets ne bouge pas. » His answer: « Très bien. »)

1. Each browser receives a visitor mark and keeps it. Everything that visitor creates carries it: the files of their runs, the account they created, and what they create in a free visit [P for the free visit].
2. In shared lists and their totals (an adviser's clients, a dashboard, a work queue, the lists of the back office, a calendar), a visitor sees the seed and what carries their own mark. What carries another visitor's mark is hidden by default.
3. The switch « Afficher les dossiers des autres visiteurs » (DL-13) shows it all.
4. **It is a display filter, not an access rule.** The files are invented, and a link to a file always opens it. The isolation between firms and between investors does not change, and no right over the applications' data is read from the mark. One thing does follow the mark, outside the applications: the demonstration mailbox of a run, its sign-in codes included (section 5; open point 7).
5. A list and its total always go through the same filter [P]: a count never disagrees with the rows under it.
6. An export, the register and its chain are never filtered [P].

**A batch goes beyond a display filter (open point 6).** A centralisation of subscriptions or of redemptions takes every row that is ready, whoever made it: the first visitor to centralise would complete a step of everyone else's journey. [D] (product owner, 7 December 2026, accepting the recommendation): a batch acts on what its screen lists, the seed's rows and the visitor's own, unless the switch is on. How the build holds it [P] (decision record of G1): a batch also takes the rows of the visitors who share a run in progress with the visitor (6.3); a redemption run is one per fund, day and visitor, so that each visitor's batch has a run of its own; the cap of a fund's redemptions in a quarter (foundations 6.6) is then read on the requests the visitor sees paid, whichever visitor's run paid them, so the cap agrees with the visitor's screens.

Two limits. A visitor who clears the browser loses the mark: the files still exist and are found again through the switch, and a created account through its e-mail address. The database of the demonstration grows until the next manual reset.

How the mark is kept [P]. The product owner spoke of the browser's local storage (« dans le local storage ou un truc comme ça »). The journeys cross three hosts, and local storage is not shared between hosts, so what is remembered for a mark (runs, progress, the video seen) is kept by `core`, and the mark itself is either a cookie on the parent domain, which amends the accepted rule that cookies are host-only (`docs/adr/2026-11-25-auth-and-access.md`), or a mark handed from host to host in the links of the layer, each host keeping its own cookie. [D] (open point 7, point C): a cookie `iv_visitor` on `1vest.app`, given by the portals. The mark is random and holds nothing of the visitor; `core` ties it to what that browser created, a created account included, so that tie is treated as the account's data is and is erased with it by the reset. Only the progress of 4.4 crosses a reset. The mark serves the filter, the caps, the progress and the mailbox of the visitor's runs, and nothing else: no audience measurement. It needs no consent in the build session's reading, to confirm [V] (open point 8); a sentence tells the visitor of it.

### 6.3 Several people on the same file

- Several visitors play the same journey at the same time on the same profile [D] (product owner, 6 December 2026: « il faut qu'ils puissent être plusieurs sur le même profil à tester un parcours », « Il faut que ça fonctionne et qu'ils se marchent pas dessus »), each on their own file.
- To play one file together, one as the adviser, another as the back office, the guide gives the link « Jouer ce dossier à plusieurs » (DL-14) [D] (in the proposal accepted on 7 December 2026, 6.2). The same link resumes a run on another device, the phone included [P].
- The link is a capability [D] (open point 7, point B): whoever holds it sees that run's file and its mailbox, sign-in codes included. The window that gives it says so. How the build holds it [P] (decision record of G1): while the run is in progress, the visitors who share it see each other's files in their lists and batches, since the rows are marked by the visitor who wrote them, not by their run; once the run ends or is abandoned, each sees their own again.

### 6.4 What a start makes

- **A fresh invented client per start [P]** (3.2). « Commencer » takes a name from the reserve and creates the client in the state the entry needs: an approved file and a position for J1 and J5, a signed order for the entry « Middle office : contrôler un ordre signé », and so on. The state is written by the services of `core`, with its timeline, as a played file would have written it (rule 7 of the repository) [P].
- **The reserve of names [D]** (point 6 of the seven, 7 December 2026: « Ça marche »): people invented in advance and screened against sanction and politically-exposed lists. The reserve is checked as the seed's names were (`apps/core/src/domain/seed/personas.ts`): against those lists and on the web, so that no name is a real person in such a role (rule 9 of the repository) [P]. A second, short list holds the names chosen to resemble a listed name without being it, for the screening match of J1 [P]. When the reserve is used up, a name serves again: two files may bear the same name and are told apart by their reference and their date of birth [P].
- **The address of a run's client [P]** is an alias of the demo mailbox, as the personas' are. The guard on invitations and the masking rule of the back office (foundations, section 12) then stay as they were accepted: the invitation of J2 is allowed, and the address is shown. Its e-mails are kept and not sent (section 5, point 4), so nothing reaches the mailbox itself.
- **Sample pieces [D]** (point 4 of the seven, 7 December 2026: « OK, je suis d'accord »). Where a step asks for a file (suitability report, identity document, proof of address, bank statement), the guide hands one made for the file's client, marked « Exemple de démonstration », so that the automatic reading finds consistent data. A bank statement carries a visibly fictitious IBAN (rule 9) [P].
- **A relay to a demonstration profile opens it [P]**, as the picker does today (foundations, section 12): the guard on sessions opened without a code already covers the personas of the seed. A relay to the run's client leads to the mailbox (section 5, point 5).

### 6.5 The reset

- **Two resets [D]** (product owner, 15 December 2026: « ça mélange la réinitialisation de démo et la réinitialisation des comptes qui ont été créés par des vraies personnes. Je pense qu'il faudrait scinder les deux »). « Remise à zéro de la démo », the soft one, with no code, restores the demonstration's data and keeps the accounts real people created by sign-up at their own address, with what they entered; the house's shared data (funds, NAVs, distributions, remuneration runs) is restored even where such an account used it. « Remise à zéro complète » is the reset below, behind the code. Decision record: `docs/adr/2026-12-15-soft-reset-and-countdown.md`.
- **Announced ten seconds ahead [D]** (same day: « afficher un petit toast […] aux comptes connectés », « on sait qu'il y a x personnes connectées », « on peut, au pire, annuler dans les quelques secondes qui suivent », « Faut pas que ce soit bloquant »). Every reset and checkpoint shows, before it is confirmed, how many people are active (browsers seen in the last five minutes, those in a guided journey, and for the full reset those on a created account), then counts down ten seconds, during which whoever started it may cancel; every open page of the three portals shows the message meanwhile (D0 v159 `DemoReset`, D3 v233 BO-94). The count never blocks. The server runs the reset at the end of the countdown, so leaving the page does not stop it; the request, its cancellation and a failure stay in the history (D3 v233) [P] (decision record below).
- **Where [D]** (same day): in BO-94, and on the « Déjà joué » card of J7, J8 and J9, « Remettre la démo à zéro et rejouer », which then starts the journey at step 1; never on the demonstration's home. A card offers the soft reset only, and only once the journey of the card is played since the last reset [P] (decision record below).
- The full reset stays a manual gesture of the presenter, behind a code [D] (product owner, 7 December 2026: « Je suis d'accord avec ta proposition de mettre un code pour la remise à zéro complète manuelle. Ça évite que quelqu'un supprime les comptes de tout le monde sans faire exprès. »). The proposal he accepted also shows, before it confirms, how many created accounts the reset will erase; the count of journey files is added here [P].
- No reset is scheduled [D] (product owner, 6 December 2026, on a reset every night: « ce serait pas top de supprimer les comptes créés par des visiteurs la veille »).
- The three checkpoints rest on the soft reset before they prepare their state (foundations, section 14), with no code, and show the same counts and the same countdown [D] (product owner, 15 December 2026).
- The code is a secret of the deployment platform, compared on the server, with a limit on attempts [P].
- The code covers the full reset only. The administrator's other gestures (settings, staff users) stay open to any visitor who opens that profile, as today.

### 6.6 J8 and J9 reach data every visitor reads

J8 pays a distribution on a fund, which every holder of that fund receives. J9 issues the statements of a quarter, and the code issues a quarter once, for every firm (`apps/core/src/domain/remuneration/run.ts`: an issued quarter is refused).

- **One group at a time [D]** (product owner, 6 December 2026, asked: « J8 et J9 portent sur un fonds ou un cabinet entier, donc un seul groupe à la fois : le guide dirait « déjà en cours, reprendre où il en est ». Acceptable pour une première version, ou veux-tu un cabinet neuf par visiteur, plus lourd ? » His answer: « Ça me paraît acceptable. »). J8 and J9 have one run each at a time: a visitor who opens the journey while it is in progress joins that run where it stands.
- [D] (open point 1, 7 December 2026): once the run of J9 has issued the quarter, nobody issues it again before the presenter resets. The journey is then offered in reading, on what that run produced (the statement, its lines, the invoice), and its card says so (DL-16).
- J8 follows the rule of J9 [D]: a distribution reaches every holder of the fund, and a position is a sum the filter does not split (decision record of G1, « Limits »).
- J8's example [D] (product owner, 8 December 2026, a decision card: « QP 2020, la distribution reportée »): the example announces again Qorval Patrimoine 2020's distribution put off, on part A, which Camille Vasseur holds, at an amount per unit entered for the demonstration, the distribution announced while a run of J8 is in progress marked « Exemple de démonstration ». Following rule 9 [P] (AGENTS.md): the operations it pays are marked too, wherever they show, and its notice is a sample marked on every page.
- How the build holds the reading [P] (decision record `2026-12-08-group-journeys.md`): « Lire le parcours » opens a run of the visitor's own, on the same pages and on what the group's run produced, each step done on reaching its page, as an exploration's.

### 6.7 Caps

- During a journey, the daily caps are counted per visitor, no longer per shared profile, under a ceiling per day over all visitors that bounds the cost [D] (point 2 of the seven, 7 December 2026, whose proposal reads « compter par visiteur pendant un parcours, sous un plafond global par jour qui borne le coût »: « Oui, je suis d'accord pour compter par visiteur »). In a free visit too [D] (open point 11, a decision card of 7 December 2026, « Compter aussi par visiteur les plafonds en visite libre ? »: « Oui, comme en parcours »).
- Which caps [D] (open point 2): per visitor, uploads 20, readings 30, questions to the assistant 50, meeting packs 10, video sessions 2 (was 3); per day over all visitors, assistant 400, video sessions 6, readings 300, meeting packs 100, uploads 300; the screenings unchanged (100 a day). The names of the reserve are screened once.
- How the build holds it [P] (decision record of G1): a portal's request with a visitor mark, on a profile of the seed, counts per visitor for the five caps that have a ceiling, in a run or a free visit; any other request, and every cap without a ceiling (translations, « Resynchroniser », requests « Être mis en relation »), counts per account, as before, since a cleared browser gets a new mark and a share of its own. An account created by sign-up keeps its count per account and per inbox (foundations, section 12). The ceilings count every use of the day, a free visit's and a created account's included, since they bound the cost; the share of video sessions is 2 for an account too.
- A visitor at a cap sees the existing notice of the limits; when the day's ceiling is reached, the card of the journey says so before « Commencer » (DL-16). The journey goes on wherever it can without the capped function [P].

## 7. A journey must work

- Each journey of the catalogue is an automated test, replayed every day on the deployed applications; a journey whose test fails leaves the catalogue with « Indisponible pour le moment » until it is repaired [D] (point 7 of the seven, 7 December 2026: « OK, oui, c'est bien. Il faut s'assurer que ça fonctionne, effectivement »).
- The test takes the path a visitor takes: the catalogue, the guide, the mailbox, the relays. When it fails, an issue is opened in the repository [P].
- The test plays under a mark of its own, so its files stay out of the visitors' lists. It counts against the day's ceiling, not against a visitor's caps, and takes its names from the reserve like any start [P].
- **J9, and J8 if it follows J9's rule, cannot be replayed every day on the deployed applications** (6.6): the test would use up the single play. Proposed [P], following open point 1 [D]: on the deployed applications their test covers the journey in reading; the play is tested on a fresh database, in the repository's checks.

## 8. What this changes elsewhere

The other documents and the decision records describe the platform as it is built today and stay as they are. Each change below is written into its text by the pull request that builds it (section 9, step G1 unless said otherwise), as the rule of this folder asks; until then this document states it, and where it differs from an accepted decision record, the record binds the code.

| Text | Change |
| --- | --- |
| `00-foundations.md`, section 12 | An e-mail of a journey file is kept for the demonstration mailbox and not sent. The daily caps are counted per visitor on a shared profile. The administrator's profile, opened by anyone, no longer suffices for the reset. |
| `00-foundations.md`, section 14 | The full reset asks for the presenter's code, the soft reset and the checkpoints none (product owner, 15 December 2026); the guided journeys exist beside the scenarios. |
| `30-prd-backoffice.md`, BO-94 and BO-92 | The code and the counts before a reset or a checkpoint. The status of an e-mail kept for the demonstration mailbox. |
| `01-screen-inventory.md`, section 5 | The pieces DL-01 to DL-16 are named, outside the count of screens. |
| `docs/adr/2026-11-29-demo-guards.md` | Caps per account become caps per visitor on a shared profile; what the reset does to them. |
| `docs/adr/2026-11-29-portal-sign-in.md` | The reset behind the presenter's code, where today the administrator opened from the picker holds it. |
| `docs/adr/2026-11-25-auth-and-access.md` | A code is opened by the sender only: the demonstration mailbox opens the code of a run's account for the holder of the run. If the mark is a cookie on the parent domain (6.2): the line on host-only cookies. The limits per address, if open point 7 changes them. |
| `docs/adr/2026-11-26-email-delivery.md`, and the repository's contract (stack table) | A third destination for an e-mail: kept for the demonstration mailbox, where its code is unsealed outside delivery. Rule 9 stays as it is: a kept e-mail goes nowhere. |
| `00-foundations.md`, 6.6 | In the demonstration, the quarter's cap of redemptions is read on the requests the visitor sees paid. |
| The home (DemoHome) | Gains the catalogue, the video block and the progress, above the three spaces (step G2). |
| The design system (D0) | Gains the pieces of section 4 (step G0). |

## 9. Design and build

No screen is coded before it is drawn (closed list of the repository's contract). Issue #823 of the repository owes the design, issue #824 the build. The order [P]:

| Step | Content | Depends on |
| --- | --- | --- |
| G0 | Design pass D0 draws DL-01 to DL-16, at desktop width and at 390 px, in French and English, with their states | This document |
| G1 | `core`: the visitor mark, the run, the display filter, the kept e-mails and the mailbox's read, the caps per visitor, the presenter's code. A decision record first: it touches sign-in, a schema and tenant reads. It draws nothing but DL-15, with the kit's existing classes until G2 copies D0's styles of it. The run's file moves to G3 [P]: it is a client of the reserve of names in the state its journey's entry needs, so it needed the steps the product owner reviewed first (open point 3, closed) | Open points 2 and 4 to 10; G0 for DL-15 |
| G2 | The layer in the kit and in the portals: frame, banner, card, bubble, relay, mailbox; the catalogue, the video and the progress on the home | G0, G1 |
| G3 | The journeys X1 to X8, J1 to J5 and J10 as data, with their steps, the reserve of names, the file each start makes, the sample pieces. For X8 and J10 it depends on what the file-update workstream (issue #574) adds: the seed's cases (invented people: an approved file of a client of the first adviser's firm whose identity document has ended, its update open, reminded once, not restricted; an update in review; a review due within 30 days) and the function that prepares a journey file | G2 |
| G4 | The daily test of each journey | G3 |
| G5 | J6 and J7 when their issues close; J8 and J9 after open point 1; the mobile gestures; the inventory redone | The lots in progress |

## 10. Open points

Point 3 was closed later, on 7 December 2026 (16:10 and 16:20), by his validation of the steps and his choice of X8 and J10 (section 3). Points 1 to 7 were answered by the product owner on 7 December 2026, each as recommended (« Je suis tes recommandations sur les différents points »), point 7 on a decision card of the same day, and point 11 on another [D]. Points 8 to 10 were looked at by the build session of step G1, not by 1vest's compliance or legal teams.

1. **J8 and J9 between two resets [D].** J9 is played to its end once between two resets, then offered in reading, and its daily test on the deployed applications covers the reading only (section 7). J8 follows the same rule: a distribution reaches every holder, and a position is a sum the filter does not split. A firm and its book made for each run would lift the limit; he set it aside for a first version.
2. **The day's ceilings over all visitors [D]**: the values of 6.7, about 31 USD a day at worst.
3. **The selection [D]**: sixteen kept, then eighteen; the steps were validated on 7 December 2026 (« Les étapes de chaque parcours me conviennent »), and X8 and J10 added at his request (3). Closed.
4. **The free visit [D]**: it gets the demonstration mailbox too, which shows the e-mails of what the visitor's own requests wrote (section 5).
5. **A shortcut into the account of a run's client [D]**: none; the mailbox stays the way in, and the session the visitor opened the first time is still there when it has not expired.
6. **A batch acts on what its screen lists [D]** (6.2), with what the build adds there [P].
7. **Sign-in [D]**, the four points as proposed: A, the mailbox opens the codes of a run's accounts to whoever holds the run; B, the link « Jouer ce dossier à plusieurs » is a capability (a 256-bit token, valid until the run ends or the reset); C, the mark is a cookie on `1vest.app`; D, with a mark, 20 codes and 60 profile openings an hour per visitor, the address's limits ten times higher.
8. **Consent for the visitor mark [V].** The build session's reading [P]: exempt (art. 82 of the French data protection act and the CNIL's guidelines on cookies: a service the visitor asks for and a limit of free use, no audience measurement, no third party); a sentence tells the visitor of it (D0 v123). To confirm by a lawyer before any real use.
9. **The sealed code rendered for the mailbox.** Checked in the code and its tests: `composeEmail` renders it outside delivery, the code unsealed at that read only (`apps/core/src/domain/demo/visitors.db.test.ts`).
10. **The findings of 6.1 on the deployed applications.** Tried by the build session on 7 December 2026 (6.1).
11. **The caps in a free visit [D]**: counted per visitor too, under the same ceilings, « comme en parcours » (6.7).

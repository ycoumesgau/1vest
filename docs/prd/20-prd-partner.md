# Partner portal PRD

- **Version:** 1.15, 30 November 2026. Version 1.15 follows foundations 1.32: a direct client's own subscriptions, while she shows them, are read only and marked as made alone, and earn the firm nothing (PAR-21, PAR-52, PAR-53). Version 1.14 (29 November 2026) follows foundations 1.27: a demo persona opens in one click from the picker, with no code (PAR-01). Version 1.13 (29 November 2026) follows foundations 1.19: what leaves the EU with the firm's agenda, clients' names included, is accepted (PAR-27). Version 1.12 (29 November 2026) follows foundations 1.18: the five points of a company subscribing through the firm are accepted (PAR-24). After its review: the tier of the direct debit the back office allows (PAR-31, rule 5, and its field); the company register in the demo (PAR-22, rule 5). It also writes two comments of the product owner of the same day on the design: long lists and the place of birth (PAR-24); and his answer to open point 8: the firm's agenda is received in the adviser's calendar, grouped, with the clients' names (PAR-27). Version 1.11 (28 November 2026) follows foundations 1.17: a direct debit the back office allows above the threshold (PAR-31, rule 5). Version 1.10 (28 November 2026) writes the product owner's choice of 28 November 2026 on the sender's order (PAR-01; brand guide 6.2, issue #87). Version 1.9 (28 November 2026) follows foundations 1.16: a company of a household subscribes through the firm end to end in P1, so it leaves section 8 (PAR-22, rule 5; PAR-31). After its review: « Ajouter une société » is P1 as read from his answer, and the entity steps from PAR-24 are proposed [P]; open point 8 asks whether the firm's agenda gets the calendar feed of foundations section 12. Version 1.8 (28 November 2026) follows foundations 1.15: the form is not signed again when the method changes, accepted with the mandate (PAR-31, rule 5). Version 1.7 (28 November 2026) corrects 1.5 and 1.6 after their review: the grouping by household on the P0 screens is proposed in P1, a client in their own name staying a household of one in P0 (PAR-20, PAR-21, PAR-22, PAR-31; foundations, open point 20); the client comes first in PAR-30, the person reminded is named in PAR-33, the main contact is called when no one can be reminded (PAR-26); a statement groups its lines by client and household (PAR-53); a meeting pack may be for a household, filed for the clients it is for, and a yearly meeting proposes to record its review (PAR-71); the receipt of the attestation lifts the hold (PAR-62); PAR-62 is open point 7; section 8 names the households. Version 1.6 (28 November 2026) follows a comment of the product owner of the same day: the yearly attestation becomes a journey, client by client, built on reviews recorded during the year (PAR-62, new; PAR-21, PAR-60). Version 1.5 (28 November 2026) follows foundations 1.12 and a rule of the product owner of the same day: the client is the person and their household, who may subscribe in their own name and through companies; every screen names the client before the subscriber, and reminders go to the person concerned (principle 10, PAR-20 to PAR-31). Version 1.4 (28 November 2026) follows foundations 1.10 and three answers of the product owner of 28 November 2026: the client changes the payment method in their own space in both directions, a direct debit asks for a mandate the client signs (PAR-31, rule 5; proposed there: the adviser never signs it, nor changes the method after the signature); the schema of the remuneration is confirmed as proposed; who reads « Rémunération perçue sur ce client » had no proposal and is written as a reading to confirm, the firm head only (PAR-21, open point 6). After its review, the lock-up of an evergreen fund gives way to its recommended holding period in the fund list and the meeting pack. Version 1.3 (27 November 2026) corrects version 1.2 after its review: principle 8 keeps its mark; what version 1.2 added to P0 screens is marked P1 (PAR-21, PAR-25, PAR-31, PAR-41); the payment method after the signature follows INV-57 (PAR-31, rule 5); a redemption is prepared in units or by amount (PAR-21); the status of a statement whose invoice is in reads « Facture reçue » (PAR-52); who in the firm reads the remuneration is asked before the code (open point 6). An answer of the product owner of the same day: an invented event of the seed is marked « Exemple de démonstration » (PAR-27). After its second review: a redemption prepared by the adviser waits for the client (PAR-21); « Facture à valider » is the action of an issued statement, not a hold (PAR-52). Version 1.2 (27 November 2026) writes the product owner's decisions of 26 and 27 November 2026: the firm's agenda, with the funds open for a distribution to come, by rule and without AI (PAR-27); the client's figures (PAR-25); direct debit first (PAR-31); a redemption prepared for a client (PAR-21); and the firm's remuneration, on the nine hypotheses of the research note that he accepted on 27 November 2026 (principle 8, PAR-52, PAR-53, PAR-60). Version 1.1 (26 November 2026) writes three answers of the product owner of 26 November 2026 into section 6 (PAR-60, PAR-61): the firm's legal line in the footer of the partner portal, the accent colour adjusted and never dropped, and the space prepared from the firm's site. Version 1.0 (25 November 2026) was read and validated by the product owner on 25 November 2026. The principles, the fields and the three open choices were agreed with the product owner on 25 November 2026.
- **Read first:** `00-foundations.md` (objects, statuses, roles, compliance rules), `01-screen-inventory.md` (screens and IDs) and `10-prd-investor.md`, section 1 (journey rules). This document does not repeat them.
- **Language rule:** the document is in English. On-screen labels are given in French, the default language of the app, with the English label beside them.
- **Status labels:** **[D]** decided with the product owner; **[P]** proposed here; **[V]** to verify with 1vest compliance or legal before any real use.
- **Users:** advisers (conseillers en gestion de patrimoine) and the head of their firm. Web only.

---

## 1. Principles

1. **The adviser works by client and by "what waits on me".** The dashboard and every list answer that question first. [D]
2. **Same building blocks as the investor portal, in adviser mode.** Journey steps, confirm-or-edit cards and the « Points à vérifier » list are the investor components. Every value typed by the adviser is marked « Saisi par le conseiller » and is confirmed by the client (investor PRD, sections 1.2, 1.6 and 1.8). [D]
3. **Never done by the adviser:** the signature, the declarations, the answers on public functions, and the certification of the tax residence. The adviser may type the tax data; the client certifies it. [D]
4. **One client, one firm.** All advisers of a firm see the firm's clients. A client has one referent adviser. [D]
5. **Silence about other firms.** If a person already exists at 1vest through another firm, the portal does not say so. It answers that the client cannot be created here and gives a 1vest contact. A duplicate created this way is merged by the back office. No more than this is built. [D]
6. **The adviser carries suitability.** 1vest keeps the evidence and does not redo the assessment (foundations 8.3). [D]
7. **The assistant prepares, the adviser decides.** It never recommends a product. Anything it prepares for a client is read and validated by the adviser before it leaves the portal. [D]
8. **Remuneration.** The firm sees what it is paid and why: the entry fee of each subscription, and its retrocession statements by period, with what is on hold and what to do about it (PAR-52, PAR-53; model in foundations 4.5). The product owner decided on 26 November 2026 that the remuneration is modelled and has screens, which replaces the decision of 25 November 2026; he accepted the nine hypotheses of the research note on 27 November 2026 (foundations 4.5). [D] The objects and the statuses behind these screens were confirmed as proposed by the product owner on 28 November 2026 (issue 77 of the repository; foundations 4.5 and 6.7); two rights are a reading to confirm (open point 6). [P]
9. **No batch subscriptions** in this version. [D]
10. **The client and their household, not only the subscriber [D]** (product owner, 28 November 2026; foundations 4.6). An adviser follows a household, its clients and their subscribers: a client in their own name or a company of the household. Every list, card, tunnel and statement names the client first and the subscriber beneath it (« Étienne Rouvière », then « via Rouvière Participations SAS, holding »), and a reminder goes to the person in charge of the file, who is named. [P] A tunnel opened for a client keeps the client shown in its header, with the subscriber chosen.

---

## 2. Access and dashboard

### PAR-01 Connexion / Sign-in

As INV-01 and INV-02: e-mail, then a code or a link. Sender name « 1vest · Espace partenaires · Démo » (brand guide 6.2). Demo persona picker: a persona opens in one click, with no code (product owner, 29 November 2026 [D]; foundations, section 12).

### PAR-10 Tableau de bord / Dashboard

No field. Six blocks, in this order.

| Block | Content |
| --- | --- |
| Ce qui attend de vous / What waits on you | Subscriptions to validate, requests from 1vest addressed to the adviser, clients to remind. Each line opens the action. |
| Souscriptions / Pipeline | Count and amount by status; click to filter PAR-30. |
| Clients à mettre à jour / Updates due | Count by deadline; opens PAR-26. |
| Prochaines échéances / Coming up | The next dated events of the firm's clients, with what they will receive and pay this week; opens PAR-27. P1. |
| Encours chez 1vest / Assets | Total and by fund, with the date of the values. |
| Activité récente / Recent activity | What moved since the last visit: file approved, funds received, units issued, new document. |

A firm head sees the firm; an adviser sees their own clients first, with a switch to the firm.

### PAR-11 Notifications

In-app list and e-mail (foundations 12.1). A daily summary by e-mail is an option in PAR-80. No push: the portal is on the web.

---

## 3. Clients

### PAR-20 Clients / Clients

One line per household [P] (principle 10): its name, its clients, the number of subscribers, the file status that needs the most attention, next review date, expected action, total value, referent adviser. Search finds a household, a client or a company by any of its names. Filters: file status, expected action, referent adviser, fund held, kind of subscriber (in their own name, company; with the companies, P1). Tier [P]: in P0 each client in their own name is a household of one, as the list is today; households of several clients and their companies come with P1 (foundations, open point 20).

### PAR-21 Fiche client / Client detail

Opens on the household [P] (principle 10): a block « Personnes » (the clients, the main contact, their contact details) and a block « Souscripteurs » (each subscriber with its file status, its value and the person contacted). The tabs below filter by subscriber; the totals add up the subscribers. Tier as in PAR-20.

Tabs: Synthèse, Portefeuille, Souscriptions, Dossier, Documents, Activité.

- **Synthèse:** what is expected and from whom; total value with its date; file status and next review; the last events.
- Actions: « Nouvelle souscription », « Aider à mettre à jour », « Préparer un rendez-vous » (PAR-71), « Relancer », « Enregistrer une revue annuelle » (P1, PAR-62) [P].
- « Préparer un rachat » on a position of an evergreen fund (P1): the fields of INV-26, in units or by amount, entered by the adviser, since the fund rules send a client who has an adviser through the adviser (foundations 6.6); the client then confirms the request by a code or Face ID; until then it reads « En attente du client ». [P]
- **Synthèse** also gives « Rémunération perçue sur ce client » for the year (P1), which the firm needs for its own yearly statement to the client. It is shown to the firm head only: an adviser who is not the firm head does not see what the firm received on a client (foundations, 4.5, « Who reads what »; the narrowest reading of the product owner's « OK » of 28 November 2026 on issue 77, his to correct). [P]
- **Activité** is the timeline: who did what, on behalf of whom, when.
- **Souscriptions faites seule** (D2 version 124): a former direct client's own subscriptions, only while she shows them, read only, each marked « Souscrite en direct » [D]. They earn the firm nothing [D] and never count in « Rémunération perçue sur ce client » [P] (foundations 4.5). What they count in on the firm's screens, and their tier, are foundations open point 24.

### PAR-22 Nouveau client / New client

| Key | Field (FR / EN) | Type and values | Required |
| --- | --- | --- | --- |
| `client.entry_mode` | Comment voulez-vous créer ce client ? / How to create | Déposer un document existant; saisir; inviter le client à remplir | Yes |
| `client.civility`, `client.last_name`, `client.first_name` | Civilité, nom, prénom | Text | Yes |
| `client.email` | E-mail | Text | Yes |
| `client.mobile_phone` | Téléphone mobile | International format | Yes |
| `client.referent_adviser` | Conseiller référent / Referent adviser | Adviser of the firm; the current user by default | Yes |
| `client.invitation_message` | Message au client | Text; a default text is proposed | With the invitation |

Rules

1. **Upload an existing document:** a form already filled for another fund, or the firm's own client information form. The AI reads it and pre-fills the minimum fields and the client file (PAR-23). The screen states that the document is read to pre-fill only, is not stored, and is deleted automatically.
2. **Invite the client:** the client receives an e-mail (E2) and fills the investor journey alone, without the appropriateness test.
3. Inside the firm, a client with the same e-mail, or the same name and date of birth, is shown instead of creating a second one.
4. Outside the firm: principle 5.
5. [P] A new client is created into a new household or an existing one (foundations 4.6). « Ajouter une société » adds a company to a household from its registration number: its legal representative and officers come from the company register (in the demo, the seed's fictitious companies; a real number shows what the register says, read only, and no company is created from it: foundations, open point 20 (e), accepted on 29 November 2026 [D]), its beneficial owners are declared, and the differences are shown (foundations 8.2). A subscription by a company of the household runs end to end in P1 (product owner, 28 November 2026) [D], so « Ajouter une société » is P1, read from his answer [P]; the adviser runs the entity steps for the company from « Ajouter une société », then from PAR-24 (foundations 4.6) [P]; the grouping by household follows the tier of PAR-20 (foundations, open point 20).

### PAR-23 Vérification du préremplissage / Pre-fill review

Tier P1. The document on one side, the fields read on the other. Each field shows the value, where it was read and a confidence mark; each is accepted, corrected or left empty. Nothing is saved without acceptance. Fields that the document cannot give are listed as « À compléter ».

### PAR-24 Dossier du client / Client file (on behalf)

The steps INV-41 to INV-45 of the investor PRD, with the same fields and rules, plus what only the adviser knows. Long lists are fields with suggestions, and the place of birth asks the country, then the commune with its department (investor PRD 1.14; product owner, 29 November 2026, comments on the design of PAR-24 [D]). For a company of the household (P1, foundations 4.6), the entity steps INV-62 to INV-66 in adviser mode [P], with the same rules: the adviser prepares, the legal representative declares and signs (principle 3); what the legal representative answers and how they are invited follow foundations open point 20 (b, c), accepted on 29 November 2026. Drawn by the partner design pass on 28 November 2026, reached from « Ajouter une société » for a new company (PAR-22, rule 5).

| Key | Field (FR / EN) | Type and values | Required |
| --- | --- | --- | --- |
| `document.source` | Origine de la pièce / Source of the document | Remise en rendez-vous; reçue par e-mail; reçue par courrier; déposée par le client | Yes, per document |
| `document.received_on` | Date de réception | Date | Yes, per document |
| `identity.met_in_person` | J'ai rencontré le client et vu l'original de sa pièce d'identité / I met the client and saw the original identity document | Statement, with the date of the meeting | Yes |
| `file.note_to_compliance` | Note pour 1vest | Text | No |

Rules

1. The in-person statement is what identification by the firm rests on (introduction by a third party, article L. 561-7 of the Monetary and Financial Code). It is made by the adviser personally and timestamped. Without it, the direct-channel identification measures apply to the client. [V]
2. The public-function questions and the tax certification are shown as « À confirmer par le client » and cannot be answered here.
3. The « Points à vérifier » list is shown before sending to the client, so that the adviser fixes what can be fixed.
4. « Envoyer au client » moves the client to the review of the file (INV-48).

### PAR-25 Portefeuille du client / Client portfolio

Read only: positions, value with its date, operations, and the figures the client sees, in the simple or the detailed view (foundations 4.4; « Multiple », the net annual rate and the detailed view are P1); the client's coming events, as in PAR-27 (P1). Look-through to the underlying companies in P1.

### PAR-27 Agenda / Agenda

New, P1 (product owner, 26 and 27 November 2026). No field. The dated events of the firm's clients: capital calls, distributions, assemblies, centralisations of a redemption, updates of a file that fall due.

- Filters: client, fund, kind of event, period, referent adviser. Totals by week and by month of what the clients will receive and will pay.
- Only what 1vest has announced is listed. An event with no amount yet reads « Montant à confirmer » and stays out of the totals. An event the seed invented on a published fund carries the mark « Exemple de démonstration », here and on the dashboard (foundations, section 14; product owner, 27 November 2026).
- **Reinvesting a distribution, by rule and without AI.** From a distribution to come, « Fonds ouverts pour ce montant » lists the funds open to the firm and to this client whose minimum is at or below the amount, in the order of the catalogue. « Nouvelle souscription » starts PAR-31 for that client. It is a filter: the recommendation stays the adviser's, and the suitability attestation applies as for any subscription. The client is shown none of it (investor PRD, 9.2).
- A firm head sees the firm; an adviser sees their own clients first, with a switch to the firm.
- **« Ajouter à mon agenda »** subscribes the adviser's own calendar to the agenda, as INV-27 does for an investor (foundations, section 12). Decided by the product owner on 29 November 2026 [D]: the entries carry the names of the clients, grouped, one entry per date and kind of event and never one per client; the title stays short, with the fund and the number of clients, or the number of funds and of clients; the description lists the events by client and by fund. [P] No amount in the entry; a firm head receives the firm's events, an adviser their own clients'; P1, with PAR-27. What leaves the EU, the clients' names included, was accepted as proposed on 29 November 2026 [D] (foundations, section 12, open point 22).

### PAR-26 Mises à jour à obtenir / Updates due

Tier P1. Columns: client, then the subscriber whose file is due when it is not the client in their own name, what is due (review date, identity document, tax residence), deadline, reminders sent, state of the escalation. « Relancer » names the person it goes to: the client, or for a company its legal representative (foundations 4.6); when no one can be sent a reminder, « Appeler … » names the person to call, with their phone and e-mail, and the platform sends nothing: the legal representative, or the household's main contact when linked to that subscriber (foundations 4.6). [P]

- « Relancer » sends the reminder e-mail, at most once in 48 hours per person reminded, and names the files it is about.
- « Aider le client » opens the confirm-or-edit cards on behalf; the client then confirms the declarative data.
- A client whose new operations are restricted is marked; the restriction is decided by 1vest compliance, never here.

---

## 4. Subscriptions

### PAR-30 Souscriptions / Subscriptions

List or board by status. Columns: client, then the subscriber when it is not the client in their own name (principle 10), fund and share class, amount, status, who is expected to act, age in the status. Filter « Attendu de moi ».

### PAR-31 Nouvelle souscription / New subscription

| Key | Field (FR / EN) | Type and values | Required |
| --- | --- | --- | --- |
| `order.client` | Client | Client of the firm | Yes |
| `order.subscriber` | Souscripteur | The client in their own name (P0), or a company of the household (P1 [D], product owner, 28 November 2026), added by « Ajouter une société » (PAR-22, rule 5) [P] | Yes |
| `order.fund`, `order.share_class` | Fonds et part | Share classes open to the firm and to this client | Yes |
| `order.amount` | Montant investi | Euros; at least the minimum of the share class | Yes |
| `order.entry_fee_rate` | Frais d'entrée | From zero to the cap of the share class | Yes |
| `order.payment_method` | Mode de règlement | Prélèvement SEPA (selected up to the threshold); virement. Above the threshold: virement only, unless the back office allowed the direct debit on this order, which is then selected (P1 [P]) | Yes |
| `order.target_cut_off` | Date de prise en compte visée | From the fund's calendar | No |

Rules

1. Amount, entry fee in euros and total are computed as typed. The concentration alert of the investor PRD (INV-52) is shown to the adviser too.
2. The tax option is not chosen here: it is the client's own choice. The adviser may flag « À discuter avec le client ».
3. After saving, the screen lists what remains and for whom: file to complete, suitability to attest, key information document to open by the client, declarations, signature.
4. A client without an approved file can still have an order prepared; both progress in parallel.
5. The payment method follows INV-52 (foundations, section 9): direct debit first while the total to pay is at or below the threshold, the transfer only above it, unless the back office has allowed the direct debit on this order (foundations, section 9; P1 [P]). After the signature the client changes it in their own space, in both directions (INV-57, shown from the approval): to the transfer with nothing to sign, to the direct debit by signing a mandate (product owner, 28 November 2026; foundations, section 9). [D] Proposed [P]: the change is offered while no money of the order is debited or received; the form is not signed again (accepted on 28 November 2026, issue 82 of the repository [D]); before the signature the client may change the method the adviser prepared (INV-52). The adviser prepares the method and never signs a mandate nor changes the method after the signature, the mandate being the client's own (accepted with issue 82 on 28 November 2026 [D]).
6. (P1) The cost summary shows separately, in euros and in percent, the entry fee and the yearly retrocession the firm will receive, with its base. The client sees the same two lines before signing. The product owner notes that 1vest's subscription forms already state the share passed on to the distributor for each fee; the wording is to check against the current form. [V]

### PAR-32 Attestation d'adéquation / Suitability attestation

| Key | Field (FR / EN) | Type and values | Required |
| --- | --- | --- | --- |
| `suitability.assessed_on` | Date de l'évaluation | Date | Yes |
| `suitability.statement_assessed` | J'ai évalué l'adéquation de cet investissement à la situation du client: connaissances et expérience, situation financière, objectifs | Statement | Yes |
| `suitability.statement_suitable` | Le produit est adapté à ce client | Statement | Yes |
| `suitability.statement_documents` | J'ai remis au client le document d'informations clés et la déclaration d'adéquation | Statement | Yes |
| `suitability.report_file` | Déclaration d'adéquation / Suitability report | File | Yes |
| `suitability.solicitation` | Cette souscription fait-elle suite à un acte de démarchage ? | Yes, no | Yes |

Rules

1. The attestation is the adviser's act: confirmed by a code, timestamped, never done by a colleague on their behalf.
2. The adviser's regulatory status and registration number, from the firm profile, are printed on the attestation.
3. **Order is free.** The adviser attests before or after the client completes. When the adviser has filled everything and attested, the subscription goes straight to « À signer ».
4. The adviser may send the subscription back to the client with a comment instead of attesting.
5. P1: the AI reads the report and checks that it names the same client, fund, amount and date. Differences join the « Points à vérifier » list; they do not block.
6. The solicitation answer feeds the client's declaration group « Conseil reçu » (INV-53).

### PAR-33 Suivi d'une souscription / Subscription tracking

The status timeline with dates and actors, the current owner, the requests, the documents, the payment status.

| Action | Rule |
| --- | --- |
| Relancer le client | At most once in 48 hours per person reminded; the button names the person it reaches, as in PAR-26 (foundations 4.6); the reminder never carries an amount or a fund name. |
| Remplir pour le client | Opens the step in adviser mode; the client confirms. |
| Renvoyer au client avec un message | Returns the subscription to « À compléter ». |
| Répondre à une demande | PAR-34. |
| Annuler | With a reason, until the subscription is approved. After that, through 1vest. |

**Signed paper form.** The adviser uploads a form signed on paper. The AI pre-fills the order from it (P1). The subscription is marked « Signature papier à enregistrer » and a task goes to the middle office, which alone records an offline signature (foundations 7.4).

### PAR-34 Répondre à une demande / Answer a request

As INV-56. The adviser answers a request addressed to them, or answers for the client with a document received outside the app, giving its source and date.

---

## 5. Funds and documents

### PAR-40 Fonds / Funds

For each fund: status, share classes open to the firm, minimum, entry fee cap, next dealing date, lock-up (for an evergreen fund: the recommended holding period), risk indicator. Filter: open to subscription.

### PAR-41 Fiche fonds / Fund page

As INV-31, plus the sales kit (brochure, key information document, tax note) and the practical terms for the adviser: share classes open to the firm, dealing calendar, payment methods. « Nouvelle souscription » starts PAR-31 with the fund chosen. The showcase top of INV-31 and its video block are shown here too (P1).

### PAR-50 Documents / Documents

Two areas: fund documents with the sales kit; client documents, by client, read only (signed forms, transaction confirmations, statements). Every download of a personal document is written to the timeline.

### PAR-51 Documents du cabinet / Firm documents

Tier P2. The distribution agreement in force with its earlier versions, and the statements already issued, filed as documents. The work on a statement is done in PAR-52 and PAR-53 (P1), where a statement is also read and downloaded.

---

## 6. Firm

### PAR-60 Cabinet / Firm

| Key | Field (FR / EN) | Type and values | Editable by |
| --- | --- | --- | --- |
| `firm.legal_name`, `firm.registration_number` | Dénomination, SIREN | From the register | Read only |
| `firm.regulatory_status`, `firm.regulatory_number`, `firm.professional_association` | Statut réglementaire, numéro d'immatriculation, association professionnelle | Text | Firm head |
| `firm.agreement_status` | Convention de distribution | Signed on, valid until | Read only (1vest) |
| `firm.contact` | Adresse, téléphone, site | Text | Firm head |
| `firm.billing_iban`, `firm.vat_regime` | Facturation : compte à créditer, régime de TVA | A change of account is confirmed by a second channel and checked by 1vest before any payment | Firm head |
| `firm.attestation` | Attestation annuelle | The attestations of past years and the one to send, each opening PAR-62; never a number typed (product owner, 28 November 2026) | Firm head |
| `member.email`, `member.name`, `member.role` | Équipe: inviter un conseiller | Conseiller; dirigeant du cabinet | Firm head |

- When an adviser leaves, the firm head reassigns their clients to another referent adviser, one by one or all at once. The departing account is closed; its past actions stay in the timeline under its name.
- The last firm head cannot be removed.
- The firm's legal line (legal name, regulatory status, ORIAS number, professional association) is printed in the footer of every page of the partner portal, under 1vest's line R8, so that a screenshot carries it. It is built from the fields above. [D]

### PAR-62 Attestation annuelle / Yearly attestation

New, P1 [P]. A journey in the journey shell, for the firm head. It answers the product owner's comment of 28 November 2026 on the first design [D]: a count of clients typed in a form is « de la sur-simplification extrême »; one has to remember the number or count the clients; the attestation needs « une vue par client, ou une vue où on peut cocher les clients qui l'ont eu », and a real journey, because it is how the management company proves that the firm does something for its clients, without which management companies are sanctioned.

What it rests on, to verify [V]: the project's research note on remuneration (read on 27 November 2026) cites the AIFM Regulation (EU) 231/2013, article 24, and the AMF decision SAN-2025-09 (the manager must prove that what it pays a distributor improves the service to the client), and gives as an example of such a service the offer of a yearly review of suitability (Delegated Directive (EU) 2017/593, article 11, written for investment firms; the regime of the CIF, Monetary and Financial Code article L. 541-8-1, is not read here). Proposed [P]: the proof is a review offered to each client, done or declined, client by client; the count is computed from it, never typed.

- **The reviews are recorded during the year, not on the day of the attestation.** On PAR-21, « Enregistrer une revue annuelle »: the household or the client, the date, the outcome (« Revue faite », « Revue proposée, refusée par le client », « Revue proposée, sans réponse »), the channel (rendez-vous, visio, téléphone, courrier), and the report as an optional document. A meeting pack validated in PAR-71 proposes to record the review of that meeting. A review is recorded for each client; since advisers advise at the level of the couple (foundations 4.6), « La même revue pour tout le foyer » fills the row of each client present, never of a client who was not. Whether one review of the couple is enough for each spouse is to verify [V].
- **Step 1, « Clients concernés ».** The list is computed from the retrocession lines of the year addressed to the firm (foundations 4.5), holder by holder, grouped by the household of the holder: a client who has moved to another firm during the year stays in the list of the former firm for the part of the year it was paid for, under their name only, which is what the former firm keeps reading (foundations 4.5). For each: the last review of its client and its outcome, or « Aucune revue enregistrée »; a company holder shows the review of the members it counts for (foundations 4.5). A client who left the firm during the year shows the review recorded while a member, or « A quitté le cabinet le … », which closes the line and does not block the step. Filters by outcome and by referent adviser; search. From the list: open the household, record a review on one line, or tick several lines and record the same outcome and date for all of them: the button takes the outcome chosen (« Marquer comme faite le … », « Marquer comme proposée le … »). The step cannot end while a line has no review recorded; the screen says how many remain and lists them.
- **Step 2, « Services rendus ».** What the firm gives its clients, ticked from a short list: the yearly review offered, a periodic report on the holdings, access to a range of funds with tools, other (text). [V]
- **Step 3, « Récapitulatif et signature ».** The computed counts (households and clients concerned, reviews done, proposed and declined, proposed without answer), the list attached, and the statement signed by the firm head with a code. It is sent to 1vest, and its receipt lifts the hold of PAR-52 (hypothesis H5 of the research note); the middle office then reads it (BO-51).
- The attestation of a year is read again in PAR-60, with its list; a correction is a new version, with its reason.
- 1vest may check a sample (BO-51): a request for the report of a review goes to the firm through the request thread (PAR-34).
- The wording of the statement, the list of services and whether 1vest receives the names of the clients or only the counts are to check with compliance [V]; the research note cites a reading that calls a full transmission of every review « maximaliste ». Proposed here, until compliance answers: 1vest receives the counts and the outcome for each of its holders, never a member of a household who is not a holder; the reports of the reviews stay with the firm and are sent only on a sample request.

### PAR-52 Rémunération / Remuneration

New, P1. No field. For the firm head.

- The assets that earn a retrocession, by fund and share class, with the rate of the agreement and the maximum of the fund rules beside it. A client's own direct subscriptions, even shown to the firm, are not among them [D] (foundations 4.5).
- The amount accrued in the current period, and the statements with their status (foundations 6.7 [P]): « Émis », « Facture reçue », « Approuvé », « Payé », « En attente ».
- What is on hold and why, each with its action: « Attestation annuelle à envoyer », « Coordonnées bancaires à confirmer ». On a statement just issued the action is « Facture à valider ».
- An e-mail says that a statement is available; it never holds an amount.

### PAR-53 Relevé de rétrocessions / Retrocession statement

New, P1. One statement: a line by holder and share class (never a client's own direct subscription, even shown to the firm [D], foundations 4.5), grouped by client and household for reading (foundations 4.5, 4.6), with the base, the rate, the days entitled and the amount; the totals; a download as PDF and as a spreadsheet file. « Valider la facture » accepts the invoice 1vest drew up in the firm's name; « Déposer ma facture » is the other way. The VAT line is to verify. [V]

### PAR-61 Personnalisation / Co-branding

| Key | Field (FR / EN) | Type and values | Tier |
| --- | --- | --- | --- |
| `brand.logo` | Logo du cabinet | Vector or image file | P1 |
| `brand.accent` | Couleur d'accent | One colour, never dropped. The band text is white or ink, whichever reads better; the colour is kept when that text reaches 4.5:1 (a light colour keeps its hue and gets navy text). Otherwise only its lightness moves (OKLCH, hue kept), by the smallest step that gives 4.5:1. The adjusted colour is stored with the original beside it. A typed colour that does not fit gets one sentence saying why and the proposed colour; saving without choosing keeps the proposed one. The default navy applies only when the firm has no colour or chooses to go back to it. Reference implementation for the build: `src/firmcolor.py` in `design/passes/D0/generator.tar.gz` (design system guide ColorField) | P1 |
| `brand.website` | Adresse de votre site | Taken from the firm's record. The space is prepared from it without asking: the AI applies the logo and a colour found on the site, adjusted as for `brand.accent` when needed, with one help line saying so and no alert. The firm head can change either at any time, and can ask for the site to be read again | P2 |

Where the firm appears (brand guide, 9.1): beside 1vest's logo in the partner portal and on the documents the adviser shares with a client; as the « Votre conseiller » card in the client's own space. The client's space itself stays 1vest-branded. A preview shows the three places before saving. On the firm head's first sign-in, one discreet line on the home page says the space was prepared from the site, with a link to change it.

### PAR-80 Profil et préférences / Profile and settings

Personal details, contact details shown to clients, security (devices and sessions), language, notification preferences and the daily summary, legal pages, help.

---

## 7. Assistant

### PAR-70 Assistant

Tier P1. The chat of the investor portal, over what this adviser may see: the firm's clients, their positions and files, the funds and their documents. Answers cite their sources and may contain generated views (foundations 11).

Examples: « Quels clients ont un dossier à mettre à jour ce trimestre ? »; « Qui détient VCE 3, et pour quel montant ? »; « Que dit le dernier rapport du fonds sur les cessions ? »; « Prépare mon rendez-vous avec ce client. »

Limits: no recommendation of a product for a client; no answer about a client of another firm; nothing leaves the portal without the adviser's action.

### PAR-71 Dossier de rendez-vous / Meeting pack

Tier P1. New screen (added to the inventory). Opened from the assistant or from the client detail.

The adviser prepares a meeting; the assistant assembles a document; the adviser edits and validates it; the result is a co-branded PDF for the client.

| Key | Field (FR / EN) | Type and values | Required |
| --- | --- | --- | --- |
| `pack.client` | Client | Client of the firm, or the household for a meeting with a couple [P] | Yes |
| `pack.purpose` | Objet du rendez-vous | Point annuel; présentation d'un fonds; mise à jour du dossier; autre (text) | Yes |
| `pack.funds` | Fonds à présenter | Open funds | No |
| `pack.sections` | Contenu / Content | Proposed by the assistant, each ticked or unticked, and ordered by the adviser | Yes |
| `pack.note` | Mot du conseiller / Adviser's note | Text; a draft is proposed | No |
| `pack.validated` | J'ai relu ce document / I have read this document | Statement | Yes, before export |

Sections the assistant can propose, from the closed list of components

| Section | Content | Source |
| --- | --- | --- |
| Votre portefeuille | Value, positions, changes since the last meeting | Positions and values, dated |
| Ce que vous détenez à travers vos fonds | Look-through by sector or by company | Fund holdings, dated, with the examples line of the brand guide |
| Vie de vos fonds | Latest values, distributions, key events of the period | Fund data and reports, cited |
| Fonds présenté | Key facts, risk indicator, lock-up (for an evergreen fund: the recommended holding period), fees, minimum; the key information document attached | Fund data |
| Votre dossier | What is up to date, what is due, what to bring to the meeting | Investor file |
| Prochaines étapes | Open subscriptions and what is expected from the client | Subscriptions |

Rules

1. Figures come only from the tools, with their dates. The assistant writes the short commentary of each section; the adviser can edit every text.
2. No projection of performance and no recommendation is generated. A section about a fund always carries the risk lines of the brand guide (R1, R2, and R5 next to any tax point).
3. **Layout:** 1vest's logo and the firm's logo side by side on the cover, as in the brand guide; the adviser's name, contact details and regulatory status; the client's name; the date; a footer stating that the document was prepared by the adviser with data provided by 1vest, with the help of an AI assistant.
4. Nothing is exported before the adviser ticks the statement. The export is written to the timeline.
5. Two outputs: download the PDF; or « Partager dans l'espace du client », which files it in the client's documents and raises a "new document" notification. For a household, it is filed only in the documents of the members the adviser chooses among those who are the firm's clients in their own name; nothing is chosen beforehand, and the adviser is told that each chosen member reads the whole pack (owner, 2 December 2026; foundations 4.6). [D]
6. Validating a pack whose purpose is « Point annuel » proposes to record the yearly review of that meeting (PAR-62); nothing is recorded without the adviser's acceptance. [P]
7. A pack can be reopened and regenerated with fresh data before the meeting.

---

## 8. Shown but not run

Each is visible as an entry that ends on an explanation and a contact with 1vest.

| Case | Where it appears |
| --- | --- |
| Registration of a new firm and signature of the distribution agreement (PAR-03) | Sign-in page, « Devenir partenaire » |
| Transfer of a client from one firm to another | Client detail, « Changer de cabinet » |
| Batch subscriptions | Subscriptions |

## 9. Later ideas, not in this version

- A mobile app for advisers, to answer a client's request on the go.
- A conversation between the client and the adviser inside the client's journey. The request thread of the foundations is the base it would be built on.

## 10. Open points

| # | Point | For |
| --- | --- | --- |
| 1 | Exact wording of the in-person statement and of the three suitability statements. | 1vest compliance |
| 2 | Whether a meeting pack is a marketing communication that 1vest must review, and which sections are allowed. | 1vest compliance |
| 3 | Content of the sales kit per fund. | Product owner |
| 4 | Remuneration: hypotheses H1 to H9 of the research note on distributor remuneration. | Closed: accepted by the product owner on 27 November 2026 |
| 5 | Wording of the two remuneration lines shown to the client; VAT on a retrocession, and whether its invoice falls under electronic invoicing. | 1vest compliance |
| 6 | Remuneration: the schema and the API contract; whether an adviser who is not the firm head sees what the firm received on a client (PAR-21); what a firm keeps reading after a client has moved to another firm. | The objects, the statuses, the contract and the second approval: confirmed as proposed by the product owner on 28 November 2026 (« OK », issue 77 of the repository). The two rights had no proposal: written as the narrowest reading [P], the firm head only (PAR-21) and a former firm reading the statements addressed to it and nothing else of the client (foundations, 4.5), and asked of him again before the code of these rights |
| 7 | PAR-62, the yearly attestation as a journey built on reviews recorded during the year: proposed [P] from his comment of 28 November 2026, to confirm; its schema `client_review` is asked with foundations open point 20. | Product owner (issue 93 of the repository) |
| 8 | Whether the firm's agenda PAR-27 is also received in the adviser's own calendar by a private address, as the investor's calendar is (foundations, section 12): it would carry clients' names. Decided on 29 November 2026 [D]: yes, grouped, one entry per date and kind, with the clients' names (PAR-27). | Product owner (issue 101 of the repository) |

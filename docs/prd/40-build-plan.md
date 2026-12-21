# Build plan

- **Version:** 0.22, 16 December 2026. Version 0.22: rule 3 of section 1 is detailed by `docs/agents/pull-request-size.md` (the product owner, 16 December 2026): a task that needs several pull requests keeps its session, which opens them in sequence; a session may hold a second open pull request when no file is shared, and prepare its next lot on a new branch while one is queued. Version 0.21, 14 December 2026. Version 0.21: section 2.4 is replaced, for sessions launched from that day, by the grid of `docs/agents/token-economy.md` (the product owner, 14 December 2026); its table stays as the record of the build. Version 0.20, 1 December 2026. Version 0.20 follows foundations 1.37: the demo mailbox only receives, Resend sends from `demo@1vest.app` (section 9). Version 0.18 (29 November 2026) follows foundations 1.27: the demo mailbox sends every e-mail and receives the demo personas', and an account created from scratch receives its code at its own address (section 9); the register is built, before the write-path test sees a raw database client (section 4, issue 125). Version 0.17 (29 November 2026) follows foundations 1.24: the register's design is accepted, and the core track codes it; what stays asked gates the code that depends on it, and its code waits for the fix of issue 125. Version 0.16 (29 November 2026) adds to what the product owner provides the Mistral key of an organisation of his with zero data retention already active, for the dictation (section 9; investor PRD, 9.6). Version 0.15 (29 November 2026) follows foundations 1.21: the direct debit above the threshold is accepted as built in pull request 110 (core track). Version 0.14 (29 November 2026) follows foundations 1.20: the register chained by SHA-256 joins the core track (section 4). Version 0.13 (29 November 2026) follows foundations 1.19: what leaves the EU with the calendar feeds is accepted; the short-lived link of the QR code stays asked (core track). Version 0.12 (29 November 2026) follows foundations 1.18: the table and the route of the calendar feed are accepted, in the core track (section 4); what leaves the EU stays asked. After its review: the D3 row owes the refused and waiting states of the direct debit above the threshold and the defaults of « Validité des pièces », and section 4 gives a track to both additions. After its second review: the core track keeps the gate of open point 22 on the feed; the tier of « Validité des pièces » (D3). It also follows partner open point 8, decided on 29 November 2026: the feed of PAR-27 (section 4). Version 0.11 (28 November 2026) follows foundations 1.17: the direct debit above the threshold joins D3 (2.5). Version 0.10 (28 November 2026) follows foundations 1.16: a company of a household subscribing through an adviser runs end to end in P1, in the institutional track with the partner track (section 4). After its review: the D1 and D2 rows and the institutional track say what was decided and what is proposed, and the estimate names what it does not count. It also follows investor PRD 0.18: the calendar as a tab, and the calendar feed (2.5), owned by the core track for its table and route and by the life of a holding track for its window (section 4). Version 0.9 (28 November 2026) follows foundations 1.15: the direct debit and its mandate are accepted (section 4, core track). Version 0.8 (28 November 2026) corrects 0.7 after its review: the households on the partner screens are the product owner's ask and their tier is open; PAR-62 is a proposal (section 2.5); the counts follow inventory 1.13 (section 2.2); PAR-62 joins the remuneration track, the households the partner track, and the lexicon, the household and the assistant's new states are given their tracks (section 4). Version 0.7 (28 November 2026) adds to the second round of D2 the households and their subscribers on every partner screen, and the yearly attestation as a journey (PAR-62), after the product owner's comments of the same day (section 2.5). Version 0.6 (28 November 2026) follows foundations 1.10: the product owner confirmed the schemas of the life of a holding and of the remuneration on 28 November 2026 (sections 2.5 and 4); the fallback of risk 8 keeps the mark of the example. Version 0.5 (27 November 2026) follows foundations 1.8 and corrects version 0.4 after its review: the second round of the design passes gains the screens it had left out (section 2.5) and says when it is done (2.2); a schema is owned by the core track alone, and the two new tracks ask it (section 4); the IBAN dedicated to a subscription and the reading before signing enter the P0 work of the core track (product owner, 27 November 2026); one risk more, closed the same day (section 10); after its second review, the isolation matrix in the core track's "done when" and the tier of the payments to send. Version 0.4 (27 November 2026) follows the product owner's decisions of 26 and 27 November 2026, written in foundations 1.6 and inventory 1.6: 135 screens instead of 128, seven scenarios instead of five, a second round of the design passes (section 2.5), two new tracks and the direct debit in the P0 payment screens (section 4), two more days in the estimate (section 8), three more risks (section 10). Nothing is removed from the scope. Version 0.3 (25 November 2026) replaces the model table of section 2.4 by a study of Anthropic's documentation (`build/modeles-claude.md`), agreed with the product owner. Version 0.2: The seven points of the proposal were agreed with the product owner on 25 November 2026. Version 0.2 records his answers of the evening: the design passes are launched by the coordinator inside the project, in Fable 5.2; the code is written with Opus 5.5 by default (section 2.4); e-mails go through the demo mailbox, with labels (section 9).
- **Read first:** `00-foundations.md`, `01-screen-inventory.md`, the three PRDs, `marque/onevest-brand-guide.md`.
- **Aim:** the version defined in the PRDs, complete and of good quality (P0 and P1), reached as fast as possible. Speed comes from parallel work and from never waiting, not from cutting scope.
- **Status labels:** **[D]** decided; **[P]** proposed; **[V]** to verify.

---

## 1. Rules of the build [D]

1. **Design before code.** No screen is coded before its prototype exists (validated method of 25 November).
2. **One serial lot, then parallel tracks.** Lot 0 freezes what every track depends on: the schema, the API, the rights, the kit.
3. **One task, one session, one branch, one pull request.** Each session works in its own clone; conflicts are resolved at merge.
4. **Each track owns its folder.** The schema and the API change only through the core track, at the request of the others. No file that every session appends to.
5. **The same check in the session and in CI:** a fast level before every push, a full level before every pull request. The seven scenarios are automated tests, replayed at every merge.
6. **Nobody waits.** A session that finishes says so at once to the coordinator and to the sessions that depend on it, and the next one starts (section 7).

---

## 2. Design passes

### 2.1 How they are run

- **Inside the project** [D]. The project's sessions can create a design canvas (the "Design" artifact type) and the account lists the "1vest" design system. Each pass is one thread of the project, started by the coordinator with the brief of the pass, which builds the artboards and posts the link. This was checked on 25 November 2026 (the type and the design system are listed); no canvas was created yet, so the first pass is also the test.
- The same check returned a notice that the standalone design tool closes on 14 December 2026 and that design now lives in the project's own tool. This is one more reason to run the passes here.
- **No motion type is offered to this account.** The seven types listed are data, design, design system, docs, sheets, slides and whiteboard. Animations are therefore handled as in 2.3.
- **The brief of each pass** is `design/passes/<pass>/prompt.md`. The coordinator passes it when it starts the thread. No pack for a launch by hand is kept: the product owner judged it unnecessary once the passes run in the project.

### 2.2 The four passes

| Pass | Depends on | Size and difficulty | Model and effort [P] | Produces | Done when |
| --- | --- | --- | --- | --- | --- |
| **D0 Design system complements** | Nothing | 32 business components (inventory 5.2 since version 1.13; 29 after the second round, 23 before it), the motion settings (durations, easings), the slot for action illustrations, in the three themes. Medium size; everything else depends on it | Fable 5.2, high [D] | The components added to the "1vest" design system, each with its states | Every component of inventory 5.2 exists with its states and passes the contrast check |
| **D1 Investor and mobile** | D0 | The largest: 66 screens in the first round (67 since inventory 1.12). About ten layouts, three journeys (investor file, subscription, institutional file), the ownership graph, the assistant with generated views, phone width for every journey step, six native screens. The difficult points: confirm-or-edit cards, « Points à vérifier », what the adviser entered and what remains the client's | Fable 5.2, high [D] | 36 artboards at desktop width and 15 at 390 px | Every layout is drawn, and scenarios S-A (client side), S-B, S-C (LP side), S-D and S-E can be followed screen by screen |
| **D2 Partner** | D0; reuses the journey components of D1 | 28 screens in the first round (29 since inventory 1.11), seven layouts. Mostly reuse. The difficult points: the dashboard « ce qui attend de vous », entry on behalf, the meeting pack and co-branding | Opus 5.5, high [D] | 16 artboards | S-A and S-B (adviser side) can be followed screen by screen |
| **D3 Back office** | D0 | 41 screens, eight layouts, dense. The difficult points: the review layout (document beside fields), the check list and the two gates, the validation of the graph, the tree of rights, the steering screen | Fable 5.2, high [D] | 22 artboards | S-A, S-B, S-C and S-E (staff side) can be followed screen by screen |

- D1, D2 and D3 start together as soon as D0 is done. D2 takes the journey components as D0 defined them and aligns with D1 at the end.
- **What each pass receives:** the foundations, the inventory, its PRD, the brand guide, the design system, and its list of artboards. Invented data only: no real person, a visibly fictitious IBAN.
- **Not drawn one by one:** the 137 screens (inventory 1.13). A screen that is a variant of a drawn layout is specified at build time from its PRD section.
- The counts of artboards in the table are those of the first round (25 November 2026); the second round adds the artboards of section 2.5. It is done when S-F can be followed screen by screen in D1, D2 and D3, and S-G in D2 and D3.
- The list of artboards of each pass is in its brief, `design/passes/<pass>/prompt.md`. The prompts for the illustrations are in `design/illustrations/recraft-prompts.md`.
- Models of the passes, agreed with the product owner on 25 November 2026 after the study of 2.4: Fable 5.2 at high for D0, D1 and D3; Opus 5.5 at high for D2, which mostly reuses D1.

### 2.3 Illustrations and animation [P]

- **Tool to confirm.** A separate thread of the project checks what the image tool can do today, vector animation included, and proposes another tool if needed. What follows is the working assumption until it reports.
- **Illustrations:** one text file of prompts for the image tool chosen by the product owner (Recraft): a style prompt, then one prompt per object of the table of action illustrations (inventory 5.3). The style is fixed on three objects first: identity card, signature, folder being checked. The product owner generates the images; nothing in the project can call that tool.
- **Animation:** done in code by the illustration track, from vector files whose parts are separate (the card and its lines, the pen and the signature). The three states (idle, in progress, resolved) are movements of these parts, with the motion settings of D0. [V] Whether the image tool exports vector files with separable parts is to be checked on the first three; if not, the parts are redrawn by hand in the track.
- Interface motion (kind A of the catalogue) needs no asset: it is code in the kit.

### 2.4 Which model for which session [D]

Replaced on 14 December 2026, for every session launched from that day, by the grid of `docs/agents/token-economy.md` (the product owner's decision of the same day). The table below records how the build's sessions were launched.

The product owner's rule of 25 November 2026: the whole project cannot be done with Fable 5.2; the code is written with Opus 5.5, and each use of Fable is a choice with a written reason. This table comes from a study of Anthropic's documentation, `build/modeles-claude.md`, which gives the sources, the quota rules and what is not documented, and was agreed with the product owner the same day. Anthropic's own rule matches: start with Opus 5.5, move to Fable when Opus at higher effort falls short.

| Session | Model, effort | Why |
| --- | --- | --- |
| D0 | Fable 5.2, high | Everything depends on it |
| D1 investor and mobile | Fable 5.2, high | Largest and most inventive pass. Not xhigh: Anthropic reserves it for gains that were measured, and it spends the Fable quota faster |
| D2 partner | Opus 5.5, high | Mostly reuse of D1; the artboards that fail review are redone on Fable |
| D3 back office | Fable 5.2, high | Dense layouts with nothing to reuse; ambiguous problems are Fable's documented use |
| Lot 0 | Opus 5.5, high | Long work in a real repository is Opus's measured strength; high because edge cases are likely |
| Review of the schema and the rights, end of lot 0 | Fable 5.2, high, fresh context | The one place where an error is paid by every track; a short session, read by a model other than the author's |
| Tracks: core, investor, back office, AI, institutional | Opus 5.5, high | Rights, statuses, server-side tools: edge cases are likely |
| Tracks: partner, mobile, Salesforce, avatar, illustrations and motion | Opus 5.5, medium | Clear scope; raised to high if the session stops early or skips checks |
| Import of fund data from the PDFs; review of captures | Opus 5.5, medium | Figures and screenshots: Opus 5.5 is documented as accurate on both |
| Text keys, translations, seed fill-in, captures | Sonnet 5.5, medium | Checked by tests and diffs; not low, where it may skip the check |
| Subagents that search or read | Sonnet 5.5 or Haiku 5.5, low | Keeps Fable and Opus quota for the work itself |

- **Every session is started with its model and its effort stated explicitly** [D]. A session started without them tends to take the model and effort of the last session launched, which is not reliable (product owner, 25 November 2026). The coordinator set both at launch, from this table until 14 December 2026, and from the grid of `docs/agents/token-economy.md` since, and says them in the launch message.
- **Fable's default effort in Claude Code is medium, not high**, and at medium it more often stops before the work is done: one more reason for the rule above.
- **Subagents inherit the session's model.** A Fable session must give its subagents a cheaper model, or they spend the Fable quota.
- **Quota.** On Max or Ultra, Fable may use at most half of the weekly limit, which the Opus sessions share. Four Fable sessions (D0, D1, D3, review) is the budget of this plan.
- No level here was measured on this build; each row says when to raise it.

### 2.5 Second round, after the decisions of 26 and 27 November 2026 [D], with the additions of 28 November 2026 (marked)

The four passes were delivered before these decisions. Each one receives the list below as an addition to its brief and draws it on the current design system. The rule of section 1 holds: none of these screens is coded before it is drawn.

| Pass | To draw or redraw | Tier |
| --- | --- | --- |
| **D0** | The event row, with its mark « Exemple de démonstration », and the block « Prochaines échéances »; the performance figure with its view switch (simple, detailed, complete) and its « à date » mark; the video block (poster, title, player on click); the card « Votre contact 1vest »; the run layout and the statement of the remuneration screens; since 28 November 2026 [P]: the help of a term with the lexicon panel, the assistant companion with the states of the dictation, the in-app notice (inventory 5.2) | P1 |
| **D1** | INV-27 calendar; INV-25 detail of an event; INV-26 redemption request; INV-24 the LP team's Portefeuille (formerly « Engagements ») and INV-70 with the complete figures and the spreadsheet export; the top of INV-31 as a showcase with the video block; the blocks « Prochaines échéances » and « Votre contact 1vest » on INV-10; the simple and detailed figures of INV-20 and INV-21; the direct debit in INV-52 and INV-57, and in INV-57 the list of the payments of an order; the two lines of what the adviser's firm receives in the summary of INV-54; « Demander un rachat » and « Transférer des parts » on INV-21; the card « Votre contact 1vest » in the help of the tunnel INV-60 to INV-68; INV-28 consultation and weighted vote (P2, drawn now by the product owner's decision of 27 November 2026, built last); since 28 November 2026: the calendar as a tab of Portefeuille or of Engagements, INV-29 as a tab of Engagements, and « Ajouter à mon agenda » as a subscription (product owner's decisions of 28 November 2026 [D]; what INV-29 holds is [P]), the lexicon panel, the assistant that follows the user, the dictation and the in-app notice [P] | P1, INV-52 and INV-57 P0 |
| **D2** | PAR-27 agenda with « Fonds ouverts pour ce montant »; the block « Prochaines échéances » on PAR-10; the figures and coming events of PAR-25; the payment method in PAR-31 and its cost summary with the two remuneration lines; « Préparer un rachat » and « Rémunération perçue sur ce client » in PAR-21; the video block of PAR-41; PAR-52, PAR-53, and the billing account of PAR-60; the households, clients and subscribers on every partner screen (product owner, 28 November 2026; the tier of the grouping by household is foundations open point 20); the subscription by a company of a household through the adviser, from « Ajouter une société » (PAR-22) and PAR-24 with the entity steps in adviser mode to the signature of its legal representative (P1, product owner, 28 November 2026; the steps [P], foundations 4.6); and the yearly attestation journey PAR-62, client by client (proposed [P] from his comment of the same day) | P1, PAR-31 P0 |
| **D3** | BO-82 fund events; BO-83 redemptions; the direct debit and the payments to send in BO-80; the graph view of BO-31 and BO-32; the video, the redemption terms and the distribution rule of each class in BO-61; the two tabs « Convention et taux » and « Rémunération » of BO-51; the contact 1vest of BO-32; the words on the activity in BO-63; the resolutions of an assembly and the weighted result of the votes in BO-82 (P2, drawn now); the two rows of BO-12; the page « Documentation de l'API » in BO-93; the parameter families of BO-94; BO-84 and BO-85; since 28 November 2026, « Demander un prélèvement au-dessus du seuil » in BO-21 and its decision in BO-40 (product owner, 28 November 2026; their screens [P]), whose refused and waiting states are still owed; the automatic reading in BO-41 and « Validité des pièces » in BO-94, whose defaults are redrawn as BO-94 writes them, since the drawing of 28 November 2026 shows « 1 an » for the tax notice [P] | P1; the direct debit in BO-80 and the durations of « Validité des pièces » in BO-94 P0 |

- The remuneration screens are drawn from foundations 4.5 and 6.7. The product owner accepted the nine hypotheses on 27 November 2026; the objects and the statuses behind the screens were confirmed as proposed on 28 November 2026 (issue 77 of the repository); two rights stay to confirm before their code (foundations 4.5).
- The reading of the documents before signing is already drawn (design system version 38, D1 canvas version 117), and INV-57 is already drawn with an IBAN dedicated to the subscription: the product owner's answers of 27 November 2026 change no drawing.
- The poster of the presentation video is an image of ours, generated with the image tool and drawn as the presentation of the fund; the video itself stays on its host and is loaded on click (investor PRD, INV-31).

---

## 3. Lot 0, serial, one session

| Item | Content |
| --- | --- |
| Repository | Created by the product owner; set up with his `/setup:kickoff` command, and every structural choice made with `/setup:playbook`; monorepo with `core`, `investor`, `partner`, `backoffice`, and `mobile` outside the workspace |
| Deployment | The four web apps deployed empty, with the demo banner |
| Schema | Every object of the foundations, all tiers included, with migrations |
| Seed | The seed's fund data (funds, share classes, NAVs, documents), personas, five staff users; idempotent; reset and three checkpoints |
| Access | Sign-in by e-mail code; rights enforced on the server from grants, memberships and staff roles |
| API | Subscriptions, files, requests, payments, documents; status machine with one owner per status; timeline; outbox |
| Kit | Tokens and components of D0, a gallery where each one renders, text keys in French and English |
| Checks | The fast and full commands; CI with one required check |

**Done when** scenario S-A passes from end to end as an automated test through the API, with no screen, and the four apps are deployed.

---

## 4. Tracks, in parallel after lot 0

| Track | Tier | Depends on | Owns | Done when |
| --- | --- | --- | --- | --- |
| Core | All | Lot 0 | Schema, API, seed, rights. Since foundations 1.6: the objects `fund_event`, `event_entitlement` and `redemption_request`, the clearing date of a debit and the new subjects of a payment (its direction exists since lot 0), the redemption terms and the video of a fund, each as a new migration with its services, its schema confirmed by the product owner on 28 November 2026 (issue 74 of the repository; what stays open is in foundations, open points 12, 18 and 19; the mandate of a direct debit, accepted the same day, is issue 82); the seed of fund events, with dates relative to the reset. Since foundations 1.8, in P0: the IBAN dedicated to a subscription and the record of each reading before signing; and the published words on the activity of a holding. Every schema is the core track's: the objects of the remuneration too, confirmed the same day (issue 77 of the repository); the register chained by SHA-256 (foundations 8.5; product owner, 29 November 2026), its design accepted the same day, coded by the core track with its decision record and merged on 29 November 2026 (pull request 155; issue 122 closed); what stays asked is answered by the product owner before the code that depends on it (issues 152 and 161), erasure before any real use; it merged before the write-path test sees a raw database client, which was to come first, since that test is what keeps a script from emptying the chain, and stays owed (open point 23; issue 125) [P]; the table and the route of the calendar feed of INV-27, accepted on 29 November 2026; what leaves the EU was accepted the same night, and the short-lived link of the QR code is asked before its code (foundations, open point 22; issue 101) | Every request of the other tracks is merged; the seven scenario tests pass; each new table bound to a holder or to a firm is in the isolation matrix; with the calendar feed, the decisions on security and on hosting and AGENTS.md, section 3, amended (foundations, section 12) |
| Investor | P0 | Lot 0, D1 | `investor` | S-A (client side) and S-D without the assistant, on the deployed app. The payment step offers the direct debit by default up to the threshold (foundations, section 9) |
| Partner | P0 | Lot 0, D2 | `partner` | S-A (adviser side) on the deployed app, with the households at the tier the product owner gives (foundations, open point 20) |
| Back office | P0 | Lot 0, D3 | `backoffice` | S-A (staff side): check, review, screening, payment (transfer and simulated direct debit), centralisation |
| AI | P1 | Lot 0 | Assistant, generated views, document reading, consistency check, copilot, model bench of 15 questions | S-D with the assistant; a form read to pre-fill; the bench result written |
| Mobile | P1 | Investor track at its first milestone | `mobile` | Lock, scan, signature confirmation, push, photo from the phone; a build on TestFlight |
| Institutional | P1 | Investor and back-office tracks at their first milestone; for the adviser mode, the partner track at its first milestone, the household schema of the core track and the answers to foundations open point 20 (issue 93) | Institutional mode and its back-office screens; a company of a household subscribing through an adviser end to end, with the company file of the institutional journey (product owner, 28 November 2026), through the entity steps in adviser mode (foundations 4.6 [P]), with the partner track | S-C on the deployed apps; a holding of the seed's household subscribed through the adviser end to end |
| Salesforce | P1 | Lot 0 | The connector | An opportunity starts a subscription; the status goes back |
| Avatar | P1 | AI track | The video session | A session with the same tools as the chat |
| Illustrations and motion | P0 for kind A, P1 for the rest | D0, the three style illustrations | The illustration components | The actions of the table play their three states |
| Life of a holding | P1 | The three P0 tracks at their first milestone; the second round of D1, D2 and D3 (section 2.5) | The screens of fund events and of the calendars on the three sides, of redemptions on the evergreen fund, of the performance figures with their three views and the export, of outgoing payments, and the windows of the calendar feeds (INV-27, PAR-27). It asks the core track for their schema and services | S-F on the deployed apps; a redemption request centralised and executed; the figures of a position equal to those of the worked example of foundations 4.4 |
| Remuneration of adviser firms | P1 | The partner and back-office tracks at their first milestone; the second round of D2 and D3 | The screens PAR-52, PAR-53, PAR-62, BO-84, BO-85 and the remuneration parts of PAR-21, PAR-31, PAR-60, BO-51, BO-61, with the reviews of the year (`client_review`), with the yearly amount in the client's portfolio statement. It asks the core track for the agreements, the quarterly run and the statements | S-G on the deployed apps |

- The video block of INV-31, the card « Votre contact 1vest », the graph views of BO-31 and BO-32 and the page « Documentation de l'API » (all P1) belong to the investor, institutional and back-office tracks, after their first milestone.
- The direct debit changes the payment screens of P0 (INV-52, INV-57, BO-80). It is coded after the rules of matching by sum are merged (pull request 48 of the repository), in the same services, so that a payment has one write path (issue 75 of the repository). No test holds the default method or the threshold today: that issue owes them. The direct debit above the threshold (foundations, section 9; P1 [P]): its table, its rights and its services belong to the core track, accepted as built in pull request 110, merged the same day (product owner, 29 November 2026; foundations, open point 19), its screens to the back-office track (BO-21, BO-40) and to the investor track (INV-52, INV-57). The automatic reading that proposes the decision of an item (BO-41; P1 [P]) belongs to the AI track (document reading), its screen and « Validité des pièces » (BO-94) to the back-office track.
- The lexicon (foundations 3.1): its collection and its read route belong to the core track, asked before their code (foundations, open point 21), the help of a term and the panel to the investor track (P0), `explain_term` to the AI track (P1; issue 92 of the repository). The household (foundations 4.6) is a schema of the core track, asked before its code (issue 93). The assistant that follows the user, the dictation and the in-app notice belong to the investor and AI tracks (issue 95).
- No track owns the weighted vote (`consultation`, `vote`, INV-28) before P1 is complete: it is drawn now and built last. The account owner of a client group, behind the card « Votre contact 1vest », is a column the institutional track asks of the core track.

**First milestone:** S-A live across the three apps, at the end of the P0 tracks. **Second milestone:** P1 complete, the seven scenarios rehearsed.

---

## 5. Rules between sessions

- A session pushes its branch often and opens its pull request when the work is done.
- Before a push, the session looks at which live branches changed the same files; before editing a shared file it reads their diff, or splits the work.
- A change to the API or the schema is asked of the core track in one message that states the need; the core track answers with the merged change.
- After merging a change that others use, the session describes it in the pull request and tells the sessions concerned.
- The prototype wins over the specification, and the specification over the code. A screen that differs from its prototype is corrected, or the difference is written as a decision.

---

## 6. Verification

- **Fast level** before every push: format, lint, types, the tests of what changed.
- **Full level** before every pull request, and in CI: database, rights, the seven scenario tests, the build.
- **Captures** of each screen at desktop width and at 390 px, placed beside its prototype; reviewed by a session with a fresh context, two rounds at most, then by the product owner.
- **Rights are tested as such:** a user of entity A never reads entity B; an adviser never reads a client of another firm; nothing confidential in an e-mail or a push.

---

## 7. Starting sessions and never waiting [D]

1. The coordinator starts each session as soon as what it depends on is done; the table of sections 2 and 4 says what that is.
2. A session that finishes posts its result and tells the coordinator and the sessions that depend on it, in the same turn.
3. A session that waits on an outside event (a build, a check, an account to create) sets itself a reminder and says what it waits for. It does not stay silent.
4. A session blocked by a question to the product owner puts the question once, with a recommendation, and goes on with what does not depend on the answer.
5. At each milestone the coordinator posts one summary: what is done, what runs, what waits on whom.

---

## 8. Planning, in working days

| Days | Work | In parallel |
| --- | --- | --- |
| 1 | D0. Prompts for the illustrations. Accounts and repository | Lot 0 can start on the repository, the schema and the seed, which do not depend on D0 |
| 2 | D1, D2, D3. Three style illustrations | Lot 0 goes on |
| 3 to 4 | Lot 0 ends: kit from D0, API, rights, test of S-A | Validation of the prototypes by the product owner |
| 5 to 7 | P0 tracks: investor, partner, back office; core track | AI, Salesforce and illustration tracks start, since they depend on lot 0 only |
| 7 | **First milestone:** S-A live on the three apps | |
| 8 to 10 | P1 tracks: mobile, institutional, avatar; end of AI and Salesforce | Second round of the design passes (section 2.5), then the track of the life of a holding |
| 11 to 12 | End of the life of a holding; remuneration of adviser firms | |
| 13 | **Second milestone:** rehearsal of the seven scenarios, reset and checkpoints, app on TestFlight | |

This is an estimate, not a measure. It gives P0 in about a week and P0 with P1 in about two and a half; the two days added on 27 November 2026 are those of the life of a holding and of the remuneration. The register chained by SHA-256 of 29 November 2026 (foundations 8.5), whose design was accepted the same day, is not counted in it either: it was built on 29 November 2026 (pull request 155), and its cost under concurrent writes was measured on a local database, about 250 transactions a second with ten writers, not on Supabase (its decision record) [P]. The estimate is not changed, since the register is built; its measure on Supabase is owed by the core track (issue 161), and a measure too slow for the demo goes back to the product owner (foundations 8.5, point 2) [P]. Two additions of 28 November 2026 are not counted in it: a company of a household subscribing through an adviser, which reuses the company file of the institutional journey, and the calendar feed of INV-27 (about a day, by its research note); the estimate is redone once D1 and D2 have drawn them [P]. The scope is not reduced to go faster [D]. The validation of the prototypes is the step most likely to move the dates.

---

## 9. What the product owner provides

| Item | State |
| --- | --- |
| GitHub repository, private | Done on 25 November 2026 in his personal account, attached to the project: https://github.com/ycoumesgau/1vest. The brief of lot 0 is in `build/lot-0/brief.md` |
| Vercel team and Supabase organisation, both named "1vest Demo" | Created by him on 25 November 2026. The Vercel projects and the Supabase project (in the European Union) are created by lot 0 through the connectors, if the access check of the project confirms it; by him otherwise |
| Expo organisation | To create, before the mobile track |
| Model keys (Mistral, Anthropic, Google) | To provide as environment secrets, never in a message |
| Zero data retention at Mistral, for the dictation | Done: the key he provides is of an organisation of his where it is already active, with no training on the data (29 November 2026; investor PRD, 9.6 and open point 11). It goes in `MISTRAL_API_KEY`, on the Vercel project `core` only, in production (previews are off, `docs/adr/2026-11-25-stack-and-hosting.md`) |
| Demo mailbox with "plus" aliases, to receive those of every demo persona (Resend sends, 1 December 2026 [D]); an account created from scratch receives its code at its own address (29 November 2026 [D]; foundations, section 12) | To create (issue 3 of the repository) |
| E-mail sending | Decided: Resend, from `demo@1vest.app`, below |
| Salesforce Developer Edition, video avatar project, Apple team | Exist |
| Validation of D0 and of the prototypes | At the end of each pass |

**E-mail sending [D].** Decided by the product owner on 1 December 2026: Resend sends from `demo@1vest.app`, a domain he verified on it; the demo mailbox (Outlook.com) only receives. It replaces the decision of 25 November 2026: the demo mailbox itself (Gmail), which he creates; no sending service. The mailbox has two jobs: the apps send from it, and every persona receives in it through an alias. Made precise by the product owner on 29 November 2026 [D]: it receives the demo personas' messages; a persona opened from the picker needs no code, and an account created from scratch receives its code at the address typed (foundations, section 12).

**Labels, to make it read like separate mailboxes [D].** Every message carries two labels: one for the persona it is addressed to (« Persona / … », one per alias) and one for the application that sent it (« App / investisseur », « App / partenaire », « App / back-office »). Opening a persona's label shows that persona's mailbox. How the labels are set is chosen in lot 0 [P]: filters created once in the mailbox, one per alias, or labels set by the sender through the mailbox's programming interface. The label per alias is certain; the label per application is to test.

The comparison made before the decision:

| Way | Needs | For | Against |
| --- | --- | --- | --- |
| A sending service with a verified domain (Resend) | A domain or a sub-domain owned by the product owner, with DNS records | An API, a delivery status for the e-mail log of the back office, a proper sender address. Free plan: 100 e-mails a day, 3,000 a month, 3 domains | Without a verified domain the service sends only to the account's own address, so it cannot reach the personas |
| The demo mailbox itself, through its own sending protocol | An application password on the mailbox | No domain to set up | A sender address at a consumer mail service; no delivery status; daily limits of that service, not checked |

In both cases the personas receive in the demo mailbox, and the sender name contains « Démo ».

Sources: Resend documentation, pages "403 error resend dev domain" and "resend email quota", read on 25 November 2026 (https://resend.com/docs/knowledge-base/403-error-resend-dev-domain, https://resend.com/docs/knowledge-base/resend-email-quota).

---

## 10. Risks and open points

| # | Point | Effect | Answer |
| --- | --- | --- | --- |
| 1 | A design pass cannot run inside the project | One day lost | The brief of the pass is launched by hand by the product owner, with the documents it names |
| 2 | The image tool does not export separable vector parts | Animation of the illustrations slower | Parts redrawn in the track; the stills are used meanwhile |
| 3 | Validation of prototypes takes longer than a day | Every P0 track waits | Tracks start on the layouts already validated; lot 0 and the AI track do not depend on it |
| 4 | Outside accounts (Salesforce, avatar, Apple) | A P1 track waits | These tracks are last and independent of the others |
| 5 | Access to the real beneficial-owner register | None on the plan | Simulated in any case |
| 6 | Model and effort of each build session | Cost and quality | Set by the product owner when each session starts |
| 7 | The real rates, the rhythm of payment and the VAT of a retrocession are not public | A figure on screen could be read as 1vest's | Invented rates below the published maximum, shown beside it; the rhythm and the VAT stay marked [V] in the foundations |
| 8 | The host of the public video refuses to play it on another site | The video block shows no player | [V] at the first build of INV-31. If the player is refused, the poster opens the video on its own page in a new tab, and the mark « Exemple de démonstration » is shown on the block, a state to draw before it is coded [P] |
| 9 | The direct debit is written on payment screens that another change is rewriting (matching by sum) | Two sessions edit the same services and screens | The direct debit is coded after that change is merged; the versions of the documents are taken in order |
| 10 | The coming events of the seed can only be invented, on published funds whose data is otherwise only as published | A date or an amount on screen could be read as 1vest's | Closed: the product owner chose on 27 November 2026 to keep them on the published funds, each marked « Exemple de démonstration » (foundations, section 14) |

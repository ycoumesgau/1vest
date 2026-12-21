# The files kept up to date: BO-45, PAR-26 and the campaign (S-E)

Status: accepted (2026-12-05). The routes, fields and shapes come under the owner's delegation of
30 November 2026, 12:46 UTC (the sessions' to decide, with no card). The campaign's right is the
core track's decision, backed by the screen inventory (BO-45: « Compliance ») and the frames, as
`2026-12-02-group-reads.md` decides its rights. Amends the domain API. Issue #574 (lot 9, #149).

## Context

Scenario S-E and its variant with no answer (foundations 8.4): an update asked, reminded, done by
the client or restricted, reviewed by compliance. `core` already holds the update
(`docs/adr/2026-11-30-file-update.md`), the daily run's escalation (`files/reviews.ts`: reminder at
15 days, adviser told at 30, restriction proposed to compliance at 60, compliance review at 90,
`compliance.escalation_days`), compliance's restriction and its lift (`decideRestriction`), and an
adviser's reminder (`files/remind.ts`, D2 v148 PAR-21-foyer). The screens lacked their reads:
D3 v145 `BO-45-revues` and D2 v153 `PAR-26`, `PAR-26-etats` (D2 v173 adds `PAR-26-suite`), completed by D3 v172 (#697: the
steps of a file, the tabs, the campaign's confirmation, the lift) and D2 v173 (#698).

## Decision

- **`GET /v1/backoffice/file-reviews`** (BO-45), for the roles that read files (compliance, the
  middle office; 404 otherwise). A file counts once approved: its current version has a next
  review date, kept through its updates. Its date (`dueOn`, the column's, by which rows sort) is
  its review date, or for a declared change its answer date; an update opened by an identity
  document's end keeps that date (D3 v172 lists Bastien Lemaire in « Tous » only). Its bucket is
  `overdue` when that date has passed, or is missing, for a file approved, due or restricted;
  a file in review after its update is never late (`within30Days` at most: the client answered;
  the page reads it in « Tous » only, « Mise à jour reçue quitte « En retard » »).
  Else `within30Days`, `within90Days` or `later`. A file is up to date in `later` only: within 90 days its update shows
  to its holder and to the adviser, as D3 counts 79 of 92. `byBlock` counts the current blocks by
  status (`up_to_date`, `pending_validation`, and `due_soon` or `overdue` as `updateExpected`).
  Each file carries its holder, channel and firm, its level (compliance's alone,
  `SENSITIVE_FILE_FIELDS`: `null` for the middle office, which reads no politically-exposed-person
  block either, BO-31), status, escalation, the update it is in or
  sent (`update`, as INV-106 reads it), its reminders since the update opened (count and last), the
  day the adviser was told, the day compliance's review began, a restriction proposed (its task
  open), the restriction decided (when, by whom, why) while it stands or the last one lifted while
  the file is due again, whether a campaign opened its update ahead of its date (« ouverte en
  avance ») or an identity document's end did (`endingBlock`, from the line that opened it), when its person can next be reminded (`nextReminderAt`), the
  civility that makes « Conseillée » and « la cliente », and its positions with the day units were
  last issued (« Décider une restriction »).
- **`POST /v1/backoffice/file-reviews/campaign`** `{ fileIds }` (BO-45 « Lancer une campagne pour la
  sélection »: « Une campagne envoie la demande de mise à jour aux investisseurs choisis »),
  compliance's right `file.decide`, checked on every file: one the session may not decide refuses
  the whole campaign (403 or 404); 400 for an empty list, more than 200, or an id that is not one.
  An approved file's update opens now (`update_due`, line `file.update_due` with `campaign: true`,
  N11), its review date kept so the escalation still counts from it: a file opened far ahead of
  its date has no escalation until then, the campaign being the reminder; an account
  awaiting the middle office is reviewed with it, as at a review date. It is a reminder too (D3
  v172 state 4: « Relance envoyée », its date added to the line): a `file.reminded` line, `opened:
  true`, with no second notice, so the 48-hour rule holds for it and is checked before it opens. A
  file already due gets a reminder (`file.reminded`, `campaign: true`, N12, e-mail E9) unless its
  person was reminded within 48 hours. Either way the escalation moves to `investor_reminded`
  unless it is further on (« Passe à « Relance envoyée » … s'il n'est pas déjà plus loin »), so
  the schedule sends no second reminder; an adviser's reminder of a file due does the same. Any other file is named in `skipped` with its reason (`wrong_status`,
  `reminded_recently` with `nextAt`, `no_signatory`, `not_current`).
- **`GET /v1/partner/updates-due`** (PAR-26), `?scope=mine|firm` as PAR-10, or `?holder={id}` for
  one subscriber (PAR-21's line in « Ce qui est attendu »). The same files as PAR-10's « Clients à
  mettre à jour » (`dueFiles`, each checked by `authorize`): due within 90 days or already due,
  or with an update open, or sent by the client and in review until 1vest decides (D2 v173
  `PAR-26-suite` state 2). A line is counted by the date it shows, by BO-45's rule
  (`reviewBucket`): past or missing is `overdue` for a file still owed by the client, and
  `within30Days` for one sent and in review; within 30 days; else `within90Days`, where PAR-26
  also counts what BO-45 files `later` (an update opened more than 90 days ahead by a campaign:
  PAR-26 has no further tab). Never « Dépassée » for being open alone. Each line names the subscriber, the client (the person, or who signs for the company) and their
  household, what is due and by when (a declared change: its item, `tax_residence` or `contact`,
  by its answer date, INV-106's), the reminders since the update opened, the escalation, and
  `remind`: whom it reaches, from when (`nextAt`), and whether it can (`reachable`): a person with
  an account in the app, whose last reminder e-mail did not fail; when not, `call` gives their
  phone and e-mail (PAR-26 state 4, « Appeler … »). A client invited who never signed in is
  reachable through the invitation (`invitation.sentAt`): « Renvoyer l'invitation » sends it
  again under the same 48 hours (`resent` in the answer), an invitation sent or sent again by
  PAR-22 or BO-23 counting as a reminder; the invitation row is locked, so BO-23's « Renvoyer »
  and this one never leave two links open (found revoked by BO-23 meanwhile, the reminder reads
  BO-23's new link and is held by it). Only an adviser's invitation never taken is sent again; a
  client with an account gets the reminder alone. The line also carries the client's
  civility, the update sent to them to confirm (`sentToHolder`, by this adviser or not), the
  last piece 1vest refused in this update with its reason (`refused`), and the adviser's own
  civility (`me`; an adviser's account has no person, so the seed's, as E2 reads it), which
  genders « Vous avez été prévenue ». `sentToHolder` and `refused` count from the update's
  opening: an earlier cycle's send or refusal is not this line's.
  A client entered by the adviser and never invited (D2 v175, v177 `PAR-26-suite` states 10 to
  14) carries `notInvited`: a holder with no signatory grant not revoked (whatever its account's
  state) and no adviser's invitation open, a person or a company through the person who signs
  for it (its legal representative first, `for: { company, role }`), with that person's e-mail, the client's
  last name, the client's firm (the proposed message signs with it, as the invitation page
  names it) and `enteredBy` (the actor of PAR-22's `holder.created`, else the adviser who follows
  the client; `{ me }` or a colleague's name). Each line carries `followedBy`, the adviser who
  follows the client, for the Cabinet view's « Suivi par … ».
- **A client with no account, from PAR-26 and PAR-21** (« Inviter … », « Ajouter son e-mail »,
  the « Contact » block): `POST …/invitation`, `PUT …/contact`, `GET …/contact` and
  `POST …/invitation/resend`, decided in `2026-12-06-client-contact.md`.
- **Reminders, at most once in 48 hours per person reminded** (partner PRD PAR-26 and PAR-21:
  « Une relance par client au plus toutes les 48 heures »), replacing « one a day per file »: the
  latest `file.reminded` of the file, whoever sent it, or of any file addressed to the same person
  (`after.to`: the schedule's, the campaigns' and the advisers' lines all carry it). The
  schedule's reminder step waits for a later daily run when the person was reminded sooner.
  A reminder sooner answers `{ sent: false, nextAt }`; a reminder sent answers `{ sent: true,
  nextAt }`. An adviser may remind an approved file falling due within 90 days too, as PAR-26
  lists it with « Relancer » (« Demande visible par le client »). The adviser's reminder has its
  own e-mail (N12, outbox template `file.reminder`, not E9, D2 v173 `PAR-26-etats` state 1): one
  per account, greeting its person and naming the adviser, from the code's texts
  (`email.file_reminder.*`); the answer carries it as `email` (`from`, `subject`, `body`,
  `action`, `footer`) for PAR-26's preview, only as the person reminded reads it on their own account. The
  schedule's and the campaign's reminders keep E9's general words.

- **An identity document past its end opens the update of an approved file** (foundations 8.4
  [D], « Triggers that open an update: … ID expiry »; D3 v172 `BO-45-etats`): the daily run writes
  `file.update_due` with `block` and `validUntil`, keeps the review date and blocks nothing (« does
  not block at standard risk »).
- **PAR-26 reads of the escalation what the adviser may**: the reminders, the day they were told,
  and the day a restriction was decided or lifted; never compliance's reasons, who decided, a
  restriction only proposed, nor the day its review began (staff lines).

No table or column is added: the escalation is read from the file's lines and its tasks.

## Consequences

BO-45 and PAR-26 are built on these reads (lot 9). Held by `files/file-reviews.db.test.ts`,
`files/remind.db.test.ts`, `files/reviews.db.test.ts` (the schedule's 48 hours),
`api/file-reviews-routes.db.test.ts` (the routes, the level), on the back office by
`lib/reviews.test.ts`, and on the partner portal by `clients/mises-a-jour/page.dom.test.tsx`.

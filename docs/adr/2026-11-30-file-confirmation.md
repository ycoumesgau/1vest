# The holder confirms the file, the adviser sends it, the direct client is born with it

Status: accepted for its schema and routes, which the owner accepted on four cards of
2026-11-30: « Valider le schéma et les routes de la seconde PR du lot 2 ? » (« Oui, comme
proposé », 03:23 UTC), « Créer le dossier du client inscrit seul et dater l'avis d'accueil ? »
(« Oui, les deux comme proposé », 04:24 UTC), and, after the first review, « Le rattacher à la
personne validée » and « Le jeton suffit » (04:53 UTC), and « Oui, les cinq » (05:22 UTC) on
the contract the second review raised: the middle office's sending, its invitation, the code's
and the notice's routes, `file-choices` for the back office, and `submit` held but for a signed
paper or e-mail. Proposed for the points marked [P],
the session's own reading. It amends `2026-11-26-domain-api.md` (the file's confirmation is the
holder's own, never on behalf; `submit` on a person's file) and `2026-11-26-invitations.md`.
What the session read on its own is marked [P].

## Context

Lot 1 submitted a person's file with one action, `submit`, for the holder, the adviser and the
back office alike. The investor PRD asks more (INV-48): the holder reviews the file and confirms
it with a six-digit code sent by e-mail, or Face ID, their own act, distinct from an order's
signature. The partner PRD (PAR-24) gives the adviser « Envoyer au client », the statement
« J'ai rencontré le client et vu l'original de sa pièce d'identité » with its date, made by the
adviser personally and timestamped (rule 1), and « Note pour 1vest ». The direct sign-up
(INV-05) created an account with no grant, so its holder had no file to fill (INV-40). INV-04's
notice, accepted once, was stored nowhere.

## Decision

- **The confirmation code.** `signature_code` takes the purpose `file` and an
  `investor_file_id`; a check holds that a code names an order or a file, never both or neither.
  `POST …/files/{id}/confirmation-code` sends it (201, the masked address and the end of
  validity, as an order's `signature-code` route), `…/actions/confirm` `{ code }` or
  `{ method: 'face_id', deviceId, challenge, proof }` (`2026-12-01-face-id-proof.md`) checks it,
  uses it and submits the file in one transaction.
  Ten minutes, three attempts, five codes an hour, as an order's; the e-mail is
  `signature-code` with `mode: 'file'`, in its own words. The holder in person only: never on
  behalf, never by staff, an adviser or another account with a grant on the holder [P].
- **An entity's update (INV-71)** is sent by a member of its team who may fill its file, never
  on behalf: `…/holders/{id}/entity-file/update/code` and `…/send` `{ code }` take the same
  purpose `file`, sealed for the act `entity_update` (a person's code never matches it), the
  e-mail in its own words (`mode: 'entity_update'`), the e-mail code only, as D1 (suite) v52
  12 a' draws it. The cards (each confirmed or changed) are the update's gate; `submit` refuses
  an entity's open update (409 `gate` `entity_update`).
- **No code while the file cannot go.** The code's request answers the submission's refusal
  (the missing fields, the blocking points), so no code is sent for nothing [P].
- **`submit` on a person's file** answers 409 `gate` `holder_confirmation` [P], but to the
  middle office recording the holder's signed paper or e-mail with its `source` (`post`,
  `email`; foundations 7.4, rule 1): the holder's own act is the only way it goes. A file the
  middle office filled without such a signature is sent to the holder as an adviser's is. An
  entity's file keeps `submit` for whoever prepares it (INV-66).
- **« Envoyer au client »**: `POST …/actions/send_to_holder` `{ metInPersonOn?, note?,
  message?, locale? }`, by the adviser or the middle office, on a draft, a file due for update
  or a restricted one (409 `wrong_status` otherwise). The statement and the note are the
  adviser's only. `investor_file` keeps `sent_to_holder_at` and `sent_by`; the statement's date
  (a real day, not after today in Paris) with `met_stated_by` and `met_stated_at`, set by
  `core`, all three null together; `note_to_compliance`, at most 2 000 characters as the other
  free texts, read by compliance only (a sensitive field of the file), and neither its words
  nor its being there reach the timeline. A later sending keeps a statement or a note it does
  not give. The points do not hold the sending (rules 2 and 3). The signatories get N1; a
  client with no account and no open invitation gets E2 with it, `message` and `locale` as
  PAR-22's [P].
- **The direct client is born with its file.** When a sign-up's code is used, the account comes
  with its person, a holder of the direct channel, a `signatory` grant on it and a draft file. If
  the same address is later invited to sign for an entity under the person compliance accepted,
  the holder of the sign-up follows the account to that person while its file is a draft and it
  holds no order (the owner, 04:53 UTC); otherwise the invitation is refused as before. An
  address another person already has (an adviser's client) gets its account, and no second
  holder; taking the client's E2, the account becomes that client's person, so that the holder
  in person confirms the file [P]. The accepted person never gets a second holder either.
- **INV-04**: `user.notice_accepted_at`; `POST /v1/investor/me/welcome` `{ locale }` keeps the
  first acceptance and sets the language; `GET me` answers `noticeAcceptedAt`. With
  `notice: false` (#721 point 16, D1 v270 `BienvenueInstit`), a member of a client group (a grant
  on the group, or on one of its legal entities) passes the same gate without the retail-client
  notice: the timeline records `user.welcomed`, never `user.notice_accepted`; anyone else gets a
  403. The gate is dated once, whichever way; a later call with the notice by one who passed
  without records its acceptance once. `notice`, when given, is a boolean.
- **`GET /v1/investor/me/welcome`** (#721 point 19, D1 (suite) v4, v6, v11
  `BienvenueInstitPerimetre`): what the LP welcome says, from the session's own grants in force.
  `{ scope: 'group' }` for a grant on a client group (it wins); `{ scope: 'entities', entities,
  role, admins }` for grants on legal entities of a group only (by name, the highest role, the
  team administrators' names); `{ scope: 'subscription', subscriptionId, role, group, setBy,
  endsOn, fund, entity }` for an outside adviser, the order of the most recent grant in force
  answering: `setBy` from the most recent grant giving the highest role, `endsOn` the latest last
  day of its grants (as `2026-12-03-ended-access.md` reads it), null when one has no end. A team
  administrator of an entity reads it (`viewer`). An outside adviser's orders are an LP's: an
  entity of a client group, or an institutional order before its entity (a company in no group is
  an adviser's client, so neither the welcome without the notice nor this read). Names only; 403
  to another audience, 404 to anyone else.
- **INV-03's read** adds the client's civility and the firm with its city; the address stays
  masked. « C'est bien moi, recevoir mon code » sends the token alone: `auth/investor/code`
  takes `{ invitation }` without `email`, and `auth/investor/session` `{ invitation, code }`;
  `core` reads the invited address from the token (the owner, 04:53 UTC). A token no open
  invitation holds (taken, revoked, expired, replaced), or sent to another portal, is answered
  as any address (202, nothing sent; the code refused) [P].
- **A sign-up at the day's cap** is refused at once, 429 `{ error: 'daily_cap', feature:
  'outside_emails' }`, whether the address has an account or not, so that the answer says
  nothing of it; an address inside the demo mailbox, or a sign-in, still gets its code (D1 v182,
  CreationCompteRefus) [P].
- **`GET …/file-choices`**: the bands, the sectors and the proof types as BO-94 holds them, and
  the longest age of a proof; which sectors are at risk stays compliance's.

## Reasons

- A submission the holder did not confirm is what INV-48 forbids; keeping `submit` open to the
  holder beside `confirm` would leave the code optional.
- The adviser's statement is evidence of identification (L. 561-7): who made it and when come
  from the session, never from the body.
- A note written for compliance is not read back by the firm or the client; its words stay off
  the timeline, which they read.
- The token names the address without showing it: whoever holds the link learns nothing more
  of it, and the code still reaches the invited address only.

## How it is held

`files/confirmation.db.test.ts` (the code, the person, the hour's limit, the gate, the
database checks, the sending and its invitation, the note, the choices),
`auth/welcome.db.test.ts`, `auth/welcome-scope.db.test.ts`, `invitations.db.test.ts` (the birth, the holder that follows or not,
no second holder, the landing), `outbox/outside.db.test.ts` (the sign-up at the cap),
`api/sign-up-routes.db.test.ts` (the token alone, the 429, `me`), `api/answers.db.test.ts` (the
routes' answers hide the note and never the code), `email/compose.test.ts`.

## Consequences

- Lot 1's tests that submitted as the holder now ask a code and confirm (`submitByHolder`).
- Without the statement, the direct channel's identification applies (rule 1): the point that
  says so to compliance comes with the « Points à vérifier » of the next pull request.

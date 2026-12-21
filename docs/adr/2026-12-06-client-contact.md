# A client with no account: invitation and contact, from PAR-26 and PAR-21

Status: accepted (2026-12-06). The routes, fields and shapes come under the owner's delegation of
30 November 2026, 12:46 UTC (the sessions' to decide, with no card). Split from
`2026-12-05-file-reviews.md`, which it completes. Issue #574 (lot 9, #149).

## Context

A client the adviser entered (PAR-22 « Remplir pour le client ») has no account until invited.
PAR-26 invites them from its lines (D2 v175, v177 `PAR-26-suite` states 10 to 14), PAR-21's
« Contact » block shows and edits their details and invites them too (D2 v178 state 15, v179
state 16, v181 state 17: « que quelque chose soit dû ou non »).

## Decision

- **`POST /v1/partner/holders/{id}/invitation`** (« Inviter … », D2 v175 state 10, D2 v181
  state 17), body `{ message?, locale?, email? }`: the adviser's first invitation (E2,
  `client_by_adviser`), whether anything is due or not (PAR-26 offers it on its lines, PAR-21's
  « Contact » block for any file), never for a file compliance rejected (409 `rejected`), with
  the right to fill the current file (`file.fill`), the adviser's audience only. The file row is locked as « Relancer »
  locks it, and an invitation open, even expired, is locked and refused (`invited`): it is sent
  again by « Renvoyer l'invitation », never doubled. Refused with 409 for a signatory
  (`has_account`) or no e-mail (`no_email`), with 400 for an address no invitation may go to.
  An `email` corrected in the dialog is saved first, by the contact's rules. A company's goes to
  the person who signs for it (D2 v177 state 14): the same E2, its payload naming that person,
  their role and the company; taking it, the account is that person's (an account of their own
  gains the company) and signs for the company. Only by BO-34 rule 2 (`signatoryRefusal`), to
  an adviser's client; it is `closed` once that person may no longer sign: never sent again.
- **`PUT /v1/partner/holders/{id}/contact`** (« Ajouter son e-mail », « Ajouter ses
  coordonnées », D2 v177 state 13), body `{ email?, phone? }`, one at least: the e-mail and
  mobile phone of a holder with no signatory yet (a company's: of the person who signs for it), by
  the adviser who may fill the file; once that person signs in, for the holder or in their own
  right, only they change the address (INV-100: `has_account`, `own_account`); nor is another
  firm's client's (`held_elsewhere`).
  An address is refused when malformed (`format`), when another client of the firm holds it
  (409 `taken`, with that client's name: each client opens their own space), and, naming no one,
  when anyone else on the platform or an account holds it or no invitation may reach it
  (`unusable`, the demo mailbox's guard). A changed address revokes the adviser's invitations
  still open sent to the old one in the same firm, this holder's and another the same person was
  sent. An address differing in letter case only, or a number in its spaces only, is no change:
  kept as stored, nothing revoked. The timeline records which fields changed
  (`holder.contact_changed`, `by: adviser_on_behalf`), never their values.
- **`GET /v1/partner/holders/{id}/contact`** (PAR-21's « Contact » block, D2 v178 state 15 to
  v181 state 17), by whoever reads the holder: the person reached (`person`, with `lastName`;
  for a company, `for: { company, legalForm, role }`, or `pending`, the representative designated
  and not yet validated), the client's `firm`, `space` (`not_invited`, `invited`, `active`),
  `invitedAt`, `resendAt` (the 48 hours), `lastSignInAt`, `account`, `editable` (by the `PUT`'s
  rules, with `file.fill`), and `invite`: the text « Inviter … » proposes, by the file, the first
  that applies (17's table): `fill` (a draft only the client filled), `confirm` (a draft sent to
  the client, or with a block entered for them), `update` (an update due, information asked, or
  a review or block falling due within 90 days), `open` (nothing due); null with no current file
  to fill or one rejected. `POST …/invitation/resend` sends the open invitation again, by the
  same 48 hours and the same locks.

## Reasons

The design draws the rule in PAR-21 without the due condition (17 a), and PAR-26 lists only files
to update: one write serves both, so the two never disagree. A rejected file stays out: 17 states
« nothing due », not a refusal, and before 17 it was not invitable either.

## How it is held

By `files/file-reviews.db.test.ts` (the « PAR-26, a client entered by the adviser », « the
e-mail of a client with no account » and « PAR-21, « Inviter … » whatever is due » describes),
`api/file-reviews-routes.db.test.ts` (the routes), and on the partner portal by
`clients/[id]/page.dom.test.tsx` and `clients/mises-a-jour/page.dom.test.tsx`.

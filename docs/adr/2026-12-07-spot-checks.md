# BO-51 « Contrôler par sondage »: a check of a firm's attestation, and the firm's answer

Status: accepted (2026-12-07). The shape of routes, fields and tables is the session's to decide
(the owner's rule of 30 November, restated in the project's instructions). What the screens show
is drawn in D3 v200 and v202 (`BO-51-sondage*`, BO-94 `-remuneration`) and D2 v194 to v196
(`PAR-62-sondage`), with the answers on #850. Issue #572 step 3d. It completes
`2026-12-06-backoffice-firms.md`.

## Decision

- **Schema** (migration `0064`). `spot_check`: the firm, its attestation and year, the answer
  date, who asked, who closed and when, `reopened_at`. A `request` carries `spot_check_id` and
  `household_id` (both or neither), one request a household a check; a `task` carries
  `spot_check_id`. A request is addressed to the firm (`addressee_role = 'firm'`), to no one by
  name.
- **1vest's routes**, middle office only (`/v1/backoffice/firms/:id/attestations/:year/…`):
  `POST spot-checks` `{ version, householdIds, dueOn }`, all or nothing; `POST
  spot-checks/:checkId/actions/close`; `POST spot-checks/:checkId/requests/:requestId` `{ body }`,
  1vest writes again: the request reopens until the check's date if it is to come, else today
  plus the proposed days; a closed check reopens and keeps its closing.
- **The firm's routes** (`/v1/partner/spot-check-requests`): `GET` (`?household=`, `?open=1`);
  `POST :id/answer` `{ kind: recorded | document | message, body?, document? }`. Its head sees
  every request of the firm, the adviser who follows the household (its referent) that
  household's; any other caller reads 404. A document is filed under the firm
  (`client_review_report`) in the answer's transaction, never shared with the client. A
  check's request has no other subject and is addressed to the firm (`request_spot_check_alone`).
  The answer is a line of the client's « Activité » for the firm, never for the client.
- **States.** Back office: « Demandé », « En retard » from the date (Paris day), « Compte rendu
  reçu » (the report recorded with the review, sent back), « Message reçu » with its pieces
  (anything else, a document of the firm's own included), « Sans réponse » (closed
  unanswered). Firm: « À fournir », « En retard », « Envoyée » until the check closes, then
  « Répondue », or « Sans réponse ».
- **The settings** are one parameter, `remuneration.spot_check` `{ draw, defaultDays,
  horizonDays }`, checked in `core`: whole numbers (1 to 50, 1 to 365), then `horizonDays ≥
  defaultDays`. The administrator changes it (BO-94 « Rémunération »).
- **E-mail.** One to each head a Paris day: a check or a relaunch the same day adds to the
  pending row, never to one under delivery; a request counts once a day. One request: the
  button opens its sheet; several: the portal's list. No client, amount or attachment (rule 9).
- **Relaunch.** Refused while the household waits on a later check: one open request a
  household.
- **Closing.** « Clore le contrôle » once every request is answered, or every open request's
  own date came; one open task « Clore un contrôle par sondage » at a time, opened by the last
  answer or the daily pass, cancelled by a relaunch that makes the check not closable.

## Reasons

- A table of its own keeps a check's date, closing and reopening apart from the attestation,
  which the register keeps unchanged once sent (`attestation_sent_is_kept`).
- One request a household, reused on relaunch, keeps one thread per household (BO-24).
- One parameter, not three: « au moins la date proposée » is checked in one write.
- « Envoyée » then « Répondue »: nothing records 1vest's reading of an answer; the check's
  closing is the moment 1vest has read them all.

## How it is held

`remuneration/spot-checks.db.test.ts` and `spot-check-answers.db.test.ts` (rights, refusals
before any write, states, e-mail, close, relaunch, the firm's answer and its task),
`spot-checks.test.ts` (the settings' check), `tests/structure/spot-check-settings.test.ts` (the
back office's bounds and key equal `core`'s), `email/spot-check.test.ts`, and the back office's
and the partner portal's `lib/spot*.test.ts`.

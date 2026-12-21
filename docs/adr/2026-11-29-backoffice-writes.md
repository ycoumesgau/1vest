# The back office's first writes of lot 1

Status: accepted (2026-11-29) for the writes, which the owner approved on a decision card of the
project (« Oui, toutes », the writes the three portals asked of core), and for the file's return
to review (« Le dossier repasse en revue », the same day). Their forms are the session's reading,
proposed for the owner to change.

## Context

The back office (#138) asked core, once its screens met the API, for: a request of compliance on
a file already approved (S-A, step 9); the state of the « Dossier investisseur » gate as the
middle office may read it (BO-21's header); the name a simulated transfer arrives with (BO-80,
« autre payeur »); a task of the work queue taken or given to a colleague (BO-10). Each needs a
write the domain API did not have, or a field it did not give.

## Decision

- **`files/{id}/actions/request_info` on an approved file**, its update due or not, reopens its
  review first: the file goes to `in_review` (`file.review_reopened`, staff only as a reopening
  by a match, the earlier approval cleared) → `info_requested`, and a `review_file` task opens for
  compliance. Once the request is answered the file is back in review and is approved again from
  the start (foundations 6.3, 8.1); the orders in progress wait on its gate meanwhile. A draft,
  a submitted file and a restricted one are still refused (409): a restricted file waits on its
  update, which reopens it.
- **`fileGate`** on `GET backoffice/subscriptions/{id}`: `to_do` (no file, a draft or a file
  submitted and not yet in review), `in_progress` (in review, a request open, restricted, or its
  update due and the gate not passed), `passed` (the gate of `gatePassed`: approved, with the
  second look where it is due, and no possible match to decide) or `refused`. A match pending on
  an approved file reads `in_progress`, never named. It is given only to a session that reads the
  file (`file.read`, which traces the read as any staff read of a file): sales does not get it.
  Outside the back office the field is left out (no tipping-off, foundations 8.2).
- **`payment/simulate` takes `payerName`** (70 characters at most, the length of a payer's name
  in a SEPA transfer; a transfer only, never with `scenario: 'other_payer'`, which names its own
  payer): the payer the transfer arrives with. A body with `amount` or `payerName` and no
  `scenario` is a transfer as it arrives, read as `exact`. Whether the payer is the holder is the
  house parameter `payments.payer_name_tolerance` (BO-94, « Paiements »): `exact`, seeded and
  the default, the comparison built before it, or `same_words`, when the two names have the same
  words whatever their case, accents, punctuation and order. Any other name is another payer,
  held for compliance (BO-80). Which one is seeded is asked of the owner on 29 November 2026.
- **Tasks** (BO-10): `POST tasks/{id}/take` (« Prendre ») makes the session the assignee of a
  task nobody holds; a task a colleague holds is refused (409, `assigned`) and is given on with
  `POST tasks/{id}/assign { userId, reason? }` (« Réassigner »), to another member of its team.
  The team is the task's staff role, its members those whose role is not revoked and whose
  account is not disabled: a session outside it is told 404, a user outside it is refused
  (`userId: not_in_team`), a task done is refused (409), a reason over 1,000 characters too. The
  task stays open, of its kind, on its subject. Taking a file's review (`review_file` of the
  compliance team) also starts the review of a file still `submitted` (`in_review`,
  `file.review_started` on the file, in the same transaction), as BO-41 draws it once compliance
  holds the file; its holder takes it again by opening it (« Ouvrir »), which changes nothing
  else (no second line, no notice), so that a review given on or held before it started
  starts. `POST files/{id}/actions/start_review` keeps its contract. The history writes `task.taken` or
  `task.assigned` on the task, staff only, with the reason; the new assignee is told in the app
  only (`TASK`: no e-mail, no push, BO-10), never the actor. A task is read by its team only,
  in the queue and in the menu's count, so a revoked role stops it at the next request.
- **`GET backoffice/staff?role=`**: the active members of one of the session's own teams, to give
  a task to; another team reads empty, an unknown role is 400, another audience 404. It is not
  under `me/`, which holds what is the session's own: a team is the house's.
- **`GET tasks`** carries, on each task, `assignee` (`id`, `name`) and `subject` (`kind`
  `payment`, `subscription` or `investor_file`, its `id` and a `label`: the order's reference or
  the holder's name), read once for the list. A task names its payment first, then its order,
  then its file: a payment's or an order's task is worked from the order.

## Reasons

- The file returns to review rather than holding only one order's gate: a proof of address out of
  date is true of every order of the holder, and the rule of a file returning to review already
  exists (a periodic review, a confirmed match). The owner chose it.
- `fileGate` gives a state, not the screening: the middle office needs to know the gate is not
  passed, not why, and compliance's reasons stay compliance's (foundations 8.2).
- The tolerance on the payer's name is a parameter of BO-94 whose value no document sets; until
  the owner answers, the seed keeps the exact comparison that was built, since a payment rule is
  his (AGENTS.md, section 6). `same_words` keeps a name typed in capitals or surname first from
  being a third party. Initials are not offered: a namesake with the same initial would pass.
- A task is given within its team only: the team is what the work queue already reads, and a
  task given outside it would leave the queue of those who may act on it.
- The task rights are the team rule in `work/tasks.ts`, not actions of `policy.ts`: a task has
  no tenant and no target kind `authorize` locates, and the queue has always been read by the
  task's role; one function (`memberOf`) holds the rule for take, assign and the team read, and
  the queue's read is the same condition.
- « Prendre » never takes a colleague's task: its holder would lose it unseen.

## How it is held

- `files/rereview.db.test.ts`: the request on an approved file and on one whose update is due,
  its lines and who reads them, its task, the answer and the second approval; a draft, a
  submitted and a restricted file refused.
- `payments/gates.db.test.ts`: another payer by name, the holder's name in another form matched,
  then another payer once the parameter is `exact`, the refusals of a name; `fileGate` in every
  state of the file, before, during and after a match, absent for sales and the client, and the
  read traced.
- `work/tasks.db.test.ts`: take and give, the history, who is told and that no e-mail leaves, the
  list's labels; the refusals, a colleague's task taken; a revoked role and a disabled account;
  the members of a team. `files/files.db.test.ts`: a file's review started by its take, not by a
  task of another kind or team, nor by « Réassigner », and once by its holder's opening.

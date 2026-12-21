# A request said sent by e-mail, and the item and day of a file's request

Status: accepted (2026-12-08). The owner granted both contracts on #968 and #969 (8 December
2026), with the corrections written here, and the core decisions on #972 (same day); the shapes left open are the session's (the project's
rule: the technical form of a contract is decided without the owner).

## Context

INV-56 « Répondre à une demande » lets the investor say « Je l'ai envoyé par e-mail »: the middle
office then attaches the document with its source. `core` served no such step, so the investor
portal could not show the button (#968). BO-24 « Demande » on an investor file names an item of
the file and a required due date, default from the parameters; `request_info` on a file took a
free subject only, so the holder's screens could not mark the block asked nor say for when (#969).

## Decision

- **`POST /v1/investor/requests/{id}/actions/sent_by_email`**, no body. The holder's session
  only (investor audience, `request.answer` on the request's order or file), on an open request
  asked of the holder's side (`investor` or an LP role; a request to the adviser or a firm is
  refused 403). In one transaction (rule 7): `request.sent_by_email_at`, the line
  `request.sent_by_email`, and a task `attach_emailed_document` for `middle_office`, which names
  the request (`task.request_id`, new) and its order or file. Said again, nothing changes and the
  call answers with the request as it is (its first date, its one task), but for a task that
  ended while the request stayed open, which is opened again. A request no longer open: 409.
  The call answers with the request.
- **The request stays open.** The holder may still answer with a message or a piece. The end of
  the request ends the task: an answer (`answerRequest`, the holder's or for her account), the
  piece dropped on the item it asked, the item accepted or waived (`closeRefusalRequests`). The
  task follows its request, not the owner of its order or file: a move of the order, a file
  approved or rejected, leave it open. The task is due 2 working days on, alert 1 (BO-94's
  `work.task_delays`, D3 v209); BO-94's list of parameters shows every kind with its default,
  a kind added after the value was stored included.
- **The middle office's three gestures** (#972, D3 v209 `BO-21-email-etats`), on a request said
  sent by e-mail, the back office's middle office only (`request.answer`; compliance reads):
  - **`POST /v1/backoffice/requests/{id}/actions/attach_emailed`**, `{ key, mimeType, title,
    body? }`: the key `documents/uploads` gave for the holder (`holders/{holderId}/`). In one
    transaction: the document (`source: 'email'`, the holder's to read; its line
    `document.added` with `cause: 'email'`, « Pièce reçue par e-mail, jointe »), filed on the
    item the request asked while that item takes a piece (owed or not yet decided, on the same
    order or file), which then waits for its control as a dropped piece does; a declared
    change's self-certification never takes a file (INV-106), its piece goes beside the answer.
    Then the answer for her account with the piece (the optional message), the item's other
    requests answered, N10 on an order. A key already filed: 409 `registered`. One action, not
    `answer` with an upload: the document, the item and the answer are one write, the middle
    office's alone.
  - **`POST /v1/backoffice/requests/{id}/actions/not_found`**, no body: the request waits again
    (`sent_by_email_at` cleared, `email_not_found_at` and `_by` set, migration 0070), its
    reminders resume at its due date, the task closes, the line `request.email_not_found`, N2
    to the addressee. The reads carry who, a staff member's id as `createdBy` already is; the fixed sentence is the CMS
    text `request.email_not_found`. She may say it was sent once more: a new task.
  - « Répondre pour son compte » stays `POST requests/{id}/answer`.
- **Nobody is reminded of a request said sent by e-mail**: the daily run skips it, and its
  calendar (`reminders`, back office) is `null`; the middle office's task carries it.
- **The read** (`GET requests/{id}`) carries `sentByEmailAt` to every audience that reads the
  request, and `requirement: { id, kind, status } | null`, the item asked (#969).
- **`request_info` on a file takes `dueOn`, `requirementKind`, `requirementId`.** `dueOn` is an ISO
  day of the calendar not before today in Paris (400 `invalid`, `past`); absent, the request is
  due `work_queue.request_due_days` days after today, BO-94's « default due date of a request »
  (PRD 30), 1 to 365; while it is not set, the reminder delay in force
  (`work_queue.reminder_days`' `remind`), so the request is reminded when it was before. An
  order's request keeps its date optional, as before: #969 is about a file. `requirementKind` (a kind of the requirement rules, the
  defaults' or those in force; 400 `unknown` otherwise) opens the item (`requested`, rule
  `manual`, asked of the request's addressee, `requirement.added` with `by: 'request'` and the
  request's subject as its reason), unless the same item is already `requested` of the same
  person, which it then names; `requirementId` names an item of the same file still owed
  (`requested`, `rejected`, `expired`; 400 `unknown_or_decided` otherwise), asked of the same
  side as the request (the adviser's, or the holder's; 400 `other_addressee` otherwise); both: 400
  `not_both`. The request then
  carries `requirementId`. A free subject stays possible, dated as well. `dueOn` is at most 365
  days ahead (400 `too_far`, #972). A date the parameter gave is marked (`due_by_default`,
  migration 0070): the thread says « par défaut ». `GET /v1/backoffice/requests/due-default`
  gives staff `{ days, dueOn }`, what an empty field gives today, for BO-24's help and for the
  date it proposes on an order (D3 v209 `BO-24-dossier-etats` 6); an order's request still sends
  no date when the field is emptied.
- **A piece dropped on the item answers every open request that asked it**, the refusal's as
  before and BO-24's now, and the file or the order goes on as when any request is answered.
- **No new cap.** The step writes one line and one task, once per request; the answer it
  stands for has none.
- **BO-24's composer on a file** sends the piece chosen as `requirementKind` (its label and kind
  posted beside the subject), and an optional due date (D3 v209). The task's label is
  `bo.task.attach_emailed_document`; it opens the request in the « Demandes » tab of its order
  (BO-21) or file (BO-41).

## Consequences

- Nothing reads a mailbox: the demo mailbox stays receive-only, and the attach is a staff upload.
- A request's default due date now exists on a file's request; reminders read it as before.

## How it is held

`domain/requests/emailed-and-item.db.test.ts`, `domain/requests/emailed-answer.db.test.ts`;
`api/routes.test.ts` (the routes are not anonymous).

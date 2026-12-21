# The domain API

Status: accepted by the owner, before the routes: the form (2026-11-26); an order paid by
the sum of payments (2026-11-26), its rules and routes (2026-11-27, #46); an order's IBAN
(2026-11-27, #65). Amended by direct-debit, debit-above-threshold, backoffice-writes,
read-then-sign, at-the-signature, the-check-lines, adviser-pieces-and-confirmation,
adviser-introduction, paper-form-from-the-adviser, assisted-contact, appropriateness-read,
addresses, holder-case, backoffice-other-actions, backoffice-reads-and-received-reading,
account-settings, request-calendar, operations-and-bank-account, fund-parameters,
piece-refusal, file-update, redemption-request, interface-texts, received-piece, app-device,
salesforce-machine, redemption-states, scheduler, company-register, document-library.

## Context

Lot 0 builds the API every track consumes (build plan, 3): subscriptions, investor
files and their blocks, requirements, requests, payments, documents, notifications; the status
machines of foundations 6 (owners 7.1, 7.2), the hard gates (7.4) and the actions off the
normal path; the timeline and the outbox written with the change. No requirement fixes the
routes' shape.

## Decision

- **Paths by audience.** `/v1/{audience}/…`, `audience` one of `investor`, `partner`,
  `backoffice`, refused when it is not the session's. Machines get
  `/v1/machine/{kind}/…` (Salesforce ADR); the portals' servers,
  `/v1/texts`, `/v1/app-version`.
- **Reads are resources.** `GET …/subscriptions` lists what the session reads (`?owned=true`
  for what it owns: the investor home, the partner dashboard, the back office's queue);
  `GET …/subscriptions/{id}` gives the subscription, its status, its owner, the status's text
  key for this audience (`status.<audience>.<code>`, rendered by the app)
  and what the session may do now. The same for holders, investor files, requirements,
  requests, payments, documents, notifications, and the back office's tasks. A subscription's
  timeline: `GET …/subscriptions/{id}/timeline`, the lines the audience may see.
- **Writes are actions.** `POST …/subscriptions` opens a draft; `PATCH …/subscriptions/{id}`
  fills the fields the status allows; every change of status is one named action,
  `POST …/subscriptions/{id}/actions/{action}` (`attest`, `send_back`, `sign`,
  `request_info`, `check`, `reject`, `cancel`, `take_over`, …), with
  `{ reason?, source?, receivedAt? }`. A reason is required for every action outside the normal
  path (7.4, rule 2). The same pattern for files, requirements, requests and payments
  (`/simulate` for the incoming payment of foundations 9).
- **One transaction per write**, in `core`'s services: the change, its timeline row (actor, on
  behalf of, source, reason), the in-app notifications, the tasks and the outbox rows of 7.3 and
  12.1. A route never writes a table (AGENTS.md rule 7).
- **Answers.** JSON. A write answers with the object after the change, as the session reads
  it: the route passes the row through the redaction of that object's read (`shown`), so a
  write on a subscription, a file, a requirement or a document never answers with a field the
  read hides. Errors: 400 `{ error: 'invalid', fields }`; 403 and 404 as the auth ADR; 409
  `{ error: 'wrong_status', status, request? }` when the action does not fit the status,
  409 `{ error: 'gate', gate }` at a closed hard gate, 409 `{ error: 'taken', fields }`
  for an id held elsewhere; 429
  `{ error: 'daily_cap', feature }` past a cap (demo guards ADR), `too_many_requests` past the
  codes to sign; 503 `storage_unavailable` without storage (documents, filing, notices). A change the system makes
  (a matched payment, a centralisation) meets a closed gate without an error: the order waits,
  with a staff-only row and a task, and moves on when the gate passes. Money in minor units with its
  currency; dates in ISO 8601, UTC, but a debit's days (Paris, `YYYY-MM-DD`). Lists by cursor, `?cursor=…&limit=…` (100 at most).
- **No idempotency key** in the demo: an action applied twice meets `wrong_status` the second
  time, as the screens need.

## How it is built

- **Services** in `apps/core/src/domain`: `subscriptions` (the machine as data, `service.ts`
  with `move`, the only function that changes a status), `files` (lifecycle, blocks, screening,
  requirements), `requests`, `documents` (Storage behind an interface: Supabase's private
  bucket, or memory for tests), `payments` (simulation, manual match, centralisation),
  `notifications`, `demo` (the reset and the three checkpoints of BO-94), `reads` (every read).
- **Routes** in `apps/core/src/app/v1/[audience]`, each through `api/domain.ts` (but the
  dictation, the machines: their ADRs): the path's audience's session, UUID ids, a JSON body, one service call,
  its outcome as the answer. A list narrows in SQL, then checks each row with `authorize`.
- **The status text** is a key of `packages/i18n`, `status.<audience>.<status>`, French and
  English; an audience with no label for a status gets none.
- **On behalf of**: a partner or back-office session filling, answering, uploading or submitting
  for a holder writes that holder on the timeline row; an investor session never does. Each
  action names the audiences that may take it for the holder (`onBehalf` in the machine):
  `complete` (partner, back office), `cancel` (partner), `record_offline_signature` and
  `start_kyb` (back office). Signing, the appropriateness test and a "nothing has changed"
  confirmation are the holder's own, never on behalf.
- **Source.** A write's body may carry `source`: `email`, `post` or `phone` for a back-office
  session recording what reached it outside the portals (7.4), and the adviser's on
  `POST documents` (#183); refused (403) elsewhere; else `in_app`.
  The scheduled run writes `system`.
- **A draft** is read and changed by its initiator only, or by any staff session when staff
  started it (foundations 7.1): `authorize` holds it for every read and write. In the back
  office the middle office opens a retail draft, for an order received by e-mail or on paper;
  sales does not. A take-over never returns a sent order to a draft (owner, #17).
- **`POST payments/{id}/match`** `{ reason, documentId? }` keeps a transfer to check for what
  it brought: a wrong amount by the middle office; another payer's payment by compliance
  only, with `documentId`, a personal document of the holder as evidence, named on the
  history's line (`payment.payer_accepted`, `after.evidenceDocumentId`) (BO-80; owner, #16).
  The right is the one the payment asks once locked. Compliance accepts a payer, never an
  amount: a transfer of another amount than the order now expects stays to check, for the middle office (#46).
- **An order is paid by the sum of its payments** (foundations 9; the owner's choice, and
  what follows accepted by him, #46): `POST subscriptions/{id}/payment/simulate`
  `{ scenario?, amount?, payerName? }` sends any amount on the payment expected; `POST
  subscriptions/{id}/payments/refund` `{ reason }` (middle office) writes a refund line
  (`outgoing`, `refunded`; the amount in `expectedAmount`, the recipient in `payerName`, sent
  at `matchedAt`) for the surplus, taken from the last transfer matched and no more than it
  holds; 400 `surplus: none` without one. A subscription reads `funds` (`asked`, `matched`,
  `toCheck`, `clearing`, `refunded`, `remainder`, `surplus`) while it lives, every audience that reads it,
  and as `payment` the one expected now, or else its latest transfer. The payment expected is
  what is still to be paid, each under its own reference, `cancelled` (new) when nothing is.
  A transfer is expected on the IBAN dedicated to its order (`dedicatedIban`; the owner, #65)
  and attached by it (`payments/expected.test.ts`, `payments/sum.db.test.ts`).
- **The routes added for the specified flows**: `subscriptions/{id}/appropriateness` (the
  direct channel's test, 8.3) and `/acknowledge`; `subscriptions/{id}/requirements` (list, and
  an item added by compliance with its reason) and `files/{id}/requirements`;
  `PATCH requirements/{id}` (assign an item within the holder's team, N14);
  `subscriptions/{id}/requests`, `requests/{id}` (with its thread); `holders/{id}`;
  `subscriptions/{id}/payments`, `payments/{id}`, `payments/{id}/reject` (6.4: the whole
  transfer sent back); the file action `confirm_unchanged` (8.4, rule 1); and
  `POST schedule/run`, the daily run of review dates, escalation, ageing and screening,
  for an administrator (`schedule.run`) or the scheduler (amended above); it
  also reminds the owners who do not act and escalates (7.4, rule 7). The file actions
  `restrict` and `lift_restriction` (compliance, with a reason: BO-45, the restriction is never
  automatic). `GET parameters` and `PUT parameters/{key}` `{ value }` (BO-94): each key has its
  check, an unknown key is refused, compliance changes its own family (`compliance.`,
  `suitability.`), the administrator every key; the requirement rules are one of them
  (investor PRD 10.2, "data, editable by compliance"). The e-mail log (BO-92, ADR
  `2026-11-26-email-delivery.md`): `GET outbox` (its filters in the route), `GET outbox/{id}`
  with its preview, `POST outbox/deliver`; the log for the administrator and the middle office
  (`outbox.read`), the run for the administrator (`schedule.run`). BO-94's resets and checkpoints:
  announced, then run (`demo/resets`, `2026-12-15-soft-reset-and-countdown.md`).
- **What is not read by all** in an item: the rule that asked it (`ruleCode`, which would name
  a vigilance level) is compliance reading, shown to nobody else, so that a hidden code tells
  nothing (owner, #17); the reason of a waiver is staff reading.

## How it is held

- `apps/core/src/domain/subscriptions/machine.test.ts`: every pair of status and action, per
  channel, against a table written again from foundations 6 and 7; owners, gates, reasons.
- `apps/core/src/api/routes.test.ts`: every route refuses a caller without a session, before
  any database; the S-A test refuses a session of another audience.
- Rule 7: `tests/structure/write-path.test.ts`, and the S-A test: at each step, the change,
  its timeline row, its notices and e-mails share one transaction.
- A gate holds for the order it was passed for (foundations 7.4 rule 4, 8.1): the signature
  after a change of what it covers, the middle office's check after any return before the
  signature, the approvals of a file after a new review; a take-over reaches `approved` or
  `funded` only with that check (`subscriptions/regates.db.test.ts`,
  `files/rereview.db.test.ts`). Matched funds (the owner's choice, in place of #14 and #38):
  what the transfers matched bring, less the refunds, is what the order asks as it stands;
  its fee included and no transfer still to check (#46). Centralisation reads it again
  (`payments/sum.db.test.ts`, `payments/funds.test.ts`).
- An order approved again keeps its payments (the owner, #46, over his answers on #19): those matched stay matched, one to
  check gets its tasks back, the one expected follows what is still to be paid. Asking more, it
  expects the difference; asking less, it holds a surplus, the middle office's task to refund;
  holding exactly what it asks, the approval moves it to `funded`. An order taken back to
  `approved` stays there. An order that ends returns what it still holds, the amount on each
  transfer's line. `subscriptions/regates.db.test.ts`.
- `api/scenario-sa.db.test.ts`: S-A through the routes, sessions opened by
  code. The services' own tests: `subscriptions/*.db.test.ts` (with `guards` and `direct`),
  `files/*.db.test.ts` (with `requirements` and `reviews`), `reads/*.db.test.ts`,
  `demo/*.db.test.ts`; the pure rules in `files/requirements.test.ts` and
  `suitability/appropriateness.test.ts`.

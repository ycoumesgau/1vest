# INV-61 « Dossier de l'entité »: the entity file's read and its five writes

Status: accepted (2026-12-08). The screen is D1 v269 `DossierEntite`, `MDossierEntite` and
`MDossierEntitePhases`; the read and the writes are granted on #721 (point 28, tier 2). Lot 6
(#573, phase 2 of the tunnel).

## Context

Phase 2 of an institutional subscription is the entity's file (investor PRD 10.1, « a checklist,
not a tunnel »): the team fills its items in any order, and each section goes to compliance's
review on its own (10.2, « Compliance can start before the file is complete »). Until now core
served the tunnel's counts only, kept no due date on an item, had no « Non applicable » for the
team, and generated the file's items only when the KYB started.

## Decision

Amends the domain API (`2026-11-26-domain-api.md`); its list is not extended.

- **`GET /v1/investor/subscriptions/{id}/entity-file`** answers the file (`fileId`, `status`,
  `kind`, `savedAt`), the totals, the five sections in the order `ownership`, `people`,
  `identity`, `tax`, `funds_and_account`, each with its totals, its state (`open`,
  `in_review { sentAt }`, `complete { acceptedAt }`), `canSend` and `sendRefusal`, its items, and
  the `team`. 404 to another audience (by the entity, `holders/{id}/entity-file`, a firm's
  company is also read by the firm that follows it, and by its legal representative's
  holder-scope grant, #1245), for a retail order, before the entity is chosen, and to
  anyone who neither reads the entity (`holder.read`, a member of the group) nor holds a grant on
  this subscription (an outside adviser). Whoever may not fill the file (`file.fill`) reads every
  `can` false, but the outside adviser (below). A viewer of the entity reads the items, their refusals and threads by `holder.read`,
  as point 28.1 and 28.5 grant, where `GET requests/{id}` asks `file.read` (#721 point 10 b): the
  grant is the later and narrower rule for INV-61.
- **Sections.** Each rule's kind has its section (`SECTION_OF`); a kind asked by hand and unknown
  there is an identity item. An order's own items (rules naming the fund) are listed with the
  file's, `on: 'order'`.
- **An item** gives its status (`expired` read as `requested`, `rejected` as `refused`), its
  addressee as the team names them, `dueOn` or `dueWhen: 'graph_validated'` while owed, when its
  piece came and from where (`register` when the document's source is the registry), the
  refusal's code and message (never the internal note), the messages of its thread, the links
  proposed for the ownership chart, and `can { provide, replace, assign, waive, write }`;
  `replace` holds for a piece refused, received, or in review until 1vest accepts it (amended
  2026-12-13, D1 (suite) v29 point 1): the frozen prototype prevails over 6.3, so `documents`
  replaces an entity's piece in review while the file is the team's (`OPEN_TO_HOLDER`); it is
  received again and the team sends its section again. A file gone whole replaces only what
  1vest reopens (state 3). Neither
  `provide` nor `replace` on a declared change's self-certification, certified in the file. The
  file gives `submittedAt`, its latest sending as the vehicle's read dates it (a submission, or
  the answers that sent it back; none after a review 1vest reopened), while it is `submitted` or
  `in_review` (« Dossier envoyé à 1vest le … », v29 point 3).
  `acceptedAt` is the day it was accepted or waived. `why` is not served: it is a text, the
  portal's key by kind (rule 1). `partial` is null here: #721 28.7 grants `document.person_id`,
  set when a piece is given for a person on INV-64, and `partial` computed from it; both are built
  with INV-64, which owns that write (until then a piece counts for no one).
- **The due date** is `requirement.due_on` (migration 0072, of its own; 0073 adds the waiver), set from the request when compliance
  asks an item (BO-24, #969); unset, the item's creation day in Paris plus
  `work_queue.request_due_days`. `graph_validated` is computed: the beneficial owners'
  declaration while a link of the entity's chain is proposed.
- **The team**: the grants in force on the group, the entity and this subscription, viewers left
  out, one line a person with the highest role; an account whose only grant is on this
  subscription is `outside_adviser`, with its end; `officer` is the office the identity block
  gives the person (`president`).
- **The items exist from the choice of the entity**: `chooseVehicle` (INV-60's « Continuer »)
  asks the file's items (a file not approved) and the order's, in the transaction that writes the
  entity's kind and after it (`askEntityItems`), so that the rules read the kind chosen. Another
  path that chooses an entity calls `askEntityItems` once its kind is written. An order chosen
  before this change, or a file already approved (all its sections complete or empty, refusal
  `nothing_to_send`), starts the KYB by the existing `start_kyb` action; what INV-61 shows then is
  asked of D1 (#723 point 22.7).
- **`POST …/entity-file/sections/{section}/review`**, by `file.fill`: every item provided or waived,
  and at least one received, while the order is in phase 2 (`vehicle_selected`, `kyb_in_progress`); the received ones go `in_review` and the line
  `entity_file.section_sent` is written. The first send starts the KYB (`start_kyb`, run in the
  same transaction by `actLocked`); the provider is asked outside the transaction (`askedOutside`).
  The draft file is submitted (`submitLocked`: screening, registers, `review_file`) by the send
  that leaves no item of the file or the order to provide or to send, so the blocks of the
  sections not yet sent stay open to the team (PRD 10.1, « a checklist, not a tunnel »; #721
  28.11: proposed by #573 on #721 and built without an answer, as this lot's decision). The same
  holds for a decision that settles the last open item (accepted or waived) once the order's
  sections went (`decideRequirement` → `submitIfSettled`, screened by the route's provider; the
  order then the file locked before the item, as `sendSection` takes them); a file still
  incomplete stays a draft. Counted: the order's items too,
  a piece received and not sent, and a waiver asked. Any other send gives compliance a
  `requirement_received` task: it
  decides the pieces in review (no file status needed), and asks by a request once the file is
  in review. 409 `items_missing`, `waiver_pending` (only waivers
  asked remain: a waiver asked is neither provided nor waived), `already_in_review` (nothing new),
  `nothing_to_send` (a section without items, or complete); the read gives the same code before the click.
- **INV-62's answers hold the identity section** (amended 2026-12-13, investor PRD 10 INV-62): the
  answers live in the `identity` block under `answers` (`saveBlock`, the register's facts read
  only). While the file is open to the team (`OPEN_TO_HOLDER`), an answer owed refuses the send,
  the file's own submit and a settling decision with 409 `answers_missing`, read before the click;
  answers saved after the section's last send (timeline order) open it again and hold the
  submission until the next send. A file submitted, approved or closed owes no answer and keeps
  the codes above. A file that was a draft before INV-62 is submitted only once answered.
  Routes: `GET`/`PUT …/entity-file/identity` (`file.read`, `file.fill`) and
  `POST …/entity-file/identity/report` (`file.fill`, a file open to the team): a line, a compliance
  task `check_registry_report` and its notice; the back office has no screen for it yet (asked of
  D3), and nothing closes that task but compliance's task list.
- **The annual accounts are read on their line** (D1 (suite) v29 point 1):
  `POST …/entity-file/accounts-reading {requirementId}`, by `file.fill`, on the item received or
  in review, by the paper engine under the day's reading cap. In euros, for a year from 2000 to
  this one, each
  figure read gives its band at the MiFID II thresholds; the block's `accounts` takes them, the
  answers and their author kept (a new version, `pending_validation`; the file and the item read
  again under lock, a file sent or a piece replaced meanwhile taking nothing), with a line `entity_file.accounts_read` (its year and
  piece, no figure). Otherwise nothing is proposed, silently.
- **`POST /v1/investor/requirements/{id}/waiver-request {reason}`**, by `file.fill` on an LP
  entity's item still to provide (`requested` or `expired`; a refused piece is replaced, never
  waived, so no refused piece stays on a waiver): status `waiver_requested` (enum value and `waiver_request_reason`, with a check
  that the reason is there), a timeline line, a compliance task `decide_waiver_request`. Compliance
  waives it as before, or refuses it (`reject` with a message): the item is `requested` again and
  the message goes to whoever asked, by the item's request (as a refused piece's, D3 v123); deciding
  it either way asks `requirement.waive`, on an order's item too. The
  task ends once no waiver of the file waits. A file, or an order, waits on such an item.
- **`GET`/`POST /v1/investor/requirements/{id}/messages`**: the thread is the messages of the
  requests tied to the item; a post goes into its open request, which stays open (answering is
  `answerRequest`'s), tells the person who asked, and gives compliance an `answer_item_message`
  task (a team's message nobody at 1vest would otherwise see). With no open request: 409
  `no_thread`, and `can.write` is false.
- **`POST /v1/investor/requirements/{id}/assignee {userId}`**: 409 `not_on_team` for anyone
  outside the preparers and signatories of the entity and the outside advisers of its orders, then
  the existing `assignRequirement` (also served by `PATCH requirements/{id}`, 400
  `not_in_the_team`), which holds the same team: one write path (#721 28.10).
- **Every write on an item, the file's or the order's, asks `file.fill`** on the entity's current
  file, as the read's `can`; an item of a former file is no one's.
- **The outside adviser** (#721 28.8, `institutional/outside.ts`): a subscription-scope grant
  with `subscription.fill` on an institutional order of the entity, not closed, while it lasts,
  reads, assigns, provides, replaces and asks a waiver on the items of the entity's current file
  and of that order, and is an addressee. Providing goes by the upload routes: `prepareUpload` and
  `registerUpload` accept him for a piece naming such an item (`requirementId`, now also read by
  `POST documents/uploads`), and for nothing else of the file. Writing in a thread and sending a
  section stay `file.fill`'s: the grant lists neither, and « nothing else of the entity's file ».
  D1 (#723 point 22.1) offers him as no addressee: the portal follows the frame, core keeps the
  right.
- **No cap added** (#721 28.9: none, agreed).
- **The compliance notice is the write path's row**: a `TASK` notice, in the line's transaction;
  `TASK` sends no e-mail by its spec, so no `outbox_message` row is written for a staff task.
- **An item asked by a request takes the request's due day** (`dueOn`, or the queue's default
  counted from the request): the « Avant le … » the team reads is the request's.

## Consequences

- The investor portal builds INV-61 on this read alone (`phasePath(id, 'entity_file')`).
- The back office reads `waiver_requested` items and the two new task kinds; it decides a waiver
  with the existing `requirements/{id}/decision`, which no screen offers yet (needs-design #1000).
- Until the portal follows `phasePath(id, 'entity_file')`, an LP's line names phase 2 with no
  page: the core and portal pull requests merge together.

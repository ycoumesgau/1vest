# The compliance copilot's reads and its draft request (BO-46, BO-24)

Status: accepted (1 December 2026) by the session of the external workstream « Claire copilot »
(#437, step 1). These are API shapes the owner leaves to the sessions (standing rule of 30
November). It adds to `2026-11-26-domain-api.md` (two routes) and to Claire's core (#422,
`apps/core/src/domain/assistant/`). No migration: `ai_proposal` and `ai_conversation.context`
already exist.

## Context

BO-46 puts a copilot beside BO-41's file review. It summarises a file, lists its
inconsistencies and what is about to expire, and explains a possible match of the screening.
It drafts a targeted request, which the person opens in BO-24 and sends themselves. Foundations
11.2 name these tools: `summarise_investor_file`, `cross_check_file` and
`explain_screening_hit`, and the proposal `draft_request`. Foundations 11.1, rule 3: a proposal
is the copilot's, and its acceptance or dismissal is the person's, logged as such. The
copilot never decides, never writes in the file and never sends.

## Decision

- **Three read tools, back office only**, in `assistant/copilot.ts`. Each reads the file through
  `getFile`, so under `file.read` (compliance and the middle office) and its own rules: the
  screening's hits are given only with `screening.decide`. None gives the risk level, the
  vigilance level or the score. A tool's subject defaults to the file in the conversation's
  context (`{ file }`), else to a holder's name or an id.
  - **The automatic reading's proposal is never given.** Its decision and reason are left out
    (foundations 11.2, `propose_item_decision`: shown as « Lecture automatique », and the
    copilot never presents it). Instead, `differsFromDeclaration` gives what the reading's
    comparison found to differ (holder name, birth date, address, type of document), as a fact.
  - **« Expires soon » means three months**, the investor PRD's « lead time before an identity
    document expires » (a BO-94 parameter not seeded yet). The window runs from today to the
    horizon, both included, and a month's end is kept.
  - The summary lists the holder's subscriptions, each with `canRequest` (`request_info` for
    the session). This lets the middle office draft on a subscription from the file.
- **One proposal, `draft_request`**, kept as a row of `ai_proposal`:
  - Fields: `tool = 'draft_request'`, `status` (proposed, accepted, rejected), the conversation,
    the holder, and `content`.
  - `content` holds `{ target: 'file' | 'subscription', targetId, subject, addressee, summary,
    message }`.
  - `subject` is one of `{ kind: 'piece', piece }`, `{ kind: 'line', line }` (a subscription's
    control) or `{ kind: 'free', text }` (160 characters at most).
  - A file's request goes to the investor, as BO-24 offers it.
  - It is checked as BO-24 would open it for the session. A file needs `file.decide` and a
    status of `in_review`, `info_requested`, `approved` or `update_due`. A subscription needs
    `request_info` among its actions.
  - Only a conversation opened from a file holds the tool (`draftsHere`). That copilot is the
    one surface that shows a draft.
- **Routes**, under the domain API's rule for writes:
  - `GET /v1/backoffice/assistant/proposals/{id}`: the author's own draft, while its subject is
    still readable; else 404.
  - `POST /v1/backoffice/assistant/proposals/{id}/actions/{accept|dismiss}`, with these answers:
    - a decision is taken once; a second one is 409;
    - an acceptance is 409 when BO-24 no longer opens the request, and 404 when the subject is no
      longer read;
    - a dismissal is 404 when the subject is no longer read;
    - any other action is 404.
- **Timeline**: each step writes its line in the same transaction, staff only, without the
  draft's words.
  - `copilot.draft_proposed` goes on the proposal.
  - `copilot.suggestion_accepted` (source `ai_proposal_accepted`) and
    `copilot.suggestion_dismissed` (source `in_app`) go on the file or the subscription, so
    that its « Historique » shows them. Their `after` holds `tool`, `proposalId` and the
    draft's `subject` (a piece or a control line; a free subject by its kind alone, since its
    text is the copilot's words and every staff reader of the file reads the line), never its
    message or summary: the history line names what was asked about (D3 v149, state 9), with
    the record's copilot as its source; a line without a subject reads as before.
- **A request sent while its draft is still offered dismisses the draft.** The back office
  carries the draft's id with the form and dismisses it once `core` has accepted the request.
  This second call is best effort: if it fails, the draft stays proposed and is still offered.
  A request sent from a taken-up draft is the person's own text, recorded `in_app` like any
  request; the acceptance line records that the copilot wrote it.

## Reasons

- `ai_proposal` already held a proposal and its decision, so no table or migration is needed.
  The tools reuse BO-41's and BO-24's rights, so no right was added and nothing under `access/`
  changed.
- A route per action follows `2026-11-26-domain-api.md`.
- The draft is offered only where it can be shown. A draft written on the copilot's page would
  have been logged with no way to open or dismiss it.

## How it is held

- `apps/core/src/domain/assistant/copilot.db.test.ts` checks:
  - that no tool of the back office's copilot writes a status or a field, by a digest of every
    `app` table;
  - the catalogue, by audience and by context;
  - the prompt rule;
  - each tool's answers and refusals;
  - every refusal of the draft;
  - that decisions are taken once, the 404s and 409s, and the lines with their sources;
  - the middle office drafting from the file on a subscription.
- `apps/core/src/domain/assistant/copilot.test.ts` checks the expiry window, what differs, and
  `monthsAfter`.
- `apps/core/src/api/copilot-routes.db.test.ts` checks both routes, end to end.
- `apps/backoffice/src/app/(espace)/copilot-settle.test.ts` checks that a sent request dismisses
  its draft.
- Not held: the draft once per turn is asked in the prompt only. A turn may call the tool up to
  its step limit, each call a proposal and a line. Nothing is sent without a person. The panel
  offers every draft an answer wrote, each with its two ways out.

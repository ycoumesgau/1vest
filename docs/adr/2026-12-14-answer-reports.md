# Reporting one of the assistant's answers

Status: accepted (2026-12-14, issue #1106). The behaviour is the design's (D1 suite v40
`SignalerReponse`): a person reports one of Claire's written answers, once, with a reason; the
report keeps the answer's text and outlives the conversation. The owner asked for the minimum
Google Play needs (14 December 2026): the report is stored, and no screen reads it yet. The form
below is the building session's.

## Context

Google Play asks an app whose AI generates content to let a person report it from inside the
app. Claire answers in the three portals and the mobile shell, through one chat.

## Decision

- Table `ai_report` (migration 0081): the person, the audience, the conversation and message
  (both set to null when they are deleted, by the person or the purge), the answer's text,
  the reason (`offensive`, `wrong`, `other`) and details of 1 000 characters at most. One per
  person and message.
- `POST /v1/{audience}/assistant/conversations/{id}/reports` `{ answerHash, reason, details? }`.
  The chat names the answer by the SHA-256 of its words (its text parts joined, spacing
  collapsed): a streamed answer's id is the browser's, and a long answer's words would pass the
  portal's bound on a body. `core` finds the person's own written answer with that digest; none
  is not found, and the dialog says to try again. A second report of it answers the first.
- The history marks a reported answer (`reported: true`); the timeline says, to the staff only,
  that an answer was reported and why, with no words.
- Erasing one's account deletes one's reports (`2026-12-14-account-erasure.md`).
- A report lives while its conversation does, then twelve months from its making (ninety days
  for the staff's) if that is later (`retention.ts`), by the daily run's purge, which writes its
  own staff row. An adviser's report may quote an answer about a client: it follows the
  adviser's conversation, not the client's erasure.
- Two sends of one report (two tabs) make one row: the insert gives way on the unique index.
- No screen reads a report's words, and no e-mail goes out: the dialog says so. The back
  office's audit log shows that an answer was reported, and why, as any staff-only row. A list
  of reports is a later request, if the owner wants one.

## How it is held

`apps/core/src/domain/assistant/reports.db.test.ts` (one per answer, the mark, outliving the
conversation, the reason asked, the bound on details, another person's conversation, the digest
the chat computes, the bound at exactly 1 000, a spoken answer refused, the purge),
`account/erase.db.test.ts` (reports erased), `packages/portal/src/assistant/
relay.test.ts`, `report-answer.dom.test.tsx` and `assistant.dom.test.tsx` (the control on a
finished written answer only, a spoken one without it, the mark read back).

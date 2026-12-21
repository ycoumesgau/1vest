# Claire's conversations: how long they are kept

Status: accepted (2026-12-01, the core track, on issue #454 of the workstream « Claire in the
three portals », #436). The periods are the frames' (D1 `Assistant`, D3 `BO-47-copilote`, D2
v156 `PAR-70-conversations`). Counting them from the last question, not from the opening, is
the core track's reading of « conservées douze mois » for a conversation still in use: one
counted from its opening would vanish while the person writes in it.

## Context

The portals tell the user how long a conversation is kept: « Vos conversations sont conservées
douze mois » (investor and adviser, PRD 10, 9.6) and « Vos conversations restent 90 jours » (the
staff's copilot). `app.ai_conversation.expires_at` existed, read by every route, but nothing set
it and nothing purged what had passed it.

## Decision

- **The end** is written when a conversation opens and moved at each question: twelve months
  after the last question for an investor or an adviser, ninety days for the staff
  (`assistant/retention.ts`). A conversation in use is kept; one left alone ends.
- **Past its end** a conversation is already unreadable by every route (list, read, turn, the
  video session's turn): 404, as before.
- **The scheduled run** (`schedule/run`, `runFileSchedule`; the platform's scheduler each
  night, `2026-12-06-scheduler.md`, or an administrator) deletes them, messages and all, as a
  deletion by their user does; a proposal made in one keeps its decision without it. Each
  writes a staff-only row `assistant.conversation_purged`, with no words. The report counts
  them (`conversationsPurged`). A conversation opened before its end was written has none: it
  ends twelve months after its last message, the longest period.

## Consequences

- Between its end and the next run a conversation still exists, but no route reads it.
- The timeline keeps that a conversation existed and when it was purged, never what it said.

## How it is held

`apps/core/src/domain/assistant/assistant.db.test.ts`: the end by audience, moved by a question,
and the run's purge (messages, the row, the other user's conversation kept), and one with no end.

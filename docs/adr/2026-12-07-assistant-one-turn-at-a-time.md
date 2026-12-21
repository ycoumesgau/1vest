# Claire answers one question at a time in a conversation

Status: accepted (2026-12-07); the video worker asks again on a 409 (`2026-12-08-video-assistant-turns.md`). The technical form of a contract and a schema with no product
stakes, the sessions' to decide (the owner's delegation of 30 November 2026, 12:46 UTC, restated
in the project's instructions); the owner's report of 7 December 2026 on lot 4 (#144): a question
asked again while the first was being answered gave two whole answers, each ignoring the other.

## Context

A turn (`POST …/assistant/conversations/{id}/turns`) read the history, kept the question, then
streamed the answer, kept only at the stream's end. Nothing stopped a second turn on the same
conversation meanwhile: from another tab, from a page reloaded during the answer (a deployment
reloads it), or from the video session's worker. Each read a history without the other's
answer. The portal blocked a second question only in the tab that asked the first.

## Decision

- **A lock column**, `app.ai_conversation.answering_since` (migration 0060): set, in the same
  transaction that locks the conversation's row, checks the day's cap and keeps the question;
  cleared when the turn ends, however it ends (its answer whole, an error, the reader gone), in
  the transaction that keeps the answer as far as it went. A lock older than a turn's bound
  (`TURN_LOCK_MS`, the turn's timeout plus 30 s) holds nothing: a server stopped mid-turn
  leaves no conversation shut. The pooler `core` uses (transaction mode) keeps no session, so
  an advisory lock could not outlive the first transaction.
- **A spoken turn its caller gives up stops** (second video trial, 8 December 2026: the worker
  cut its request within a second, and the turn ran 30 s more with the conversation shut, so
  the next question got the 409 and its answer was never said). The worker's route
  `…/conversations/{id}/spoken-turns` alone has `supportsCancellation` on Vercel
  (`apps/core/vercel.json`): its request's signal fires when the worker goes, even before the
  response's headers. The turn then stops its model and tools, and its end keeps what was said
  and frees the conversation, kept alive by `after`, even when nobody reads the stream. A video
  question given up before any word of hers is forgotten, her reads with it: the worker sends
  the user's words again, whole. A question waiting for the lock stops waiting. The portals'
  turns stay on `…/turns`, without it: a page reloaded does not stop its answer, which the
  portal follows (Vercel ends a cancelled function whether or not it listens).
- **A question that comes while a turn is under way** waits for it up to 3 s (an answer about
  to end), then is refused: 409 `wrong_status`, `status: 'answering'`. Nothing of it is kept.
  `wrong_status` keeps its meaning, the action does not fit the conversation's state now. A
  question that waited is kept at the hour it is written, after the answer it waited for.
- **`GET …/assistant/conversations/{id}`** says `answering: true` while a turn is under way.
  The portal then shows « L'assistante prépare sa réponse », reads the conversation again
  every 2.5 s until the answer is kept, sends no question meanwhile, and after the turn's bound
  (or a turn that ended with no answer kept) shows the drawn error with « Réessayer ». A 409
  gives the question back to the field and follows the turn under way.
- **The model's reasoning** is neither streamed nor kept: nobody reads it, and kept it was sent
  back to the model at every later turn (a Mistral Large 4 answer in production held up to
  11,000 characters of it, in `app.ai_message` on 7 December 2026).
- **The history a turn reads** is the one the lock's transaction reads: the answer before is
  always in it. A question is kept after the last message of that history, whatever the clock
  of its request. Reasoning is dropped from earlier turns only; within a turn the model's steps
  keep what the SDK gives them (Gemini's thought signatures included). That Gemini accepts a
  history without the reasoning of earlier turns is to be confirmed when #860 is switched on
  again.

### Limits, accepted for the demonstration

- What serialises two turns is the domain's write lock, which `atomically` takes first; the
  row lock is defence in depth, and so is `begin`'s check of the user (the route checks it).
- A waiting question tries again every 250 ms for 3 s, each try a transaction under that write
  lock: not capped further, at the demonstration's traffic.
- A turn's release that fails (the database unreachable at that moment) leaves the lock until
  its bound, 150 s. A throw before the stream exists releases it at once.
- The lock's bound (150 s) is shorter than the function's (300 s): a tool that ignores the
  stop signal and runs past the bound may let a second turn start, and the first answer is then
  kept after the second question.

## Reasons

- A queue would answer both questions, the second without the person having read the first
  answer; the owner's complaint was two answers. Refusing, and showing the answer under way,
  is what a person expects from a conversation.
- A column rather than a separate table of locks: one row per conversation already exists and
  is locked by every turn; the read that serves the portal reads it for free.

## How it is held

`apps/core/src/domain/assistant/assistant.db.test.ts`: a second question refused while the
first is answered, nothing of it kept, the next one reading the answer before; a question that
waits for an answer ending; the lock freed when the reader goes and ignored past its bound; no
reasoning kept or read back. `packages/portal/src/assistant/assistant.dom.test.tsx`: the turn
followed after a reload, a read that failed tried again, the error at the bound, the 409.

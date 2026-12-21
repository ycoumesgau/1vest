# Claire's ready views: the frequent views written once, picked beside her answer

Status: accepted (2026-12-08, the session of « Préparer les vues types de Claire », on lot 4,
#144). The owner's idea of 8 December 2026, after his test of the video session: the usual views
(the portfolio's breakdown, the look-through view and a few others) built mechanically, without
the model, and picked by Claire, `render_view` staying for a view made to measure. Which views,
and the form below, are the session's (the owner's delegation of 30 November 2026: the technical
form of a contract).

## Context

A view came one model step after her words (`2026-12-07-assistant-turn-latency.md`): 1.5 to 8 s
with Gemini 3.8 Flash `low`, more on Mistral, and the model wrote the whole specification at each
turn. In the video session the stream ended only after that step: the owner waited a long time
for a view, and saw one appear late, beside an answer to another question. The questions of a
demonstration are mostly the same few.

## Decision

- **The views** (`apps/core/src/domain/assistant/ready-views.ts`), each an ordinary
  specification of `render_view`, its components filled by the read tools with no input, under
  the session's rights; titles in `packages/i18n/src/ready-views.ts`:
  - investor: `portfolio_allocation` (key figures, value by fund, by strategy), `look_through`
    (estimated exposure by sector, company, country), `positions` (table), `operations`
    (timeline), `subscriptions` (table);
  - adviser: `clients_value` (value per client, chart and table).
  None for the back office: its questions name a file. A view that needs a subject (a fund, a
  client, a year) is not ready: the model draws it.
- **The pick.** At a turn's start, beside her answer, `core` asks the turn's model one short call
  (`pick_view`, forced, the words of the last six messages, no tool result): which ready view
  shows what the last message asks for as a whole, or `none`. Any failure, or no answer within
  2.5 s of her last word (15 s in all), is `none`.
- **Shown with her words.** When her answer is written and a view was picked, `core` fills it
  and streams it as a call of `render_view` (`toolCallId` `ready-<uuid>`,
  input the specification in the session's language): the portal draws it, pins it and prints
  it as any view. A view refused (out of the session's rights), empty (no position, nothing
  published: no line, or figures all at zero) or whose reads fail is not shown, never an error,
  and the model may draw one. The portal's waiting line does not say « Je prépare une vue… » for
  a view that comes already drawn: it says « Je termine ma réponse… » while the questions to ask
  next are asked.
- **Then.** With a ready view shown, the chat's second part offers `suggest_follow_ups` alone;
  the video session's turn ends with her words. Without one, the turn is as before, but for the
  wait of a late pick (below).
- **Never sent back to a model.** Like the reads made beforehand, a ready view's call is left
  out of the history a later turn sends: its id is not a provider's.
- **Logged** (`assistant: ready view <id> in <ms> ms`, `late`, `refused`): never a word.

## Limits, accepted for the demonstration

- One more model call at each turn of an investor or an adviser (a few hundred tokens), counted
  in no cap: the turn is.
- The pick reads the words, not her answer: it may show a view her words do not speak of. It
  answers `none` in doubt, and a refused view shows nothing.
- Her words still come first: the view never comes before them.
- A pick late after her words costs the turn up to 2.5 s before the model's own view (and, in
  the video session, before the turn ends). Under a saturated Gemini the pick goes through the
  same fallback as the turn (`assistant/model.ts`): a generated call has no first-part bound, so
  a saturated pick is mostly late, and a 429 it meets starts the five-minute Mistral cooldown
  for every call, as the turn's own would. The log line (`late`, `in <ms> ms`) is to be read
  after deployment: nothing of it was measured against a live model.
- The cost of the pick, estimated, not measured: about 700 tokens in and 20 out per turn (its
  instructions, six messages of 2,000 characters at most), a small part of a turn's own prompt,
  which carries the tools and the reads made beforehand.

## How it is held

`apps/core/src/domain/assistant/ready-views.test.ts` (each view a valid specification from its
audiences' tools with no input; the pick forced, `none`, no call without a question or a view);
`apps/core/src/domain/assistant/ready-views.db.test.ts` (each view filled from the seed; a view
picked shown after her words, kept, pinned, not sent back; the second part without
`render_view`; a video turn ending with her words; `none`, a failed or late pick, a view out of
reach or an answer with no words leaving the view to the model; no pick in the back office);
`ready-views-failure.db.test.ts` (reads that fail: no error, the answer whole);
`packages/portal/src/assistant/turn.test.ts` (the waiting line under a ready view).

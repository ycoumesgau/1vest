# Claire's answers on screen: a button, follow-ups, a pinned view and its PDF

Status: accepted (2026-12-01, the core track, on issues #447 and #448 of the workstream « Claire
in the three portals », #436). The screens are the frames' (D0 v103 `ChatPanel`, D0 v104
`ViewPdf`, D1, D2 v156, D3); the routes and the stored shape are the core track's technical form.

## Context

An answer of the assistant may hold a view (`render_view`), a screen to open, or questions to
ask next. The portal draws them from the parts of the answer; a view can be pinned to the home
of one audience and printed. Nothing of this may give the model a figure, a right or a screen of
its own.

## Decision

- **`open_screen`** `{ screen, id?, filter? }`, every audience, a closed list of screens:
  investor `portfolio`, `operations`, `documents`, `subscription` (id), `fund`;
  partner `client`, `household`, `subscriptions`, `fund`; back office
  `worklist`, `subscriptions` (filter `in_progress` by default, `to_check`, `awaiting_onevest`,
  `mine`, `all`), `subscription`, `investor`. Only the screens a portal has built (#496): the
  investor's `look_through`, the adviser's `meeting_pack` and the back office's `fund` join
  with the pull request that ships their page, and the prompt's examples are each audience's
  own. Its output, in the part
  `tool-open_screen`, is the target checked by the screen's own read, ids resolved
  (`{ screen, id, filter }`), or `{ error }`: the portal draws « Ouvrir … » only for a target.
  The model reads that a button is offered; it never opens a screen.
- **`suggest_follow_ups`** `{ questions }`, chat only, one to three: the part's output is
  `{ questions }`, drawn under the answer. It is asked, with `render_view`
  (alone when a ready view is shown, `2026-12-08-assistant-ready-views.md`),
  only once her answer is written, and never without words of her own
  (`2026-12-07-assistant-turn-latency.md`): a turn never ends with suggestions alone.
- **A pin.** `POST /v1/{audience}/assistant/pins` `{ conversationId, toolCallId, component? }`
  pins one chart of the `render_view` call of one answer of the user's own conversation, by its
  place in the view (the owner, 8 December 2026: one pins a chart, not every chart of an answer
  at once); without `component`, the whole view, as pins made before. The chart is kept alone,
  its title the pin's (the view's when it has none); 400 `component: index` for a value that is
  no place (an integer from 0 to 5, a view holding six components at most), `not_in_view` for a
  place the view does not have. The portals pin each chart of a view of several from its
  caption, and a view of one chart, or of several with none, from its foot (D0 v144). 201 `{ id, title, pinnedAt }`; the same chart of the same call pinned again
  answers its pin, 200, never a second row (#491), before the view
  is read again, so even when her rights no longer fill it; 404 for a
  conversation not hers, 400 for a call that is not a view or a view her rights no
  longer fill, 409 `max_pins` past twelve on one home, its body carrying `max` (#510). `GET`
  lists her pins of that audience, oldest first, with `max` beside `items`, each `view` filled
  now (a `ResolvedView`, or `{ error: 'view_refused', reason, reasons }`, `reason` one of
  `out_of_reach` (a tool finds nothing of what the view names under today's rights),
  `no_data` (nothing of that kind here) or `invalid` (the view cannot be drawn, or its input
  names no single thing, as `which_holder`), the first that applies, #510; `core` cannot know
  that rights changed, only what holds now; a view stored in an answer before carries no
  `reason`, read as `invalid`); `?fill=false` answers the titles alone, without
  `view`; each with the answer it came from, `conversationId` (null once the
  conversation is gone), `toolCallId` (#491) and `component` (null, the whole view); `DELETE …/pins/{id}` unpins one.
- **What a pin keeps** (`app.pinned_view`, migration 0032): the specification (tools, inputs,
  datasets), never figures; the audience whose home shows it; and the answer it came from
  (`conversation_id`, set to null when the conversation is deleted or purged, and
  `tool_call_id`, and `component`, migration 0071). The user's words are not copied: the PDF quotes the question while the
  conversation lives, and prints none after. Pinning and unpinning write a staff-only row with
  no words.
- **« Exporter en PDF »** (D0 v104 `ViewPdf`): `GET …/assistant/pins/{id}/pdf` for a pin,
  `POST …/assistant/views/pdf` `{ conversationId, toolCallId }` for a view in an answer, both
  with `locale`; `application/pdf`, `inline`, `private, no-store`, named
  `onevest-vue-<titre>-<AAAA-MM-JJ>.pdf`. The view is filled at the request, under the
  session's rights, and the document says that moment; another user's pin or conversation is a
  404. Nothing is stored: a new export reads again.
- **Twelve pins per home** (409 `max_pins`): each pin reads its tools again at every drawing
  of the home, up to six components each; twelve keeps a home under a hundred reads.
- **A breakdown ranked** (the owner, 8 December 2026): every series a view draws comes largest
  first, with no line at zero, whatever order its tool read it in; the look-through's companies
  are one line each, their exposures added across funds. On screen a bar chart, a donut or a
  treemap shows its first ten lines and « Voir plus (n) » the rest (« Voir moins » folds them);
  each component of a view sits in its own block, a rule between two. A report's own « Autres »
  (« Other ») reads last, whatever its size. The portals rank a series again as they draw it, so
  a view kept from before (a conversation reopened) reads so too; a treemap lays its tiles in
  reading order, largest top left, then to the right and down, each in one of the six data
  colours. A home sets its pinned charts two by two from 720 px of its area, a view pinned
  whole across with its charts side by side, and shows each pin's title at once, its body a
  skeleton while its figures are read (D0 v146).
- **Every line on paper.** What the PDF prints as a table (`data_table`, `treemap`,
  `timeline`) keeps every line of its dataset; a chart is cut at forty lines as on screen
  (`cut`), and then prints no total or share, and says so.
- **Totals and shares.** A table's total is printed only for the columns its tool names as
  adding up (`sum`), a series' shares and total only for euros, percentages and counts.
- **The fund card** names the class of the latest NAV (first by code on a tie) and points to the
  fund by the name the space shows (`shortName`).

## Consequences

- A conversation is the user's in every audience, but a view is filled under the session's
  rights: the same user in another audience gets a refusal, not another audience's figures.
- The PDF is not tagged for accessibility (PDF/UA), as the other PDFs of the platform.

## How it is held

`apps/core/src/domain/assistant/assistant.db.test.ts` (a pin filled again, its question read
live and gone with the conversation, another user's or audience's pin and answer refused, the
home's count; the same answer pinned again and another view of it, a pin's `conversationId` and
`toolCallId`; `max` and `fill: false`; a refusal's `reason`; the screens offered and the prompt's examples), `apps/core/src/api/assistant-routes.db.test.ts`
(201, then 200 with the same pin; the titles alone and `max`; a full home's 409 with `max`) and `apps/core/src/domain/assistant/view-pdf.test.ts`
(every component, the totals by `sum`, a cut dataset, the fund card, the file name).
`apps/core/src/domain/assistant/pins-chart.db.test.ts` holds a chart pinned alone (its place
kept, each chart its own pin beside the whole view, two clicks one pin, a place out of range
refused before any read); `apps/core/src/domain/assistant/labels.test.ts`, one line per label in
a breakdown; `packages/portal/src/assistant/chart-pin.dom.test.tsx`, a chart's own « Épingler »
and its states.

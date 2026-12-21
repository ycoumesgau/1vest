# A turn of Claire: what she knows beforehand, and her words before her view

Status: accepted (2026-12-07). The owner's choices of 7 December 2026 on lot 4 (#144), after
his report that an answer took too long (written and spoken): the portfolio and the actions
waiting read before the model (« Oui, précharger »), and her words before her view (« Les mots
d'abord »). The form below is the sessions' (the owner's delegation of 30 November 2026,
12:46 UTC). Model routing (a lighter model for simple questions) was set aside by the owner.

## Context

A turn was a loop of model steps: each read, the view, the screen offered and the suggestions
could each cost a step. A read takes 25 to 100 ms; a step of the model 1.5 to 8 s (Gemini 3.8
Flash with `thinkingLevel: 'low'`), more with its default thinking or Mistral Large 4. On the
two questions measured on 7 December 2026 (« Où en est ma souscription ? », « Quelle est la
répartition de mon portefeuille ? »), Gemini `low` took four steps and wrote its first word
after 7.7 s, its view and suggestions asked before any word of its own.

## Decision

- **Read beforehand.** At a turn's start, `core` runs `get_portfolio` and `list_my_actions`
  with no input, under the session's rights, when the audience has them (`preload.ts`). A
  refusal (`which_holder`: an adviser's portfolio names no client), an error or a result over
  12,000 characters is left to the model. The results are given with the instructions, as JSON,
  with the rule not to call these tools again with no input. Not as tool calls in the history:
  a call made in the current turn would need the provider's own signature (Gemini 3).
- **Their chips.** A result read beforehand joins the answer, as the call it would have been
  (`toolCallId` `preload-<tool>`, just before the answer's end), only when her words name what
  it holds: one of its funds, codes or labels, or one of its amounts of 1,000 or more written to
  the unit, its cents and separators aside (French and English). An answer that used none of it
  shows no chip for it. These calls are not sent back to the model in later turns: each turn
  reads its own, and their ids are not a provider's. The video session's worker is to say no
  step phrase for them (the thread « Brancher l'assistante vidéo au portail », point 5).
- **Her words first.** A turn has two parts. First her answer: her reads, a screen offered
  (`open_screen`, checked before her words say « Je vous propose d'ouvrir … »), then her words,
  with every tool but `render_view` and `suggest_follow_ups`; its last step calls no tool (#461).
  Then, when she wrote words, one step with those two tools alone (without `render_view` when a
  ready view is shown, and none in the video session then: `2026-12-08-assistant-ready-views.md`), asked by a question of its
  own that is never kept nor shown: what it writes is not shown either. A view refused there (by
  its input or by the server) gives one more step, with `render_view` alone. A failure there
  shows nothing under the answer, never an error: the answer is whole. Her words never announce
  a view, which may not come; it appears under them, or beside the video.
- **Steps.** The answer has the turn's steps less two (six of `MAX_STEPS`' eight): the copilot's
  longest chain (summarise, cross-check, explain a hit, draft, then words) takes five; the two
  others are the view's.
- **Reads together.** The instructions ask her to call the reads she needs in one step.

### Limits, accepted for the demonstration

- Two reads more at each turn (about 100 ms) and their JSON in every prompt, used or not. That
  JSON carries what the reads carry (a holder's name, a task's subject): the same data the
  model reads by its tools, given with the instructions rather than on demand.
- The figures read beforehand are those of the turn's start; a write cannot happen during a
  turn (Claire writes nothing).
- Whether her words used a result is guessed from them: a figure she rounded to the thousand
  (« environ 125 000 € ») shows no chip. Never a chip for a read she did not make or have.
- The second part costs a model step on every answer, as the suggestions' own step did before:
  fewer steps before her first word, not fewer in all.
- In the video session, the stream ends one model step after her last word (but with a ready
  view, `2026-12-08-assistant-ready-views.md`): a question asked in that gap ends the turn before
  its view is shown beside the video.
- A model may still call a read it was given (Gemini did once in four turns on 7 December 2026).

## Reasons

- A step saved is 1.5 to 8 s; a read made for nothing is 25 to 100 ms. The two reads chosen
  answer the most frequent questions of an investor's space.
- The instructions alone did not put her words first: Gemini `low` asked for its view and its
  suggestions before any word in both measured turns. Splitting the turn makes it hold whatever
  the model.

## Measures (7 December 2026, Gemini 3.8 Flash `low`, AI Studio, one run each)

| Question | Before: steps, first words | After: steps, first words |
| --- | --- | --- |
| « Où en est ma souscription ? » | 4, 7.7 s | 3, 4.5 s |
| « Quelle est la répartition de mon portefeuille ? » | 4, 7.7 s | 5, 6.6 s (two reads it had, a view refused then drawn) |

One run each, from the cloud: an order of magnitude, not a benchmark. Not measured: Mistral
Large 4 (the model on `main` until the Gemini switch) on the final form, a turn's total time,
and the video session.

## How it is held

`apps/core/src/domain/assistant/preload.test.ts` (what joins an answer, what does not, the
lines given to the model); `apps/core/src/domain/assistant/assistant.db.test.ts` (the results
in the instructions and their chips only when used, an adviser's refusal left to the model, the
model not asked when the reader went during the reads, the tools of each part, words of the
second part not shown, a view refused then drawn again, no second part without words, the
answer's last step, the rules of the instructions).

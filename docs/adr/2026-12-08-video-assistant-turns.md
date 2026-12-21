# Turns and wait lines in the video session

Status: accepted (2026-12-08). The owner's second live call (8 December 2026, 12:28 to 12:33
UTC), his answer on the wait lines the same day, in words (« je pense pas qu'il faille les
supprimer… allonger un petit peu le délai… surtout… les varier… une petite couche d'analyse
sentimentale ») and on a card: « Petit modèle Mistral (UE) ». Amends
`2026-12-01-video-assistant.md` (said in parts), `2026-12-07-assistant-one-turn-at-a-time.md`
for the video worker (a 409 asked again), and, for one call, `2026-11-25-inference.md`.

## Context

The worker's logs and `app.ai_message` of that call: a question said with a pause to find a
word was cut in two at LiveKit's default end of turn (0.5 s); the worker stopped the first
half's request after 272 ms, but `core` went on and kept its answer, never said, while the
second half was refused (409 `answering`) and said as busy. First words came after 5 to 12 s.
The wait line, after 1.5 s of silence and the same three in turn whatever was said, sounded
mechanical; he heard « je regarde » even after telling her she had not answered.

## Decision

- **A turn ends after 1.2 s of silence** when LiveKit's end-of-turn model hears an end, 4 s at
  most (`ENDPOINTING`; LiveKit's defaults 0.5 s and 3 s): about 0.7 s more before each answer,
  against a question cut in two.
- **The user's words since her last answer are asked whole** (`lastUserText`): a question
  resumed after a cut is one question; a wait or step line, even cut by the user, is not an
  answer. Owed by lot 4 (branch `claude/claire-abort-turn-1796733821`, not on `main` on
  8 December): `core`'s `…/spoken-turns`, which the worker now asks, ends a stopped turn at
  once and forgets a question stopped before her first word. Until it is deployed, the first half is also kept and answered, unsaid, and the
  merged question waits for that answer: this lot merges after lot 4's.
- **A 409 `answering` is asked again**, 1 s after each refusal (`core` itself holds one up to
  3 s), 30 s at most (`BUSY_MS`), then said as busy; the turn's timeout grows by as much. In a
  video session the answer under way is most often the worker's own, already stopped and never
  to be said: the new question replaces it. If it is a written turn of the same conversation,
  the video question is answered after it, having read it, which the one-turn ADR's refusal
  was to prevent from happening blind; the written chat itself still refuses after 3 s. Worst
  case heard: one wait line, then silence until the other answer ends.
- **One wait line a turn, after 3 s without a word** (`WAIT_MS`), so 4.2 s after the user stops
  (the end of turn first), against 2 s before: « un petit peu » longer, still under the 5 to
  12 s measured, so it is said on most turns until `core` is faster.
- **Its family follows what the user just said**: figures, an explanation, a file or a step, a
  reminder or annoyance, thanks, or other (`mood.ts`). The worker asks Mistral Small 4
  (`mistral-small-2603`, pinned) on Mistral's EU host as the turn starts, with the key and
  client the speech engines already use, about 300 tokens a turn (a fraction of a cent); a
  family from a closed set, never free text, so every
  line said is a written one (`video_assistant.wait.<family>.<n>`, the owner's wording of
  8 December). Late (2.5 s), unknown or failed: `other`. The words leave the worker only for
  that host; the log keeps the family and the delay, never the words.
- **No line twice in a session** while its family has another; once all are said, any but the
  last.

- **The apostrophes the model drops are put back** (the third live call, 8 December: « d abord »,
  « c est », the letter spelled). `core`'s spoken rule keeps « no symbols » but asks for every
  apostrophe; the worker restores a lone elided word before a vowel or an `h` (`brain/elision.ts`),
  holding back only a word the next piece may complete. The written history keeps the model's words.

## Reasons

A longer end of turn costs less than an answer to half a question. A family, not a generated
line, keeps the brand guide's wording (7.2) and costs one short call that the wait hides. A
second use of the worker's exception to the inference decision, for one classification, is
smaller than routing it through `core`, whose turn is the slow part; Mistral's EU host is already on the
worker's closed list, where TypeSafe's Jev, also offered, is hosted in the United States.

## How it is held

- `agents/video-assistant`: `agent.test.ts` (endpointing), `assistant.test.ts` (words merged,
  `WAIT_MS`, a family's lines without repeats, `other` when late or failing), `mood.test.ts`
  (the pinned model, `other` on doubt, every family written in both languages),
  `brain/core.test.ts` (409 asked again, then busy; another 409 not; apostrophes restored across
  pieces), `brain/elision.test.ts`; `core`'s `assistant.db.test.ts` (the spoken rule).
- Not held by code: the families chosen on live speech (11 of 12 written test sentences right
  on 8 December, 0.75 s median from the sessions' cloud; script and figures in the project's
  files, `video-assistant/mesure-ton-mistral.*`); Mistral's retention for this call is
  the organisation's (zero retention, the owner, 29 November 2026) [V].

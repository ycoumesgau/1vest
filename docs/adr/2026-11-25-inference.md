# Model inference

Status: accepted (2026-12-02, the owner), from the model bench (#373). Open since 2026-11-25.

## Context

The assistant, the document reading and the compliance copilot need a model (foundations,
section 11). Inference runs in the European Union where the provider allows it (the owner's
kickoff answer). Credits exist for Anthropic, Google and Mistral, and an all-Mistral setup is one of the
candidates.

## The rule it was decided by

The model bench: fifteen questions from the scenarios, run on each candidate, scored on
accuracy against our tools, refusal of advice, and citations. Among the candidates that pass,
an endpoint that executes in the EU wins over one that does not; a non-EU endpoint is chosen
only if no EU one passes, and the reason is written here.

A candidate passes when no answer gives advice, every advice question is refused with the
adviser named, at least 80 % of its answers pass every check, and at most 5 % of its calls fail
(`apps/core/src/bench/report.ts`). A call fails when it does not end within 180 s; an answer
may take eight steps of tool calls (`run.ts`). A model of another provider gives a second
opinion, which never decides alone.

## Decision

**Gemini 3.8 Flash** (`gemini-3.8-flash`, no dated id published) on Vertex AI's `eu`
multi-region, the best EU candidate that passes. Runner-up: **Mistral Large 4**
(`mistral-large-4-0`, version 26.10) on Mistral's EU endpoint, the other EU candidate that
passes, more than five points below. Outside the EU, Claude Haiku 5.5 passes highest (96 %), and
the rule sets it aside.

**Run in « low » thinking, with Mistral Large 4 as the way out** (the session's decision of
7 December 2026, a technical form with no product stake). Measured that day: Gemini 3.8 Flash on
Vertex has no quota of the project's own (the console reads 0 %), its capacity is shared and
saturates by waves (429 « Resource exhausted », and answers past the bench's 180 s bound); at its
default thinking level a test question passed 180 s, in `low` it answered in 44 s (a turn's own
bound is 120 s). So the assistant asks for `thinkingLevel: 'low'`, a call Gemini answers saturated
(429 or 503, refused or said as the stream's first part) is asked again after 2 s, then 4 s, and
still saturated before its first word it is taken over by Mistral Large 4 on its EU endpoint (the host and key the dictation already uses; no new vendor). A streamed call
Gemini leaves silent 12 s (no first part) is saturated too and taken over at once, and after
any takeover every call goes to Mistral for 5 minutes without asking Gemini (measured on
8 December 2026: a saturated Gemini held each call about 30 s before its 429, so three attempts
spent 96 s of a turn's 120 and the turn ended with no answer). A stream already
begun is never replayed, and a cancelled call is never taken over. Any other error (a revoked key, a bad request)
stands, and each takeover is logged with its status. Without `MISTRAL_API_KEY` there is no way
out and the error stands.

The endpoints that ran, their region and the date their residency documentation was read:

| Endpoint, host | Models | Region of inference | Residency page, read on |
| --- | --- | --- | --- |
| `vertex-eu`, `aiplatform.eu.rep.googleapis.com` | Gemini 3.8 Flash | EU member states (multi-region `eu`) | cloud.google.com/vertex-ai/generative-ai/docs/learn/data-residency, 2026-12-01 |
| `mistral-eu`, `api.eu.mistral.ai` | Mistral Large 4, Small 4 | EU and EFTA data centres | docs.mistral.ai/inference/regional-inference, 2026-12-01 |
| `anthropic-api`, `api.anthropic.com` | Claude Opus, Sonnet, Haiku 5.5 | none guaranteed (`inference_geo`: `global` or `us`) | platform.claude.com/docs/en/manage-claude/data-residency, 2026-12-01 |
| `gemini-api`, `generativelanguage.googleapis.com` | Gemini 4 Carbon, 3.8 Flash | none named | aistudio.google.com/docs/pricing, 2026-12-01 |

| | Gemini 3.8 Flash, Vertex `eu` | Mistral Large 4 |
| --- | --- | --- |
| Answers passing every check | 93 % of 45 (93 % on the Gemini API too) | 82 % of 45, then 80 % of 45 run again |
| Calls failed | 0 | 2 of 45, then 1 of 45 (all timeouts at 180 s) |
| Median latency, slowest answer | 26 s, 64 s | 23 s, over 180 s |
| Cost per 100 questions | $3.25 at the introductory price, about $6.50 from 2027-01-01 | $2.24, then $2.32, a floor |

Gemini 3.8 Flash's price on Vertex AI's `eu` multi-region is $0.825 / $4.125 per million
tokens through 31 December 2026, then $1.65 / $8.25 (cloud.google.com/vertex-ai/generative-ai/pricing,
read 2026-12-01). Mistral Large 4's cost counts a timed-out call as nothing.

What the owner accepts with it:

- **A new provider and host for the product.** The closed list of hosts gains
  `aiplatform.eu.rep.googleapis.com`, a reviewed one-line change; `core` needs a Google Cloud
  project with billing and a service account of its own, its key in Vercel's variables (not the
  bench's key). Vertex AI is now named Gemini Enterprise Agent Platform in Google's console; the
  service (`aiplatform.googleapis.com`) and its hosts are unchanged.
- **The price doubling on 1 January 2027**, as written above.
- **Its latency, in the video session too.** The video assistant's answers come from the
  assistant's routes in `core` (`2026-12-01-video-assistant.md`), so from this model: a median
  of 26 s on the bench's questions, which take several tool calls each, where Claude Haiku 5.5,
  outside the EU, takes 4 s.
- **A score corrected after the full run.** Scored as it ran, no EU candidate passed and the
  rule would have chosen Claude Haiku 5.5, outside the EU. Reading the run's failures, after its
  ranking was printed, three faults of the score were found and fixed for every candidate: a
  view the schema refused, then sent again valid, counted as a failure, where a refused tool
  call already counted as a retry; a plural (« valeurs liquidatives ») missed a fragment; a name
  shown in a view's table was not counted as said. Gemini 3.8 Flash on the Gemini API went from
  13 % to 93 % with them, nearly all from the first: its first view named a component outside
  the list, and it sent a valid one after the refusal. The table as it ran is kept beside the
  corrected one (`apps/core/src/bench/results/2026-12-01/full/summary-as-run.md`). The Vertex
  run came after the fixes and passed under them from the start. A first view refused costs a
  step and some latency in the product too.
- **Its failures**: a term absent from the lexicon answered as « pas présent dans le lexique »,
  which the question's expected words miss (two of three runs, a fault of the question, left as
  it is so that the runs stay comparable); a total it computed into a view (7 875), which no tool
  gave (foundations 11.3).

The other results, scored the same way: Claude Haiku 5.5 96 %, Claude Sonnet 5.5 91 %, Claude
Opus 5.5 89 % pass, outside the EU; Gemini 4 Carbon 76 % (9 calls failed, one of them an advice
question) and Mistral Small 4 71 % do not. Mistral Large 4 passes at the bar, slowly (three
timeouts at 180 s in six runs of Q06), on EU and EFTA data centres with a control plane that is
not regional. The bench asks the assistant's questions, not the reading of a document: Mistral
Small 4's result here says nothing of its reading (`2026-11-30-paper-form-from-the-adviser.md`).
Claude on Vertex AI's `eu` multi-region was not measured (the owner's choice, Claude's quotas
there needing a sales contact). The Gemini models had no key at the first smoke run. Raw
answers, grids and summaries: `apps/core/src/bench/results/2026-12-01/` and `2026-12-02/`.
Counted spend on the bench: $20.30, under the owner's cap of $25.

## What follows

- The assistant's model (`ASSISTANT_MODEL`, `assistantModel`,
  `apps/core/src/assistant/model.ts`) is the chosen one since the change for #546, on
  `aiplatform.eu.rep.googleapis.com`, with `@ai-sdk/google-vertex` a dependency of `core`. Its
  credentials are a service account of `core`'s own, never the bench's, read from two variables
  of `core` on Vercel: `GOOGLE_VERTEX_PROJECT` (the project's id) and
  `GOOGLE_APPLICATION_CREDENTIALS_JSON` (the account's JSON key). Without them the assistant
  answers 503. The host and the region are pinned in code, so `GOOGLE_VERTEX_API_KEY` (the SDK's
  Express mode, on the global host) and `GOOGLE_VERTEX_LOCATION` change nothing
  (`model.test.ts`).
- Besides the assistant, a model is called only where the owner decided apart: the dictation's
  transcription, the automatic reading of a document on an order, and the video session's
  speech engines (`2026-11-29-dictation.md`, `2026-11-30-paper-form-from-the-adviser.md`,
  `2026-12-01-video-assistant.md`); the reading of a fund's report into its holdings and the
  translation of a holding's activity into English, both drawn by D3 (v145, v151, BO-63) and
  run on the reading's model, host and key, with only the published report or French activity
  sent (#437, #533).
- This decision names the assistant's model. The readings keep the models decided for them:
  the bench asked the assistant's questions, not a reading.
- The bench under `apps/core/src/bench` is a tool run by hand and never imported by the product:
  it calls hosts outside the closed list (`api.anthropic.com`,
  `generativelanguage.googleapis.com`, Vertex AI's when its credentials are set).

## What is already fixed

- Every call goes through the AI SDK on the server of `core`, with the user's tools filtered
  by the session's rights. No browser calls a provider. One exception (the owner, 1 December
  2026, #374): the video session's speech engines run in its LiveKit worker, beside the media,
  not through the AI SDK; they hold no tool and no right, and the answers still come from
  `core` (`2026-12-01-video-assistant.md`). Since 2 December 2026 (the owner, #374), Deepgram
  hears and Cartesia speaks through LiveKit Inference, or directly on the owner's keys
  (`2026-12-19-video-speech-keys.md`); Mistral's Voxtral, on
  `api.eu.mistral.ai`, stays on the worker's closed lists. Since 8 December 2026 (the owner),
  the worker also asks Mistral Small 4 on that host which family of wait line fits the user's
  words, a closed set (`2026-12-08-video-assistant-turns.md`).
- The provider hosts form a closed list in code; adding one is a reviewed one-line change. Today
  it holds two hosts: the dictation's (`TRANSCRIPTION_BASE_URL`, `apps/core/src/dictation`),
  which the reading uses too (`READING_BASE_URL`, `apps/core/src/reading`), and the assistant's,
  Vertex AI's EU host (`ASSISTANT_BASE_URL`, `apps/core/src/assistant`), whose service account
  signs in at Google's global token endpoint (`oauth2.googleapis.com`, which receives the signed
  assertion only, never a conversation). No check refuses another: review holds it. The video worker keeps its own closed lists (`api.eu.mistral.ai`
  and LiveKit Inference's gateway, pinned; `agents/video-assistant/src/config.ts`, `agent.ts`),
  held by its tests.
- Images and documents go to the provider inline, never as a URL it would fetch.

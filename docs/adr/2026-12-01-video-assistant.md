# Video assistant on LiveKit and Runway

Status: accepted (2026-12-01). The owner's answers of 1 December
2026: the brain in `core` (option A, #374, comment 7308192516); the speech engines in the worker, a
Mistral key in LiveKit's agent secrets (engines: below), the test budget (10 USD a day at most), and the new
deployable with no first name in its folder (#374, comment 7309101664). Amended with them:
`2026-11-25-repository-shape.md`, `2026-11-25-dependencies.md`, `2026-11-25-inference.md`, and
AGENTS.md section 4. The stub brain with no model until lot 4: yes (#374, comment 7310671702); now for test rooms only. The voice: below. Owed checks: #408.

## Context

INV-91 (investor PRD 9.6) is a live session where the investor speaks with « Claire, assistante
IA », with captions, the same tools and limits as the chat, ten minutes at most (« parameter », five for the demo, below),
and no voice recorded; the transcript joins the assistant's history. Foundations 11.1 point 4
and 13 ask one tool catalogue on the server for the chat and the avatar, the avatar being
« video rendering only ». `2026-11-25-inference.md` fixes that every model call goes through
the AI SDK in `core`, with two named exceptions. Runway Characters renders a
lip-synced video from audio; LiveKit carries the media and runs voice agents.

## Decision

- **The brain is `core`'s assistant** (owner, 1 December 2026). A LiveKit worker,
  `agents/video-assistant/`, hears (speech to text), speaks (text to speech) and hands its audio to
  Runway, which returns Claire's video through `@livekit/agents-plugin-runway`. Each user turn
  goes to `core`'s assistant turn (lot 4, #144; contract asked in #395), which runs the model
  and the tools under the user's rights and writes the history, sources and views included.
  The worker holds no model for
  answers and no tool right. Runway's native mode (its own model, personality, knowledge) is
  not used.
- **Amendment of the inference decision** (owner, #374): a third exception, the video session's
  speech engines, called from the worker on LiveKit Cloud (LiveKit Inference, or Mistral's
  SDK when set), not through the AI SDK in `core`: the pipeline must run beside the media.
  LiveKit Inference's gateway is pinned in code (`INFERENCE_URL`), Mistral's host too. The host is a closed list in code (`api.eu.mistral.ai`),
  and Runway's host is pinned (`api.dev.runwayml.com`), so no setting moves them.
- **Where it runs.** The folder and the code carry no first name of the assistant (the owner,
  1 December 2026: the name may change; it lives in the texts and the avatar setting). A Node and TypeScript project outside the pnpm workspace, with its own
  lockfile and its own `pnpm-workspace.yaml` (without it, pnpm run in the folder installs the
  repository's workspace), deployed to LiveKit Cloud from its `Dockerfile` with
  `lk agent create --region eu-central` (Frankfurt), dispatched explicitly as `video-assistant`,
  the name `core` gives when it opens a room. It has no route and no database access.
- **The brain is `core`'s** (#395): `core` dispatches the job with the conversation and a turn
  token; each turn goes to `core` with the worker's secret (`VIDEO_WORKER_SECRET`), redirects
  refused. A stub brain stays for test links only, in a room named `video-test-…` (never one
  `core` opens), to try engines without `core`: it speaks for client 1 of the seed with fixed
  lines. Fixtures and lines are generated copies of the seed and of `packages/i18n`.
- **Engines.** Deepgram Nova 3 hears, Cartesia Sonic 3.6 speaks with the voice « Solène »,
  hosted by LiveKit Inference or on the owner's keys (ADR of 19 December): the owner's choice of 2 December 2026 (#374), after live
  comparisons found Mistral's realtime transcription and Voxtral TTS 3 « Marie » slow
  (1 December); « Solène » is Cartesia's `c9f95851-…`, trial G. He keeps her « j'peux »:
  Cartesia documents phonemes for English and Spanish only. LiveKit Inference is zero
  retention, no training, by default and by its terms (docs.livekit.io/agents/models/inference,
  read 2 December 2026) [V]; its EU routing is the project's « Inference region restriction », on, checked by the owner
  (2 December) [V]. Voxtral realtime 3, the batch `voxtral-mini-2602` and « Marie », with its
  « je » hints (`src/voice.ts`) over HTTP, stay on the closed lists; another engine is a new
  provider, for the owner to approve. A test room may name other engines (`src/engines.ts`).
  End of turn: LiveKit's model (`inference.TurnDetector`), named in code. French first, English
  from the participant's `locale`. Each step's delay is logged per turn, numbers only.
- **What is kept: nothing but the transcript, in `core`.**
  - LiveKit Inference (Deepgram, Cartesia, the end-of-turn model): audio and text, zero retention
    (above); on the owner's keys, each provider's terms. Mistral: its zero retention, not for the realtime model; it reads the words
    for the wait line (below).
  - LiveKit: the worker passes `record` all off to `AgentSession.start` (`@livekit/agents`
    1.11.0 defaults each to on and falls back to the project's setting when the code says
    nothing). `VIDEO_DEBUG_RECORD=traces` keeps traces and logs, redacted (the library drops the
    user's and the assistant's words, its `lk.pii.*` attributes), never audio, and only in a
    `video-test-…` room: a room `core` opened keeps nothing whatever the setting (the owner's
    remark of 1 December 2026: debugging needs them). Before the demo, the
    owner turns « Agent observability » off in the project and the setting is `off`. The
    project's data region is to be « European Union (Frankfurt) », chosen by the owner at its
    creation and immutable (LiveKit's observability and region pages, read 1 December 2026), not
    readable from the session (#408); the worker runs in `eu-central` (`lk agent status`). No egress
    (recording) is started.
  - Runway: it receives Claire's spoken audio. The plugin gives Runway's participant a LiveKit
    token with `roomJoin` only, so it may subscribe to any track of the room, the user's
    microphone included, for six hours. The portal therefore restricts the subscription to the
    user's microphone to the worker's identity (`setTrackSubscriptionPermissions`, #395), told
    apart from Runway's by `lk.publish_on_behalf` [V] (#408). Runway's docs
    mention a conversation `recordingUrl` « when available », with no retention or opt-out
    stated [V]: checked on the first session (#408); if Runway keeps what we cannot turn off, the
    owner decides again. Nothing in code sets Runway's side.
  - The worker logs settings and sizes, never words. Preemptive generation is off, so the brain is asked
    once per finished turn, never for words the user had not finished.
- **Said in parts** (owner's test, 7 December 2026): a tool after words ends the speech, the
  rest is its own (a voice stalls at 10 s). A new question stops the answer under way
  (`2026-12-07-assistant-one-turn-at-a-time.md`). Before her first word, a tool's step line
  (#870) is said aside. Turns: `2026-12-08-video-assistant-turns.md`.
- **Captions** are LiveKit's transcriptions sent to the room (`transcriptionEnabled`, set in
  code).
- **What leaves the EU [V].** LiveKit Inference: EU only with its region restriction (above);
  his keys: Deepgram's EU host, Cartesia's nearest region.
  Mistral's EU host: processing place not stated beyond the EU and EFTA. Runway: region not stated. LiveKit: worker and stored data in Frankfurt; media without
  region pinning (a Scale-plan option) may cross LiveKit's other regions.
- **Keys.** `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `RUNWAYML_API_SECRET`, `MISTRAL_API_KEY`, set by the owner in the sessions' cloud environment
  and in LiveKit Cloud's agent secrets; `LIVEKIT_*` also on the Vercel project `core`. A Mistral
  key in LiveKit is the owner's choice (#374), kept for the Voxtral engines still listed
  and the wait line's chat call [V]. Speech keys: ADR of 19 December. Never committed, never printed.
- **Limits.** Five minutes at most (the owner, 1 December 2026, #374: a demo session is a
  trial, not a conversation; INV-91 allowed ten, proposed to change in #417):
  `VIDEO_SESSION_SECONDS`, a worker setting, 300 by default and at most, counted from Runway's
  start, where Runway's own limit starts. 45 s before the end the assistant says the session is
  nearly over and offers to stop. Once the user has heard it, the next words answer it: a short
  yes (yes and polite words only) closes at once; anything else is an ordinary turn and the
  offer lapses. On that yes, or 15 s before the end, whatever is being said stops and she closes
  with thanks for trying the video assistant in the 1vest demonstration [P]; the job ends when
  the line ends, or at the session's end at the latest. Accepting is the session's own control
  in the worker, never the brain's. Runway's `maxDuration` is the session's length, within
  Runway's stated five-minute maximum; whether Runway counts from its creation and ends it at
  once is owed (#408) [V]. A session that cannot start ends its job and Runway's.
- **The time left, for the portal.** The worker publishes JSON on the room's data topic
  `assistant.session`, to the user's participant only: `{type: 'started', endsAt, seconds}`
  once the session runs, `{type: 'ending', endsAt}` with the warning, `{type: 'closing', reason:
  'time_over' | 'user_stopped'}` with the closing line; on `assistant.turn`,
  `{type: 'kept', views}` once `core` holds a turn, so the portal reads the conversation again. The daily cap is `core`'s
  `CAPS` entry `video_sessions` (#395), counted in sessions because a session's cost is bounded
  by its length. Costs (1 December): Runway ~2 USD a session;
  LiveKit's free plan, 1,000 agent minutes a month; a test room costs nothing till opened.

## Reasons

One brain in `core` gives the chat and the video the same answers, history and isolation by
construction, and keeps tool rights out of a third-party host. The worker replaces
LiveKit's model step (`llmNode`) with a call to it; the speech engines hold no right. Its own
lockfile follows the mobile shell's reasoning (`2026-11-25-repository-shape.md`).

## How it is held

- `agents/video-assistant`: `pnpm check` (generated copies current, types, Vitest), run by
  `scripts/verify.mjs` and CI (#412): recording off unless debugging in a test room, redacted,
  never audio; recording, captions, the EU client and Runway's options reaching LiveKit's
  classes (`makeParts`); preemptive generation off; the voice's settings and phoneme hints;
  the opening line first, no answer before it, after
  the avatar's video; the closed model lists and the voice per model; the pinned hosts (Mistral,
  LiveKit Inference, Runway); the end-of-turn model; a test room's engines, refused elsewhere;
  the job leaving an empty room after a minute; the delays logged; the stub refused outside a test room; the five
  minutes counted from Runway's start, the warning, the offer armed once heard, what counts as
  a yes, the forced interrupt, the hard stop at the end, the job ended once the user left,
  and both clocks stopped at the job's end; the `assistant.session` messages, their
  `endsAt`, and how they are published; the job ended if the session cannot start; the brain
  given the user's words since her last answer; an answer in parts; no value in the settings' errors; `core`'s brain (`brain/*.test.ts`).
- The portal's `video/livekit.test.ts`, `call.test.ts`: the microphone heard by the worker only.
- Not held by code (#408): Runway's `lk.publish_on_behalf` in a live room, the project's
  settings and data region, Runway's recording and session length, LiveKit Inference's region restriction and retention, Mistral's zero retention for its engines. Rule 12's test does not reach the folder manifest.
